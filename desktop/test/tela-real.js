// Apoio dos testes: abre a tela de verdade do Lume (app/index.html com todos os scripts e o preload.js) no Chrome/Edge sem janela,
// ligada aos módulos de verdade do processo principal. Só o Electron é de mentira. Cada "PC" tem a própria pasta e o próprio navegador.
// LUME_CODIGO=<pasta desktop de outra versão> roda o mesmo teste no código antigo. Nunca lê as listas do repositório (.json fica de fora).
const http=require('http'),fs=require('fs'),path=require('path'),{spawn}=require('child_process');
const D=process.env.LUME_CODIGO||path.join(__dirname,'..');
const mod=n=>fs.existsSync(path.join(D,n+'.js'))?require(path.join(D,n)):{};
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
const dorme=ms=>new Promise(r=>setTimeout(r,ms));
const navegador=[process.env.LUME_NAVEGADOR,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(f=>f&&fs.existsSync(f));
// base: pasta do PC. Devolve {js,rede,canais,cloud,fechar}. rede(url) → Response (capas, PlayStation Store…)
async function abrir({base,api,conta,dono=false,feeds={},rede,antes=''}){
  if(!navegador)throw new Error('Chrome ou Edge não encontrado');
  const ud=path.join(base,'userData');fs.mkdirSync(ud,{recursive:true});
  if(dono)fs.writeFileSync(path.join(ud,'owner.json'),'{}');
  const h=new Map(),sinc=new Map(),app={getPath:()=>ud,isPackaged:false},pedidas=[],canais={},eventos=[];
  const ipcMain={handle:(c,f)=>h.set(c,f),on:(c,f)=>sinc.set(c,f)},send=(canal,valor)=>eventos.push({canal,valor});
  const net=async u=>{u=String(u);pedidas.push(u);return rede?rede(u):/api\.github\.com|chihiro|wikipedia/.test(u)?new Response('{}',{status:404}):new Response(PNG)};
  process.env.LUME_API_URL=api;process.env.LUME_CAPAS_PACOTE=path.join(base,'sem-pacote');
  const img=b=>({isEmpty:()=>!b||!b.length,getSize:()=>({width:1,height:1}),crop(){return this},resize(){return this},toJPEG:()=>b,toPNG:()=>b}),nativeImage={createFromBuffer:img};
  const falhas=mod('capas-falhas').createCapasFalhas?.({arquivo:()=>path.join(ud,'cache','capas-falhas.json')});
  const owner=mod('owner-covers').createOwnerCovers({falhas,app,ipcMain,nativeImage,libraryRoot:()=>base,appRoot:base,fetchImpl:net,getWindow:()=>({isDestroyed:()=>false,webContents:{send}})});
  const pack=mod('capas-pacote').createCapasPacote({app,ipcMain,appRoot:base,ownerEnabled:owner.enabled,ownerLookup:owner.lookupUrl});
  let catalogo=null;
  const capas=mod('capas-guardadas').createCapasGuardadas({falhas,pasta:()=>path.join(ud,'cache','capas'),pacote:pack.lookup,fetchImpl:net,daConta:c=>catalogo?.capa(c),geral:()=>api});
  mod('loja-covers').createLojaCovers?.({app,ipcMain,getWindow:()=>null,fetchImpl:net,documentsDir:()=>path.join(base,'doc'),allowed:()=>owner.enabled()});
  const cloud=mod('cloud-sync').createCloudSync({imagem:u=>capas.pega(u),app,ipcMain,send,onAccount:a=>dono||owner.setAccount(a),onLogin:()=>catalogo?.logo(50)});cloud.register();
  if(conta&&!cloud.connected())await cloud.login(conta+'@teste.invalid','senha-de-teste-123');
  const {createAcervo}=mod('acervo'),{createContaCatalogo}=mod('conta-catalogo');let acervo=null;
  if(createAcervo){                                             // as mesmas ligações de main.js (registrarCatalogoDaConta)
    const pasta=()=>path.join(ud,'acervo');acervo=createAcervo({pasta});
    catalogo=createContaCatalogo({pasta,cloud,lista:acervo.dados,guarda:acervo,avisar:send,esperaEnvio:400,nomePc:()=>path.basename(base),imagem:async a=>a.dados?Buffer.from(Object.values(a.dados)):a.url?capas.pega(a.url):owner.imagem(a.chave)});
    let t;const gravou=r=>{if(!r.igual){clearTimeout(t);t=setTimeout(()=>catalogo.observar(),150)}return r};
    sinc.set('acervo-ler',e=>{const c=catalogo.inicio();e.returnValue={...acervo.ler(),conta:c}});sinc.set('acervo-gravar-ja',(e,x)=>{e.returnValue=gravou(acervo.gravar(x))});
    h.set('acervo-gravar',(_e,x)=>{if(abrir.discoCheio)throw new Error('o disco está cheio');return gravou(acervo.gravar(x))});
    h.set('conta-catalogo',(_e,acao,args)=>acao==='responder'?catalogo.responder(args.escolha):catalogo.pedido(acao,args||{}));
    h.set('capas-diagnostico',()=>capas.diagnostico());
  }
  const vazio={tema:null,'som-menu':null,'read-test-catalog':null,'retro-library':{games:[],consoles:[]},'read-packaged-catalog':{DATA:{}},'read-lume-v2-catalog':{items:[]},'game-metadata':[],'loja-info-read':{},'loja-info-stats':{prontas:0},'loja-info-fill':{total:0},'catalog-validation-state':{},'torrent-list':[],'check-local-copies':[],'archive-auth-status':{authenticated:false},'app-update-state':{},'library-info':{}};
  for(const [c,v] of Object.entries(vazio))h.set(c,()=>v);
  h.set('read-github-catalog',(_e,u)=>feeds[u]||{DATA:{}});
  const pre=fs.readFileSync(path.join(D,'preload.js'),'utf8');
  const stub='addEventListener("DOMContentLoaded",()=>{if(window.lumeDialogo)lumeDialogo.confirmar=async()=>true});window.__err=[];addEventListener("error",e=>{if(e.message)__err.push(e.message)});addEventListener("unhandledrejection",e=>__err.push("promessa: "+(e.reason&&e.reason.message||e.reason)));'+antes
    +';(function(){const process={env:{LUME_CONVITE_CONTA:"0"}},ouve={};const rpc=async(c,...a)=>{const j=await(await fetch("/rpc",{method:"POST",body:JSON.stringify({c,a})})).json();if(j.e)throw new Error(j.e);return j.r};'
    +'const sendSync=(c,...a)=>{const x=new XMLHttpRequest();x.open("POST","/sinc",false);x.send(JSON.stringify({c,a}));return JSON.parse(x.responseText)};'
    +'(async()=>{for(;;){try{for(const e of await(await fetch("/eventos")).json())(ouve[e.canal]||[]).forEach(f=>f({},e.valor))}catch{await new Promise(r=>setTimeout(r,200))}}})();'
    +'const require=()=>({contextBridge:{exposeInMainWorld:(n,o)=>window[n]=o},ipcRenderer:{invoke:rpc,sendSync,send(){},on:(c,f)=>(ouve[c]||=[]).push(f)},webUtils:{},webFrame:{clearCache(){}}});'+pre+'\n})();';
  const corpo=async req=>{const p=[];for await(const d of req)p.push(d);return JSON.parse(Buffer.concat(p))};
  const srv=http.createServer(async(req,res)=>{
    const url=new URL(req.url,'http://x');
    if(url.pathname==='/zz-stub.js'){res.setHeader('content-type','text/javascript');return res.end(stub)}
    if(url.pathname==='/eventos'){for(let i=0;i<50&&!eventos.length;i++)await dorme(50);return res.end(JSON.stringify(eventos.splice(0)))}
    if(url.pathname==='/sinc'){const {c,a}=await corpo(req),e={};try{sinc.get(c)(e,...a)}catch(x){e.returnValue={erro:x.message}}return res.end(JSON.stringify(e.returnValue??null))}
    if(url.pathname==='/rpc'){const {c,a}=await corpo(req);canais[c]=(canais[c]||0)+1;try{if(!h.has(c))throw new Error('sem canal '+c);res.end(JSON.stringify({r:await h.get(c)({},...a)??null}))}catch(e){res.end(JSON.stringify({e:e.message}))}return}
    if(url.pathname==='/capa'){const r=await capas.responde({url:'lume-capa://c/?u='+encodeURIComponent(url.searchParams.get('u')||'')});res.writeHead(r.status,{'content-type':r.headers.get('content-type')||''});return res.end(Buffer.from(await r.arrayBuffer()))}
    if(!/^\/[\w/-]+\.(js|html|css|png|ico|svg)$/.test(url.pathname)){res.statusCode=404;return res.end()}
    let b;try{b=fs.readFileSync(path.join(D,'app',url.pathname))}catch{res.statusCode=404;return res.end()}
    if(url.pathname==='/index.html')b=b.toString().replace('<head>','<head><script src="/zz-stub.js"></script>').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/i,'');
    if(url.pathname==='/app.js')b=b.toString().replace("'lume-capa://c/?u='","'/capa?u='");
    res.setHeader('content-type',{js:'text/javascript',html:'text/html; charset=utf-8',css:'text/css',png:'image/png',svg:'image/svg+xml'}[url.pathname.split('.').pop()]||'');res.setHeader('cache-control','no-store');res.end(b);
  });
  const arqPorta=path.join(base,'porta'),porta=fs.existsSync(arqPorta)?Number(fs.readFileSync(arqPorta)):0;      // mesma origem em toda abertura
  await new Promise(r=>srv.listen(porta,'127.0.0.1',r));fs.writeFileSync(arqPorta,String(srv.address().port));
  const perfil=path.join(base,'navegador');fs.rmSync(path.join(perfil,'DevToolsActivePort'),{force:true});
  const ch=spawn(navegador,['--headless=new','--no-first-run','--no-sandbox','--disable-gpu','--disable-extensions','--disable-background-networking','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1','--remote-debugging-port=0','--user-data-dir='+perfil,'--window-size=1440,900','about:blank'],{stdio:'ignore'});
  let alvo;for(let i=0;i<120&&!alvo;i++){await dorme(250);try{const p=fs.readFileSync(path.join(perfil,'DevToolsActivePort'),'utf8').split('\n')[0];alvo=(await(await fetch('http://127.0.0.1:'+p+'/json')).json()).find(t=>t.type==='page')}catch{}}
  if(!alvo)throw new Error('o navegador não abriu');
  const ws=new WebSocket(alvo.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const esp=new Map();
  ws.onmessage=m=>{const j=JSON.parse(m.data);if(j.method==='Page.javascriptDialogOpening')ws.send(JSON.stringify({id:++n,method:'Page.handleJavaScriptDialog',params:{accept:true}}));if(esp.has(j.id)){esp.get(j.id)(j);esp.delete(j.id)}};
  const cmd=(method,params={})=>new Promise(r=>{const id=++n;esp.set(id,r);ws.send(JSON.stringify({id,method,params}))});
  const js=async e=>{const r=(await cmd('Runtime.evaluate',{expression:'(async()=>{'+e+'})()',awaitPromise:true,returnByValue:true})).result;if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
  const ate=async(expr,ms=30000)=>{for(const fim=Date.now()+ms;;){let v;try{v=await js('return '+expr)}catch(e){v=null}if(v)return v;if(Date.now()>fim)throw new Error('não aconteceu em '+ms+' ms: '+expr);await dorme(150)}};
  await cmd('Page.enable');await cmd('Page.navigate',{url:'http://127.0.0.1:'+srv.address().port+'/index.html'});
  await ate('document.readyState==="complete"&&typeof state==="object"');
  setTimeout(()=>catalogo?.sincronizar().catch(()=>{}),700);       // em main.js, 4 s depois de abrir
  return {js,ate,cmd,rede:pedidas,canais,cloud,catalogo,acervo,ud,owner,async fechar(){
    await cmd('Page.navigate',{url:'about:blank'});await dorme(500);catalogo?.parar();falhas?.gravar();
    const saiu=new Promise(r=>ch.once('exit',r));cmd('Browser.close');await Promise.race([saiu,dorme(4000)]);try{ch.kill()}catch{}srv.closeAllConnections();srv.close();await dorme(300);
  }};
}
module.exports={abrir,dorme,PNG,codigo:D};
