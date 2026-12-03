// Vectrex — vecx (GPL-3.0). Só o renderizador por software: HAS_GPU=0 (sem OpenGL).
export default {
  dir: 'libretro-vecx',
  prefix: 'vecx',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: '.', platform: 'unix', HAS_GPU: '0', GLES: '0' },
  locked: ['HAS_GPU', 'GLES'],
  defineVars: ['COREDEFINES'],
  defines: ['-DNDEBUG'],
};
