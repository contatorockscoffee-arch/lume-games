// Intellivision — FreeIntv (GPL-3.0)
export default {
  dir: 'FreeIntv',
  prefix: 'freeintv',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: '.', SOURCE_DIR: 'src', platform: 'unix' },
  // STBI_NO_THREAD_LOCALS: sem TLS (__tls_get_addr) no módulo; o core é single-thread.
  defines: ['-DNDEBUG', '-DINLINE=inline', '-DSTBI_NO_THREAD_LOCALS'],
};
