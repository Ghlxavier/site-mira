# Mira Beauty & Imports — site

Loja estilo Sephora: busca, categorias, marcas, filtros, página de produto, favoritos e sacola com pedido finalizado pelo WhatsApp.
Feito só com HTML, CSS e JavaScript — não precisa instalar nada.

## Como abrir
Na pasta do projeto:

```bash
python -m http.server 5500
```

Depois acesse http://localhost:5500

## Onde editar
| O quê | Arquivo |
|---|---|
| WhatsApp, Instagram, frete grátis, parcelas | `js/config.js` |
| Produtos e categorias | `js/produtos.js` |
| Cores e fontes | `css/style.css` (topo do arquivo, em `:root`) |
| Logo | `assets/logo.jpg` |

### Adicionar fotos reais de um produto
1. Coloque as fotos em `assets/produtos/`.
2. No produto em `js/produtos.js`, adicione `imagens: ['assets/produtos/foto-produto.jpg', 'assets/produtos/foto-notas.jpg']`.
   A 1ª é a principal; a 2ª aparece ao passar o mouse no card e na galeria da página do produto.

Sem `imagens`, o site mostra uma ilustração automática.

### Estoque
Cada produto tem 2 unidades por padrão (`estoquePadrao` em `js/config.js`).
Para mudar um produto, coloque `estoque: 1` (mostra "Última unidade!") ou `estoque: 0` (mostra "Esgotado").
O cliente não consegue colocar na sacola mais do que o estoque.
**O site não desconta sozinho quando alguém compra**: depois de cada venda, diminua o número no produto.

### Cupons
Em `js/config.js`, na lista `CUPONS`. Para encerrar um cupom (ex.: as 10 primeiras pessoas já usaram), mude `ativo` para `false`.
O site não conta quantas vezes o cupom foi usado: o pedido chega no WhatsApp com o cupom escrito, e a contagem é feita por você.

## Publicar
O site fica no GitHub Pages (repositório `Ghlxavier/site-mira`). Todo `git push` na `main` atualiza o site em 1 ou 2 minutos.

Domínio: `mirabeautyimports.com.br`, registrado no Registro.br na conta do Gustavo (R$ 40/ano, vence todo 10/12). HTTPS ligado no GitHub Pages.
O arquivo `CNAME` na raiz diz ao GitHub qual é o domínio: não apague.
No Registro.br, em DNS, ficam:
- 4 registros **A** no domínio, apontando para `185.199.108.153`, `185.199.109.153`, `185.199.110.153` e `185.199.111.153`
- 1 registro **CNAME** `www` apontando para `ghlxavier.github.io`

Os endereços `https://mirabeautyimports.com.br/` em `index.html`, `robots.txt` e `sitemap.xml` já estão prontos para esse domínio.

## Arquivo único para mandar pelo WhatsApp
`python gerar-arquivo-unico.py` gera `Mira Beauty - site.html`: o site inteiro num arquivo só, com fotos e logo embutidas.
Quem receber baixa o arquivo e abre com dois cliques no computador. Rode de novo sempre que mudar os produtos.
