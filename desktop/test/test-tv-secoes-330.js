// 3.3.0 — TV: separação da lista em TV ao vivo, Filmes e Séries (regra igual à do Bartop),
// agrupamento de séries em temporadas e episódios, e o resumo/páginas que o processo principal entrega à tela.
// Só listas inventadas (example.com). Nada sai do PC.
const assert=require('assert');
const os=require('os');
const fs=require('fs');
const path=require('path');
const {lerM3u}=require(path.join(__dirname,'..','app','tv-m3u.js'));
const {tipo,leEpisodio,classifica,temporadas}=require(path.join(__dirname,'..','app','tv-secoes.js'));
const {createTv}=require(path.join(__dirname,'..','tv.js'));

// ---- regra de separação, na ordem
assert.strictEqual(tipo('http://example.com/series/u/p/1.mp4','Qualquer coisa'),'serie','1: /series/ vence tudo');
assert.strictEqual(tipo('http://example.com/series/u/p/1.mp4?x=/movie/','x'),'serie');
assert.strictEqual(tipo('http://example.com/movie/u/p/2.mkv','Série Teste S01 E01'),'filme','2: /movie/ vence o nome');
assert.strictEqual(tipo('http://example.com/movies/u/p/2','a'),'filme');
assert.strictEqual(tipo('http://example.com/vod/u/p/2','a'),'filme');
assert.strictEqual(tipo('http://example.com/live/u/p/3.ts','Filme Teste'),'ao-vivo','3: /live/');
assert.strictEqual(tipo('http://example.com/live/u/p/3.mp4','Filme Teste'),'ao-vivo','3 vem antes da extensão');
assert.strictEqual(tipo('http://example.com/x/y.mp4','Série Teste S01 E02'),'serie','4: extensão + S01 E02');
assert.strictEqual(tipo('http://example.com/x/y.MKV?token=1','Filme Teste'),'filme','4: extensão sem padrão');
for(const e of ['mp4','mkv','avi','m4v','mov','webm','wmv'])assert.strictEqual(tipo('http://example.com/a/b.'+e,'Filme Teste'),'filme','extensão '+e);
assert.strictEqual(tipo('http://example.com/u/p/123','Canal Teste 1'),'ao-vivo','5: o resto');
assert.strictEqual(tipo('http://example.com/u/p/123.m3u8','Canal Teste 1'),'ao-vivo');
assert.strictEqual(tipo('http://vod.example.com/u/p/123','Canal Teste 1'),'ao-vivo','só o caminho conta, não o servidor');

// ---- nome do episódio
const ep=n=>leEpisodio(n);
assert.deepStrictEqual(ep('Série Teste S01 E02'),{serie:'Série Teste',temporada:1,episodio:2});
assert.deepStrictEqual(ep('Série Teste - S02E10'),{serie:'Série Teste',temporada:2,episodio:10});
assert.deepStrictEqual(ep('Série.Teste.s3.e04 final'),{serie:'Série.Teste',temporada:3,episodio:4});
assert.deepStrictEqual(ep('Série Teste | S01 E01'),{serie:'Série Teste',temporada:1,episodio:1});
assert.deepStrictEqual(ep('Série Teste: S01_E05'),{serie:'Série Teste',temporada:1,episodio:5});
assert.strictEqual(ep('Filme Teste'),null);
assert.strictEqual(ep('Série Teste S01 E12345'),null,'episódio com 5 dígitos não casa');

// ---- agrupamento
const m3u=[
  '#EXTM3U',
  '#EXTINF:-1 group-title="Notícias",Canal Teste 1','http://example.com/u/p/101',
  '#EXTINF:-1 group-title="Esportes",Canal Teste 2','http://example.com/live/u/p/102.m3u8',
  '#EXTINF:-1 group-title="Notícias",Canal Teste 3','http://example.com/u/p/103',
  '#EXTINF:-1 group-title="Ação",Filme Teste','http://example.com/movie/u/p/1.mp4',
  '#EXTINF:-1 tvg-logo="http://example.com/capa-b.png" group-title="Drama",Filme Teste B','http://example.com/movie/u/p/2.mkv',
  '#EXTINF:-1 group-title="Ação",Filme Teste C','http://example.com/movie/u/p/3.avi',
  '#EXTINF:-1 group-title="Séries",Série Teste S02 E01','http://example.com/series/u/p/21.mp4',
  '#EXTINF:-1 tvg-logo="http://example.com/capa-s.png" group-title="Séries",Série Teste S01 E02','http://example.com/series/u/p/12.mp4',
  '#EXTINF:-1 group-title="Séries",Série Teste S01 E01','http://example.com/series/u/p/11.mp4',
  '#EXTINF:-1 group-title="LEGENDADOS",série teste S01 E01','http://example.com/series/u/p/31.mp4',
  '#EXTINF:-1 group-title="Séries",Outra Série S01 E01','http://example.com/series/u/p/41.mp4',
  '#EXTINF:-1 group-title="Séries",Especial Sem Padrão','http://example.com/series/u/p/51.mp4',
  '#EXTINF:-1 group-title="Séries",Especial Sem Padrão','http://example.com/series/u/p/52.mp4',
  '#EXTINF:-1 group-title="Séries",Solta S01 E01','http://example.com/outra/pasta/solta.mkv',
  '#EXTINF:-1 group-title="LEGENDADOS",Filme Legendado','http://example.com/movie/u/p/61.mp4',
  ''
].join('\n');
const dados=lerM3u(m3u);
const r=classifica(dados);
assert.strictEqual(r.aoVivo.length,3,'3 canais ao vivo');
assert.strictEqual(r.filmes.length,4,'4 filmes');
assert.strictEqual(r.series.length,5,'5 séries: mesma série em outra pasta é outra série');
assert.strictEqual(r.episodios,8);
assert.deepStrictEqual(r.pastas.aoVivo,[{nome:'Notícias',total:2},{nome:'Esportes',total:1}],'pastas na ordem em que aparecem');
assert.deepStrictEqual(r.pastas.filmes,[{nome:'Ação',total:2},{nome:'Drama',total:1},{nome:'LEGENDADOS',total:1}]);
assert.deepStrictEqual(r.pastas.series,[{nome:'Séries',total:4},{nome:'LEGENDADOS',total:1}],'pastas de séries contam séries, não episódios');
const teste=r.series.find(s=>s.pasta==='Séries'&&s.nome==='Série Teste');
assert.deepStrictEqual(teste.eps.map(x=>[x.t,x.e]),[[1,1],[1,2],[2,1]],'episódios em ordem de temporada e episódio');
assert.strictEqual(teste.logo,'http://example.com/capa-s.png','capa = a do primeiro episódio que tiver');
assert.deepStrictEqual(temporadas(teste).map(t=>[t.n,t.eps.length]),[[1,2],[2,1]]);
const legend=r.series.find(s=>s.pasta==='LEGENDADOS');
assert.strictEqual(legend.eps.length,1,'maiúsculas não separam a série dentro da pasta, e a outra pasta fica separada');
const semPadrao=r.series.find(s=>s.nome==='Especial Sem Padrão');
assert.deepStrictEqual(semPadrao.eps.map(x=>[x.t,x.e]),[[1,1],[1,2]],'sem padrão: temporada 1, episódio na ordem em que aparece');
assert.ok(r.series.some(s=>s.nome==='Solta'),'extensão de vídeo + S01 E01 vira série mesmo sem /series/');

