// 2.9.8 — filtro Console da Loja sai dos consoles que existem na lista (o marcado na Administração vence)
// e filtra de verdade. Só dados INVENTADOS (Jogo Teste, example.com, magnet 000…). Não lê catálogo nenhum.
// Rodar: node test/test-consoles-loja-298.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let ok = 0, falhas = 0;
async function caso(nome, fn) { try { await fn(); ok++; console.log('  ok  ' + nome); } catch (e) { falhas++; console.log('  FALHOU  ' + nome + '\n        ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n        ')); } }
const app = p => path.join(__dirname, '..', 'app', p);
const ler = p => fs.readFileSync(app(p), 'utf8');
const K = require(app('consoles-loja.js'));
const P = require(app('catalog-platforms.js'));
const A = require(app('admin-catalogo.js'));
const MAG = 'magnet:?xt=urn:btih:0000000000000000000000000000000000000000';

(async () => {
  console.log('Console de cada item');
  await caso('o console marcado na Administração vence (CPS1, Switch, SNES)', () => {
    assert.strictEqual(K.consoleDoItem({ lojaConsole: 'cps1' }, { platforms: ['arcade'] }), 'cps1');
    assert.strictEqual(K.consoleDoItem({ lojaConsole: 'switch' }, null), 'switch');
    assert.strictEqual(K.consoleDoItem({ lojaConsole: 'SNES' }, null), 'snes');
  });
  await caso('sem console marcado: usa o detectado, com os mesmos nomes da Administração', () => {
    assert.strictEqual(K.consoleDoItem({}, { platforms: ['md'] }), 'megadrive');
    assert.strictEqual(K.consoleDoItem({}, { platforms: ['snes'] }), 'snes');
    assert.strictEqual(K.consoleDoItem({ lojaConsole: '' }, { platforms: ['gc'] }), 'gamecube');
  });
  await caso('não identificado e "vários sistemas" ficam sem console (só em Todos)', () => {
    assert.strictEqual(K.consoleDoItem({}, { platforms: ['unknown'] }), '');
    assert.strictEqual(K.consoleDoItem({}, { platforms: ['multi'] }), '');
    assert.strictEqual(K.consoleDoItem({}, null), '');
  });
  await caso('detector de verdade (catalog-platforms.js): .sfc vira SNES, .md vira Mega Drive', () => {
    const rom = nome => ({ type: 'jogos', title: 'Rom Teste', files: [{ name: nome, url: 'https://example.com/' + nome }] });
    assert.strictEqual(K.consoleDoItem({}, P.classify(rom('Rom Teste.sfc'))), 'snes');
    assert.strictEqual(K.consoleDoItem({}, P.classify(rom('Rom Teste.md'))), 'megadrive');
  });

  console.log('\nBotões');
  await caso('saem só os consoles que existem, com quantos cards cada um, do maior para o menor', () => {
    const itens = [{ c: 'snes' }, { c: 'snes' }, { c: 'cps1' }, { c: 'snes' }, { c: 'nes' }, { c: 'nes' }, { c: '' }];
    const b = K.botoes(itens, i => i.c, null);
    assert.deepStrictEqual(b, [['snes', 'SNES', 3], ['nes', 'NES', 2], ['cps1', 'CPS1', 1]]);
  });
  await caso('links do mesmo card contam uma vez', () => {
    const itens = [{ c: 'ps1', g: 'a' }, { c: 'ps1', g: 'a' }, { c: 'ps1', g: 'b' }];
    assert.deepStrictEqual(K.botoes(itens, i => i.c, i => i.g), [['ps1', 'PS1', 2]]);
  });
  await caso('nomes: conhecidos bonitos; desconhecidos legíveis', () => {
    assert.strictEqual(K.rotulo('megadrive'), 'Mega Drive');
    assert.strictEqual(K.rotulo('switch'), 'Switch');
    assert.strictEqual(K.rotulo('cps1'), 'CPS1');
    assert.strictEqual(K.rotulo('msx'), 'MSX');
    assert.strictEqual(K.rotulo('vectrex'), 'Vectrex');
  });
  await caso('escolha guardada que não existe mais na seção volta para Todos', () => {
    const b = [['snes', 'SNES', 3]];
    assert.strictEqual(K.escolhaValida('snes', b), 'snes');
    assert.strictEqual(K.escolhaValida('n64', b), 'todos');
    assert.strictEqual(K.escolhaValida(undefined, b), 'todos');
  });

  console.log('\nCards da lista oficial');
  await caso('card oficial leva o console marcado na Administração (lojaConsole)', () => {
    const cards = A.paraCards({ itens: [
      { id: 'a', nome: 'Rom Teste 1', loja: 'roms', tipo: 'jogo', link: 'https://example.com/r1.zip', console: 'cps1' },
      { id: 'b', nome: 'Jogo Teste 2', loja: 'pkg', tipo: 'jogo', link: MAG + '&dn=b.pkg', console: 'ps4' },
      { id: 'c', nome: 'Rom Teste 3', loja: 'roms', tipo: 'jogo', link: 'https://example.com/r3.zip', console: '' },
    ] });
    assert.deepStrictEqual(cards.map(c => c.lojaConsole), ['cps1', 'ps4', '']);
  });
  await caso('cards oficiais guardados no formato antigo são refeitos na abertura (mesma versão publicada)', async () => {
    const ls = new Map([['lume-catalogo-oficial-versao', '4']]);
    let aplicou = 0;
    const ctx = {
      window: { lumeAdminCatalogo: A, desktop: { cloudStatus: async () => ({ apiUrl: '' }), cloudCatalog: async () => ({ versao: 4, itens: [{ id: 'a', nome: 'Rom Teste', loja: 'roms', tipo: 'jogo', link: 'https://example.com/r.zip', console: 'cps1' }] }) } },
      localStorage: { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)) },
      state: { items: [{ id: 'lume-oficial::a', sourceId: 'lume-oficial' }] },   // card velho, sem lojaConsole
      sources: new Map(), sourceId: i => i.sourceId, saveItems() {}, saveSources() {},
    };
    ctx.setTimeout = () => { aplicou++; return 1; }; ctx.clearTimeout = () => {};      // cada aplicação agenda uma gravação da lista
    vm.createContext(ctx);
    vm.runInContext(ler('acervo-tela.js'), ctx); ctx.lumeAcervo = ctx.window.lumeAcervo;
    vm.runInContext(ler('catalogo-oficial.js'), ctx);
    await ctx.window.lumeCatalogoOficial.carregar();
    assert.strictEqual(aplicou, 1, 'refez os cards');
    assert.strictEqual(ctx.state.items.find(i => i.id === 'lume-oficial::a').lojaConsole, 'cps1');
    aplicou = 0;
    await ctx.window.lumeCatalogoOficial.carregar();
    assert.strictEqual(aplicou, 0, 'na abertura seguinte não refaz de novo');
  });

  console.log('\nLigações na Loja (shell.js de verdade)');
  await caso('index.html carrega consoles-loja.js antes do catalog-sources.js (agrupamento de ROMs) e do shell.js', () => {
    const html = ler('index.html'), k = html.indexOf('src="consoles-loja.js"'), s = html.indexOf('src="shell.js"'), c = html.indexOf('src="catalog-sources.js"');
    assert.ok(k > 0 && k < s && k < c);
  });
  await caso('shell.js: sem lista fixa de consoles; escolher um console filtra a Loja', () => {
    const s = ler('shell.js');
    assert.ok(!/CONSOLE_FILTERS\s*=/.test(s), 'a lista fixa saiu');
    assert.ok(!/NÃO filtra/.test(s), 'o aviso de "só visual" saiu');
    assert.ok(/window\.lumeFiltroSecao=item=>inSection\(item,section\)&&combinaConsole\(item\)/.test(s), 'o filtro vale antes de juntar os cards');
    assert.ok(/\.filter\(item=>inSection\(item,section\)&&combinaConsole\(item\)\)/.test(s), 'e na lista da Loja');
    assert.ok(/K\.botoes\(/.test(s) && /K\.consoleDoItem\(/.test(s), 'botões e console de cada item vêm de consoles-loja.js');
  });

  console.log(`\n${ok} ok, ${falhas} falha(s)`);
  if (falhas) process.exit(1);
  console.log('test-consoles-loja-298: ok');
})();
