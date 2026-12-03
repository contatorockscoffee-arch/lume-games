// PS1 — PCSX ReARMed (GPL-2.0)
// O Makefile do pcsx lista objetos (OBJS, *.o) e usa CFLAGS por alvo, então avaliamos o
// Makefile.libretro aqui mesmo e convertemos a lista para fontes; as flags por arquivo
// (regras "alvo.o: CFLAGS += ...", que o mkeval ignora) são reproduzidas em perFile.
//  - 2.2.0: recompilador Lightrec (GNU Lightning, x86-64). A memória do código é pedida com mmap
//    RWX (só plugin.c usa mmap; o resto segue com malloc). Se o PS4 recusar, r3000a.c cai no
//    interpretador; o frontend testa o JIT antes (lume_retro.cpp, jitAvailable) e responde
//    pcsx_rearmed_drc=disabled quando não dá;
//  - GPU builtin "neon" em modo SIMD_BUILD (psx_gpu_simd.c usa intrínsecos SSE2/SSSE3 no
//    x86, é o que o build oficial unix x86_64 usa; sem asm ARM);
//  - 2.2.0: GPU, som e leitura do CD em threads próprias (USE_ASYNC_*=1, rthreads/pthread);
//    sem cdrom físico, sem VFS;
//  - CHD ligado (libchdr + lzma + zstd + miniz embutidos).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { evalMakefile } from '../mkeval.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const coreDir = path.resolve(here, '..', '..', '..', 'vendor', 'cores', 'pcsx_rearmed');

const vars = {
  platform: 'unix', ARCH: 'x86_64', DYNAREC: 'lightrec', BUILTIN_GPU: 'neon', HAVE_NEON_ASM: '0',
  USE_ASYNC_CDROM: '1', USE_ASYNC_GPU: '1', USE_ASYNC_SPU: '1', NDRC_THREAD: '0',
  HAVE_PHYSICAL_CDROM: '0', USE_LIBRETRO_VFS: '0', USE_MINIZ: '1', HAVE_CHD: '1',
  NO_MMAP: '1', LIGHTREC_CUSTOM_MAP: '0', DEBUG: '0',
};
const mk = evalMakefile(path.join(coreDir, 'Makefile.libretro'), vars, { cwd: coreDir, locked: Object.keys(vars) });
const sources = mk.get('OBJS').split(/\s+/).filter(Boolean).map(o => o.replace(/\.o$/, '.c'));
const defines = mk.get('CFLAGS').split(/\s+/).filter(f => /^-[DI]/.test(f) && !/GIT_VERSION/.test(f));

const LZMA = mk.get('LCHDR_LZMA');

// include/revision.h é gerado pelo Makefile (git describe); geramos fora da árvore do core e
// fora de obj/pcsx_rearmed (que o --clean apaga depois de importar esta config).
const genDir = path.resolve(coreDir, '..', 'obj', '_gen', 'pcsx_rearmed');
fs.mkdirSync(genDir, { recursive: true });
const git = spawnSync('git', ['describe', '--always'], { cwd: coreDir, encoding: 'utf8' });
const rev = git.status === 0 ? git.stdout.trim() : '';
const revFile = path.join(genDir, 'revision.h');
const revText = `#define REV "${rev}"\n`;
if (!fs.existsSync(revFile) || fs.readFileSync(revFile, 'utf8') !== revText) fs.writeFileSync(revFile, revText);

export default {
  dir: 'pcsx_rearmed',
  prefix: 'pcsx',
  extraSources: sources,
  defines: [...defines, '-DNO_DYLIB','-I' + genDir.replace(/\\/g, '/')],
  cflags: ['-ffast-math'],
  perFile: (src) => {
    const s = src.replace(/\\/g, '/');
    const f = [];
    if (s.startsWith('plugins/gpu_neon/')) f.push('-mssse3', '-DSIMD_BUILD');
    if (s === 'plugins/gpu_neon/psx_gpu_if.c') f.push('-DNEON_BUILD', '-DTEXTURE_CACHE_4BPP', '-DTEXTURE_CACHE_8BPP');
    if (s === 'frontend/main.c' || s === 'libpcsxcore/misc.c') f.push('-DBUILTIN_GPU=neon');
    if (s.startsWith('deps/libchdr/src/')) f.push('-I' + LZMA + '/include');
    // regras "alvo.o: CFLAGS += ..." do Makefile (threads e recompilador)
    if (s === 'frontend/libretro.c' || s === 'frontend/menu.c') f.push('-DUSE_ASYNC_CDROM', '-DUSE_ASYNC_GPU', '-DUSE_ASYNC_SPU');
    if (s === 'libpcsxcore/cdrom-async.c') f.push('-DUSE_ASYNC_CDROM');
    if (s.startsWith('plugins/dfsound/')) f.push('-DUSE_ASYNC_SPU');
    if (s.startsWith('plugins/gpulib/')) f.push('-DUSE_ASYNC_GPU');
    if (s === 'frontend/main.c') f.push('-DHAVE_RTHREADS');
    if (s.startsWith('deps/lightning/')) f.push('-DHAVE_MMAP=0');
    if (s === 'libpcsxcore/lightrec/plugin.c') f.push('-UP_HAVE_MMAP', '-DP_HAVE_MMAP=1');
    if (/miniz\.c$/.test(s)) f.push('-DMINIZ_NO_STDIO', '-DMINIZ_NO_DEFLATE_APIS', '-DMINIZ_NO_ARCHIVE_APIS');
    return f;
  },
};
