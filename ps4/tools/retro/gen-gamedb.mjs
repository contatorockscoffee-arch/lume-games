#!/usr/bin/env node
// gen-gamedb.mjs - builds the offline game-metadata tables used by the Lume Retro
// frontend (assets/retrodb/*.tsv).
//
// Sources:
//   * libretro-thumbnails (Named_Boxarts file lists, via the GitHub git trees API / `gh`)
//   * libretro-database   (metadat/*.dat, raw.githubusercontent.com)
//   * MAME 2003-Plus core metadata (vendor/cores/mame2003-plus-libretro/metadata)
//
// Downloads are cached as plain data in tools/retro/.cache/ (nothing downloaded is ever
// executed). Re-run at any time; pass --refresh to ignore the cache and download again.
//
// Output: one line per game, 8 tab-separated columns, UTF-8, LF, sorted by key (UTF-8 bytes):
//   key  title  genre  developer  year  players  boxart  summary
//
// Usage: node tools/retro/gen-gamedb.mjs [--refresh] [--only=nes,snes,...] [--out=dir]

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const CACHE = path.join(HERE, '.cache');
let OUT = path.join(ROOT, 'assets', 'retrodb');
const MAME_META = path.join(ROOT, 'vendor', 'cores', 'mame2003-plus-libretro', 'metadata');

const args = process.argv.slice(2);
const REFRESH = args.includes('--refresh');
const ONLY = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
// --out=<dir>: write the .tsv files somewhere else (e.g. to diff against assets/retrodb).
const OUT_ARG = (args.find((a) => a.startsWith('--out=')) || '').slice(6);
if (OUT_ARG) OUT = path.resolve(OUT_ARG);

const DB_REPO = 'libretro/libretro-database';
const META_FIELDS = ['genre', 'developer', 'publisher', 'releaseyear', 'maxusers'];

