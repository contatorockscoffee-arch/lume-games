// ZX81 — 81-libretro (EightyOne; GPL-3.0)
// Lista de fontes de build/Makefile.common (via Makefile.libretro, plataforma unix).
// src/version.c é gerado pelo Makefile (git rev-parse) a partir de etc/version.c.templ;
// geramos o equivalente fora da árvore do core (vendor/cores/obj/_gen/eightyone/version.c).
// As ROMs (bin/ROM/*.h) e snapshots (src/snaps/*.h) já vêm convertidas no repositório.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const coreDir = path.resolve(here, '..', '..', '..', 'vendor', 'cores', '81-libretro');
const genDir = path.resolve(coreDir, '..', 'obj', '_gen', 'eightyone');
fs.mkdirSync(genDir, { recursive: true });
const git = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: coreDir, encoding: 'utf8' });
const hash = git.status === 0 ? git.stdout.trim() : 'unknown';
const verText = fs.readFileSync(path.join(coreDir, 'etc', 'version.c.templ'), 'utf8').replace(/HASH/g, hash);
const verFile = path.join(genDir, 'version.c');
if (!fs.existsSync(verFile) || fs.readFileSync(verFile, 'utf8') !== verText) fs.writeFileSync(verFile, verText);

export default {
  dir: '81-libretro',
  prefix: 'eightyone',
  makefile: 'Makefile.libretro',
  vars: { CORE_DIR: '.', platform: 'unix' },
  locked: ['CORE_DIR', 'platform'],
  srcVars: ['SOURCES_C', 'SOURCES_CXX'],
  incVars: ['INCLUDES'],
  defines: ['-DSHA1_REMOVE_MAIN', '-DHAVE_CONFIG_H', '-DSNDPTCH', '-DHAVE_STDINT_H', '-DNDEBUG'],
  cxxflags: ['-fno-exceptions', '-fno-rtti'],
  exclude: [/(^|\/)src\/version\.c$/],
  extraSources: ['../obj/_gen/eightyone/version.c'],
};
