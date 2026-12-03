// Teste de ponta a ponta dos saves na nuvem no app de verdade (Electron), com o servidor cloud/server.js local.
// Simula o PS4 pela API (código de pareamento e envio do .srm). Não usa o servidor do Railway.
// Uso:  node test/test-cloud-app.js <pasta-com-ucity.gbc> [pasta-de-saida] [caminho do cloud/server.js]
// ucity.gbc = µCity v1.3 (homebrew GPL-3.0 com bateria). LUME_APP_EXE testa o app empacotado.
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const crypto=require('crypto');

const root=path.join(__dirname,'..');
const source=path.resolve(process.argv[2]||'');
const out=path.resolve(process.argv[3]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-nuvem-app-')));
const serverJs=path.resolve(process.argv[4]||path.join(root,'..','lume-games','cloud','server.js'));
const profile=path.join(out,'perfil'),roms=path.join(out,'roms'),serverData=path.join(out,'servidor');
const port=19000+Math.floor(Math.random()*900),API='http://127.0.0.1:'+port,DEBUG=9361;
const GAME='uCity (World) (v1.3)',SRM='saves/gbc/'+GAME+'.srm',STATE='states/desktop/gbc/'+GAME+'.state';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const report={passos:[]};
const step=(name,ok,detail)=>{report.passos.push({name,ok,detail});console.log(ok?'OK   ':'FALHA',name,detail===undefined?'':JSON.stringify(detail))};

async function cdp(wsUrl){
  const ws=new WebSocket(wsUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();
  ws.onclose=()=>{for(const resolve of pending.values())resolve({});pending.clear()};
  ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.id&&pending.has(msg.id)){pending.get(msg.id)(msg);pending.delete(msg.id)}};
  const call=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>{
    const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if(r.result?.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,400));
    return r.result?.result?.value;
  };
  const shot=async file=>{const r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(file,Buffer.from(r.result.data,'base64'));return file};
  const fire=expression=>{try{ws.send(JSON.stringify({id:++id,method:'Runtime.evaluate',params:{expression}}))}catch{}};
  return {call,evaluate,shot,fire,close:()=>ws.close()};
}
async function list(){try{return await (await fetch('http://127.0.0.1:'+DEBUG+'/json/list')).json()}catch{return []}}
async function waitFor(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){const v=await fn().catch(()=>null);if(v)return v;await sleep(400)}throw new Error('Tempo esgotado: '+label)}
async function api(method,route,{token,body,headers={}}={}){
  const r=await fetch(API+route,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),...(body&&!Buffer.isBuffer(body)?{'content-type':'application/json'}:{}),...headers},body:body===undefined?undefined:(Buffer.isBuffer(body)?body:JSON.stringify(body))});
  const buf=Buffer.from(await r.arrayBuffer());let json=null;try{json=JSON.parse(buf.toString())}catch{}
  return {status:r.status,json,buf};
}
const cloudFile=async(token,p)=>{const r=await api('GET','/saves/file?p='+encodeURIComponent(p),{token});return r.status===200?r.buf:null};

