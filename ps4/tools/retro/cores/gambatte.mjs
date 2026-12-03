// GB/GBC — Gambatte (GPL-2.0)
export default {
  dir: 'gambatte-libretro',
  prefix: 'gambatte',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: 'libgambatte/src', platform: 'unix', HAVE_NETWORK: '0' },
  locked: ['HAVE_NETWORK'],
  srcVars: ['SOURCES_C', 'SOURCES_CXX'],
  defines: ['-DHAVE_STDINT_H', '-DHAVE_INTTYPES_H', '-DCC_RESAMPLER_NO_HIGHPASS', '-DVIDEO_RGB565', '-DNDEBUG', '-DINLINE=inline'],
  cxxflags: ['-fno-exceptions', '-fno-rtti'],
  cxxstd: 'gnu++98',
};
