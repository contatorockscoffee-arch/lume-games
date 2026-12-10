// 3.1.7: no PC, o Archive baixa pela rede do Chromium (session.fetch do Electron). Quando a conexão cai no
// meio, o erro vem só como texto "net::ERR_..." (sem código), e o Lume não reconhecia como queda: o download
// grande parava com erro em X% em vez de continuar do .part. Aqui o corpo é cortado com esses erros e o
// download tem de terminar, retomando com Range. Roda o downloader.js real, sem Electron. Dados inventados.
// Uso: node test/test-queda-archive-317.js [caminho-do-downloader.js]  (o caminho serve para testar o código antigo)
const http=require('http'),fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert');
const {createDownloader}=require(path.resolve(process.argv[2]||path.join(__dirname,'..','downloader.js')));
const conteudo=Buffer.alloc(400000);for(let i=0;i<conteudo.length;i++)conteudo[i]=(i*31)&255;
const ranges=[];
const srv=http.createServer((req,res)=>{
  let ini=0;const m=/bytes=(\d+)-/.exec(req.headers.range||'');if(m)ini=Number(m[1]);
  ranges.push(req.headers.range||'-');
  const corpo=conteudo.subarray(ini);
  res.writeHead(m?206:200,{'Content-Length':corpo.length,...(m?{'Content-Range':`bytes ${ini}-${conteudo.length-1}/${conteudo.length}`}:{})});
  res.end(corpo);
});
// Erros como o Chromium entrega no meio do corpo (só a mensagem, sem .code).
const quedas=['net::ERR_CONNECTION_RESET','net::ERR_HTTP2_PROTOCOL_ERROR','net::ERR_CONTENT_LENGTH_MISMATCH','net::ERR_TIMED_OUT'];
function corta(response,depois,mensagem){
  const reader=response.body.getReader();let enviado=0;
  const body=new ReadableStream({
    async pull(c){
      // a queda vem na leitura seguinte, depois de os bytes anteriores já terem sido entregues
      // (espera um pouco, como numa rede de verdade, para os bytes chegarem ao disco antes da queda)
      if(enviado>=depois){await new Promise(r=>setTimeout(r,300));reader.cancel().catch(()=>{});return c.error(new TypeError(mensagem))}
      const {value,done}=await reader.read();
      if(done)return c.close();
      const pedaco=value.subarray(0,Math.max(0,Math.min(value.length,depois-enviado)));
      enviado+=pedaco.length;if(pedaco.length)c.enqueue(pedaco);
    },
    cancel(){return reader.cancel().catch(()=>{})}
  });
  return {status:response.status,ok:response.ok,url:response.url,headers:response.headers,body};
}
srv.listen(0,'127.0.0.1',async()=>{
  const base='http://127.0.0.1:'+srv.address().port;
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-317-'));
  let n=0;
  const fetchFor=()=>async(url,init)=>{
    const i=n++;
    // a 1ª tentativa nem conecta (rede fora), as seguintes caem no meio do corpo
    if(i===0)throw new TypeError('net::ERR_INTERNET_DISCONNECTED');
    const r=await fetch(url,init);
    return i<=quedas.length?corta(r,60000,quedas[i-1]):r;
  };
  const d=createDownloader({fetchFor,publicHttps:u=>u,retryDelays:[10]});
  try{
    await d.download(base+'/jogo-teste-grande.bin',path.join(dir,'jogo-teste-grande.bin'),'pc','jogo-teste-grande.bin','job1',undefined);
    assert.ok(fs.readFileSync(path.join(dir,'jogo-teste-grande.bin')).equals(conteudo),'arquivo final diferente do original');
    assert.ok(ranges.some(r=>/bytes=\d+-/.test(r)),'devia retomar com Range do parcial: '+ranges.join(' '));
    console.log('ok: quedas net::ERR_* do Chromium viram nova tentativa e o download termina ('+ranges.join(', ')+')');
  }catch(e){console.error('FALHOU:',e.message);process.exitCode=1}
  finally{srv.close();fs.rmSync(dir,{recursive:true,force:true})}
});
