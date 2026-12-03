// Compila um core libretro para o PS4 e gera vendor/cores/lib/<core>.o: um único objeto
// relocável em que só as funções retro_* ficam públicas, renomeadas para <prefixo>_retro_*.
// Assim vários cores convivem no mesmo eboot sem conflito de símbolos.
//
// Uso: node tools/retro/build-core.mjs <core> [--clean] [-j N]
// A configuração de cada core fica em tools/retro/cores/<core>.mjs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { evalMakefile } from './mkeval.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');                       // ps4-sdl-retro
const coresDir = path.join(root, 'vendor', 'cores');
const tc = process.env.OO_PS4_TOOLCHAIN || path.resolve(root, '..', '..', '..', '$dest', 'OpenOrbis', 'PS4Toolchain');
const llvm = process.env.LLVM_BIN || 'C:/Program Files/LLVM/bin';
const exe = (n) => path.join(llvm, n + (process.platform === 'win32' ? '.exe' : ''));

const args = process.argv.slice(2);
const name = args.find(a => !a.startsWith('-'));
if (!name) { console.error('uso: build-core.mjs <core> [--clean] [-j N]'); process.exit(2); }
const clean = args.includes('--clean');
const jIdx = args.indexOf('-j');
const jobs = jIdx >= 0 ? +args[jIdx + 1] : Math.max(2, os.cpus().length);

const cfg = (await import(pathToFileURL(path.join(here, 'cores', name + '.mjs')).href)).default;
const coreDir = path.join(coresDir, cfg.dir);
const objDir = path.join(coresDir, 'obj', name);
const libDir = path.join(coresDir, 'lib');
if (clean) fs.rmSync(objDir, { recursive: true, force: true });
fs.mkdirSync(objDir, { recursive: true });
fs.mkdirSync(libDir, { recursive: true });

// 1) Lista de fontes e flags a partir do Makefile do core.
let sources = [], incflags = [], defines = [];
if (cfg.makefile) {
  const mk = evalMakefile(path.join(coreDir, cfg.makefile), { CORE_DIR: '.', ...cfg.vars }, { cwd: coreDir, locked: cfg.locked });
  for (const v of cfg.srcVars || ['SOURCES_C', 'SOURCES_CXX']) sources.push(...mk.get(v).split(/\s+/).filter(Boolean));
  for (const v of cfg.incVars || ['INCFLAGS']) incflags.push(...mk.get(v).split(/\s+/).filter(Boolean));
  for (const v of cfg.defineVars || []) defines.push(...mk.get(v).split(/\s+/).filter(Boolean));
}
sources.push(...(cfg.extraSources || []));
if (cfg.exclude) sources = sources.filter(s => !cfg.exclude.some(re => re.test(s.replace(/\\/g, '/'))));
sources = [...new Set(sources.map(s => path.normalize(s)))];
if (!sources.length) { console.error('nenhum fonte encontrado'); process.exit(1); }

// -I relativos ao diretório do core
const fixInc = (f) => f.replace(/^-I\s*(?!\/|[A-Za-z]:)(.*)$/, (_, p) => '-I' + path.join(coreDir, p));
incflags = incflags.map(fixInc);
const extraInc = (cfg.includes || []).map(p => '-I' + path.join(coreDir, p));

const common = [
  '--target=x86_64-pc-freebsd12-elf', '-march=btver2', '-fPIC', '-funwind-tables', cfg.opt || '-O2', // btver2 = AMD Jaguar, a CPU do PS4 (SSE4.2, AVX, BMI)
  '-fno-strict-aliasing', '-fno-common', '-Wno-everything', // -fno-common: ver o comentário do ld.lld -r
  '-isysroot', tc, '-isystem', path.join(tc, 'include'),
  '-D__ORBIS__', '-DLUME_PS4', '-D__LIBRETRO__',
  ...(cfg.defines || []), ...defines, ...incflags, ...extraInc,
];
const cflags = [...common, ...(cfg.cflags || [])];
const cxxflags = ['-isystem', path.join(tc, 'include', 'c++', 'v1'), ...common, '-std=' + (cfg.cxxstd || 'gnu++11'), ...(cfg.cxxflags || [])];

// 2) Compila em paralelo (pula objetos mais novos que o fonte).
const objFor = (src) => path.join(objDir, src.replace(/\.\.[\\/]/g, '__/').replace(/[\\/:]/g, '_') + '.o');
const todo = sources.map(src => ({ src, abs: path.join(coreDir, src), obj: objFor(src) }));
for (const t of todo) if (!fs.existsSync(t.abs)) { console.error('fonte não existe: ' + t.src); process.exit(1); }
const stale = todo.filter(t => !fs.existsSync(t.obj) || fs.statSync(t.obj).mtimeMs < fs.statSync(t.abs).mtimeMs);
console.log(`[${name}] ${todo.length} fontes, ${stale.length} para compilar (j=${jobs})`);

