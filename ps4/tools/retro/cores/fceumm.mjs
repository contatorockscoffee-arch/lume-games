// NES — FCEUmm (GPL-2.0)
export default {
  dir: 'libretro-fceumm',
  prefix: 'fceumm',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: 'src', platform: 'unix', HAVE_NTSC: '0', HAVE_HDPACK: '0' },
  defineVars: ['COREDEFINES'],
  defines: ['-DFRONTEND_SUPPORTS_RGB565', '-DHAVE_STDINT_H', '-DHAVE_INTTYPES_H', '-DINLINE=inline'],
};
