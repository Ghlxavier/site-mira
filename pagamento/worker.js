// Servidorzinho do pagamento (Cloudflare Worker).
// - Guarda a chave do Mercado Pago (segredo MP_ACCESS_TOKEN, nunca no código)
// - Cria o pagamento com os preços do próprio site, não com o que vem do navegador
// - Guarda os pedidos e o estoque no banco MIRA (KV)
// - A cada 2 minutos confere os pedidos pendentes; quando um é pago, baixa o estoque
//   e avisa a Duda no Telegram (segredo TELEGRAM_TOKEN; sem o segredo, não avisa)
// - Conta os usos dos cupons com `limite` no banco DB (D1), que não deixa passar do limite

const SITE = 'https://mirabeautyimports.com.br';
const ORIGENS = [SITE, 'https://www.mirabeautyimports.com.br', 'http://localhost:5501'];
const PARCELAS = 3;
const UM_DIA = 26 * 60 * 60 * 1000;
const ESPERA_PARCIAL = 10 * 60 * 1000; // 10 min depois de pagar só uma parte: avisa a Duda
const PARTE_MINIMA = 5; // menor valor de cada parte no pedido dividido
const RESERVA_CUPOM = 2 * 60 * 60 * 1000; // pedido com cupom limitado não pago em 2 h devolve a vaga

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
  for (const m of conf.matchAll(/codigo: '([^']+)', desconto: (\d+), ativo: (true|false)(?:, limite: (\d+))?/g)) {
    if (m[3] === 'true') cupons[m[1].toUpperCase()] = { desconto: Number(m[2]), limite: m[4] ? Number(m[4]) : null };
  }
  return { produtos, cupons };
}

// Estoque real: o que está no banco; produto que ainda não está lá usa o número do site
async function lerEstoque(env) {
  return (await env.MIRA.get('estoque', 'json')) || {};
}
const estoqueDe = (banco, id, p) => banco[id] ?? p.estoque;

// ---------- Situação do pagamento no Mercado Pago ----------
// Pedido dividido (parte no Pix, parte no cartão) tem a referência terminada em -2X
// e vira duas ordens no Mercado Pago: REF-CARTAO e REF-PIX.
const dividido = ref => ref.endsWith('-2X');

async function pagamentosMP(env, ref) {
  const r = await fetch(`https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(ref)}&sort=date_created&criteria=desc`, {
    headers: { 'Authorization': `Bearer ${env.MP_ACCESS_TOKEN}` },
  });
  if (!r.ok) return null;
  return (await r.json().catch(() => ({}))).results || [];
}

// Soma o que foi aprovado: a cliente pode ter juntado dois cartões, e um só não paga o pedido
function resumirPagamentos(pags, esperado) {
  const ok = pags.filter(p => p.status === 'approved');
  const pago = ok.reduce((s, p) => s + Number(p.transaction_amount || 0), 0);
  const liquido = ok.reduce((s, p) => s + Number(p.transaction_details?.net_received_amount || 0), 0);
  const andamento = pags.some(p => ['pending', 'in_process', 'authorized'].includes(p.status));
  const situacao = ok.length ? (esperado == null || pago >= esperado - 0.05 ? 'aprovado' : 'parcial')
    : !pags.length || andamento ? 'pendente' : 'recusado';
  const quando = Math.max(0, ...ok.map(p => Date.parse(p.date_approved) || 0)); // hora do último pagamento aprovado
  return { situacao, pago, liquido, andamento, quando };
}

// Situação do pedido inteiro. `pedido` é o que está guardado no banco (traz os valores esperados)
async function situacaoMP(env, ref, pedido) {
  if (!dividido(ref)) {
    const pags = await pagamentosMP(env, ref);
    return pags && resumirPagamentos(pags, pedido?.total);
  }
  const [c, x] = await Promise.all([pagamentosMP(env, `${ref}-CARTAO`), pagamentosMP(env, `${ref}-PIX`)]);
  if (!c || !x) return null;
  const cartao = resumirPagamentos(c, pedido?.partes?.cartao), pix = resumirPagamentos(x, pedido?.partes?.pix);
  const sts = [cartao.situacao, pix.situacao];
  if (sts.includes('aprovado') && sts.some(t => t !== 'aprovado')) {
    console.log('Dividido incompleto', ref, JSON.stringify([...c, ...x].map(p => [p.payment_type_id, p.status, p.status_detail, p.transaction_amount, p.date_created])));
  }
  const pago = cartao.pago + pix.pago;
  return {
    situacao: sts.every(t => t === 'aprovado') ? 'aprovado' : pago > 0 ? 'parcial' : sts.includes('recusado') ? 'recusado' : 'pendente',
    pago, liquido: cartao.liquido + pix.liquido, andamento: cartao.andamento || pix.andamento,
    quando: Math.max(cartao.quando, pix.quando),
    // Cartão em análise não é cartão por pagar: a página não pode pedir para pagar de novo
    partes: { cartao: cartao.situacao === 'pendente' && cartao.andamento ? 'analise' : cartao.situacao, pix: pix.situacao },
  };
}