const SYSTEMS = [
  { id: 'nes', thumbs: 'Nintendo_-_Nintendo_Entertainment_System', db: 'Nintendo - Nintendo Entertainment System' },
  { id: 'snes', thumbs: 'Nintendo_-_Super_Nintendo_Entertainment_System', db: 'Nintendo - Super Nintendo Entertainment System' },
  { id: 'gb', thumbs: 'Nintendo_-_Game_Boy', db: 'Nintendo - Game Boy' },
  { id: 'gbc', thumbs: 'Nintendo_-_Game_Boy_Color', db: 'Nintendo - Game Boy Color' },
  { id: 'gba', thumbs: 'Nintendo_-_Game_Boy_Advance', db: 'Nintendo - Game Boy Advance' },
  { id: 'megadrive', thumbs: 'Sega_-_Mega_Drive_-_Genesis', db: 'Sega - Mega Drive - Genesis' },
  { id: 'mastersystem', thumbs: 'Sega_-_Master_System_-_Mark_III', db: 'Sega - Master System - Mark III' },
  { id: 'gamegear', thumbs: 'Sega_-_Game_Gear', db: 'Sega - Game Gear' },
  { id: 'ps1', thumbs: 'Sony_-_PlayStation', db: 'Sony - PlayStation', disc: true },
  { id: 'atari2600', thumbs: 'Atari_-_2600', db: 'Atari - 2600' },
  // --- second batch -------------------------------------------------------------------
  // Optional keys (defaults keep the behaviour of the entries above):
  //   fields:  metadat/<field>/ dats that exist for this system (default: all META_FIELDS)
  //   alt:     other libretro-database spellings whose metadat/<field>/ dats are merged in
  //            (only fill fields that are still empty)
  //   noIntro: false = no metadat/no-intro dat for this system
  //   root:    false = no root metadat/<db>.dat (disc systems)
  //   extra:   more clrmamepro dats giving names (+ inline genre/developer/publisher/
  //            manufacturer/releaseyear/year/users):
  //              { rel: path inside libretro-database, game: add game names as keys,
  //                rom: 'all' | 'boxart' = add rom file names (no extension) as keys,
  //                'boxart' only when a box art with exactly that name exists }
  //   tosec:   fill empty year/developer from TOSEC-style names "Title (1985)(Publisher)"
  { id: 'sg1000', thumbs: 'Sega_-_SG-1000', db: 'Sega - SG-1000',
    extra: [{ rel: 'metadat/tosec/Sega - SG-1000.dat', rom: 'boxart' }], tosec: true },
  { id: 'segacd', thumbs: 'Sega_-_Mega-CD_-_Sega_CD', db: 'Sega - Mega-CD - Sega CD', disc: true, root: false, fields: [] },
  { id: 'pcengine', thumbs: 'NEC_-_PC_Engine_-_TurboGrafx_16', db: 'NEC - PC Engine - TurboGrafx 16',
    extra: [{ rel: 'metadat/lost-level-archive/NEC - PC Engine - TurboGrafx 16.dat', game: true }] },
  { id: 'pcenginecd', thumbs: 'NEC_-_PC_Engine_CD_-_TurboGrafx-CD', db: 'NEC - PC Engine CD - TurboGrafx-CD', disc: true, root: false },
  { id: 'supergrafx', thumbs: 'NEC_-_PC_Engine_SuperGrafx', db: 'NEC - PC Engine SuperGrafx' },
  { id: 'ngp', thumbs: 'SNK_-_Neo_Geo_Pocket', db: 'SNK - Neo Geo Pocket' },
  { id: 'ngpc', thumbs: 'SNK_-_Neo_Geo_Pocket_Color', db: 'SNK - Neo Geo Pocket Color' },
  { id: 'wonderswan', thumbs: 'Bandai_-_WonderSwan', db: 'Bandai - WonderSwan' },
  { id: 'wonderswancolor', thumbs: 'Bandai_-_WonderSwan_Color', db: 'Bandai - WonderSwan Color' },
  { id: 'virtualboy', thumbs: 'Nintendo_-_Virtual_Boy', db: 'Nintendo - Virtual Boy' },
  { id: 'atarilynx', thumbs: 'Atari_-_Lynx', db: 'Atari - Lynx',
    extra: [
      { rel: 'metadat/headered/Atari - Lynx.dat', game: true },
      { rel: 'metadat/lost-level-archive/Atari - Lynx.dat', game: true },
      { rel: 'metadat/tosec/Atari - Lynx.dat', rom: 'boxart' },
    ], tosec: true },
  { id: 'atari7800', thumbs: 'Atari_-_7800', db: 'Atari - 7800',
    extra: [
      { rel: 'metadat/headered/Atari - 7800.dat', game: true },
      { rel: 'metadat/lost-level-archive/Atari - 7800.dat', game: true },
      { rel: 'metadat/tosec/Atari - 7800.dat', rom: 'boxart' },
    ], tosec: true },
  { id: 'atari5200', thumbs: 'Atari_-_5200', db: 'Atari - 5200',
    extra: [{ rel: 'metadat/tosec/Atari - 5200.dat', rom: 'boxart' }], tosec: true },
  { id: 'atari800', thumbs: 'Atari_-_8-bit_Family', db: 'Atari - 8-bit Family', fields: [],
    extra: [{ rel: 'metadat/tosec/Atari - 8-bit Family.dat', rom: 'boxart' }], tosec: true },
  { id: 'colecovision', thumbs: 'Coleco_-_ColecoVision', db: 'Coleco - ColecoVision',
    extra: [{ rel: 'metadat/lost-level-archive/Coleco - ColecoVision.dat', game: true }] },
  { id: 'msx', thumbs: 'Microsoft_-_MSX', db: 'Microsoft - MSX',
    extra: [{ rel: 'metadat/lost-level-archive/Microsoft - MSX.dat', game: true }] },
  { id: 'msx2', thumbs: 'Microsoft_-_MSX2', db: 'Microsoft - MSX2', alt: [['Microsoft - MSX 2', ['genre', 'developer', 'publisher', 'releaseyear']]] },
  { id: 'vectrex', thumbs: 'GCE_-_Vectrex', db: 'GCE - Vectrex',
    extra: [
      { rel: 'metadat/homebrew/GCE - Vectrex.dat', game: true },
      { rel: 'metadat/lost-level-archive/GCE - Vectrex.dat', game: true },
    ] },
  { id: 'intellivision', thumbs: 'Mattel_-_Intellivision', db: 'Mattel - Intellivision',
    extra: [
      { rel: 'metadat/homebrew/Mattel - Intellivision.dat', game: true },
      { rel: 'metadat/lost-level-archive/Mattel - Intellivision.dat', game: true },
      { rel: 'metadat/tosec/Mattel - Intellivision.dat', rom: 'boxart' },
    ], tosec: true },
  { id: 'o2em', thumbs: 'Magnavox_-_Odyssey2', db: 'Magnavox - Odyssey2', fields: ['genre', 'developer', 'publisher', 'releaseyear'],
    alt: [['Magnavox - Odyssey 2', ['genre', 'developer', 'publisher', 'releaseyear', 'maxusers']]],
    extra: [{ rel: 'metadat/lost-level-archive/Magnavox - Odyssey2.dat', game: true }] },
  { id: 'pokemini', thumbs: 'Nintendo_-_Pokemon_Mini', db: 'Nintendo - Pokemon Mini', fields: [],
    extra: [
      { rel: 'metadat/homebrew/Nintendo - Pokemon Mini.dat', game: true },
      { rel: 'metadat/lost-level-archive/Nintendo - Pokemon Mini.dat', game: true },
    ] },
  { id: 'gameandwatch', thumbs: 'Handheld_Electronic_Game', db: 'Handheld Electronic Game', noIntro: false, fields: [],
    extra: [{ rel: 'dat/Handheld Electronic Game.dat', game: true }] },
  // Box art follows the World of Spectrum names of dat/Sinclair - ZX Spectrum.dat; the
  // no-intro/metadat "+3" set (disk images) is merged in as well.
  { id: 'zxspectrum', thumbs: 'Sinclair_-_ZX_Spectrum', db: 'Sinclair - ZX Spectrum +3',
    extra: [{ rel: 'dat/Sinclair - ZX Spectrum.dat', game: true }] },
  { id: 'zx81', thumbs: 'Sinclair_-_ZX_81', db: 'Sinclair - ZX 81', noIntro: false, fields: [],
    extra: [{ rel: 'dat/Sinclair - ZX 81.dat', game: true }], tosec: true },
  { id: 'amstradcpc', thumbs: 'Amstrad_-_CPC', db: 'Amstrad - CPC', noIntro: false, fields: [],
    extra: [
      { rel: 'dat/Amstrad - CPC.dat', game: true },
      { rel: 'metadat/tosec/Amstrad - CPC.dat', game: true, rom: 'boxart' },
      { rel: 'metadat/lost-level-archive/Amstrad - CPC.dat', game: true },
    ], tosec: true },
  { id: 'thomson', thumbs: 'Thomson_-_MOTO', db: 'Thomson - MOTO', noIntro: false, fields: [],
    extra: [{ rel: 'metadat/tosec/Thomson - MOTO.dat', game: true, rom: 'all' }], tosec: true },
  { id: 'neocd', thumbs: 'SNK_-_Neo_Geo_CD', db: 'SNK - Neo Geo CD', disc: true, root: false, fields: [] },
];
const ARCADE = { id: 'arcade', thumbs: 'MAME' };
// FinalBurn Neo: names/years/manufacturers from metadat/fbneo-split; genre, players and
// summary borrowed from the MAME 2003-Plus metadata when the short name matches.
const FBNEO = { id: 'fbneo', thumbs: 'FBNeo_-_Arcade_Games', rel: 'metadat/fbneo-split/FBNeo - Arcade Games.dat' };
// Set to false to leave the fbneo summary column empty (size budget).
const FBNEO_SUMMARY = true;

