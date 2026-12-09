// 3.1.4: o PRÓPRIO link da lista responde 410 (sem redirecionar). O Lume consulta de novo as listas de onde o item veio,
// acha o mesmo item (código, nome exato ou URL antiga), troca só a URL e retoma do .part com Range.
// Roda o downloader.js e o link-lista.js reais, sem Electron, com servidor http local e listas inventadas.
// Uso: node test/test-link-lista-314.js [caminho-do-downloader.js]  (o caminho serve para testar o código antigo)
const http=require('http'),fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert');
const {createDownloader}=require(path.resolve(process.argv[2]||path.join(__dirname,'..','downloader.js')));
const {createRenovador,renovaPode,acharNaLista,extrairEntradas}=require('../link-lista');

const conteudo=Buffer.alloc(300000,7);Buffer.from('7f434e54','hex').copy(conteudo);   // assinatura de PKG
const PARCIAL=100000;
let fase='antes';          // a lista só traz o link novo depois de o velho dar 410
const log=[],pedidos=[],consultas=[];
const srv=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://x');
  if(u.pathname==='/velho/jogo-teste.pkg'){pedidos.push('velho:'+(req.headers.range||'-'));res.writeHead(410);return res.end('acabou')}
  if(u.pathname==='/novo/jogo-teste.pkg'){
    pedidos.push('novo:'+(req.headers.range||'-'));
    const m=/bytes=(\d+)-/.exec(req.headers.range||'');const ini=m?Number(m[1]):0;const corpo=conteudo.subarray(ini);
    res.writeHead(m?206:200,{'Content-Length':corpo.length,...(m?{'Content-Range':`bytes ${ini}-${conteudo.length-1}/${conteudo.length}`}:{})});
    return res.end(corpo);
  }
  if(u.pathname==='/lista.json'){
    consultas.push(fase);
    const base='http://127.0.0.1:'+srv.address().port;
    // pré-consulta: a lista ainda traz o link velho; depois do 410, o novo
    const link=fase==='antes'?base+'/velho/jogo-teste.pkg':base+'/novo/jogo-teste.pkg';
    res.writeHead(200,{'Content-Type':'application/json'});
    return res.end(JSON.stringify({DATA:{[link]:{name:'Jogo Teste',title_id:'CUSA90001',region:'USA'}}}));
  }
  res.writeHead(404);res.end();
});

const pkg=(url,codigo='CUSA90001')=>({codigo,nome:'Jogo Teste',arquivo:'jogo-teste.pkg',tipo:'game',urlVelha:url});
const ent=(codigo,nome,links,tipo='game',arquivo='')=>({codigo,nome,arquivo,tipo,versao:'',links});

