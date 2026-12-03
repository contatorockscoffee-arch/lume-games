// ZX Spectrum — Fuse (fuse-libretro; GPL-3.0). ROMs do Spectrum embutidas (fuse/roms/*.h).
// Lista de fontes de build/Makefile.common (plataforma unix). Arquivos que o Makefile gera,
// criados aqui fora da árvore do core (vendor/cores/obj/_gen/fuse):
//  - version.c (etc/version.c.templ com o hash do git);
//  - config.h: o Makefile copia src/config_fuse.h -> fuse/config.h e src/config_libspectrum.h
//    -> libspectrum/config.h. Reproduzimos a busca do "config.h": libspectrum/*.c veem a versão
//    da libspectrum (mesmo diretório), todo o resto (inclusive libspectrum/myglib) a do fuse.
// zlib e bzip2 embutidos (ficam internos ao módulo).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const coreDir = path.resolve(here, '..', '..', '..', 'vendor', 'cores', 'fuse-libretro');
const genDir = path.resolve(coreDir, '..', 'obj', '_gen', 'fuse');
const put = (rel, text) => {
  const f = path.join(genDir, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== text) fs.writeFileSync(f, text);
};
const git = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: coreDir, encoding: 'utf8' });
const hash = git.status === 0 ? git.stdout.trim() : 'unknown';
put('version.c', fs.readFileSync(path.join(coreDir, 'etc', 'version.c.templ'), 'utf8').replace(/HASH/g, hash));
put('cfg_fuse/config.h', fs.readFileSync(path.join(coreDir, 'src', 'config_fuse.h'), 'utf8'));
put('cfg_libspectrum/config.h', fs.readFileSync(path.join(coreDir, 'src', 'config_libspectrum.h'), 'utf8'));
const g = genDir.replace(/\\/g, '/');

export default {
  dir: 'fuse-libretro',
  prefix: 'fuse',
  makefile: 'build/Makefile.common',
  vars: { CORE_DIR: '.', platform: 'unix' },
  srcVars: ['SOURCES_C'],
  incVars: ['INCLUDES'],
  defines: ['-DHAVE_CONFIG_H', '-DNDEBUG'],
  exclude: [/(^|\/)src\/version\.c$/],
  extraSources: ['../obj/_gen/fuse/version.c'],
  perFile: (src) => {
    const s = src.replace(/\\/g, '/').replace(/^\.\//, '');
    // (sem -DORBIS no VFS: esta versão do libretro-common não usa statfs, e o caminho ORBIS
    // dela trata o DIR* do opendir() como descritor)
    return [/^libspectrum\/[^/]+\.c$/.test(s) ? `-I${g}/cfg_libspectrum` : `-I${g}/cfg_fuse`];
  },
};
