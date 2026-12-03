import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const sources = [
  { id: 'retro-roms-best-set', label: 'Retro ROMs Best Set' },
  { id: 'neverhood-the-j', label: 'PS1 Collection' },
  { id: 'niv-bible-the-20-lost-levels-of-joshua-usa-unl_202306', label: 'Game Boy Collection', console: 'gb' },
  { id: 'garfield-caught-in-the-act-usa-europe', label: 'Game Gear Collection', console: 'gamegear' },
  { id: 'snk-vs.-capcom-the-match-of-the-millennium-world-en-ja_202306', label: 'Neo Geo Pocket Color Collection', console: 'ngpc' },
  { id: 'mortal-kombat-3-usa_20230612', label: 'Genesis Collection', console: 'megadrive' },
  { id: 'harry-potter-and-the-chamber-of-secrets-usa-europe-en-fr-de-es-it-nl-pt-sv-da', label: 'Game Boy Color Collection', console: 'gbc' },
  { id: 'alien-brigade-usa_202306', label: 'Atari 7800 Collection', console: 'atari7800' },
  { id: 'rescue-on-fractalus-usa', label: 'Atari 5200 Collection', console: 'atari5200' },
  { id: 'bonk-iii-bonks-big-adventure-usa', label: 'TurboGrafx 16 Collection', console: 'pcengine' },
  { id: 'mortal-kombat-ii-europe', label: 'Master System Collection', console: 'mastersystem' },
  { id: 'harry-potter-and-the-goblet-of-fire-usa-europe-en-fr-de-es-it-nl-da', label: 'GBA Collection', console: 'gba' },
  { id: 'action-52-usa-rev-a-unl_202306', label: 'NES Collection', console: 'nes' },
  { id: 'mortal-kombat-3-usa_202306', label: 'Sega Genesis Collection', console: 'megadrive' },
  { id: '32-in-1-game-cartridge-europe.-7z_202306', label: 'Atari 2600 Collection', console: 'atari2600' },
  { id: 'chrono-trigger-usa_202306', label: 'SNES Collection', console: 'snes' },
];

const prefixConsole = [
  [/^Arcade - Mame/i, 'arcade'],
  [/^Atari - 2600/i, 'atari2600'], [/^Atari - 5200/i, 'atari5200'], [/^Atari - 7800/i, 'atari7800'],
  [/^Nintendo - NES/i, 'nes'], [/^Nintendo - SNES/i, 'snes'],
  [/^Nintendo - Game Boy Advance/i, 'gba'], [/^Nintendo - Game Boy Color/i, 'gbc'], [/^Nintendo - Game Boy/i, 'gb'],
  [/^Nintendo - Virtual Boy/i, 'virtualboy'], [/^Nintendo - Pokemon Mini/i, 'pokemini'],
  [/^Sega - Genesis/i, 'megadrive'], [/^Sega - Master System/i, 'mastersystem'], [/^Sega - Game Gear/i, 'gamegear'],
  [/^Sega - Sega CD/i, 'segacd'], [/^NEC - TurboGrafx CD/i, 'pcenginecd'], [/^NEC - TurboGrafx-16/i, 'pcengine'],
  [/^SNK - NEO GEO/i, 'arcade'], [/^SNK - Neo Geo Pocket Color/i, 'ngpc'], [/^SNK - Neo Geo Pocket/i, 'ngp'],
];

