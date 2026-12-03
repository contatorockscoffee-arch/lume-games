// Atari 5200 / 400/800/XL/XE — Atari800 (GPL-2.0)
export default {
  dir: 'libretro-atari800',
  prefix: 'atari800',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: '.', platform: 'unix' },
  defines: ['-DINLINE=inline', '-DHAVE_CONFIG_H', '-DHAVE_POSIX_MEMALIGN', '-DNDEBUG'],
  // libc do OpenOrbis (musl) não tem statfs.f_fstypename: caminho "ORBIS" do libretro-common
  perFile: (src) => /vfs_implementation\.c$/.test(src) ? ['-DORBIS'] : [],
};
