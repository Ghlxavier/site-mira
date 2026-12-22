// ================== Utilidades ==================
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app');

const moeda = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const catPorId = id => CATEGORIAS.find(c => c.id === id);
const produtoPorId = id => PRODUTOS.find(p => p.id === id);
// Só aparece no site o que tem produto cadastrado (categorias, subcategorias, Nacionais, Ofertas)
const CATS = CATEGORIAS
  .map(c => ({ ...c, subs: c.subs.filter(s => PRODUTOS.some(p => p.categoria === c.id && p.sub === s)) }))
  .filter(c => PRODUTOS.some(p => p.categoria === c.id));
const TEM_NACIONAL = PRODUTOS.some(p => p.origem === 'nacional');
const TEM_OFERTA = PRODUTOS.some(p => p.precoAntigo);
const MARCAS = [...new Set(PRODUTOS.map(p => p.marca))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
const marcaPorSlug = s => MARCAS.find(m => slug(m) === s);

function lerStorage(chave, padrao) {
  try { return JSON.parse(localStorage.getItem(chave)) ?? padrao; } catch { return padrao; }
}
function salvarStorage(chave, valor) {
  try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* sem storage */ }
}

let sacola = lerStorage('mira-sacola', []);   // [{id, qtd, cor}]
let favoritos = lerStorage('mira-favoritos', []); // [id]
let cupomCodigo = lerStorage('mira-cupom', null);

// ---------- Estoque ----------
// Produto "em breve" ou ainda sem preço não pode ser comprado
const bloqueado = p => !!(p.emBreve || p.precoPendente);
const estoqueDe = p => bloqueado(p) ? 0 : (p.estoque ?? LOJA.estoquePadrao);
const naSacola = id => sacola.filter(i => i.id === id).reduce((s, i) => s + i.qtd, 0);
const disponivel = p => Math.max(0, estoqueDe(p) - naSacola(p.id));
const unidades = n => `${n} ${n === 1 ? 'unidade' : 'unidades'}`;
const rotuloIndisponivel = p => p.emBreve ? 'Em breve' : p.precoPendente ? 'Preço em breve' : 'Esgotado';

function avisoEstoque(p) {
  const e = estoqueDe(p);
  if (e <= 0) return `<span class="stock stock-out">${rotuloIndisponivel(p)}</span>`;
  if (e === 1) return '<span class="stock stock-last">Última unidade!</span>';
  return '';
}

// ---------- Cupom ----------
const pixDe = p => p.precoPix ?? p.preco;
// Ordena por preço; produto sem preço vai sempre para o fim da lista
const porPreco = (a, b, sentido) => (!!a.precoPendente - !!b.precoPendente) || (a.precoPendente ? 0 : sentido * (pixDe(a) - pixDe(b)));
const cupomPorCodigo = c => CUPONS.find(x => x.ativo && x.codigo.toUpperCase() === String(c || '').trim().toUpperCase());

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

// ================== Componentes ==================
function estrelas(nota) {
  const cheias = Math.round(nota);
  return `<span class="stars" aria-label="Nota ${nota} de 5">${'★'.repeat(cheias)}<span class="stars-off">${'★'.repeat(5 - cheias)}</span></span>`;
}

function precoHTML(p, grande = false) {
  const parcela = p.preco / LOJA.parcelasSemJuros;
  if (p.precoPix) return `<div class="price${grande ? ' price-lg' : ''}">
    <span class="price-now">${moeda(p.precoPix)}</span><span class="price-pix">no Pix</span>
    <span class="price-inst">ou ${moeda(p.preco)} no cartão${grande ? `, em até ${LOJA.parcelasSemJuros}x de ${moeda(parcela)}` : ''}</span>
  </div>`;
  return `<div class="price${grande ? ' price-lg' : ''}">
    ${p.precoAntigo ? `<span class="price-old">${moeda(p.precoAntigo)}</span>` : ''}
    <span class="price-now">${moeda(p.preco)}</span>
    ${grande || p.preco >= 60 ? `<span class="price-inst">ou ${LOJA.parcelasSemJuros}x de ${moeda(parcela)}</span>` : ''}
  </div>`;
}

function cardProduto(p) {
  const fav = favoritos.includes(p.id);
  const selos = [];
  if (p.precoAntigo) selos.push(`<span class="tag tag-sale">-${Math.round((1 - p.preco / p.precoAntigo) * 100)}%</span>`);
  if (p.novo) selos.push('<span class="tag tag-new">Novo</span>');
  if (p.maisVendido) selos.push('<span class="tag tag-best">Mais vendido</span>');
  const esgotado = estoqueDe(p) <= 0;
  const segunda = fotosProduto(p).length > 1;
  return `<article class="card${esgotado ? ' card-out' : ''}">
    <a href="#/produto/${p.id}" class="card-img${segunda ? ' has-2' : ''}">${imagemProduto(p)}${segunda ? `<span class="img-2">${imagemProduto(p, 1)}</span>` : ''}</a>
    <div class="card-tags">${selos.join('')}</div>
    <button class="fav-btn${fav ? ' on' : ''}" data-fav="${p.id}" aria-label="${fav ? 'Remover dos' : 'Adicionar aos'} favoritos">
      <svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>
    </button>
    <div class="card-body">
      <a href="#/loja?marca=${slug(p.marca)}" class="card-brand">${esc(p.marca)}</a>
      <a href="#/produto/${p.id}" class="card-name">${esc(p.nome)}</a>
      ${p.avaliacao ? `<div class="card-rating">${estrelas(p.avaliacao)} <span>(${p.avaliacoes.toLocaleString('pt-BR')})</span></div>` : ''}
      <div class="card-origin origin-${p.origem}">${p.origem === 'importado' ? 'Importado' : 'Nacional'}</div>
      ${p.precoPendente ? '' : precoHTML(p)}
      ${avisoEstoque(p)}
    </div>
      <button class="btn btn-add" data-add="${p.id}"${esgotado ? ' disabled' : ''}>${esgotado ? rotuloIndisponivel(p) : 'Adicionar à sacola'}</button>
  </article>`;
}

function trilho(titulo, lista, link) {
  if (!lista.length) return '';
  return `<section class="section container">
    <div class="section-head">
      <h2>${titulo}</h2>
      ${link ? `<a href="${link}" class="link-more">Ver tudo →</a>` : ''}
    </div>
    <div class="rail">${lista.map(cardProduto).join('')}</div>
  </section>`;
}

// ================== Navegação ==================
function montarNav() {
  const destaquesMarcas = cat => [...new Set(PRODUTOS.filter(p => p.categoria === cat.id).map(p => p.marca))].slice(0, 6);
  const itens = CATS.map(c => `
    <div class="nav-item">
      <a href="#/loja?cat=${c.id}" class="nav-link">${c.nome}</a>
      <div class="mega">
        <div class="mega-inner container">
          <div class="mega-col">
            <h5>${c.nome}</h5>
            <a href="#/loja?cat=${c.id}">Ver tudo</a>
            ${c.subs.map(s => `<a href="#/loja?cat=${c.id}&sub=${slug(s)}">${s}</a>`).join('')}
          </div>
          <div class="mega-col">
            <h5>Marcas em destaque</h5>
            ${destaquesMarcas(c).map(m => `<a href="#/loja?cat=${c.id}&marca=${slug(m)}">${esc(m)}</a>`).join('')}
          </div>
          <div class="mega-col">
            <h5>Por origem</h5>
            ${TEM_NACIONAL ? `<a href="#/loja?cat=${c.id}&origem=nacional">Nacionais</a>` : ''}
            <a href="#/loja?cat=${c.id}&origem=importado">Importados</a>
          </div>
        </div>
      </div>
    </div>`).join('');
  $('#nav-inner').innerHTML = itens + `
    <div class="nav-item"><a href="#/marcas" class="nav-link">Marcas</a></div>
    ${TEM_NACIONAL ? '<div class="nav-item"><a href="#/loja?origem=nacional" class="nav-link">Nacionais</a></div>' : ''}
    <div class="nav-item"><a href="#/loja?origem=importado" class="nav-link">Importados</a></div>
    <div class="nav-item"><a href="#/loja?ordem=novidades" class="nav-link">Novidades</a></div>
    ${TEM_OFERTA ? '<div class="nav-item"><a href="#/loja?ofertas=1" class="nav-link nav-sale">Ofertas</a></div>' : ''}`;

  $('#menu-body').innerHTML = CATS.map(c => `
    <details class="m-group">
      <summary>${c.nome}</summary>
      <a href="#/loja?cat=${c.id}">Ver tudo</a>
      ${c.subs.map(s => `<a href="#/loja?cat=${c.id}&sub=${slug(s)}">${s}</a>`).join('')}
    </details>`).join('') + `
    <a class="m-link" href="#/marcas">Marcas de A a Z</a>
    ${TEM_NACIONAL ? '<a class="m-link" href="#/loja?origem=nacional">Nacionais</a>' : ''}
    <a class="m-link" href="#/loja?origem=importado">Importados</a>
    <a class="m-link" href="#/loja?ordem=novidades">Novidades</a>
    ${TEM_OFERTA ? '<a class="m-link nav-sale" href="#/loja?ofertas=1">Ofertas</a>' : ''}
    <a class="m-link" href="#/favoritos">Meus favoritos</a>`;

  if (!TEM_NACIONAL) document.querySelectorAll('[data-so="nacional"]').forEach(e => e.remove());
  if (!TEM_OFERTA) document.querySelectorAll('[data-so="oferta"]').forEach(e => e.remove());
  $('#footer-cats').innerHTML = CATS.map(c => `<li><a href="#/loja?cat=${c.id}">${c.nome}</a></li>`).join('');
}

