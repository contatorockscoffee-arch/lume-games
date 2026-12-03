import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import process from 'node:process';

const source = process.argv[2];
if (!source) throw new Error('Informe o caminho do catálogo consolidado.');

const root = resolve(import.meta.dirname, '..');
const outputDir = resolve(root, 'src', 'catalogs');
const asText = value => Array.isArray(value) ? value.filter(v => typeof v === 'string').join(', ') : typeof value === 'string' ? value : '';
const safeUrl = value => /^https:\/\//i.test(value || '') ? value : '';
const magnetUris = value => {
  const found = new Set();
  const visit = entry => {
    if (typeof entry === 'string' && /^magnet:\?/i.test(entry.trim())) found.add(entry.trim());
    else if (Array.isArray(entry)) entry.forEach(visit);
    else if (entry && typeof entry === 'object') Object.values(entry).forEach(visit);
  };
  visit(value);
  return [...found].slice(0, 32);
};
const clean = entry => Object.fromEntries(Object.entries(entry).map(([key, value]) => [key, typeof value === 'string' ? value.slice(0, key === 'description' ? 2000 : 300) : value]));

const consolidated = JSON.parse(await readFile(source, 'utf8'));
const localItems = [];
for (const title of Array.isArray(consolidated.titles) ? consolidated.titles : []) {
  const releases = Array.isArray(title.releases) && title.releases.length ? title.releases : [{}];
  for (const release of releases) {
    localItems.push(clean({
      id: String(release.id || title.id || localItems.length),
      title: String(title.title || title.sortTitle || 'Sem título'),
      identity: asText(release.titleId || release.contentId || title.id),
      platform: asText(title.platforms) || 'PS4',
      kind: asText(release.kind || release.label) || 'Conteúdo',
      region: asText(release.regions || title.availableRegions),
      version: asText(release.version),
      release: asText(release.releaseDate || title.releaseYear),
      size: Number.isSafeInteger(release.sizeBytes) ? release.sizeBytes : 0,
      cover: safeUrl(title.coverUrl),
      description: asText(title.description),
      magnets: magnetUris({ title, release }),
      source: 'Catálogo consolidado'
    }));
  }
}

const pegasusUrl = 'https://raw.githubusercontent.com/Bacchantfurtherance294/pegasus-ps4-collection-catalog/main/pegasus-ps4-catalog.json';
const response = await fetch(pegasusUrl, { headers: { 'User-Agent': 'Lume-2.0 metadata importer' } });
if (!response.ok) throw new Error(`Não foi possível obter o catálogo Pegasus (HTTP ${response.status}).`);
const pegasus = await response.json();
const pegasusItems = (Array.isArray(pegasus.packages) ? pegasus.packages : []).map((pkg, index) => clean({
  id: String(pkg.titleId || pkg.id || index),
  title: String(pkg.title || pkg.name || 'Sem título'),
  identity: asText(pkg.titleId || pkg.contentId),
  platform: 'PS4',
  kind: asText(pkg.category) || 'game',
  region: asText(pkg.region || pkg.regions),
  version: asText(pkg.version),
  release: asText(pkg.releaseDate || pkg.releaseYear),
  size: Number.isSafeInteger(pkg.sizeBytes) ? pkg.sizeBytes : 0,
  cover: safeUrl(pkg.posterUrl),
  description: asText(pkg.description),
  magnets: magnetUris(pkg),
  source: 'Pegasus (866)'
}));

await mkdir(outputDir, { recursive: true });
for (const [name, items] of [['consolidado.metadata.json', localItems], ['pegasus.metadata.json', pegasusItems]]) {
  const destination = resolve(outputDir, name);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, JSON.stringify({ schemaVersion: 'metadata-1.0', items }, null, 2), 'utf8');
}
console.log(JSON.stringify({ consolidated: localItems.length, pegasus: pegasusItems.length }));
