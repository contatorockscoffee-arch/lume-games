// Atari 2600 — Stella 2014 (GPL-2.0)
export default {
  dir: 'stella2014-libretro',
  prefix: 'stella2014',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: 'stella', LIBRETRO_DIR: '.', platform: 'unix' },
  srcVars: ['SOURCES_C', 'SOURCES_CXX'],
  defines: ['-DTHUMB_SUPPORT', '-DNDEBUG', '-DHAVE_STDINT_H', '-DINLINE=inline'],
};
