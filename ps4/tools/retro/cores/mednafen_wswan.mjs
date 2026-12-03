// WonderSwan / Color — Beetle WonderSwan (mednafen wswan, GPL-2.0)
// Plataforma "unix" do Makefile: 16 bpp (RGB565), som estéreo, Blip_Buffer, sem threads.
export default {
  dir: 'beetle-wswan-libretro',
  prefix: 'wswan',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: '.', platform: 'unix', NEED_BPP: '16', NEED_BLIP: '1', NEED_STEREO_SOUND: '1', NEED_THREADING: '0', FRONTEND_SUPPORTS_RGB565: '1' },
  locked: ['NEED_THREADING'],
  defineVars: ['FLAGS'],
  defines: [
    '-DSIZEOF_DOUBLE=8', '-DMEDNAFEN_VERSION_NUMERIC=931', '-DMPC_FIXED_POINT', '-DSTDC_HEADERS',
    '-D__STDC_LIMIT_MACROS', '-D_LOW_ACCURACY_', '-DINLINE=inline', '-DNDEBUG',
  ],
};