// ================== Páginas ==================
function paginaInicio() {
  const slides = [
    { titulo: 'Beleza importada, pertinho de você', texto: 'Cuidados com o corpo das marcas que você ama, 100% originais.', link: '#/loja?origem=importado', cta: 'Ver importados' },
    { titulo: 'Peças limitadas, escolhidas a dedo', texto: 'Cada produto chega em poucas unidades. Viu, amou? Garanta o seu.', link: '#/loja?ordem=novidades', cta: 'Ver novidades' },
    { titulo: 'Atendimento de pertinho', texto: 'Tire suas dúvidas direto pelo WhatsApp.', link: '#/loja', cta: 'Ver todos os produtos' },
  ];
  // Produtos com foto primeiro, para ilustrar o banner
  const vitrine = [...PRODUTOS].sort((a, b) => fotosProduto(b).length - fotosProduto(a).length).slice(0, 3);
  const arteBanner = i => vitrine.length
    ? `<div class="hero-art hero-art-${vitrine.length}">${vitrine.map((_, j) => vitrine[(i + j) % vitrine.length]).map(p => `<div class="hero-prod">${imagemProduto(p)}</div>`).join('')}</div>`
    : '<div class="hero-art hero-art-1"><div class="hero-prod"><img src="assets/logo.jpg" alt="Mira Beauty & Imports"></div></div>';
  const primeiroDe = filtro => PRODUTOS.find(filtro);
  const tiles = [
    // Enquanto só existe uma categoria, os atalhos são as subcategorias dela
    ...(CATS.length === 1
      ? CATS[0].subs.map(s => ({ nome: s, link: `#/loja?cat=${CATS[0].id}&sub=${slug(s)}`, p: primeiroDe(p => p.categoria === CATS[0].id && p.sub === s) }))
      : CATS.map(c => ({ nome: c.nome, link: `#/loja?cat=${c.id}`, p: primeiroDe(p => p.categoria === c.id) }))),
    TEM_NACIONAL && { nome: 'Nacionais', link: '#/loja?origem=nacional', p: primeiroDe(p => p.origem === 'nacional') },
    TEM_NACIONAL && { nome: 'Importados', link: '#/loja?origem=importado', p: primeiroDe(p => p.origem === 'importado') },
  ].filter(t => t && t.p);

  app.innerHTML = `
    <section class="hero">
      <div class="hero-track" id="hero-track">
        ${slides.map((s, i) => `
          <div class="hero-slide hero-${i}">
            <div class="container hero-inner">
              <div class="hero-text">
                <span class="eyebrow">Mira Beauty &amp; Imports</span>
                <h1>${s.titulo}</h1>
                <p>${s.texto}</p>
                <a href="${s.link}" class="btn btn-light">${s.cta}</a>
              </div>
              ${arteBanner(i)}
            </div>
          </div>`).join('')}
      </div>
      <div class="hero-dots" id="hero-dots">${slides.map((_, i) => `<button aria-label="Banner ${i + 1}" data-slide="${i}"></button>`).join('')}</div>
    </section>

    ${tiles.length ? `<section class="section container">
      <div class="section-head"><h2>Compre por categoria</h2></div>
      <div class="cat-tiles">
        ${tiles.map(t => `<a href="${t.link}" class="cat-tile"><span class="cat-circle">${imagemProduto(t.p)}</span><span>${t.nome}</span></a>`).join('')}
      </div>
    </section>` : ''}

    ${trilho('Mais vendidos', PRODUTOS.filter(p => p.maisVendido), '#/loja?ordem=avaliados')}

    <section class="section container promo-duo${TEM_NACIONAL ? '' : ' promo-uma'}">
      <a href="#/loja?origem=importado" class="promo promo-wine">
        <span class="eyebrow">Direto de fora</span>
        <h3>Importados</h3>
        <p>As marcas internacionais mais desejadas, 100% originais.</p>
        <span class="link-more">Explorar →</span>
      </a>
      ${TEM_NACIONAL ? `<a href="#/loja?origem=nacional" class="promo promo-blush">
        <span class="eyebrow">Feito no Brasil</span>
        <h3>Nacionais</h3>
        <p>Qualidade incrível das marcas brasileiras que a gente ama.</p>
        <span class="link-more">Explorar →</span>
      </a>` : ''}
    </section>

    ${trilho('Novidades', PRODUTOS.filter(p => p.novo), '#/loja?ordem=novidades')}

    <section class="section container">
      <div class="section-head"><h2>Marcas que amamos</h2><a href="#/marcas" class="link-more">Todas as marcas →</a></div>
      <div class="brand-chips">${MARCAS.map(m => `<a href="#/loja?marca=${slug(m)}" class="brand-chip">${esc(m)}</a>`).join('')}</div>
    </section>

    ${trilho('Ofertas', PRODUTOS.filter(p => p.precoAntigo), '#/loja?ofertas=1')}

    <section class="perks">
      <div class="container perks-grid">
        ${LOJA.freteGratisAcima ? `<div class="perk"><strong>Frete grátis</strong><span>em compras acima de ${moeda(LOJA.freteGratisAcima)}</span></div>` : `<div class="perk"><strong>${esc(LOJA.entrega)}</strong><span>combinada pelo WhatsApp</span></div>`}
        <div class="perk"><strong>${LOJA.parcelasSemJuros}x sem juros</strong><span>no cartão de crédito</span></div>
        <div class="perk"><strong>100% originais</strong><span>procedência garantida</span></div>
        <div class="perk"><strong>Atendimento</strong><span>pelo WhatsApp e Instagram</span></div>
      </div>
    </section>`;

  iniciarHero(slides.length);
}

function iniciarHero(total) {
  let atual = 0;
  const track = $('#hero-track'), dots = $$('#hero-dots button');
  const ir = i => {
    atual = (i + total) % total;
    track.style.transform = `translateX(-${atual * 100}%)`;
    dots.forEach((d, j) => d.classList.toggle('on', j === atual));
  };
  dots.forEach(d => d.addEventListener('click', () => { ir(+d.dataset.slide); reiniciar(); }));
  const reiniciar = () => { clearInterval(iniciarHero._t); iniciarHero._t = setInterval(() => ir(atual + 1), 6000); };
  ir(0); reiniciar();
}

const FAIXAS_PRECO = [
  { id: 'ate-50', nome: 'Até R$ 50', min: 0, max: 50 },
  { id: '50-100', nome: 'R$ 50 a R$ 100', min: 50, max: 100 },
  { id: '100-200', nome: 'R$ 100 a R$ 200', min: 100, max: 200 },
  { id: '200-mais', nome: 'Acima de R$ 200', min: 200, max: Infinity },
];