// ---------- Cupons com limite de usos ----------
// Cada pedido com o cupom ocupa uma vaga ao ser criado; paga, a vaga fica usada de vez.
async function vagasUsadas(env, codigo) {
  return (await env.DB.prepare('SELECT COUNT(*) AS n FROM cupom_usos WHERE cupom = ?').bind(codigo).first()).n;
}

// Conta e grava num comando só: dois pedidos ao mesmo tempo não pegam a mesma vaga
async function reservarCupom(env, codigo, limite, ref, whatsapp) {
  const r = await env.DB.prepare(`INSERT INTO cupom_usos (ref, cupom, whatsapp, criado)
    SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM cupom_usos WHERE cupom = ?2) < ?5`)
    .bind(ref, codigo, whatsapp, Date.now(), limite).run();
  return r.meta.changes === 1;
}

const soltarCupom = (env, ref) => env.DB.prepare("DELETE FROM cupom_usos WHERE ref = ? AND status = 'reservado'").bind(ref).run();
const cupomPago = (env, ref) => env.DB.prepare("UPDATE cupom_usos SET status = 'pago' WHERE ref = ?").bind(ref).run();

async function cancelarOrdem(env, id) {
  // Pix gerado no site é um pagamento, não uma ordem (guardado como "pix:ID")
  if (id.startsWith('pix:')) {
    const r = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(id.slice(4))}`, {
      method: 'PUT',
      headers: { 'Authorization': `Bearer ${env.MP_ACCESS_TOKEN}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ status: 'cancelled' }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) console.log('Não cancelou o Pix', id, r.status, d.message);
    return r.ok && d.status === 'cancelled';
  }
  const r = await fetch(`https://api.mercadopago.com/v1/orders/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${env.MP_ACCESS_TOKEN}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': crypto.randomUUID() },
  });
  if (r.ok) return true;
  const txt = await r.text();
  if (txt.includes('order_already_canceled')) return true;
  console.log('Não cancelou a ordem', id, r.status, txt.slice(0, 300));
  return false;
}

// Devolve a vaga só depois de cancelar o pedido no Mercado Pago (senão ainda poderia ser pago)
async function devolverVaga(env, uso) {
  const pedido = await env.MIRA.get(`pedido:${uso.ref}`, 'json');
  if (uso.ordem) {
    const s = await situacaoMP(env, uso.ref, pedido);
    if (!s) return;
    if (s.situacao === 'aprovado') { await cupomPago(env, uso.ref); return; }
    if (s.pago > 0) return; // já pagou uma parte: não cancela nem devolve
    const vencida = Date.now() - uso.criado > UM_DIA && !s.andamento;
    let canceladas = true;
    // Pix primeiro: se ele acabou de ser pago, não cancela, e o cartão tem que continuar aberto
    const ids = uso.ordem.split(',').sort((a, b) => b.startsWith('pix:') - a.startsWith('pix:'));
    for (const id of ids) {
      if (!await cancelarOrdem(env, id)) { canceladas = false; if (!vencida) break; }
    }
    if (!canceladas && !vencida) return;
  }
  await soltarCupom(env, uso.ref);
  await env.MIRA.delete(`pend:${uso.ref}`);
  if (pedido) await env.MIRA.put(`pedido:${uso.ref}`, JSON.stringify({ ...pedido, status: 'cancelado' }));
}

async function limparReservas(env) {
  const { results } = await env.DB.prepare("SELECT * FROM cupom_usos WHERE status = 'reservado' AND criado < ? LIMIT 10")
    .bind(Date.now() - RESERVA_CUPOM).all();
  for (const uso of results) await devolverVaga(env, uso);
}

async function telegram(env, texto) {
  const chat = await env.MIRA.get('telegram:chat');
  if (!env.TELEGRAM_TOKEN || !chat) return false;
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text: texto, parse_mode: 'HTML', disable_web_page_preview: true }),
  }).catch(e => ({ ok: false, status: String(e) }));
  if (!r.ok) console.log('Telegram não recebeu', r.status);
  return r.ok;
}

// Descobre o chat da Duda: a primeira pessoa que mandar mensagem para o robô
async function ligarTelegram(env) {
  if (!env.TELEGRAM_TOKEN || await env.MIRA.get('telegram:chat')) return;
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/getUpdates`);
  const d = await r.json().catch(() => ({}));
  if (!d.result?.length) {
    const eu = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/getMe`).then(x => x.json()).catch(() => ({}));
    console.log('Telegram ainda não ligado:', r.status, d.description || 'nenhuma mensagem', 'robô: @' + eu.result?.username);
  }
  const msg = (d.result || []).map(u => u.message).filter(Boolean).pop();
  if (!msg?.chat?.id) return;
  await env.MIRA.put('telegram:chat', String(msg.chat.id));
  await telegram(env, '💕 Pronto! A partir de agora eu te aviso aqui de cada pedido pago no site da Mira.');
}

// Pedaços das mensagens do Telegram
function linhasCliente(pedido) {
  const fone = pedido.whatsapp.replace(/\D/g, '');
  const bonito = fone.length >= 12 ? `(${fone.slice(2, 4)}) ${fone.slice(4, -4)}-${fone.slice(-4)}` : fone;
  return [`👤 ${html(pedido.nome)}`, `📱 <a href="https://wa.me/${fone}">${bonito}</a> (toque para chamar no WhatsApp)`];
}
const linhasItens = pedido => pedido.itens.map(i => `• ${i.qtd}x ${html(i.marca)} — ${html(i.nome)}${pedido.partes ? '' : ` · ${moeda(i.unit * i.qtd)}`}`);
const comoPagou = pedido => pedido.partes ? `(${moeda(pedido.partes.cartao)} no cartão + ${moeda(pedido.partes.pix)} no Pix)`
  : pedido.metodo === 'pix' ? 'no Pix' : 'no cartão';

// Pagou só uma parte e parou: avisa a Duda uma vez para ela chamar a cliente
async function avisarParcial(env, ref, pedido, pago) {
  const foi = await telegram(env, [
    `⏳ <b>Pagamento incompleto — ${ref}</b>`,
    '',
    ...linhasCliente(pedido),
    '',
    ...linhasItens(pedido),
    '',
    `Pagou <b>${moeda(pago)}</b> de ${moeda(pedido.total)}. <b>Não entregue ainda:</b> chame a cliente para pagar o resto ou devolva pelo app do Mercado Pago.`,
    ...(pedido.partes ? ['', 'Link para a cliente terminar de pagar (pode encaminhar):', html(`${SITE}/?pagamento=pendente&ref=${ref}#/pedido`)] : []),
  ].join('\n'));
  if (foi) await env.MIRA.put(`aviso:${ref}`, '1', { expirationTtl: 60 * 60 * 72 });
}

