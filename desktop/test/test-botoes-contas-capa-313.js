// 3.1.3: Ajustes > Outras fontes de capa tem um botão por fonte que abre, no navegador, a página oficial onde
// a pessoa pega a chave (IGDB pela Twitch, SteamGridDB, ScreenScraper). Roda o catalog-tools.js de verdade num
// documento simulado só o bastante para os botões, e confere que o clique chama window.desktop.openExternal.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
const bloco = html.slice(html.indexOf('<div id="contasCapa"'), html.indexOf('id="contasCapaApagar"'));
const sites = [...bloco.matchAll(/data-site="([^"]+)"/g)].map((m) => m[1]);
const esperado = { 'dev.twitch.tv': 'IGDB', 'www.steamgriddb.com': 'SteamGridDB', 'www.screenscraper.fr': 'ScreenScraper' };
assert.deepStrictEqual(sites.map((s) => new URL(s).hostname).sort(), Object.keys(esperado).sort(), 'um botão para cada fonte, no site oficial');
for (const s of sites) assert.strictEqual(new URL(s).protocol, 'https:', s);
for (const [host, nome] of Object.entries(esperado)) {
  const i = bloco.indexOf('data-site="https://' + host);
  assert.ok(i >= 0 && bloco.slice(i, bloco.indexOf('</button>', i)).includes(nome), 'o botão diz qual é a fonte: ' + nome);
}

// catalog-tools.js de verdade: só os botões e campos que ele procura em #contasCapa importam aqui
const abertos = [];
const botoes = sites.map((site) => { const b = { dataset: { site }, ouvintes: {}, addEventListener(t, f) { this.ouvintes[t] = f; } }; return b; });
const qualquer = () => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : qualquer()), apply: () => qualquer(), set: () => true });
const documento = new Proxy({}, {
  get: (_t, k) => (k === 'querySelectorAll' ? (sel) => (sel === '#contasCapa [data-site]' ? botoes : []) : qualquer()),
});
const janela = new Proxy({ desktop: new Proxy({ openExternal: (u) => abertos.push(u) }, { get: (t, k) => (k in t ? t[k] : undefined) }) }, {
  get: (t, k) => (k in t ? t[k] : qualquer()), set: (t, k, v) => { t[k] = v; return true; },
});
const ctx = { el: qualquer(), state: qualquer(), openDetails: qualquer(), downloadDesktop: qualquer(), render: qualquer(), $: () => qualquer(), $$: () => [], localStorage: { getItem: () => null, setItem() {} }, window: janela, document: documento, console, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, URL, Promise };
ctx.globalThis = ctx;
try { vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'app', 'catalog-tools.js'), 'utf8'), ctx, { filename: 'catalog-tools.js' }); } catch (e) { if (process.env.LUME_DEBUG) console.error(e); }
for (const b of botoes) { assert.ok(b.ouvintes.click, 'o botão ' + b.dataset.site + ' responde ao clique'); b.ouvintes.click(); }
assert.deepStrictEqual(abertos, sites, 'cada botão abre a página da própria fonte');
console.log('ok  botões das contas de capa: ' + sites.length + ' fontes');
