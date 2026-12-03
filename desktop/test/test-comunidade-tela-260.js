// 2.6.0: a Comunidade cabe na tela (a página não rola; só listas e conversa rolam por dentro; campo de escrever sempre visível).
// Servidor lume-api LOCAL com pessoas e mensagens INVENTADAS. Uso: node test/test-comunidade-tela-260.js [pasta-de-saida]
//   LUME_API_SERVER=<server.js> (padrão ../lume-api-repo/cloud/server.js)   LUME_APP_EXE=<exe> testa o empacotado
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const root=path.join(__dirname,'..');
const out=path.resolve(process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-260-tela-')));
const serverJs=path.resolve(process.env.LUME_API_SERVER||path.join(root,'..','lume-api-repo','cloud','server.js'));
const PORT=9372,API_PORT=41000+Math.floor(Math.random()*9000),API='http://127.0.0.1:'+API_PORT;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let failures=0;const report=[];
const step=(name,ok,detail)=>{if(!ok)failures++;report.push({name,ok,detail});console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail):'')};
async function cdp(wsUrl){
  const ws=new WebSocket(wsUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();const errors=[];
  ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails?.exception?.description||msg.params.exceptionDetails?.text);if(msg.id&&pending.has(msg.id)){pending.get(msg.id)(msg);pending.delete(msg.id)}};
  const call=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.result?.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,300));return r.result?.result?.value};
  const shot=async file=>{const r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(file,Buffer.from(r.result.data,'base64'))};
  return {evaluate,call,shot,errors};
}
async function list(){try{return await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json()}catch{return []}}
async function waitFor(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){const v=await fn().catch(()=>null);if(v)return v;await sleep(300)}throw new Error('Tempo esgotado: '+label)}
async function api(method,route,{token,body}={}){const r=await fetch(API+route,{method,headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json().catch(()=>({}))}}
const AVATARS=['gato','robo','foguete','panda','raposa','alien','polvo','lua','estrela','cacto'];
// Medidas da tela (tudo em px CSS da janela)
const MEASURE=`(()=>{const H=innerHeight,W=innerWidth,r=id=>{const b=document.getElementById(id).getBoundingClientRect();return {top:Math.round(b.top),bottom:Math.round(b.bottom)}};
  const box=document.getElementById('roomMessages'),side=document.querySelector('.community-side'),here=document.querySelector('.community-here');
  const send=document.querySelector('#roomForm button[type=submit]').getBoundingClientRect();
  return {W,H,paginaRola:document.scrollingElement.scrollHeight-H,scrollY:Math.round(scrollY),campo:r('roomInput'),enviar:{top:Math.round(send.top),bottom:Math.round(send.bottom)},
    conversaRolaPorDentro:box.scrollHeight>box.clientHeight,noFim:box.scrollTop+box.clientHeight>=box.scrollHeight-4,
    salasDentro:side.getBoundingClientRect().bottom<=H+1,pessoasDentro:here.getBoundingClientRect().bottom<=H+1,
    larguras:[side.scrollWidth,side.clientWidth,here.scrollWidth,here.clientWidth],
    semRolagemDeLado:[side,here].every(e=>getComputedStyle(e).overflowX==='hidden'||e.scrollWidth<=e.clientWidth+1)}})()`;

(async()=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-260-tela-api-'));
  const server=spawn(process.execPath,[serverJs],{env:{...process.env,PORT:String(API_PORT),LUME_DB:path.join(dataDir,'db.json'),LUME_SESSION_SECRET:'tela-'+Date.now(),LUME_FLOOD_PER_10S:'1000'},stdio:'ignore'});
  let child;
  try{
    for(let i=0;i<50;i++){try{if((await fetch(API+'/health')).ok)break}catch{}await sleep(100)}
    const reg=async(email,profile)=>{const a=(await api('POST','/auth/register',{body:{email,password:'senha-de-teste-123'}})).data;await api('PUT','/profile',{token:a.token,body:profile});await api('POST','/community/rules',{token:a.token});return a};
    const people=[];
    for(let i=0;i<18;i++)people.push(await reg('pessoa'+i+'@teste.invalid',{nickname:'Pessoa Inventada '+(i+1),avatar:'lume-'+AVATARS[i%AVATARS.length],favorite:['PS2','SNES','PS4','GBA'][i%4],color:['#63e6ff','#ff6fd0','#50fa7b','#ffbe44'][i%4]}));
    await reg('eu@teste.invalid',{nickname:'Jogador Teste',avatar:'lume-panda',color:'#a35cff'});
    for(let i=0;i<40;i++)await api('POST','/rooms/send',{token:people[i%4].token,body:{room:'geral',text:'Mensagem inventada número '+(i+1)+(i%5===0?' — uma linha um pouco maior para ocupar mais espaço na conversa e testar a rolagem por dentro do painel.':'')}});
    for(const p of people.slice(0,8))await api('GET','/rooms/messages?r=geral',{token:p.token});   // "na sala agora"
    const catFile=path.join(out,'catalogo-inventado.json');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(catFile,'[]');
    const profile=path.join(out,'perfil');fs.mkdirSync(profile,{recursive:true});
    const exe=process.env.LUME_APP_EXE;
    child=spawn(exe||require(path.join(root,'node_modules','electron')),exe?['--remote-debugging-port='+PORT]:['.','--remote-debugging-port='+PORT],{cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:profile,LUME_CONVITE_CONTA:'0',LUME_API_URL:API,LUME_CATALOGO_TESTE:catFile},stdio:'ignore'});
    const target=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),30000,'janela');
    const m=await cdp(target.webSocketDebuggerUrl);await m.call('Runtime.enable');
    await waitFor(()=>m.evaluate('Boolean(window.lumeNav&&window.lumeCommunity&&window.desktop)'),30000,'tela');
    await m.evaluate("window.desktop.cloudLogin('eu@teste.invalid','senha-de-teste-123').then(()=>true)");
    await waitFor(()=>m.evaluate("!document.body.classList.contains('gate-on')&&window.lumeProfile.connected"),20000,'login');
    for(const [w,h] of [[1280,720],[1366,768],[1920,1080],[2560,1440]]){
      await m.call('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
      await m.evaluate("window.lumeNav.show('loja'),true");await sleep(300);
      await m.evaluate("window.lumeNav.show('comunidade'),true");
      await waitFor(()=>m.evaluate("document.querySelectorAll('#roomMessages .room-msg').length>=40"),15000,'mensagens '+w);
      await sleep(600);
      const a=await m.evaluate(MEASURE);
      step(w+'×'+h+': a página não rola; campo e Enviar visíveis; conversa e listas rolam por dentro (sem rolar para o lado)',a.paginaRola<=1&&a.campo.bottom<=a.H&&a.campo.top>0&&a.enviar.bottom<=a.H&&a.conversaRolaPorDentro&&a.noFim&&a.salasDentro&&a.pessoasDentro&&a.semRolagemDeLado,a);
      const text='Testando em '+w+'x'+h;
      await m.evaluate("(()=>{const t=document.getElementById('roomInput');t.focus();t.value="+JSON.stringify(text)+";return true})()");
      await m.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});await m.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
      await waitFor(()=>m.evaluate("[...document.querySelectorAll('#roomMessages .room-msg-body p')].some(p=>p.textContent==="+JSON.stringify(text)+")"),8000,'mensagem '+w);
      await sleep(400);
      const b=await m.evaluate("scrollY===0&&document.activeElement.id==='roomInput'&&(()=>{const box=document.getElementById('roomMessages');return box.scrollTop+box.clientHeight>=box.scrollHeight-4})()");
      step(w+'×'+h+': depois de enviar, a tela não pula, a conversa desce e o cursor volta ao campo',b===true);
      await m.shot(path.join(out,'tela-'+w+'x'+h+'.png'));
    }
    // Big Picture (tela cheia com tudo maior e a legenda dos botões embaixo)
    await m.call('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
    await m.evaluate("window.lumeShell.setBigPicture(true),true");await sleep(1500);
    await m.evaluate("window.lumeNav.show('comunidade'),true");await sleep(1200);
    const bp=await m.evaluate(MEASURE);
    const legenda=await m.evaluate("Math.round(document.getElementById('bpHints').getBoundingClientRect().top)");
    step('Big Picture: a página não rola e o campo fica visível acima da legenda dos botões',bp.paginaRola<=1&&bp.campo.bottom<=legenda&&bp.enviar.bottom<=legenda&&bp.conversaRolaPorDentro,{...bp,legendaTopo:legenda});
    await m.shot(path.join(out,'tela-big-picture.png'));
    await m.evaluate("window.lumeShell.setBigPicture(false),true");await sleep(800);
    step('Sem erros de JavaScript',m.errors.length===0,m.errors.slice(0,3));
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{fs.writeFileSync(path.join(out,'resultado-tela-260.json'),JSON.stringify(report,null,2));try{child?.kill()}catch{};server.kill();fs.rmSync(dataDir,{recursive:true,force:true})}
  console.log(failures?failures+' falha(s).':'COMUNIDADE CABE NA TELA OK');
  process.exit(failures?1:0);
})();