// Pedido pago: marca, baixa o estoque (uma vez só) e avisa
async function confirmarPedido(env, ref, liquido) {
  const pedido = await env.MIRA.get(`pedido:${ref}`, 'json');
  if (!pedido) return;
  if (pedido.status === 'pago') return avisarPago(env, pedido);
  if (pedido.cupom) await cupomPago(env, ref);
  // O estoque guarda os pedidos já baixados, para nunca baixar o mesmo pedido duas vezes
  const banco = await lerEstoque(env);
  banco._feitos = banco._feitos || [];
  const avisos = [];
  if (!banco._feitos.includes(ref)) {
    for (const i of pedido.itens) {
      const antes = banco[i.id] ?? i.estoqueSite ?? 0;
      banco[i.id] = Math.max(0, antes - i.qtd);
      if (banco[i.id] === 0) avisos.push(`⚠️ <b>${html(i.nome)}</b> esgotou`);
      else if (banco[i.id] === 1) avisos.push(`Resta 1 de ${html(i.nome)}`);
    }
    banco._feitos = [...banco._feitos, ref].slice(-300);
    await env.MIRA.put('estoque', JSON.stringify(banco));
  }
  pedido.status = 'pago';
  pedido.pagoEm = new Date().toISOString();
  pedido.liquido = liquido || null;
  pedido.avisado = false;
  pedido.avisos = avisos;
  await env.MIRA.put(`pedido:${ref}`, JSON.stringify(pedido));
  await avisarPago(env, pedido);
}