function paginaLoja(params) {
  const cat = catPorId(params.get('cat'));
  const subSlug = params.get('sub');
  const sub = cat && cat.subs.find(s => slug(s) === subSlug);
  const marcasSel = (params.get('marca') || '').split(',').filter(Boolean);
  const origem = params.get('origem');
  const faixa = FAIXAS_PRECO.find(f => f.id === params.get('preco'));
  const ofertas = params.get('ofertas') === '1';
  const q = params.get('q') || '';
  const ordem = params.get('ordem') || 'relevancia';

  // Base sem filtro de marca/preço, para mostrar contagens nos filtros
  let base = PRODUTOS.filter(p =>
    (!cat || p.categoria === cat.id) &&
    (!sub || p.sub === sub) &&
    (!origem || p.origem === origem) &&
    (!ofertas || p.precoAntigo) &&
    (!q || norm(`${p.nome} ${p.marca} ${p.sub} ${catPorId(p.categoria).nome} ${p.origem}`).includes(norm(q)))
  );
  let lista = base.filter(p =>
    (!marcasSel.length || marcasSel.includes(slug(p.marca))) &&
    (!faixa || (pixDe(p) >= faixa.min && pixDe(p) < faixa.max))
  );

  const ordenar = {
    relevancia: (a, b) => (b.maisVendido | 0) - (a.maisVendido | 0) || (b.avaliacoes || 0) - (a.avaliacoes || 0),
    'menor-preco': (a, b) => porPreco(a, b, 1),
    'maior-preco': (a, b) => porPreco(a, b, -1),
    avaliados: (a, b) => (b.avaliacao || 0) - (a.avaliacao || 0) || (b.avaliacoes || 0) - (a.avaliacoes || 0),
    novidades: (a, b) => (b.novo | 0) - (a.novo | 0),
  };
  lista = [...lista].sort(ordenar[ordem] || ordenar.relevancia);

  const marcaUnica = marcasSel.length === 1 ? marcaPorSlug(marcasSel[0]) : null;
  const titulo = q ? `Resultados para “${esc(q)}”`
    : sub ? sub
    : cat ? cat.nome
    : marcaUnica ? esc(marcaUnica)
    : ofertas ? 'Ofertas'
    : origem === 'nacional' ? 'Nacionais'
    : origem === 'importado' ? 'Importados'
    : ordem === 'novidades' ? 'Novidades'
    : 'Todos os produtos';

  const link = (mudancas) => {
    const np = new URLSearchParams(params);
    Object.entries(mudancas).forEach(([k, v]) => (v == null || v === '') ? np.delete(k) : np.set(k, v));
    const s = np.toString();
    return '#/loja' + (s ? '?' + s : '');
  };
  const marcasBase = [...new Set(base.map(p => p.marca))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const toggleMarca = m => {
    const s = slug(m);
    const nova = marcasSel.includes(s) ? marcasSel.filter(x => x !== s) : [...marcasSel, s];
    return link({ marca: nova.join(',') });
  };
  const ativos = [
    cat && { nome: cat.nome, href: link({ cat: null, sub: null }) },
    sub && { nome: sub, href: link({ sub: null }) },
    origem && { nome: origem === 'nacional' ? 'Nacionais' : 'Importados', href: link({ origem: null }) },
    faixa && { nome: faixa.nome, href: link({ preco: null }) },
    ofertas && { nome: 'Ofertas', href: link({ ofertas: null }) },
    q && { nome: `“${esc(q)}”`, href: link({ q: null }) },
    ...marcasSel.map(s => ({ nome: esc(marcaPorSlug(s) || s), href: toggleMarca(marcaPorSlug(s) || s) })),
  ].filter(Boolean);

  app.innerHTML = `
    <div class="container shop">
      <nav class="crumbs"><a href="#/">Início</a> / ${cat ? `<a href="#/loja?cat=${cat.id}">${cat.nome}</a>${sub ? ' / ' + sub : ''}` : titulo}</nav>
      <div class="shop-head">
        <h1>${titulo}</h1>
        <span class="muted">${lista.length} ${lista.length === 1 ? 'produto' : 'produtos'}</span>
      </div>
      <div class="shop-bar">
        <button class="btn btn-outline filters-toggle" data-action="toggle-filters">
          <svg viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M10 18h4"/></svg> Filtrar
        </button>
        <label class="sort">Ordenar por
          <select id="sort">
            ${[['relevancia', 'Relevância'], ['avaliados', 'Mais bem avaliados'], ['menor-preco', 'Menor preço'], ['maior-preco', 'Maior preço'], ['novidades', 'Novidades']]
              .map(([v, n]) => `<option value="${v}"${v === ordem ? ' selected' : ''}>${n}</option>`).join('')}
          </select>
        </label>
      </div>
      ${ativos.length ? `<div class="active-filters">${ativos.map(a => `<a href="${a.href}" class="chip">${a.nome} ✕</a>`).join('')}<a href="#/loja" class="link-clear">Limpar tudo</a></div>` : ''}
      <div class="shop-grid">
        <aside class="filters" id="filters">
          <div class="filters-head"><strong>Filtros</strong><button class="icon-btn" data-action="toggle-filters" aria-label="Fechar filtros"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
          <div class="f-group">
            <h4>Categoria</h4>
            ${CATS.map(c => `
              <a href="${link({ cat: cat && cat.id === c.id ? null : c.id, sub: null })}" class="f-opt${cat && cat.id === c.id ? ' on' : ''}">${c.nome}</a>
              ${cat && cat.id === c.id ? `<div class="f-subs">${c.subs.map(s => `<a href="${link({ sub: sub === s ? null : slug(s) })}" class="f-opt${sub === s ? ' on' : ''}">${s}</a>`).join('')}</div>` : ''}
            `).join('')}
          </div>
          ${TEM_NACIONAL ? `<div class="f-group">
            <h4>Origem</h4>
            ${[['nacional', 'Nacionais'], ['importado', 'Importados']].map(([v, n]) => `<a href="${link({ origem: origem === v ? null : v })}" class="f-check${origem === v ? ' on' : ''}"><span class="box"></span>${n}</a>`).join('')}
          </div>` : ''}
          <div class="f-group">
            <h4>Marca</h4>
            <div class="f-scroll">
              ${marcasBase.map(m => `<a href="${toggleMarca(m)}" class="f-check${marcasSel.includes(slug(m)) ? ' on' : ''}"><span class="box"></span>${esc(m)} <span class="muted">(${base.filter(p => p.marca === m).length})</span></a>`).join('')}
            </div>
          </div>
          <div class="f-group">
            <h4>Preço</h4>
            ${FAIXAS_PRECO.map(f => `<a href="${link({ preco: faixa && faixa.id === f.id ? null : f.id })}" class="f-check${faixa && faixa.id === f.id ? ' on' : ''}"><span class="box"></span>${f.nome}</a>`).join('')}
          </div>
          ${TEM_OFERTA ? `<div class="f-group">
            <a href="${link({ ofertas: ofertas ? null : '1' })}" class="f-check${ofertas ? ' on' : ''}"><span class="box"></span>Somente ofertas</a>
          </div>` : ''}
        </aside>
        <div>
          ${lista.length ? `<div class="grid">${lista.map(cardProduto).join('')}</div>` : `
            <div class="empty">
              <h3>${q || ativos.length > 1 ? 'Nenhum produto encontrado' : 'Em breve por aqui'}</h3>
              <p>${q || ativos.length > 1 ? 'Tente remover alguns filtros ou buscar por outro termo.' : 'Estamos preparando novidades. Acompanhe no Instagram @mira_beauty_imports.'}</p>
              <a href="#/loja" class="btn">Ver todos os produtos</a>
            </div>`}
        </div>
      </div>
    </div>`;

  $('#sort').addEventListener('change', e => { location.hash = link({ ordem: e.target.value === 'relevancia' ? null : e.target.value }); });
}

function paginaMarcas() {
  const grupos = {};
  MARCAS.forEach(m => {
    const l = norm(m)[0].toUpperCase();
    (grupos[l] = grupos[l] || []).push(m);
  });
  const letras = Object.keys(grupos).sort();
  app.innerHTML = `
    <div class="container page">
      <nav class="crumbs"><a href="#/">Início</a> / Marcas</nav>
      <h1 class="page-title">Marcas de A a Z</h1>
      <div class="az-index">${letras.map(l => `<a href="#az-${l}" data-scroll="az-${l}">${l}</a>`).join('')}</div>
      <div class="az">
        ${letras.map(l => `
          <div class="az-group" id="az-${l}">
            <h2>${l}</h2>
            <div class="az-list">
              ${grupos[l].map(m => {
                const ps = PRODUTOS.filter(p => p.marca === m);
                const origem = ps[0].origem === 'importado' ? 'Importada' : 'Nacional';
                return `<a href="#/loja?marca=${slug(m)}" class="az-brand"><strong>${esc(m)}</strong><span class="muted">${origem} · ${ps.length} ${ps.length === 1 ? 'produto' : 'produtos'}</span></a>`;
              }).join('')}
            </div>
          </div>`).join('')}
      </div>
    </div>`;
}

function paginaProduto(id) {
  const p = produtoPorId(id);
  if (!p) return paginaNaoEncontrada();
  const cat = catPorId(p.categoria);
  const fav = favoritos.includes(p.id);
  const relacionados = PRODUTOS.filter(x => x.id !== p.id && x.categoria === p.categoria)
    .sort((a, b) => (b.sub === p.sub) - (a.sub === p.sub) || (b.avaliacoes || 0) - (a.avaliacoes || 0)).slice(0, 10);
  const daMarca = PRODUTOS.filter(x => x.id !== p.id && x.marca === p.marca);

  app.innerHTML = `
    <div class="container page">
      <nav class="crumbs"><a href="#/">Início</a> / <a href="#/loja?cat=${cat.id}">${cat.nome}</a> / <a href="#/loja?cat=${cat.id}&sub=${slug(p.sub)}">${p.sub}</a></nav>
      <div class="pdp">
        <div class="pdp-gallery">
          <div class="pdp-img" id="pdp-img">${imagemProduto(p)}</div>
          ${fotosProduto(p).length > 1 ? `<div class="pdp-thumbs">${fotosProduto(p).map((_, i) => `<button class="pdp-thumb${i === 0 ? ' on' : ''}" data-foto="${i}" aria-label="Foto ${i + 1}">${imagemProduto(p, i)}</button>`).join('')}</div>` : ''}
        </div>
        <div class="pdp-info">
          <a href="#/loja?marca=${slug(p.marca)}" class="pdp-brand">${esc(p.marca)}</a>
          <h1>${esc(p.nome)}</h1>
          ${p.avaliacao ? `<div class="card-rating">${estrelas(p.avaliacao)} <span>${p.avaliacao.toFixed(1)} · ${p.avaliacoes.toLocaleString('pt-BR')} avaliações</span></div>` : ''}
          <div class="pdp-meta"><span class="pill origin-${p.origem}">${p.origem === 'importado' ? 'Importado' : 'Nacional'}</span><span class="pill">${esc(p.tamanho)}</span></div>
          ${p.precoPendente ? '' : precoHTML(p, true)}
          ${avisoEstoque(p)}
          ${p.notas ? `<div class="notes"><span class="label">Notas:</span>${p.notas.map(n => `<span class="pill">${esc(n)}</span>`).join('')}</div>` : ''}
          ${p.cores && p.forma !== 'paleta' ? `
            <div class="swatches">
              <span class="label">Cor:</span>
              ${p.cores.map((c, i) => `<button class="swatch${i === 0 ? ' on' : ''}" style="--c:${c}" data-cor="${c}" aria-label="Cor ${i + 1}"></button>`).join('')}
            </div>` : ''}
          <div class="pdp-buy">
            ${bloqueado(p) ? '' : `<div class="qty">
              <button data-qty="-1" aria-label="Diminuir">−</button>
              <span id="qty">1</span>
              <button data-qty="1" aria-label="Aumentar">+</button>
            </div>`}
            <button class="btn btn-big" id="pdp-add"${estoqueDe(p) <= 0 ? ' disabled' : ''}>${estoqueDe(p) <= 0 ? rotuloIndisponivel(p) : 'Adicionar à sacola'}</button>
            <button class="fav-btn fav-lg${fav ? ' on' : ''}" data-fav="${p.id}" aria-label="Favoritar">
              <svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>
            </button>
          </div>
          <p class="ship-note">${LOJA.freteGratisAcima ? `Frete grátis em compras acima de ${moeda(LOJA.freteGratisAcima)}` : `${esc(LOJA.entrega)}, combinada pelo WhatsApp`}</p>
          <details class="acc" open><summary>Sobre o produto</summary><p>${esc(p.descricao)}</p></details>
          <details class="acc"><summary>Detalhes</summary>
            <ul class="specs">
              <li><span>Marca</span><span>${esc(p.marca)}</span></li>
              <li><span>Categoria</span><span>${cat.nome} · ${p.sub}</span></li>
              <li><span>Origem</span><span>${p.origem === 'importado' ? 'Importado' : 'Nacional'}</span></li>
              <li><span>Conteúdo</span><span>${esc(p.tamanho)}</span></li>
            </ul>
          </details>
          <details class="acc"><summary>Entrega e trocas</summary><p>${esc(LOJA.entrega)}, combinada pelo WhatsApp depois do pedido. Trocas em até 7 dias após o recebimento para produtos lacrados.</p></details>
        </div>
      </div>
    </div>
    ${trilho(`Mais de ${esc(p.marca)}`, daMarca, `#/loja?marca=${slug(p.marca)}`)}
    ${trilho('Você também pode gostar', relacionados, `#/loja?cat=${cat.id}`)}`;

  let qtd = 1, cor = p.cores && p.forma !== 'paleta' ? p.cores[0] : null;
  $$('[data-qty]').forEach(b => b.addEventListener('click', () => {
    const max = Math.max(1, disponivel(p));
    if (qtd + +b.dataset.qty > max) toast(`Temos só ${unidades(estoqueDe(p))} deste produto`);
    qtd = Math.max(1, Math.min(max, qtd + +b.dataset.qty));
    $('#qty').textContent = qtd;
  }));
  $$('[data-foto]').forEach(b => b.addEventListener('click', () => {
    $$('[data-foto]').forEach(t => t.classList.remove('on'));
    b.classList.add('on');
    $('#pdp-img').innerHTML = imagemProduto(p, +b.dataset.foto);
  }));
  $$('.swatch').forEach(b => b.addEventListener('click', () => {
    $$('.swatch').forEach(s => s.classList.remove('on'));
    b.classList.add('on'); cor = b.dataset.cor;
  }));
  $('#pdp-add').addEventListener('click', () => adicionarSacola(p.id, qtd, cor));
}

function paginaFavoritos() {
  const lista = favoritos.map(produtoPorId).filter(Boolean);
  app.innerHTML = `
    <div class="container page">
      <nav class="crumbs"><a href="#/">Início</a> / Favoritos</nav>
      <h1 class="page-title">Meus favoritos</h1>
      ${lista.length ? `<div class="grid grid-wide">${lista.map(cardProduto).join('')}</div>` : `
        <div class="empty">
          <h3>Você ainda não tem favoritos</h3>
          <p>Toque no coração dos produtos para salvá-los aqui.</p>
          <a href="#/loja" class="btn">Explorar produtos</a>
        </div>`}
    </div>`;
}

function paginaSobre() {
  app.innerHTML = `
    <div class="container page prose">
      <nav class="crumbs"><a href="#/">Início</a> / Sobre</nav>
      <h1 class="page-title">Sobre a Mira</h1>
      <p>A <strong>Mira Beauty &amp; Imports</strong> nasceu da paixão por beleza e do desejo de trazer para mais perto de você as marcas importadas que todo mundo ama, com curadoria, procedência garantida e um atendimento cheio de carinho.</p>
      <h2>Formas de pagamento</h2>
      <p>Pix, cartão de crédito em até ${LOJA.parcelasSemJuros}x sem juros e cartão de débito.</p>
      <h2>Entrega</h2>
      <p>${esc(LOJA.entrega)}, combinada pelo WhatsApp depois do pedido.</p>
      <h2>Trocas e devoluções</h2>
      <p>Você pode solicitar a troca em até 7 dias após o recebimento, para produtos lacrados e sem sinais de uso.</p>
      <h2>Fale com a gente</h2>
      <p>Atendimento pelo <a href="https://wa.me/${LOJA.whatsapp}" target="_blank" rel="noopener">WhatsApp</a> e pelo <a href="${LOJA.instagram}" target="_blank" rel="noopener">Instagram</a>.</p>
    </div>`;
}

function paginaNaoEncontrada() {
  app.innerHTML = `<div class="container page"><div class="empty"><h3>Página não encontrada</h3><a href="#/" class="btn">Voltar ao início</a></div></div>`;
}

// ================== Roteador ==================
function rotear() {
  const hash = location.hash.slice(1) || '/';
  const [caminhoBruto, query] = hash.split('?');
  const caminho = caminhoBruto.split('&')[0];
  const params = new URLSearchParams(query || '');
  const partes = caminho.split('/').filter(Boolean);
  fecharTudo();
  clearInterval(iniciarHero._t);

  if (!partes.length) paginaInicio();
  else if (partes[0] === 'loja') paginaLoja(params);
  else if (partes[0] === 'marcas') paginaMarcas();
  else if (partes[0] === 'produto') paginaProduto(partes[1]);
  else if (partes[0] === 'favoritos') paginaFavoritos();
  else if (partes[0] === 'sobre') paginaSobre();
  else if (partes[0] === 'pedido') paginaPedido();
  else if (partes[0] === 'pix') paginaPix();
  else paginaNaoEncontrada();

  $('#search-input').value = params.get('q') || '';
  $$('.nav-link').forEach(a => a.classList.toggle('active', location.hash === a.getAttribute('href') || location.hash.startsWith(a.getAttribute('href') + '&')));
  window.scrollTo(0, 0);
}

// ================== Sacola ==================
function salvarSacola() { salvarStorage('mira-sacola', sacola); atualizarContadores(); renderSacola(); }

function adicionarSacola(id, qtd = 1, cor = null) {
  const p = produtoPorId(id);
  const livre = disponivel(p);
  if (livre <= 0) {
    toast(estoqueDe(p) <= 0 ? 'Produto esgotado' : `Temos só ${unidades(estoqueDe(p))} e já estão na sua sacola`);
    return;
  }
  if (qtd > livre) toast(`Temos só ${unidades(estoqueDe(p))} deste produto`);
  qtd = Math.min(qtd, livre);
  const item = sacola.find(i => i.id === id && i.cor === cor);
  if (item) item.qtd += qtd;
  else sacola.push({ id, qtd, cor });
  salvarSacola();
  abrir('cart-drawer');
}

async function aplicarCupom(codigo) {
  const c = cupomPorCodigo(codigo);
  if (!c) { toast('Cupom inválido ou encerrado'); return; }
  if (c.limite && LOJA.pagamentoUrl) {
    // Se a consulta falhar, segue: o servidor confere de novo na hora de pagar
    const d = await fetch(`${LOJA.pagamentoUrl}?cupom=${encodeURIComponent(c.codigo)}`).then(r => r.json()).catch(() => ({}));
    if (d.valido === false) { toast('Este cupom já foi todo usado'); return; }
  }
  cupomCodigo = c.codigo;
  salvarStorage('mira-cupom', cupomCodigo);
  renderSacola();
  toast(`Cupom ${c.codigo} aplicado: ${c.desconto}% de desconto`);
}

function removerCupom() {
  cupomCodigo = null;
  salvarStorage('mira-cupom', null);
  renderSacola();
}

function renderSacola() {
  const { itens, cupom, pix, cartao } = resumoSacola();
  const falta = LOJA.freteGratisAcima - pix.total;
  const pct = Math.min(100, (pix.total / LOJA.freteGratisAcima) * 100);

  $('#cart-body').innerHTML = itens.length ? `
    ${LOJA.freteGratisAcima ? `<div class="ship-progress">
      <p>${falta > 0 ? `Faltam <strong>${moeda(falta)}</strong> para o frete grátis` : 'Você ganhou <strong>frete grátis</strong>!'}</p>
      <div class="bar"><span style="width:${pct}%"></span></div>
    </div>` : `<div class="ship-progress"><p>${esc(LOJA.entrega)}, combinada pelo WhatsApp.</p></div>`}
    ${itens.map((i, idx) => `
      <div class="cart-item">
        <a href="#/produto/${i.p.id}" class="cart-thumb">${imagemProduto(i.p)}</a>
        <div class="cart-info">
          <span class="card-brand">${esc(i.p.marca)}</span>
          <a href="#/produto/${i.p.id}" class="cart-name">${esc(i.p.nome)}</a>
          ${i.cor ? `<span class="cart-color"><span class="dot" style="background:${i.cor}"></span>Cor selecionada</span>` : ''}
          <div class="cart-row">
            <div class="qty qty-sm">
              <button data-cart-qty="${idx}" data-d="-1" aria-label="Diminuir">−</button>
              <span>${i.qtd}</span>
              <button data-cart-qty="${idx}" data-d="1" aria-label="Aumentar"${disponivel(i.p) <= 0 ? ' disabled' : ''}>+</button>
            </div>
            <strong>${moeda(pixDe(i.p) * i.qtd)}</strong>
          </div>
          ${estoqueDe(i.p) === 1 ? '<span class="stock stock-last">Última unidade!</span>' : ''}
          <button class="link-remove" data-cart-rm="${idx}">Remover</button>
        </div>
      </div>`).join('')}` : `
    <div class="empty empty-sm">
      <h3>Sua sacola está vazia</h3>
      <p>Que tal dar uma olhada nos mais vendidos?</p>
      <a href="#/loja" class="btn" data-action="close-all">Explorar produtos</a>
    </div>`;

  $('#cart-foot').innerHTML = itens.length ? `
    ${cupom ? `
      <div class="coupon-on">
        <span>Cupom <strong>${esc(cupom.codigo)}</strong> (${cupom.desconto}% off)</span>
        <button class="link-remove" data-action="remove-coupon">Remover</button>
      </div>` : `
      <form class="coupon" id="coupon-form">
        <input id="coupon-input" placeholder="Cupom de desconto" autocomplete="off" aria-label="Cupom de desconto">
        <button class="btn btn-outline" type="submit">Aplicar</button>
      </form>`}
    ${cupom ? `
      <div class="cart-line"><span>Subtotal</span><span>${moeda(pix.subtotal)}</span></div>
      <div class="cart-line cart-discount"><span>Desconto</span><span>− ${moeda(pix.desconto)}</span></div>` : ''}
    <div class="cart-total"><span>Total no Pix</span><strong>${moeda(pix.total)}</strong></div>
    <p class="muted small">ou ${moeda(cartao.total)} no cartão, em até ${LOJA.parcelasSemJuros}x de ${moeda(cartao.total / LOJA.parcelasSemJuros)}</p>
    ${LOJA.pagamentoUrl ? `
    <div class="cliente">
      <input id="cli-nome" placeholder="Seu nome" autocomplete="name" aria-label="Seu nome" value="${esc(cliente().nome || '')}">
      <input id="cli-whats" placeholder="Seu WhatsApp com DDD" inputmode="tel" autocomplete="tel" aria-label="Seu WhatsApp com DDD" value="${esc(cliente().whatsapp || '')}">
    </div>
    <div class="pay-btns">
      ${dividir !== null ? '' : `<button class="btn btn-big" data-pagar="pix">Pagar no Pix · ${moeda(pix.total)}</button>
      <button class="btn btn-big btn-outline" data-pagar="cartao">Pagar no cartão · até ${LOJA.parcelasSemJuros}x de ${moeda(cartao.total / LOJA.parcelasSemJuros)}</button>`}
      ${pix.total >= 2 * PARTE_MINIMA ? `<button class="btn-dividir" data-action="dividir" aria-expanded="${dividir !== null}">${dividir === null ? 'Pagar uma parte no Pix e outra no cartão' : 'Não quero dividir'}</button>` : ''}
    </div>
    ${dividir !== null ? `
    <div class="dividir">
      <label for="dividir-pix">Quanto você quer pagar no Pix?</label>
      <div class="dividir-valor"><span>R$</span><input id="dividir-pix" inputmode="decimal" autocomplete="off" value="${esc(dividir)}"></div>
      <div id="dividir-conta">${contaDividida()}</div>
    </div>` : ''}
    <p class="muted small pay-note">Pagamento seguro pelo Mercado Pago. Dúvidas? <a href="https://wa.me/${LOJA.whatsapp}" target="_blank" rel="noopener">Fale no WhatsApp</a></p>` : `
    <a class="btn btn-big btn-whats" href="${linkWhatsApp()}" target="_blank" rel="noopener">
      <svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 0 1-11.8 7L4 20l1.1-4A8 8 0 1 1 20 12z"/></svg>
      Finalizar pelo WhatsApp
    </a>`}` : '';
}

function resumoSacola() {
  const itens = sacola.map(i => ({ ...i, p: produtoPorId(i.id) })).filter(i => i.p);
  const cupom = cupomPorCodigo(cupomCodigo);
  const conta = preco => {
    const subtotal = itens.reduce((s, i) => s + preco(i.p) * i.qtd, 0);
    const desconto = cupom ? Math.round(subtotal * cupom.desconto) / 100 : 0;
    return { subtotal, desconto, total: subtotal - desconto };
  };
  return { itens, cupom, pix: conta(pixDe), cartao: conta(p => p.preco) };
}

function linkWhatsApp() {
  const { itens, cupom, pix, cartao } = resumoSacola();
  const linhas = itens.map(i => `• ${i.qtd}x ${i.p.marca} — ${i.p.nome}${i.cor && i.p.cores ? ` (tom ${i.p.cores.indexOf(i.cor) + 1})` : ''} — ${moeda(pixDe(i.p) * i.qtd)} no Pix`);
  const contas = (cupom ? `Cupom ${cupom.codigo} (${cupom.desconto}%): − ${moeda(pix.desconto)} no Pix\n` : '')
    + `*Total no Pix: ${moeda(pix.total)}*\nNo cartão: ${moeda(cartao.total)}`;
  const msg = `Olá, Mira! Quero fazer este pedido:\n\n${linhas.join('\n')}\n\n${contas}`;
  return `https://wa.me/${LOJA.whatsapp}?text=${encodeURIComponent(msg)}`;
}

// ================== Pagamento (Mercado Pago) ==================
function cliente() {
  try { return JSON.parse(localStorage.getItem('mira-cliente')) || {}; } catch { return {}; }
}
document.addEventListener('input', e => {
  if (e.target.id === 'cli-nome' || e.target.id === 'cli-whats') {
    localStorage.setItem('mira-cliente', JSON.stringify({ nome: $('#cli-nome')?.value.trim(), whatsapp: $('#cli-whats')?.value.trim() }));
  }
});

const PARTE_MINIMA = 5; // menor valor de cada parte (o servidor confere também)
let dividir = null; // texto digitado em "quanto no Pix"; null = não está dividindo

// A parte do Pix usa o preço do Pix; o resto usa o preço do cartão, na proporção
function partesDivididas() {
  const { pix, cartao } = resumoSacola();
  const t = String(dividir ?? '').replace(/[^\d.,]/g, '');
  const v = Math.round(Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t) * 100) / 100;
  if (!(v >= PARTE_MINIMA && v <= pix.total - PARTE_MINIMA)) return null;
  const c = Math.round(cartao.total * (1 - v / pix.total) * 100) / 100;
  return { pix: v, cartao: c, total: v + c };
}

