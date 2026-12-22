Você vai continuar a manutenção do site da Mira Beauty & Imports, a loja da minha irmã Duda. O Claude estava fazendo isso e acabou os créditos; quero que você siga exatamente no mesmo estilo.

## Onde está tudo
- Site no ar: https://mirabeautyimports.com.br (GitHub Pages, HTTPS ligado)
- Repositório: https://github.com/Ghlxavier/site-mira (público), branch `main`
- Pasta no meu PC: `C:\Users\gusta\dev\site-mira`
- Publicar = commit + `git push` na `main`. Em 1 ou 2 minutos o site atualiza. Não existe build, não usa Vercel nem Netlify.

## Como o site é feito
HTML, CSS e JavaScript puros, sem framework e sem npm. Rotas com `#` (ex.: `#/produto/id`).
- `js/produtos.js`: lista `PRODUTOS` (o único lugar para cadastrar produto) e `CATEGORIAS`
- `js/config.js`: dados da loja (`LOJA`: WhatsApp, Instagram, parcelas, `estoquePadrao: 3`, texto de entrega) e `CUPONS` (PRIMEIRACOMPRA5 = 5%, 10 usos)
- `js/app.js`: telas, sacola, cupom, estoque, pedido pelo WhatsApp
- `js/arte.js`: fotos (`imagens`) e desenho SVG para produto sem foto
- `css/style.css`: visual (vinho `#450810`, rosé, fontes Playfair Display e Jost)
- `assets/produtos/`: fotos dos produtos

## Como cadastrar um produto (modelo)
Copie o produto que já existe em `js/produtos.js` e troque os campos:
```js
{ id: 'vs-temptation-locao', nome: 'Loção Hidratante Perfumada Temptation', marca: "Victoria's Secret",
  categoria: 'corpo', sub: 'Hidratantes Corporais', origem: 'importado',
  preco: 159.9, precoPix: 149.9, forma: 'bisnaga', cor: '#d9a982', tamanho: '236 ml', novo: true,
  estoque: 3,
  imagens: ['assets/produtos/vs-temptation-locao.jpg', 'assets/produtos/vs-temptation-notas.jpg'],
  notas: ['Nota 1', 'Nota 2'],
  descricao: 'Uma ou duas frases simples.' },
```
Regras:
- `id`: minúsculo, com hífen, único. As fotos usam o mesmo nome do `id`.
- Duas fotos por produto: a do produto e a das notas da fragrância (pedido da Duda). JPG com no máximo uns 1400 px de lado.
- `preco` é o preço no cartão e `precoPix` é o preço no Pix (aparece em destaque).
- Preços combinados:
  - Linha comum e Shimmer: Pix 149,90 / cartão 159,90.
  - Vacation, Intense e Golden: Pix 159,90 / cartão 169,90.
- `estoque`: a quantidade real. Sem esse campo, vale 3. Shimmer Pure Seduction tem 1, Intense Pure Seduction tem 2. Com 1 unidade o site mostra "Última unidade!"; com 0, "Esgotado".
- Não invente avaliação, nota de estrelas, `precoAntigo` nem "mais vendido". Só coloque o que for real.
- Não invente notas de fragrância: use só o que estiver na foto ou no que eu passar.

## Como trabalhar
1. Antes de mudar, leia o arquivo. Mude o mínimo necessário.
2. Teste localmente: na pasta do projeto, rode `python -m http.server 5500` e abra http://localhost:5500. Confira a página inicial, a página do produto, a sacola (com o cupom PRIMEIRACOMPRA5) e a versão de celular (375 px de largura). Não pode haver erro no console nem nada saindo da tela.
3. Rode `node --check js/produtos.js` (e nos outros .js que mexer).
4. Commit em português, curto, dizendo o que mudou. Depois, `git push`.
5. Espere 1 ou 2 minutos e confira no https://mirabeautyimports.com.br.
6. Me diga em português, curto e direto: o que mudou, o que testou e o que ficou faltando.

## Não mexa (quebra o site ou o Google)
- O arquivo `CNAME` (liga o domínio).
- O `<meta name="google-site-verification" ...>` em `index.html` (verificação do Google Search Console).
- `robots.txt`, `sitemap.xml`, `favicon.ico`, `site.webmanifest`, `.nojekyll`.
- Não coloque senha, token, CPF nem dado pessoal no código: o repositório é público.

## Pendências conhecidas
- Cadastrar as outras 15 fragrâncias quando eu mandar as fotos.
- `whatsapp` em `js/config.js` ainda é `5500000000000` (provisório). Troco quando a Duda mandar o número, no formato 55 + DDD + número, só números.
- O arquivo único para WhatsApp (`python gerar-arquivo-unico.py`) só precisa ser gerado de novo se eu pedir.
