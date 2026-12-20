// Servidorzinho do pagamento (Cloudflare Worker).
// - Guarda a chave do Mercado Pago (segredo MP_ACCESS_TOKEN, nunca no código)
// - Cria o pagamento com os preços do próprio site, não com o que vem do navegador
// - Guarda os pedidos e o estoque no banco MIRA (KV)
// - A cada 2 minutos confere os pedidos pendentes; quando um é pago, baixa o estoque
//   e avisa a Duda no Telegram (segredo TELEGRAM_TOKEN)

const SITE = 'https://mirabeautyimports.com.br';
const ORIGENS = [SITE, 'https://www.mirabeautyimports.com.br', 'http://localhost:5501'];
const PARCELAS = 3;
const UM_DIA = 26 * 60 * 60 * 1000;

function cors(origem) {
  return {
    'Access-Control-Allow-Origin': ORIGENS.includes(origem) ? origem : SITE,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}

function resposta(dados, status, origem) {
  return new Response(JSON.stringify(dados), {
    status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(origem) },
  });
}

const reais = v => (Math.round(v * 100) / 100).toFixed(2);
const moeda = v => 'R$ ' + reais(v).replace('.', ',');
const html = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Lê produtos e cupons direto dos arquivos publicados do site
async function catalogo() {
  const v = Date.now();
  const [prod, conf] = await Promise.all([
    fetch(`${SITE}/js/produtos.js?v=${v}`).then(r => r.text()),
    fetch(`${SITE}/js/config.js?v=${v}`).then(r => r.text()),
  ]);
  const padrao = Number((conf.match(/estoquePadrao: (\d+)/) || [])[1] ?? 3);
  const produtos = {};
  for (const linha of prod.split('\n')) {
    const id = linha.match(/\{ id: "([^"]+)"/);
    if (!id) continue;
    const campo = re => (linha.match(re) || [])[1];
    produtos[id[1]] = {
      nome: campo(/nome: "([^"]+)"/),
      marca: campo(/marca: "([^"]+)"/),
      preco: Number(campo(/preco: ([\d.]+)/)),
      precoPix: Number(campo(/precoPix: ([\d.]+)/) ?? campo(/preco: ([\d.]+)/)),
      estoque: Number(campo(/estoque: (\d+)/) ?? padrao),
      bloqueado: /emBreve: true|precoPendente: true/.test(linha),
    };
  }
  const cupons = {};
  for (const m of conf.matchAll(/codigo: '([^']+)', desconto: (\d+), ativo: (true|false)/g)) {
    if (m[3] === 'true') cupons[m[1].toUpperCase()] = Number(m[2]);
  }
  return { produtos, cupons };
}

// Estoque real: o que está no banco; produto que ainda não está lá usa o número do site
async function lerEstoque(env) {
  return (await env.MIRA.get('estoque', 'json')) || {};
}
const estoqueDe = (banco, id, p) => banco[id] ?? p.estoque;

// Situação do pagamento de um pedido no Mercado Pago (pela referência)
async function situacaoMP(env, ref) {
  const r = await fetch(`https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(ref)}&sort=date_created&criteria=desc`, {
    headers: { 'Authorization': `Bearer ${env.MP_ACCESS_TOKEN}` },
  });
  if (!r.ok) return null;
  const d = await r.json().catch(() => ({}));
  const pags = d.results || [];
  const st = pags.map(p => p.status);
  if (st.includes('approved')) return { situacao: 'aprovado', pagamento: pags.find(p => p.status === 'approved') };
  if (!st.length || st.some(x => ['pending', 'in_process', 'authorized'].includes(x))) return { situacao: 'pendente' };
  return { situacao: 'recusado' };
}

async function telegram(env, texto) {
  const chat = await env.MIRA.get('telegram:chat');
  if (!env.TELEGRAM_TOKEN || !chat) return false;
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text: texto, parse_mode: 'HTML', disable_web_page_preview: true }),
  });
  return r.ok;
}