function contaDividida() {
  const p = partesDivididas();
  if (!p) return `<p class="muted small">Digite um valor entre ${moeda(PARTE_MINIMA)} e ${moeda(resumoSacola().pix.total - PARTE_MINIMA)}.</p>`;
  return `
    <div class="cart-line"><span>1. No Pix</span><span>${moeda(p.pix)}</span></div>
    <div class="cart-line"><span>2. No cartão, até ${LOJA.parcelasSemJuros}x de ${moeda(p.cartao / LOJA.parcelasSemJuros)}</span><span>${moeda(p.cartao)}</span></div>
    <div class="cart-total"><span>Total</span><strong>${moeda(p.total)}</strong></div>
    <button class="btn btn-big" data-pagar="misto">Continuar</button>`;
}

function alternarDividir() {
  dividir = dividir === null ? String(Math.round(resumoSacola().pix.total / 2)) : null;
  renderSacola();
  if (dividir !== null) $('.dividir')?.scrollIntoView({ block: 'nearest' });
}
document.addEventListener('input', e => {
  if (e.target.id !== 'dividir-pix') return;
  dividir = e.target.value;
  $('#dividir-conta').innerHTML = contaDividida();
});

let abaMP = null; // aba do Mercado Pago aberta por esta página: { ref, janela }

