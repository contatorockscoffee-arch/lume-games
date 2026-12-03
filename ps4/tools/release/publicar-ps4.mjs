// Publica o Lume Games para PS4. Usado SOMENTE pelo workflow ".github/workflows/ps4.yml".
//
//   node tools/release/publicar-ps4.mjs --versao X.Y.Z --notas "..." [--teste]
//
// Regras do fluxo único:
//   - sempre o PKG COMPLETO (nunca patch);
//   - a assinatura usa a chave privada do segredo LUME_SIGNING_KEY do GitHub (variável de ambiente);
//     a chave nunca fica em arquivo do projeto nem aparece no log;
//   - a chave tem que ser o par da chave pública embutida no app (SDL2/lume_update_key.h), senão o PS4 recusa;
//   - cria a release "ps4-v<versão>" com o PKG e o lume-ps4-update.json; o servidor do Lume (Railway,
//     /release/latest) lê a release mais nova e o PS4 encontra a versão ao abrir o app.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); // ps4/
const REPO = process.env.GITHUB_REPOSITORY || 'contatorockscoffee-arch/lume-games';
const CONTENT_ID = 'IV0000-LUME00003_00-LUMERETRO0000000';
const API = 'https://lume-api-production-1838468f.up.railway.app/release/latest';
const MANIFEST_NAME = 'lume-ps4-update.json';

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 && i + 1 < args.length ? args[i + 1] : null; };
const fail = (msg) => { console.error('ERRO: ' + msg); process.exit(1); };

// Mensagem assinada. O PS4 monta exatamente o mesmo texto (lume_update.cpp) antes de conferir.
const signedMessage = (m) => ['LUME-PS4-UPDATE-1', m.version, m.content_id, String(m.size), m.sha256.toLowerCase(), m.url].join('\n');
function publicKeyRaw(k) {
  const jwk = crypto.createPublicKey(k).export({ format: 'jwk' });
  return Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
}
function loadKey() {
  const pem = process.env.LUME_SIGNING_KEY;
  if (!pem || !pem.includes('PRIVATE KEY')) fail('o segredo LUME_SIGNING_KEY não está configurado no GitHub (Settings > Secrets and variables > Actions).');
  const key = crypto.createPrivateKey(pem);
  const header = fs.readFileSync(path.join(ROOT, 'SDL2', 'lume_update_key.h'), 'utf8');
  const inApp = Buffer.from((header.match(/0x[0-9a-f]{2}/gi) || []).map((h) => parseInt(h, 16)));
  if (!inApp.equals(publicKeyRaw(key))) fail('a chave do segredo LUME_SIGNING_KEY não é o par da chave pública do app. O PS4 recusaria esta versão.');
  return key;
}

const version = opt('--versao');
if (!/^\d+\.\d+\.\d+$/.test(version || '')) fail('use --versao X.Y.Z');
const coreH = fs.readFileSync(path.join(ROOT, 'SDL2', 'lume_core.h'), 'utf8');
if (coreH.match(/LUME_VERSION_STR\s+"([^"]+)"/)?.[1] !== version) fail(`lume_core.h não está na versão ${version}.`);

const pkgPath = path.join(ROOT, `${CONTENT_ID}.pkg`);
if (!fs.existsSync(pkgPath)) fail(`PKG não encontrado: ${pkgPath}`);
const fd = fs.openSync(pkgPath, 'r'); const head = Buffer.alloc(0x80); fs.readSync(fd, head, 0, head.length, 0); fs.closeSync(fd);
if (head.subarray(0, 4).toString('latin1') !== '\x7fCNT') fail('o arquivo não é um PKG do PS4.');
if (head.subarray(0x40, 0x40 + 36).toString('latin1') !== CONTENT_ID) fail('Content ID não é o do Lume Games.');
if (head.readUInt32BE(0x74) === 0x1e) fail('o PKG é um patch; o fluxo publica somente o PKG completo.');

// APP_VER do param.sfo tem que bater com a versão (2.4.4 -> 02.44).
const [ma, mi, pa] = version.split('.').map(Number);
if (mi > 9 || pa > 9) fail('a versão do PS4 usa um dígito em menor e patch (ex.: 2.4.4): o APP_VER é MM.mp.');
const appVer = `${String(ma).padStart(2, '0')}.${mi}${pa}`;
if (!fs.readFileSync(path.join(ROOT, 'sce_sys', 'param.sfo')).includes(Buffer.from(appVer + '\0', 'latin1'))) fail(`APP_VER do param.sfo não é ${appVer}.`);

const sha256 = crypto.createHash('sha256').update(fs.readFileSync(pkgPath)).digest('hex');
const size = fs.statSync(pkgPath).size;
const tag = `ps4-v${version}`;
const fileName = `Lume-Games-PS4-${version}.pkg`;
const url = `https://github.com/${REPO}/releases/download/${tag}/${fileName}`;
const manifest = { app: 'Lume Games PS4', version, content_id: CONTENT_ID, url, size, sha256, notes: opt('--notas') || `Lume Games ${version} para PS4.` };
const key = loadKey();
manifest.sig = crypto.sign('sha256', Buffer.from(signedMessage(manifest), 'utf8'), { key, dsaEncoding: 'ieee-p1363' }).toString('hex');
if (!crypto.verify('sha256', Buffer.from(signedMessage(manifest), 'utf8'), { key: crypto.createPublicKey(key), dsaEncoding: 'ieee-p1363' }, Buffer.from(manifest.sig, 'hex'))) fail('assinatura não confere.');
console.log(JSON.stringify(manifest, null, 2));

const outDir = path.join(ROOT, 'release-out');
fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir);
fs.copyFileSync(pkgPath, path.join(outDir, fileName));
fs.writeFileSync(path.join(outDir, MANIFEST_NAME), JSON.stringify(manifest, null, 2) + '\n');
if (args.includes('--teste')) { console.log(`\n--teste: PKG e manifesto assinados em ${outDir}. Nada foi publicado.`); process.exit(0); }

const gh = (...a) => execFileSync('gh', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
let exists = true; try { gh('release', 'view', tag, '--repo', REPO); } catch { exists = false; }
if (exists) fail(`a release ${tag} já existe. Use uma versão nova.`);
console.log(`\nPublicando ${tag} (${(size / 1048576).toFixed(0)} MB)...`);
execFileSync('gh', ['release', 'create', tag, path.join(outDir, fileName), path.join(outDir, MANIFEST_NAME), '--repo', REPO,
  '--title', `Lume Games PS4 ${version}`, '--notes', manifest.notes, '--latest=false'], { stdio: 'inherit' });

for (let i = 0; i < 12; i++) {
  try { const j = await (await fetch(API + '?t=' + Date.now())).json(); if (j.version === version) { console.log(`OK: o servidor do Lume já anuncia a ${version}.`); process.exit(0); } } catch {}
  await new Promise((r) => setTimeout(r, 10000));
}
console.log('AVISO: a release foi criada, mas o servidor ainda não anunciou a versão nova (ele confere o GitHub a cada minuto).');
