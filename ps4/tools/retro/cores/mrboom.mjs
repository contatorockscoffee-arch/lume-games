// Mr.Boom (mrboom-libretro; MIT). Roda sem conteúdo; os dados do jogo ficam embutidos.
// Lista de fontes de Makefile.common (build libretro normal, sem SDL), flags do Makefile.
//  - WANT_BPP=32 (padrão do Makefile para desktop: XRGB8888);
//  - sem rede: common.cpp já define NO_NETWORK, então net_http/net_compat/net_socket do
//    libretro-common ficam de fora (só criariam dependência de sockets).
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const coreDir = path.resolve(here, '..', '..', '..', 'vendor', 'cores', 'mrboom-libretro');
const git = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: coreDir, encoding: 'utf8' });
const rev = git.status === 0 ? git.stdout.trim() : '';

export default {
  dir: 'mrboom-libretro',
  prefix: 'mrboom',
  makefile: 'Makefile.common',
  vars: { CORE_DIR: '.', platform: 'unix', WANT_BPP: '32' },
  // INCFLAGS também carrega -DWANT_BPP32 (o Makefile.common põe o define ali)
  defines: [
    '-DMRBOOM', '-DHAVE_IBXM', '-D_FORTIFY_SOURCE=0', '-DPLATFORM="ps4"', `-DGIT_VERSION=" ${rev}"`,
    '-DNO_NETWORK', '-DNDEBUG',
  ],
  cflags: ['-std=gnu99'],
  cxxstd: 'gnu++98',              // c++98 estrito esconde nanosleep() que o <atomic> da libc++ usa
  exclude: [/libretro-common\/net\//],
};
