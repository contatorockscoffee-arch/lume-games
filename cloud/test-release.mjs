// /release/latest (PS4) e /release/bartop: cada aparelho só vê a própria versão. GitHub de mentira, chave inventada na hora.
// Também roda o publicar-bartop.mjs com --teste e confere a assinatura que o Bartop vai conferir.
import assert from 'node:assert';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url)), T = fs.mkdtempSync(path.join(os.tmpdir(), 'lume-release-'));
const porta = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));

// ---- publicar-bartop.mjs
const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const j = publicKey.export({ format: 'jwk' }), bruta = Buffer.concat([Buffer.from([4]), Buffer.from(j.x, 'base64url'), Buffer.from(j.y, 'base64url')]);
fs.writeFileSync(path.join(T, 'chave.h'), [...bruta].map((b) => '0x' + b.toString(16).padStart(2, '0')).join(','));
fs.mkdirSync(path.join(T, 's/etc'), { recursive: true }); fs.mkdirSync(path.join(T, 's/usr/bin'), { recursive: true });
fs.writeFileSync(path.join(T, 's/etc/lume-versao'), '1.2.3\n'); fs.writeFileSync(path.join(T, 's/usr/bin/lume-atualizacao'), 'teste\n');
execFileSync('tar', ['-cJf', 'sistema.tar.xz', '-C', 's', '.'], { cwd: T });
const publica = (pem, ...mais) => spawnSync(process.execPath, [path.join(AQUI, '../ps4/tools/release/publicar-bartop.mjs'), '--arquivo', 'sistema.tar.xz', '--notas', 'Teste', '--teste', ...mais],
  { cwd: T, encoding: 'utf8', env: { ...process.env, LUME_SIGNING_KEY: pem, LUME_CHAVE_H: path.join(T, 'chave.h') } });
const pem = (k) => k.export({ type: 'pkcs8', format: 'pem' });
const r = publica(pem(privateKey)); assert.strictEqual(r.status, 0, r.stderr);
const m = JSON.parse(fs.readFileSync(path.join(T, 'release-out/lume-bartop-update.json'), 'utf8'));
assert.strictEqual(m.version, '1.2.3'); assert.strictEqual(m.content_id, 'LUME-BARTOP');
const confere = (x) => crypto.verify('sha256', Buffer.from(['LUME-PS4-UPDATE-1', x.version, x.content_id, x.size, x.sha256, x.url].join('\n')), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(x.sig, 'hex'));
assert(confere(m)); assert(!confere({ ...m, version: '1.2.4' }));
assert.notStrictEqual(publica(pem(crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey)).status, 0, 'aceitou chave que não é a do app');
console.log('ok: pacote do Bartop assinado');

// ---- servidor
let base;
const man = (v, cid) => ({ version: v, content_id: cid, url: 'https://example.com/x', size: 5, sha256: 'a'.repeat(64), sig: 'b'.repeat(128), notes: 'n' });
const rel = (tag, arq, extra) => ({ tag_name: tag, assets: [{ name: arq, browser_download_url: `${base}/m/${tag}` }], ...extra });
const gh = http.createServer((q, s) => {
  const x = q.url.startsWith('/m/') ? man(q.url.split('-v')[1], q.url.includes('bartop') ? 'LUME-BARTOP' : 'PS4') : [
    rel('ps4-v2.5.0', 'lume-ps4-update.json'), rel('bartop-v1.0.9', 'lume-bartop-update.json'), rel('bartop-v1.0.10', 'lume-bartop-update.json'),
    rel('bartop-v9.0.0', 'lume-bartop-update.json', { draft: true }), rel('desktop-v3.0.0', 'x.json')];
  s.end(JSON.stringify(x));
});
base = `http://127.0.0.1:${await porta(gh)}`;
const livre = http.createServer(); const p = await porta(livre); await new Promise((ok) => livre.close(ok));
const env = { ...process.env, PORT: String(p), LUME_GITHUB_API: base, LUME_DB: path.join(T, 'db.json'), LUME_SESSION_SECRET: 'segredo-de-teste' }; delete env.LUME_LATEST_VERSION;
const srv = spawn(process.execPath, [path.join(AQUI, 'server.js')], { cwd: T, env, stdio: 'inherit' });
try {
  const pega = async (u) => (await fetch(`http://127.0.0.1:${p}${u}`)).json();
  for (let i = 0; ; i++) { try { await pega('/health'); break; } catch (e) { if (i > 50) throw e; await new Promise((ok) => setTimeout(ok, 100)); } }
  const b = await pega('/release/bartop'), l = await pega('/release/latest');
  assert.deepStrictEqual([b.version, b.content_id, b.app], ['1.0.10', 'LUME-BARTOP', 'Lume Bartop']);
  assert.deepStrictEqual([l.version, l.content_id, l.app], ['2.5.0', 'PS4', 'Lume Games PS4']);
  console.log('ok: PS4 e Bartop veem cada um a sua versão');
} finally { srv.kill(); gh.close(); fs.rmSync(T, { recursive: true, force: true, maxRetries: 5 }); }
