// Neo Geo CD — NeoCD (LGPL-3.0)
// Makefile (platform=unix) -> Makefile.common: C++14, Musashi 68000 + Z80 + YM2610 próprios,
// libretro-common embutida (rchd/CHD, FLAC, MP3, Vorbis, WAV, zip/deflate/lzma/zstd).
//  - sem CD físico (HAVE_CDROM=0; o Makefile unix liga), sem LTO;
//  - sem threads: o "worker" de áudio de CD hoje é síncrono (Cdrom::readAudio decodifica sob
//    demanda), nada de std::thread/pthread no core.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const coreDir = path.resolve(here, '..', '..', '..', 'vendor', 'cores', 'neocd_libretro');
const git = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: coreDir, encoding: 'utf8' });
const rev = git.status === 0 ? git.stdout.trim() : '';

const vars = {
  CORE_DIR: '.', platform: 'unix', STATIC_LINKING: '0', HAVE_CDROM: '0', VIDEO_STATS: '0', USE_LTO: '0',
  NEED_RWAV: '1', NEED_RVORBIS: '1', DEBUG: '0',
};

export default {
  opt: '-O3', // 2.2.0: core pesado, -O3 ajuda no Jaguar
  dir: 'neocd_libretro',
  prefix: 'neocd',
  makefile: 'Makefile',
  vars,
  locked: Object.keys(vars),
  srcVars: ['SOURCES_C', 'SOURCES_CXX'],
  incVars: ['INCFLAGS'],
  defineVars: ['LIBRETRO_COMMON_FLAGS'],   // HAVE_COMPRESSION, HAVE_RCHD_*, USE_LIBRETRO_VFS...
  defines: ['-DNDEBUG', '-DVIDEO_STATS=0', ...(rev ? [`-DGIT_VERSION="${rev}"`] : [])],
  cflags: ['-ffast-math'],
  cxxstd: 'gnu++14',
  cxxflags: ['-ffast-math', '-fno-exceptions', '-fno-rtti'],
};
