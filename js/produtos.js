// Catálogo da loja.
// Para adicionar um produto, copie uma linha e altere os campos.
// - origem: 'nacional' ou 'importado'
// - forma: desenho usado enquanto não houver foto
//   (batom, gloss, rimel, frasco, serum, pote, paleta, bisnaga, compacto, spray, pincel)
// - imagens: fotos reais, na ordem em que aparecem (ex.: ['assets/produtos/foto-produto.jpg', 'assets/produtos/foto-notas.jpg']).
//   A 1ª é a principal; a 2ª aparece ao passar o mouse no card e na galeria do produto. Sem fotos, aparece o desenho.
// - estoque: quantas unidades você tem (sem o campo, vale LOJA.estoquePadrao). 1 = mostra "Última unidade!", 0 = "Esgotado"
// - notas: notas da fragrância (ex.: ['Baunilha cremosa', 'Cashmere suave'])
// - preco: preço no cartão; precoPix: preço no Pix (opcional, aparece em destaque)
// - precoAntigo: preenchido = produto em oferta
// - avaliacao / avaliacoes: opcionais; só preencha com avaliações reais
// - novo / maisVendido: true mostra o selo no card

const CATEGORIAS = [
  { id: 'maquiagem', nome: 'Maquiagem', subs: ['Rosto', 'Olhos', 'Lábios', 'Pincéis & Acessórios'] },
  { id: 'skincare', nome: 'Skincare', subs: ['Limpeza', 'Hidratantes', 'Séruns & Tratamentos', 'Protetor Solar', 'Máscaras'] },
  { id: 'corpo', nome: 'Corpo & Banho', subs: ['Hidratantes Corporais', 'Banho', 'Body Splash'] },
  { id: 'cabelos', nome: 'Cabelos', subs: ['Shampoo & Condicionador', 'Tratamento', 'Finalizadores'] },
];

const PRODUTOS = [
  // ---------- CORPO & BANHO ----------
  { id: 'vs-bare-vanilla-locao', nome: 'Loção Hidratante Perfumada Bare Vanilla', marca: "Victoria's Secret", categoria: 'corpo', sub: 'Hidratantes Corporais', origem: 'importado', preco: 159.9, precoPix: 149.9, forma: 'bisnaga', cor: '#d9a982', tamanho: '236 ml', novo: true, imagens: ['assets/produtos/vs-bare-vanilla-locao.jpg', 'assets/produtos/vs-bare-vanilla-notas.jpg'], notas: ['Baunilha cremosa', 'Cashmere suave'], descricao: 'Loção corporal perfumada que hidrata e deixa na pele o cheirinho aconchegante de baunilha cremosa com cashmere suave.' },
];
