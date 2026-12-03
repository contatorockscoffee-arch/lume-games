// Thomson MO/TO — Theodore (GPL-3.0; upstream oficial: github.com/Zlika/theodore)
export default {
  dir: 'theodore',
  prefix: 'theodore',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: '.', platform: 'unix' },
  defines: ['-DNST_NO_ZLIB', '-DNDEBUG'],
  cflags: ['-std=gnu99', '-fsigned-char'],
  // Sem -DORBIS no VFS: esta versão do libretro-common não usa statfs, e o caminho ORBIS dela
  // trata o DIR* do opendir() como descritor (rdir->directory < 0) — quebraria o readdir.
};
