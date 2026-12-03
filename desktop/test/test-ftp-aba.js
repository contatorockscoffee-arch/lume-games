// Aba "FTP do PS4" (estilo FileZilla) no app de verdade, com um servidor FTP de teste no lugar do PS4.
// Uso: node test/test-ftp-aba.js [pasta-de-saida]
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const {startFtpServer}=require('./ftp-servidor-teste');

const root=path.join(__dirname,'..');
const out=path.resolve(process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-ftp-aba-')));
const profile=path.join(out,'perfil'),ps4=path.join(out,'ps4'),pc=path.join(out,'pc');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const PORT=9365;let failures=0;const report=[];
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
  // "PS4" com /data/pkg e um arquivo; "PC" com uma pasta de homebrews e um PKG grande o bastante para mostrar progresso.
  fs.mkdirSync(path.join(ps4,'data','pkg'),{recursive:true});
  fs.writeFileSync(path.join(ps4,'data','pkg','ja no ps4.pkg'),Buffer.alloc(300000,1));
  fs.mkdirSync(path.join(pc,'Meus homebrews','subpasta'),{recursive:true});
  fs.writeFileSync(path.join(pc,'Meus homebrews','um.pkg'),Buffer.alloc(200000,2));
  fs.writeFileSync(path.join(pc,'Meus homebrews','subpasta','dois.pkg'),Buffer.alloc(100000,3));
  fs.writeFileSync(path.join(pc,'grande.pkg'),Buffer.alloc(8*1024*1024,4));
  // 2.2.0: arquivos de tamanhos e datas diferentes para testar a ordenação
  fs.writeFileSync(path.join(pc,'a-pequeno.txt'),'0123456789');
  fs.writeFileSync(path.join(pc,'z-medio.bin'),Buffer.alloc(50000,5));
  fs.mkdirSync(path.join(pc,'Zeta'));
  const t0=Date.now()/1000;
  fs.utimesSync(path.join(pc,'grande.pkg'),t0-3*86400,t0-3*86400);
  fs.utimesSync(path.join(pc,'a-pequeno.txt'),t0-2*86400,t0-2*86400);
  fs.utimesSync(path.join(pc,'z-medio.bin'),t0-86400,t0-86400);
  const ftp=await startFtpServer(ps4);
  fs.mkdirSync(profile,{recursive:true});
  const exe=process.env.LUME_APP_EXE;
  const electron=exe||require(path.join(root,'node_modules','electron'));
  const child=spawn(electron,exe?['--remote-debugging-port='+PORT]:['.','--remote-debugging-port='+PORT],{cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:profile},stdio:'ignore'});
  try{
    const mainTarget=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),30000,'janela principal');
    const main=await cdp(mainTarget.webSocketDebuggerUrl);
    await waitFor(()=>main.evaluate('Boolean(window.lumeFtpPage&&window.lumeNav)'),30000,'tela');
    await main.evaluate("document.getElementById('openFtp').click(),true");await sleep(800);
    const view=await main.evaluate("[window.lumeNav.current,!document.getElementById('ftpPage').hidden,document.getElementById('ftpDialog').open]");
    step('Botão "FTP do PS4" abre a aba (e não a janelinha antiga)',view[0]==='ftp'&&view[1]&&!view[2],view);
    await main.evaluate(`document.getElementById('ftpmHost').value='127.0.0.1';document.getElementById('ftpmPort').value='${ftp.port}';window.lumeFtpPage.connect()`);
    const ok=await waitFor(()=>main.evaluate("window.lumeFtpPage.connected&&window.lumeFtpPage.sides.remote.entries.length?window.lumeFtpPage.sides.remote:null"),15000,'conectar');
    step('Conecta e lista /data/pkg do PS4',ok.folder==='/data/pkg'&&ok.entries.some(e=>e.name==='ja no ps4.pkg'),{pasta:ok.folder,itens:ok.entries.map(e=>e.name)});
    await main.evaluate("window.lumeFtpPage.list('local',"+JSON.stringify(pc)+")");await sleep(500);
    const local=await main.evaluate("window.lumeFtpPage.sides.local.entries.map(e=>e.name+(e.type==='folder'?'/':''))");
    step('Lado do PC lista a pasta',local.includes('Meus homebrews/')&&local.includes('grande.pkg'),local);
    await main.shot(path.join(out,'ftp-1-conectado.png'));
    // ---- 2.2.0: mouse e teclado de verdade (eventos do Chromium, não chamadas diretas)
    // A tela "Entre na sua conta Lume" cobre o app sem conta; o teste a esconde só no DOM (o FTP não depende da conta).
    await main.evaluate("(()=>{const g=document.getElementById('loginGate');if(g){g.hidden=true;document.body.classList.remove('gate-on');for(const n of document.body.children)n.inert=false}return true})()");
    const rowSel=(table,name)=>`[...document.querySelectorAll('#${table} .ftp-row[data-i]')].find(r=>r.querySelector('.name').textContent===${JSON.stringify(name)})`;
    const center=async expr=>main.evaluate(`(()=>{const el=${expr};if(!el)return null;el.scrollIntoView({block:'nearest'});const r=el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
    const click=async(expr,{count=1,modifiers=0}={})=>{const p=await center(expr);if(!p)throw new Error('não achei '+expr);for(let c=1;c<=count;c++){await main.call('Input.dispatchMouseEvent',{type:'mousePressed',x:p[0],y:p[1],button:'left',clickCount:c,modifiers});await main.call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p[0],y:p[1],button:'left',clickCount:c,modifiers})}await sleep(150)};
    const KEYS={Enter:13,Backspace:8,ArrowDown:40,ArrowUp:38,Home:36,End:35,a:65,m:77};
    const key=async(k,modifiers=0)=>{await main.call('Input.dispatchKeyEvent',{type:k==='Enter'?'keyDown':'rawKeyDown',...(k==='Enter'?{text:'\r',unmodifiedText:'\r'}:{}),key:k,code:k.length===1?'Key'+k.toUpperCase():k,windowsVirtualKeyCode:KEYS[k],modifiers});if(k.length===1)await main.call('Input.dispatchKeyEvent',{type:'char',text:k,modifiers});await main.call('Input.dispatchKeyEvent',{type:'keyUp',key:k,code:k.length===1?'Key'+k.toUpperCase():k,windowsVirtualKeyCode:KEYS[k],modifiers});await sleep(150)};
    const localNames=()=>main.evaluate("window.lumeFtpPage.sides.local.entries.map(e=>e.name)");
    const localFolder=()=>main.evaluate("window.lumeFtpPage.sides.local.folder");
    const waitIdle=side=>waitFor(()=>main.evaluate(`!window.lumeFtpPage.sides.${side}.loading`),10000,'lista '+side);
    // Ordenação por clique no cabeçalho
    await click(`document.querySelector('#ftpLocalTable [data-sort="size"]')`);
    const bySizeDesc=await localNames();
    const arrowDesc=await main.evaluate(`document.querySelector('#ftpLocalTable [data-sort="size"]').textContent`);
    await click(`document.querySelector('#ftpLocalTable [data-sort="size"]')`);
    const bySizeAsc=await localNames();
    step('Clique em "Tamanho" ordena do maior para o menor, pastas antes',bySizeDesc.join('|')==='Meus homebrews|Zeta|grande.pkg|z-medio.bin|a-pequeno.txt'&&/▼/.test(arrowDesc),{ordem:bySizeDesc,cabecalho:arrowDesc});
    step('2º clique em "Tamanho" inverte (pastas continuam antes)',bySizeAsc.join('|')==='Meus homebrews|Zeta|a-pequeno.txt|z-medio.bin|grande.pkg',bySizeAsc);
    await click(`document.querySelector('#ftpLocalTable [data-sort="name"]')`);
    const byName=await localNames();
    await click(`document.querySelector('#ftpLocalTable [data-sort="name"]')`);
    const byNameDesc=await localNames();
    step('"Nome" ordena A→Z e o 2º clique Z→A (pastas antes)',byName.join('|')==='Meus homebrews|Zeta|a-pequeno.txt|grande.pkg|z-medio.bin'&&byNameDesc.join('|')==='Zeta|Meus homebrews|z-medio.bin|grande.pkg|a-pequeno.txt',{az:byName,za:byNameDesc});
    await click(`document.querySelector('#ftpLocalTable [data-sort="date"]')`);
    const byDate=await localNames();
    step('"Modificado" ordena do mais novo para o mais antigo',byDate.slice(2).join('|')==='z-medio.bin|a-pequeno.txt|grande.pkg',byDate);
    await click(`document.querySelector('#ftpLocalTable [data-sort="name"]')`);
    const sizeText=await main.evaluate(`${rowSel('ftpLocalTable','grande.pkg')}.querySelector('.size').textContent`);
    step('Tamanho legível',sizeText==='8,0 MB',sizeText);
    // Seleção com Ctrl e Shift
    await click(rowSel('ftpLocalTable','a-pequeno.txt'));
    await click(rowSel('ftpLocalTable','z-medio.bin'),{modifiers:8});
    const shiftSel=await main.evaluate("window.lumeFtpPage.sides.local.selected.size");
    await click(rowSel('ftpLocalTable','grande.pkg'),{modifiers:2});
    const ctrlSel=await main.evaluate("[...window.lumeFtpPage.sides.local.selected].map(i=>window.lumeFtpPage.sides.local.entries[i].name).sort()");
    step('Shift+clique seleciona o intervalo e Ctrl+clique tira um item',shiftSel===3&&ctrlSel.join('|')==='a-pequeno.txt|z-medio.bin',{shift:shiftSel,ctrl:ctrlSel});
    // Duplo clique em pasta entra
    await click(rowSel('ftpLocalTable','Meus homebrews'),{count:2});await waitIdle('local');
    const afterDbl=await localFolder();
    step('Duplo clique em pasta entra nela',afterDbl===path.join(pc,'Meus homebrews'),afterDbl);
    // Backspace volta; letra + Enter entra
    await key('Backspace');await waitIdle('local');
    const afterBack=await localFolder();
    await key('Home');await key('m');await key('Enter');await waitIdle('local');
    const afterEnter=await localFolder();
    await key('Backspace');await waitIdle('local');
    step('Backspace volta à pasta de cima e Enter abre a pasta (teclado)',afterBack===pc&&afterEnter===path.join(pc,'Meus homebrews'),{backspace:afterBack,enter:afterEnter});
    // Duplo clique na linha ".." sobe
    await click(rowSel('ftpLocalTable','Meus homebrews'),{count:2});await waitIdle('local');
    await click(`document.querySelector('#ftpLocalTable [data-up-row]')`,{count:2});await waitIdle('local');
    step('Duplo clique em ".." sobe',await localFolder()===pc,await localFolder());
    // Caminho editável
    await click(`document.getElementById('ftpLocalPath')`);
    await main.call('Input.insertText',{text:path.join(pc,'Meus homebrews','subpasta')});
    await key('Enter');await waitIdle('local');
    const typed=await main.evaluate("[window.lumeFtpPage.sides.local.folder,window.lumeFtpPage.sides.local.entries.map(e=>e.name).join('|')]");
    step('Digitar o caminho e Enter abre a pasta',typed[0]===path.join(pc,'Meus homebrews','subpasta')&&typed[1]==='dois.pkg',typed);
    await main.evaluate("window.lumeFtpPage.list('local',"+JSON.stringify(pc)+")");await waitIdle('local');
    // Lado do PS4: ordenação e duplo clique em pasta
    await main.evaluate("window.lumeFtpPage.list('remote','/data')");await waitIdle('remote');
    await click(rowSel('ftpRemoteTable','pkg'),{count:2});await waitIdle('remote');
    step('PS4: duplo clique em pasta entra',await main.evaluate("window.lumeFtpPage.sides.remote.folder")==='/data/pkg');
    // Duplo clique em arquivo do PC envia ao PS4
    await click(rowSel('ftpLocalTable','a-pequeno.txt'),{count:2});
    await waitFor(async()=>fs.existsSync(path.join(ps4,'data','pkg','a-pequeno.txt')),15000,'envio por duplo clique').catch(()=>{});
    step('Duplo clique em arquivo do PC envia ao PS4',fs.existsSync(path.join(ps4,'data','pkg','a-pequeno.txt')));
    await waitFor(async()=>{const qd=await main.evaluate('window.lumeFtpPage.queue');return qd.every(i=>!['fila','transferindo'].includes(i.status))},20000,'fila parada');
    await main.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:5,y:5});
    // Erro claro ao abrir pasta que não existe
    await main.evaluate("window.lumeFtpPage.list('remote','/nao-existe')");await waitIdle('remote');
    const err=await main.evaluate("[!!document.querySelector('#ftpRemoteTable .ftp-state.erro'),window.lumeFtpPage.sides.remote.folder,window.lumeFtpPage.connected]");
    await main.shot(path.join(out,'ftp-1b-erro.png'));
    step('Pasta inexistente mostra erro no painel e mantém a conexão',err[0]&&err[1]==='/data/pkg'&&err[2],err);
    await main.evaluate("window.lumeFtpPage.list('remote','/data/pkg')");await waitIdle('remote');
    await main.evaluate("window.lumeFtpPage.list('local',"+JSON.stringify(pc)+")");await waitIdle('local');
    await main.shot(path.join(out,'ftp-1c-ordenado.png'));
    // Enviar uma pasta inteira e um arquivo grande (seleção com Ctrl)
    await main.evaluate(`(()=>{const s=window.lumeFtpPage.sides.local;s.selected=new Set(s.entries.map((e,i)=>e.name==='Meus homebrews'||e.name==='grande.pkg'?i:-1).filter(i=>i>=0));return true})()`);
    await main.evaluate("window.lumeFtpPage.transfer('up')");
    let sawProgress=false;
    await waitFor(async()=>{const qd=await main.evaluate('window.lumeFtpPage.queue');if(qd.some(i=>i.status==='transferindo'&&i.done>0))sawProgress=true;return qd.length&&qd.every(i=>!['fila','transferindo'].includes(i.status))?qd:null},60000,'fila');
    await main.shot(path.join(out,'ftp-2-fila.png'));
    const up=[path.join('data','pkg','Meus homebrews','um.pkg'),path.join('data','pkg','Meus homebrews','subpasta','dois.pkg'),path.join('data','pkg','grande.pkg')].map(f=>fs.existsSync(path.join(ps4,f))&&fs.statSync(path.join(ps4,f)).size);
    step('Enviar ao PS4: pasta com subpasta e arquivo grande',up[0]===200000&&up[1]===100000&&up[2]===8*1024*1024,up);
    const leftovers=fs.readdirSync(path.join(ps4,'data','pkg')).filter(n=>/\.part$/.test(n));
    step('Nenhum .part esquecido no PS4',leftovers.length===0,leftovers);
    // Enviar de novo sem "Substituir": pula
    await main.evaluate(`(()=>{const s=window.lumeFtpPage.sides.local;s.selected=new Set([s.entries.findIndex(e=>e.name==='grande.pkg')]);return true})()`);
    await main.evaluate("window.lumeFtpPage.transfer('up')");await sleep(1500);
    const skipped=await main.evaluate("window.lumeFtpPage.queue.filter(i=>i.name==='grande.pkg').map(i=>i.status)");
    step('Arquivo que já existe é pulado (sem "Substituir")',skipped.includes('pulado'),skipped);
    // Baixar do PS4 para o PC
    await main.evaluate("window.lumeFtpPage.list('remote','/data/pkg')");await sleep(600);
    await main.evaluate(`(()=>{const s=window.lumeFtpPage.sides.remote;s.selected=new Set([s.entries.findIndex(e=>e.name==='ja no ps4.pkg')]);return true})()`);
    await main.evaluate("window.lumeFtpPage.transfer('down')");
    await waitFor(async()=>fs.existsSync(path.join(pc,'ja no ps4.pkg'))&&fs.statSync(path.join(pc,'ja no ps4.pkg')).size===300000,20000,'baixar').catch(()=>{});
    step('Baixar no PC',fs.existsSync(path.join(pc,'ja no ps4.pkg'))&&fs.statSync(path.join(pc,'ja no ps4.pkg')).size===300000);
    // Nova pasta, renomear e excluir no PS4 (as caixas de pergunta são respondidas pelo teste)
    await main.evaluate("window.prompt=()=>'Pasta nova';window.confirm=()=>true;true");
    await main.evaluate("window.lumeFtpPage.doAction('remote-mkdir')");await sleep(800);
    step('Nova pasta no PS4',fs.existsSync(path.join(ps4,'data','pkg','Pasta nova')));
    await main.evaluate(`(()=>{const s=window.lumeFtpPage.sides.remote;s.selected=new Set([s.entries.findIndex(e=>e.name==='Pasta nova')]);window.prompt=()=>'Renomeada';return true})()`);
    await main.evaluate("window.lumeFtpPage.doAction('remote-rename')");await sleep(800);
    step('Renomear no PS4',fs.existsSync(path.join(ps4,'data','pkg','Renomeada'))&&!fs.existsSync(path.join(ps4,'data','pkg','Pasta nova')));
    await main.evaluate(`(()=>{const s=window.lumeFtpPage.sides.remote;s.selected=new Set([s.entries.findIndex(e=>e.name==='Meus homebrews')]);return true})()`);
    await main.evaluate("window.lumeFtpPage.doAction('remote-delete')");await sleep(1200);
    step('Excluir pasta (com o que tem dentro) no PS4',!fs.existsSync(path.join(ps4,'data','pkg','Meus homebrews')));
    // PC: nova pasta e excluir (vai para a Lixeira)
    await main.evaluate("window.prompt=()=>'Pasta do PC';window.lumeFtpPage.doAction('local-mkdir')");await sleep(800);
    step('Nova pasta no PC',fs.existsSync(path.join(pc,'Pasta do PC')));
    await main.evaluate(`(()=>{const s=window.lumeFtpPage.sides.local;s.selected=new Set([s.entries.findIndex(e=>e.name==='Pasta do PC')]);return true})()`);
    await main.evaluate("window.lumeFtpPage.doAction('local-trash')");await sleep(1500);
    step('Excluir no PC manda para a Lixeira',!fs.existsSync(path.join(pc,'Pasta do PC')));
    await main.evaluate("window.lumeFtpPage.list('remote','/data/pkg')");await sleep(600);
    await main.shot(path.join(out,'ftp-3-final.png'));
    const saved=await main.evaluate("JSON.parse(localStorage.getItem('meu-acervo-ftp-v1')||'{}').host");
    step('Conexão salva para a próxima vez',saved==='127.0.0.1',saved);
    step('Progresso aparece durante o envio',sawProgress);
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{
    fs.writeFileSync(path.join(out,'resultado-teste-ftp.json'),JSON.stringify(report,null,2));
    child.kill();ftp.close();
  }
  console.log(failures?failures+' falha(s).':'TESTE DA ABA FTP OK');
  process.exit(failures?1:0);
})();
