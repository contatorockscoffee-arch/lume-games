// Servidor do site Lume Games (Railway ou local).
//   node server.mjs            → http://localhost:8080
//   PORT=3000 node server.mjs  → porta escolhida (o Railway define PORT sozinho)
// Só serve os arquivos do site (index.html, favicon, css/, js/, assets/, vendor/), com gzip, cache e cabeçalhos de segurança.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8'
};
const COMPRIMIR = new Set(['.html', '.css', '.js', '.svg', '.txt', '.ico']);
const PASTAS = ['css/', 'js/', 'assets/', 'vendor/'];
const RAIZ = new Set(['/index.html', '/favicon.ico']);

const API_LUME = 'https://lume-api-production-1838468f.up.railway.app';
const SEGURANCA = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': [
    "default-src 'self'", "img-src 'self' data:", "style-src 'self' 'unsafe-inline'", "script-src 'self'",
    `connect-src 'self' https://api.github.com ${API_LUME}`, "frame-ancestors 'none'", "base-uri 'self'", "form-action 'none'"
  ].join('; ')
};

function cacheDe(ext) {
  if (ext === '.html') return 'no-cache';
  if (['.png', '.webp', '.woff2', '.ico'].includes(ext)) return 'public, max-age=604800';
  return 'public, max-age=3600'; // css/js mudam a cada versão do site
}

// Lê os arquivos uma vez e guarda (com a versão gzip) — o site é pequeno.
const memoria = new Map();
function carregar(rel) {
  if (memoria.has(rel)) return memoria.get(rel);
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT + path.sep)) return null;
  let data;
  try { data = fs.readFileSync(file); } catch { return null; }
  const ext = path.extname(file).toLowerCase();
  const item = { data, ext, gz: COMPRIMIR.has(ext) ? zlib.gzipSync(data, { level: 9 }) : null, etag: '"' + data.length.toString(16) + '-' + fs.statSync(file).mtimeMs.toString(16) + '"' };
  if (process.env.NODE_ENV === 'production') memoria.set(rel, item);
  return item;
}

function permitido(p) {
  if (RAIZ.has(p)) return true;
  const sem = p.slice(1);
  return PASTAS.some((d) => sem.startsWith(d)) && !p.includes('..');
}

http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  if (p === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); return res.end('ok'); }
  if (p === '/' || p === '') p = '/index.html';

  const item = permitido(p) ? carregar(p.slice(1)) : null;
  if (!item) {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', ...SEGURANCA });
    return res.end('<!doctype html><meta charset="utf-8"><title>Lume Games</title><body style="background:#0f0d0b;color:#f6f0e8;font-family:system-ui;text-align:center;padding:4rem">' +
      '<h1>Página não encontrada</h1><p><a style="color:#ffc48a" href="/">Voltar para o Lume Games</a></p>');
  }

  const head = { 'Content-Type': TIPOS[item.ext] || 'application/octet-stream', 'Cache-Control': cacheDe(item.ext), ETag: item.etag, Vary: 'Accept-Encoding', ...SEGURANCA };
  if (req.headers['if-none-match'] === item.etag) { res.writeHead(304, head); return res.end(); }
  const gzip = item.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const corpo = gzip ? item.gz : item.data;
  if (gzip) head['Content-Encoding'] = 'gzip';
  head['Content-Length'] = corpo.length;
  res.writeHead(200, head);
  res.end(req.method === 'HEAD' ? undefined : corpo);
}).listen(PORT, HOST, () => console.log(`Lume Games site: http://localhost:${PORT}`));