// Avisa a Duda do pedido pago. Ele só sai da fila (`pend:`) quando o Telegram confirma que recebeu;
// se falhar, a próxima conferência tenta de novo, por até 48 h depois de o pedido ser criado
async function avisarPago(env, pedido) {
  const { ref, avisos = [] } = pedido;
  if (pedido.avisado === false) {
    const foi = await telegram(env, [
      `🛍️ <b>Pedido pago — ${ref}</b>`,
      '',
      ...linhasCliente(pedido),
      '',
      ...linhasItens(pedido),
      '',
      `💰 <b>${moeda(pedido.total)}</b> ${comoPagou(pedido)}${pedido.liquido ? ` (cai ${moeda(pedido.liquido)})` : ''}`,
      ...(avisos.length ? ['', ...avisos] : []),
    ].join('\n'));
    if (!foi) return;
    await env.MIRA.put(`pedido:${ref}`, JSON.stringify({ ...pedido, avisado: true }));
  }
  await env.MIRA.delete(`pend:${ref}`);
}

async function conferirPedido(env, k) {
  const ref = k.name.slice(5);
  const criado = Number(k.metadata?.criado || 0);
  const pedido = await env.MIRA.get(`pedido:${ref}`, 'json');
  if (pedido?.status === 'pago') return avisarPago(env, pedido); // já baixou o estoque: falta só o aviso sair
  const s = await situacaoMP(env, ref, pedido);
  if (s?.situacao === 'aprovado') await confirmarPedido(env, ref, s.liquido);
  else if (s?.situacao === 'parcial' && pedido) {
    if (s.partes?.cartao !== 'analise' && Date.now() - (s.quando || criado) > ESPERA_PARCIAL && !await env.MIRA.get(`aviso:${ref}`)) await avisarParcial(env, ref, pedido, s.pago);
  } else if (Date.now() - criado > UM_DIA) await env.MIRA.delete(k.name);
}

// Confere todos os pedidos pendentes (roda a cada 2 minutos: cada vez gasta 1 list do KV, limite grátis 1.000/dia)
async function conferirPendentes(env) {
  await ligarTelegram(env);
  const { keys } = await env.MIRA.list({ prefix: 'pend:' });
  for (const k of keys) {
    // Um pedido com problema não impede de conferir os outros
    try { await conferirPedido(env, k); } catch (e) { console.log('Falhou ao conferir', k.name, String(e)); }
  }
  await limparReservas(env);
}

// Cria uma ordem no Mercado Pago. `ref` vai no pagamento; `volta` é o pedido que a página do site mostra
async function criarOrdem(env, { ref, volta, metodo, itens, total }) {
  const parte = ref !== volta;
  // Uma parte paga não é o pedido pago: a volta cai em "pendente" e o site confere o resto
  const voltar = s => `${SITE}/?pagamento=${parte ? 'pendente' : s}&ref=${volta}`; // sem "#": o Mercado Pago acrescenta parâmetros no fim
  const r = await fetch('https://api.mercadopago.com/v1/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${env.MP_ACCESS_TOKEN}`,
      'X-Idempotency-Key': crypto.randomUUID(),
    },
    body: JSON.stringify({
      type: 'online',
      processing_mode: 'manual',
      total_amount: reais(total),
      external_reference: ref,
      description: 'Pedido Mira Beauty & Imports',
      expiration_time: 'P1D',
      items: itens,
      config: {
        statement_descriptor: 'MIRABEAUTY',
        online: { success_url: voltar('aprovado'), pending_url: voltar('pendente'), failure_url: voltar('recusado'), auto_return: 'approved' },
        payment_method: metodo === 'pix'
          ? { not_allowed_types: ['credit_card', 'debit_card', 'prepaid_card', 'ticket'] }
          : { not_allowed_types: ['bank_transfer', 'ticket'], max_installments: PARCELAS },
      },
    }),
  });
  const dados = await r.json().catch(() => ({}));
  if (r.ok && dados.checkout_url) return { id: dados.id, url: dados.checkout_url };
  console.log('Mercado Pago recusou', r.status, JSON.stringify(dados));
  return { erro: dados.errors || dados.message || r.status };
}