(async()=>{
  fs.mkdirSync(path.join(profile,'retro'),{recursive:true});
  fs.writeFileSync(path.join(profile,'retro','config.json'),JSON.stringify({romRoot:roms}));
  fs.mkdirSync(path.join(roms,'gbc'),{recursive:true});
  fs.copyFileSync(path.join(source,'ucity.gbc'),path.join(roms,'gbc',GAME+'.gbc'));
  const server=spawn(process.execPath,[serverJs],{env:{...process.env,PORT:String(port),LUME_DB:path.join(serverData,'data.json'),LUME_SAVES_DIR:path.join(serverData,'saves'),LUME_SESSION_SECRET:'teste-local-'+crypto.randomBytes(8).toString('hex')},stdio:['ignore','pipe','inherit']});
  await new Promise(resolve=>server.stdout.once('data',resolve));
  const exe=process.env.LUME_APP_EXE;
  const electron=exe||require(path.join(root,'node_modules','electron'));
  const child=spawn(electron,exe?['--remote-debugging-port='+DEBUG]:['.','--remote-debugging-port='+DEBUG],{cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:profile,LUME_API_URL:API},stdio:'ignore'});
  try{
    const mainTarget=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),30000,'janela principal');
    const main=await cdp(mainTarget.webSocketDebuggerUrl);
    await main.call('Page.enable');
    await waitFor(()=>main.evaluate('window.lumeCloudUi&&window.lumeRetroUi&&window.lumeRetroUi.library.games.length'),30000,'tela');
    await main.evaluate('window.lumeRetroUi.showRetro(true),true');await sleep(800);
    const offline=await main.evaluate("document.getElementById('cloudStatusText').textContent");
    report.printDesconectado=await main.shot(path.join(out,'nuvem-1-desconectado.png'));
    step('Tela mostra a nuvem desconectada',/Entre ou crie sua conta Lume/.test(offline),offline);
    // 1.2.1: a aba "Livros" foi removida a pedido do usuário (Filmes continua).
    const nav=await main.evaluate("[...document.querySelectorAll('.nav-link')].map(b=>b.textContent.trim().replace(/\\s+/g,' '))");
    const noBooks=await main.evaluate("!document.querySelector('[data-filter=\"livros\"],option[value=\"livros\"],input[value=\"livros\"]')");
    step('Navegação sem a aba Livros (Filmes continua)',noBooks&&!nav.some(t=>/livro/i.test(t))&&nav.includes('Filmes'),nav);
    step('Sem conta: nenhum save na pasta da nuvem',!fs.existsSync(path.join(profile,'cloud','sincronizado.json')));

    // Criar conta pela tela
    await main.evaluate("document.getElementById('cloudOpen').click(),true");await sleep(400);
    await main.evaluate("document.getElementById('cloudEmail').value='jogador@exemplo.com';document.getElementById('cloudPassword').value='senha-forte-123';document.getElementById('cloudRegister').click();true");
    const who=await waitFor(()=>main.evaluate("window.lumeCloudUi.status.connected&&document.getElementById('cloudWho').textContent"),15000,'conectar');
    step('Criar conta pela tela',who==='jogador@exemplo.com',who);
    const conta=fs.readFileSync(path.join(profile,'cloud','conta.json'),'utf8');
    step('Senha não fica guardada no PC',!conta.includes('senha-forte-123'));
    const user=(await api('POST','/auth/login',{body:{email:'jogador@exemplo.com',password:'senha-forte-123'}})).json.token;

    // PS4 pede o código; a pessoa digita no desktop
    const start=await api('POST','/device/start',{body:{name:'PS4 da sala'}});
    await main.evaluate(`document.getElementById('cloudCode').value=${JSON.stringify(start.json.code.slice(0,3)+'-'+start.json.code.slice(3))};document.getElementById('cloudApproveForm').requestSubmit();true`);
    const approvedMsg=await waitFor(()=>main.evaluate("(t=>/Pronto!/.test(t)&&t)(document.getElementById('cloudMessage').textContent)"),15000,'aprovar código');
    report.printConectarAparelho=await main.shot(path.join(out,'nuvem-2-conectar-aparelho.png'));
    const poll=await api('GET','/device/poll?id='+start.json.pollId);
    step('Conectar aparelho: código do PS4 digitado no desktop',poll.status===200&&Boolean(poll.json.token),{codigo:start.json.code,mensagem:approvedMsg});
    const ps4=poll.json.token;

    // PS4 envia o save; desktop sincroniza
    const A=Buffer.alloc(131072);for(let i=0;i<A.length;i++)A[i]=(i*11+5)&255;
    const put=await api('PUT','/saves/file?p='+encodeURIComponent(SRM)+'&mtime='+(Math.floor(Date.now()/1000)-60),{token:ps4,body:A,headers:{'content-type':'application/octet-stream','x-lume-base':'none'}});
    step('PS4 (simulado) envia o .srm',put.status===200);
    await main.evaluate("document.getElementById('cloudSyncDialog').click(),true");
    const syncMsg=await waitFor(()=>main.evaluate("(t=>/baixado/.test(t)&&t)(document.getElementById('cloudMessage').textContent)"),20000,'sincronizar');
    const localSrm=path.join(profile,'retro','saves','gbc',GAME+'.srm');
    step('Save do PS4 aparece no desktop',fs.existsSync(localSrm)&&sha(fs.readFileSync(localSrm))===sha(A),syncMsg);
    report.printSincronizado=await main.shot(path.join(out,'nuvem-3-sincronizado.png'));
    await main.evaluate("document.getElementById('cloudDialog').close(),true");

    // Abre o jogo: o save do PS4 entra no núcleo
    const game=(await main.evaluate('window.lumeRetroUi.library')).games[0];
    const before=new Set((await list()).map(t=>t.id));
    await main.evaluate(`window.lumeRetroUi.play(${JSON.stringify(game.id)}),true`);
    const target=await waitFor(async()=>(await list()).find(t=>!before.has(t.id)&&t.url.startsWith('lume-retro://app/player.html')),20000,'janela do jogo');
    const player=await cdp(target.webSocketDebuggerUrl);
    await player.call('Page.enable');
    await waitFor(()=>player.evaluate('window.__lumeRetro&&window.__lumeRetro.started'),40000,'jogo iniciar');
    await sleep(2500);
    const inCore=await player.evaluate("(()=>{const d=window.EJS_emulator.gameManager.getSaveFile();return d?Array.from(d.subarray(0,16)).join(',')+'|'+d.length:null})()");
    step('Save do PS4 abre no jogo (SRAM no núcleo)',inCore===Array.from(A.subarray(0,16)).join(',')+'|'+A.length,{inicio:inCore});
    report.printJogo=await player.shot(path.join(out,'nuvem-4-jogo.png'));

    // No jogo: o save muda (como se o jogador salvasse) e um estado é salvo
    await player.evaluate(`(()=>{const gm=window.EJS_emulator.gameManager,FS=gm.FS,f=gm.getSaveFilePath();const cur=gm.getSaveFile();const d=new Uint8Array(cur.length);d.set(cur);for(let i=0;i<64;i++)d[i]=200;if(FS.analyzePath(f).exists)FS.unlink(f);FS.writeFile(f,d);gm.loadSaveFiles();return true})()`);
    await sleep(500);
    await player.evaluate("window.__lumeRetro.openMenu(),true");await sleep(200);
    await player.evaluate("window.__lumeRetro.act('save')");await sleep(400);
    await player.evaluate("window.__lumeRetro.act('slot-1')");await sleep(1200);
    // Enquanto o jogo está aberto, a nuvem não mexe no save dele
    await player.evaluate("window.__lumeRetro.openMenu(),true");await sleep(200);
    player.fire("window.__lumeRetro.act('exit')");await sleep(500);
    player.close();
    await waitFor(async()=>!(await list()).some(t=>t.id===target.id),8000,'fechar janela');
    // Ao fechar o jogo, sincroniza sozinho
    const upSrm=await waitFor(async()=>{const b=await cloudFile(user,SRM);return b&&b[0]===200?b:null},20000,'save subir').catch(()=>null);
    const upState=await waitFor(()=>cloudFile(user,STATE),20000,'estado subir').catch(()=>null);
    const localNow=fs.readFileSync(localSrm);
    step('Ao fechar o jogo, o save do desktop sobe sozinho',Boolean(upSrm)&&sha(upSrm)===sha(localNow),{bytes:upSrm?.length});
    step('Estado do desktop sobe em states/desktop/',Boolean(upState)&&upState.length>1000,{bytes:upState?.length});
    const ps4List=(await api('GET','/saves?format=tsv',{token:ps4})).buf.toString().trim().split('\n').map(l=>l.split('\t')[0]);
    step('PS4 enxerga o save novo na lista TSV',ps4List.includes(SRM),ps4List);
    await sleep(500);
    report.printDepoisDoJogo=await main.shot(path.join(out,'nuvem-5-depois-do-jogo.png'));

    // Conflito: o PS4 e o desktop mudam; o PS4 é mais novo -> desktop guarda .bak
    const cur=(await api('GET','/saves',{token:user})).json.files.find(f=>f.path===SRM);
    const C=Buffer.from(A);C[0]=77;
    await api('PUT','/saves/file?p='+encodeURIComponent(SRM)+'&mtime='+(Math.floor(Date.now()/1000)+600),{token:ps4,body:C,headers:{'content-type':'application/octet-stream','x-lume-base':cur.sha256}});
    const D=Buffer.from(localNow);D[0]=88;fs.writeFileSync(localSrm,D);
    await main.evaluate("document.getElementById('cloudSyncNow').click(),true");
    await waitFor(()=>main.evaluate("(t=>/conflito/.test(t)&&t)(document.getElementById('cloudStatusText').textContent)"),20000,'conflito');
    const barText=await main.evaluate("document.getElementById('cloudStatusText').textContent");
    const baks=fs.readdirSync(path.dirname(localSrm)).filter(f=>f.endsWith('.bak'));
    step('Conflito: desktop recebe a versão mais nova do PS4',sha(fs.readFileSync(localSrm))===sha(C),barText);
    step('Conflito: a cópia do PC fica como .bak',baks.length===1&&sha(fs.readFileSync(path.join(path.dirname(localSrm),baks[0])))===sha(D),baks);
    await main.evaluate('window.scrollTo(0,0),true');
    report.printConflito=await main.shot(path.join(out,'nuvem-6-conflito.png'));
    main.close();
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{child.kill();server.kill()}
  fs.writeFileSync(path.join(out,'resultado-nuvem.json'),JSON.stringify(report,null,2));
  const failed=report.passos.filter(p=>!p.ok).length;
  console.log(failed?failed+' passo(s) falharam.':'TESTE DA NUVEM NO APP OK');
  process.exit(failed?1:0);
})();
