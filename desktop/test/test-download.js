// Teste real do downloader.js no PC (sem PS4). Uso:  node test/test-download.js [pasta-de-saida]
// Baixa o homebrew PS4Vibe (AZIF00001) de verdade e simula quedas no meio do download.
const fs=require('fs');
const path=require('path');
const os=require('os');
const crypto=require('crypto');
const {createDownloader,pkgZoneUrl}=require('../downloader');
const {publicHttps}=require('../app/catalog-json');
const feeds=require('../app/default-sources');

const TITLE_ID=process.env.TITLE_ID||'AZIF00001';
const out=process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-homebrew-test-'));
fs.mkdirSync(out,{recursive:true});
const results=[];
const log=(...args)=>console.log(...args);
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const head=file=>{const fd=fs.openSync(file,'r');const b=Buffer.alloc(4);fs.readSync(fd,b,0,4,0);fs.closeSync(fd);return b.toString('hex')};

// Resposta "falsa" que repassa a real, mas corta ou congela o corpo depois de N bytes.
function sabotage(response,{dropAfter,stallAfter}){
  const reader=response.body.getReader();
  let sent=0;
  const body=new ReadableStream({
    async pull(controller){
      if(stallAfter!==undefined&&sent>=stallAfter){await new Promise(()=>{});}
      const {value,done}=await reader.read();
      if(done)return controller.close();
      let chunk=value;
      const limit=dropAfter??stallAfter;
      if(limit!==undefined&&sent+chunk.length>limit)chunk=chunk.subarray(0,Math.max(0,limit-sent));
      sent+=chunk.length;
      if(chunk.length)controller.enqueue(chunk);
      if(dropAfter!==undefined&&sent>=dropAfter){
        reader.cancel().catch(()=>{});
        const error=new Error('read ECONNRESET');error.code='ECONNRESET';
        controller.error(error);
      }
    },
    cancel(){return reader.cancel().catch(()=>{})}
  });
  return {status:response.status,ok:response.ok,url:response.url,headers:response.headers,body};
}

function makeDownloader({plan=[],stripRange=false,retryDelays=[200,300,400,500,600],stallMs=60000}={}){
  const requests=[],events=[];
  let call=0;
  const fetchFor=()=>async(url,init)=>{
    const headers={...(init.headers||{})};
    if(stripRange)delete headers.Range;
    const index=call++;
    requests.push({url,range:headers.Range||null});
    const response=await fetch(url,{...init,headers});
    requests[requests.length-1].status=response.status;
    const step=plan[index];
    return step&&response.ok?sabotage(response,step):response;
  };
  const send=(_channel,data)=>events.push(data);
  return {downloader:createDownloader({fetchFor,send,publicHttps,retryDelays,stallMs}),requests,events};
}

async function check(name,fn){
  const started=Date.now();
  try{const detail=await fn();results.push({name,ok:true,detail,seconds:(Date.now()-started)/1000});log('OK   ',name,detail||'')}
  catch(error){results.push({name,ok:false,detail:error.message});log('FALHA',name,error.message)}
}
const assert=(cond,msg)=>{if(!cond)throw new Error(msg)};

