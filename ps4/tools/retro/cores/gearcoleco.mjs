// ColecoVision — Gearcoleco (GPL-3.0). Build libretro em platforms/libretro (fontes em ../../src).
export default {
  dir: 'Gearcoleco/platforms/libretro',
  prefix: 'gearcoleco',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: '.', SOURCE_DIR: '../../src', DEPS_DIR: '../shared/dependencies', platform: 'unix' },
  includes: ['.', '../../src', '../shared/dependencies/miniz'],
  defines: ['-DGEARCOLECO_DISABLE_DISASSEMBLER', '-DGEARCOLECO_DISABLE_VGMRECORDER', '-DNDEBUG'],
  cflags: ['-std=gnu99', '-O3'],
  cxxflags: ['-O3', '-fno-exceptions', '-fno-rtti'],
  cxxstd: 'gnu++11',                       // c++11 estrito esconde nanosleep/locale_t da libc
};
