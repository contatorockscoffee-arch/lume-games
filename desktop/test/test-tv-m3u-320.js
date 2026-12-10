// 3.2.0 — TV: leitura de lista M3U, tipo de cada canal e playlist HLS com endereços completos. Só dados inventados.
const assert=require('assert');
const path=require('path');
const {lerM3u,tipoDoCanal,absolutizarPlaylist}=require(path.join(__dirname,'..','app','tv-m3u.js'));

const lista='﻿#EXTM3U url-tvg="https://example.com/guia.xml"\r\n'+
  '#EXTINF:-1 tvg-id="teste1" tvg-name="Canal Teste 1" tvg-logo="https://example.com/1.png" group-title="Notícias",Canal Teste 1\r\n'+
  'https://example.com/live/1.m3u8\r\n'+
  '\r\n'+
  "#EXTINF:-1 tvg-logo='https://example.com/2.png' group-title='Esportes, Ao Vivo',Canal Teste, Dois\r\n"+
  '#EXTVLCOPT:http-user-agent=TesteUA/1.0\r\n'+
  '#EXTVLCOPT:http-referrer=https://example.com/\r\n'+
  'http://example.com:8080/usuario/senha/12345\r\n'+
  '#EXTINF:0,Canal Teste 3\r\n'+
  '#EXTGRP:Filmes\r\n'+
  'https://example.com/filmes/filme-teste.mp4\r\n'+
  'https://example.com/solto/canal-sem-info.ts\r\n'+
  '#EXTINF:-1 group-title=Notícias,Canal Teste 4\n'+
  'https://example.com/live/4.flv\n';

const r=lerM3u(lista);
assert.strictEqual(r.epg,'https://example.com/guia.xml','guia de programação do cabeçalho');
assert.strictEqual(r.canais.length,5,'cinco canais');
const [c1,c2,c3,c4,c5]=r.canais;
assert.deepStrictEqual(c1,{nome:'Canal Teste 1',logo:'https://example.com/1.png',grupo:'Notícias',url:'https://example.com/live/1.m3u8',id:'teste1'});
assert.strictEqual(c2.nome,'Canal Teste, Dois','vírgula no nome fica');
assert.strictEqual(c2.grupo,'Esportes, Ao Vivo','vírgula dentro de aspas simples não corta');
assert.strictEqual(c2.ua,'TesteUA/1.0');
assert.strictEqual(c2.referer,'https://example.com/');
assert.strictEqual(c3.grupo,'Filmes','#EXTGRP vale quando não há group-title');
assert.strictEqual(c3.ua,undefined,'opção de um canal não passa para o próximo');
assert.strictEqual(c4.nome,'canal-sem-info.ts','endereço sem #EXTINF usa o nome do arquivo');
assert.strictEqual(c4.grupo,'Sem grupo');
assert.strictEqual(c5.grupo,'Notícias','atributo sem aspas');
assert.deepStrictEqual(r.grupos,[{nome:'Notícias',total:2},{nome:'Esportes, Ao Vivo',total:1},{nome:'Filmes',total:1},{nome:'Sem grupo',total:1}]);

assert.deepStrictEqual(lerM3u('').canais,[],'lista vazia');
assert.deepStrictEqual(lerM3u('<html>erro</html>').canais.length,1,'texto qualquer não derruba (vira uma linha)');

assert.strictEqual(tipoDoCanal('https://example.com/live/1.m3u8'),'hls');
assert.strictEqual(tipoDoCanal('https://example.com/play?id=1&type=m3u8'),'hls');
assert.strictEqual(tipoDoCanal('http://example.com:8080/usuario/senha/12345'),'ts');
assert.strictEqual(tipoDoCanal('http://example.com/live/canal.ts'),'ts');
assert.strictEqual(tipoDoCanal('https://example.com/live/4.flv'),'flv');
assert.strictEqual(tipoDoCanal('https://example.com/filmes/filme-teste.mp4'),'arquivo');

const pl='#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="chave.bin"\n#EXTINF:6,\nseg1.ts\n#EXTINF:6,\n/raiz/seg2.ts\nhttps://cdn.example.com/seg3.ts\n';
const abs=absolutizarPlaylist(pl,'https://example.com/live/a/index.m3u8?t=1');
assert.ok(abs.includes('URI="https://example.com/live/a/chave.bin"'),'chave com endereço completo');
assert.ok(abs.includes('\nhttps://example.com/live/a/seg1.ts\n'),'pedaço relativo');
assert.ok(abs.includes('\nhttps://example.com/raiz/seg2.ts\n'),'pedaço a partir da raiz');
assert.ok(abs.includes('\nhttps://cdn.example.com/seg3.ts'),'pedaço já completo fica igual');
assert.ok(abs.startsWith('#EXTM3U\n'),'comentários ficam');

console.log('test-tv-m3u-320: ok');
