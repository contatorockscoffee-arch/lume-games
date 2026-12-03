// Busca e aplica as capas que faltam na biblioteca do Lume Homebrew (jogos e ROMs por console).
//
// O script faz a mesma busca que o app faz ao mostrar cada card, só que de uma vez para a biblioteca
// toda e com uma comparação de nomes mais tolerante. As capas vêm de libretro-thumbnails (o mesmo
// esquema do RetroArch). Cada capa é gravada exatamente onde o app procura:
// <Lume Games Data>\cache\covers\<console>\<sha1(console/nome)>.png
//
// Privacidade: no terminal só aparecem contagens por console. Os nomes dos jogos vão apenas para o
// relatório (HTML e CSV), que é aberto pela própria pessoa.
//
// Uso:
//   node tools/buscar-capas.mjs              busca, aplica e gera o relatório
//   node tools/buscar-capas.mjs --teste      só conta o que faria (não baixa nem grava nada)
// Opções: --biblioteca <pasta "Lume Games Data">  --relatorio <pasta>  --minimo <0..1> (padrão 0.9)
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const require = createRequire(import.meta.url);
const { CONSOLES } = require(path.join(ROOT, 'retro-consoles.js'));

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
const DRY = args.includes('--teste');
const MIN = Number(opt('--minimo', '0.9'));

// ---------------------------------------------------------------- pastas (iguais às do app instalado)
const APPDATA = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
const LOCAL = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const DATA_DIR = path.join(APPDATA, 'Lume Homebrew', 'retro');                 // config.json, fontes.json
// Igual ao main.js: a pasta fica AO LADO da pasta do programa ("<pasta do programa>\..\Lume Games Data") e,
// se o app não puder gravar lá (ex.: instalado em C:\Program Files), usa Documentos\Lume Games Data.
function canWrite(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); const probe = path.join(dir, '.lume-write-test-' + process.pid); fs.writeFileSync(probe, 'ok'); fs.rmSync(probe, { force: true }); return true; } catch { return false; }
}
function libraryRoot() {
  const forced = opt('--biblioteca', '');
  if (forced) return forced;
  const installDirs = [path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Lume Homebrew'), path.join(LOCAL, 'Programs', 'Lume Homebrew')];
  const installDir = installDirs.find((d) => fs.existsSync(path.join(d, 'Lume Homebrew.exe')));
  const fallback = path.join(os.homedir(), 'Documents', 'Lume Games Data');
  if (!installDir) return fallback;
  const preferred = path.join(path.dirname(installDir), 'Lume Games Data');
  return canWrite(preferred) ? preferred : fallback;
}
const readJson = (file, def) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return def; } };
const config = readJson(path.join(DATA_DIR, 'config.json'), {});
const LIB = libraryRoot();
const ROM_ROOT = config.romRoot || path.join(LIB, 'roms');
const COVER_ROOT = path.join(path.dirname(ROM_ROOT), 'cache', 'covers');          // retro.js coverCacheRoot()
const REPORT_DIR = opt('--relatorio', path.join(os.homedir(), 'Documents', 'Lume'));

