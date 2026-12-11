// Desktop 3.5.0: link de um arquivo de um torrent de coleção (magnet com so=) não vai para as listas do PS4/Bartop,
// cujo motor de torrent baixaria o torrent inteiro. Os magnets comuns continuam indo. Dados inventados (magnet 000…).
// Uso: node cloud/test-colecao.mjs
import assert from 'node:assert';
import {montarListas} from './catalogo.js';
const MAG='magnet:?xt=urn:btih:0000000000000000000000000000000000000000';
const it=(id,link,extra={})=>({id,nome:'Jogo Teste '+id,link,loja:'roms',tipo:'jogo',console:'arcade',fonte:'torrent',tamanho:1000,formato:'zip',arquivo:'jogo'+id+'.zip',...extra});
const r=montarListas([it('1',MAG+'&dn=jogo1.zip&so=3'),it('2',MAG.replace(/0$/,'1')+'&dn=jogo2.zip'),it('3','https://example.com/jogo3.zip',{fonte:'link'})]);
const todos=Object.values(r.listas).flatMap(l=>Object.keys(l));
assert.ok(!todos.some(l=>/[?&]so=/.test(l)),'link com so= não pode ir para o PS4/Bartop');
assert.ok(todos.includes(MAG.replace(/0$/,'1')+'&dn=jogo2.zip'),'magnet comum continua indo');
assert.ok(todos.includes('https://example.com/jogo3.zip'),'link https continua indo');
assert.ok((r.motivos['so no PC (torrent de coleção)']||[]).length===1,'o motivo aparece no resumo');
console.log('test-colecao: ok');
