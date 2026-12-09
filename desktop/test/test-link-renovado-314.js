// 3.1.4: endereço final temporário vencido (HTTP 410/403/404 depois de um redirecionamento).
// O link da lista redireciona para /arquivo?t=N. O Lume deve pedir o link ORIGINAL de novo (que gera token novo)
// e retomar do .part com Range. Roda o downloader.js real, sem Electron. Dados inventados.
// Uso: node test/test-link-renovado-314.js [caminho-do-downloader.js]  (o caminho serve para testar o código antigo)
const http=require('http'),fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert');
const {createDownloader}=require(path.resolve(process.argv[2]||path.join(__dirname,'..','downloader.js')));
const conteudo=Buffer.alloc(300000,7);
let token=0,pedidosOriginal=0,cortou=false;const log=[],vencidos=new Set();
const srv=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://x');
  if(u.pathname==='/lista/jogo-teste.bin'){
    pedidosOriginal++;token++;
    // o 2º redirecionamento (o da retomada) já nasce vencido, como um endereço temporário que expirou
    if(token===2)vencidos.add(token);
    res.writeHead(302,{Location:'/arquivo?t='+token});return res.end();
  }
  if(u.pathname==='/arquivo'){
    const t=Number(u.searchParams.get('t'));log.push(t+':'+(req.headers.range||'-'));
    if(vencidos.has(t)){res.writeHead(410);return res.end('vencido')}
    let ini=0;const m=/bytes=(\d+)-/.exec(req.headers.range||'');if(m)ini=Number(m[1]);
    const corpo=conteudo.subarray(ini);
    res.writeHead(m?206:200,{'Content-Length':corpo.length,...(m?{'Content-Range':`bytes ${ini}-${conteudo.length-1}/${conteudo.length}`}:{})});
    if(!cortou){cortou=true;res.write(corpo.subarray(0,100000));return setTimeout(()=>res.destroy(),100)}  // a conexão cai no meio
    return res.end(corpo);
  }
  res.writeHead(404);res.end();
});
srv.listen(0,'127.0.0.1',async()=>{
  const base='http://127.0.0.1:'+srv.address().port;
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-314-'));
  const d=createDownloader({fetchFor:()=>fetch,publicHttps:u=>u,retryDelays:[10]});
  try{
    await d.download(base+'/lista/jogo-teste.bin',path.join(dir,'jogo-teste.bin'),'pc','jogo-teste.bin','job1',undefined);
    assert.ok(fs.readFileSync(path.join(dir,'jogo-teste.bin')).equals(conteudo),'arquivo final diferente do original');
    assert.ok(pedidosOriginal>=3,'o link original devia ser pedido de novo (pedidos: '+pedidosOriginal+')');
    assert.ok(log.some(l=>/bytes=100000-/.test(l)),'devia retomar com Range do parcial: '+log.join(' '));
    console.log('ok: endereço temporário vencido é renovado pelo link original e o download termina ('+log.join(', ')+')');
  }catch(e){console.error('FALHOU:',e.message);process.exitCode=1}
  finally{srv.close();fs.rmSync(dir,{recursive:true,force:true})}
});
