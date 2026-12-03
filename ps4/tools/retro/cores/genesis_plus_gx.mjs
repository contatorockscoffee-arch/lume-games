// Mega Drive / Genesis, Master System, Game Gear, SG-1000, Sega CD — Genesis Plus GX
// (licença não comercial do Genesis Plus GX; ver vendor/cores/Genesis-Plus-GX/LICENSE.txt)
// Lista de fontes de libretro/Makefile.common (o Makefile.libretro só escolhe flags por plataforma);
// as flags abaixo replicam a plataforma "unix" do Makefile.libretro.
export default {
  opt: '-O3', // 2.2.0: core pesado, -O3 ajuda no Jaguar
  dir: 'Genesis-Plus-GX',
  prefix: 'genesis',
  makefile: 'libretro/Makefile.common',
  vars: {
    CORE_DIR: '.',
    platform: 'unix',
    HAVE_CHD: '1',                         // CHD (Sega CD) com libchdr/lzma/zstd/zlib embutidos
    HAVE_CDROM: '0',
    TREMOR_SRC_DIR: './core/sound/tremor', // Vorbis (trilhas OGG de Sega CD) via tremor embutido
  },
  defineVars: ['FLAGS'],                   // -D_7ZIP_ST -DZSTD_DISABLE_ASM (com HAVE_CHD)
  defines: [
    '-DUSE_LIBTREMOR', '-DUSE_LIBCHDR', '-DUSE_PER_SOUND_CHANNELS_CONFIG',
    '-DUSE_16BPP_RENDERING', '-DFRONTEND_SUPPORTS_RGB565',
    '-DLSB_FIRST', '-DBYTE_ORDER=LITTLE_ENDIAN', '-DHAVE_ZLIB',
    '-DUSE_LIBRETRO_VFS', '-DM68K_OVERCLOCK_SHIFT=20', '-DZ80_OVERCLOCK_SHIFT=20',
    '-DHAVE_YM3438_CORE', '-DHAVE_OPLL_CORE', '-DMAXROMSIZE=33554432',
    '-DINLINE=static inline', '-DNDEBUG',
    '-DZSTD_TRACE=0',                      // evita refs fracas ZSTD_trace_decompress_* não resolvidas
  ],
};
