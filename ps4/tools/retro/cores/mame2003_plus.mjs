// Arcade — MAME 2003-Plus (licença MAME, não comercial)
// Makefile (platform=unix, INCLUDE_DRV=all) -> Makefile.common: conjunto completo de drivers,
// CPUs e chips de som. CDEFS = COREDEFINES + CPUDEFS (HAS_*) + SOUNDDEFS.
//  - sem JIT: -DSLJIT_MAME_NO_JIT desliga os recompiladores sljit (MIPS3, PSX, SH2, ADSP2100);
//    os interpretadores ficam. Sem asm x86 (X86_ASM_68000/68020, X86_MIPS3_DRC vazios).
//  - sem threads (HAVE_THREADS=0: sem band_pool/rthreads do vídeo em faixas do ST-V).
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const coreDir = path.resolve(here, '..', '..', '..', 'vendor', 'cores', 'mame2003-plus-libretro');
const git = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: coreDir, encoding: 'utf8' });
const rev = git.status === 0 ? git.stdout.trim() : '';

const vars = { CORE_DIR: 'src', platform: 'unix', ARCH: 'x86_64', INCLUDE_DRV: 'all', DEBUG: '0', DEBUGGER: '0', HAVE_THREADS: '0' };

export default {
  dir: 'mame2003-plus-libretro',
  prefix: 'mame2003',
  makefile: 'Makefile',
  vars,
  locked: Object.keys(vars),
  srcVars: ['SOURCES_C'],
  incVars: ['INCFLAGS'],
  defineVars: ['CDEFS'],
  defines: [
    // flags globais do Makefile (CFLAGS) que importam
    '-D_XOPEN_SOURCE=500', '-DFLAC__NO_ASM', '-DFLAC__NO_DLL', '-DHAVE_INTTYPES_H', '-DHAVE_SOCKLEN_T',
    '-D_LARGEFILE_SOURCE', '-D_FILE_OFFSET_BITS=64', '-DHAVE_ZLIB', '-DHAVE_COMPRESSION',
    '-DRETRO_PROFILE=10', '-DNDEBUG',
    ...(rev ? [`-DGIT_VERSION=" ${rev}"`] : []),
    '-DSLJIT_MAME_NO_JIT',
  ],
  cflags: ['-fsigned-char', '-ffp-contract=off'],
  // O alvo define __FreeBSD__, mas a libc do OpenOrbis não tem <sys/sysctl.h> nem struct statfs
  // completo. Os headers C do sysroot não olham __FreeBSD__, então nesses dois arquivos ele é
  // retirado: caem no caminho POSIX genérico (FLAC: sem sondagem de SSE via sysctl, que nem
  // é usada com FLAC__NO_ASM; VFS: sem statfs/metadados de volume, opendir() genérico).
  perFile: (src) => /(libFLAC[\\/]cpu|vfs[\\/]vfs_implementation)\.c$/.test(src) ? ['-U__FreeBSD__'] : [],
};