async function principal(base){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-lista-314-'));
  try{
    // 1) link velho 410, lista nova traz o link novo: troca a URL, mantém o .part e retoma com Range
    const alvoArq=path.join(dir,'jogo-teste.pkg');
    fs.writeFileSync(alvoArq+'.part',conteudo.subarray(0,PARCIAL));
    fs.writeFileSync(alvoArq+'.part.json',JSON.stringify({url:base+'/velho/jogo-teste.pkg',total:conteudo.length}));
    const mensagens=[];const trocas=[];
    const renovador=createRenovador({listas:()=>[{id:base+'/lista.json',rotulo:'lista-inventada',ler:async()=>(await fetch(base+'/lista.json')).json()}],log:m=>mensagens.push(m),ttl:0});
    const alvo={codigo:'CUSA90001',nome:'Jogo Teste',arquivo:'jogo-teste.pkg',tipo:'game',fontes:[]};
    const urlVelha=base+'/velho/jogo-teste.pkg';
    const progressos=[];
    const d2=createDownloader({fetchFor:()=>fetch,publicHttps:u=>u,retryDelays:[10],renovarLink:a=>renovador.renovar(a)});
    // a pré-consulta (fase 'antes') acha só o link velho (igual ao da fila): nada muda; o 410 muda a fase
    const origFetch=global.fetch;
    global.fetch=async(url,init)=>{const r=await origFetch(url,init);if(String(url).endsWith('/velho/jogo-teste.pkg'))fase='depois';return r};
    try{await d2.download(urlVelha,alvoArq,'pc','jogo-teste.pkg','job1',undefined,{titleId:'CUSA90001',alvo,onUrl:u=>{trocas.push(u);progressos.push(JSON.parse(fs.readFileSync(alvoArq+'.part.json','utf8')).url)}})}
    finally{global.fetch=origFetch}
    assert.ok(fs.readFileSync(alvoArq).equals(conteudo),'arquivo final diferente do original');
    assert.ok(pedidos.some(p=>p==='novo:bytes='+PARCIAL+'-'),'devia retomar o parcial com Range no link novo: '+pedidos.join(' '));
    assert.deepStrictEqual(trocas,[base+'/novo/jogo-teste.pkg'],'a fila devia ser avisada da URL nova');
    assert.ok(mensagens.some(m=>/achado na lista lista-inventada/.test(m)&&/127\.0\.0\.1/.test(m)&&/HTTP 410/.test(m)),'log da renovação: '+mensagens.join(' | '));
    assert.ok(fs.existsSync(alvoArq)&&!fs.existsSync(alvoArq+'.part'),'o .part devia virar o arquivo final');
    assert.deepStrictEqual(progressos,[base+'/novo/jogo-teste.pkg'],'o .part.json devia ganhar a URL nova');
    console.log('ok: link da lista com 410 é renovado pela lista nova e o download retoma do parcial e termina');

    // 2) item não achado: mantém a mensagem atual (HTTP 410, parcial preservado) e registra no log
    const dir2=fs.mkdtempSync(path.join(os.tmpdir(),'lume-lista-314b-'));
    try{
      const arq=path.join(dir2,'jogo-teste.pkg');fs.writeFileSync(arq+'.part',conteudo.subarray(0,PARCIAL));
      const msgs=[];
      const outra=createRenovador({listas:()=>[{id:'x',rotulo:'outra',ler:async()=>({DATA:{'https://example.com/outro.pkg':{name:'Outro Jogo',title_id:'CUSA90002'}}})}],log:m=>msgs.push(m),ttl:0});
      const d3=createDownloader({fetchFor:()=>fetch,publicHttps:u=>u,retryDelays:[10],renovarLink:a=>outra.renovar(a)});
      let erro='';
      try{await d3.download(urlVelha,arq,'pc','jogo-teste.pkg','job2',undefined,{alvo})}catch(e){erro=e.message}
      assert.ok(/HTTP 410/.test(erro)&&/parcial foi preservado/.test(erro),'a mensagem atual devia ficar: '+erro);
      assert.ok(fs.existsSync(arq+'.part'),'o parcial devia ficar');
      assert.ok(msgs.some(m=>/não achado nas listas \(HTTP 410 antes\)/.test(m)),'log: '+msgs.join('|'));
      console.log('ok: item não achado mantém a mensagem atual e o parcial');
    }finally{fs.rmSync(dir2,{recursive:true,force:true})}
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
}

async function regras(){
  const velha='https://example.com/velho/jogo-teste.pkg';
  // magnet, .torrent, link Fast e não-http nunca são renovados nem escolhidos como link novo
  assert.strictEqual(renovaPode('magnet:?xt=urn:btih:'+'0'.repeat(40)),false);
  assert.strictEqual(renovaPode('https://example.com/a.torrent?x=1'),false);
  assert.strictEqual(renovaPode('https://gs2.ww.prod.dl.playstation.net/a.pkg'),false);
  assert.strictEqual(renovaPode('ftp://example.com/a.pkg'),false);
  assert.strictEqual(renovaPode('https://example.com/a.pkg'),true);
  const msgs=[];
  const um=lista=>createRenovador({listas:()=>lista.map((j,i)=>({id:'l'+i,rotulo:'lista'+i,ler:async()=>j})),log:m=>msgs.push(m),ttl:0});
  const alvo={codigo:'CUSA90001',nome:'Jogo Teste',arquivo:'jogo-teste.pkg',tipo:'game'};
  let r=await um([{DATA:{['magnet:?xt=urn:btih:'+'0'.repeat(40)]:{name:'Jogo Teste',title_id:'CUSA90001'}}}]).renovar({url:velha,alvo,status:410});
  assert.strictEqual(r,null,'magnet na lista não vale como link novo');
  r=await um([{DATA:{'https://gs2.ww.prod.dl.playstation.net/x/jogo-teste.pkg':{name:'Jogo Teste',title_id:'CUSA90001'}}}]).renovar({url:velha,alvo,status:410});
  assert.strictEqual(r,null,'link Fast na lista não vale como link novo');
  r=await um([{DATA:{}}]).renovar({url:'magnet:?xt=urn:btih:'+'0'.repeat(40),alvo,status:410});
  assert.strictEqual(r,null,'magnet na fila nunca é renovado');
  r=await um([{DATA:{}}]).renovar({url:'https://gs2.ww.prod.dl.playstation.net/old.pkg',alvo,status:403});
  assert.strictEqual(r,null,'link Fast na fila nunca é renovado');
  console.log('ok: magnet, .torrent, Fast e não-http são ignorados');

  // jogo, DLC, atualização e ROM (um item de cada, mesmo código nos três de PS4)
  const lista={itens:[
    {codigo:'CUSA90001',nome:'Jogo Teste',tipo:'jogo',link:'https://example.com/novo/jogo.pkg',arquivo:'jogo-teste.pkg'},
    {codigo:'CUSA90001',nome:'Jogo Teste DLC',tipo:'dlc',link:'https://example.com/novo/dlc.pkg',arquivo:'dlc.pkg'},
    {codigo:'CUSA90001',nome:'Jogo Teste Update',tipo:'atualizacao',link:'https://example.com/novo/update.pkg',arquivo:'update.pkg'},
    {codigo:'',nome:'Rom Teste (USA)',tipo:'jogo',loja:'roms',link:'https://example.com/novo/rom-usa.zip',arquivo:'Rom Teste (USA).zip'},
    {codigo:'',nome:'Rom Teste (Europe)',tipo:'jogo',loja:'roms',link:'https://example.com/novo/rom-eur.zip',arquivo:'Rom Teste (Europe).zip'},
  ]};
  const busca=(a)=>um([lista]).renovar({url:velha,alvo:a,status:410}).then(x=>x&&x.url);
  assert.strictEqual(await busca({...alvo,tipo:'game',arquivo:'jogo-teste.pkg'}),'https://example.com/novo/jogo.pkg');
  assert.strictEqual(await busca({...alvo,tipo:'dlc',arquivo:'dlc.pkg'}),'https://example.com/novo/dlc.pkg');
  assert.strictEqual(await busca({...alvo,tipo:'update',arquivo:'update.pkg'}),'https://example.com/novo/update.pkg');
  assert.strictEqual(await busca({codigo:'',nome:'Rom Teste (USA)',arquivo:'Rom Teste (USA).zip',tipo:'rom'}),'https://example.com/novo/rom-usa.zip');
  // nunca outra região: nome diferente na região não casa
  assert.strictEqual(await busca({codigo:'',nome:'Rom Teste (Japan)',arquivo:'Rom Teste (Japan).zip',tipo:'rom'}),null,'não pode pegar outra região');
  // sem código e sem arquivo igual: vale o nome exato do item
  assert.strictEqual(await busca({codigo:'',nome:'Rom Teste (Europe)',arquivo:'outro-nome.zip',tipo:'rom'}),'https://example.com/novo/rom-eur.zip');
  console.log('ok: jogo, DLC, atualização e ROM acham o item certo');

  // por último, pela URL antiga (mesmo caminho, outro host/token)
  r=await um([{DATA:{'https://cdn2.example.com/velho/jogo-teste.pkg?t=2':{name:'Sem Relacao'}}}]).renovar({url:'https://cdn1.example.com/velho/jogo-teste.pkg?t=1',alvo:{codigo:'',nome:'Nome Que Mudou',arquivo:'x.pkg',tipo:'game'},status:403});
  assert.strictEqual(r&&r.url,'https://cdn2.example.com/velho/jogo-teste.pkg?t=2');
  console.log('ok: por último, acha pela URL antiga');

  // duas fontes para o mesmo código: vale a que tem URL diferente da velha
  const iguala={DATA:{[velha]:{name:'Jogo Teste',title_id:'CUSA90001'}}};
  const nova={DATA:{'https://example.com/novo/jogo-teste.pkg':{name:'Jogo Teste',title_id:'CUSA90001'}}};
  r=await um([iguala,nova]).renovar({url:velha,alvo,status:410});
  assert.strictEqual(r&&r.url,'https://example.com/novo/jogo-teste.pkg');
  assert.ok(msgs.some(m=>/achado na lista lista1/.test(m)),'devia registrar a lista que achou');
  r=await um([iguala]).renovar({url:velha,alvo,status:410});
  assert.strictEqual(r,null,'só a URL velha: nada a trocar');
  console.log('ok: duas fontes para o mesmo código, vale a de URL diferente da velha');

  // lista fora do ar não derruba: segue para a próxima
  r=await createRenovador({listas:()=>[{id:'a',ler:async()=>{throw new Error('fora')}},{id:'b',rotulo:'b',ler:async()=>nova}],log:()=>{},ttl:0}).renovar({url:velha,alvo,status:404});
  assert.strictEqual(r&&r.url,'https://example.com/novo/jogo-teste.pkg');
  void acharNaLista;void extrairEntradas;void pkg;void ent;
}

srv.listen(0,'127.0.0.1',async()=>{
  try{
    await regras();
    await principal('http://127.0.0.1:'+srv.address().port);
  }catch(e){console.error('FALHOU:',e.message);process.exitCode=1}
  finally{srv.close()}
});