// ---------------------------------------------------------------- nomes (mesmas regras do retro.js)
const ARCHIVES = ['zip', '7z'];
const REGION_ORDER = ['USA', 'World', 'Brazil', 'Europe'];
const stripTags = (n) => String(n).replace(/\s*[([][^)\]]*[)\]]/g, '').trim();
const normalize = (n) => stripTags(n).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '');
const thumbName = (n) => String(n).replace(/[&*/:`<>?\\|"]/g, '_');
const regionRank = (n) => { const tags = (String(n).match(/\(([^)]*)\)/g) || []).join(' '); const i = REGION_ORDER.findIndex((r) => new RegExp('\\b' + r + '\\b', 'i').test(tags)); return i < 0 ? REGION_ORDER.length : i; };
const bestByRegion = (list) => [...list].sort((a, b) => regionRank(a) - regionRank(b) || a.length - b.length)[0];
const sha1 = (t) => crypto.createHash('sha1').update(t).digest('hex');

// Comparação mais tolerante (só neste script): sem acentos, sem "The", algarismos romanos viram números,
// "&" vira "and", e a pontuação some. Depois compara as palavras (coeficiente de Dice).
const ROMAN = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' };
function words(n) {
  let s = stripTags(n).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ');
  s = s.replace(/,\s*the\b/g, ' ').replace(/^the\s+/, '');
  return s.split(/[^a-z0-9]+/).filter(Boolean).map((w) => ROMAN[w] || w).filter((w) => w !== 'the');
}
const loose = (n) => words(n).join('');
function dice(a, b) {
  if (!a.length || !b.length) return 0;
  const big = (ws) => { const s = ws.join(' '), m = new Map(); for (let i = 0; i < s.length - 1; i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return m; };
  const A = big(a), B = big(b); let inter = 0, na = 0, nb = 0;
  for (const v of A.values()) na += v; for (const v of B.values()) nb += v;
  for (const [k, v] of A) inter += Math.min(v, B.get(k) || 0);
  return na + nb ? (2 * inter) / (na + nb) : 0;
}

// ---------------------------------------------------------------- informações (TSV do app) e leitura das pastas
const dbCache = new Map();
function db(consoleId) {
  if (dbCache.has(consoleId)) return dbCache.get(consoleId);
  const exact = new Map(), lo = new Map();
  try {
    for (const line of fs.readFileSync(path.join(ROOT, 'app', 'retro', 'db', consoleId + '.tsv'), 'utf8').split(/\r?\n/)) {
      if (!line) continue; const [key, title] = line.split('\t'); const row = { key, title: title || key };
      exact.set(key.toLowerCase(), row); const n = normalize(consoleId === 'arcade' ? row.title : key);
      if (n) { if (!lo.has(n)) lo.set(n, []); lo.get(n).push(row); }
    }
  } catch {}
  const e = { exact, lo }; dbCache.set(consoleId, e); return e;
}
function lookupInfo(consoleId, base) {
  const { exact, lo } = db(consoleId); const hit = exact.get(base.toLowerCase()); if (hit) return hit;
  if (consoleId === 'arcade') return null;
  const c = lo.get(normalize(base)); if (!c?.length) return null;
  const best = bestByRegion(c.map((r) => r.key)); return c.find((r) => r.key === best);
}
function acceptsFile(c, name) {
  const ext = path.extname(name).slice(1).toLowerCase();
  if (!c.ext.length) return ARCHIVES.includes(ext);
  if (/\(track\s*(?:[2-9]|\d{2,})\)/i.test(name) && ['bin', 'iso'].includes(ext)) return false;
  if (c.bios?.files.some((b) => b.toLowerCase() === name.toLowerCase())) return false;
  return c.ext.includes(ext) || ARCHIVES.includes(ext);
}
function listGames() {
  const list = [], seen = new Set();
  const add = (c, file, base) => {
    const key = c.id + '/' + file.toLowerCase(); if (seen.has(key)) return; seen.add(key);
    const info = lookupInfo(c.id, base);
    list.push({ console: c.id, label: c.short, file, base, fullTitle: info?.title || base, matchedKey: info?.key || '' });
  };
  for (const c of CONSOLES) {
    let entries = []; try { entries = fs.readdirSync(path.join(ROM_ROOT, c.id), { withFileTypes: true }); } catch {}
    for (const e of entries) {
      if (e.isDirectory() && c.folders === 'ps3') { if (fs.existsSync(path.join(ROM_ROOT, c.id, e.name, 'PS3_GAME', 'USRDIR', 'EBOOT.BIN'))) add(c, e.name, e.name); continue; }
      if (!e.isFile() || !acceptsFile(c, e.name)) continue;
      add(c, e.name, e.name.slice(0, -path.extname(e.name).length));
    }
  }
  for (const src of readJson(path.join(DATA_DIR, 'fontes.json'), {}).sources || []) {   // pastas e discos escaneados
    try { if (!fs.statSync(src.path).isDirectory()) continue; } catch { continue; }
    for (const item of src.games || []) {
      const c = CONSOLES.find((x) => x.id === item.console); if (!c) continue;
      add(c, item.file, item.folder ? item.file : item.file.slice(0, -path.extname(item.file).length));
    }
  }
  return list;
}

// ---------------------------------------------------------------- índice de capas e download
function githubToken() { try { return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } }
const TOKEN = process.env.GITHUB_TOKEN || githubToken();
const indexes = new Map();
async function repoIndex(repo) {
  if (indexes.has(repo)) return indexes.get(repo);
  const task = (async () => {
    const file = path.join(COVER_ROOT, 'indice-' + repo + '.json');            // o mesmo cache do app
    const saved = readJson(file, null); if (saved && Date.now() - saved.at < 30 * 24 * 3600e3) return saved.names;
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'Lume-Homebrew-Desktop' }; if (TOKEN) headers.Authorization = 'Bearer ' + TOKEN;
    const top = await (await fetch('https://api.github.com/repos/libretro-thumbnails/' + repo + '/git/trees/master', { headers, signal: AbortSignal.timeout(30000) })).json();
    const folder = (top.tree || []).find((i) => i.path === 'Named_Boxarts'); if (!folder) return [];
    const tree = await (await fetch('https://api.github.com/repos/libretro-thumbnails/' + repo + '/git/trees/' + folder.sha, { headers, signal: AbortSignal.timeout(90000) })).json();
    const names = (tree.tree || []).map((i) => i.path).filter((n) => /\.png$/i.test(n)).map((n) => n.slice(0, -4));
    if (!DRY && names.length) { await fsp.mkdir(COVER_ROOT, { recursive: true }); await fsp.writeFile(file, JSON.stringify({ at: Date.now(), names })); }
    return names;
  })().catch(() => null);
  indexes.set(repo, task); return task;
}
async function download(repo, name, target) {
  const url = 'https://raw.githubusercontent.com/libretro-thumbnails/' + repo + '/master/Named_Boxarts/' + encodeURIComponent(thumbName(name)) + '.png';
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) }); if (r.status === 404) return false; if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = Buffer.from(await r.arrayBuffer()); if (data.subarray(0, 4).toString('hex') !== '89504e47') return false;
      await fsp.mkdir(path.dirname(target), { recursive: true }); await fsp.writeFile(target + '.tmp', data); await fsp.rename(target + '.tmp', target);
      return true;
    } catch { await new Promise((r) => setTimeout(r, 1500 * (attempt + 1))); }
  }
  return false;
}

// Escolhe o nome da capa: 1) exato (nome do arquivo ou do banco do app); 2) igual sem as (tags);
// 3) igual na comparação tolerante; 4) parecido (Dice >= --minimo), sempre preferindo USA/World/Brazil/Europe.
function choose(game, index) {
  const set = new Set(index);
  const own = game.console === 'arcade' ? [game.fullTitle] : [game.base, game.matchedKey].filter(Boolean);
  for (const n of own) if (set.has(thumbName(n)) || set.has(n)) return { name: n, how: 'exato', score: 1 };
  const want = normalize(game.console === 'arcade' ? game.fullTitle : game.base);
  let m = want ? index.filter((n) => normalize(n) === want) : [];
  if (m.length) return { name: bestByRegion(m), how: 'sem tags', score: 1 };
  const wl = loose(game.console === 'arcade' ? game.fullTitle : game.base);
  m = wl ? index.filter((n) => loose(n) === wl) : [];
  if (m.length) return { name: bestByRegion(m), how: 'tolerante', score: 1 };
  const ww = words(game.console === 'arcade' ? game.fullTitle : game.base);
  const scored = []; const seenBase = new Set();
  for (const n of index) { const k = loose(n); if (seenBase.has(k)) continue; seenBase.add(k); const s = dice(ww, words(n)); if (s >= 0.55) scored.push({ n, s }); }
  scored.sort((a, b) => b.s - a.s);
  const top = scored.slice(0, 3).map((x) => ({ name: bestByRegion(index.filter((n) => loose(n) === loose(x.n))), score: x.s }));
  if (top[0] && top[0].score >= MIN && words(top[0].name)[0] === ww[0]) return { name: top[0].name, how: 'parecido', score: top[0].score, top };
  return { name: '', how: 'nao', score: top[0]?.score || 0, top };
}

// ---------------------------------------------------------------- execução
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const csvq = (s) => '"' + String(s ?? '').replace(/"/g, '""') + '"';
(async () => {
  const games = listGames();
  console.log(`Biblioteca: ${games.length} itens${DRY ? '  (modo teste: nada será baixado nem gravado)' : ''}`);
  const byConsole = new Map(); for (const g of games) { if (!byConsole.has(g.console)) byConsole.set(g.console, []); byConsole.get(g.console).push(g); }
  const rows = [], counts = {};
  for (const [cid, list] of byConsole) {
    const c = CONSOLES.find((x) => x.id === cid); const k = (counts[c.short] = { ja: 0, novas: 0, parecidas: 0, sem: 0, semBase: 0 });
    const pending = list.filter((g) => !fs.existsSync(path.join(COVER_ROOT, cid, sha1(cid + '/' + g.base) + '.png')));
    k.ja = list.length - pending.length;
    if (!pending.length) continue;
    if (!c.repo) { k.semBase = pending.length; for (const g of pending) rows.push({ g, c, status: 'Sem base de capas para este console', sug: [] }); continue; }
    const index = await repoIndex(c.repo);
    if (!index) { k.sem += pending.length; console.log(`  (${c.short}: não deu para ler a lista de capas agora)`); for (const g of pending) rows.push({ g, c, status: 'Não deu para ler a lista de capas (internet ou limite do GitHub)', sug: [] }); continue; }
    let i = 0;
    const worker = async () => {
      while (i < pending.length) {
        const g = pending[i++]; const r = choose(g, index);
        const target = path.join(COVER_ROOT, cid, sha1(cid + '/' + g.base) + '.png');
        if (r.name && (DRY || await download(c.repo, r.name, target))) {
          if (r.how === 'parecido') { k.parecidas++; rows.push({ g, c, status: 'Aplicada por semelhança (' + Math.round(r.score * 100) + '%)', used: r.name, sug: r.top || [] }); }
          else k.novas++;
        } else { k.sem++; rows.push({ g, c, status: r.name ? 'Capa encontrada, mas o download falhou' : 'Não encontrada', sug: r.top || [] }); }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  }
  // o app deixa de pular por 7 dias os que agora têm capa
  if (!DRY) {
    const missFile = path.join(COVER_ROOT, 'faltando.json'), miss = readJson(missFile, null);
    if (miss) { for (const g of games) if (fs.existsSync(path.join(COVER_ROOT, g.console, sha1(g.console + '/' + g.base) + '.png'))) delete miss[g.console + '/' + g.base]; for (const g of rows.filter((r) => !r.used)) delete miss[g.g.console + '/' + g.g.base]; fs.writeFileSync(missFile, JSON.stringify(miss)); }
  }
  // terminal: só números
  let tot = { ja: 0, novas: 0, parecidas: 0, sem: 0, semBase: 0 };
  for (const [label, k] of Object.entries(counts)) { for (const f in tot) tot[f] += k[f]; console.log(`  ${label.padEnd(5)} já tinham ${String(k.ja).padStart(5)} | novas ${String(k.novas).padStart(5)} | por semelhança ${String(k.parecidas).padStart(4)} | sem capa ${String(k.sem + k.semBase).padStart(4)}`); }
  console.log(`Total: já tinham ${tot.ja} | ${DRY ? 'achariam' : 'aplicadas'} ${tot.novas} | por semelhança ${tot.parecidas} | sem capa ${tot.sem + tot.semBase}`);
  // relatório para a pessoa (nomes só aqui)
  if (!DRY) {
    await fsp.mkdir(REPORT_DIR, { recursive: true });
    const when = new Date().toLocaleString('pt-BR');
    const tr = rows.map(({ g, c, status, used, sug }) => `<tr><td>${esc(c.short)}</td><td>${esc(g.file)}</td><td class="${used ? 'ok' : 'no'}">${esc(status)}${used ? '<br><small>usada: ' + esc(used) + '</small>' : ''}</td><td>${(sug || []).map((s) => esc(s.name) + ' <small>(' + Math.round(s.score * 100) + '%)</small>').join('<br>') || '<small>nenhuma parecida</small>'}</td></tr>`).join('\n');
    const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Lume — relatório de capas</title><style>body{font:14px system-ui;background:#0b1024;color:#e9f2ff;margin:24px}h1{font-size:22px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #26305a;padding:8px;text-align:left;vertical-align:top}th{color:#63e6ff}.ok{color:#ffc46b}.no{color:#ff7b8f}small{color:#9aa6c8}p{color:#b8c3e6}</style>
<h1>Capas da biblioteca — ${esc(when)}</h1>
<p>Já tinham capa: ${tot.ja} · aplicadas agora: ${tot.novas} · por semelhança (confira): ${tot.parecidas} · sem capa: ${tot.sem + tot.semBase}</p>
<p><b>Como usar:</b> "Aplicada por semelhança" pegou o nome mais parecido; se a capa estiver errada, apague o arquivo da capa ou renomeie o jogo. Em "Não encontrada", a coluna Sugestões mostra os nomes mais próximos da base de capas: renomear o arquivo para um deles (mantendo a extensão) faz a capa aparecer na próxima vez. <b>Atenção:</b> o save do jogo usa o nome do arquivo; ao renomear, renomeie também o .srm/.state em Lume Games Data\\saves (ou jogue com o nome novo desde o início).</p>
<table><tr><th>Console</th><th>Arquivo</th><th>Resultado</th><th>Sugestões de nome (base de capas)</th></tr>
${tr}
</table></html>`;
    const htmlFile = path.join(REPORT_DIR, 'Relatório de capas.html'); await fsp.writeFile(htmlFile, html);
    const csv = ['console;arquivo;resultado;capa usada;sugestao 1;sugestao 2;sugestao 3', ...rows.map(({ g, c, status, used, sug }) => [c.short, g.file, status, used || '', ...(sug || []).map((s) => s.name)].map(csvq).join(';'))].join('\r\n');
    await fsp.writeFile(path.join(REPORT_DIR, 'Relatório de capas.csv'), '﻿' + csv);
    console.log('Relatório: ' + htmlFile);
  }
})().catch((e) => { console.error('Erro: ' + e.message); process.exit(1); });
