// 3.2.0 — TV: cadastro, atualização e remoção de listas (tv.js) e o caminho lume-tv:// que busca cada pedaço do canal.
// Servidor local com dados inventados; nada sai do PC.
const assert=require('assert');
const http=require('http');
const os=require('os');
const fs=require('fs');
const path=require('path');
const {createTv}=require(path.join(__dirname,'..','tv.js'));

let listaAtual='#EXTM3U\n#EXTINF:-1 group-title="Teste",Canal Teste 1\nhttp://HOST/live/a/index.m3u8\n#EXTINF:-1 group-title="Teste",Canal Teste 2\nhttp://HOST/canal/2\n';
const video=Buffer.from('0123456789abcdefghijklmnopqrstuvwxyz');
const server=http.createServer((req,res)=>{
  const host='127.0.0.1:'+server.address().port;
  if(req.url==='/lista.m3u'){res.end(listaAtual.replaceAll('HOST',host));return}
  if(req.url==='/vazia.m3u'){res.end('<html>nada aqui</html>'.replace(/./g,'')||'\n');return}
  if(req.url==='/redir'){res.writeHead(302,{Location:'/live/a/index.m3u8?t=1'});res.end();return}
  if(req.url.startsWith('/live/a/index.m3u8')){res.writeHead(200,{'Content-Type':'application/vnd.apple.mpegurl'});res.end('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k.bin"\n#EXTINF:6,\nseg1.ts\n#EXTINF:6,\n/raiz/seg2.ts\n');return}
  if(req.url==='/eco'){res.end(JSON.stringify({ua:req.headers['user-agent'],ref:req.headers.referer||''}));return}
  if(req.url==='/video'){
    const m=/bytes=(\d+)-(\d+)/.exec(req.headers.range||'');
    if(m){const a=+m[1],b=+m[2];res.writeHead(206,{'Content-Range':`bytes ${a}-${b}/${video.length}`,'Content-Length':b-a+1,'Accept-Ranges':'bytes','Content-Type':'video/mp4'});res.end(video.subarray(a,b+1));return}
    res.writeHead(200,{'Content-Type':'video/mp4','Content-Length':video.length});res.end(video);return;
  }
  res.writeHead(404);res.end();
});

(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  const pasta=fs.mkdtempSync(path.join(os.tmpdir(),'lume-tv-'));
  let agora=1_000_000;
  const tv=createTv({pasta:()=>pasta,fetch:(u,o)=>fetch(u,o),agora:()=>agora});

  // cadastro
  await assert.rejects(tv.adiciona({url:'ftp://example.com/lista.m3u'}),/http/,'só http(s)');
  await assert.rejects(tv.adiciona({url:base+'/vazia.m3u'}),/nenhum canal/,'lista sem canal não entra');
  assert.deepStrictEqual(await tv.listas(),[],'nada guardado depois dos erros');
  const lista=await tv.adiciona({nome:'Lista Teste',url:base+'/lista.m3u'});
  assert.strictEqual(lista.total,2);assert.strictEqual(lista.nome,'Lista Teste');
  assert.ok(fs.existsSync(path.join(pasta,lista.id+'.m3u')),'cópia da lista guardada');
  let dados=await tv.canais(lista.id);
  assert.deepStrictEqual(dados.grupos,[{nome:'Teste',total:2}]);

  // lista de mais de 1 dia é atualizada ao abrir
  listaAtual+='#EXTINF:-1 group-title="Novo",Canal Teste 3\nhttp://HOST/canal/3\n';
  agora+=60*1000;dados=await tv.canais(lista.id);
  assert.strictEqual(dados.canais.length,2,'com menos de 1 dia usa a cópia');
  agora+=2*24*60*60*1000;dados=await tv.canais(lista.id);
  assert.strictEqual(dados.canais.length,3,'velha: atualizou sozinha');
  assert.strictEqual((await tv.listas())[0].total,3);

  // sem internet: fica a cópia guardada
  const tvOff=createTv({pasta:()=>pasta,fetch:async()=>{throw new TypeError('fetch failed')},agora:()=>agora+9*24*60*60*1000});
  assert.strictEqual((await tvOff.canais(lista.id)).canais.length,3,'sem internet usa a cópia');

  // lume-tv:// — playlist HLS depois de redirecionar volta com endereços completos
  const pede=(alvo,extra='',headers={})=>tv.responde(new Request('lume-tv://canal/?u='+encodeURIComponent(alvo)+extra,{headers}));
  let res=await pede(base+'/redir');
  assert.strictEqual(res.headers.get('access-control-allow-origin'),'*');
  const corpo=await res.text();
  assert.ok(corpo.includes(base+'/live/a/seg1.ts'),'pedaço relativo ao endereço final');
  assert.ok(corpo.includes(base+'/raiz/seg2.ts'));
  assert.ok(corpo.includes('URI="'+base+'/live/a/k.bin"'));

  // User-Agent e Referer da lista
  res=await pede(base+'/eco','&ua='+encodeURIComponent('TesteUA/1.0')+'&r='+encodeURIComponent('https://example.com/'));
  assert.deepStrictEqual(await res.json(),{ua:'TesteUA/1.0',ref:'https://example.com/'});
  res=await pede(base+'/eco');
  assert.match((await res.json()).ua,/VLC/,'sem UA na lista usa o de tocador conhecido');

  // pedaço do vídeo (Range) passa direto
  res=await pede(base+'/video','',{range:'bytes=10-19'});
  assert.strictEqual(res.status,206);
  assert.strictEqual(res.headers.get('content-range'),'bytes 10-19/36');
  assert.strictEqual(Buffer.from(await res.arrayBuffer()).toString(),'abcdefghij');

  // pergunta prévia do navegador (Range e outros cabeçalhos) é respondida aqui mesmo
  res=await tv.responde(new Request('lume-tv://canal/?u='+encodeURIComponent(base+'/video'),{method:'OPTIONS'}));
  assert.strictEqual(res.status,204);assert.strictEqual(res.headers.get('access-control-allow-headers'),'*');

  // endereço que não é http não passa
  res=await tv.responde(new Request('lume-tv://canal/?u='+encodeURIComponent('file:///C:/Windows/win.ini')));
  assert.strictEqual(res.status,400,'não lê arquivo do PC');

  // remover apaga a cópia
  await tv.remove(lista.id);
  assert.deepStrictEqual(await tv.listas(),[]);
  assert.ok(!fs.existsSync(path.join(pasta,lista.id+'.m3u')),'cópia apagada');

  server.close();fs.rmSync(pasta,{recursive:true,force:true});
  console.log('test-tv-listas-320: ok');
})().catch(error=>{console.error(error);process.exit(1)});