(async()=>{
  log('Pasta de teste:',out);
  // 1) Encontrar o item no feed de homebrew.
  const feed=await (await fetch(feeds.homebrew)).json();
  const [feedUrl,entry]=Object.entries(feed.DATA).find(([,value])=>String(value.title_id).toUpperCase()===TITLE_ID)||[];
  if(!feedUrl)throw new Error(TITLE_ID+' não está no feed de homebrew.');
  log('Feed:',entry.name,TITLE_ID,'tamanho no feed',entry.size,'link',feedUrl);
  const direct=pkgZoneUrl(TITLE_ID);
  let reference,size;

  await check('A. Download direto do pkg-zone',async()=>{
    const {downloader}=makeDownloader();
    const file=path.join(out,'A-direto.pkg');
    await downloader.download(direct,file,'test','x.pkg','A',undefined,{});
    size=fs.statSync(file).size;reference=sha(file);
    assert(head(file)==='7f434e54','assinatura '+head(file));
    assert(!fs.existsSync(file+'.part'),'.part ficou para trás');
    return {bytes:size,inicio:head(file),sha256:reference.slice(0,16)+'…'};
  });

  await check('B. Link do feed (akirabox) cai para pkg-zone',async()=>{
    // O menor homebrew do feed cujo link é do akirabox.
    const [akiraUrl,akira]=Object.entries(feed.DATA).filter(([url])=>/akirabox/i.test(url))
      .sort((a,b)=>Number(a[1].size)-Number(b[1].size))[0];
    const {downloader,requests,events}=makeDownloader();
    const file=path.join(out,'B-feed-'+akira.title_id+'.pkg');
    await downloader.download(akiraUrl,file,'test','x.pkg','B',undefined,{titleId:akira.title_id});
    assert(head(file)==='7f434e54','assinatura '+head(file));
    const last=events.filter(e=>e.total).at(-1);
    assert(last&&fs.statSync(file).size===last.total,'tamanho diferente do esperado');
    const first=requests[0];
    assert(events.some(e=>/pkg-zone/.test(e.note||'')),'interface não foi avisada do servidor alternativo');
    return {item:akira.name+' '+akira.title_id,bytes:fs.statSync(file).size,primeiroServidor:new URL(first.url).hostname+' HTTP '+first.status,depois:requests.slice(1).map(r=>new URL(r.url).hostname+' HTTP '+r.status).join(', ')};
  });

  await check('C. Queda (ECONNRESET) no meio e retomada com Range',async()=>{
    const cut=Math.floor(size*0.4);
    const {downloader,requests,events}=makeDownloader({plan:[{dropAfter:cut}]});
    const file=path.join(out,'C-queda.pkg');
    await downloader.download(direct,file,'test','x.pkg','C',undefined,{});
    assert(sha(file)===reference,'conteúdo diferente');
    // Retoma do que de fato foi gravado no .part (pode ser um pouco antes do corte).
    const offset=Number(/bytes=(\d+)-/.exec(requests[1]?.range||'')?.[1]);
    assert(offset>0&&offset<=cut&&requests[1].status===206,'segunda requisição não retomou: '+JSON.stringify(requests[1]));
    const retry=events.find(e=>e.retry);
    assert(retry&&retry.message==='Tentando de novo (1)…','mensagem de nova tentativa ausente');
    return {cortadoEm:cut,gravadoAntesDaQueda:offset,segundaRequisicao:requests[1].range+' → HTTP '+requests[1].status,mensagem:retry.message};
  });

  await check('D. Queda silenciosa (sem dados) detectada e retomada',async()=>{
    const cut=Math.floor(size*0.3);
    const {downloader,requests}=makeDownloader({plan:[{stallAfter:cut}],stallMs:3000});
    const file=path.join(out,'D-parado.pkg');
    await downloader.download(direct,file,'test','x.pkg','D',undefined,{});
    assert(sha(file)===reference,'conteúdo diferente');
    assert(requests[1]?.range===`bytes=${cut}-`,'não retomou do ponto: '+JSON.stringify(requests[1]));
    return {paradoEm:cut,retomada:requests[1].range,limiteTeste:'3 s (no app: 60 s)'};
  });

  await check('E. Servidor ignora Range: preserva o parcial e descarta o prefixo',async()=>{
    const cut=Math.floor(size*0.5);
    const {downloader,requests}=makeDownloader({plan:[{dropAfter:cut}],stripRange:true});
    const file=path.join(out,'E-sem-range.pkg');
    await downloader.download(direct,file,'test','x.pkg','E',undefined,{});
    assert(sha(file)===reference,'conteúdo diferente');
    assert(requests.length>=2&&requests.at(-1).status===200,'não aceitou a resposta completa: '+JSON.stringify(requests));
    assert(!requests.at(-1).range,'a segunda requisição não deveria exigir Range: '+JSON.stringify(requests.at(-1)));
    return {requisicoes:requests.map(r=>'HTTP '+r.status+(r.range?' '+r.range:'')).join(', '),parcialPreservado:true};
  });

  await check('F. Pausar/cancelar não dispara nova tentativa e mantém o .part',async()=>{
    const cut=Math.floor(size*0.25);
    const {downloader,requests}=makeDownloader({plan:[{dropAfter:cut}],retryDelays:[5000,5000,5000,5000,5000]});
    const file=path.join(out,'F-pausa.pkg');
    const controller=new AbortController();
    const pending=downloader.download(direct,file,'test','x.pkg','F',controller.signal,{});
    setTimeout(()=>controller.abort(),1500); // durante a espera de 5 s antes da nova tentativa
    let aborted=false;
    try{await pending}catch(error){aborted=/abort/i.test(error.name+error.message)}
    await new Promise(r=>setTimeout(r,6000));
    assert(aborted,'download não foi interrompido');
    assert(requests.length===1,'fez nova tentativa depois de pausar: '+requests.length);
    const part=fs.statSync(file+'.part').size;
    assert(part===cut,'.part com '+part+' bytes');
    // Continuar depois: deve retomar do .part.
    const again=makeDownloader();
    await again.downloader.download(direct,file,'test','x.pkg','F2',undefined,{});
    assert(sha(file)===reference,'conteúdo diferente após continuar');
    assert(again.requests[0].range===`bytes=${cut}-`,'não retomou ao continuar');
    return {parcialMantido:part,continuouCom:again.requests[0].range};
  });

  await check('G. Tamanho final conferido (corpo curto vira nova tentativa)',async()=>{
    // Corta o corpo sem erro (como um fim de stream antes do content-length).
    const cut=Math.floor(size*0.6);
    const fetchFor=()=>{let n=0;return async(url,init)=>{const r=await fetch(url,init);if(n++)return r;
      const reader=r.body.getReader();let sent=0;
      const body=new ReadableStream({async pull(c){const {value,done}=await reader.read();if(done||sent>=cut){reader.cancel().catch(()=>{});return c.close()}
        const chunk=value.subarray(0,Math.min(value.length,cut-sent));sent+=chunk.length;c.enqueue(chunk)}});
      return {status:r.status,ok:r.ok,url:r.url,headers:r.headers,body}}};
    const events=[];
    const downloader=createDownloader({fetchFor:()=>fetchFor.cached||(fetchFor.cached=fetchFor()),send:(_c,d)=>events.push(d),publicHttps,retryDelays:[200,200,200,200,200]});
    const file=path.join(out,'G-curto.pkg');
    await downloader.download(direct,file,'test','x.pkg','G',undefined,{});
    assert(sha(file)===reference,'conteúdo diferente');
    const retry=events.find(e=>e.retry);
    assert(retry&&/antes do fim/.test(retry.retry.reason),'não detectou corpo curto');
    return {motivo:retry.retry.reason};
  });

  fs.writeFileSync(path.join(out,'resultado.json'),JSON.stringify({titleId:TITLE_ID,feedUrl,size,sha256:reference,results},null,2));
  const failed=results.filter(r=>!r.ok).length;
  log(failed?failed+' teste(s) falharam.':'Todos os testes passaram.');
  process.exit(failed?1:0);
})().catch(error=>{console.error(error);process.exit(1)});