const linkPedido = ref => `${location.pathname}?pagamento=pendente&ref=${encodeURIComponent(ref)}#/pedido`;

// Pedido dividido deste aparelho com só uma parte paga
async function pedidoPelaMetade() {
  let pedido = null;
  try { pedido = JSON.parse(localStorage.getItem('mira-pedido')); } catch {}
  if (pedido?.metodo !== 'misto' || pedido.confirmado || !(Date.now() - pedido.criado < 24 * 60 * 60 * 1000)) return null;
  const d = await fetch(`${LOJA.pagamentoUrl}?ref=${encodeURIComponent(pedido.ref)}`).then(r => r.json()).catch(() => ({}));
  if (d.situacao !== 'parcial') return null;
  const falta = d.partes?.pix === 'aprovado' ? 'cartao' : 'pix';
  return { ...pedido, falta: `${moeda(pedido.partes[falta])} no ${falta === 'pix' ? 'Pix' : 'cartão'}` };
}

async function pagar(metodo, botao) {
  const { itens, cupom } = resumoSacola();
  if (!itens.length) return;
  if (metodo === 'pix' && LOJA.pix?.chave) return pagarPixDireto();
  const { nome, whatsapp } = cliente();
  if (!nome || nome.length < 2) { toast('Preencha seu nome para continuar'); $('#cli-nome')?.focus(); return; }
  const fone = String(whatsapp || '').replace(/\D/g, '');
  if (fone.length < 10 || fone.length > 13) { toast('Preencha seu WhatsApp com DDD'); $('#cli-whats')?.focus(); return; }
  const partes = metodo === 'misto' ? partesDivididas() : null;
  if (metodo === 'misto' && !partes) return;
  $$('[data-pagar]').forEach(b => { b.disabled = true; });
  // Já tem um pedido com uma parte paga: termina aquele, não cobra de novo
  const aberto = await pedidoPelaMetade();
  if (aberto) { fecharTudo(); renderSacola(); location.href = linkPedido(aberto.ref); return; }
  botao.textContent = 'Abrindo o pagamento…';
  // A aba precisa ser aberta já no clique (senão o celular bloqueia); o endereço vem depois
  // (pedido dividido não abre nada agora: vai para a página com os dois passos)
  const janela = metodo === 'cartao' ? window.open('', '_blank') : null;
  try {
    const r = await fetch(LOJA.pagamentoUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metodo, nome, whatsapp: fone, cupom: cupom?.codigo, valorPix: partes?.pix, pixNoSite: true, itens: itens.map(i => ({ id: i.p.id, qtd: i.qtd })) }),
    });
    const d = await r.json().catch(() => ({}));
    if (d.cupomEncerrado) removerCupom();
    if (!r.ok || !(d.url || d.codigo)) throw new Error(d.erro || '');
    salvarStorage('mira-pedido', {
      id: d.id, ref: d.ref, metodo, total: Number(d.total), url: d.url, urlPix: d.urlPix, partes: d.partes, codigo: d.codigo, criado: Date.now(),
      linhas: itens.map(i => `• ${i.qtd}x ${i.p.marca} — ${i.p.nome}`),
    });
    if (metodo === 'misto' || d.codigo) {
      dividir = null;
      fecharTudo();
      history.pushState(null, '', `${location.pathname}?pagamento=pendente&ref=${encodeURIComponent(d.ref)}#/pedido`);
      rotear();
    } else if (janela && !janela.closed) {
      janela.location.href = d.url;
      abaMP = { ref: d.ref, janela, parte: null };
      history.pushState(null, '', `${location.pathname}?pagamento=pendente&ref=${encodeURIComponent(d.ref)}#/pedido`);
      rotear();
    } else {
      location.href = d.url;
    }
  } catch (e) {
    if (janela && !janela.closed) janela.close();
    toast(e.message && !/fetch|network/i.test(e.message) ? e.message : 'Não deu para abrir o pagamento. Tente de novo ou fale no WhatsApp.');
    renderSacola();
  }
}

