// PC Engine / TurboGrafx-16, PC Engine CD, SuperGrafx — Beetle SuperGrafx (mednafen pce_fast, GPL-2.0)
// Replica a plataforma "unix" do Makefile: 16 bpp (RGB565), som estéreo, CD (cue/ccd/chd; tremor
// para trilhas OGG), sem leitura de drive físico (HAVE_CDROM=0) e sem cache de CD inteiro na RAM.
export default {
  dir: 'beetle-supergrafx-libretro',
  prefix: 'supergrafx',
  makefile: 'Makefile.common',
  vars: {
    CORE_DIR: '.', platform: 'unix',
    NEED_BPP: '16', NEED_BLIP: '1', NEED_CD: '1', NEED_TREMOR: '1', NEED_STEREO_SOUND: '1',
    HAVE_CHD: '1', HAVE_CDROM: '0', HAVE_HES: '0', CACHE_CD: '0', FRONTEND_SUPPORTS_RGB565: '1',
  },
  locked: ['HAVE_CDROM', 'CACHE_CD'],
  defineVars: ['FLAGS'],
  defines: [
    '-DWANT_STEREO_SOUND', '-DSIZEOF_DOUBLE=8', '-DMEDNAFEN_VERSION="1.29.0"', '-DPACKAGE="mednafen"',
    '-DMEDNAFEN_VERSION_NUMERIC=1290', '-DMPC_FIXED_POINT', '-DSTDC_HEADERS', '-D__STDC_LIMIT_MACROS',
    '-D_LOW_ACCURACY_', '-DINLINE=inline', '-DNDEBUG',
  ],
  perFile: (src) => /vfs_implementation\.c$/.test(src) ? ['-DORBIS'] : [],
};
