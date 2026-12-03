// Teste da conta Lume no desktop (1.8.0), no app de verdade, com o servidor cloud/server.js rodando localmente.
// Confere: convite ao abrir sem conta, "Agora não", "Não perguntar de novo", convite ao sincronizar sem conta,
// abas Entrar/Criar conta, criar conta, conectar um "PS4" (simulado pela API) e desconectá-lo pelo PC
// em Configurações › Conta Lume, e Sair. Não usa o servidor do Railway.
// Uso: node test/test-conta.js [pasta-de-saida] [caminho do cloud/server.js]    (LUME_APP_EXE testa o .exe)
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const crypto=require('crypto');

const root=path.join(__dirname,'..');
const out=path.resolve(process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-conta-')));
const serverJs=path.resolve(process.argv[3]||path.join(root,'..','lume-games','cloud','server.js'));
const profile=path.join(out,'perfil'),serverData=path.join(out,'servidor');
const port=19000+Math.floor(Math.random()*900),API='http://127.0.0.1:'+port,DEBUG=9367;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const report={passos:[]};let failures=0;
const step=(name,ok,detail)=>{report.passos.push({name,ok:Boolean(ok),detail});if(!ok)failures++;console.log(ok?'OK   ':'FALHA',name,detail===undefined?'':JSON.stringify(detail))};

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
  return {evaluate,shot,close:()=>ws.close()};
}
async function list(){try{return await (await fetch('http://127.0.0.1:'+DEBUG+'/json/list')).json()}catch{return []}}
async function waitFor(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){const v=await fn().catch(()=>null);if(v)return v;await sleep(300)}throw new Error('Tempo esgotado: '+label)}
async function api(method,route,{token,body}={}){
  const r=await fetch(API+route,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  let json=null;try{json=await r.json()}catch{}
  return {status:r.status,json};
}
function startApp(){
  const exe=process.env.LUME_APP_EXE;
  const electron=exe||require(path.join(root,'node_modules','electron'));
  return spawn(electron,exe?['--remote-debugging-port='+DEBUG]:['.','--remote-debugging-port='+DEBUG],{cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:profile,LUME_API_URL:API},stdio:'ignore'});
}
async function connect(){
  const target=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),30000,'janela principal');
  const page=await cdp(target.webSocketDebuggerUrl);
  await waitFor(()=>page.evaluate('Boolean(window.lumeCloudUi)'),20000,'conta carregada');
  return page;
}
const inviteOpen=page=>page.evaluate("document.getElementById('accountInvite').open");

