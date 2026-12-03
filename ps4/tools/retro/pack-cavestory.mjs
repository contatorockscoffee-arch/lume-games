// Cave Story (freeware da Studio Pixel, tradução da Aeon Genesis) vem junto com o core NXEngine em
// vendor/cores/nxengine-libretro/datafiles. O PkgTool não aceita subpastas em assets/, então o jogo vai
// num arquivo só (assets/misc/cavestory.pak) que o Lume extrai em /data/lume-retro/cavestory na 1ª vez.
// Formato: "LUMEPAK1", depois por arquivo: u16 tamanho do nome, nome (com "/"), u32 tamanho, bytes.
// Uso: node tools/retro/pack-cavestory.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = path.join(root, 'vendor', 'cores', 'nxengine-libretro', 'datafiles');
const out = path.join(root, 'assets', 'misc', 'cavestory.pak');
if (!fs.existsSync(path.join(src, 'Doukutsu.exe'))) { console.log('[cavestory] sem vendor/cores/nxengine-libretro/datafiles: pulando'); process.exit(0); }

const files = ['Doukutsu.exe', 'Readme.txt'];
const walk = (rel) => {
  for (const e of fs.readdirSync(path.join(src, rel), { withFileTypes: true })) {
    const r = rel + '/' + e.name;
    if (e.isDirectory()) walk(r); else files.push(r);
  }
};
walk('data');
const parts = [Buffer.from('LUMEPAK1')];
for (const f of files) {
  const data = fs.readFileSync(path.join(src, f)); const name = Buffer.from(f, 'utf8');
  const h = Buffer.alloc(6 + name.length); h.writeUInt16LE(name.length, 0); name.copy(h, 2); h.writeUInt32LE(data.length, 2 + name.length);
  parts.push(h, data);
}
const buf = Buffer.concat(parts);
if (fs.existsSync(out) && Buffer.compare(fs.readFileSync(out), buf) === 0) { console.log(`[cavestory] ${files.length} arquivos, sem mudanças`); process.exit(0); }
fs.writeFileSync(out, buf);
console.log(`[cavestory] ${files.length} arquivos -> assets/misc/cavestory.pak (${(buf.length / 1048576).toFixed(1)} MB)`);
