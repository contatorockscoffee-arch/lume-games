// Game Boy Advance (+ GB/GBC) — mGBA (MPL-2.0)
// O mGBA upstream só tem build CMake (não há Makefile.libretro), então a lista de fontes abaixo
// replica o alvo BUILD_LIBRETRO do CMakeLists.txt raiz numa plataforma UNIX:
//   CORE_SRC (core + arm + gba + sm83 + gb) + UTIL_SRC + CORE_VFS_SRC (mem, fifo, fd) + OS_SRC (posix)
//   + THIRD_PARTY_SRC (inih) + VFS_SRC (dirent) + src/platform/libretro/*.c + version.c gerado,
//   menos core/(scripting|library|mem-search|rewind|input).c e util/(audio-resampler|interpolator).c.
// Sem SQLite, libpng, zlib/zip, lzma, ffmpeg, Lua, debugger nem threads (DISABLE_THREADING).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const coresDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'vendor', 'cores');
const coreDir = path.join(coresDir, 'mgba');

// version.c é gerado pelo CMake a partir de src/core/version.c.in; geramos o equivalente fora da
// árvore do core (vendor/cores/obj/mgba-gen/version.c), só reescrevendo se o conteúdo mudar.
const vc = fs.readFileSync(path.join(coreDir, 'version.cmake'), 'utf8');
const ver = ['MAJOR', 'MINOR', 'PATCH'].map(k => (vc.match(new RegExp(`LIB_VERSION_${k}\\s+(\\d+)`)) || [, '0'])[1]).join('.');
const genDir = path.join(coresDir, 'obj', 'mgba-gen');
const versionC = fs.readFileSync(path.join(coreDir, 'src', 'core', 'version.c.in'), 'utf8')
  .replace('${GIT_COMMIT}', '').replace('${GIT_COMMIT_SHORT}', '').replace('${GIT_BRANCH}', '')
  .replace('${GIT_REV}', '-1').replace('${BINARY_NAME}', 'mgba').replace('${PROJECT_NAME}', 'mGBA')
  .replace('${VERSION_STRING}', ver);
fs.mkdirSync(genDir, { recursive: true });
const genFile = path.join(genDir, 'version.c');
if (!fs.existsSync(genFile) || fs.readFileSync(genFile, 'utf8') !== versionC) fs.writeFileSync(genFile, versionC);

const pre = (dir, files) => files.map(f => `src/${dir}/${f}`);
const sources = [
  ...pre('core', ['bitmap-cache.c', 'cache-set.c', 'cheats.c', 'config.c', 'core.c', 'directories.c', 'interface.c',
    'lockstep.c', 'log.c', 'map-cache.c', 'serialize.c', 'sync.c', 'thread.c', 'tile-cache.c', 'timing.c']),
  ...pre('arm', ['arm.c', 'decoder-arm.c', 'decoder.c', 'decoder-thumb.c', 'isa-arm.c', 'isa-thumb.c']),
  ...pre('sm83', ['decoder.c', 'isa-sm83.c', 'sm83.c']),
  ...pre('gb', ['audio.c', 'cheats.c', 'core.c', 'gb.c', 'input.c', 'io.c', 'mbc.c', 'mbc/huc-3.c', 'mbc/licensed.c',
    'mbc/mbc.c', 'mbc/pocket-cam.c', 'mbc/tama5.c', 'mbc/unlicensed.c', 'memory.c', 'overrides.c', 'serialize.c',
    'renderers/cache-set.c', 'renderers/software.c', 'sio.c', 'timer.c', 'video.c']),
  ...pre('gba', ['audio.c', 'bios.c', 'cart/ereader.c', 'cart/gpio.c', 'cart/matrix.c', 'cart/unlicensed.c',
    'cart/vfame.c', 'cheats.c', 'cheats/codebreaker.c', 'cheats/gameshark.c', 'cheats/parv3.c', 'core.c', 'dma.c',
    'gba.c', 'hle-bios.c', 'input.c', 'io.c', 'memory.c', 'overrides.c', 'renderers/cache-set.c',
    'renderers/common.c', 'renderers/gl.c', 'renderers/software-bg.c', 'renderers/software-mode0.c',
    'renderers/software-obj.c', 'renderers/video-software.c', 'savedata.c', 'serialize.c', 'sharkport.c', 'sio.c',
    'sio/gbp.c', 'timer.c', 'video.c']),
  ...pre('util', ['circle-buffer.c', 'configuration.c', 'crc32.c', 'formatting.c', 'gbk-table.c', 'hash.c', 'md5.c',
    'sha1.c', 'string.c', 'table.c', 'vector.c', 'vfs.c', 'audio-buffer.c', 'convolve.c', 'elf-read.c', 'geometry.c',
    'image.c', 'image/export.c', 'image/font.c', 'image/png-io.c', 'patch.c', 'patch-fast.c', 'patch-ips.c',
    'patch-ups.c', 'ring-fifo.c', 'sfo.c', 'text-codec.c']),
  ...pre('util/vfs', ['vfs-mem.c', 'vfs-fifo.c', 'vfs-fd.c', 'vfs-dirent.c']),
  'src/platform/posix/memory.c',
  'src/third-party/inih/ini.c',
  ...pre('platform/libretro', ['libretro.c', 'libretro-audio.c', 'libretro-vfs.c']),
  '../obj/mgba-gen/version.c',
];

export default {
  dir: 'mgba',
  prefix: 'mgba',
  extraSources: sources,
  includes: ['include', 'src'],
  defines: [
    '-D_GNU_SOURCE', '-DCOLOR_16_BIT', '-DCOLOR_5_6_5', '-DDISABLE_THREADING', '-DMGBA_STANDALONE',
    '-DENABLE_VFS', '-DENABLE_VFS_FD', '-DENABLE_DIRECTORIES', '-DMINIMAL_CORE=2',
    '-DM_CORE_GBA', '-DM_CORE_GB', '-DHAVE_STRDUP', '-DHAVE_STRNDUP', '-DHAVE_LOCALTIME_R',
    // libc do OpenOrbis (musl) tem locale_t/newlocale/freelocale/uselocale/strtof_l
    '-DHAVE_LOCALE', '-DHAVE_USELOCALE', '-DHAVE_SETLOCALE', '-DHAVE_STRTOF_L',
    '-DM_PI=3.14159265358979323846', '-DNDEBUG',
  ],
  cflags: ['-std=gnu99', '-O3'],
};
