// Virtual Boy — Beetle VB (mednafen vb, GPL-2.0)
// Plataforma "unix" do Makefile: NEED_BPP=32 (XRGB8888, como o upstream), sem OpenGL/GLES/VR.
export default {
  dir: 'beetle-vb-libretro',
  prefix: 'vb',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: '.', platform: 'unix', NEED_BPP: '32', NEED_BLIP: '1', HAVE_GLES: '0', HAVE_OPENGL: '0', HAVE_VR: '0', FRONTEND_SUPPORTS_RGB565: '1' },
  locked: ['HAVE_GLES', 'HAVE_OPENGL', 'HAVE_VR'],
  defineVars: ['FLAGS'],
  defines: ['-DMEDNAFEN_VERSION="0.9.31"', '-DMEDNAFEN_VERSION_NUMERIC=931', '-DSTDC_HEADERS', '-D__STDC_LIMIT_MACROS', '-DINLINE=inline', '-DNDEBUG'],
};
