// Publica uma atualização do Lume Games para o PS4 (atualização online, sem FTP).
//
//   node tools/release/publicar-ps4.mjs --notas "O que mudou"      publica o PKG compilado
//   node tools/release/publicar-ps4.mjs --teste                    só confere e mostra o manifesto
//   node tools/release/publicar-ps4.mjs --gerar-chave              cria a chave de assinatura (uma vez)
//
// Opções: --pkg <arquivo>  (padrão: o PKG que o build.bat gera)  --versao <x.y.z>  (padrão: lume_core.h)
//
// Como funciona:
//   1. confere o PKG (cabeçalho, Content ID), calcula tamanho e SHA-256;
//   2. assina o manifesto com a chave privada (ECDSA P-256), que fica SÓ neste PC, em
//      %USERPROFILE%\.lume\ps4-update-key.pem — nunca vai para o projeto nem para o GitHub;
//   3. cria a release "ps4-v<versão>" no GitHub com o PKG e o lume-ps4-update.json;
//   4. o servidor do Lume (Railway, /release/latest) lê essa release e o PS4 encontra a versão nova
//      ao abrir. O PS4 só aceita o pacote se a assinatura bater com a chave pública que vai no app.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');                 // ps4-sdl-retro
const REPO = process.env.LUME_RELEASE_REPO || 'contatorockscoffee-arch/lume-games';
const CONTENT_ID = 'IV0000-LUME00003_00-LUMERETRO0000000';
const API = 'https://lume-api-production-1838468f.up.railway.app/release/latest';
const KEY_DIR = path.join(os.homedir(), '.lume');
const KEY_FILE = process.env.LUME_UPDATE_KEY || path.join(KEY_DIR, 'ps4-update-key.pem');
const PUB_HEADER = path.join(ROOT, 'SDL2', 'lume_update_key.h');
const MANIFEST_NAME = 'lume-ps4-update.json';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 && i + 1 < args.length ? args[i + 1] : null; };
const has = (name) => args.includes(name);
const fail = (msg) => { console.error('ERRO: ' + msg); process.exit(1); };

// Mensagem assinada. O PS4 monta exatamente o mesmo texto (lume_update.cpp) antes de conferir.
function signedMessage(m) {
  return ['LUME-PS4-UPDATE-1', m.version, m.content_id, String(m.size), m.sha256.toLowerCase(), m.url].join('\n');
}

function publicKeyRaw(keyObj) {
  const jwk = crypto.createPublicKey(keyObj).export({ format: 'jwk' });
  return Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
}

function writePubHeader(raw) {
  const bytes = [...raw].map((b) => '0x' + b.toString(16).padStart(2, '0'));
  const lines = []; for (let i = 0; i < bytes.length; i += 13) lines.push('    ' + bytes.slice(i, i + 13).join(', '));
  const text = `// Chave PÚBLICA das atualizações do Lume Games (ECDSA P-256, ponto não comprimido).
// Gerada por tools/release/publicar-ps4.mjs --gerar-chave. A chave privada fica só no PC de quem publica
// (%USERPROFILE%\\.lume\\ps4-update-key.pem) e nunca entra no projeto.
#pragma once
static const unsigned char LUME_UPDATE_PUBKEY[65] = {
${lines.join(',\n')}
};
`;
  fs.writeFileSync(PUB_HEADER, text);
}

function loadKey() {
  if (!fs.existsSync(KEY_FILE)) fail(`chave de assinatura não encontrada em ${KEY_FILE}. Rode com --gerar-chave (uma vez só).`);
  const key = crypto.createPrivateKey(fs.readFileSync(KEY_FILE));
  // A chave pública do app precisa ser a par desta chave; senão o PS4 recusaria a atualização.
  const raw = publicKeyRaw(key);
  const header = fs.existsSync(PUB_HEADER) ? fs.readFileSync(PUB_HEADER, 'utf8') : '';
  const inApp = Buffer.from((header.match(/0x[0-9a-f]{2}/gi) || []).map((h) => parseInt(h, 16)));
  if (!inApp.equals(raw)) fail(`a chave em ${KEY_FILE} não é a mesma de SDL2/lume_update_key.h. O PS4 recusaria esta atualização.`);
  return key;
}

if (has('--gerar-chave')) {
  if (fs.existsSync(KEY_FILE)) {
    writePubHeader(publicKeyRaw(crypto.createPrivateKey(fs.readFileSync(KEY_FILE))));
    console.log(`A chave já existe em ${KEY_FILE}. SDL2/lume_update_key.h foi conferido/atualizado.`);
    process.exit(0);
  }
  fs.mkdirSync(KEY_DIR, { recursive: true });
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  fs.writeFileSync(KEY_FILE, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  writePubHeader(publicKeyRaw(privateKey));
  console.log(`Chave criada: ${KEY_FILE}`);
  console.log('Faça uma cópia de segurança dela (pendrive, gerenciador de senhas). Sem ela, o PS4 não aceita');
  console.log('novas atualizações online e seria preciso instalar uma versão nova pelo FTP de novo.');
  process.exit(0);
}

// ---- publicar
const coreH = fs.readFileSync(path.join(ROOT, 'SDL2', 'lume_core.h'), 'utf8');
const version = opt('--versao') || coreH.match(/LUME_VERSION_STR\s+"([^"]+)"/)?.[1];
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) fail(`versão inválida: ${version}`);
// Política do projeto: o canal online publica SEMPRE o PKG completo. Patch fica
// disponível apenas se alguém passar --patch explicitamente; não é o fluxo padrão.
const patchDefault = path.join(ROOT, 'patch-build', `${CONTENT_ID}-patch.pkg`);
const fullDefault = path.join(ROOT, `${CONTENT_ID}.pkg`);
const pkgPath = path.resolve(opt('--pkg') || (has('--patch') && fs.existsSync(patchDefault) ? patchDefault : fullDefault));
const fullPath = path.resolve(opt('--completo') || path.join(ROOT, `${CONTENT_ID}.pkg`));
if (!fs.existsSync(pkgPath)) fail(`PKG não encontrado: ${pkgPath} (compile antes ou use --pkg).`);