// ---------------------------------------------------------------------------------------
// Genre translation (pt-BR)

const GENRE_PT = new Map(
  Object.entries({
    'action': 'Ação',
    'action adventure': 'Ação e aventura',
    'action-adventure': 'Ação e aventura',
    'action rpg': 'RPG de ação',
    'adventure': 'Aventura',
    'arcade': 'Arcade',
    'ball & paddle': 'Bola e raquete',
    "beat'em up": 'Briga de rua',
    "beat 'em up": 'Briga de rua',
    'beat-em-up': 'Briga de rua',
    'board': 'Tabuleiro',
    'board game': 'Tabuleiro',
    'card game': 'Cartas',
    'cards': 'Cartas',
    'casino': 'Cassino',
    'climbing': 'Plataforma',
    'compilation': 'Coletânea',
    'driving': 'Corrida',
    'educational': 'Educativo',
    'electromechanical': 'Eletromecânico',
    'fighter': 'Luta',
    'fighting': 'Luta',
    'fitness': 'Exercícios',
    'flight simulator': 'Simulador de voo',
    'gambling': 'Cassino',
    'hanafuda': 'Hanafuda',
    'horror': 'Terror',
    'light gun': 'Pistola de luz',
    'lightgun shooter': 'Pistola de luz',
    'mahjong': 'Mahjong',
    'maze': 'Labirinto',
    'medal game': 'Jogo de medalhas',
    'mini-games': 'Minijogos',
    'misc': 'Diversos',
    'misc.': 'Diversos',
    'miscellaneous': 'Diversos',
    'multigame': 'Coletânea',
    'multiplay': 'Multijogador',
    'music': 'Música',
    'music game': 'Música',
    'party': 'Festa',
    'pinball': 'Pinball',
    'platform': 'Plataforma',
    'platformer': 'Plataforma',
    'puzzle': 'Quebra-cabeça',
    'quiz': 'Quiz',
    'racing': 'Corrida',
    'rhythm': 'Ritmo',
    'role-playing (rpg)': 'RPG',
    'role-playing': 'RPG',
    'rpg': 'RPG',
    'run & gun': 'Tiro',
    "shoot'em up": 'Tiro',
    "shoot 'em up": 'Tiro',
    'shooter': 'Tiro',
    'simulation': 'Simulação',
    'slot machine': 'Caça-níquel',
    'sports': 'Esportes',
    'sport': 'Esportes',
    'sports with animals': 'Esportes',
    'stealth': 'Furtividade',
    'strategy': 'Estratégia',
    'survival horror': 'Terror',
    'system': 'Sistema',
    'tabletop': 'Tabuleiro',
    'trivia': 'Quiz',
    'utilities': 'Utilitário',
    'visual novel': 'Romance visual',
    'whac-a-mole': 'Acerte a toupeira',
    // libretro-database extras
    'adult': 'Adulto',
    'basketball': 'Esportes',
    'boxing': 'Esportes',
    'breakout': 'Bola e raquete',
    'breeding': 'Criação',
    'browser': 'Navegador',
    'building': 'Construção',
    'card': 'Cartas',
    'casual game': 'Casual',
    'chess': 'Tabuleiro',
    'constructing': 'Construção',
    'dancing': 'Dança',
    'data': 'Utilitário',
    'dating': 'Namoro',
    'demo': 'Demo',
    'football': 'Esportes',
    'gun': 'Pistola de luz',
    'hunting and fishing': 'Caça e pesca',
    'interactive comic': 'Quadrinho interativo',
    'interactive movie': 'Filme interativo',
    'mini games': 'Minijogos',
    'shogi': 'Tabuleiro',
    'sound novel': 'Romance visual',
    'tarot': 'Cartas',
    'tennis': 'Esportes',
    'thinking': 'Raciocínio',
    'various': 'Diversos',
    'wrestling': 'Esportes',
  }),
);

const unknownGenres = new Map();

function translateGenre(g) {
  g = clean(g);
  if (!g) return '';
  const k = g.toLowerCase();
  if (GENRE_PT.has(k)) return GENRE_PT.get(k);
  unknownGenres.set(g, (unknownGenres.get(g) || 0) + 1);
  return g;
}

// Arcade: catver "Main / Sub" -> pt-BR
function translateCatver(cat) {
  const c = clean(cat.replace(/\*\s*Mature\s*\*/i, ''));
  const [main, sub = ''] = c.split(/\s*\/\s*/);
  const m = main.toLowerCase();
  const s = sub.toLowerCase();
  if (m === 'fighter') return /versus|3d/.test(s) ? 'Luta' : 'Briga de rua';
  if (m === 'tabletop') {
    if (s === 'mahjong') return 'Mahjong';
    if (s === 'hanafuda') return 'Hanafuda';
    if (s === 'cards') return 'Cartas';
    return 'Tabuleiro';
  }
  if (m === 'arcade' && s === 'pinball') return 'Pinball';
  if (m === 'multigame' && s === 'compilation') return 'Coletânea';
  if (m === 'multigame' || m === 'multiplay') return 'Minijogos';
  if (m === 'casino' || m === 'slot machine') return 'Cassino';
  return translateGenre(main);
}

// ---------------------------------------------------------------------------------------
// Helpers

