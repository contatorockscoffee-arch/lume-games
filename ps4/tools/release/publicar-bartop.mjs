// Publica o Lume Bartop. Usado SOMENTE pelo workflow ".github/workflows/bartop.yml".
//
//   node publicar-bartop.mjs --arquivo lume-sistema.tar.xz --notas "..." [--teste]
//
// Não compila nada: assina e publica o lume-sistema.tar.xz que saiu da imagem já testada no Bartop. A versão é a que está
// dentro dele (/etc/lume-versao). Mesma chave e mesma mensagem assinada do PS4 (SDL2/lume_update.cpp); o que separa os dois
// é o content_id. O servidor (/release/bartop) anuncia a release "bartop-v<versão>" mais nova.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const REPO = process.env.GITHUB_REPOSITORY || 'contatorockscoffee-arch/lume-games';
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 && i + 1 < args.length ? args[i + 1] : null; };
const fail = (msg) => { console.error('ERRO: ' + msg); process.exit(1); };

const arquivo = opt('--arquivo');
if (!arquivo || !fs.existsSync(arquivo)) fail('use --arquivo lume-sistema.tar.xz');
const dentro = (f) => execFileSync('tar', ['-xJOf', arquivo, './' + f], { encoding: 'utf8', maxBuffer: 1 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
let version;
try { version = dentro('etc/lume-versao').trim(); dentro('usr/bin/lume-atualizacao'); } catch { fail('o arquivo não é um sistema do Bartop que se atualiza (sem /etc/lume-versao ou /usr/bin/lume-atualizacao).'); }
if (!/^\d+\.\d+\.\d+$/.test(version)) fail(`versão inesperada no arquivo: ${version}`);

const pem = process.env.LUME_SIGNING_KEY;
if (!pem || !pem.includes('PRIVATE KEY')) fail('o segredo LUME_SIGNING_KEY não está configurado no GitHub.');
const key = crypto.createPrivateKey(pem);
const jwk = crypto.createPublicKey(key).export({ format: 'jwk' });
const publica = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
const header = fs.readFileSync(process.env.LUME_CHAVE_H || path.join(AQUI, '..', '..', 'SDL2', 'lume_update_key.h'), 'utf8');   // LUME_CHAVE_H: só no teste
if (!Buffer.from((header.match(/0x[0-9a-f]{2}/gi) || []).map((h) => parseInt(h, 16))).equals(publica)) fail('a chave do segredo não é o par da chave pública do app. O Bartop recusaria esta versão.');

const tag = `bartop-v${version}`, nome = `lume-bartop-${version}.tar.xz`;
const m = {
  app: 'Lume Bartop', version, content_id: 'LUME-BARTOP', url: `https://github.com/${REPO}/releases/download/${tag}/${nome}`,
  size: fs.statSync(arquivo).size, sha256: crypto.createHash('sha256').update(fs.readFileSync(arquivo)).digest('hex'), notes: opt('--notas') || `Lume Bartop ${version}.`,
};
const msg = Buffer.from(['LUME-PS4-UPDATE-1', m.version, m.content_id, String(m.size), m.sha256, m.url].join('\n'), 'utf8');
m.sig = crypto.sign('sha256', msg, { key, dsaEncoding: 'ieee-p1363' }).toString('hex');
console.log(JSON.stringify(m, null, 2));

const saida = path.resolve(opt('--saida') || 'release-out');
fs.rmSync(saida, { recursive: true, force: true }); fs.mkdirSync(saida, { recursive: true });
fs.copyFileSync(arquivo, path.join(saida, nome));
const manifesto = path.join(saida, 'lume-bartop-update.json');
fs.writeFileSync(manifesto, JSON.stringify(m, null, 2) + '\n');
if (args.includes('--teste')) { console.log(`\n--teste: assinado em ${saida}. Nada foi publicado.`); process.exit(0); }

let existe = true; try { execFileSync('gh', ['release', 'view', tag, '--repo', REPO], { stdio: 'ignore' }); } catch { existe = false; }
if (existe) fail(`a release ${tag} já existe. Suba a versão em linux/VERSAO.`);
execFileSync('gh', ['release', 'create', tag, path.join(saida, nome), manifesto, '--repo', REPO, '--title', `Lume Bartop ${version}`, '--notes', m.notes, '--latest=false'], { stdio: 'inherit' });
