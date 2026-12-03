// SNES — Snes9x 2010 (non-commercial license)
export default {
  opt: '-O3', // 2.2.0: core pesado, -O3 ajuda no Jaguar
  dir: 'snes9x2010',
  prefix: 'snes9x2010',
  makefile: 'build/Makefile.common',
  // HAVE_THREADS=0: PPU síncrono (sem rthreads).
  vars: { CORE_DIR: '.', platform: 'unix', HAVE_THREADS: '0' },
  locked: ['HAVE_THREADS'],
  defineVars: ['COREDEFINES'],
  defines: ['-DFRONTEND_SUPPORTS_RGB565', '-DHAVE_STDINT_H', '-DHAVE_INTTYPES_H', '-DLSB_FIRST', '-DNDEBUG'],
  // A libc do OpenOrbis (musl) não tem struct statfs.f_fstypename do FreeBSD: o caminho
  // "ORBIS" do libretro-common desliga as consultas de volume/metadata POSIX.
  perFile: (src) => /vfs_implementation\.c$/.test(src) ? ['-DORBIS'] : [],
};
