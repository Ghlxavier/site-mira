// Desenhos (SVG) usados como imagem do produto enquanto não há foto real.

function clarear(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const mix = c => Math.round(c + (255 - c) * f);
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}
function escurecer(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const mix = c => Math.round(c * (1 - f));
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}

const FORMAS = {
  batom: (c) => `
    <rect x="80" y="112" width="40" height="58" rx="3" fill="#2a1a1c"/>
    <rect x="80" y="104" width="40" height="10" fill="#c9a27a"/>
    <rect x="86" y="74" width="28" height="32" fill="#d9b48c"/>
    <path d="M88 76 L88 46 Q88 38 96 34 L112 26 L112 76 Z" fill="${c}"/>
    <path d="M90 74 L90 48 Q90 42 95 39" stroke="${clarear(c, .45)}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  gloss: (c) => `
    <rect x="88" y="22" width="24" height="54" rx="5" fill="#2a1a1c"/>
    <rect x="86" y="74" width="28" height="98" rx="8" fill="${c}" opacity=".92"/>
    <rect x="91" y="80" width="5" height="84" rx="2.5" fill="#fff" opacity=".45"/>`,
  rimel: (c) => `
    <rect x="90" y="18" width="20" height="70" rx="6" fill="#2a1a1c"/>
    <rect x="88" y="86" width="24" height="4" fill="#c9a27a"/>
    <rect x="88" y="90" width="24" height="86" rx="6" fill="${c}"/>
    <rect x="93" y="96" width="4" height="72" rx="2" fill="#fff" opacity=".4"/>`,
  frasco: (c) => `
    <path d="M94 40 h12 v-8 h18 v6 h-10 v2 h2 v12 h-22 z" fill="#2a1a1c"/>
    <rect x="90" y="52" width="20" height="10" fill="#3a2a2c"/>
    <rect x="68" y="62" width="64" height="114" rx="14" fill="${c}"/>
    <rect x="76" y="100" width="48" height="40" rx="3" fill="#fff" opacity=".85"/>
    <rect x="74" y="70" width="6" height="96" rx="3" fill="#fff" opacity=".3"/>`,
  serum: (c) => `
    <ellipse cx="100" cy="36" rx="12" ry="14" fill="#2a1a1c"/>
    <rect x="88" y="44" width="24" height="26" rx="3" fill="#2a1a1c"/>
    <rect x="72" y="70" width="56" height="104" rx="10" fill="${c}"/>
    <rect x="80" y="104" width="40" height="36" rx="2" fill="#fff" opacity=".85"/>
    <rect x="77" y="76" width="5" height="90" rx="2.5" fill="#fff" opacity=".35"/>`,
  pote: (c) => `
    <rect x="52" y="86" width="96" height="30" rx="6" fill="${escurecer(c, .25)}"/>
    <rect x="56" y="112" width="88" height="62" rx="10" fill="${c}"/>
    <rect x="70" y="128" width="60" height="28" rx="3" fill="#fff" opacity=".85"/>
    <rect x="60" y="90" width="80" height="6" rx="3" fill="#fff" opacity=".25"/>`,
  bisnaga: (c) => `
    <path d="M70 28 h60 l-8 118 h-44 z" fill="${c}"/>
    <rect x="70" y="24" width="60" height="8" rx="2" fill="${escurecer(c, .2)}"/>
    <rect x="80" y="144" width="40" height="32" rx="4" fill="#2a1a1c"/>
    <rect x="84" y="66" width="32" height="40" rx="2" fill="#fff" opacity=".85"/>`,
  compacto: (c) => `
    <circle cx="100" cy="104" r="62" fill="#2a1a1c"/>
    <circle cx="100" cy="104" r="54" fill="${c}"/>
    <circle cx="100" cy="104" r="54" fill="url(#brilho)"/>
    <circle cx="100" cy="104" r="62" fill="none" stroke="#c9a27a" stroke-width="3"/>`,
  spray: (c) => `
    <rect x="92" y="22" width="16" height="16" rx="3" fill="#2a1a1c"/>
    <rect x="86" y="38" width="28" height="18" fill="#c9a27a"/>
    <rect x="66" y="56" width="68" height="120" rx="16" fill="${c}" opacity=".95"/>
    <rect x="76" y="98" width="48" height="40" rx="3" fill="#fff" opacity=".8"/>
    <rect x="72" y="64" width="6" height="104" rx="3" fill="#fff" opacity=".35"/>`,
  pincel: (c) => `
    <path d="M82 20 Q100 6 118 20 L114 64 H86 Z" fill="${c}"/>
    <rect x="86" y="62" width="28" height="30" fill="#c9a27a"/>
    <path d="M88 92 h24 l-6 86 h-12 z" fill="#2a1a1c"/>`,
};

function formaPaleta(cores) {
  const cs = cores && cores.length ? cores : ['#f3d5b5', '#e8a27c', '#c96b4e', '#8e3b2e'];
  const cols = 3, rows = Math.ceil(cs.length / cols);
  const w = 120, h = 30 + rows * 34;
  const x0 = 100 - w / 2, y0 = 100 - h / 2;
  let pans = '';
  cs.forEach((cor, i) => {
    const cx = x0 + 24 + (i % cols) * 36, cy = y0 + 32 + Math.floor(i / cols) * 34;
    pans += `<circle cx="${cx}" cy="${cy}" r="14" fill="${cor}"/>`;
  });
  return `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="10" fill="#2a1a1c"/>${pans}`;
}

function arteProduto(p) {
  const fundo = clarear(p.cor, .82);
  const corpo = p.forma === 'paleta' ? formaPaleta(p.cores) : (FORMAS[p.forma] || FORMAS.frasco)(p.cor);
  return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${p.marca} ${p.nome}">
    <defs><radialGradient id="brilho" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
    <rect width="200" height="200" fill="${fundo}"/>
    <ellipse cx="100" cy="180" rx="56" ry="6" fill="#000" opacity=".08"/>
    ${corpo}
  </svg>`;
}

// Fotos reais do produto: `imagens` (lista) ou `imagem` (uma só)
function fotosProduto(p) {
  return p.imagens || (p.imagem ? [p.imagem] : []);
}

function imagemProduto(p, i = 0) {
  const foto = fotosProduto(p)[i];
  if (foto) return `<img src="${foto}" alt="${p.marca} ${p.nome}" loading="lazy">`;
  return arteProduto(p);
}
