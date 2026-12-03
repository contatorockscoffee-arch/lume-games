// Arcade — FinalBurn Neo (licença não comercial do FBNeo)
// src/burner/libretro/Makefile (platform=unix) -> Makefile.common + Makefile.all: conjunto
// completo de drivers (todas as pastas burn/drv/*, todas as CPUs), menos o BURN_BLACKLIST do
// próprio Makefile (arquivos incluídos por outros, geradores, disassemblers).
//  - cabeçalhos gerados: usa os que vêm prontos em src/dep/generated e cpu/m68k/m68kops.c
//    (REGEN_HEADERS=0, nada de perl/m68kmake);
//  - sem asm: USE_CYCLONE=0 (Musashi em C, m68000_intf.cpp), USE_X64_DRC=0 (Killer Instinct
//    sem recompilador MIPS3), sem NEON;
//  - sem threads: no alvo (FreeBSD) o thready.h já cai em THREADY_0THREAD; o renderizador da
//    GBA veria __unix__ e usaria pthread, então -DGBAPPU_WORKER_DISABLE;
//  - 7z, CHD (libchdr+lzma+zstd embutidos) e zlib embutida ligados, como no build oficial.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const coreDir = path.resolve(here, '..', '..', '..', 'vendor', 'cores', 'FBNeo');
const git = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: coreDir, encoding: 'utf8' });
const rev = git.status === 0 ? git.stdout.trim() : '';

const vars = {
  platform: 'unix', DEBUG: '0', FASTCALL: '0', FASTMATH: '1', USE_SPEEDHACKS: '1', EXTERNAL_ZLIB: '0',
  INCLUDE_7Z_SUPPORT: '1', INCLUDE_CHD_SUPPORT: '1', CHD_LIBRETRO: '0', USE_X64_DRC: '0', AUTOGEN_DATS: '0',
  HAVE_NEON: '0', USE_EXPERIMENTAL_FLAGS: '0', USE_CYCLONE: '0', HAVE_UWP: '0', SUPPORT_LARGE_FILES: '1',
  REGEN_HEADERS: '0', SUBSET: '',
};

export default {
  opt: '-O3', // 2.2.0: core pesado, -O3 ajuda no Jaguar
  dir: 'FBNeo/src/burner/libretro',
  prefix: 'fbneo',
  makefile: 'Makefile',
  vars,
  locked: Object.keys(vars),
  srcVars: ['SOURCES_C', 'SOURCES_CXX'],
  incVars: ['INCFLAGS'],
  defineVars: ['FBNEO_DEFINES'],   // _FILE_OFFSET_BITS, 7z, CHD, LSB_FIRST, USE_SPEEDHACKS...
  defines: ['-DNDEBUG', '-DGBAPPU_WORKER_DISABLE', ...(rev ? [`-DGIT_VERSION="GIT${rev}"`] : [])],
  cflags: ['-std=gnu99', '-ffast-math', '-frounding-math'],
  cxxflags: ['-ffast-math', '-frounding-math', '-Wno-c++11-narrowing'],
};
