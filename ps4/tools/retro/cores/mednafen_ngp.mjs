// Neo Geo Pocket / Color — Beetle NGP (mednafen neopop, GPL-2.0)
// Plataforma "unix" do Makefile: 16 bpp (RGB565), Blip_Buffer, sem threads.
export default {
  dir: 'beetle-ngp-libretro',
  prefix: 'ngp',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: '.', platform: 'unix', NEED_BPP: '16', NEED_BLIP: '1', NEED_THREADING: '0', FRONTEND_SUPPORTS_RGB565: '1' },
  locked: ['NEED_THREADING'],
  defineVars: ['FLAGS'],
  defines: [
    '-DMEDNAFEN_VERSION_NUMERIC=931', '-DSTDC_HEADERS', '-D__STDC_LIMIT_MACROS', '-DINLINE=inline', '-DNDEBUG',
    '-DLOAD_FROM_MEMORY', // padrão do Makefile unix (só muda o content override: ROM por memória)
  ],
  perFile: (src) => /vfs_implementation\.c$/.test(src) ? ['-DORBIS'] : [],
};
