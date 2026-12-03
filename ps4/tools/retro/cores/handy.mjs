// Atari Lynx — Handy (zlib-like Handy license / libretro)
// Plataforma "unix" do Makefile: RGB565, sem XRGB8888, WANT_CRC32.
export default {
  dir: 'libretro-handy',
  prefix: 'handy',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: '.', platform: 'unix', FRONTEND_SUPPORTS_RGB565: '1', FRONTEND_SUPPORTS_XRGB8888: '0' },
  defineVars: ['FLAGS'],
  defines: ['-DWANT_CRC32', '-DNDEBUG'],
  includes: ['.'],
  // (a libretro-common daqui é antiga: o caminho ORBIS dela usa orbisFile.h/ps4link.h; o POSIX padrão compila)
};
