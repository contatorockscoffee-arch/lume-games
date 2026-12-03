// Confere o app gerado por "npm run dist" antes de publicar (usado pelo workflow do desktop):
// 1) todo arquivo listado em package.json > build.files está dentro do app.asar
//    (a 2.8.6/2.8.7 saíram sem retro-sniff.js e não abriam);
// 2) todo require('./...') dos arquivos do app aponta para algo que está no pacote;
// 3) os recursos extras (emuladores, 7-Zip, Remote Play, capas) foram copiados.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const asar = require('@electron/asar');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const res = path.join(ROOT, 'build-output', 'win-unpacked', 'resources');
const archive = path.join(res, 'app.asar');
let erros = 0;
const falha = (m) => { console.error('FALTA: ' + m); erros++; };

const lista = new Set(asar.listPackage(archive).map((f) => f.replace(/\\/g, '/').replace(/^\//, '')));
for (const f of pkg.build.files.filter((x) => !x.includes('*'))) if (!lista.has(f)) falha(`${f} (build.files)`);

for (const f of lista) {
  if (!f.endsWith('.js') || f.startsWith('node_modules/') || f.startsWith('app/retro/')) continue;
  let src; try { src = asar.extractFile(archive, f).toString('utf8'); } catch { continue; }
  for (const m of src.matchAll(/require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
    const alvo = path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1]));
    if (![alvo, alvo + '.js', alvo + '.json', alvo + '/index.js'].some((c) => lista.has(c))) falha(`${alvo} (require em ${f})`);
  }
}
for (const r of pkg.build.extraResources) if (!fs.existsSync(path.join(res, r.to))) falha(`resources/${r.to} (extraResources)`);

if (erros) { console.error(`${erros} problema(s): o pacote não será publicado.`); process.exit(1); }
console.log(`Pacote conferido: ${lista.size} arquivos no app.asar, nenhum require quebrado, recursos extras presentes.`);
