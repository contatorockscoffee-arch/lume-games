// Doom — PrBoom (libretro-prboom; GPL-2.0). Precisa do prboom.wad no diretório de sistema
// (vem no repositório: vendor/cores/libretro-prboom/prboom.wad) + o .wad do jogo como conteúdo.
// Lista de fontes de Makefile.common (ROOT_DIR=., CORE_DIR=src), flags do Makefile (unix):
//  - HAVE_THREADS=0: sem rthreads (renderização em uma thread; a opção do core fica desligada);
//  - WANT_FLUIDSYNTH=0 (padrão): música MIDI pelo OPL emulado.
export default {
  dir: 'libretro-prboom',
  prefix: 'prboom',
  makefile: 'Makefile.common',
  vars: { ROOT_DIR: '.', CORE_DIR: 'src', platform: 'unix', HAVE_THREADS: '0', WANT_FLUIDSYNTH: '0' },
  locked: ['HAVE_THREADS', 'WANT_FLUIDSYNTH'],
  // COREDEFINES do Makefile.common (sem as aspas de shell do -DINLINE="inline")
  defines: ['-DHAVE_RVORBIS', '-DHAVE_RMP3', '-DHAVE_RMODTRACKER', '-DHAVE_RWAV', '-DHAVE_RPNG', '-DHAVE_RJPEG', '-DINLINE=inline',
    '-D_POSIX_C_SOURCE=199309L', '-D_DEFAULT_SOURCE', '-DNDEBUG'],
  cflags: ['-std=c99'],
  // A libc do OpenOrbis (musl) não tem struct statfs.f_fstypename do FreeBSD: o caminho
  // "ORBIS" do libretro-common desliga as consultas de volume/metadata POSIX (como no snes9x2010).
  perFile: (src) => /vfs_implementation\.c$/.test(src) ? ['-DORBIS'] : [],
};