// ---- processo principal: resumo e páginas
const servidor=require('http').createServer((req,res)=>{res.end(m3u)});
(async()=>{
  await new Promise(ok=>servidor.listen(0,'127.0.0.1',ok));
  const base='http://127.0.0.1:'+servidor.address().port;
  const pasta=fs.mkdtempSync(path.join(os.tmpdir(),'lume-tv-secoes-'));
  const tv=createTv({pasta:()=>pasta,fetch:(u,o)=>fetch(u,o)});
  const lista=await tv.adiciona({nome:'Lista Teste',url:base+'/l.m3u'});
  const id=lista.id;

  const resumo=await tv.resumo(id);
  assert.strictEqual(resumo.aoVivo.total,3);
  assert.strictEqual(resumo.filmes.total,4);
  assert.deepStrictEqual([resumo.series.total,resumo.series.episodios],[5,8]);
  assert.strictEqual(resumo.filmes.pastas.length,3);

  const live=await tv.secao({id,secao:'aoVivo'});
  assert.strictEqual(live.total,3);
  assert.deepStrictEqual(live.itens.map(x=>x.nome),['Canal Teste 1','Canal Teste 2','Canal Teste 3'],'ordem da lista');
  const noticias=await tv.secao({id,secao:'aoVivo',pasta:'Notícias'});
  assert.deepStrictEqual(noticias.itens.map(x=>x.nome),['Canal Teste 1','Canal Teste 3']);
  const acao=await tv.secao({id,secao:'filmes',pasta:'Ação'});
  assert.strictEqual(acao.total,2);
  assert.ok(!(await tv.secao({id,secao:'filmes',pasta:'Notícias'})).total,'pasta de outro tipo não aparece em Filmes');
  const busca=await tv.secao({id,secao:'filmes',busca:'teste b'});
  assert.deepStrictEqual(busca.itens.map(x=>x.nome),['Filme Teste B']);
  assert.strictEqual(busca.itens[0].logo,'http://example.com/capa-b.png');
  const pagina=await tv.secao({id,secao:'filmes',de:1,ate:3});
  assert.strictEqual(pagina.total,4);assert.strictEqual(pagina.itens.length,2,'página pedida');
  const favs=await tv.secao({id,secao:'filmes',chaves:['http://example.com/movie/u/p/2.mkv','http://example.com/u/p/101','http://example.com/movie/u/p/1.mp4']});
  assert.deepStrictEqual(favs.itens.map(x=>x.nome),['Filme Teste B','Filme Teste'],'chaves: vale a ordem dada, e canal não entra em Filmes');
  assert.strictEqual((await tv.secao({id,secao:'filmes',chaves:[]})).total,0);

  const series=await tv.secao({id,secao:'series'});
  assert.strictEqual(series.total,5);
  const st=series.itens.find(x=>x.nome==='Série Teste'&&x.pasta==='Séries');
  assert.deepStrictEqual([st.eps,st.temporadas],[3,2]);
  assert.strictEqual((await tv.secao({id,secao:'series',pasta:'LEGENDADOS'})).total,1);
  assert.strictEqual((await tv.secao({id,secao:'series',busca:'OUTRA'})).total,1,'busca sem diferenciar maiúsculas');
  const porChave=await tv.secao({id,secao:'series',chaves:[st.chave]});
  assert.strictEqual(porChave.itens[0].k,st.k);

  const det=await tv.serie(id,st.k);
  assert.deepStrictEqual(det.temporadas.map(t=>[t.n,t.eps.map(e=>e.e)]),[[1,[1,2]],[2,[1]]]);
  assert.strictEqual(det.temporadas[0].eps[0].url,'http://example.com/series/u/p/11.mp4');
  await assert.rejects(tv.serie(id,999),/não encontrada/);
  await assert.rejects(tv.secao({id,secao:'outra'}),/desconhecida/);

  servidor.close();
  console.log('ok test-tv-secoes-330');
})().catch(e=>{console.error(e);process.exit(1)});