// ---------- Pix direto (sem Mercado Pago, sem taxa) ----------
// Monta o "Pix copia e cola" (padrão BR Code do Banco Central) com o valor do pedido
function codigoPix(valor, txid) {
  const campo = (id, v) => id + String(v.length).padStart(2, '0') + v;
  const limpar = (t, max) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ]/g, '').toUpperCase().slice(0, max).trim();
  const chave = LOJA.pix.chave.includes('@') ? LOJA.pix.chave.trim().toLowerCase() : LOJA.pix.chave.trim();
  const corpo = campo('00', '01')
    + campo('26', campo('00', 'br.gov.bcb.pix') + campo('01', chave))
    + campo('52', '0000') + campo('53', '986') + campo('54', valor.toFixed(2))
    + campo('58', 'BR') + campo('59', limpar(LOJA.pix.nome, 25)) + campo('60', limpar(LOJA.pix.cidade, 15))
    + campo('62', campo('05', txid.slice(0, 25)))
    + '6304';
  let crc = 0xFFFF;
  for (const c of corpo) {
    crc ^= c.charCodeAt(0) << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
  }
  return corpo + crc.toString(16).toUpperCase().padStart(4, '0');
}

function pagarPixDireto() {
  const { itens, pix } = resumoSacola();
  const ref = 'MIRA' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
  salvarStorage('mira-pedido', {
    ref, metodo: 'pix-direto', total: pix.total,
    linhas: itens.map(i => `• ${i.qtd}x ${i.p.marca} — ${i.p.nome}`),
    codigo: codigoPix(pix.total, ref),
  });
  location.hash = '#/pix';
}

function carregarQr() {
  if (window.qrcode) return Promise.resolve();
  return new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = 'js/qrcode.js?v=1'; s.onload = ok; s.onerror = erro;
    document.head.appendChild(s);
  });
}

const blocoPix = codigo => `
      <div class="pix-qr" id="pix-qr" aria-label="QR Code do Pix"></div>
      <label class="pix-label" for="pix-code">Pix copia e cola</label>
      <textarea id="pix-code" class="pix-code" readonly rows="3">${esc(codigo)}</textarea>
      <button class="btn btn-big" id="pix-copiar">Copiar código Pix</button>`;

function ligarPix(codigo) {
  carregarQr().then(() => {
    const qr = qrcode(0, 'M');
    qr.addData(codigo);
    qr.make();
    const el = $('#pix-qr');
    if (el) el.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
  }).catch(() => { const el = $('#pix-qr'); if (el) el.hidden = true; });
  $('#pix-copiar').addEventListener('click', async e => {
    try { await navigator.clipboard.writeText(codigo); }
    catch { $('#pix-code').select(); document.execCommand('copy'); }
    e.target.textContent = 'Código copiado!';
    setTimeout(() => { e.target.textContent = 'Copiar código Pix'; }, 2500);
  });
}

function paginaPix() {
  let pedido = null;
  try { pedido = JSON.parse(localStorage.getItem('mira-pedido')); } catch {}
  if (!pedido || pedido.metodo !== 'pix-direto') { location.hash = '#/loja'; return; }
  const msg = `Oi, Mira! Paguei o pedido ${pedido.ref} no Pix (${moeda(pedido.total)}):\n\n${pedido.linhas.join('\n')}\n\nSegue o comprovante. Quero combinar a entrega/retirada.`;
  app.innerHTML = `
    <div class="container page pix-page">
      <h1 class="page-title">Pague com Pix</h1>
      <p class="pix-valor">${moeda(pedido.total)}</p>
      <p class="muted">Pedido <strong>${esc(pedido.ref)}</strong> · para ${esc(LOJA.pix.nome)}</p>
      ${blocoPix(pedido.codigo)}
      <ol class="pix-passos">
        <li>Abra o app do seu banco e escolha pagar com Pix (QR Code ou copia e cola).</li>
        <li>Confira o valor e o nome e conclua o pagamento.</li>
        <li>Mande o comprovante no WhatsApp para combinar a entrega ou a retirada.</li>
      </ol>
      <a class="btn btn-big btn-whats" id="pix-whats" href="https://wa.me/${LOJA.whatsapp}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Já paguei, enviar comprovante</a>
      <p class="muted small">O pedido é confirmado assim que a Mira conferir o pagamento.</p>
    </div>`;
  ligarPix(pedido.codigo);
  $('#pix-whats').addEventListener('click', () => { sacola = []; salvarSacola(); });
}

function carregarMP() {
  if (window.MercadoPago) return Promise.resolve();
  return new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = 'https://sdk.mercadopago.com/js/v2'; s.onload = ok; s.onerror = erro;
    document.head.appendChild(s);
  });
}

const MOTIVOS_CARTAO = {
  cc_rejected_insufficient_amount: 'O cartão não tem limite suficiente. Tente outro cartão.',
  cc_rejected_bad_filled_security_code: 'O código de segurança não confere.',
  cc_rejected_bad_filled_date: 'A validade do cartão não confere.',
  cc_rejected_bad_filled_card_number: 'O número do cartão não confere.',
  cc_rejected_bad_filled_other: 'Algum dado do cartão não confere.',
  cc_rejected_call_for_authorize: 'O banco pediu autorização. Ligue para o seu banco ou tente outro cartão.',
  cc_rejected_card_disabled: 'O cartão está bloqueado ou desativado. Fale com o seu banco.',
  cc_rejected_duplicated_payment: 'Este pagamento parece repetido. Confira a fatura ou tente outro cartão.',
};

let formCartao = null; // formulário do Mercado Pago aberto na página
function fecharFormCartao() {
  try { formCartao?.unmount(); } catch {}
  formCartao = null;
}
window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/pedido')) fecharFormCartao(); });