const fd = fs.openSync(pkgPath, 'r'); const head = Buffer.alloc(0x80); fs.readSync(fd, head, 0, head.length, 0); fs.closeSync(fd);
if (head.subarray(0, 4).toString('latin1') !== '\x7fCNT') fail('o arquivo não é um PKG do PS4.');
const cid = head.subarray(0x40, 0x40 + 36).toString('latin1');
if (cid !== CONTENT_ID) fail(`Content ID ${cid} não é o do Lume Games (${CONTENT_ID}).`);
const isPatch = head.readUInt32BE(0x74) === 0x1e;
console.log(isPatch ? 'PKG de atualização (patch): instala por cima do Lume.' : 'AVISO: PKG de aplicativo completo; o PS4 só instala depois de apagar o Lume. Rode tools/release/gerar-patch.mjs.');
if (isPatch && fs.existsSync(fullPath) && Math.abs(fs.statSync(fullPath).mtimeMs - fs.statSync(pkgPath).mtimeMs) > 30 * 60 * 1000) fail('o patch e o PKG completo não são do mesmo build (mais de 30 min de diferença). Compile e gere o patch de novo.');

// O APP_VER do PKG precisa bater com a versão: 1.9.9 -> 01.99. Confere no param.sfo da pasta do build.
const sfo = path.join(ROOT, 'sce_sys', 'param.sfo');
const [ma, mi, pa] = version.split('.').map(Number);
const appVer = `${String(ma).padStart(2, '0')}.${String(mi * 10 + pa).padStart(2, '0')}`;
if (fs.existsSync(sfo) && !fs.readFileSync(sfo).includes(Buffer.from(appVer + '\0', 'latin1')))
  fail(`APP_VER do param.sfo não corresponde à versão ${version} (${appVer}). PKG não será publicado.`);

process.stdout.write('Calculando SHA-256... ');
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(pkgPath)).digest('hex');
const size = fs.statSync(pkgPath).size;
console.log(sha256);

const tag = `ps4-v${version}`;
const fileName = isPatch ? `Lume-Games-PS4-${version}-atualizacao.pkg` : `Lume-Games-PS4-${version}.pkg`;
const fullName = `Lume-Games-PS4-${version}.pkg`;
const url = `https://github.com/${REPO}/releases/download/${tag}/${fileName}`;
const notes = opt('--notas') || `Lume Games ${version} para PS4.`;
const manifest = { app: 'Lume Games PS4', version, content_id: CONTENT_ID, url, size, sha256, notes };
const key = loadKey();
manifest.sig = crypto.sign('sha256', Buffer.from(signedMessage(manifest), 'utf8'), { key, dsaEncoding: 'ieee-p1363' }).toString('hex');
// confere a própria assinatura antes de publicar
if (!crypto.verify('sha256', Buffer.from(signedMessage(manifest), 'utf8'), { key: crypto.createPublicKey(key), dsaEncoding: 'ieee-p1363' }, Buffer.from(manifest.sig, 'hex'))) fail('assinatura não confere.');

console.log(JSON.stringify(manifest, null, 2));
if (has('--teste')) { console.log('\n--teste: nada foi publicado.'); process.exit(0); }

const gh = (...a) => execFileSync('gh', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
let exists = true; try { gh('release', 'view', tag, '--repo', REPO); } catch { exists = false; }
if (exists) fail(`a release ${tag} já existe. Aumente a versão (lume_core.h e PKG_VERSION do build.bat) e compile de novo.`);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lume-pub-'));
const pkgCopy = path.join(tmp, fileName), manCopy = path.join(tmp, MANIFEST_NAME);
fs.copyFileSync(pkgPath, pkgCopy);
const extra = [];
if (isPatch && fs.existsSync(fullPath)) { const c = path.join(tmp, fullName); fs.copyFileSync(fullPath, c); extra.push(c); }
fs.writeFileSync(manCopy, JSON.stringify(manifest, null, 2) + '\n');
console.log(`\nPublicando ${tag} em ${REPO} (o envio de ${(size / 1048576).toFixed(0)} MB pode levar alguns minutos)...`);
// --latest=false: a release do PS4 não vira a "mais recente" do repositório (o desktop usa as tags v*).
execFileSync('gh', ['release', 'create', tag, pkgCopy, ...extra, manCopy, '--repo', REPO, '--title', `Lume Games PS4 ${version}`, '--notes', notes, '--latest=false'], { stdio: 'inherit' });
fs.rmSync(tmp, { recursive: true, force: true });

// O servidor guarda a resposta por até 1 minuto.
console.log('\nPublicado. Conferindo o servidor do Lume...');
for (let i = 0; i < 12; i++) {
  try {
    const r = await fetch(API + '?t=' + Date.now()); const j = await r.json();
    if (j.version === version) { console.log(`OK: o servidor já anuncia a ${version}. O PS4 encontra a atualização na próxima vez que o Lume abrir.`); process.exit(0); }
  } catch {}
  await new Promise((r) => setTimeout(r, 10000));
}
console.log('A release foi criada, mas o servidor ainda não anunciou a versão nova. Ele confere o GitHub a cada minuto; tente abrir o Lume no PS4 em alguns minutos.');
