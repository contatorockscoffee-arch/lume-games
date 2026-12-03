// Gera SDL2/retro_cores.gen.h (quais cores existem) e vendor/cores/lib/cores.rsp (objetos para o
// linker), a partir dos vendor/cores/lib/<core>.o já compilados por build-core.mjs.
// Chamado pelo build.bat antes de compilar.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const lib = path.join(root, 'vendor', 'cores', 'lib');
// arquivo .o -> macro usada no lume_retro.cpp
const CORES = [
  ['fceumm', 'FCEUMM'], ['snes9x2010', 'SNES9X2010'], ['gambatte', 'GAMBATTE'], ['mgba', 'MGBA'],
  ['genesis_plus_gx', 'GENESIS'], ['pcsx_rearmed', 'PCSX'], ['stella2014', 'STELLA2014'], ['mame2003_plus', 'MAME2003'],
];
const have = CORES.filter(([f]) => fs.existsSync(path.join(lib, f + '.o')));
const h = ['// Gerado por tools/retro/gen-core-list.mjs — não edite.', '#pragma once',
  ...have.map(([, m]) => `#define LUME_HAVE_${m} 1`), ''].join('\n');
const hp = path.join(root, 'SDL2', 'retro_cores.gen.h');
if (!fs.existsSync(hp) || fs.readFileSync(hp, 'utf8') !== h) fs.writeFileSync(hp, h);
fs.mkdirSync(lib, { recursive: true });
fs.writeFileSync(path.join(lib, 'cores.rsp'), have.map(([f]) => `"../vendor/cores/lib/${f}.o"`).join('\n') + '\n');
console.log(`cores: ${have.map(([f]) => f).join(', ') || '(nenhum)'}`);
