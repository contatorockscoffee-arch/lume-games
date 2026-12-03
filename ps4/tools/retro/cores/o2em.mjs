// Magnavox Odyssey² / Philips Videopac (+ Videopac+) — O2EM (Artistic License)
// HAVE_VOICE=1 como na plataforma unix: vozes do The Voice a partir de WAVs opcionais em system/voice/.
export default {
  dir: 'libretro-o2em',
  prefix: 'o2em',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: '.', platform: 'unix', HAVE_VOICE: '1' },
  locked: ['HAVE_VOICE'],
  defines: ['-DHAVE_VOICE', '-DHAVE_RWAV', '-DNDEBUG', '-DINLINE=inline'],
};
