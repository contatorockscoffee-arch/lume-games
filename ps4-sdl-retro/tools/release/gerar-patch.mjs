// Gera o PKG de ATUALIZAÇÃO (patch) do Lume Games a partir do build atual (rode depois do build.bat).
//
//   node tools/release/gerar-patch.mjs
//
// Por quê: um PKG de aplicativo completo (CATEGORY gd, tipo 0x1A) não instala por cima do Lume já
// instalado — o PS4 pede para apagar o app antes. Um PKG de atualização (CATEGORY gp, tipo 0x1E, volume
// pkg_ps4_patch) instala por cima, como as atualizações de jogos. A atualização online usa este arquivo;
// o PKG completo continua existindo para quem instala pela primeira vez.
//
// Regra do PS4: o VERSION (versão "mestre") do patch precisa ser o mesmo do app instalado; o APP_VER é
// que sobe. O build.bat fixa o VERSION em PKG_MASTER_VERSION (02.30, a base que o usuário tem desde a
// 2.3.0). Se um dia a base mudar, todos precisam reinstalar o PKG completo.
//
// Saída: patch-build/IV0000-LUME00003_00-LUMERETRO0000000-patch.pkg
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const CONTENT_ID = 'IV0000-LUME00003_00-LUMERETRO0000000';
const tc = process.env.OO_PS4_TOOLCHAIN;
if (!tc) { console.error('ERRO: defina OO_PS4_TOOLCHAIN'); process.exit(1); }
const pkgTool = path.join(tc, 'bin', 'windows', 'PkgTool.Core.exe');
const OUT = path.join(ROOT, 'patch-build');
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });

const gp4Src = path.join(ROOT, 'pkg.gp4');
if (!fs.existsSync(gp4Src)) { console.error('ERRO: pkg.gp4 não existe (rode o build.bat antes)'); process.exit(1); }
const sfo = path.join(OUT, 'param.sfo');
fs.copyFileSync(path.join(ROOT, 'sce_sys', 'param.sfo'), sfo);
execFileSync(pkgTool, ['sfo_setentry', sfo, 'CATEGORY', '--type', 'Utf8', '--maxsize', '4', '--value', 'gp'], { stdio: 'inherit' });

let gp4 = fs.readFileSync(gp4Src, 'utf8');
if (!gp4.includes('<volume_type>pkg_ps4_app</volume_type>')) { console.error('ERRO: pkg.gp4 inesperado'); process.exit(1); }
gp4 = gp4.replace('<volume_type>pkg_ps4_app</volume_type>', '<volume_type>pkg_ps4_patch</volume_type>')
         .replace('orig_path="sce_sys/param.sfo"', `orig_path="${sfo.split(path.sep).join('/')}"`);
const gp4Patch = path.join(ROOT, 'pkg-patch.gp4');
fs.writeFileSync(gp4Patch, gp4);
try { execFileSync(pkgTool, ['pkg_build', gp4Patch, OUT], { cwd: ROOT, stdio: 'inherit' }); }
finally { fs.rmSync(gp4Patch, { force: true }); }

const built = path.join(OUT, `${CONTENT_ID}.pkg`);
if (!fs.existsSync(built)) { console.error('ERRO: o PkgTool não gerou o patch'); process.exit(1); }
const head = Buffer.alloc(0x78); const fd = fs.openSync(built, 'r'); fs.readSync(fd, head, 0, head.length, 0); fs.closeSync(fd);
const ctype = head.readUInt32BE(0x74);
if (ctype !== 0x1e) { console.error(`ERRO: tipo de conteúdo 0x${ctype.toString(16)} (esperado 0x1e, patch)`); process.exit(1); }
const final = path.join(OUT, `${CONTENT_ID}-patch.pkg`);
fs.renameSync(built, final);
console.log(`OK: patch gerado: ${final} (${(fs.statSync(final).size / 1048576).toFixed(0)} MB)`);
