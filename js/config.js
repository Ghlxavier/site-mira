// Configurações gerais da loja — edite aqui.
const LOJA = {
  nome: 'Mira Beauty & Imports',
  // Número do WhatsApp com DDI + DDD, só números (ex.: 5511999998888)
  whatsapp: '556196341007',
  instagram: 'https://www.instagram.com/mira_beauty_imports/',
  // Frete grátis acima deste valor (0 = sem frete grátis; aparece o texto de `entrega`)
  freteGratisAcima: 0,
  entrega: 'Retirada ou entrega local',
  parcelasSemJuros: 3,
  // Endereço do servidor de pagamento (Mercado Pago). Vazio = só finaliza pelo WhatsApp.
  pagamentoUrl: 'https://mira-pagamento.gustavohlxavier.workers.dev',
  // Chave pública do Mercado Pago (Public Key, pode ficar visível). Com ela, o cartão do pedido
  // dividido é digitado dentro do site; vazia, o cartão abre na página do Mercado Pago.
  mpPublicKey: '',
  // Pix direto na conta da Duda, sem taxa. Com a chave preenchida, o botão "Pagar no Pix"
  // mostra o QR Code e o copia e cola; sem chave, o Pix vai pelo Mercado Pago.
  // chave: e-mail, celular no formato +5561999999999 ou chave aleatória
  // nome: como aparece no banco (até 25 letras) · cidade: até 15 letras
  pix: { chave: '', nome: '', cidade: '' },
  // Quantidade de cada produto quando o produto não diz `estoque`
  estoquePadrao: 3,
};

// Cupons de desconto. O cliente digita o código na sacola e o desconto
// aparece no pedido do WhatsApp.
// - desconto: porcentagem (5 = 5% de desconto)
// - ativo: false desliga o cupom
// - limite (opcional): quantos pedidos podem usar; o servidor de pagamento conta sozinho
// Mantenha a ordem codigo, desconto, ativo, limite: o servidor lê estas linhas
const CUPONS = [
  { codigo: 'MIRA5', desconto: 5, ativo: false },
  { codigo: 'PRIMEIRACOMPRA5', desconto: 5, ativo: true, limite: 10 },
];
