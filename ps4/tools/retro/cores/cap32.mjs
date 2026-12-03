// Amstrad CPC / GX4000 — Caprice32 (libretro-cap32; GPL-2.0). Firmware/ROMs do CPC embutidas.
// Lista de fontes de Makefile.common (plataforma unix); flags de Makefile (DEFINES + GIT_VERSION).
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const coreDir = path.resolve(here, '..', '..', '..', 'vendor', 'cores', 'libretro-cap32');
const git = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: coreDir, encoding: 'utf8' });
const rev = git.status === 0 ? git.stdout.trim() : '';

export default {
  dir: 'libretro-cap32',
  prefix: 'cap32',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: '.', platform: 'unix' },
  defines: ['-DINLINE=inline', '-DHAVE_CONFIG_H', '-DHAVE_STDINT_H', '-DNDEBUG', ...(rev ? [`-DGIT_VERSION=" ${rev}"`] : [])],
  // (o libretro-common embutido é antigo: o caminho POSIX genérico do VFS compila direto; o
  // caminho "ORBIS" dele exige orbisFile.h/ps4link.h, que não existem no OpenOrbis)
};