function paginaPedido() {
  fecharFormCartao();
  const q = new URLSearchParams(location.search);
  let pedido = null;
  try { pedido = JSON.parse(localStorage.getItem('mira-pedido')); } catch {}
  const ref = q.get('ref') || q.get('external_reference') || pedido?.ref || '';
  const doMP = { approved: 'aprovado', pending: 'pendente', in_process: 'pendente', rejected: 'recusado', failure: 'recusado' };
  let situacao = q.get('pagamento') || doMP[q.get('status') || q.get('collection_status')] || 'pendente';
  if (situacao === 'aprovado' && pedido?.metodo === 'pix' && !pedido?.confirmado) situacao = 'conferindo';

  let partes = null; // situação de cada parte, no pedido dividido
  let codigoPixParte = null, pixFalhou = false, pixNaTela = false, vencido = false;
  let cartaoNaTela = false, cartaoFalhou = false, cartaoAprovado = false, emAnalise = false;

  // Formulário do cartão dentro do site; se não carregar, sobra o link do Mercado Pago
  const abrirFormCartao = async valor => {
    let pronto = false;
    setTimeout(() => {
      if (pronto || !cartaoNaTela || !location.hash.startsWith('#/pedido')) return;
      cartaoFalhou = true; cartaoNaTela = false; fecharFormCartao(); desenhar();
    }, 15000);
    try {
      await carregarMP();
      if (!cartaoNaTela || !$('#form-cartao')) return;
      const mp = new MercadoPago(LOJA.mpPublicKey, { locale: 'pt-BR' });
      const form = await mp.bricks().create('cardPayment', 'form-cartao', {
        initialization: { amount: valor },
        customization: { paymentMethods: { minInstallments: 1, maxInstallments: LOJA.parcelasSemJuros }, visual: { hideFormTitle: true } },
        callbacks: {
          onReady: () => { pronto = true; const c = $('#cartao-carregando'); if (c) c.hidden = true; },
          onError: e => { if (e?.type === 'critical') { cartaoFalhou = true; cartaoNaTela = false; fecharFormCartao(); desenhar(); } },
          onSubmit: async dados => {
            const aviso = $('#cartao-aviso');
            aviso.hidden = true;
            let d = {};
            if (pedido) pedido.url = null; // o servidor fecha o link do Mercado Pago ao cobrar aqui
            try {
              const r = await fetch(LOJA.pagamentoUrl, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ cartaoDoPedido: ref, cartao: { ...dados, aparelho: window.MP_DEVICE_SESSION_ID } }),
              });
              d = await r.json();
            } catch { d = { erro: 'A conexão caiu. Aguarde um instante: se o cartão tiver passado, esta página confirma sozinha.' }; }
            if (d.situacao === 'aprovado' || d.situacao === 'analise') {
              cartaoAprovado = d.situacao === 'aprovado'; emAnalise = !cartaoAprovado;
              cartaoNaTela = false; tentativas = 0;
              fecharFormCartao();
              conferir();
              window.scrollTo({ top: 0 });
              return;
            }
            aviso.textContent = d.erro || MOTIVOS_CARTAO[d.motivo] || 'O cartão não foi aprovado. Confira os dados ou tente outro cartão.';
            aviso.hidden = false;
            aviso.scrollIntoView({ block: 'center' });
            throw new Error('cartão não aprovado'); // libera o formulário para tentar de novo
          },
        },
      });
      if (cartaoNaTela) formCartao = form; else form.unmount();
    } catch {
      if (cartaoAprovado || emAnalise) return;
      cartaoFalhou = true; cartaoNaTela = false; fecharFormCartao(); desenhar();
    }
  };
  const desenhar = () => {
    const aprovado = situacao === 'aprovado';
    const meu = pedido?.ref === ref ? pedido : null;
    // Dividido: primeiro o Pix (aqui na página), depois o cartão
    const faltaPix = meu?.metodo === 'misto' && !aprovado && !!partes && partes.pix !== 'aprovado';
    const cartaoPago = partes?.cartao === 'aprovado';
    // A tela de Pix do Mercado Pago não volta sozinha: pago, fechamos a aba e a cliente cai aqui
    if (abaMP?.ref === ref && (aprovado || (abaMP.parte && partes?.[abaMP.parte] === 'aprovado'))) {
      try { abaMP.janela.close(); window.focus(); } catch {}
      abaMP = null;
    }
    if (aprovado && pedido && pedido.ref === ref && !pedido.confirmado) {
      pedido.confirmado = true;
      localStorage.setItem('mira-pedido', JSON.stringify(pedido));
      sacola = []; salvarSacola();
    }
    const msg = `Oi, Mira! ${cliente().nome ? `Aqui é ${cliente().nome}. ` : ''}${aprovado ? 'Acabei de pagar' : 'Fiz'} o pedido ${ref} pelo site${pedido ? ` (${{ pix: 'Pix', misto: 'cartão + Pix' }[pedido.metodo] || 'cartão'}, ${moeda(pedido.total)})` : ''}:\n\n${(pedido?.linhas || []).join('\n')}\n\nQuero combinar a entrega/retirada.`;
    const textos = {
      aprovado: ['Pagamento aprovado!', `Obrigada pela compra! Seu pedido é o <strong>${esc(ref)}</strong>. Agora é só mandar uma mensagem para combinar a entrega ou a retirada.`],
      conferindo: ['Conferindo seu pagamento…', 'Só um instante, estamos confirmando com o Mercado Pago.'],
      pendente: ['Aguardando o pagamento', 'Pague na aba do Mercado Pago. Assim que o pagamento for aprovado, esta página confirma sozinha — pode deixar ela aberta.'],
      recusado: ['Pagamento não concluído', 'O pagamento não foi aprovado. Seus produtos continuam na sacola para tentar de novo.'],
    };
    let [titulo, texto] = textos[situacao] || textos.pendente;
    let link = situacao === 'pendente' ? meu?.url : null, rotulo = 'Abrir o pagamento', parte = null;
    if (situacao === 'parcial') [titulo, texto] = ['Falta uma parte do pagamento', 'Já recebemos uma parte, mas o pedido só é confirmado com o valor completo. Fale com a gente no WhatsApp para terminar.'];
    if (meu?.metodo === 'misto' && !aprovado) {
      if (faltaPix) {
        [titulo, texto] = [cartaoPago ? 'Cartão aprovado! Falta só o Pix' : 'Primeiro o Pix, depois o cartão', `Pague <strong>${moeda(meu.partes.pix)}</strong> no Pix${cartaoPago ? ' para confirmar o pedido' : `. Depois, o cartão de ${moeda(meu.partes.cartao)} aparece aqui`}.`];
        if (vencido) { [titulo, texto] = ['Este pedido venceu', 'Nada foi cobrado. Seus produtos continuam na sacola: é só fazer o pedido de novo.']; link = null; }
        else if (pixFalhou) { link = meu.urlPix; rotulo = `Pagar ${moeda(meu.partes.pix)} no Pix`; parte = 'pix'; }
        else { texto = 'Gerando o seu código Pix…'; link = null; }
      } else {
        titulo = partes?.cartao === 'recusado' ? 'O cartão não foi aprovado' : 'Pix recebido! Falta só o cartão';
        texto = `${partes?.cartao === 'recusado' ? 'Seu Pix está guardado. Tente de novo ou use outro cartão.<br>' : ''}Pague <strong>${moeda(meu.partes.cartao)}</strong> no cartão, em até ${LOJA.parcelasSemJuros}x. Quando ele for aprovado, seu pedido está confirmado.`;
        link = meu.url; rotulo = `Pagar ${moeda(meu.partes.cartao)} no cartão`; parte = 'cartao';
        if (!partes) { titulo = 'Seu pedido tem 2 pagamentos'; texto = 'Abrindo o pagamento…'; link = null; }
        if (!link && partes) texto = 'O formulário do cartão não abriu. Recarregue a página para tentar de novo ou fale com a gente no WhatsApp.';
        if (emAnalise) { titulo = 'Cartão em análise'; texto = `O Mercado Pago está conferindo o seu cartão. Pode levar alguns minutos. Quando aprovar, esta página confirma o pedido. Não precisa pagar de novo.`; link = null; }
      }
    }
    const principal = !!parte;
    if (!location.hash.startsWith('#/pedido')) return;
    const codigoNaTela = faltaPix ? (vencido ? null : codigoPixParte) : meu?.metodo === 'pix' && situacao === 'pendente' ? meu.codigo : null;
    if (codigoNaTela) {
      if (pixNaTela) return; // não redesenha por cima enquanto a cliente copia o código
      pixNaTela = true;
      app.innerHTML = `
        <div class="container page pix-page">
          <h1 class="page-title">${!faltaPix ? 'Pague com Pix' : cartaoPago ? 'Cartão aprovado! Falta só o Pix' : 'Primeiro o Pix, depois o cartão'}</h1>
          <p class="pix-valor">${moeda(faltaPix ? meu.partes.pix : meu.total)}</p>
          ${blocoPix(codigoNaTela)}
          <ol class="pix-passos">
            <li>Abra o app do seu banco e escolha pagar com Pix (QR Code ou copia e cola).</li>
            <li>Confira o valor e conclua o pagamento.</li>
            <li>${faltaPix && !cartaoPago ? `<strong>Volte para esta página</strong>: o cartão de ${moeda(meu.partes.cartao)} aparece aqui para terminar.` : 'Volte para esta página: ela confirma o pedido sozinha.'}</li>
          </ol>
          <a class="btn btn-outline" href="https://wa.me/${LOJA.whatsapp}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Tirar dúvida no WhatsApp</a>
        </div>`;
      ligarPix(codigoNaTela);
      return;
    }
    pixNaTela = false;
    if (meu?.metodo === 'misto' && partes && !aprovado && !faltaPix && LOJA.mpPublicKey && !cartaoFalhou && !emAnalise) {
      if (cartaoNaTela) return; // não apaga o que a cliente está digitando
      cartaoNaTela = true;
      app.innerHTML = `
        <div class="container page pix-page">
          <h1 class="page-title">Pix recebido! Falta só o cartão</h1>
          <p class="pix-valor">${moeda(meu.partes.cartao)}</p>
          <p class="muted">Digite o cartão aqui. Quando ele for aprovado, seu pedido está confirmado.</p>
          <p class="cartao-aviso" id="cartao-aviso" role="alert" hidden></p>
          <p class="muted" id="cartao-carregando">Carregando o formulário…</p>
          <div id="form-cartao"></div>
          <p class="muted small">Pagamento processado pelo Mercado Pago. A Mira não vê nem guarda os dados do seu cartão.</p>
        </div>`;
      abrirFormCartao(meu.partes.cartao);
      return;
    }
    if (cartaoNaTela) { cartaoNaTela = false; fecharFormCartao(); }
    app.innerHTML = `
      <div class="container page"><div class="empty">
        <h3>${titulo}</h3>
        <p>${texto}</p>
        ${(situacao === 'recusado' && !link && !emAnalise) || vencido ? `<a href="#/loja" class="btn">Voltar para a loja</a>`
          : situacao === 'conferindo' ? ''
          : `${link ? `<a class="btn${principal ? '' : ' btn-outline'}" href="${esc(link)}" ${parte === 'cartao' ? '' : `target="_blank" data-abrir-mp="${esc(ref)}"`} data-parte="${parte || ''}" style="margin:0 8px 8px 0">${rotulo}</a>` : ''}<a class="btn ${principal ? 'btn-outline' : 'btn-whats'}" href="https://wa.me/${LOJA.whatsapp}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${aprovado || !meu?.partes ? 'Enviar pedido no WhatsApp' : 'Tirar dúvida no WhatsApp'}</a>`}
      </div></div>`;
  };
  desenhar();

  // Pergunta ao servidor se o pagamento já caiu (o Pix é confirmado alguns segundos depois)
  if (!ref.startsWith('MIRA-') || !LOJA.pagamentoUrl || (pedido?.ref === ref && pedido.confirmado)) {
    if (situacao === 'conferindo') { situacao = 'pendente'; desenhar(); }
    return;
  }
  let tentativas = 0, espera = null;
  const conferir = async () => {
    clearTimeout(espera);
    if (!location.hash.startsWith('#/pedido')) return;
    try {
      const r = await fetch(`${LOJA.pagamentoUrl}?ref=${encodeURIComponent(ref)}`);
      const d = await r.json();
      if (r.ok && d.situacao) {
        situacao = d.situacao; partes = d.partes || null; vencido = !!d.vencido && situacao !== 'parcial';
        if (partes) codigoPixParte = partes.pix === 'recusado' ? null : d.codigo || codigoPixParte; // Pix vencido: gera outro
        // Link aberto em outro aparelho: os valores e os links vêm do servidor
        if (d.valores && d.links && pedido?.ref !== ref) pedido = { ref, metodo: 'misto', partes: d.valores, total: d.total, url: d.links.cartao, urlPix: d.links.pix, linhas: [] };
        if (d.codigo && pedido?.ref !== ref) pedido = { ref, metodo: 'pix', codigo: d.codigo, total: d.total, linhas: [] };
      }
    } catch {}
    // O cartão acabou de passar aqui: a busca do Mercado Pago demora uns segundos para mostrar
    if (cartaoAprovado && partes && partes.cartao !== 'aprovado') { partes = { ...partes, cartao: 'aprovado' }; situacao = partes.pix === 'aprovado' ? 'aprovado' : 'parcial'; }
    if (partes?.cartao === 'analise') emAnalise = true;
    else if (partes?.cartao === 'recusado') emAnalise = false;
    if (situacao === 'conferindo') situacao = 'pendente';
    if (partes && partes.pix !== 'aprovado' && situacao !== 'aprovado' && !codigoPixParte && !pixFalhou && !vencido) {
      desenhar();
      // Gera o Pix e mostra aqui mesmo; se falhar, sobra o link do Mercado Pago
      try {
        const r = await fetch(LOJA.pagamentoUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pixDoPedido: ref }) });
        const d = await r.json();
        codigoPixParte = d.codigo || null; vencido = !!d.vencido;
      } catch {}
      pixFalhou = !codigoPixParte;
    }
    desenhar();
    clearTimeout(espera);
    // Segue conferindo mesmo recusado: a cliente pode tentar outro cartão na aba do Mercado Pago
    if (situacao !== 'aprovado' && ++tentativas < 300) espera = setTimeout(conferir, 3000);
  };
  conferir();
  // Voltou do aplicativo do banco: confere na hora (o celular pausa a página em segundo plano)
  const aoVoltar = () => {
    if (situacao === 'aprovado' || !location.hash.startsWith('#/pedido')) document.removeEventListener('visibilitychange', aoVoltar);
    else if (!document.hidden) { tentativas = 0; conferir(); }
  };
  document.addEventListener('visibilitychange', aoVoltar);
}

document.addEventListener('click', e => {
  // Abre o Mercado Pago guardando a aba, para poder fechar quando o pagamento cair
  const l = e.target.closest('[data-abrir-mp]');
  if (l) {
    const janela = window.open(l.href, '_blank');
    if (janela) { e.preventDefault(); abaMP = { ref: l.dataset.abrirMp, janela, parte: l.dataset.parte || null }; }
    return;
  }
  const b = e.target.closest('[data-pagar]');
  if (b) pagar(b.dataset.pagar, b);
});

// ================== Favoritos ==================
function alternarFavorito(id) {
  const on = !favoritos.includes(id);
  favoritos = on ? [...favoritos, id] : favoritos.filter(x => x !== id);
  salvarStorage('mira-favoritos', favoritos);
  $$(`[data-fav="${id}"]`).forEach(b => b.classList.toggle('on', on));
  atualizarContadores();
  toast(on ? 'Adicionado aos favoritos ♥' : 'Removido dos favoritos');
  if (location.hash.startsWith('#/favoritos')) paginaFavoritos();
}

function atualizarContadores() {
  const n = sacola.reduce((s, i) => s + i.qtd, 0);
  $('#cart-count').textContent = n; $('#cart-count').hidden = !n;
  $('#fav-count').textContent = favoritos.length; $('#fav-count').hidden = !favoritos.length;
}

// ================== Gavetas ==================
function abrir(id) {
  fecharTudo();
  $('#' + id).classList.add('open');
  $('#overlay').classList.add('show');
  document.body.classList.add('lock');
}
function fecharTudo() {
  $$('.drawer.open, .filters.open').forEach(d => d.classList.remove('open'));
  $('#overlay').classList.remove('show');
  document.body.classList.remove('lock');
}

// ================== Busca ==================
function iniciarBusca() {
  const input = $('#search-input'), box = $('#search-suggest');
  input.addEventListener('input', () => {
    const q = norm(input.value.trim());
    if (q.length < 2) { box.hidden = true; return; }
    const marcas = MARCAS.filter(m => norm(m).includes(q)).slice(0, 3);
    const cats = CATS.flatMap(c => [{ nome: c.nome, href: `#/loja?cat=${c.id}` }, ...c.subs.map(s => ({ nome: `${s} em ${c.nome}`, href: `#/loja?cat=${c.id}&sub=${slug(s)}`, chave: s }))])
      .filter(c => norm(c.chave || c.nome).includes(q)).slice(0, 3);
    const prods = PRODUTOS.filter(p => norm(`${p.nome} ${p.marca}`).includes(q)).slice(0, 5);
    if (!marcas.length && !cats.length && !prods.length) {
      box.innerHTML = '<div class="sg-empty">Nenhum resultado</div>';
    } else {
      box.innerHTML = `
        ${marcas.length ? `<div class="sg-group"><span class="sg-title">Marcas</span>${marcas.map(m => `<a href="#/loja?marca=${slug(m)}">${esc(m)}</a>`).join('')}</div>` : ''}
        ${cats.length ? `<div class="sg-group"><span class="sg-title">Categorias</span>${cats.map(c => `<a href="${c.href}">${c.nome}</a>`).join('')}</div>` : ''}
        ${prods.length ? `<div class="sg-group"><span class="sg-title">Produtos</span>${prods.map(p => `<a href="#/produto/${p.id}" class="sg-prod"><span class="sg-thumb">${imagemProduto(p)}</span><span><small>${esc(p.marca)}</small>${esc(p.nome)}</span></a>`).join('')}</div>` : ''}`;
    }
    box.hidden = false;
  });
  input.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 150));
  input.addEventListener('focus', () => { if (input.value.trim().length >= 2) input.dispatchEvent(new Event('input')); });
  $('#search-form').addEventListener('submit', e => {
    e.preventDefault();
    const q = input.value.trim();
    box.hidden = true; input.blur();
    location.hash = q ? `#/loja?q=${encodeURIComponent(q)}` : '#/loja';
  });
}

