/*
 * ============================================================
 *  CONFIGURAÇÃO DO SITE LUME GAMES — o único arquivo a editar
 * ============================================================
 *
 *  PIX: troque o valor de "chave" pela sua chave Pix.
 *   - E-mail:          'nome@exemplo.com'
 *   - CPF ou CNPJ:     só números ou com pontos, tanto faz ('123.456.789-09')
 *   - Celular:         com +55 e DDD, sem espaços ('+5511999998888')
 *   - Chave aleatória: do jeito que o banco mostra ('1234abcd-....')
 *
 *  "nome" e "cidade" vão dentro do QR code (o padrão do Banco Central exige).
 *  Sem acentos; o nome tem até 25 letras e a cidade até 15.
 *  O app do banco de quem doa mostra o nome verdadeiro da conta, não este.
 *
 *  Enquanto a chave for a de exemplo, o site mostra "Chave Pix ainda não
 *  configurada" no lugar do QR code.
 */
window.LUME_CONFIG = {
  pix: {
    chave: '333d9ec5-9f87-4215-9a4a-67eb2716b09e',
    nome: 'LUME GAMES',
    cidade: 'BRASIL',
    // Texto que aparece no app do banco junto da doação (opcional, curto).
    descricao: 'Apoio ao Lume Games',
    // Valores sugeridos (em reais). Quem doa também pode deixar sem valor.
    valores: [5, 10, 20, 50, 100, 150, 300, 500]
  },

  // De onde vêm os downloads (releases do GitHub). Não precisa mexer.
  repositorio: 'contatorockscoffee-arch/lume-games',
  // Servidor do Lume (Railway): reserva para achar a versão do PS4.
  servidorPs4: 'https://lume-api-production-1838468f.up.railway.app/release/latest'
};