let failed = 0, done = 0;
const errors = [];
async function compile(t) {
  const isCxx = /\.(cpp|cc|cxx)$/i.test(t.src);
  const argv = [...(isCxx ? cxxflags : cflags), ...(cfg.perFile?.(t.src) || []), '-c', t.abs, '-o', t.obj];
  const rsp = t.obj + '.rsp';
  fs.writeFileSync(rsp, argv.map(a => '"' + a.replace(/\\/g, '/').replace(/"/g, '\\"') + '"').join('\n'));
  await new Promise(res => {
    const p = spawn(exe(isCxx ? 'clang++' : 'clang'), ['@' + rsp], { cwd: coreDir });
    let err = '';
    p.stderr.on('data', d => err += d); p.stdout.on('data', d => err += d);
    p.on('close', code => {
      done++;
      if (code !== 0) { failed++; errors.push(`--- ${t.src}\n${err.split('\n').slice(0, 25).join('\n')}`); }
      else fs.rmSync(rsp, { force: true });
      if (done % 50 === 0) console.log(`  ${done}/${stale.length}`);
      res();
    });
  });
}
const queue = [...stale];
await Promise.all(Array.from({ length: jobs }, async () => { while (queue.length) await compile(queue.shift()); }));
if (failed) {
  console.error(errors.slice(0, 12).join('\n'));
  console.error(`[${name}] ${failed} arquivo(s) falharam`);
  process.exit(1);
}

// 3) Junta tudo num objeto relocável, esconde os símbolos internos e renomeia retro_*.
const API = ['retro_set_environment', 'retro_set_video_refresh', 'retro_set_audio_sample', 'retro_set_audio_sample_batch',
  'retro_set_input_poll', 'retro_set_input_state', 'retro_init', 'retro_deinit', 'retro_api_version',
  'retro_get_system_info', 'retro_get_system_av_info', 'retro_set_controller_port_device', 'retro_reset', 'retro_run',
  'retro_serialize_size', 'retro_serialize', 'retro_unserialize', 'retro_cheat_reset', 'retro_cheat_set',
  'retro_load_game', 'retro_load_game_special', 'retro_unload_game', 'retro_get_region', 'retro_get_memory_data',
  'retro_get_memory_size'];
const prefix = cfg.prefix || name;
const rawObj = path.join(objDir, '_all.o');
const rsp = path.join(objDir, '_link.rsp');
fs.writeFileSync(rsp, todo.map(t => '"' + t.obj.replace(/\\/g, '/') + '"').join('\n'));
const run = (cmd, argv) => {
  const r = spawnSync(exe(cmd), argv, { encoding: 'utf8' });
  if (r.status !== 0) { console.error(`${cmd} falhou:\n${r.stdout}${r.stderr}`); process.exit(1); }
  return r.stdout;
};
// As variáveis "comuns" do C (-fcommon) NÃO podem chegar aqui: ao virarem locais no llvm-objcopy
// elas ficam sem endereço (viram 0x8, 0x10...) e o app cai já na abertura no PS4 (CE-34878-0,
// erro da 1.0.0/1.0.1). Por isso compilamos com -fno-common; código antigo que repete a mesma
// variável em vários arquivos usa cfg.muldefs (fica uma só, como o "common" fazia).
run('ld.lld', ['-r', ...(cfg.muldefs ? ['--allow-multiple-definition'] : []), '-m', 'elf_x86_64', '-o', rawObj, '@' + rsp]);

const keep = path.join(objDir, '_keep.txt'), ren = path.join(objDir, '_rename.txt');
fs.writeFileSync(keep, API.join('\n') + '\n');
fs.writeFileSync(ren, API.map(s => `${s} ${prefix}_${s}`).join('\n') + '\n');
const out = path.join(libDir, name + '.o');
// .group (COMDAT) é removido: senão o linker final descartaria uma função inline de um core
// por ter o mesmo nome de outra (diferente) de outro core.
run('llvm-objcopy', ['--remove-section=.group', '--keep-global-symbols=' + keep, '--redefine-syms=' + ren, rawObj, out]);

// 4) Confere: quais retro_* existem e quais símbolos externos o core precisa.
const nm = run('llvm-nm', ['-g', out]);
const exported = nm.split('\n').filter(l => / T /.test(l)).map(l => l.split(' ').pop());
const missingApi = API.filter(s => !exported.includes(`${prefix}_${s}`));
const undef = run('llvm-nm', ['-u', out]).split('\n').map(l => l.trim().replace(/^U\s+/, '')).filter(Boolean);
fs.writeFileSync(path.join(objDir, '_undefined.txt'), undef.join('\n') + '\n');
const sz = (fs.statSync(out).size / 1048576).toFixed(1);
console.log(`[${name}] ok: ${path.relative(root, out)} (${sz} MB), ${exported.length} exportados, ${undef.length} externos`);
if (missingApi.length) console.log(`[${name}] AVISO: faltam ${missingApi.join(', ')}`);