function encodedPath(name) { return name.split('/').map(encodeURIComponent).join('/'); }
function safeFile(name) { return name.split('/').at(-1).replace(/[\\\0-\x1f:*?"<>|]/g, '_'); }
function consoleForBundle(name) {
  if (name === 'neverhood-the-j') return 'ps1';
  return prefixConsole.find(([re]) => re.test(name))?.[1] || '';
}

// O mesmo nome de capa usado pelo runtime libretro-thumbnails.  Só emitimos
// cover_url quando a base local confirma a arte; assim não enfileiramos URLs
// inventadas para milhares de ROMs que não têm boxart.
function normName(value) {
  return String(value || '').replace(/[\[\(][^\]\)]*[\]\)]/g, '').replace(/, the\b/ig, '').replace(/^the\s+/i, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '');
}
function thumbSafe(value) { return String(value || '').replace(/[&*\/:`<>?\\|\"]/g, '_'); }
function coverFileBase(name) { return safeFile(name).replace(/\.[^.]+$/i, ''); }
const thumbRepos = {
  nes: 'Nintendo_-_Nintendo_Entertainment_System', snes: 'Nintendo_-_Super_Nintendo_Entertainment_System',
  gb: 'Nintendo_-_Game_Boy', gbc: 'Nintendo_-_Game_Boy_Color', gba: 'Nintendo_-_Game_Boy_Advance',
  megadrive: 'Sega_-_Mega_Drive_-_Genesis', mastersystem: 'Sega_-_Master_System_-_Mark_III',
  gamegear: 'Sega_-_Game_Gear', segacd: 'Sega_-_Mega-CD_-_Sega_CD', ps1: 'Sony_-_PlayStation',
  arcade: 'MAME', fbneo: 'FBNeo_-_Arcade_Games', ngp: 'SNK_-_Neo_Geo_Pocket', ngpc: 'SNK_-_Neo_Geo_Pocket_Color',
  pcengine: 'NEC_-_PC_Engine_-_TurboGrafx_16', pcenginecd: 'NEC_-_PC_Engine_CD_-_TurboGrafx-CD',
  supergrafx: 'NEC_-_PC_Engine_SuperGrafx', wonderswan: 'Bandai_-_WonderSwan',
  wonderswancolor: 'Bandai_-_WonderSwan_Color', virtualboy: 'Nintendo_-_Virtual_Boy',
  atarilynx: 'Atari_-_Lynx', atari2600: 'Atari_-_2600', atari5200: 'Atari_-_5200', atari7800: 'Atari_-_7800',
  atari800: 'Atari_-_8-bit_Family', colecovision: 'Coleco_-_ColecoVision', intellivision: 'Mattel_-_Intellivision',
  o2em: 'Magnavox_-_Odyssey2', vectrex: 'GCE_-_Vectrex', msx: 'Microsoft_-_MSX', msx2: 'Microsoft_-_MSX2',
  zxspectrum: 'Sinclair_-_ZX_Spectrum', zx81: 'Sinclair_-_ZX_81', amstradcpc: 'Amstrad_-_CPC',
  thomson: 'Thomson_-_MOTO', pokemini: 'Nintendo_-_Pokemon_Mini', gameandwatch: 'Handheld_Electronic_Game'
};
const dbCache = new Map();
async function coverFor(consoleName, fileName) {
  const repo = thumbRepos[consoleName];
  if (!repo) return '';
  if (!dbCache.has(consoleName)) {
    const dbPath = resolve(projectRoot, `assets/retrodb/${consoleName}.tsv`);
    let text = '';
    try { text = await readFile(dbPath, 'utf8'); } catch { /* console without a local DB */ }
    const rows = new Map();
    for (const line of text.split(/\r?\n/)) {
      const f = line.split('\t'); if (f.length < 7 || f[6] !== '1') continue;
      rows.set(normName(f[0]), f[0]); rows.set(normName(f[1]), f[0]);
    }
    dbCache.set(consoleName, rows);
  }
  const key = dbCache.get(consoleName).get(normName(coverFileBase(fileName)));
  if (!key) return '';
  const branch = consoleName === 'atari800' ? 'main' : 'master';
  return `https://raw.githubusercontent.com/libretro-thumbnails/${repo}/${branch}/Named_Boxarts/${encodeURIComponent(thumbSafe(key))}.png`;
}

const DATA = {};
const identities = new Set();
let included = 0, skipped = 0, duplicates = 0;
for (const source of sources) {
  const response = await fetch(`https://archive.org/metadata/${source.id}`);
  if (!response.ok) throw new Error(`${source.id}: HTTP ${response.status}`);
  const metadata = await response.json();
  const bundleConsole = consoleForBundle(source.id);
  for (const file of metadata.files || []) {
    const name = String(file.name || '');
    if (!name || name.startsWith('__') || /(?:_meta\.xml|_files\.xml|_reviews\.xml|_archive\.torrent|_itemimage\.png)$/i.test(name)) continue;
    const consoleName = source.console || bundleConsole || consoleForBundle(name);
    if (!consoleName || !/\.(?:zip|chd|cue|ccd|toc|m3u|iso|bin|gb|gbc|gba|nes|sfc|smc|md|gen|sms|gg|a26|a52|a78|lnx|pce|ngp|ngc)$/i.test(name)) { skipped++; continue; }
    const identity = `${consoleName}\u0000${safeFile(name).toLowerCase()}`;
    if (identities.has(identity)) { duplicates++; continue; }
    identities.add(identity);
    const url = `https://archive.org/download/${source.id}/${encodedPath(name)}`;
    const cover = await coverFor(consoleName, name);
    DATA[url] = {
      name: safeFile(name), file: safeFile(name), console: consoleName,
      size: Number(file.size) || 0, region: 'Archive', release: String(metadata.metadata?.date || '').slice(0, 4),
      ...(cover ? { cover_url: cover } : {})
    };
    included++;
  }
}
// Resolve from the script location so the generator works both from the
// project root and when invoked by SDL2/build.bat (whose cwd is SDL2/).
const out = resolve(projectRoot, 'assets/misc/archive-roms.json');
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify({ title: 'Archive ROMs autorizadas', DATA }, null, 2) + '\n', 'utf8');
console.log(`[archive-roms] ${included} entradas geradas, ${skipped} ignoradas, ${duplicates} duplicatas removidas -> ${out}`);
