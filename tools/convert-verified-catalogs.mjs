import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const inputDir = path.join(root, 'catalogs', 'ps4');

function read(name) {
  return JSON.parse(fs.readFileSync(path.join(inputDir, name), 'utf8'));
}

function item(name, entry, url, kind = 'pkg') {
  return {
    id: entry.serial || entry.identity || '',
    title: entry.title || entry.name || name,
    title_id: entry.serial || entry.identity || '',
    version: entry.version || '',
    region: entry.region || '',
    release: entry.release || '',
    size: Number(entry.sizeBytes ?? entry.size ?? 0) || 0,
    url,
    file: entry.fileName || entry.name || '',
    cover_url: entry.cover || '',
    content_type: entry.kind || kind
  };
}

const archive = read('archive-funcionando.metadata.json');
const archiveItems = archive.items.flatMap(entry => entry.url ? [item(entry.fileName || entry.title, entry, entry.url)] : []);
fs.writeFileSync(path.join(inputDir, 'archive-feed.json'), JSON.stringify({version: 1, source: 'Archive', items: archiveItems}, null, 2) + '\n');

const torrent = read('torrent-verificado.metadata.json');
const torrentItems = torrent.items.flatMap(entry => (entry.magnets || []).map((magnet, index) =>
  item(`${entry.title} magnet ${index + 1}`, entry, magnet, 'torrent')));
fs.writeFileSync(path.join(inputDir, 'torrent-feed.json'), JSON.stringify({version: 1, source: 'Torrent', items: torrentItems}, null, 2) + '\n');

console.log(`Archive: ${archiveItems.length} itens; Torrent: ${torrentItems.length} magnets`);