// ================== Eventos globais ==================
document.addEventListener('click', e => {
  const t = e.target.closest('[data-action],[data-add],[data-fav],[data-cart-qty],[data-cart-rm],[data-scroll]');
  if (!t) return;
  if (t.dataset.add) { e.preventDefault(); adicionarSacola(t.dataset.add); }
  else if (t.dataset.fav) { e.preventDefault(); alternarFavorito(t.dataset.fav); }
  else if (t.dataset.cartQty !== undefined) {
    const i = sacola[+t.dataset.cartQty];
    const p = produtoPorId(i.id);
    if (+t.dataset.d > 0 && disponivel(p) <= 0) { toast(`Temos só ${unidades(estoqueDe(p))} deste produto`); return; }
    i.qtd += +t.dataset.d;
    if (i.qtd < 1) sacola.splice(+t.dataset.cartQty, 1);
    salvarSacola();
  }
  else if (t.dataset.cartRm !== undefined) { sacola.splice(+t.dataset.cartRm, 1); salvarSacola(); }
  else if (t.dataset.scroll) { e.preventDefault(); document.getElementById(t.dataset.scroll).scrollIntoView({ behavior: 'smooth' }); }
  else {
    const a = t.dataset.action;
    if (a === 'open-menu') abrir('menu-drawer');
    else if (a === 'open-cart') abrir('cart-drawer');
    else if (a === 'close-all') fecharTudo();
    else if (a === 'remove-coupon') removerCupom();
    else if (a === 'dividir') alternarDividir();
    else if (a === 'toggle-filters') {
      const f = $('#filters');
      const abrindo = !f.classList.contains('open');
      f.classList.toggle('open', abrindo);
      $('#overlay').classList.toggle('show', abrindo);
      document.body.classList.toggle('lock', abrindo);
    }
  }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'coupon-form') return;
  e.preventDefault();
  aplicarCupom($('#coupon-input').value);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') fecharTudo(); });
$('#menu-drawer').addEventListener('click', e => { if (e.target.closest('a')) fecharTudo(); });

// ================== Início ==================
$('#ano').textContent = new Date().getFullYear();
$('#aviso-entrega').textContent = LOJA.freteGratisAcima ? `Frete grátis acima de ${moeda(LOJA.freteGratisAcima).replace(',00', '')}` : LOJA.entrega;
$('#insta-link').href = LOJA.instagram;
$('#whats-link').href = `https://wa.me/${LOJA.whatsapp}`;
// Ajusta sacolas antigas ao estoque atual
sacola = sacola.filter(i => produtoPorId(i.id));
PRODUTOS.forEach(p => {
  let sobra = estoqueDe(p);
  sacola.filter(i => i.id === p.id).forEach(i => { i.qtd = Math.min(i.qtd, Math.max(0, sobra)); sobra -= i.qtd; });
});
sacola = sacola.filter(i => i.qtd > 0);
salvarStorage('mira-sacola', sacola);
montarNav();
iniciarBusca();
atualizarContadores();
renderSacola();
window.addEventListener('hashchange', rotear);

// Pagou só uma parte e saiu: em qualquer página, mostra como terminar
(async () => {
  if (location.hash.startsWith('#/pedido')) return;
  const pedido = await pedidoPelaMetade();
  if (!pedido) return;
  document.body.insertAdjacentHTML('beforeend', `<a class="falta-pix" href="${linkPedido(pedido.ref)}">Falta pagar ${pedido.falta} do seu pedido. <strong>Terminar de pagar</strong></a>`);
})();

// Estoque real (baixa sozinho quando um pedido é pago)
if (LOJA.pagamentoUrl) {
  fetch(`${LOJA.pagamentoUrl}?estoque`).then(r => r.ok ? r.json() : {}).then(banco => {
    let mudou = false;
    for (const [id, qtd] of Object.entries(banco)) {
      const p = produtoPorId(id);
      if (p && typeof qtd === 'number' && p.estoque !== qtd) { p.estoque = qtd; mudou = true; }
    }
    if (mudou && !location.hash.startsWith('#/pedido') && !location.hash.startsWith('#/pix')) { rotear(); renderSacola(); }
  }).catch(() => {});
}
if (new URLSearchParams(location.search).has('pagamento') && !location.hash.startsWith('#/pedido')) {
  history.replaceState(null, '', location.pathname + location.search + '#/pedido');
}
rotear();
