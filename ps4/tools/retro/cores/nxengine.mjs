// Cave Story — NXEngine (nxengine-libretro; GPL-3.0). Conteúdo: o Doukutsu.exe da pasta do
// jogo (com a pasta data/ ao lado); o core extrai os recursos na 1ª execução.
// Lista de fontes de Makefile.common (CORE_DIR=nxengine); flags do Makefile (plataforma unix).
export default {
  dir: 'nxengine-libretro',
  prefix: 'nxengine',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: 'nxengine', EXTRACTDIR: 'nxengine/extract-auto', platform: 'unix' },
  defines: [
    '-D_GNU_SOURCE=1', '-DNDEBUG', '-DRELEASE_BUILD', '-DFRONTEND_SUPPORTS_RGB565',
    '-DHAVE_INTTYPES_H', '-DINLINE=inline',
  ],
  cxxflags: ['-fno-exceptions', '-fno-rtti'],
  // (sem -DORBIS no VFS: esta versão do libretro-common não usa statfs, e o caminho ORBIS
  // dela trata o DIR* do opendir() como descritor)
};