// RetroArch thumbnail-name substitution: &*/:`<>?\| -> _
const subst = (s) => s.replace(/[&*/:`<>?\\|]/g, '_');

function clean(s) {
  return String(s ?? '')
    .replace(/[\t\r\n\u0000-\u001f\u007f]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

// Names (keys/titles) are kept byte-exact (they must match file names); only control
// characters, which cannot appear in a TSV field, are replaced.
const nameField = (s) => String(s ?? '').replace(/[\t\r\n\u0000-\u001f\u007f]/g, ' ');

function year4(s) {
  const m = /^\s*((?:19|20)\d\d)\b/.exec(String(s ?? ''));
  return m ? m[1] : '';
}

function intOrEmpty(s) {
  const m = /^\s*(\d+)/.exec(String(s ?? ''));
  return m && Number(m[1]) > 0 ? String(Number(m[1])) : '';
}

function log(...a) {
  console.log(...a);
}

function ensureDir(d) {
  fs.mkdirSync(d, { recursive: true });
}

function gh(apiPath) {
  const out = execFileSync('gh', ['api', apiPath], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  return JSON.parse(out);
}

async function fetchText(url, cacheFile) {
  if (!REFRESH && fs.existsSync(cacheFile)) return fs.readFileSync(cacheFile, 'utf8');
  log(`  download ${url}`);
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const txt = await res.text();
      ensureDir(path.dirname(cacheFile));
      fs.writeFileSync(cacheFile, txt);
      return txt;
    } catch (e) {
      if (attempt >= 4) throw new Error(`${url}: ${e.message}`);
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
}

function utf8Compare(a, b) {
  return Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

function writeTsv(file, rows) {
  const seen = new Set();
  const lines = rows
    .map((r) => {
      if (r.length !== 8) throw new Error(`bad row ${r}`);
      return r.map((v, i) => (i < 2 ? nameField(v) : clean(v)));
    })
    .filter((r) => r[0] && !seen.has(r[0]) && seen.add(r[0]))
    .sort((a, b) => utf8Compare(a[0], b[0]))
    .map((r) => r.join('\t'));
  fs.writeFileSync(file, lines.length ? lines.join('\n') + '\n' : '', 'utf8');
  return lines.length;
}

// ---------------------------------------------------------------------------------------
// libretro-thumbnails: Named_Boxarts name lists

const branchInfo = {};

function boxartNames(repo) {
  const cacheFile = path.join(CACHE, 'thumbnails', `${repo}.json`);
  if (!REFRESH && fs.existsSync(cacheFile)) {
    const c = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    branchInfo[repo] = c.branch;
    return c;
  }
  log(`  list ${repo}/Named_Boxarts`);
  const branch = gh(`repos/libretro-thumbnails/${repo}`).default_branch;
  branchInfo[repo] = branch;
  const root = gh(`repos/libretro-thumbnails/${repo}/git/trees/${encodeURIComponent(branch)}`);
  const node = root.tree.find((t) => t.path === 'Named_Boxarts' && t.type === 'tree');
  if (!node) {
    const c = { branch, names: [], missing: true };
    ensureDir(path.dirname(cacheFile));
    fs.writeFileSync(cacheFile, JSON.stringify(c));
    return c;
  }
  const sub = gh(`repos/libretro-thumbnails/${repo}/git/trees/${node.sha}`);
  let entries = sub.tree;
  let truncated = !!sub.truncated;
  if (truncated) {
    // Fallback: blobless bare clone (metadata only) and list the folder with git ls-tree.
    log(`  tree truncated for ${repo}, using git ls-tree fallback`);
    const dir = path.join(CACHE, 'git', repo);
    if (!fs.existsSync(dir)) {
      execFileSync('git', ['clone', '--bare', '--filter=blob:none', '--depth=1', '--branch', branch,
        `https://github.com/libretro-thumbnails/${repo}.git`, dir], { stdio: 'inherit' });
    }
    const ls = execFileSync('git', ['--git-dir', dir, 'ls-tree', '-z', '--name-only', `HEAD:Named_Boxarts`],
      { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
    entries = ls.split('\0').filter(Boolean).map((p) => ({ path: p, type: 'blob', mode: '100644' }));
    truncated = false;
  }
  const names = [];
  let symlinks = 0;
  for (const e of entries) {
    if (e.type !== 'blob' || !/\.png$/i.test(e.path)) continue;
    if (e.mode === '120000') symlinks++;
    names.push(e.path.replace(/\.png$/i, ''));
  }
  const c = { branch, names, symlinks, truncated };
  ensureDir(path.dirname(cacheFile));
  fs.writeFileSync(cacheFile, JSON.stringify(c));
  return c;
}

// ---------------------------------------------------------------------------------------
// clrmamepro .dat parser -> array of { field: value | [values], rom: [ {..} ] }

function parseDat(text) {
  const toks = [];
  const re = /"((?:[^"\\\n]|\\.)*)"|([()])|([^\s()"]+)/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[1] !== undefined) toks.push({ s: m[1].replace(/\\(["\\])/g, '$1') });
    else if (m[2]) toks.push(m[2]);
    else toks.push({ s: m[3] });
  }
  let i = 0;
  function block() {
    // after '('
    const obj = {};
    while (i < toks.length && toks[i] !== ')') {
      const key = toks[i++];
      if (typeof key === 'string') continue; // stray paren
      const k = key.s;
      const v = toks[i];
      let val;
      if (v === '(') {
        i++;
        val = block();
      } else if (v === ')' || v === undefined) {
        break;
      } else {
        i++;
        val = v.s;
      }
      if (obj[k] === undefined) obj[k] = val;
      else if (Array.isArray(obj[k]) && obj[`__multi_${k}`]) obj[k].push(val);
      else {
        obj[k] = [obj[k], val];
        obj[`__multi_${k}`] = true;
      }
    }
    i++; // ')'
    return obj;
  }
  const out = [];
  while (i < toks.length) {
    const t = toks[i++];
    if (typeof t !== 'string' && (t.s === 'game' || t.s === 'machine') && toks[i] === '(') {
      i++;
      out.push(block());
    } else if (typeof t !== 'string' && toks[i] === '(') {
      i++;
      block(); // header (clrmamepro ( ... )) or unknown block
    }
  }
  return out;
}

const asList = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const romsOf = (g) => asList(g.rom).filter((r) => r && typeof r === 'object');

async function dbFile(sub, sysName) {
  return dbRaw(sub ? `metadat/${sub}/${sysName}.dat` : `metadat/${sysName}.dat`);
}

async function dbRaw(rel) {
  const url = `https://raw.githubusercontent.com/${DB_REPO}/master/${rel.split('/').map(encodeURIComponent).join('/')}`;
  return fetchText(url, path.join(CACHE, 'libretro-database', rel));
}

// ---------------------------------------------------------------------------------------
// Consoles

// TOSEC-style names: "Title (1985)(Publisher)(FR)[a]" -> { year, publisher }
function tosecInfo(n) {
  const m = /\((19\d\d|20\d\d|19xx|198x|199x|20xx)(?:-\d\d(?:-\d\d)?)?\)\(([^()]+)\)/i.exec(n);
  if (!m) return { year: '', publisher: '' };
  const pub = clean(m[2]);
  return { year: year4(m[1]), publisher: pub === '-' ? '' : pub.replace(/ - /g, ' / ') };
}

// Extra clrmamepro dats (see the SYSTEMS comment). Returns Map name -> inline meta.
async function loadExtras(sys, { names, boxSet, addCrc, used, missing }) {
  const inline = new Map();
  for (const x of sys.extra || []) {
    const txt = await dbRaw(x.rel);
    if (!txt) {
      missing.push(x.rel);
      continue;
    }
    used.push(x.rel);
    for (const g of parseDat(txt)) {
      if (!g.name) continue;
      const keys = new Set();
      if (x.game) keys.add(subst(nameField(g.name)));
      if (x.rom) {
        for (const r of romsOf(g)) {
          if (!r.name) continue;
          const n = subst(nameField(String(r.name).replace(/\.[A-Za-z0-9]{1,5}$/, '')));
          if (x.rom === 'all' || boxSet.has(n)) keys.add(n);
        }
      }
      const vals = {
        genre: clean(asList(g.genre)[0]),
        developer: clean(asList(g.developer)[0] ?? asList(g.manufacturer)[0]),
        publisher: clean(asList(g.publisher)[0]),
        releaseyear: clean(asList(g.releaseyear)[0] ?? asList(g.year)[0]),
        maxusers: clean(asList(g.users)[0]),
      };
      for (const n of keys) {
        if (!n) continue;
        names.add(n);
        for (const r of romsOf(g)) if (r.crc) addCrc(r.crc, n);
        let m = inline.get(n);
        if (!m) inline.set(n, (m = {}));
        for (const [f, v] of Object.entries(vals)) if (v && !m[f]) m[f] = v;
      }
    }
  }
  return inline;
}

function emptyMeta() {
  return { genre: '', developer: '', publisher: '', releaseyear: '', maxusers: '' };
}
const hasMeta = (m) => !!(m && (m.genre || m.developer || m.publisher || m.releaseyear || m.maxusers));
const baseTitle = (n) => n.replace(/\s*[([].*$/, '').trim().toLowerCase();

async function buildConsole(sys, report) {
  log(`[${sys.id}] ${sys.db}`);
  const thumbs = boxartNames(sys.thumbs);
  const boxSet = new Set(thumbs.names);
  const meta = new Map(); // substituted name -> meta
  const names = new Set(thumbs.names);
  const used = [];
  const missing = [];

  const metaFor = (n) => {
    let m = meta.get(n);
    if (!m) meta.set(n, (m = emptyMeta()));
    return m;
  };
  const setField = (n, f, v) => {
    if (!v) return;
    const m = metaFor(n);
    if (!m[f]) m[f] = v;
  };

  const fields = sys.fields || META_FIELDS;
  const crcNames = new Map();
  const addCrc = (crc, n) => {
    const c = String(crc).toUpperCase();
    if (!crcNames.has(c)) crcNames.set(c, new Set());
    crcNames.get(c).add(n);
  };
  const crcLookup = (crc) => crc && crcNames.get(String(crc).toUpperCase());

  if (!sys.disc) {
    // Cartridge systems: no-intro dat gives the canonical names + CRCs; metadat/<field>
    // dats are keyed by CRC (with a "comment" name).
    const ni = sys.noIntro === false ? null : await dbFile('no-intro', sys.db);
    if (ni) {
      used.push('no-intro');
      for (const g of parseDat(ni)) {
        if (!g.name) continue;
        const n = subst(nameField(g.name));
        names.add(n);
        for (const r of romsOf(g)) {
          if (!r.crc) continue;
          addCrc(r.crc, n);
        }
      }
    } else if (sys.noIntro !== false) missing.push('no-intro');

    // Extra name sources (homebrew, lost-level-archive, TOSEC, libretro dat/...): names
    // and CRCs are registered now; their inline metadata is applied after the metadat
    // field dats (which take precedence).
    const inline = await loadExtras(sys, { names, boxSet, addCrc, used, missing });

    const fieldSources = [[sys.db, fields], ...(sys.alt || [])];
    for (const [dbName, flist] of fieldSources) for (const f of flist) {
      const txt = await dbFile(f, dbName);
      const tag = dbName === sys.db ? f : `${f}(${dbName})`;
      if (!txt) {
        missing.push(tag);
        continue;
      }
      used.push(tag);
      const field = f === 'maxusers' ? 'users' : f;
      for (const g of parseDat(txt)) {
        const v = clean(asList(g[field])[0]);
        if (!v) continue;
        const targets = new Set();
        for (const r of romsOf(g)) {
          const s = crcLookup(r.crc);
          if (s) for (const n of s) targets.add(n);
        }
        // The "comment" name is only used when the CRC join found nothing (comment names
        // sometimes differ from the no-intro names, e.g. ':' vs ' - ').
        const label = g.comment || g.name;
        if (label && targets.size === 0) {
          const n = subst(clean(label));
          targets.add(n);
          names.add(n);
        }
        for (const n of targets) setField(n, f, v);
      }
    }
    for (const [n, m] of inline) for (const [f, v] of Object.entries(m)) setField(n, f, v);
  } else {
    // PlayStation: redump dat (names + serials) joined with metadat/Sony - PlayStation.dat
    // (psxdatacenter: genre/developer/publisher/releaseyear/users) by serial.
    const rd = await dbFile('redump', sys.db);
    const serialNames = new Map();
    const normSerial = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const serialsOf = (v) => asList(v).flatMap((s) => String(s).split(/[,;\s]+/)).map(normSerial).filter(Boolean);
    if (rd) {
      used.push('redump');
      for (const g of parseDat(rd)) {
        if (!g.name) continue;
        const n = subst(nameField(g.name));
        names.add(n);
        const ser = new Set([...serialsOf(g.serial), ...romsOf(g).flatMap((r) => serialsOf(r.serial))]);
        for (const s of ser) {
          if (!serialNames.has(s)) serialNames.set(s, new Set());
          serialNames.get(s).add(n);
        }
        for (const r of romsOf(g)) if (r.crc) addCrc(r.crc, n);
      }
    } else missing.push('redump');

    // Per-field subfolders (normally absent for PS1, but use them if they appear).
    const perField = [];
    for (const f of fields) {
      const txt = await dbFile(f, sys.db);
      if (txt) perField.push([f, txt]);
      else missing.push(f);
    }
    const main = sys.root === false ? null : await dbFile('', sys.db);
    const sources = [];
    if (main) {
      used.push(`(root) metadat/${sys.db}.dat`);
      sources.push(['*', main]);
    }
    for (const [f, txt] of perField) {
      used.push(f);
      sources.push([f, txt]);
    }
    for (const [which, txt] of sources) {
      for (const g of parseDat(txt)) {
        const vals = {
          genre: clean(asList(g.genre)[0]),
          developer: clean(asList(g.developer)[0]),
          publisher: clean(asList(g.publisher)[0]),
          releaseyear: clean(asList(g.releaseyear)[0]),
          maxusers: clean(asList(g.users)[0]),
        };
        const targets = new Set();
        const ser = [...serialsOf(g.serial), ...romsOf(g).flatMap((r) => serialsOf(r.serial))];
        for (const s of ser) for (const n of serialNames.get(s) || []) targets.add(n);
        // Per-field dats (e.g. PC Engine CD) are keyed by a track CRC.
        if (which !== '*') for (const r of romsOf(g)) for (const n of crcLookup(r.crc) || []) targets.add(n);
        for (const r of romsOf(g)) {
          if (r.name) {
            const n = subst(clean(r.name.replace(/\.(cue|bin|chd|iso|img|pbp|m3u|ccd)$/i, '')));
            if (names.has(n)) targets.add(n);
          }
        }
        const label = g.comment || g.name;
        if (label && targets.size === 0) {
          const n = subst(clean(label));
          targets.add(n);
          names.add(n);
        }
        for (const n of targets) {
          for (const [f, v] of Object.entries(vals)) {
            if (which === '*' || which === f) setField(n, f, v);
          }
        }
      }
    }
  }

  // Fallback for names with no metadata at all (e.g. box-art-only names, revisions):
  // borrow from another entry of the same system with the same base title.
  const byBase = new Map();
  for (const [n, m] of [...meta].sort((a, b) => utf8Compare(a[0], b[0]))) {
    if (!hasMeta(m)) continue;
    const b = baseTitle(n);
    const prev = byBase.get(b);
    const score = (x) => ['genre', 'developer', 'publisher', 'releaseyear', 'maxusers'].filter((k) => x[k]).length;
    if (!prev || score(m) > score(prev)) byBase.set(b, m);
  }
  let borrowed = 0;

  const rows = [];
  let withMeta = 0;
  let boxart = 0;
  for (const n of names) {
    if (!n) continue;
    let m = meta.get(n);
    if (!hasMeta(m)) {
      const alt = byBase.get(baseTitle(n));
      if (alt) {
        m = alt;
        borrowed++;
      }
    }
    m = m || emptyMeta();
    if (hasMeta(m)) withMeta++;
    const b = boxSet.has(n) ? 1 : 0;
    boxart += b;
    let dev = m.developer || m.publisher;
    let yr = year4(m.releaseyear);
    if (sys.tosec && (!dev || !yr)) {
      const t = tosecInfo(n);
      if (!dev && t.publisher) dev = t.publisher;
      if (!yr && t.year) yr = t.year;
    }
    rows.push([
      n,
      n,
      translateGenre(m.genre.split(/\s*[,/|]\s*(?=[A-Z])/)[0]),
      dev,
      yr,
      intOrEmpty(m.maxusers),
      String(b),
      '',
    ]);
  }
  const file = path.join(OUT, `${sys.id}.tsv`);
  const count = writeTsv(file, rows);
  report.push({
    id: sys.id,
    lines: count,
    bytes: fs.statSync(file).size,
    boxart,
    boxartFiles: thumbs.names.length,
    symlinks: thumbs.symlinks || 0,
    withMeta,
    borrowed,
    branch: thumbs.branch,
    used,
    missing,
    boxartMissing: !!thumbs.missing,
  });
}

// ---------------------------------------------------------------------------------------
// Arcade (MAME 2003-Plus)

function xmlUnescape(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function attrs(s) {
  const o = {};
  for (const m of s.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) o[m[1]] = xmlUnescape(m[2]);
  return o;
}

function parseCatver(text) {
  const map = new Map();
  let inCat = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('[')) {
      inCat = line.toLowerCase() === '[category]';
      continue;
    }
    if (!inCat || !line || line.startsWith(';')) continue;
    const eq = line.indexOf('=');
    if (eq > 0) map.set(line.slice(0, eq).trim(), line.slice(eq + 1).trim());
  }
  return map;
}

function summarize(bioLines) {
  // Paragraphs separated by blank lines. The first paragraph is the
  // "Title (c) date Maker." header; take the next prose paragraph.
  const paras = [];
  let cur = [];
  for (const l of bioLines) {
    if (l.trim() === '') {
      if (cur.length) paras.push(cur.join(' '));
      cur = [];
    } else cur.push(l.trim());
  }
  if (cur.length) paras.push(cur.join(' '));
  let i = 0;
  if (paras.length && /\(c\)|\u00a9/i.test(paras[0])) i = 1;
  const p = paras[i];
  if (!p || /^-\s.*-$/.test(p) || /^- [A-Z ]+ -/.test(p)) return '';
  let t = clean(p);
  const MAX = 280;
  if (t.length <= MAX) return t;
  const cut = t.slice(0, MAX);
  const sent = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (sent >= 100) return cut.slice(0, sent + 1);
  const sp = cut.lastIndexOf(' ');
  return cut.slice(0, sp > 0 ? sp : MAX).replace(/[\s,;:.-]+$/, '') + '…';
}

function parseHistory(text) {
  const map = new Map();
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.startsWith('$info=')) continue;
    const keys = l.slice(6).split(',').map((s) => s.trim()).filter(Boolean);
    let j = i + 1;
    while (j < lines.length && !lines[j].startsWith('$bio') && !lines[j].startsWith('$info=')) j++;
    if (j >= lines.length || !lines[j].startsWith('$bio')) continue;
    const bio = [];
    j++;
    while (j < lines.length && !lines[j].startsWith('$end') && !lines[j].startsWith('$info=')) bio.push(lines[j++]);
    const s = summarize(bio);
    for (const k of keys) if (!map.has(k)) map.set(k, s);
    i = j;
  }
  return map;
}

let mameCache = null;

function loadMame() {
  if (mameCache) return mameCache;
  const xml = fs.readFileSync(path.join(MAME_META, 'mame2003-plus.xml'), 'utf8');
  const catver = parseCatver(fs.readFileSync(path.join(MAME_META, 'catver.ini'), 'latin1'));
  const history = parseHistory(fs.readFileSync(path.join(MAME_META, 'history.dat'), 'latin1'));

  const games = new Map();
  for (const m of xml.matchAll(/<game\s([^>]*)>([\s\S]*?)<\/game>/g)) {
    const a = attrs(m[1]);
    const body = m[2];
    const tag = (t) => {
      const r = new RegExp(`<${t}>([\\s\\S]*?)</${t}>`).exec(body);
      return r ? xmlUnescape(r[1]) : '';
    };
    const inp = /<input\s([^>]*)\/?>/.exec(body);
    games.set(a.name, {
      name: a.name,
      runnable: a.runnable !== 'no',
      isbios: a.isbios === 'yes',
      cloneof: a.cloneof || '',
      description: nameField(tag('description')),
      year: clean(tag('year')),
      manufacturer: clean(tag('manufacturer')),
      players: inp ? attrs(inp[1]).players || '' : '',
    });
  }
  return (mameCache = { games, catver, history });
}

async function buildArcade(report) {
  log('[arcade] MAME 2003-Plus');
  const thumbs = boxartNames(ARCADE.thumbs);
  const boxSet = new Set(thumbs.names);
  const { games, catver, history } = loadMame();

  const rows = [];
  let boxart = 0;
  let skipped = 0;
  let withSummary = 0;
  for (const g of games.values()) {
    const cat = catver.get(g.name) || (g.cloneof && catver.get(g.cloneof)) || '';
    if (!g.runnable || g.isbios || /^system\s*\/\s*bios/i.test(cat) || /\bbios\b/i.test(g.description) && !g.year) {
      skipped++;
      continue;
    }
    const title = g.description.trim() ? g.description : g.name;
    const b = boxSet.has(subst(title)) ? 1 : 0;
    boxart += b;
    let summary = history.get(g.name);
    if (!summary && g.cloneof) summary = history.get(g.cloneof);
    if (summary) withSummary++;
    rows.push([
      g.name,
      title,
      cat ? translateCatver(cat) : '',
      g.manufacturer,
      year4(g.year),
      intOrEmpty(g.players),
      String(b),
      summary || '',
    ]);
  }
  const file = path.join(OUT, 'arcade.tsv');
  const count = writeTsv(file, rows);
  report.push({
    id: 'arcade',
    lines: count,
    bytes: fs.statSync(file).size,
    boxart,
    boxartFiles: thumbs.names.length,
    symlinks: thumbs.symlinks || 0,
    withSummary,
    skipped,
    branch: thumbs.branch,
    used: ['mame2003-plus.xml', 'catver.ini', 'history.dat'],
    missing: [],
  });
}

// ---------------------------------------------------------------------------------------
// FinalBurn Neo (arcade): key = romset short name (zip name), title = full name.

async function buildFbneo(report) {
  log('[fbneo] FBNeo - Arcade Games');
  const thumbs = boxartNames(FBNEO.thumbs);
  const boxSet = new Set(thumbs.names);
  const txt = await dbRaw(FBNEO.rel);
  if (!txt) throw new Error(`missing ${FBNEO.rel}`);
  const { games: mame, catver, history } = loadMame();

  // MAME 2003-Plus extras for a short name (or its MAME parent).
  const mameInfo = (key) => {
    const g = mame.get(key);
    const parent = g && g.cloneof;
    const cat = catver.get(key) || (parent && catver.get(parent)) || '';
    return {
      genre: cat && !/^system\s*\/\s*bios/i.test(cat) ? translateCatver(cat) : '',
      players: intOrEmpty((g && g.players) || (parent && mame.get(parent) && mame.get(parent).players)),
      summary: history.get(key) || (parent && history.get(parent)) || '',
    };
  };

  const entries = [];
  let skipped = 0;
  for (const g of parseDat(txt)) {
    const title = nameField(g.name || '');
    const zip = romsOf(g).map((r) => String(r.name || '')).find((n) => /\.zip$/i.test(n));
    if (!title || !zip) continue;
    const key = zip.replace(/\.zip$/i, '');
    const year = year4(asList(g.releaseyear)[0]);
    if (/\bbios\b\s*\)?\s*$/i.test(title)) {
      skipped++;
      continue;
    }
    entries.push({ key, title, year, maker: clean(asList(g.publisher)[0] ?? asList(g.manufacturer)[0]), ...mameInfo(key) });
  }

  // Clones not in MAME 2003-Plus borrow genre/players/summary from an entry with the same
  // base title (e.g. "Aliens (Japan set 1)" <- "Aliens (World set 1)").
  const byBase = new Map();
  for (const e of [...entries].sort((a, b) => utf8Compare(a.key, b.key))) {
    const score = (x) => (x.genre ? 1 : 0) + (x.players ? 1 : 0) + (x.summary ? 1 : 0);
    const b = baseTitle(e.title);
    if (!score(e)) continue;
    const prev = byBase.get(b);
    if (!prev || score(e) > score(prev)) byBase.set(b, e);
  }

  const rows = [];
  let boxart = 0;
  let withSummary = 0;
  let borrowed = 0;
  for (const e of entries) {
    const alt = byBase.get(baseTitle(e.title));
    if (alt && alt !== e && (!e.genre || !e.players || !e.summary)) {
      borrowed++;
      e.genre ||= alt.genre;
      e.players ||= alt.players;
      e.summary ||= alt.summary;
    }
    const b = boxSet.has(subst(e.title)) ? 1 : 0;
    boxart += b;
    if (e.summary) withSummary++;
    rows.push([e.key, e.title, e.genre, e.maker, e.year, e.players, String(b), FBNEO_SUMMARY ? e.summary : '']);
  }
  const file = path.join(OUT, 'fbneo.tsv');
  const count = writeTsv(file, rows);
  report.push({
    id: 'fbneo',
    lines: count,
    bytes: fs.statSync(file).size,
    boxart,
    boxartFiles: thumbs.names.length,
    symlinks: thumbs.symlinks || 0,
    withSummary: FBNEO_SUMMARY ? withSummary : 0,
    skipped,
    borrowed,
    branch: thumbs.branch,
    used: [FBNEO.rel, 'mame2003-plus.xml (players)', 'catver.ini (genre)', FBNEO_SUMMARY ? 'history.dat (summary)' : ''].filter(Boolean),
    missing: [],
  });
}

// ---------------------------------------------------------------------------------------

async function main() {
  ensureDir(CACHE);
  ensureDir(OUT);
  const report = [];
  for (const sys of SYSTEMS) {
    if (ONLY.length && !ONLY.includes(sys.id)) continue;
    await buildConsole(sys, report);
  }
  if (!ONLY.length || ONLY.includes('arcade')) await buildArcade(report);
  if (!ONLY.length || ONLY.includes('fbneo')) await buildFbneo(report);
  const known = new Set([...SYSTEMS.map((x) => x.id), ARCADE.id, FBNEO.id]);
  for (const id of ONLY) if (!known.has(id)) log(`unknown system id: ${id}`);

  log('\nsystem        lines     bytes   boxart=1 / files  branch  notes');
  let total = 0;
  for (const r of report) {
    total += r.bytes;
    const notes = [
      r.withMeta !== undefined ? `meta=${r.withMeta} (borrowed ${r.borrowed})` : `summary=${r.withSummary} skipped=${r.skipped}`,
      r.symlinks ? `symlinks=${r.symlinks}` : '',
      r.missing.length ? `missing: ${r.missing.join(',')}` : '',
      `used: ${r.used.join(',')}`,
    ].filter(Boolean).join('; ');
    log(`${r.id.padEnd(12)} ${String(r.lines).padStart(6)} ${String(r.bytes).padStart(9)} ${String(r.boxart).padStart(9)} / ${String(r.boxartFiles).padEnd(6)} ${r.branch}  ${notes}`);
  }
  log(`total bytes (tsv): ${total}`);
  if (unknownGenres.size) {
    log('\nuntranslated genres (kept as-is):');
    for (const [g, n] of [...unknownGenres].sort((a, b) => b[1] - a[1])) log(`  ${n}\t${g}`);
  }
  // Merge with the previous report so --only runs keep the other systems' entries.
  const repFile = path.join(CACHE, 'last-report.json');
  let merged = report;
  if (ONLY.length && !OUT_ARG && fs.existsSync(repFile)) {
    try {
      const ids = new Set(report.map((r) => r.id));
      merged = [...JSON.parse(fs.readFileSync(repFile, 'utf8')).filter((r) => !ids.has(r.id)), ...report];
    } catch {}
  }
  if (!OUT_ARG) fs.writeFileSync(repFile, JSON.stringify(merged, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
