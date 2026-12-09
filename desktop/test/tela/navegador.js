// Edge/Chrome sem janela, perfil descartável, dirigido pelo protocolo de depuração. LUME_NAVEGADOR troca o executável.
const {spawn}=require('child_process'),fs=require('fs'),path=require('path'),os=require('os');
const dorme=ms=>new Promise(r=>setTimeout(r,ms));
const EXE=process.env.LUME_NAVEGADOR||['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f=>fs.existsSync(f));
async function liga(wsUrl){
  const ws=new WebSocket(wsUrl);await new Promise((ok,nao)=>{ws.onopen=ok;ws.onerror=()=>nao(new Error('Não conectou no navegador.'))});
  let id=0;const espera=new Map(),erros=[],eventos=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data);
    if(m.method==='Runtime.exceptionThrown')erros.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
    if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')erros.push('console: '+m.params.args.map(a=>a.value||a.description).join(' '));
    eventos.get(m.method)?.(m.params);
    if(m.id&&espera.has(m.id)){espera.get(m.id)(m);espera.delete(m.id)}};
  // janela fechada ou travada: a chamada falha em vez de esperar para sempre
  ws.onclose=()=>{for(const f of espera.values())f({error:{message:'a janela fechou'}});espera.clear()};
  const chama=(method,params={})=>new Promise((ok,nao)=>{
    if(ws.readyState!==1)return nao(new Error(method+': a janela fechou'));
    const n=++id,t=setTimeout(()=>{espera.delete(n);nao(new Error(method+': sem resposta em 90 s'))},90000);
    espera.set(n,m=>{clearTimeout(t);m.error?nao(new Error(method+': '+m.error.message)):ok(m.result)});ws.send(JSON.stringify({id:n,method,params}));
  });
  const js=async expression=>{const r=await chama('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});if(r.exceptionDetails)throw new Error((r.exceptionDetails.exception?.description||r.exceptionDetails.text)+'\n em: '+expression.slice(0,200));return r.result.value};
  const ate=async(expr,ms=8000,nome=expr)=>{const fim=Date.now()+ms;while(Date.now()<fim){const v=await js(expr).catch(()=>0);if(v)return v;await dorme(60)}throw new Error('Tempo esgotado: '+nome)};
  const foto=async(arquivo,recorte)=>{const r=await chama('Page.captureScreenshot',{format:'png',...(recorte?{clip:{scale:1,...recorte}}:{})});fs.mkdirSync(path.dirname(arquivo),{recursive:true});fs.writeFileSync(arquivo,Buffer.from(r.data,'base64'))};
  const TECLAS={Enter:13,Escape:27,ArrowUp:38,ArrowDown:40,ArrowLeft:37,ArrowRight:39,Tab:9,' ':32,Backspace:8,F11:122,Home:36,End:35};
  const tecla=async(key,mod=0)=>{const b={key,code:key,windowsVirtualKeyCode:TECLAS[key]||key.toUpperCase().charCodeAt(0),modifiers:mod,...(key==='Enter'?{text:'\r'}:key.length===1?{text:key}:{})};await chama('Input.dispatchKeyEvent',{type:'keyDown',...b});await chama('Input.dispatchKeyEvent',{type:'keyUp',...b,text:undefined})};
  // clique de mouse de verdade no meio do elemento: falha se outra coisa estiver por cima
  const clica=async sel=>{
    // espera a peça parar no lugar (rolagem e transições), senão o clique cai na vizinha
    const acha=()=>js(`(async()=>{const e=${sel.startsWith('(')||sel.startsWith('document')?sel:'document.querySelector('+JSON.stringify(sel)+')'};if(!e)return {erro:'não existe'};e.scrollIntoView({block:'nearest',inline:'nearest'});let r=e.getBoundingClientRect();for(let i=0,igual=0;i<40&&igual<2;i++){await new Promise(ok=>setTimeout(ok,40));const n=e.getBoundingClientRect();igual=Math.abs(n.x-r.x)+Math.abs(n.y-r.y)<.5?igual+1:0;r=n}if(!r.width)return {erro:'escondido'};const x=r.x+r.width/2,y=r.y+r.height/2,t=document.elementFromPoint(x,y);return t&&(e.contains(t)||t.contains(e)||e.labels&&[...e.labels].some(l=>l.contains(t)))?{x,y}:{erro:'coberto por '+(t?t.tagName+'#'+t.id+'.'+t.className:'nada')}})()`);
    // a tela rolou de volta ou a lista foi redesenhada no meio: procura de novo; coberta de verdade continua sendo erro
    let p=await acha();for(let i=0;i<4&&p.erro&&p.erro!=='não existe';i++){await dorme(250);p=await acha()}
    if(p.erro)throw new Error('Clique em '+sel+': '+p.erro);
    for(const type of ['mouseMoved','mousePressed','mouseReleased'])await chama('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:type==='mouseMoved'?'none':'left',clickCount:type==='mouseMoved'?0:1});
  };
  const digita=text=>chama('Input.insertText',{text});
  const tamanho=(width,height)=>chama('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  const quando=(m,f)=>eventos.set(m,f);
  await chama('Runtime.enable');await chama('Page.enable');await chama('Emulation.setFocusEmulationEnabled',{enabled:true});
  return {chama,js,ate,foto,tecla,clica,digita,tamanho,quando,erros,fecha:async()=>{await chama('Page.close').catch(()=>{});ws.close()}};
}
async function abre({gpu=false}={}){
  const perfil=fs.mkdtempSync(path.join(process.env.LUME_TELA_TMP||os.tmpdir(),'lume-edge-')),porta=9400+Math.floor(Math.random()*400);
  const p=spawn(EXE,['--headless=new','--remote-debugging-port='+porta,'--user-data-dir='+perfil,'--no-first-run','--no-default-browser-check','--disable-extensions','--disable-sync','--autoplay-policy=no-user-gesture-required','--mute-audio','--force-device-scale-factor=1','--disable-background-networking','about:blank'],{stdio:'ignore'});
  const base='http://127.0.0.1:'+porta;for(let i=0;i<80;i++){try{await fetch(base+'/json/version');break}catch{await dorme(150)}}
  return {async pagina(){const t=await(await fetch(base+'/json/new?about:blank',{method:'PUT'})).json();return liga(t.webSocketDebuggerUrl)},
    async fecha(){try{const v=await(await fetch(base+'/json/version')).json();const n=new WebSocket(v.webSocketDebuggerUrl);await new Promise(r=>n.onopen=r);n.send('{"id":1,"method":"Browser.close"}')}catch{}await dorme(600);p.kill();try{fs.rmSync(perfil,{recursive:true,force:true})}catch{}}};
}
module.exports={abre,liga,dorme};