(async()=>{
  fs.mkdirSync(profile,{recursive:true});
  const server=spawn(process.execPath,[serverJs],{env:{...process.env,PORT:String(port),LUME_DB:path.join(serverData,'data.json'),LUME_SAVES_DIR:path.join(serverData,'saves'),LUME_SESSION_SECRET:'teste-local-'+crypto.randomBytes(8).toString('hex')},stdio:['ignore','pipe','inherit']});
  await new Promise(resolve=>server.stdout.once('data',resolve));
  let child=startApp(),page;
  const email='teste-'+crypto.randomBytes(4).toString('hex')+'@lume.test',password='senha-de-teste-123';
  try{
    page=await connect();
    // 1. Convite ao abrir sem conta (~2,5 s)
    const t0=Date.now();
    await waitFor(()=>inviteOpen(page),9000,'convite');
    const texts=await page.evaluate("(()=>{const d=document.getElementById('accountInvite');return {kicker:d.querySelector('.dialog-kicker').textContent,title:d.querySelector('h2').textContent,points:[...d.querySelectorAll('.invite-points li')].map(l=>l.textContent),tabs:[...d.querySelectorAll('[data-invite-tab]')].map(b=>b.textContent),later:document.getElementById('inviteLater').textContent,never:d.querySelector('.invite-never').textContent.trim()}})()");
    step('Ao abrir sem conta, o convite aparece sozinho',texts.title==='Salve suas coisas na nuvem'&&/CONTA LUME • GRÁTIS/.test(texts.kicker)&&texts.points.length===3,{segundos:Math.round((Date.now()-t0)/100)/10,...texts});
    step('Convite tem as abas Entrar e Criar conta, "Agora não" e "Não perguntar de novo"',texts.tabs.join('|')==='Entrar|Criar conta'&&texts.later==='Agora não'&&texts.never==='Não perguntar de novo');
    await page.shot(path.join(out,'conta-1-convite.png'));
    // 2. Agora não + Não perguntar de novo
    await page.evaluate("document.getElementById('inviteNever').checked=true,document.getElementById('inviteLater').click(),true");
    await sleep(300);
    step('"Agora não" fecha e "Não perguntar de novo" fica gravado',!(await inviteOpen(page))&&await page.evaluate("localStorage.getItem('lume-convite-conta-v1')")==='nunca');
    // 3. Sincronizar sem conta abre o convite
    await page.evaluate("document.getElementById('openContent').click(),true");await sleep(500);
    await page.evaluate("document.getElementById('cloudSyncNow').click(),true");await sleep(400);
    const reason=await page.evaluate("document.getElementById('inviteMessage').textContent");
    step('Sincronizar sem conta abre o mesmo convite',await inviteOpen(page)&&/entre ou crie sua conta/i.test(reason),reason);
    // 4. Aba Criar conta: confirma a senha
    await page.evaluate("document.querySelector('[data-invite-tab=register]').click(),true");
    const reg=await page.evaluate("[document.getElementById('inviteSubmit').textContent,document.getElementById('inviteConfirmField').hidden]");
    step('Aba "Criar conta" mostra "Repita a senha"',reg[0]==='Criar conta'&&reg[1]===false,reg);
    await page.evaluate(`(()=>{const s=(id,v)=>{document.getElementById(id).value=v};s('inviteEmail',${JSON.stringify(email)});s('invitePassword',${JSON.stringify(password)});s('invitePassword2','outra-senha-999');document.getElementById('inviteSubmit').click();return true})()`);
    await sleep(300);
    step('Senhas diferentes: avisa e não cria',/não são iguais/.test(await page.evaluate("document.getElementById('inviteMessage').textContent")));
    await page.shot(path.join(out,'conta-2-criar-conta.png'));
    await page.evaluate(`(()=>{document.getElementById('invitePassword2').value=${JSON.stringify(password)};document.getElementById('inviteSubmit').click();return true})()`);
    const st=await waitFor(async()=>{const s=await page.evaluate('window.lumeCloudUi.status');return s.connected?s:null},15000,'conta criada');
    step('Criar conta pelo convite conecta o PC',st.email===email&&!(await inviteOpen(page)),st.email);
    // 5. Um "PS4" se conecta pelo código (simulado pela API) e o PC aprova
    const start=await api('POST','/device/start',{body:{name:'PS4 da sala'}});
    await page.evaluate("document.getElementById('cloudOpen').click(),true");await sleep(400);
    await page.evaluate(`(()=>{document.getElementById('cloudCode').value=${JSON.stringify(start.json.code)};document.getElementById('cloudApproveForm').requestSubmit();return true})()`);
    const poll=await waitFor(async()=>{const r=await api('GET','/device/poll?id='+encodeURIComponent(start.json.pollId));return r.status===200?r.json:null},15000,'PS4 aprovado');
    const ps4Token=poll.token;
    step('O "PS4" conecta pelo código aprovado no PC',(await api('GET','/me',{token:ps4Token})).status===200);
    await page.evaluate("document.querySelector('[data-cloud-close]').click(),true");
    // 6. Configurações › Conta Lume: e-mail, aparelhos e desconectar
    await page.evaluate("document.getElementById('openSettings').click(),true");
    const devices=await waitFor(()=>page.evaluate("(()=>{const l=[...document.querySelectorAll('#accountDevices [data-revoke]')];return l.length?l.map(b=>b.closest('li').querySelector('strong').textContent):null})()"),10000,'lista de aparelhos');
    const shown=await page.evaluate("[document.getElementById('accountEmail').textContent,document.getElementById('accountSignedIn').hidden]");
    step('Configurações mostram o e-mail conectado e o PS4 na lista de aparelhos',shown[0]===email&&!shown[1]&&devices.includes('PS4 da sala'),{email:shown[0],aparelhos:devices});
    await page.evaluate("document.getElementById('accountSettings').scrollIntoView({block:'center'}),true");await sleep(300);
    await page.shot(path.join(out,'conta-3-configuracoes.png'));
    await page.evaluate("window.confirm=()=>true,document.querySelector('#accountDevices [data-revoke]').click(),true");
    await waitFor(()=>page.evaluate("!document.querySelector('#accountDevices [data-revoke]')"),10000,'aparelho removido');
    const after=await api('GET','/me',{token:ps4Token});
    step('"Desconectar" revoga o PS4 na hora (o token dele para de funcionar)',after.status===401,{status:after.status,mensagem:await page.evaluate("document.getElementById('accountStatus').textContent")});
    await page.shot(path.join(out,'conta-4-desconectado.png'));
    // 7. Sair
    await page.evaluate("document.getElementById('accountLogout').click(),true");await sleep(600);
    const out1=await page.evaluate("[document.getElementById('accountSignedOut').hidden,document.getElementById('accountOpenInvite').textContent,window.lumeCloudUi.status.connected]");
    step('"Sair da conta" volta para "Entrar ou criar conta"',out1[0]===false&&out1[1]==='Entrar ou criar conta'&&out1[2]===false,out1);
    // 8. Reabrir o app: com "Não perguntar de novo", o convite não aparece sozinho
    page.close();child.kill();await sleep(2500);
    child=startApp();page=await connect();
    await sleep(6000);
    step('Reabrindo sem conta, com "Não perguntar de novo": o convite não abre sozinho',!(await inviteOpen(page)));
    await page.evaluate("document.getElementById('openContent').click(),true");await sleep(300);
    await page.evaluate("document.getElementById('cloudOpen').click(),true");await sleep(300);
    step('Mas o botão "Entrar ou criar conta" continua abrindo o convite',await inviteOpen(page));
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{
    fs.writeFileSync(path.join(out,'resultado-teste-conta.json'),JSON.stringify(report,null,2));
    try{page?.close()}catch{}
    child.kill();server.kill();
  }
  console.log(failures?failures+' falha(s).':'TESTE DA CONTA LUME OK');
  process.exit(failures?1:0);
})();
