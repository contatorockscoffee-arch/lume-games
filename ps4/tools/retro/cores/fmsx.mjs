// MSX / MSX2 / MSX2+ — fMSX (licença não comercial do fMSX; ver vendor/cores/fmsx-libretro/LICENSE)
export default {
  dir: 'fmsx-libretro',
  prefix: 'fmsx',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: '.', platform: 'unix', EMULIB: './EMULib', FMSXDIR: './fMSX', LIBZ80: './Z80', NUKEYKT: './NukeYKT' },
  defineVars: ['COREDEFINES'],               // -DSKIP_STDIO_REDEFINES
  defines: ['-DNDEBUG', '-DINLINE=inline'],
  // vendor/cores/fmsx-libretro/fMSX/MSX.c: as duas linhas "#if defined( VITA ) || defined(__PS3__)" ganham "|| defined(__ORBIS__)"
  // (o PS4 não tem chdir: sem isso a BIOS MSX2P.ROM etc. não é achada na pasta do sistema).
};
