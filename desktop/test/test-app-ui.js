// Teste de ponta a ponta no app de verdade (Electron), sem PS4.
// Uso:  node test/test-app-ui.js [pasta-de-saida]
// 1. Abre o Lume Homebrew com um perfil descartável.
// 2. Pelo inspetor do processo principal, troca o fetch para derrubar a 1ª conexão em ~40%
//    (simula a internet caindo no meio). Nada disso existe no app; é só o teste.
// 3. Espera as fontes padrão sincronizarem, põe o PS4Vibe (AZIF00001) na fila de downloads,
//    tira prints da tela "Tentando de novo" e do final, e confere o arquivo baixado.
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');

const root=path.join(__dirname,'..');
const out=path.resolve(process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-homebrew-ui-')));
const downloads=path.join(out,'downloads');
const profile=path.join(out,'perfil');
fs.mkdirSync(downloads,{recursive:true});
const TITLE_ID='AZIF00001';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

async function cdp(wsUrl){
  const ws=new WebSocket(wsUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();
  ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.id&&pending.has(msg.id)){pending.get(msg.id)(msg);pending.delete(msg.id)}};
  const call=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>{
    const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,includeCommandLineAPI:true});
    if(r.result?.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,500));
    return r.result?.result?.value;
  };
  return {call,evaluate,close:()=>ws.close()};
}
async function targets(port){
  for(let i=0;i<60;i++){
    try{return await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()}catch{await sleep(500)}
  }
  throw new Error('Porta de depuração '+port+' não respondeu.');
}

(async()=>{
  const electron=require(path.join(root,'node_modules','electron'));
  const child=spawn(electron,['.','--inspect=9339','--remote-debugging-port=9338'],{
    cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:profile},stdio:'ignore'
  });
  const report={};
  try{
    const main=await cdp((await targets(9339))[0].webSocketDebuggerUrl);
    // Derruba a primeira resposta do pkg-zone em ~40% (ECONNRESET), as seguintes passam normais.
    await main.evaluate(`(()=>{
      const real=globalThis.fetch;let dropped=false;globalThis.__lumeTestRequests=[];
      globalThis.fetch=async(url,init={})=>{
        const r=await real(url,init);
        globalThis.__lumeTestRequests.push({url:String(url),range:init.headers?.Range||null,status:r.status});
        if(dropped||!/pkg-zone/.test(String(url))||!r.ok)return r;
        dropped=true;
        const limit=Math.floor((Number(r.headers.get('content-length'))||6000000)*0.4);
        const reader=r.body.getReader();let sent=0;
        const body=new ReadableStream({async pull(c){
          await new Promise(res=>setTimeout(res,15)); // deixa a barra andar na tela
          const {value,done}=await reader.read();if(done)return c.close();
          const chunk=value.subarray(0,Math.max(0,Math.min(value.length,limit-sent)));sent+=chunk.length;if(chunk.length)c.enqueue(chunk);
          if(sent>=limit){reader.cancel().catch(()=>{});const e=new Error('read ECONNRESET');e.code='ECONNRESET';c.error(e)}
        }});
        return {status:r.status,ok:r.ok,url:r.url,headers:r.headers,body};
      };
      return true;})()`);

    const pages=(await targets(9338)).filter(t=>t.type==='page');
    const page=await cdp(pages[0].webSocketDebuggerUrl);
    await page.call('Page.enable');
    const shot=async name=>{const r=await page.call('Page.captureScreenshot',{format:'png'});const file=path.join(out,name);fs.writeFileSync(file,Buffer.from(r.result.data,'base64'));return file};
    for(let i=0;i<60;i++){
      if(await page.evaluate("document.readyState==='complete'&&typeof enqueueDesktopDownload==='function'&&!!globalThis.defaultCatalogFeeds").catch(()=>false))break;
      await sleep(500);
    }
    report.titulo=await page.evaluate('document.title');
    report.fontesPadrao=await page.evaluate('Object.keys(globalThis.defaultCatalogFeeds)');

    // Espera as fontes padrão carregarem o PS4Vibe.
    let found=false;
    for(let i=0;i<120&&!found;i++){
      found=await page.evaluate(`state.items.some(i=>i.serial==='${TITLE_ID}')`);
      if(!found)await sleep(1000);
    }
    if(!found)throw new Error('O catálogo não carregou '+TITLE_ID);
    report.itensNoCatalogo=await page.evaluate('state.items.length');
    report.print1=await shot('1-catalogo.png');

    await page.evaluate(`localStorage.setItem('meu-acervo-settings',JSON.stringify({...JSON.parse(localStorage.getItem('meu-acervo-settings')||'{}'),downloadDirectory:${JSON.stringify(downloads)}}));
      const item=state.items.find(i=>i.serial==='${TITLE_ID}');
      enqueueDesktopDownload(item,item.files.find(f=>/\\.pkg$/i.test(f.name)));
      showDownloads(true);true`);

    // Captura a mensagem de nova tentativa enquanto ela está na tela.
    const seen=new Set();let retryShot=null,finalJob=null;
    for(let i=0;i<240;i++){
      const job=await page.evaluate(`(()=>{const j=desktopQueue.at(-1);return j&&{status:j.status,message:j.message,done:j.done,total:j.total}})()`);
      if(job?.message)seen.add(job.message);
      if(!retryShot&&/Tentando de novo/.test(job?.message||'')){await sleep(300);retryShot=await shot('2-tentando-de-novo.png')}
      if(job&&['done','error','canceled'].includes(job.status)){finalJob=job;break}
      await sleep(250);
    }
    report.print2=retryShot;
    report.mensagensVistas=[...seen];
    report.job=finalJob;
    await page.evaluate('setDownloadTab&&setDownloadTab("history");true').catch(()=>{});
    await sleep(500);
    report.print3=await shot('3-final.png');
    report.requisicoes=await main.evaluate('globalThis.__lumeTestRequests');
    const files=fs.readdirSync(downloads);
    report.arquivos=files.map(name=>{
      const file=path.join(downloads,name);const fd=fs.openSync(file,'r');const b=Buffer.alloc(4);fs.readSync(fd,b,0,4,0);fs.closeSync(fd);
      return {name,bytes:fs.statSync(file).size,inicio:b.toString('hex')};
    });
    page.close();main.close();
  }finally{
    child.kill();
  }
  fs.writeFileSync(path.join(out,'resultado-ui.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
  const ok=report.job?.status==='done'&&report.arquivos.some(f=>f.inicio==='7f434e54'&&f.bytes===6619136)&&report.print2;
  console.log(ok?'TESTE DA INTERFACE OK':'TESTE DA INTERFACE FALHOU');
  process.exit(ok?0:1);
})().catch(error=>{console.error(error);process.exit(1)});
