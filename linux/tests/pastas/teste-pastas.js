// ROM baixada da loja vai para a pasta do console dela (/data/lume/roms/<console>): todo console do catálogo do desktop
// tem que existir no Lume com o mesmo nome. Os de fora são os que o Bartop não roda; um novo aqui precisa ser decidido.
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..', '..', '..');
const { CONSOLES } = require(path.join(raiz, 'desktop', 'retro-consoles.js'));
const cpp = fs.readFileSync(path.join(raiz, 'ps4', 'SDL2', 'lume_retro.cpp'), 'utf8');
const lume = [...cpp.matchAll(/^    \{"([a-z0-9]+)", "([^"]*)", "[^"]*", K_/gm)].map(m => [m[1], ...m[2].split('|')]);
const SO_DESKTOP = ['psp', 'ps2', 'ps3', 'gamecube', 'wii', 'wiiu', '3ds', 'dreamcast', 'xbox', 'switch'];
const fora = CONSOLES.map(c => c.id).filter(id => !SO_DESKTOP.includes(id) && !lume.some(n => n.includes(id)));
const nomes = lume.flat().filter(Boolean), repetidos = nomes.filter((n, i) => nomes.indexOf(n) !== i);
if (lume.length < 40 || fora.length || repetidos.length) { console.log('consoles sem pasta:', fora, 'nomes repetidos:', repetidos, 'lidos:', lume.length); process.exit(1); }
console.log('pastas ok');
