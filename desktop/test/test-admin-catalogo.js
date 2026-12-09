// 2.9.6: Administração do catálogo (modo dono) — planilha, classificação, varredura e catálogo oficial na Loja.
// Só dados inventados (Jogo Teste, CUSA9xxxx, example.com, magnet 000…). Uso: node test/test-admin-catalogo.js
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');
const { EventEmitter } = require('events');

const P = require('../planilha.js');
const A = require('../app/admin-catalogo.js');
const V = require('../varredura.js');
const C = require('../app/compactados.js');

let falhas = 0, ok = 0;
async function caso(nome, fn) {
  try { await fn(); ok++; console.log('  ok  ' + nome); }
  catch (e) { falhas++; console.log('  FALHOU  ' + nome + '\n        ' + String(e && e.stack || e).split('\n').slice(0, 3).join('\n        ')); }
}
const MAG = 'magnet:?xt=urn:btih:' + '0'.repeat(40);
const mag = (dn, n = 0) => 'magnet:?xt=urn:btih:' + String(n).padStart(40, '0') + '&dn=' + encodeURIComponent(dn);

(async () => {
  console.log('\nPlanilha (.xlsx e .csv, sem biblioteca)');
  await caso('xlsx: grava e lê de volta (acentos, &, <, números)', () => {
    const buf = P.escreverXlsx(['Nome', 'Link', 'Tamanho'], [{ Nome: 'Ação & <Teste>', Link: MAG, Tamanho: '1,2 GB' }, { Nome: 'Jogo Teste 2', Tamanho: 123 }]);
    const r = P.lerPlanilha(buf, 'x.xlsx');
    assert.deepStrictEqual(r.colunas, ['Nome', 'Link', 'Tamanho']);
    assert.deepStrictEqual(r.linhas, [{ Nome: 'Ação & <Teste>', Link: MAG, Tamanho: '1,2 GB' }, { Nome: 'Jogo Teste 2', Link: '', Tamanho: '123' }]);
  });
  await caso('xlsx do Excel (sharedStrings, célula pulada, linha vazia, aba pela relação)', () => {
    const ss = '<sst><si><t>Status</t></si><si><t>Link</t></si><si><r><t>Jogo </t></r><r><t>Teste</t></r></si><si><t>Disponível</t></si></sst>';
    const sheet = '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c><c r="D1" t="inlineStr"><is><t>Nome</t></is></c></row>'
      + '<row r="2"/><row r="3"><c r="A3" t="s"><v>3</v></c><c r="C3" t="str"><v>' + MAG.replace(/&/g, '&amp;') + '</v></c><c r="D3" t="s"><v>2</v></c></row></sheetData></worksheet>';
    const wb = '<workbook xmlns:r="x"><sheets><sheet name="Lista" sheetId="1" r:id="rId7"/></sheets></workbook>';
    const rels = '<Relationships><Relationship Id="rId7" Target="worksheets/minha-aba.xml"/></Relationships>';
    const buf = P._zip.zipar([['xl/workbook.xml', wb], ['xl/_rels/workbook.xml.rels', rels], ['xl/sharedStrings.xml', ss], ['xl/worksheets/minha-aba.xml', sheet]]);
    const r = P.lerPlanilha(buf, 'lista.xlsx');
    assert.deepStrictEqual(r.colunas, ['Status', 'Coluna B', 'Link', 'Nome']);
    assert.strictEqual(r.linhas.length, 1);
    assert.deepStrictEqual(r.linhas[0], { Status: 'Disponível', 'Coluna B': '', Link: MAG, Nome: 'Jogo Teste' });
  });
  await caso('csv: separador ; , aspas, BOM e quebra \\r\\n', () => {
    const r = P.lerPlanilha(Buffer.from('﻿Nome;Link;Obs\r\n"Jogo; Teste";' + MAG + ';"diz ""oi"""\r\n\r\n'), 'a.csv');
    assert.deepStrictEqual(r.linhas, [{ Nome: 'Jogo; Teste', Link: MAG, Obs: 'diz "oi"' }]);
    const r2 = P.lerPlanilha(Buffer.from('Nome,Link\nJogo Teste,https://example.com/a.pkg'), 'b.csv');
    assert.strictEqual(r2.linhas[0].Link, 'https://example.com/a.pkg');
  });

  console.log('\nClassificação (loja, console, jogo/DLC/atualização)');
  await caso('tamanhos em vários jeitos', () => {
    assert.strictEqual(A.lerTamanho('1,5 GB'), Math.round(1.5 * 1024 ** 3));
    assert.strictEqual(A.lerTamanho('800MB'), 800 * 1024 ** 2);
    assert.strictEqual(A.lerTamanho('1.234,5 MB'), Math.round(1234.5 * 1024 ** 2));
    assert.strictEqual(A.lerTamanho('1,234.5 MB'), Math.round(1234.5 * 1024 ** 2));
    assert.strictEqual(A.lerTamanho('123456'), 123456);
    assert.strictEqual(A.lerTamanho(''), 0);
    assert.strictEqual(A.mostrarTamanho(Math.round(1.5 * 1024 ** 3)), '1,50 GB');
  });
  await caso('colunas pelo nome, sem ligar para acento, maiúscula ou ordem', () => {
    const m = A.mapaColunas(['URL', 'TÍTULO', 'Situação', 'Código', 'Extensão', 'Plataforma']);
    assert.deepStrictEqual(m, { link: 'URL', nome: 'TÍTULO', status: 'Situação', codigo: 'Código', formato: 'Extensão', console: 'Plataforma' });
  });
  await caso('importar: status, link inválido, repetido e sem link', () => {
    const r = A.importar({ colunas: ['Status', 'Link', 'Nome'], linhas: [
      { Status: 'Disponível', Link: mag('Jogo Teste A.pkg', 1), Nome: '' },
      { Status: 'indisponível', Link: mag('Jogo Teste B.pkg', 2), Nome: 'B' },
      { Status: '', Link: mag('Jogo Teste C.pkg', 3), Nome: 'C' },
      { Status: 'ok', Link: 'ftp://example.com/x.pkg', Nome: 'D' },
      { Status: 'sim', Link: 'magnet:?dn=sem-hash', Nome: 'E' },
      { Status: 'OK', Link: mag('Jogo Teste A.pkg', 1), Nome: 'repetido' },
      { Status: 'Disponivel', Link: '', Nome: 'sem link' },
    ] });
    assert.strictEqual(r.itens.length, 1);
    assert.strictEqual(r.itens[0].nome, 'Jogo Teste A', 'nome sai do dn do magnet');
    assert.deepStrictEqual([r.resumo.indisponivel, r.resumo.invalidos, r.resumo.repetidos, r.resumo.semLink], [2, 2, 1, 1]);
  });
  await caso('sem coluna Status: entra tudo; sem coluna Link: avisa', () => {
    assert.strictEqual(A.importar({ colunas: ['Link'], linhas: [{ Link: mag('x.pkg') }] }).itens.length, 1);
    assert.ok(/coluna Link/.test(A.importar({ colunas: ['Nome'], linhas: [{ Nome: 'a' }] }).erro));
  });
  await caso('loja: PKG → Loja PKG, PS4 compactado → Compactados, resto → ROMs; PS2 em PKG fica na Loja PKG', () => {
    const r = A.importar({ colunas: ['Link', 'Console', 'Formato'], linhas: [
      { Link: mag('Jogo Teste [CUSA99991].pkg', 1), Console: 'PS4', Formato: '' },
      { Link: mag('Jogo Teste.7z', 2), Console: 'PlayStation 4', Formato: '' },
      { Link: mag('Jogo Teste.part1.rar', 3), Console: 'ps4', Formato: '' },
      { Link: mag('Jogo Teste (PS2).pkg', 4), Console: 'PS2', Formato: 'PKG' },
      { Link: 'https://example.com/roms/Jogo%20Teste.zip', Console: 'Super Nintendo', Formato: '' },
      { Link: mag('Jogo Teste.iso', 6), Console: 'PS2', Formato: '' },
    ] });
    assert.deepStrictEqual(r.itens.map(i => i.loja), ['pkg', 'compactados', 'compactados', 'pkg', 'roms', 'roms']);
    assert.deepStrictEqual(r.itens.map(i => i.console), ['ps4', 'ps4', 'ps4', 'ps2', 'snes', 'ps2']);
    assert.strictEqual(r.itens[0].codigo, 'CUSA99991');
    assert.deepStrictEqual(r.resumo.porLoja, { pkg: 2, compactados: 2, roms: 2 });
  });
  await caso('destino: importador da Loja ignora ROMs e o das ROMs ignora a Loja', () => {
    const planilha = { colunas: ['Link', 'Console'], linhas: [{ Link: mag('a.pkg', 1), Console: 'PS4' }, { Link: mag('b.sfc', 2), Console: 'SNES' }] };
    assert.deepStrictEqual(A.importar(planilha, { destino: 'loja' }).itens.map(i => i.loja), ['pkg']);
    assert.deepStrictEqual(A.importar(planilha, { destino: 'roms' }).itens.map(i => i.loja), ['roms']);
    assert.strictEqual(A.importar(planilha, { destino: 'roms' }).resumo.foraDoDestino, 1);
  });
  await caso('tipo pelo código do conteúdo: A0100 = jogo base, A0105 = atualização 1.05', () => {
    const base = A.tipoDaLinha({ arquivo: 'EP9000-CUSA99999_00-ABCDEFGHIJKLMNOP-A0100-V0100.pkg' });
    const upd = A.tipoDaLinha({ arquivo: 'EP9000-CUSA99999_00-ABCDEFGHIJKLMNOP-A0105-V0100.pkg' });
    assert.deepStrictEqual([base.tipo, base.certeza], ['jogo', 'alta']);
    assert.deepStrictEqual([upd.tipo, upd.certeza], ['atualizacao', 'alta']);
    assert.strictEqual(A.codigoDe('EP9000-CUSA99999_00-ABCDEFGHIJKLMNOP-A0105-V0100.pkg'), 'CUSA99999');
    assert.strictEqual(A.versaoPkg('x-A0105-V0100.pkg').app, '1.05');
  });
  await caso('tipo pelo nome e pela planilha; cabeçalho do PKG manda', () => {
    assert.strictEqual(A.tipoDaLinha({ nome: 'Jogo Teste DLC Season Pass' }).tipo, 'dlc');
    assert.strictEqual(A.tipoDaLinha({ nome: 'Jogo Teste Update 1.02' }).tipo, 'atualizacao');
    assert.strictEqual(A.tipoDaLinha({ nome: 'Jogo Teste', tipo: 'Atualização' }).tipo, 'atualizacao');
    assert.strictEqual(A.tipoDaLinha({ nome: 'Jogo Teste DLC', categoria: 'gp' }).tipo, 'atualizacao', 'cabeçalho vence o nome? não: planilha > cabeçalho > nome');
    assert.deepStrictEqual(A.tipoDaLinha({ nome: 'Jogo Teste' }), { tipo: 'jogo', certeza: 'baixa', motivo: '' });
  });
  await caso('mesmo código: maior arquivo vira jogo base; bem menor fica como DLC para conferir', () => {
    const r = A.importar({ colunas: ['Link', 'Código', 'Tamanho'], linhas: [
      { Link: mag('Jogo Teste Parte.pkg', 1), 'Código': 'CUSA99990', Tamanho: '200 MB' },
      { Link: mag('Jogo Teste.pkg', 2), 'Código': 'CUSA99990', Tamanho: '30 GB' },
    ] });
    const [peq, grande] = r.itens;
    assert.deepStrictEqual([grande.tipo, grande.certeza], ['jogo', 'media']);
    assert.deepStrictEqual([peq.tipo, peq.certeza], ['dlc', 'baixa']);
    assert.strictEqual(r.resumo.conferir, 1);
  });
  await caso('id pelo link: importar de novo não duplica', () => {
    assert.strictEqual(A.idDoLink(mag('a.pkg', 1)), A.idDoLink(mag('a.pkg', 1)));
    assert.notStrictEqual(A.idDoLink(mag('a.pkg', 1)), A.idDoLink(mag('a.pkg', 2)));
    assert.ok(/^l[0-9a-f]{16}$/.test(A.idDoLink(MAG)));
  });
  await caso('exportar a Loja atual: uma linha por link, com loja, tipo e origem', () => {
    const cards = [
      { id: 'x', title: 'Jogo Teste', type: 'jogos', serial: 'CUSA99991', files: [{ name: 'Jogo Teste.pkg', url: mag('Jogo Teste.pkg', 1), size: 1024 }, { name: 'Jogo Teste Update.pkg', url: mag('u.pkg', 2), size: 10 }] },
      { id: 'y', title: 'Rom Teste', type: 'jogos', files: [{ name: 'Rom Teste.sfc', url: 'https://example.com/r.sfc', size: 5 }] },
      { id: 'z', title: 'Filme', type: 'filmes', files: [{ name: 'f.mp4', url: 'https://example.com/f.mp4' }] },
      { id: 'w', title: 'Sem link', type: 'jogos', files: [{ name: 'a.pkg', url: '' }] },
    ];
    const linhas = A.exportarCards(cards, { kindOf: c => c.id === 'y' ? 'rom' : 'game', consoleOf: c => c.id === 'y' ? 'snes' : 'ps4', origemDe: () => 'Fonte Teste' });
    assert.strictEqual(linhas.length, 3);
    assert.deepStrictEqual(linhas.map(l => [l.Loja, l.Console, l.Origem]), [['Loja PKG', 'PS4', 'Fonte Teste'], ['Loja PKG', 'PS4', 'Fonte Teste'], ['ROMs', 'SNES', 'Fonte Teste']]);
    // e a planilha exportada volta pelo importador
    const de = A.importar({ colunas: [...A.COLUNAS, 'Origem'], linhas });
    assert.strictEqual(de.itens.length, 3);
    assert.strictEqual(de.itens[1].tipo, 'jogo', 'o Tipo escrito na planilha vale (o dono corrige na planilha ou na janela)');
  });
  await caso('catálogo oficial vira card da Loja na seção certa (inclusive Compactados)', () => {
    const cards = A.paraCards({ versao: 3, itens: [
      { id: 'a', nome: 'Jogo Teste', loja: 'compactados', tipo: 'jogo', link: mag('Jogo Teste.7z'), console: 'ps4', codigo: 'CUSA99991', formato: '7z', tamanho: 10 },
      { id: 'b', nome: 'Jogo Teste 2', loja: 'pkg', tipo: 'dlc', link: mag('x.bin'), console: 'ps4', formato: 'bin' },
      { id: 'c', nome: 'Rom Teste', loja: 'roms', tipo: 'jogo', link: 'https://example.com/r.zip', console: 'snes', formato: 'zip' },
    ] });
    assert.deepStrictEqual(cards.map(c => c.id), ['lume-oficial::a', 'lume-oficial::b', 'lume-oficial::c']);
    assert.strictEqual(C.naSecao(cards[0], 'game', 'compactados:jogos'), true);
    assert.strictEqual(C.naSecao(cards[1], 'dlc', 'pkg:jogos'), true, 'loja dita pelo dono, mesmo sem nome .pkg');
    assert.strictEqual(C.naSecao(cards[2], 'rom', 'roms'), true);
    assert.deepStrictEqual([cards[1].contentKind, cards[2].contentKind, cards[0].platformHints[0]], ['dlc', 'rom', 'PS4']);
  });
  await caso('diferença para o resumo antes de publicar', () => {
    const a = [{ id: '1', nome: 'a' }, { id: '2', nome: 'b' }], d = [{ id: '2', nome: 'B' }, { id: '3', nome: 'c' }];
    assert.deepStrictEqual(A.diferenca(a, d), { entram: 1, saem: 1, mudam: 1, total: 2 });
  });

  console.log('\nVarredura (servidor local e torrent simulado)');
  function sfo(campos) {
    const chaves = [], dados = [], idx = [];
    let ko = 0, dOff = 0;
    for (const [k, v] of Object.entries(campos)) {
      const kb = Buffer.from(k + '\0'), vb = Buffer.from(v + '\0');
      const e = Buffer.alloc(16); e.writeUInt16LE(ko, 0); e.writeUInt16LE(0x0204, 2); e.writeUInt32LE(vb.length, 4); e.writeUInt32LE(vb.length, 8); e.writeUInt32LE(dOff, 12);
      idx.push(e); chaves.push(kb); dados.push(vb); ko += kb.length; dOff += vb.length;
    }
    const h = Buffer.alloc(20); h.writeUInt32BE(0x00505346, 0); h.writeUInt32LE(0x101, 4);
    const kStart = 20 + idx.length * 16, kb = Buffer.concat(chaves); const dStart = kStart + kb.length;
    h.writeUInt32LE(kStart, 8); h.writeUInt32LE(dStart, 12); h.writeUInt32LE(idx.length, 16);
    return Buffer.concat([h, ...idx, kb, ...dados]);
  }
  function pkgFalso(categoria) {
    const s = sfo({ CATEGORY: categoria, TITLE: 'Jogo Teste', APP_VER: '01.05', TITLE_ID: 'CUSA99999' });
    const buf = Buffer.alloc(0x3000 + s.length + 4096);
    buf.writeUInt32BE(0x7f434e54, 0); buf.writeUInt32BE(1, 0x10); buf.writeUInt32BE(0x2000, 0x18);
    buf.write('EP9000-CUSA99999_00-ABCDEFGHIJKLMNOP', 0x40, 'ascii');
    buf.writeUInt32BE(0x1000, 0x2000); buf.writeUInt32BE(0x3000, 0x2000 + 16); buf.writeUInt32BE(s.length, 0x2000 + 20);
    s.copy(buf, 0x3000);
    return buf;
  }
  const PKG_GP = pkgFalso('gp'), PKG_AC = pkgFalso('ac');
  const pedidos = [];
  const srv = http.createServer((req, res) => {
    pedidos.push(req.url);
    const enviar = (buf, comRange) => {
      const m = /bytes=(\d+)-(\d+)/.exec(req.headers.range || '');
      if (m && comRange) { const a = Number(m[1]), b = Math.min(Number(m[2]), buf.length - 1); res.writeHead(206, { 'content-range': `bytes ${a}-${b}/${buf.length}`, 'content-length': b - a + 1 }); return res.end(buf.subarray(a, b + 1)); }
      res.writeHead(200, { 'content-length': buf.length }); res.end(buf);
    };
    if (req.url === '/Jogo%20Teste%20Update.pkg') return enviar(PKG_GP, true);
    if (req.url === '/sem-range/dlc.pkg') return enviar(PKG_AC, false);
    if (req.url === '/metadata/jogo-teste-item') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ metadata: { title: 'Jogo Teste (item)' }, files: [{ name: 'jogo-teste-item_meta.xml', size: '100', source: 'metadata' }, { name: 'EP9000-CUSA99999_00-ABCDEFGHIJKLMNOP-A0100-V0100.pkg', size: '99999' }, { name: 'leia.txt', size: '5' }] })); }
    if (req.url.startsWith('/download/jogo-teste-item/')) return enviar(pkgFalso('gd'), true);
    res.writeHead(404); res.end();
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  // a varredura usa https; no teste, o fetch troca https://example.test por este servidor
  const fetchLocal = (url, o) => fetch(String(url).replace(/^https:\/\/(?:example\.test|archive\.org)/, base), o);

  await caso('link https de PKG: lê só o cabeçalho e o param.sfo (categoria gp = atualização)', async () => {
    pedidos.length = 0;
    const r = await V.varrer('https://example.test/Jogo%20Teste%20Update.pkg', { fetchImpl: fetchLocal });
    assert.strictEqual(r.situacao, 'encontrado');
    assert.deepStrictEqual([r.codigo, r.categoria, r.versao, r.titulo, r.tamanho], ['CUSA99999', 'gp', '1.05', 'Jogo Teste', PKG_GP.length]);
    assert.strictEqual(r.arquivo, 'Jogo Teste Update.pkg');
    assert.ok(pedidos.length <= 3, 'três pedidos pequenos no máximo');
  });
  await caso('servidor que ignora Range: ainda lê e não baixa o arquivo inteiro de novo', async () => {
    const r = await V.varrer('https://example.test/sem-range/dlc.pkg', { fetchImpl: fetchLocal });
    assert.deepStrictEqual([r.situacao, r.categoria], ['encontrado', 'ac']);
    const linha = A.tipoDaLinha({ nome: 'Jogo Teste', categoria: r.categoria });
    assert.strictEqual(linha.tipo, 'dlc');
  });
  await caso('item do Archive: lista de arquivos do próprio Archive + cabeçalho do PKG', async () => {
    const r = await V.varrer('https://archive.org/details/jogo-teste-item', { fetchImpl: fetchLocal, archiveBase: base });
    assert.strictEqual(r.situacao, 'encontrado');
    assert.strictEqual(r.arquivo, 'EP9000-CUSA99999_00-ABCDEFGHIJKLMNOP-A0100-V0100.pkg');
    assert.deepStrictEqual([r.categoria, r.codigo], ['gd', 'CUSA99999']);
    assert.ok(!r.arquivos.some(f => /_meta\.xml$/.test(f.nome)), 'arquivos de metadados do Archive ficam de fora');
  });
  await caso('link fora do ar (404): sem resposta', async () => {
    const r = await V.varrer('https://example.test/sumiu.pkg', { fetchImpl: fetchLocal });
    assert.strictEqual(r.situacao, 'sem resposta');
  });
  function clienteFalso(arquivos, { demora = 5, nunca = false } = {}) {
    const destruidos = [];
    return { destruidos, add(magnet, opts) {
      const t = new EventEmitter(); t.name = 'Jogo Teste'; t.files = arquivos.map(([p, l]) => ({ path: p, length: l, deselect() { this.desmarcado = true; } }));
      t.destroy = (o) => destruidos.push(o); t.opts = opts;
      if (!nunca) setTimeout(() => t.emit('metadata'), demora);
      return t;
    } };
  }
  await caso('magnet: só os nomes e tamanhos; o torrent é destruído na hora, sem baixar', async () => {
    const cli = clienteFalso([['Jogo Teste/EP9000-CUSA99999_00-ABCDEFGHIJKLMNOP-A0105-V0100.pkg', 5000], ['Jogo Teste/leia.nfo', 3]]);
    const leitor = V.criarLeitorMagnet({ createClient: async () => cli });
    const r = await V.varrer(MAG, { magnet: leitor, tempo: 2000 });
    assert.strictEqual(r.situacao, 'encontrado');
    assert.strictEqual(r.arquivo, 'EP9000-CUSA99999_00-ABCDEFGHIJKLMNOP-A0105-V0100.pkg');
    assert.strictEqual(r.tamanho, 5000);
    assert.strictEqual(cli.destruidos.length, 1, 'torrent destruído');
    assert.strictEqual(cli.destruidos[0].destroyStore, true);
    assert.strictEqual(A.tipoDaLinha({ arquivo: r.arquivo }).tipo, 'atualizacao');
  });
  await caso('magnet sem peers: sem resposta no tempo limite', async () => {
    const cli = clienteFalso([], { nunca: true });
    const r = await V.varrer(MAG, { magnet: V.criarLeitorMagnet({ createClient: async () => cli }), tempo: 50 });
    assert.strictEqual(r.situacao, 'sem resposta');
    assert.strictEqual(cli.destruidos.length, 1);
  });
  await caso('torrent de jogo compactado em partes: tamanho é a soma', async () => {
    const cli = clienteFalso([['Jogo Teste/Jogo Teste.part1.rar', 100], ['Jogo Teste/Jogo Teste.part2.rar', 50]]);
    const r = await V.varrer(MAG, { magnet: V.criarLeitorMagnet({ createClient: async () => cli }), tempo: 2000 });
    assert.deepStrictEqual([r.formato, r.tamanho], ['rar', 150]);
  });
  srv.close();

  console.log('\nCatálogo oficial na Loja (catalogo-oficial.js de verdade)');
  function loja({ resposta, falha = false, versaoGuardada = 0 } = {}) {
    const ls = new Map(versaoGuardada ? [['lume-catalogo-oficial-versao', String(versaoGuardada)]] : []);
    const sources = new Map([['fonte-padrao', { id: 'fonte-padrao', isDefault: true }], ['minha-fonte', { id: 'minha-fonte' }]]);
    const ctx = {
      window: { lumeAdminCatalogo: A, desktop: { cloudStatus: async () => ({ apiUrl: 'https://api.example.test/' }), cloudCatalog: async () => { if (falha) throw new Error('offline'); return resposta; } } },
      localStorage: { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)) },
      state: { items: [{ id: 'p1', sourceId: 'fonte-padrao' }, { id: 'm1', sourceId: 'minha-fonte' }] },
      setTimeout: () => 1, clearTimeout() {}, sources, sourceId: i => i.sourceId, saveItems() {}, saveSources() {},
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'acervo-tela.js'), 'utf8'), ctx); ctx.lumeAcervo = ctx.window.lumeAcervo;
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'catalogo-oficial.js'), 'utf8'), ctx);
    return { ctx, ls, O: ctx.window.lumeCatalogoOficial };
  }
  await caso('nada publicado (versão 0): a Loja continua com as fontes de antes', async () => {
    const l = loja({ resposta: { versao: 0, itens: [] } });
    assert.strictEqual(await l.O.carregar(), false);
    assert.strictEqual(JSON.stringify(l.ctx.state.items.map(i => i.id)), JSON.stringify(['p1', 'm1']));
    assert.ok(l.ctx.sources.has('fonte-padrao'));
  });
  await caso('publicado: fontes padrão saem, catálogo do próprio usuário fica, entram os cards oficiais', async () => {
    const l = loja({ resposta: { versao: 2, itens: [{ id: 'a', nome: 'Jogo Teste', loja: 'pkg', tipo: 'jogo', link: mag('a.pkg'), console: 'ps4', capa: '/catalog/capa/' + 'a'.repeat(64) + '.png' }] } });
    assert.strictEqual(await l.O.carregar(), true);
    assert.strictEqual(JSON.stringify(l.ctx.state.items.map(i => i.id)), JSON.stringify(['m1', 'lume-oficial::a']));
    assert.ok(!l.ctx.sources.has('fonte-padrao') && l.ctx.sources.has('minha-fonte') && l.ctx.sources.get('lume-oficial').kind === 'oficial');
    assert.strictEqual(l.ctx.lumeAcervo.oficial.versao, 2);
    assert.strictEqual(l.ctx.state.items[1].cover, 'https://api.example.test/catalog/capa/' + 'a'.repeat(64) + '.png', 'capa enviada ganha o endereço do servidor');
  });
  await caso('sem internet depois de já ter recebido: continua com o oficial guardado', async () => {
    const l = loja({ falha: true, versaoGuardada: 3 });
    assert.strictEqual(await l.O.carregar(), true);
    const l2 = loja({ falha: true });
    assert.strictEqual(await l2.O.carregar(), false, 'nunca recebeu: fica com as fontes de antes');
  });

  console.log('\nVarredura aplicada ao rascunho (admin-ui.js de verdade)');
  await caso('resultado da varredura completa código, tamanho, tipo e loja (sem trocar a loja que o dono escreveu)', () => {
    const ctx = { window: { lumeAdminCatalogo: A, lumeCatalogoOficial: { capaCompleta: x => x, aplicar() {} }, desktop: { cloudCatalog() {} } },
      document: { querySelector: () => null, querySelectorAll: () => [] }, lumeAcervo: { conta: { linhas: {} }, podeMudar: () => true }, indexedDB: {}, localStorage: { getItem: () => null, setItem() {} } };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'admin-ui.js'), 'utf8'), ctx);
    const U = ctx.window.lumeAdminUi;
    const it = { id: 'x', nome: 'Jogo Teste', link: MAG, loja: 'roms', console: '', tipo: 'jogo', certeza: 'baixa', tamanho: 0, codigo: '', formato: '', arquivo: '' };
    U.aplicarVarredura(it, { situacao: 'encontrado', arquivo: 'EP9000-CUSA99999_00-ABCDEFGHIJKLMNOP-A0105-V0100.pkg', tamanho: 5000, formato: 'pkg', arquivos: [] });
    assert.deepStrictEqual([it.codigo, it.console, it.loja, it.tipo, it.certeza, it.versao, it.tamanho], ['CUSA99999', 'ps4', 'pkg', 'atualizacao', 'alta', '1.05', 5000]);
    const dito = { id: 'y', nome: 'Jogo Teste', link: MAG, loja: 'compactados', lojaDita: true, console: 'ps4', tipo: 'jogo', certeza: 'alta', tamanho: 0, arquivo: '' };
    U.aplicarVarredura(dito, { situacao: 'encontrado', arquivo: 'a.pkg', tamanho: 1, formato: 'pkg', categoria: 'ac', arquivos: [] });
    assert.deepStrictEqual([dito.loja, dito.tipo], ['compactados', 'jogo'], 'o que o dono escreveu fica');
    const morto = { id: 'z', nome: 'Jogo Teste', link: MAG, loja: 'pkg', tipo: 'jogo', certeza: 'baixa' };
    U.aplicarVarredura(morto, { situacao: 'sem resposta' });
    assert.strictEqual(morto.varredura.situacao, 'sem resposta');
  });

  await caso('Zerar a Loja: pede confirmação duas vezes e publica um catálogo vazio (fontes antigas saem)', async () => {
    const chamadas = [], aplicados = [];
    let respostas = [true, true];
    const ctx = { window: { lumeAdminCatalogo: A, lumeCatalogoOficial: { capaCompleta: x => x, aplicar: c => aplicados.push(c) },
        desktop: { contaCatalogo: async () => 0, cloudCatalog: async (acao, args) => { chamadas.push([acao, args]); return { versao: 1, total: 0 }; } } },
      document: { querySelector: () => null, querySelectorAll: () => [] }, lumeAcervo: { conta: { linhas: {} }, podeMudar: () => true }, indexedDB: { open: () => ({}) }, localStorage: { getItem: () => null, setItem() {} },
      setTimeout: () => 0, clearTimeout() {} };
    ctx.window.lumeDialogo = { confirmar: async () => respostas.shift() };   // pergunta do Lume no lugar da caixa do Windows
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'admin-ui.js'), 'utf8'), ctx);
    respostas = [true, false];
    await ctx.window.lumeAdminUi.zerar();
    assert.strictEqual(chamadas.length, 0, 'desistiu na segunda pergunta: nada publicado');
    respostas = [true, true];
    await ctx.window.lumeAdminUi.zerar();
    assert.strictEqual(JSON.stringify(chamadas), JSON.stringify([['publicar', { base: 0, itens: [] }]]));
    assert.strictEqual(JSON.stringify(aplicados), JSON.stringify([{ versao: 1, itens: [] }]));
    // e com a versão 1 vazia a Loja aplica o catálogo oficial (zerado) e tira as fontes padrão
    const l = loja({ resposta: { versao: 1, itens: [] } });
    assert.strictEqual(await l.O.carregar(), true);
    assert.strictEqual(JSON.stringify(l.ctx.state.items.map(i => i.id)), JSON.stringify(['m1']), 'só o catálogo que a própria pessoa adicionou');
  });

  console.log('\nJuntar cards e sem limite de links (2.9.7)');
  // IndexedDB de mentira (o rascunho do admin-ui.js passa por ele)
  const idbFalso = () => {
    const kv = new Map();
    const req = r => { const o = { result: r }; return o; };
    return { open() { const r = {}; setTimeout(() => { r.result = { transaction() { const t = { objectStore: () => ({ get: k => req(kv.get(k)), put: (v, k) => { kv.set(k, v); return req(); }, delete: k => req(kv.delete(k)) }) }; setTimeout(() => t.oncomplete && t.oncomplete()); return t; } }; r.onsuccess && r.onsuccess(); }); return r; } };
  };
  const adminUi = async (itens) => {
    const ctx = { window: { lumeAdminCatalogo: A, lumeCatalogoOficial: { capaCompleta: x => x, aplicar() {} }, desktop: { contaCatalogo: async () => 0, cloudCatalog: async () => ({ versao: 3, itens }) } },
      document: { querySelector: () => null, querySelectorAll: () => [] }, lumeAcervo: { conta: { linhas: {} }, podeMudar: () => true }, indexedDB: idbFalso(), localStorage: { getItem: () => null, setItem() {} },
      setTimeout, clearTimeout };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'admin-ui.js'), 'utf8'), ctx);
    await ctx.window.lumeAdminUi.carregar(true);
    return ctx.window.lumeAdminUi;
  };
  const jogo = (n, extra = {}) => ({ id: 'teste-' + n, nome: 'Jogo Teste ' + n, arquivo: 'Jogo Teste ' + n + '.pkg', link: mag('Jogo Teste ' + n + '.pkg', n), loja: 'pkg', tipo: 'jogo', fonte: 'torrent', console: 'ps4', codigo: '', versao: '', formato: 'pkg', tamanho: 1000 * n, capa: '', ...extra });
  await caso('juntar: os links escolhidos viram um card com o nome e a foto escolhidos; juntar de novo aumenta o mesmo card', async () => {
    const U = await adminUi([jogo(1, { capa: 'https://example.com/a.jpg' }), jogo(2, { tipo: 'dlc' }), jogo(3), jogo(4)]);
    const [a, b, c, d] = U.rascunho.itens;
    const g = U.juntar([a, b], { nome: 'Card Teste', capa: 'https://example.com/escolhida.jpg' });
    assert.ok(/^g[a-z0-9]+$/.test(g), g);
    assert.strictEqual(JSON.stringify([a, b].map(x => [x.grupo, x.grupoNome, x.capa])), JSON.stringify([[g, 'Card Teste', 'https://example.com/escolhida.jpg'], [g, 'Card Teste', 'https://example.com/escolhida.jpg']]));
    assert.ok(!c.grupo && !d.grupo);
    assert.strictEqual(U.juntar([b, c], { nome: 'Card Teste' }), g, 'quem já está num card leva o novo para o mesmo card');
    assert.strictEqual(c.grupo, g);
    assert.strictEqual(c.capa, '', 'sem foto escolhida de novo, a capa de cada link fica');
    const servidor = U.rascunho.itens.map(A.paraServidor);
    assert.strictEqual(servidor.filter(x => x.grupo === g && x.grupoNome === 'Card Teste').length, 3);
    assert.ok(!('grupo' in servidor[3]));
    const cards = A.paraCards({ itens: servidor });
    assert.strictEqual(cards.length, 2, '3 links juntados + 1 sozinho = 2 cards');
    const card = cards.find(x => x.grupo === g);
    assert.strictEqual(JSON.stringify([card.title, card.cover, card.files.length, card.totalSize, card.contentKind]), JSON.stringify(['Card Teste', 'https://example.com/escolhida.jpg', 3, 6000, 'game']));
    assert.strictEqual(A.diferenca(servidor.map(x => ({ ...x, grupo: undefined, grupoNome: undefined })), servidor).mudam, 3, 'juntar conta como mudança para publicar');
  });
  await caso('separar: tira o link do card; card que fica com um link só deixa de ser card', async () => {
    const U = await adminUi([jogo(1), jogo(2), jogo(3)]);
    const [a, b, c] = U.rascunho.itens;
    const g = U.juntar([a, b, c], { nome: 'Card Teste' });
    U.separar(a);
    assert.ok(!a.grupo && b.grupo === g && c.grupo === g);
    U.separar(b);
    assert.ok(!b.grupo && !c.grupo && !c.grupoNome, 'sobrou um: volta a ser link normal');
  });
  await caso('planilha exportada leva Card e Grupo; importar de volta mantém o card juntado', () => {
    const it = { ...jogo(1), grupo: 'gteste', grupoNome: 'Card Teste' };
    const linha = A.linhaDoItem(it);
    assert.strictEqual(linha.Grupo + '|' + linha.Card, 'gteste|Card Teste');
    const r = A.importar({ colunas: A.COLUNAS, linhas: [linha, A.linhaDoItem(jogo(2))] });
    assert.strictEqual(JSON.stringify(r.itens.map(x => [x.grupo || '', x.grupoNome || ''])), JSON.stringify([['gteste', 'Card Teste'], ['', '']]));
  });
  await caso('sem limite: planilha com 50 mil linhas entra inteira (xlsx → rascunho → cards)', () => {
    const N = 50000, t0 = Date.now();
    const linhas = Array.from({ length: N }, (_, i) => A.linhaDoItem(jogo(i + 1, { codigo: 'CUSA' + String(i).padStart(5, '0') })));
    const buf = P.escreverXlsx(A.COLUNAS, linhas);
    const lida = P.lerPlanilha(buf, 'grande.xlsx');
    const r = A.importar(lida);
    assert.strictEqual(lida.linhas.length, N);
    assert.strictEqual(r.itens.length, N, 'nenhum link cortado');
    assert.strictEqual(A.paraCards({ itens: r.itens.map(A.paraServidor) }).length, N);
    const s = (Date.now() - t0) / 1000;
    assert.ok(s < 60, 'demorou ' + s + ' s');
    console.log('      (' + N + ' linhas, xlsx de ' + Math.round(buf.length / 1048576) + ' MB, ' + s.toFixed(1) + ' s)');
  });

  console.log('\nLigações no app');
  const ler = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  await caso('Administração é uma aba de tela cheia do cabeçalho (só modo dono), não uma janela', () => {
    const html = ler('app/index.html'), nav = ler('app/nav.js'), ui = ler('app/admin-ui.js');
    assert.ok(/<button id="openAdmin" class="nav-link owner-only"[^>]*data-view="admin"/.test(html), 'botão no cabeçalho, escondido fora do modo dono');
    assert.ok(/<section id="adminPage" class="library-section admin-page"/.test(html));
    assert.ok(/admin:\{page:'#adminPage',tab:'admin'\}/.test(nav) && nav.includes("'#adminPage'];"), 'nav.js conhece a aba');
    assert.ok(!ui.includes("createElement('dialog');dlg.className") && !/dlg\.showModal\(\)/.test(ui), 'a Administração não abre mais em janela');
    assert.ok(ui.includes("lumeNav?.onChange(view=>{if(view==='admin')entrar()})"));
    assert.ok(/if\(!window\.lumeOwner\?\.enabled\)\{[^}]*lumeNav\?\.show\('loja'\)/.test(ui), 'fora do modo dono volta para a Loja');
  });
  await caso('publicar manda o catálogo em gzip, sem limite de 64 MB na planilha', () => {
    const cs = ler('cloud-sync.js');
    assert.ok(/case 'publicar':\{[\s\S]*gzipSync[\s\S]*'content-encoding':'gzip'/.test(cs));
    assert.ok(!ler('admin-catalogo-main.js').includes('64 * 1024 * 1024'));
  });
  await caso('index.html: admin-catalogo e catalogo-oficial depois do catalog-sources; admin-ui depois do owner-capas', () => {
    const html = ler('app/index.html'), pos = n => html.indexOf('<script src="' + n + '"');
    for (const n of ['admin-catalogo.js', 'catalogo-oficial.js', 'admin-ui.js']) assert.ok(pos(n) > 0, n);
    assert.ok(pos('catalog-sources.js') < pos('admin-catalogo.js') && pos('admin-catalogo.js') < pos('catalogo-oficial.js'));
    assert.ok(pos('owner-capas.js') < pos('admin-ui.js'));
  });
  await caso('catalog-sources.js: com catálogo oficial não registra as fontes padrão', () => {
    const src = ler('app/catalog-sources.js');
    const i = src.indexOf('lumeCatalogoOficial?.carregar()');
    assert.ok(i > 0 && i < src.indexOf('registerDefaultSources();\n  render();'), 'carregar vem antes de registrar as fontes padrão');
    assert.ok(/if\(oficial\)\{[^}]*return\}/.test(src));
  });
  console.log('\nOrdenar clicando no título da coluna (2.9.8, admin-ui.js de verdade)');
  await caso('cada coluna ordena; clicar de novo inverte; vazio fica no fim', () => {
    const ctx = { window: { lumeAdminCatalogo: A, lumeCatalogoOficial: { capaCompleta: x => x, aplicar() {} }, desktop: { cloudCatalog() {} } },
      document: { querySelector: () => null, querySelectorAll: () => [] }, lumeAcervo: { conta: { linhas: {} }, podeMudar: () => true }, indexedDB: {}, localStorage: { getItem: () => null, setItem() {} } };
    vm.createContext(ctx);
    vm.runInContext(ler('app/admin-ui.js'), ctx);
    const U = ctx.window.lumeAdminUi;
    const itens = [
      { id: '1', nome: 'Jogo Teste 10', console: 'snes', loja: 'roms', tipo: 'jogo', codigo: '', tamanho: 300, fonte: 'link', capa: '' },
      { id: '2', nome: 'Jogo Teste 2', console: 'cps1', loja: 'roms', tipo: 'jogo', codigo: 'SLUS99999', tamanho: 0, fonte: 'archive', capa: 'https://example.com/c.png' },
      { id: '3', nome: 'Alfa Teste', console: '', loja: 'pkg', tipo: 'dlc', codigo: 'CUSA99999', tamanho: 5000, fonte: 'magnet', capa: '' },
    ];
    const ids = (col, dir) => U.ordenar(itens, col, dir).map(i => i.id).join(',');
    assert.strictEqual(ids('nome', 1), '3,2,1', 'nome: ordem natural (2 antes de 10)');
    assert.strictEqual(ids('nome', -1), '1,2,3');
    assert.strictEqual(ids('console', 1), '2,1,3', 'console vazio no fim');
    assert.strictEqual(ids('console', -1), '1,2,3', 'console vazio no fim também ao inverter');
    assert.strictEqual(ids('tamanho', -1), '3,1,2', 'maior primeiro; sem tamanho no fim');
    assert.strictEqual(ids('codigo', 1), '3,2,1');
    assert.strictEqual(ids('loja', 1), '3,1,2', 'pkg antes de roms; empate mantém a ordem da planilha');
    assert.strictEqual(ids('capa', -1), '2,1,3', 'com capa primeiro');
    assert.strictEqual(itens.map(i => i.id).join(','), '1,2,3', 'não mexe na ordem do rascunho');
    assert.strictEqual(U.ordem.col, '', 'começa na ordem da planilha');
  });
  await caso('o título da coluna é um botão clicável', () => {
    const s = ler('app/admin-ui.js');
    assert.ok(/class="adm-ord focusable"[^>]* data-ord="/.test(s), 'botões nos títulos');
    for (const c of ['capa', 'nome', 'console', 'loja', 'tipo', 'codigo', 'tamanho', 'fonte', 'situacao']) assert.ok(s.includes("['" + c + "',"), c);
    assert.ok(/\$\('#admCab',dlg\)\.onclick=/.test(s), 'clique liga a ordem');
  });

  await caso('preload, main e cloud-sync expõem as funções da Administração', () => {
    const pre = ler('preload.js');
    for (const f of ['cloudCatalog', 'adminPlanilhaSalvar', 'adminPlanilhaAbrir', 'adminVarrer', 'adminVarrerParar', 'adminCapaArquivo', 'adminCapaTestar']) assert.ok(pre.includes(f + ':'), f);
    assert.ok(/registerAdminCatalogo\(\{[^}]*allowed:\(\)=>ownerRef\?\.enabled\(\)===true/.test(ler('main.js')), 'só modo dono');
    assert.ok(ler('cloud-sync.js').includes("ipcMain.handle('cloud-catalog'"));
  });

  console.log(`\n${ok} ok, ${falhas} falha(s)`);
  if (falhas) process.exit(1);
  console.log('test-admin-catalogo: ok');
})();
