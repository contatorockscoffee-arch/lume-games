// Confere o PKG de teste e o separa em release-out/. Usado pelo workflow ".github/workflows/ps4-teste.yml".
//
//   node tools/release/conferir-pkg.mjs
//
// São as mesmas conferências do publicar-ps4.mjs (Content ID, PKG completo, versão do param.sfo), sem assinar nem
// publicar nada, e mais uma: o ícone e o fundo do menu do PS4 têm que estar dentro do PKG, iguais aos do projeto.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.LUME_PS4_RAIZ || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); // ps4/
const CONTENT_ID = 'IV0000-LUME00003_00-LUMERETRO0000000';
const fail = (msg) => { console.error('ERRO: ' + msg); process.exit(1); };

const version = fs.readFileSync(path.join(ROOT, 'SDL2', 'lume_core.h'), 'utf8').match(/LUME_VERSION_STR\s+"([^"]+)"/)?.[1] || '';
if (!/^\d+\.\d\.\d$/.test(version)) fail(`versão inválida no lume_core.h: "${version}"`);
const [ma, mi, pa] = version.split('.');
const appVer = `${ma.padStart(2, '0')}.${mi}${pa}`;

const pkgPath = path.join(ROOT, `${CONTENT_ID}.pkg`);
if (!fs.existsSync(pkgPath)) fail('o PKG não foi gerado.');
const fd = fs.openSync(pkgPath, 'r');
const ler = (pos, n) => { const b = Buffer.alloc(n); if (fs.readSync(fd, b, 0, n, pos) !== n) fail('PKG cortado.'); return b; };
const head = ler(0, 0x80);
if (head.subarray(0, 4).toString('latin1') !== '\x7fCNT') fail('o arquivo não é um PKG do PS4.');
if (head.subarray(0x40, 0x40 + 36).toString('latin1') !== CONTENT_ID) fail('Content ID não é o do Lume Games.');
if (head.readUInt32BE(0x74) === 0x1e) fail('o PKG é um patch; o Lume usa somente o PKG completo.');

// Tabela de itens do PKG: 32 bytes por item (código no começo, posição em 16, tamanho em 20).
const n = head.readUInt32BE(0x10), tabela = ler(head.readUInt32BE(0x18), n * 32), itens = new Map();
for (let i = 0; i < n; i++) itens.set(tabela.readUInt32BE(i * 32), [tabela.readUInt32BE(i * 32 + 16), tabela.readUInt32BE(i * 32 + 20)]);
// 2.6.2: sem pic1.png (0x1006). Com ele o PS4 deixa a imagem por cima do app até o app pedir para tirar, e o Lume nunca pede:
// na 2.6.0 e na 2.6.1 o Lume rodava (com som) atrás da imagem parada.
if (itens.has(0x1006)) fail('o PKG não pode ter o pic1.png: o PS4 deixa essa imagem por cima do Lume.');
for (const [codigo, nome, w, h] of [[0x1200, 'icon0.png', 512, 512]]) {
  const png = fs.readFileSync(path.join(ROOT, 'sce_sys', nome));
  if (png.readUInt32BE(16) !== w || png.readUInt32BE(20) !== h || png[24] !== 8 || png[25] !== 2) fail(`${nome} tem que ser ${w}x${h}, 24 bits, sem transparência.`);
  if (!itens.has(codigo)) fail(`${nome} não está no PKG.`);
  if (!ler(...itens.get(codigo)).equals(png)) fail(`${nome} do PKG não é o do projeto.`);
}
if (!itens.has(0x1000) || !ler(...itens.get(0x1000)).includes(Buffer.from(appVer + '\0', 'latin1'))) fail(`APP_VER do PKG não é ${appVer}.`);
fs.closeSync(fd);

const outDir = path.join(ROOT, 'release-out');
fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir);
fs.copyFileSync(pkgPath, path.join(outDir, `Lume-Games-PS4-${version}-teste.pkg`));
console.log(`OK: PKG completo ${version} (APP_VER ${appVer}), com ícone e sem imagem de espera. Nada foi assinado nem publicado.`);
