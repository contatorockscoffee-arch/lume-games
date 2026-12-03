import fs from 'node:fs';
import crypto from 'node:crypto';

const pkg = process.argv[2];
if (!pkg || !fs.existsSync(pkg)) {
  console.error('Uso: node write-update-manifest.mjs caminho-do-pkg');
  process.exit(1);
}
const stat = fs.statSync(pkg);
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(pkg)).digest('hex');
let sourceVersion = '';
try {
  const header = fs.readFileSync(new URL('../../SDL2/lume_core.h', import.meta.url), 'utf8');
  sourceVersion = header.match(/LUME_VERSION_STR\s+"([^"]+)"/)?.[1] || '';
} catch {}
const version = String(process.env.LUME_RELEASE_VERSION || sourceVersion || '0.0.0');
const manifest = {
  app: 'Lume Games PS4',
  version,
  content_id: 'IV0000-LUME00003_00-LUMERETRO0000000',
  pkg_url: String(process.env.LUME_RELEASE_URL || 'REPLACE_WITH_PUBLISHED_HTTPS_PKG_URL'),
  sha256,
  size: stat.size,
  status: process.env.LUME_RELEASE_URL ? 'ready-to-publish' : 'pending-publication'
};
fs.writeFileSync('release-manifest.json', JSON.stringify(manifest, null, 2) + '\n');
console.log(`Manifesto gerado: release-manifest.json (${version}, ${stat.size} bytes)`);