// Descobre o chat da Duda: a primeira pessoa que mandar mensagem para o robô
async function ligarTelegram(env) {
  if (!env.TELEGRAM_TOKEN || await env.MIRA.get('telegram:chat')) return;
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/getUpdates`);
  const d = await r.json().catch(() => ({}));
  const msg = (d.result || []).map(u => u.message).filter(Boolean).pop();
  if (!msg?.chat?.id) return;
  await env.MIRA.put('telegram:chat', String(msg.chat.id));
  await telegram(env, '💕 Pronto! A partir de agora eu te aviso aqui de cada pedido pago no site da Mira.');
}

// Pedido pago: marca, baixa o estoque e avisa (uma vez só)
async function confirmarPedido(env, ref, pagamento) {
  const pedido = await env.MIRA.get(`pedido:${ref}`, 'json');
  if (!pedido || pedido.status === 'pago') return;
  // O estoque guarda os pedidos já baixados, para nunca baixar o mesmo pedido duas vezes
  const banco = await lerEstoque(env);
  banco._feitos = banco._feitos || [];
  if (banco._feitos.includes(ref)) return;

  const avisos = [];
  for (const i of pedido.itens) {
    const antes = banco[i.id] ?? i.estoqueSite ?? 0;
    banco[i.id] = Math.max(0, antes - i.qtd);
    if (banco[i.id] === 0) avisos.push(`⚠️ <b>${html(i.nome)}</b> esgotou`);
    else if (banco[i.id] === 1) avisos.push(`Resta 1 de ${html(i.nome)}`);
  }
  banco._feitos = [...banco._feitos, ref].slice(-300);
  await env.MIRA.put('estoque', JSON.stringify(banco));
  pedido.status = 'pago';
  pedido.pagoEm = new Date().toISOString();
  pedido.liquido = pagamento?.transaction_details?.net_received_amount ?? null;
  await env.MIRA.put(`pedido:${ref}`, JSON.stringify(pedido));
  await env.MIRA.delete(`pend:${ref}`);

  const fone = pedido.whatsapp.replace(/\D/g, '');
  const foneBonito = fone.length >= 12 ? `(${fone.slice(2, 4)}) ${fone.slice(4, -4)}-${fone.slice(-4)}` : fone;
  await telegram(env, [
    `🛍️ <b>Pedido pago — ${ref}</b>`,
    '',
    `👤 ${html(pedido.nome)}`,
    `📱 <a href="https://wa.me/${fone}">${foneBonito}</a> (toque para chamar no WhatsApp)`,
    '',
    ...pedido.itens.map(i => `• ${i.qtd}x ${html(i.marca)} — ${html(i.nome)} · ${moeda(i.unit * i.qtd)}`),
    '',
    `💰 <b>${moeda(pedido.total)}</b> no ${pedido.metodo === 'pix' ? 'Pix' : 'cartão'}${pedido.liquido ? ` (cai ${moeda(pedido.liquido)})` : ''}`,
    ...(avisos.length ? ['', ...avisos] : []),
  ].join('\n'));
}

// Confere todos os pedidos pendentes (roda a cada 2 minutos: cada vez gasta 1 list do KV, limite grátis 1.000/dia)
async function conferirPendentes(env) {
  await ligarTelegram(env);
  const { keys } = await env.MIRA.list({ prefix: 'pend:' });
  for (const k of keys) {
    const ref = k.name.slice(5);
    const criado = Number(k.metadata?.criado || 0);
    const s = await situacaoMP(env, ref);
    if (s?.situacao === 'aprovado') await confirmarPedido(env, ref, s.pagamento);
    else if (Date.now() - criado > UM_DIA) await env.MIRA.delete(k.name);
  }
}

async function criarPedido(req, env, origem) {
  let corpo;
  try { corpo = await req.json(); } catch { return resposta({ erro: 'Pedido inválido' }, 400, origem); }
  const metodo = corpo.metodo === 'cartao' ? 'cartao' : 'pix';
  const lista = Array.isArray(corpo.itens) ? corpo.itens.slice(0, 50) : [];
  if (!lista.length) return resposta({ erro: 'Sacola vazia' }, 400, origem);
  const nome = String(corpo.nome || '').trim().slice(0, 80);
  let whatsapp = String(corpo.whatsapp || '').replace(/\D/g, '');
  if (whatsapp.length === 10 || whatsapp.length === 11) whatsapp = '55' + whatsapp;
  if (nome.length < 2) return resposta({ erro: 'Preencha seu nome' }, 400, origem);
  if (whatsapp.length < 12 || whatsapp.length > 13) return resposta({ erro: 'Confira seu WhatsApp com DDD' }, 400, origem);

  const [{ produtos, cupons }, banco] = await Promise.all([catalogo(), lerEstoque(env)]);
  const desconto = cupons[String(corpo.cupom || '').toUpperCase()] || 0;

  const itens = [], guardar = [];
  for (const { id, qtd } of lista) {
    const p = produtos[id];
    const n = Math.floor(Number(qtd));
    if (!p || p.bloqueado || !(n >= 1)) return resposta({ erro: `Produto indisponível: ${id}` }, 400, origem);
    const tem = estoqueDe(banco, id, p);
    if (tem <= 0) return resposta({ erro: `${p.nome} esgotou` }, 400, origem);
    if (n > tem) return resposta({ erro: `Só temos ${tem} de ${p.nome}` }, 400, origem);
    const base = metodo === 'pix' ? p.precoPix : p.preco;
    const unit = Number(reais(base * (1 - desconto / 100)));
    itens.push({ title: `${p.marca} ${p.nome}`.slice(0, 256), unit_price: reais(unit), quantity: n, external_code: id.slice(0, 30) });
    guardar.push({ id, nome: p.nome, marca: p.marca, qtd: n, unit, estoqueSite: p.estoque });
  }
  const total = itens.reduce((s, i) => s + Number(i.unit_price) * i.quantity, 0);

  const ref = `MIRA-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 6)}`.toUpperCase();
  const ordem = {
    type: 'online',
    processing_mode: 'manual',
    total_amount: reais(total),
    external_reference: ref,
    description: 'Pedido Mira Beauty & Imports',
    expiration_time: 'P1D',
    items: itens,
    config: {
      statement_descriptor: 'MIRABEAUTY',
      online: {
        // Sem "#" no endereço: o Mercado Pago acrescenta parâmetros no fim e quebrava a rota
        success_url: `${SITE}/?pagamento=aprovado&ref=${ref}`,
        pending_url: `${SITE}/?pagamento=pendente&ref=${ref}`,
        failure_url: `${SITE}/?pagamento=recusado&ref=${ref}`,
        auto_return: 'approved',
      },
      payment_method: metodo === 'pix'
        ? { not_allowed_types: ['credit_card', 'debit_card', 'prepaid_card', 'ticket'] }
        : { not_allowed_types: ['bank_transfer', 'ticket'], max_installments: PARCELAS },
    },
  };

  const r = await fetch('https://api.mercadopago.com/v1/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${env.MP_ACCESS_TOKEN}`,
      'X-Idempotency-Key': crypto.randomUUID(),
    },
    body: JSON.stringify(ordem),
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok || !dados.checkout_url) {
    console.log('Mercado Pago recusou', r.status, JSON.stringify(dados));
    return resposta({ erro: 'Não foi possível abrir o pagamento', detalhe: dados.errors || dados.message || r.status }, 502, origem);
  }

  const criado = Date.now();
  await env.MIRA.put(`pedido:${ref}`, JSON.stringify({
    ref, status: 'pendente', criado: new Date(criado).toISOString(), metodo, nome, whatsapp,
    itens: guardar, total: Number(reais(total)), cupom: desconto ? String(corpo.cupom).toUpperCase() : null,
  }), { expirationTtl: 60 * 60 * 24 * 400 });
  await env.MIRA.put(`pend:${ref}`, '1', { metadata: { criado }, expirationTtl: 60 * 60 * 48 });

  return resposta({ url: dados.checkout_url, id: dados.id, ref, total: reais(total) }, 200, origem);
}

export default {
  async fetch(req, env) {
    const origem = req.headers.get('Origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors(origem) });
    const q = new URL(req.url).searchParams;

    if (req.method === 'GET') {
      // Estoque real de cada produto: GET ?estoque
      if (q.has('estoque')) { const { _feitos, ...estoque } = await lerEstoque(env); return resposta(estoque, 200, origem); }

      // Situação de um pedido: GET ?ref=MIRA-...
      const ref = q.get('ref') || '';
      if (!/^MIRA-[A-Z0-9-]{5,40}$/.test(ref)) return resposta({ erro: 'Pedido inválido' }, 400, origem);
      const s = await situacaoMP(env, ref);
      if (!s) return resposta({ erro: 'Não foi possível consultar' }, 502, origem);
      return resposta({ situacao: s.situacao, ref }, 200, origem);
    }
    if (req.method === 'POST') return criarPedido(req, env, origem);
    return resposta({ erro: 'Método não aceito' }, 405, origem);
  },

  async scheduled(evento, env, ctx) {
    ctx.waitUntil(conferirPendentes(env));
  },
};
