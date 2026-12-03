// Pokémon Mini — PokeMini (GPL-3.0). BIOS livre (freebios) embutida.
export default {
  dir: 'PokeMini',
  prefix: 'pokemini',
  makefile: 'build/Makefile.common',
  vars: { CORE_DIR: '.', platform: 'unix' },
  defineVars: ['COREDEFINES'],
  defines: ['-DNDEBUG', '-DINLINE=inline'],
};