// Links de pagamento de cada parte do pedido dividido
async function linksPartes(env, pedido) {
  if (pedido.links) return pedido.links;
  // Pedido criado antes de os links serem guardados: pega no Mercado Pago pela ordem
  const uso = await env.DB.prepare('SELECT ordem FROM cupom_usos WHERE ref = ?').bind(pedido.ref).first();
  const ids = uso?.ordem?.split(',') || [];
  if (ids.length !== 2) return null;
  const [cartao, pix] = await Promise.all(ids.map(async id => {
    const r = await fetch(`https://api.mercadopago.com/v1/orders/${encodeURIComponent(id)}`, { headers: { 'Authorization': `Bearer ${env.MP_ACCESS_TOKEN}` } });
    const d = await r.json().catch(() => ({}));
    console.log('ordem', id, r.status, d.status, d.status_detail, JSON.stringify(d.config?.online), Object.keys(d).join());
    return d.checkout_url || null;
  }));
  if (!pix) return null;
  const links = { cartao, pix };
  await env.MIRA.put(`pedido:${pedido.ref}`, JSON.stringify({ ...pedido, links }));
  return links;
}

// Gera de novo o Pix do pedido dividido (venceu ou não foi gerado na criação)
async function gerarPixParte(env, ref, origem) {
  const pedido = await env.MIRA.get(`pedido:${ref}`, 'json');
  if (!pedido?.partes || pedido.status === 'pago') return resposta({ erro: 'Pedido inválido' }, 400, origem);
  const s = await situacaoMP(env, ref, pedido);
  if (!s) return resposta({ erro: 'Não foi possível consultar' }, 502, origem);
  if (!s.pago && (pedido.status === 'cancelado' || Date.now() - Date.parse(pedido.criado) > 20 * 60 * 60 * 1000)) return resposta({ erro: 'Este pedido venceu', vencido: true }, 410, origem);
  if (s.partes.pix === 'aprovado') return resposta({ erro: 'O Pix já foi pago' }, 409, origem);
  if (pedido.pix && s.partes.pix !== 'recusado' && Date.now() - pedido.pix.criado < 23 * 60 * 60 * 1000) return resposta({ codigo: pedido.pix.codigo }, 200, origem);

  const codigo = await criarPix(env, pedido);
  return codigo ? resposta({ codigo }, 200, origem) : resposta({ erro: 'Não foi possível gerar o Pix' }, 502, origem);
}

// Cria a cobrança no Pix e devolve o copia e cola
async function cobrarPix(env, { ref, valor, itens, prefixo = '', repetir }) {
  const r = await fetch('https://api.mercadopago.com/v1/payments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${env.MP_ACCESS_TOKEN}`,
      'X-Idempotency-Key': repetir,
    },
    body: JSON.stringify({
      transaction_amount: valor,
      payment_method_id: 'pix',
      external_reference: ref,
      description: `${prefixo}${itens.map(i => `${i.qtd}x ${i.marca} ${i.nome}`).join(' + ')}`.slice(0, 250),
      payer: { email: `pedido-${ref.toLowerCase()}@mirabeautyimports.com.br` }, // o Mercado Pago exige um e-mail; não pedimos o da cliente
    }),
  });
  const d = await r.json().catch(() => ({}));
  const codigo = d.point_of_interaction?.transaction_data?.qr_code;
  if (r.ok && codigo) return { id: d.id, codigo, criado: Date.now() };
  console.log('Não gerou o Pix', ref, r.status, JSON.stringify([d.message, d.error, d.cause, d.status_detail]));
  return null;
}

async function criarPix(env, pedido) {
  const pix = await cobrarPix(env, {
    ref: `${pedido.ref}-PIX`, valor: pedido.partes.pix, itens: pedido.itens, prefixo: 'Parte no Pix: ',
    repetir: `${pedido.ref}-PIX-${Math.floor(Date.now() / 60000)}`, // clicar duas vezes não gera dois Pix
  });
  if (!pix) return null;
  await env.MIRA.put(`pedido:${pedido.ref}`, JSON.stringify({ ...pedido, pix }));
  // Fecha o link antigo do Pix, para ninguém pagar duas vezes
  const antiga = pedido.links?.pix?.match(/order_id=(\w+)/)?.[1];
  if (antiga) await cancelarOrdem(env, antiga);
  return pix.codigo;
}

