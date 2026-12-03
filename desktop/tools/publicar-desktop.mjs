// Publica o Lume Homebrew (desktop). Usado SOMENTE pelo workflow ".github/workflows/desktop.yml".
//
//   node tools/publicar-desktop.mjs --notas "O que mudou" [--teste]
//
// Como funciona:
//   1. pega o instalador e o portátil da versão do package.json em build-output (rode "npm run dist" antes);
//   2. calcula tamanho e SHA-256 e assina o manifesto com a chave privada (ECDSA P-256), a MESMA do PS4,
//      que vem do segredo LUME_SIGNING_KEY do GitHub (variável de ambiente) — nunca fica em arquivo do projeto;
//   3. cria a release "desktop-v<versão>" (não vira a "mais recente" do repositório) com os dois .exe e o manifesto;
//   4. troca o manifesto da release fixa "desktop-latest", que é o que o app lê ao abrir.
// O app confere a assinatura com a chave pública que vai em app-updater.js antes de baixar qualquer coisa.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const REPO = process.env.GITHUB_REPOSITORY || 'contatorockscoffee-arch/lume-games';
const MANIFEST_NAME = 'lume-desktop-update.json';
const LATEST_TAG = 'desktop-latest';
const { signedMessage, verifyManifest } = require(path.join(ROOT, 'app-updater.js'));

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 && i + 1 < args.length ? args[i + 1] : null; };
const has = (name) => args.includes(name);
const fail = (msg) => { console.error('ERRO: ' + msg); process.exit(1); };

// --versao X.Y.Z publica um build que já está em build-output mesmo que o package.json já esteja em outra versão
const version = opt('--versao') || JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
if (!/^\d+\.\d+\.\d+$/.test(version)) fail('versão inválida: ' + version);
const out = path.join(ROOT, 'build-output');
const installerName = `Lume-Homebrew-${version}-Instalador-x64.exe`;
const portableName = `Lume-Homebrew-${version}-Portable-x64.exe`;
for (const f of [installerName, portableName]) if (!fs.existsSync(path.join(out, f))) fail(`${f} não está em build-output (rode "npm run dist").`);
const a = fs.statSync(path.join(out, installerName)).mtimeMs, b = fs.statSync(path.join(out, portableName)).mtimeMs;
if (Math.abs(a - b) > 30 * 60 * 1000) fail('o instalador e o portátil não são do mesmo build (mais de 30 min de diferença).');

async function sha256(file) {
  return new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(file).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); });
}
const tag = `desktop-v${version}`;
const entry = async (name) => ({ name, size: fs.statSync(path.join(out, name)).size, sha256: await sha256(path.join(out, name)),
  url: `https://github.com/${REPO}/releases/download/${tag}/${name}` });
process.stdout.write('Calculando SHA-256 dos dois .exe... ');
const manifest = { app: 'Lume Homebrew', version, installer: await entry(installerName), portable: await entry(portableName),
  notes: opt('--notas') || `Lume Homebrew ${version}.` };
console.log('ok');
const pem = process.env.LUME_SIGNING_KEY;
if (!pem || !pem.includes('PRIVATE KEY')) fail('o segredo LUME_SIGNING_KEY não está configurado no GitHub (Settings > Secrets and variables > Actions).');
const key = crypto.createPrivateKey(pem);
manifest.sig = crypto.sign('sha256', Buffer.from(signedMessage(manifest), 'utf8'), { key, dsaEncoding: 'ieee-p1363' }).toString('hex');
// Confere com a MESMA função do app (chave pública embutida): se não passar aqui, o app recusaria.
try { verifyManifest(manifest); } catch (e) { fail('o app recusaria este manifesto: ' + e.message + ' (a chave não é a das atualizações do Lume?)'); }
console.log(JSON.stringify(manifest, null, 2));
if (has('--teste')) { console.log('\n--teste: assinatura conferida com a chave do app. Nada foi publicado.'); process.exit(0); }

const gh = (...x) => execFileSync('gh', x, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const exists = (t) => { try { gh('release', 'view', t, '--repo', REPO); return true; } catch { return false; } };
if (exists(tag)) fail(`a release ${tag} já existe. Aumente a versão no package.json e gere de novo.`);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lume-desk-pub-'));
const man = path.join(tmp, MANIFEST_NAME);
fs.writeFileSync(man, JSON.stringify(manifest, null, 2) + '\n');
console.log(`\nPublicando ${tag} em ${REPO} (o envio de ~${((manifest.installer.size + manifest.portable.size) / 1048576).toFixed(0)} MB pode levar vários minutos)...`);
// 2.2.0: código-fonte do chiaki-ng (AGPL-3.0) vai junto de cada release, no mesmo lugar dos .exe.
const SRC_DIR = path.join(ROOT, 'vendor', 'chiaki-ng-src');
const sources = fs.existsSync(SRC_DIR) ? fs.readdirSync(SRC_DIR).filter((n) => n.endsWith('.tar.gz')).map((n) => path.join(SRC_DIR, n)) : [];
if (!sources.length) fail('falta o código-fonte do chiaki-ng em vendor/chiaki-ng-src (obrigação da AGPL-3.0).');
execFileSync('gh', ['release', 'create', tag, path.join(out, installerName), path.join(out, portableName), man, ...sources, '--repo', REPO,
  '--title', `Lume Homebrew (desktop) ${version}`, '--notes', manifest.notes, '--latest=false'], { stdio: 'inherit' });
if (!exists(LATEST_TAG)) {
  execFileSync('gh', ['release', 'create', LATEST_TAG, man, '--repo', REPO, '--title', 'Lume Homebrew (desktop): canal de atualização',
    '--notes', 'Manifesto assinado que o Lume Homebrew lê para se atualizar sozinho. Não apague esta release.', '--latest=false'], { stdio: 'inherit' });
} else {
  execFileSync('gh', ['release', 'upload', LATEST_TAG, man, '--repo', REPO, '--clobber'], { stdio: 'inherit' });
}
fs.rmSync(tmp, { recursive: true, force: true });

// Confere o que o app vai ler.
const url = `https://github.com/${REPO}/releases/download/${LATEST_TAG}/${MANIFEST_NAME}`;
const r = await fetch(url + '?t=' + Date.now()); const j = await r.json();
verifyManifest(j);
console.log(j.version === version ? `OK: o canal anuncia a ${version}. Quem tem a 1.9.0 ou mais nova recebe sozinho ao abrir o Lume.` : `AVISO: o canal ainda anuncia ${j.version}.`);
