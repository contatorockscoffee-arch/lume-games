// Todo require('./...') dos arquivos que vão no instalador tem que estar em package.json > build.files.
// Na 2.9.6 de teste, o downloader.js passou a usar ./velocidade e o arquivo ficou fora do pacote:
// o tools/conferir-pacote.mjs só pegou depois de 10 minutos de build. Este teste pega antes, em segundos.
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const files = require(path.join(ROOT, 'package.json')).build.files;
const globs = files.filter((f) => f.endsWith('/**/*')).map((f) => f.slice(0, -'**/*'.length));
const noPacote = (rel) => files.includes(rel) || globs.some((g) => rel.startsWith(g));

const faltando = [];
const vistos = new Set();
function seguir(rel) {
  if (vistos.has(rel)) return;
  vistos.add(rel);
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  for (const m of src.matchAll(/require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1]));
    const alvo = [base, base + '.js', base + '.json', base + '/index.js'].find((c) => fs.existsSync(path.join(ROOT, c)) && fs.statSync(path.join(ROOT, c)).isFile());
    if (!alvo) continue; // require opcional de arquivo que não existe no repositório
    if (!noPacote(alvo)) faltando.push(`${alvo} (require em ${rel})`);
    else if (alvo.endsWith('.js')) seguir(alvo);
  }
}
for (const f of files) if (!f.includes('*') && f.endsWith('.js') && fs.existsSync(path.join(ROOT, f))) seguir(f);

assert.ok(vistos.has('downloader.js'), 'o teste percorreu os arquivos do pacote');
assert.deepStrictEqual(faltando, [], 'arquivos usados pelo app mas fora de build.files:\n  ' + faltando.join('\n  '));
console.log(`test-pacote-arquivos: ok (${vistos.size} arquivos conferidos)`);
