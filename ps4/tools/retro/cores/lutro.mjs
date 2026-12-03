// Lutro — jogos 2D em Lua (libretro-lutro; MIT). Conteúdo: .lutro (zip) ou main.lua.
// Lua 5.1 PUC-Rio interpretado (deps/lua/src; WANT_JIT=0 — o LuaJIT de deps/luajit NÃO entra).
// O Makefile compila o Lua à parte (liblua.a); aqui ele entra pela lista WANT_LUALIB=1 do
// Makefile.common, com LUA_USE_POSIX só nos fontes do Lua (como o SYSCFLAGS do unix).
// Configuração "player" do Makefile, zlib+unzip embutidos, Ogg Vorbis embutido, sem
// LuaSocket/PhysFS/inotify.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const coreDir = path.resolve(here, '..', '..', '..', 'vendor', 'cores', 'libretro-lutro');
const git = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: coreDir, encoding: 'utf8' });
const rev = git.status === 0 ? git.stdout.trim() : '';

const vars = {
  CORE_DIR: '.', platform: 'unix', STATIC_LINKING: '0', WANT_LUALIB: '1', WANT_JIT: '0',
  WANT_ZLIB: '1', WANT_UNZIP: '1', WANT_LUASOCKET: '0', WANT_PHYSFS: '0', WANT_COMPOSITION: '1',
  WANT_TRANSFORM: '1', TRACE_ALLOCATION: '0', HAVE_INOTIFY: '0', HAVE_NEON: '0',
};

export default {
  dir: 'libretro-lutro',
  prefix: 'lutro',
  makefile: 'Makefile.common',
  vars,
  locked: Object.keys(vars),
  srcVars: ['SOURCES_C', 'VORBIS_SOURCES_C'],
  defines: [
    '-DNDEBUG', '-DLUTRO_BUILD_IS_PLAYER=1', '-DLUTRO_BUILD_IS_TOOL=0', '-DLUTRO_ENABLE_ERROR=1',
    '-DLUTRO_ENABLE_ALERT=0', '-DLUTRO_ENABLE_ASSERT_TOOL=0', '-DLUTRO_ENABLE_ASSERT_DBG=0',
    '-DHAVE_COMPOSITION=1', '-DHAVE_TRANSFORM=1',
    '-DOUTSIDE_SPEEX', '-DRANDOM_PREFIX=speex', '-DEXPORT=', '-DFIXED_POINT',
    ...(rev ? [`-DGIT_VERSION=" ${rev}"`] : []),
  ],
  cflags: ['-std=gnu99'],
  perFile: (src) => /deps[\\/]lua[\\/]src[\\/]/.test(src) ? ['-DLUA_USE_POSIX'] : [],
};
