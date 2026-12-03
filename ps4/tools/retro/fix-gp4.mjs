// O create-gp4 do OpenOrbis só cria pastas de uma lista fixa (audio, fonts, images, misc, videos).
// Este passo acrescenta no <rootdir> do pkg.gp4 as pastas de assets que faltam (ex.: assets/retrodb),
// senão o PkgTool quebra com "Sequence contains no elements". Uso: node fix-gp4.mjs pkg.gp4
import fs from 'node:fs';
const file = process.argv[2] || 'pkg.gp4';
let x = fs.readFileSync(file, 'utf8');
const needed = new Set();
for (const m of x.matchAll(/targ_path="assets\/([^/"]+)\/[^"]+"/g)) needed.add(m[1]);
const added = [];
for (const d of needed) {
  if (x.includes(`<dir targ_name="${d}" />`) || x.includes(`<dir targ_name="${d}">`)) continue;
  x = x.replace(/(<dir targ_name="assets">\r?\n)/, `$1\t\t\t<dir targ_name="${d}" />\n`);
  added.push(d);
}
fs.writeFileSync(file, x);
console.log(added.length ? `gp4: pastas adicionadas: ${added.join(', ')}` : 'gp4: nada a ajustar');
