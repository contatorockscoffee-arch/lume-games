// Transforma cada core já compilado (vendor/cores/lib/<core>.o, de build-core.mjs) num módulo PS4
// separado: sce_module/lume_<core>.prx. O app carrega o módulo só quando o jogo daquele console abre
// (sceKernelLoadStartModule + sceKernelDlsym) — assim o eboot fica pequeno e o Lume abre rápido.
// (Com os 8 cores dentro do eboot, ele tinha 95 MB e ~800 mil relocações: ~30 s antes da 1ª imagem.)
// Uso: node tools/retro/build-prx.mjs [--force]      (chamado pelo build.bat)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tc = process.env.OO_PS4_TOOLCHAIN || path.resolve(root, '..', '..', '..', '$dest', 'OpenOrbis', 'PS4Toolchain');
const llvm = process.env.LLVM_BIN || 'C:/Program Files/LLVM/bin';
const exe = (n) => path.join(llvm, n + (process.platform === 'win32' ? '.exe' : ''));
const force = process.argv.includes('--force');
const lib = path.join(root, 'vendor', 'cores', 'lib');
const out = path.join(root, 'sce_module');
const tmp = path.join(root, 'vendor', 'cores', 'obj', '_prx');
// Fluxo do GitHub: os núcleos já vêm prontos (sce_module/*.prx do kit-ps4); sem vendor/cores/lib não há o que ligar.
if (!fs.existsSync(lib)) { console.log('[prx] sem vendor/cores/lib: usando os módulos prontos de sce_module'); process.exit(0); }
fs.mkdirSync(tmp, { recursive: true });

// todos os cores já compilados (vendor/cores/lib/<core>.o); "--only=a,b" limita
const onlyArg = process.argv.find(a => a.startsWith('--only='));
const only = onlyArg ? onlyArg.slice(7).split(',') : null;
const CORES = fs.readdirSync(lib).filter(f => f.endsWith('.o')).map(f => f.slice(0, -2)).filter(c => !only || only.includes(c)).sort();
let ok = 0, fail = 0;
for (const c of CORES) {
  const obj = path.join(lib, c + '.o');
  if (!fs.existsSync(obj)) continue;
  const prx = path.join(out, `lume_${c}.prx`);
  if (!force && fs.existsSync(prx) && fs.statSync(prx).mtimeMs >= fs.statSync(obj).mtimeMs) { ok++; continue; }
  const elf = path.join(tmp, c + '.elf'), oelf = path.join(tmp, c + '.oelf');
  const link = spawnSync(exe('ld.lld'), ['-m', 'elf_x86_64', '-pie', '--export-dynamic', '--script', path.join(tc, 'link.x'), '--eh-frame-hdr',
    '-o', elf, '-L' + path.join(tc, 'lib'), '-lc', '-lkernel', '-lc++', '-lc++abi', path.join(tc, 'lib', 'crtlib.o'), obj], { encoding: 'utf8' });
  if (link.status !== 0) { console.error(`[prx] ${c}: falha ao ligar\n${link.stdout}${link.stderr}`); fail++; continue; }
  // create-fself grava o .prx no diretório atual com o nome dado em --lib
  const name = `lume_${c}.prx`;
  const fself = spawnSync(path.join(tc, 'bin', 'windows', 'create-fself.exe'), ['-in', elf, '--out', oelf, '--lib', name, '--paid', '0x3800000000000011'], { cwd: tmp, encoding: 'utf8' });
  const made = path.join(tmp, name);
  if (fself.status !== 0 || !fs.existsSync(made)) { console.error(`[prx] ${c}: create-fself falhou\n${fself.stdout}${fself.stderr}`); fail++; continue; }
  fs.copyFileSync(made, prx); fs.rmSync(made, { force: true });
  console.log(`[prx] ${name}: ${(fs.statSync(prx).size / 1048576).toFixed(1)} MB`);
  ok++;
}
console.log(`[prx] ${ok} módulo(s) prontos${fail ? `, ${fail} com erro` : ''}`);
process.exit(fail ? 1 : 0);
