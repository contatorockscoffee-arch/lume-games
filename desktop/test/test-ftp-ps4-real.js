// Aba FTP contra um PS4 de verdade, SÓ LEITURA (não envia, não apaga, não renomeia nada no console).
// Uso: set LUME_PS4_IP=192.168.x.x && node test/test-ftp-ps4-real.js [pasta-de-saida]
// LUME_APP_EXE=<Lume-Homebrew...exe> testa o app empacotado em vez do código.
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const root=path.join(__dirname,'..');
const out=path.resolve(process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-ftp-real-')));
const IP=process.env.LUME_PS4_IP,PORT=9366;
if(!IP){console.log('Defina LUME_PS4_IP.');process.exit(2)}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let failures=0;const report=[];
const step=(name,ok,detail)=>{if(!ok)failures++;report.push({name,ok,detail});console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail):'')};
async function cdp(wsUrl){
  const ws=new WebSocket(wsUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();
  ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.id&&pending.has(msg.id)){pending.get(msg.id)(msg);pending.delete(msg.id)}};
  const call=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.result?.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,300));return r.result?.result?.value};
  const shot=async file=>{const r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(file,Buffer.from(r.result.data,'base64'));return file};
  return {evaluate,shot,call};
}
async function list(){try{return await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json()}catch{return []}}
async function waitFor(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){const v=await fn().catch(()=>null);if(v)return v;await sleep(300)}throw new Error('Tempo esgotado: '+label)}

(async()=>{
  const profile=path.join(out,'perfil');fs.mkdirSync(profile,{recursive:true});
  const exe=process.env.LUME_APP_EXE;
  const electron=exe||require(path.join(root,'node_modules','electron'));
  const child=spawn(electron,exe?['--remote-debugging-port='+PORT]:['.','--remote-debugging-port='+PORT],{cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:profile,LUME_CONVITE_CONTA:'0'},stdio:'ignore'});
  try{
    const target=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),30000,'janela');
    const main=await cdp(target.webSocketDebuggerUrl);
    await waitFor(()=>main.evaluate('Boolean(window.lumeFtpPage&&window.lumeNav)'),30000,'tela');
    await sleep(2500);
    await main.evaluate("(()=>{const g=document.getElementById('loginGate');if(g){g.hidden=true;document.body.classList.remove('gate-on');for(const n of document.body.children)n.inert=false}return true})()");
    await main.evaluate("document.getElementById('openFtp').click(),true");await sleep(800);
    const t0=Date.now();
    await main.evaluate(`document.getElementById('ftpmHost').value=${JSON.stringify(IP)};document.getElementById('ftpmPort').value='2121';window.lumeFtpPage.connect()`);
    await waitFor(()=>main.evaluate("window.lumeFtpPage.connected&&!window.lumeFtpPage.sides.remote.loading"),20000,'conectar');
    step('Conecta no PS4 real',true,{ip:IP,ms:Date.now()-t0});
    const rowSel=name=>`[...document.querySelectorAll('#ftpRemoteTable .ftp-row[data-i]')].find(r=>r.querySelector('.name').textContent===${JSON.stringify(name)})`;
    const center=async expr=>main.evaluate(`(()=>{const el=${expr};if(!el)return null;el.scrollIntoView({block:'nearest'});const r=el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
    const click=async(expr,count=1)=>{const p=await center(expr);if(!p)throw new Error('não achei '+expr);for(let c=1;c<=count;c++){await main.call('Input.dispatchMouseEvent',{type:'mousePressed',x:p[0],y:p[1],button:'left',clickCount:c});await main.call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p[0],y:p[1],button:'left',clickCount:c})}await sleep(150)};
    const key=async k=>{await main.call('Input.dispatchKeyEvent',{type:'rawKeyDown',key:k,code:k,windowsVirtualKeyCode:{Backspace:8}[k]});await main.call('Input.dispatchKeyEvent',{type:'keyUp',key:k,code:k,windowsVirtualKeyCode:{Backspace:8}[k]});await sleep(150)};
    const idle=()=>waitFor(()=>main.evaluate('!window.lumeFtpPage.sides.remote.loading'),15000,'lista');
    const remote=()=>main.evaluate("({folder:window.lumeFtpPage.sides.remote.folder,names:window.lumeFtpPage.sides.remote.entries.map(e=>(e.type==='folder'?'[p] ':'')+e.name)})");
    await main.evaluate("window.lumeFtpPage.list('remote','/data')");await idle();
    const data=await remote();
    step('Lista /data (pastas antes dos arquivos)',data.folder==='/data'&&data.names.length>0&&data.names.findIndex(n=>!n.startsWith('[p]'))>=data.names.filter(n=>n.startsWith('[p]')).length,data);
    await click(`document.querySelector('#ftpRemoteTable [data-sort="date"]')`);
    const byDate=await main.evaluate("window.lumeFtpPage.sides.remote.entries.filter(e=>e.type==='folder').map(e=>e.modifiedAt)");
    step('Ordena por "Modificado" (datas do GoldHEN)',byDate.every((d,i)=>i===0||Date.parse(byDate[i-1])>=Date.parse(d))&&byDate.some(Boolean),byDate.slice(0,5));
    await click(`document.querySelector('#ftpRemoteTable [data-sort="name"]')`);
    await click(rowSel('pkg'),2);await idle();
    const pkg=await remote();
    step('Duplo clique em "pkg" entra em /data/pkg',pkg.folder==='/data/pkg',pkg.folder);
    await main.shot(path.join(out,'ps4-real-pkg.png'));
    await key('Backspace');await idle();
    step('Backspace volta para /data',(await remote()).folder==='/data');
    await main.shot(path.join(out,'ps4-real-data.png'));
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{fs.writeFileSync(path.join(out,'resultado-ftp-ps4-real.json'),JSON.stringify(report,null,2));child.kill()}
  console.log(failures?failures+' falha(s).':'FTP NO PS4 REAL OK (só leitura)');
  process.exit(failures?1:0);
})();
