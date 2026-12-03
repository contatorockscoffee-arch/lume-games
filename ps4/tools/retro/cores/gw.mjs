// Game & Watch (.mgw) — gw-libretro (zlib/MIT). Lua 5.3 (PUC-Rio, interpretador; sem LuaJIT)
// e bzip2 embutidos. Lista de fontes de build/Makefile.common (SOURCES_C + SOURCES_LUA_C);
// os headers gerados (gwlua/lua/*.h, gwlua/png/*.h) já vêm prontos no repositório.
export default {
  dir: 'gw-libretro',
  prefix: 'gw',
  makefile: 'build/Makefile.common',
  vars: { CORE_DIR: '.', platform: 'unix' },
  srcVars: ['SOURCES_C', 'SOURCES_LUA_C'],
  incVars: ['INCLUDES'],
  defines: [
    '-Drl_malloc=malloc', '-Drl_free=free', '-Dgwlua_malloc=malloc', '-Dgwlua_realloc=realloc',
    '-Dgwlua_free=free', '-Dgwrom_malloc=malloc', '-Dgwrom_free=free', '-DBZ_NO_STDIO', '-DNDEBUG',
  ],
  cflags: ['-std=c99'],
};
