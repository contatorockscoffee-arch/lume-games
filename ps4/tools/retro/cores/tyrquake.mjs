// Quake 1 — TyrQuake (GPL-2.0). Renderizador por software apenas (RHI_HAVE_VULKAN=0: o
// backend_vulkan.c compila como stub e o init() dele falha, fica o backend_sw). Conteúdo: o
// pak0.pak (id1/) — e pak1.pak para o jogo completo.
// Lista de fontes de Makefile.common, flags do Makefile (plataforma unix):
//  - HAVE_NETWORKING=0 (net_none.c; sem sockets);
//  - codecs de música como o build oficial: WAV, FLAC (libFLAC embutida), Vorbis (Tremor em
//    ponto fixo + libvorbis float só para decodificação, com os nomes trocados por
//    fvorbis_rename.h, que o Makefile força por arquivo — reproduzido em perFile).
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const coreDir = path.resolve(here, '..', '..', '..', 'vendor', 'cores', 'tyrquake');
const git = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: coreDir, encoding: 'utf8' });
const rev = git.status === 0 ? git.stdout.trim() : '';

const vars = {
  CORE_DIR: '.', platform: 'unix', HAVE_NETWORKING: '0', STATIC_LINKING: '0', RHI_HAVE_VULKAN: '0',
  USE_CODEC_WAVE: '1', USE_CODEC_FLAC: '1', USE_CODEC_VORBIS: '1', USE_CODEC_MP3: '0',
  USE_CODEC_OPUS: '0', USE_CODEC_MIKMOD: '0', USE_CODEC_MODPLUG: '0', USE_CODEC_UMX: '0',
};

export default {
  dir: 'tyrquake',
  prefix: 'tyrquake',
  makefile: 'Makefile.common',
  vars,
  locked: Object.keys(vars),
  defines: [
    '-DHAVE_STRINGS_H', '-DHAVE_STDINT_H', '-DHAVE_INTTYPES_H', '-DNQ_HACK', '-DQBASEDIR=.',
    '-DTYR_VERSION=0.62', '-DINLINE=inline', '-DFRONTEND_SUPPORTS_RGB565', '-DNDEBUG',
    '-DUSE_CODEC_WAVE', '-DUSE_CODEC_FLAC', '-DUSE_CODEC_VORBIS', '-DVORBIS_USE_TREMOR',
    ...(rev ? [`-DGIT_VERSION=" ${rev}"`] : []),
  ],
  cflags: ['-fomit-frame-pointer'],
  perFile: (src) => {
    const s = src.replace(/\\/g, '/').replace(/^\.\//, '');
    if (s.startsWith('deps/libvorbis/lib/')) {
      const d = path.join(coreDir, 'deps', 'libvorbis').replace(/\\/g, '/');
      return ['-include', `${d}/lib/fvorbis_rename.h`, `-I${d}/lib`, `-I${d}/include`];
    }
    if (s === 'common/snd_mix.c' || s === 'common/r_alias.c') return ['-O3'];
    return [];
  },
};