// Cartão da segunda parte, digitado no formulário do Mercado Pago dentro do site.
// O número do cartão não passa por aqui: chega só um código (token) que vale uma vez.
const TENTATIVAS_CARTAO = 8; // evita que usem o site para testar cartões
async function pagarCartaoParte(env, ref, c, origem) {
  const pedido = await env.MIRA.get(`pedido:${ref}`, 'json');
  if (!pedido?.partes || pedido.status === 'pago') return resposta({ erro: 'Pedido inválido' }, 400, origem);
  if (Date.now() - Date.parse(pedido.criado) > UM_DIA) return resposta({ erro: 'Este pedido venceu. Monte a sacola de novo.' }, 410, origem);
  const parcelas = Math.floor(Number(c?.installments));
  if (!c?.token || !c.payment_method_id || !c.payer?.email || !(parcelas >= 1 && parcelas <= PARCELAS)) return resposta({ erro: 'Confira os dados do cartão' }, 400, origem);

  const feitos = await pagamentosMP(env, `${ref}-CARTAO`);
  if (!feitos) return resposta({ erro: 'Não foi possível consultar' }, 502, origem);
  const antes = resumirPagamentos(feitos, pedido.partes.cartao);
  if (antes.situacao === 'aprovado') return resposta({ situacao: 'aprovado' }, 200, origem);
  if (antes.andamento) return resposta({ situacao: 'analise' }, 200, origem);
  if (feitos.length >= TENTATIVAS_CARTAO) return resposta({ erro: 'Muitas tentativas neste pedido. Fale com a gente no WhatsApp.' }, 429, origem);

  // Fecha o link do Mercado Pago desta parte: o cartão só pode ser cobrado por um caminho
  const link = pedido.links?.cartao?.match(/order_id=(\w+)/)?.[1];
  if (link && !pedido.linkCartaoFechado) {
    if (!await cancelarOrdem(env, link)) return resposta({ erro: 'Não foi possível abrir o pagamento no cartão. Tente de novo.' }, 502, origem);
    pedido.linkCartaoFechado = true;
    await env.MIRA.put(`pedido:${ref}`, JSON.stringify(pedido));
  }

  const [nome, ...resto] = pedido.nome.split(' ');
  const r = await fetch('https://api.mercadopago.com/v1/payments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${env.MP_ACCESS_TOKEN}`,
      'X-Idempotency-Key': `${ref}-${String(c.token).slice(0, 64)}`, // o mesmo envio repetido não cobra duas vezes
      ...(c.aparelho && { 'X-meli-session-id': String(c.aparelho).slice(0, 200) }), // ajuda a antifraude a aprovar
    },
    body: JSON.stringify({
      token: String(c.token),
      transaction_amount: pedido.partes.cartao, // o valor vem do pedido guardado, nunca do navegador
      installments: parcelas,
      payment_method_id: String(c.payment_method_id),
      ...(c.issuer_id && { issuer_id: String(c.issuer_id) }),
      external_reference: `${ref}-CARTAO`,
      statement_descriptor: 'MIRABEAUTY',
      description: `Parte no cartão: ${pedido.itens.map(i => `${i.qtd}x ${i.marca} ${i.nome}`).join(' + ')}`.slice(0, 250),
      payer: { email: String(c.payer.email).slice(0, 120), first_name: nome, last_name: resto.join(' ') || nome, ...(c.payer.identification?.number && { identification: { type: String(c.payer.identification.type), number: String(c.payer.identification.number) } }) },
      additional_info: { items: pedido.itens.map(i => ({ id: i.id, title: `${i.marca} ${i.nome}`.slice(0, 250), quantity: i.qtd, unit_price: i.unit })) },
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (d.status === 'approved') {
    return resposta({ situacao: 'aprovado' }, 200, origem);
  }
  if (['in_process', 'pending', 'authorized'].includes(d.status)) return resposta({ situacao: 'analise' }, 200, origem);
  console.log('Cartão recusado', ref, r.status, d.status_detail || JSON.stringify([d.message, d.cause]));
  return resposta({ situacao: 'recusado', motivo: d.status_detail || 'erro' }, 200, origem);
}

async function criarPedido(req, env, origem) {
  let corpo;
  try { corpo = await req.json(); } catch { return resposta({ erro: 'Pedido inválido' }, 400, origem); }
  if (corpo.pixDoPedido) {
    const ref = String(corpo.pixDoPedido);
    if (!/^MIRA-[A-Z0-9-]{5,40}-2X$/.test(ref)) return resposta({ erro: 'Pedido inválido' }, 400, origem);
    return gerarPixParte(env, ref, origem);
  }
  if (corpo.cartaoDoPedido) {
    const ref = String(corpo.cartaoDoPedido);
    if (!/^MIRA-[A-Z0-9-]{5,40}-2X$/.test(ref)) return resposta({ erro: 'Pedido inválido' }, 400, origem);
    return pagarCartaoParte(env, ref, corpo.cartao, origem);
  }
  const metodo = ['cartao', 'misto'].includes(corpo.metodo) ? corpo.metodo : 'pix';
  const lista = Array.isArray(corpo.itens) ? corpo.itens.slice(0, 50) : [];
  if (!lista.length) return resposta({ erro: 'Sacola vazia' }, 400, origem);
  const nome = String(corpo.nome || '').trim().slice(0, 80);
  let whatsapp = String(corpo.whatsapp || '').replace(/\D/g, '');
  if (whatsapp.length === 10 || whatsapp.length === 11) whatsapp = '55' + whatsapp;
  if (nome.length < 2) return resposta({ erro: 'Preencha seu nome' }, 400, origem);
  if (whatsapp.length < 12 || whatsapp.length > 13) return resposta({ erro: 'Confira seu WhatsApp com DDD' }, 400, origem);

  const [{ produtos, cupons }, banco] = await Promise.all([catalogo(), lerEstoque(env)]);
  const codigo = String(corpo.cupom || '').trim().toUpperCase();
  const cupom = codigo ? cupons[codigo] : null;
  // Nunca cobra o preço cheio calado de quem achava que tinha desconto
  if (codigo && !cupom) return resposta({ erro: `O cupom ${codigo} não vale mais`, cupomEncerrado: true }, 409, origem);
  const desconto = cupom?.desconto || 0;

  const itens = [], guardar = [];
  let totalPix = 0, totalCartao = 0;
  const comDesconto = v => Number(reais(v * (1 - desconto / 100)));
  for (const { id, qtd } of lista) {
    const p = produtos[id];
    const n = Math.floor(Number(qtd));
    if (!p || p.bloqueado || !(n >= 1)) return resposta({ erro: `Produto indisponível: ${id}` }, 400, origem);
    const tem = estoqueDe(banco, id, p);
    if (tem <= 0) return resposta({ erro: `${p.nome} esgotou` }, 400, origem);
    if (n > tem) return resposta({ erro: `Só temos ${tem} de ${p.nome}` }, 400, origem);
    const unit = comDesconto(metodo === 'pix' ? p.precoPix : p.preco);
    totalPix += comDesconto(p.precoPix) * n;
    totalCartao += comDesconto(p.preco) * n;
    itens.push({ title: `${p.marca} ${p.nome}`.slice(0, 256), unit_price: reais(unit), quantity: n, external_code: id.slice(0, 30) });
    guardar.push({ id, nome: p.nome, marca: p.marca, qtd: n, unit, estoqueSite: p.estoque });
  }
  let total = metodo === 'pix' ? totalPix : totalCartao;

  // Dividido: a parte do Pix usa o preço do Pix e o resto usa o preço do cartão, na proporção
  let partes = null;
  if (metodo === 'misto') {
    const pix = Number(reais(Number(corpo.valorPix)));
    if (!(pix >= PARTE_MINIMA && pix <= totalPix - PARTE_MINIMA)) {
      return resposta({ erro: `A parte no Pix precisa ser entre ${moeda(PARTE_MINIMA)} e ${moeda(totalPix - PARTE_MINIMA)}` }, 400, origem);
    }
    partes = { pix, cartao: Number(reais(totalCartao * (1 - pix / totalPix))) };
    if (partes.cartao < PARTE_MINIMA) return resposta({ erro: 'A parte no cartão ficou pequena demais' }, 400, origem);
    total = partes.pix + partes.cartao;
  }

  const ref = `MIRA-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 6)}${partes ? '-2X' : ''}`.toUpperCase();

  if (cupom?.limite != null) {
    // A mesma pessoa tentando de novo (ex.: trocou Pix por cartão) não gasta outra vaga
    const { results } = await env.DB.prepare("SELECT * FROM cupom_usos WHERE cupom = ? AND whatsapp = ? AND status = 'reservado' LIMIT 5").bind(codigo, whatsapp).all();
    for (const uso of results) await devolverVaga(env, uso);
    if (!await reservarCupom(env, codigo, cupom.limite, ref, whatsapp)) {
      return resposta({ erro: `O cupom ${codigo} já foi todo usado`, cupomEncerrado: true }, 409, origem);
    }
  }

  const ordens = [];
  let pixSite = null;
  if (partes) {
    const nomes = guardar.map(i => `${i.qtd}x ${i.marca} ${i.nome}`).join(' + ');
    // O Pix vem primeiro, no próprio site; o cartão fica por último (depois dele não falta nada,
    // então não importa se a cliente não voltar do Mercado Pago)
    for (const m of ['cartao', 'pix']) {
      if (m === 'pix' && corpo.pixNoSite) {
        pixSite = await cobrarPix(env, { ref: `${ref}-PIX`, valor: partes.pix, itens: guardar, prefixo: 'Parte no Pix: ', repetir: `${ref}-PIX` });
        if (pixSite) { ordens.push({ id: `pix:${pixSite.id}`, url: null }); continue; }
      }
      ordens.push(await criarOrdem(env, {
        ref: `${ref}-${m.toUpperCase()}`, volta: ref, metodo: m, total: partes[m],
        itens: [{ title: `Parte no ${m === 'pix' ? 'Pix' : 'cartão'}: ${nomes}`.slice(0, 256), unit_price: reais(partes[m]), quantity: 1, external_code: m }],
      }));
      if (ordens.at(-1).erro) break;
    }
  } else {
    // Pix aparece no próprio site; se não gerar, cai na página do Mercado Pago
    if (metodo === 'pix' && corpo.pixNoSite) pixSite = await cobrarPix(env, { ref, valor: Number(reais(total)), itens: guardar, repetir: ref });
    ordens.push(pixSite ? { id: `pix:${pixSite.id}`, url: null } : await criarOrdem(env, { ref, volta: ref, metodo, itens, total }));
  }

  const falha = ordens.find(o => o.erro);
  if (falha) {
    for (const o of ordens) if (o.id) await cancelarOrdem(env, o.id);
    if (cupom?.limite != null) await soltarCupom(env, ref);
    return resposta({ erro: 'Não foi possível abrir o pagamento', detalhe: falha.erro }, 502, origem);
  }
  if (cupom?.limite != null) await env.DB.prepare('UPDATE cupom_usos SET ordem = ? WHERE ref = ?').bind(ordens.map(o => o.id).join(','), ref).run();

  const criado = Date.now();
  await env.MIRA.put(`pedido:${ref}`, JSON.stringify({
    ref, status: 'pendente', criado: new Date(criado).toISOString(), metodo, nome, whatsapp,
    itens: guardar, total: Number(reais(total)), ...(pixSite && { pix: pixSite }), ...(partes && { partes, links: { cartao: ordens[0].url, pix: ordens[1].url } }), cupom: cupom ? codigo : null,
  }), { expirationTtl: 60 * 60 * 24 * 400 });
  await env.MIRA.put(`pend:${ref}`, '1', { metadata: { criado }, expirationTtl: 60 * 60 * 48 });

  return resposta({
    url: ordens[0].url, id: ordens[0].id, ref, total: reais(total), ...(pixSite && { codigo: pixSite.codigo }),
    ...(partes && { partes, urlPix: ordens[1].url }), // dividido: `url` é o cartão, que o site só mostra depois do Pix pago
  }, 200, origem);
}

export default {
  async fetch(req, env) {
    const origem = req.headers.get('Origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors(origem) });
    const q = new URL(req.url).searchParams;

    if (req.method === 'GET') {
      // Estoque real de cada produto: GET ?estoque
      if (q.has('estoque')) { const { _feitos, ...estoque } = await lerEstoque(env); return resposta(estoque, 200, origem); }

      // Cupom ainda vale? GET ?cupom=CODIGO
      if (q.has('cupom')) {
        const codigo = q.get('cupom').trim().toUpperCase();
        const c = (await catalogo()).cupons[codigo];
        return resposta({ valido: !!c && (c.limite == null || await vagasUsadas(env, codigo) < c.limite) }, 200, origem);
      }

      // Situação de um pedido: GET ?ref=MIRA-...
      const ref = q.get('ref') || '';
      if (!/^MIRA-[A-Z0-9-]{5,40}$/.test(ref)) return resposta({ erro: 'Pedido inválido' }, 400, origem);
      const pedido = await env.MIRA.get(`pedido:${ref}`, 'json');
      const s = await situacaoMP(env, ref, pedido);
      if (!s) return resposta({ erro: 'Não foi possível consultar' }, 502, origem);
      // Dividido: manda também os valores e os links, para o pedido continuar em qualquer aparelho
      const extra = s.partes && pedido?.partes ? { partes: s.partes, valores: pedido.partes, total: pedido.total, links: await linksPartes(env, pedido), codigo: pedido.pix?.codigo, vencido: pedido.status === 'cancelado' || undefined } : pedido?.metodo === 'pix' && pedido.pix && s.situacao === 'pendente' ? { codigo: pedido.pix.codigo, total: pedido.total } : {};
      return resposta({ situacao: s.situacao, ref, ...extra }, 200, origem);
    }
    if (req.method === 'POST') return criarPedido(req, env, origem);
    return resposta({ erro: 'Método não aceito' }, 405, origem);
  },

  async scheduled(evento, env, ctx) {
    ctx.waitUntil(conferirPendentes(env));
  },
};
