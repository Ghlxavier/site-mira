// Servidorzinho do pagamento (Cloudflare Worker).
// Guarda a chave do Mercado Pago (segredo MP_ACCESS_TOKEN, nunca no código)
// e cria o pagamento com os preços do próprio site, não com o que vem do navegador.

const SITE = 'https://mirabeautyimports.com.br';
const ORIGENS = [SITE, 'https://www.mirabeautyimports.com.br', 'http://localhost:5501'];
const PARCELAS = 3;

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
    status, headers: { 'Content-Type': 'application/json', ...cors(origem) },
  });
}

// Lê produtos e cupons direto dos arquivos publicados do site
async function catalogo() {
  const v = Date.now();
  const [prod, conf] = await Promise.all([
    fetch(`${SITE}/js/produtos.js?v=${v}`).then(r => r.text()),
    fetch(`${SITE}/js/config.js?v=${v}`).then(r => r.text()),
  ]);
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
      estoque: Number(campo(/estoque: (\d+)/) ?? 3),
      bloqueado: /emBreve: true|precoPendente: true/.test(linha),
    };
  }
  const cupons = {};
  for (const m of conf.matchAll(/codigo: '([^']+)', desconto: (\d+), ativo: (true|false)/g)) {
    if (m[3] === 'true') cupons[m[1].toUpperCase()] = Number(m[2]);
  }
  return { produtos, cupons };
}

const reais = v => (Math.round(v * 100) / 100).toFixed(2);

export default {
  async fetch(req, env) {
    const origem = req.headers.get('Origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors(origem) });
    // Consulta se um pedido já foi pago: GET ?ref=MIRA-...
    // (busca os pagamentos com essa referência; é o que mostra o Pix aprovado na hora)
    if (req.method === 'GET') {
      const ref = new URL(req.url).searchParams.get('ref') || '';
      if (!/^MIRA-[A-Z0-9-]{5,40}$/.test(ref)) return resposta({ erro: 'Pedido inválido' }, 400, origem);
      const r = await fetch(`https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(ref)}&sort=date_created&criteria=desc`, {
        headers: { 'Authorization': `Bearer ${env.MP_ACCESS_TOKEN}` },
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return resposta({ erro: 'Não foi possível consultar' }, 502, origem);
      const st = (d.results || []).map(p => p.status);
      const situacao = st.includes('approved') ? 'aprovado'
        : st.some(x => ['pending', 'in_process', 'authorized'].includes(x)) || !st.length ? 'pendente' : 'recusado';
      return resposta({ situacao, ref }, 200, origem);
    }
    if (req.method !== 'POST') return resposta({ erro: 'Use POST' }, 405, origem);

    let corpo;
    try { corpo = await req.json(); } catch { return resposta({ erro: 'Pedido inválido' }, 400, origem); }
    const metodo = corpo.metodo === 'cartao' ? 'cartao' : 'pix';
    const lista = Array.isArray(corpo.itens) ? corpo.itens.slice(0, 50) : [];
    if (!lista.length) return resposta({ erro: 'Sacola vazia' }, 400, origem);

    const { produtos, cupons } = await catalogo();
    const desconto = cupons[String(corpo.cupom || '').toUpperCase()] || 0;

    const itens = [];
    for (const { id, qtd } of lista) {
      const p = produtos[id];
      const n = Math.floor(Number(qtd));
      if (!p || p.bloqueado || !(n >= 1)) return resposta({ erro: `Produto indisponível: ${id}` }, 400, origem);
      if (n > p.estoque) return resposta({ erro: `Só temos ${p.estoque} de ${p.nome}` }, 400, origem);
      const base = metodo === 'pix' ? p.precoPix : p.preco;
      const unit = base * (1 - desconto / 100);
      itens.push({ title: `${p.marca} ${p.nome}`.slice(0, 256), unit_price: reais(unit), quantity: n, external_code: id.slice(0, 30) });
    }
    const total = itens.reduce((s, i) => s + Number(i.unit_price) * i.quantity, 0);

    const ref = `MIRA-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 6)}`.toUpperCase();
    const pedido = {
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
          : {
              not_allowed_types: ['bank_transfer', 'ticket'],
              max_installments: PARCELAS,
            },
      },
    };
    if (corpo.email) pedido.payer = { email: String(corpo.email).slice(0, 120) };

    const r = await fetch('https://api.mercadopago.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${env.MP_ACCESS_TOKEN}`,
        'X-Idempotency-Key': crypto.randomUUID(),
      },
      body: JSON.stringify(pedido),
    });
    const dados = await r.json().catch(() => ({}));
    if (!r.ok || !dados.checkout_url) {
      console.log('Mercado Pago recusou', r.status, JSON.stringify(dados));
      return resposta({ erro: 'Não foi possível abrir o pagamento', detalhe: dados.errors || dados.message || r.status }, 502, origem);
    }
    return resposta({ url: dados.checkout_url, id: dados.id, ref, total: reais(total) }, 200, origem);
  },
};
