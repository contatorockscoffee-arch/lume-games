// Atari 7800 — ProSystem (GPL-2.0)
export default {
  dir: 'prosystem-libretro',
  prefix: 'prosystem',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: 'core', platform: 'unix' },
  defines: ['-DNDEBUG'],
  perFile: (src) => /vfs_implementation\.c$/.test(src) ? ['-DORBIS'] : [],
};
