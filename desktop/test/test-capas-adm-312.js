// 3.1.2 — "Procurar capas que faltam" da Administração e o nome no card da Loja. Dados inventados.
// Antes: a varredura usava o nome do ARQUIVO ("Jogo Teste - [US] [EN] [1.04].pkg") e só as fontes cadastradas:
// sem fonte, nem procurava; com fonte, não achava. Agora usa o nome do jogo e a mesma busca do "Buscar capa e dados".
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const ler = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const K = require('../app/capas-chave.js');
(async () => {
  const pedidos = [];
  const ctx = { window: { lumeAdminCatalogo: require('../app/admin-catalogo.js'), lumeCatalogoOficial: { capaCompleta: x => x, aplicar() {} }, capasChave: K,
      desktop: { cloudCatalog() {}, adminCapaTestar: async () => ({ ok: false }),
        lookupGame: async (chave, nome, ps4, serial) => { pedidos.push([nome, ps4, serial]);
          if (serial === 'CUSA90001') return [{ title: 'Outro Nome Qualquer', cover: 'https://exemplo.test/codigo.png' }];
          if (nome === 'Jogo Teste') return [{ title: 'Jogo Teste', platform: 'PS4', cover: 'https://exemplo.test/jogo.png' }];
          return [{ title: 'Jogo Diferente', cover: 'https://exemplo.test/errado.png' }]; } } },
    document: { querySelector: () => null, querySelectorAll: () => [] }, lumeAcervo: { conta: { linhas: {} }, podeMudar: () => true }, indexedDB: {},
    localStorage: { getItem: () => null, setItem() {} }, setTimeout: () => 0, clearTimeout() {} };
  vm.createContext(ctx);
  vm.runInContext(ler('app/admin-ui.js'), ctx);
  const U = ctx.window.lumeAdminUi;
  const a = { id: 'a', nome: 'Jogo Teste - [US] [EN] [1.04].pkg', loja: 'pkg', tipo: 'jogo', console: 'ps4', codigo: '' };
  const b = { id: 'b', nome: 'Jogo.Codigo.CUSA90001.v1.02.pkg', loja: 'pkg', tipo: 'jogo', console: 'ps4', codigo: '' };
  const c = { id: 'c', nome: 'Jogo Sem Par [EU].pkg', loja: 'pkg', tipo: 'jogo', console: 'ps4', codigo: '' };
  const d = { id: 'd', nome: 'Jogo Teste [EU] [1.00].pkg', loja: 'pkg', tipo: 'jogo', console: 'ps4', codigo: '', grupo: 'g1', grupoNome: 'Jogo Teste' };
  const e = { id: 'e', nome: 'Jogo Teste (USA).pkg', loja: 'pkg', tipo: 'jogo', console: 'ps4', codigo: '', grupo: 'g1', grupoNome: 'Jogo Teste' };
  U.rascunho = { itens: [a, b, c, d, e] };
  await U.capasAutomaticas();
  assert.strictEqual(a.capa, 'https://exemplo.test/jogo.png', 'procura pelo nome do jogo, sem o resto do nome do arquivo, e sem fonte cadastrada');
  assert.ok(pedidos.some(p => p[0] === 'Jogo Teste'), 'pediu "Jogo Teste", não o nome do arquivo');
  assert.strictEqual(b.capa, 'https://exemplo.test/codigo.png', 'o código CUSA escrito no nome do arquivo vale');
  assert.strictEqual(c.capa, undefined, 'resultado com outro nome não vira capa');
  assert.deepStrictEqual([d.capa, e.capa], ['https://exemplo.test/jogo.png', 'https://exemplo.test/jogo.png'], 'card juntado: uma busca, a capa vai para todos');
  assert.strictEqual(pedidos.filter(p => p[0] === 'Jogo Teste').length, 2, 'card juntado não é procurado duas vezes');

  // card da Loja: só o nome do jogo; homebrew fica como veio
  const app = ler('app/app.js');
  assert.ok(/<h3>\$\{escapeHtml\(nomeDoCard\(i\)\)\}<\/h3>/.test(app), 'o card usa nomeDoCard');
  const fn = app.match(/function nomeDoCard\(i\)\{[^\n]*\n/)[0];
  const w = { lumeLoja: { describe: i => i.hb ? { tipoKey: 'hb', name: 'x' } : { tipoKey: 'jogo', name: K.nomeDoJogo(i.title) } } };
  const nomeDoCard = new Function('window', fn + 'return nomeDoCard;')(w);
  assert.strictEqual(nomeDoCard({ title: 'SCES-90001 - Jogo_Teste [EU].iso' }), 'Jogo Teste');
  assert.strictEqual(nomeDoCard({ title: 'Homebrew Teste v1.02.pkg', hb: true }), 'Homebrew Teste v1.02.pkg');
  console.log('capas da Administração e nome do card 3.1.2: ok');
})().catch(e => { console.error("FALHOU:", e.message); process.exit(1); });
