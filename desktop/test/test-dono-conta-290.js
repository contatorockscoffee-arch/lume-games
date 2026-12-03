// 2.9.0: o modo dono liga pela CONTA administradora (account.admin do /profile; o servidor define o admin pelo ID em LUME_ADMIN_IDS).
// Servidor lume-api LOCAL e "internet" local, com contas, jogos e capas INVENTADOS. Sem owner.json.
// Uso: node test/test-dono-conta-290.js [pasta-de-saida]      LUME_APP_EXE=<exe> testa o app empacotado
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const http=require('http');
const zlib=require('zlib');
const crypto=require('crypto');
const root=path.join(__dirname,'..');
const out=path.resolve(process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-290-')));
const serverJs=path.resolve(process.env.LUME_API_SERVER||path.join(root,'..','lume-api-repo','cloud','server.js'));
const PORT=9375,API_PORT=41000+Math.floor(Math.random()*9000),API='http://127.0.0.1:'+API_PORT;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let failures=0;const report=[];
const step=(name,ok,detail)=>{if(!ok)failures++;report.push({name,ok,detail});console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail).slice(0,380):'')};
async function cdp(wsUrl){
  const ws=new WebSocket(wsUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();const errors=[];
  ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails?.exception?.description||msg.params.exceptionDetails?.text);if(msg.id&&pending.has(msg.id)){pending.get(msg.id)(msg);pending.delete(msg.id)}};
  const call=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.result?.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,300));return r.result?.result?.value};
  const shot=async file=>{const r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(file,Buffer.from(r.result.data,'base64'))};
  return {evaluate,call,shot,errors,close:()=>ws.close()};
}
async function list(){try{return await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json()}catch{return []}}
async function waitFor(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){const v=await fn().catch(()=>null);if(v)return v;await sleep(300)}throw new Error('Tempo esgotado: '+label)}
async function api(method,route,{token,body}={}){const r=await fetch(API+route,{method,headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json().catch(()=>({}))}}
function png(w,h,seed){
  const hs=crypto.createHash('sha1').update(seed).digest();const raw=Buffer.alloc((w*3+1)*h);
  for(let y=0;y<h;y++){raw[y*(w*3+1)]=0;for(let x=0;x<w;x++){const o=y*(w*3+1)+1+x*3;raw[o]=hs[0];raw[o+1]=hs[1]+y%40;raw[o+2]=hs[2]}}
  const tbl=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
  const crc=b=>{let c=0xffffffff;for(const x of b)c=tbl[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0};
  const chunk=(t,d)=>{const tb=Buffer.from(t),len=Buffer.alloc(4),cc=Buffer.alloc(4);len.writeUInt32BE(d.length);cc.writeUInt32BE(crc(Buffer.concat([tb,d])));return Buffer.concat([len,tb,d,cc])};
  const ih=Buffer.alloc(13);ih.writeUInt32BE(w,0);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
// "internet" inventada: só conta os pedidos (tudo responde vazio)
const hits=[];
const mock=http.createServer((q,r)=>{hits.push(decodeURIComponent(q.url));r.setHeader('content-type','application/json');r.end(q.url.startsWith('/wiki/')?JSON.stringify({query:{pages:[]}}):'[]')});
const ITEMS=[
  {key:'um',title:'Jogo Inventado Um (USA)',hints:'NES',file:'Jogo Inventado Um (USA).nes'},
  {key:'dois',title:'Jogo Inventado Dois',serial:'CUSA99002',hints:'PS4',file:'Jogo Inventado Dois [CUSA99002] [1.00].pkg'}
].map((x,i)=>({id:'teste::'+x.key,sourceId:'teste-inventado.json',title:x.title,creator:x.serial||'',serial:x.serial||'',version:'',region:'',type:'jogos',contentKind:'',platformHints:x.hints,cover:'',description:'',
  files:[{name:x.file,size:1048576*(i+3),url:'https://example.invalid/'+i,source:'original'}],formats:[x.file.split('.').pop().toUpperCase()],totalSize:1048576*(i+3),addedAt:Date.now()-i*1000}));
const DESC='Aventura inventada em que o jogador atravessa fases coloridas; descrição que veio no pacote.';
const CONTROLES=['#bulkMetadata','#stopCovers','#coverStats','#coverTrack','#settingsStatus','#gamesKey','#lojaCoverRun','#lojaCoverReport','#lojaInfoRun','#lojaInfoFolder','#lojaCoverBox'];
const COVER_HIT=/./;      // qualquer pedido à "internet" inventada conta (o app comum não pode fazer nenhum)

(async()=>{
  await new Promise(r=>mock.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+mock.address().port;
  fs.mkdirSync(out,{recursive:true});
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-290-api-'));const SECRET='teste-290-'+Date.now();let server=null;
  async function startServer(extra={}){if(server){server.kill();await sleep(300)}server=spawn(process.execPath,[serverJs],{env:{...process.env,PORT:String(API_PORT),LUME_DB:path.join(dataDir,'db.json'),LUME_SESSION_SECRET:SECRET,...extra},stdio:'ignore'});for(let i=0;i<50;i++){try{if((await fetch(API+'/health')).ok)break}catch{}await sleep(100)}}
  // pacote com 1 capa e 1 descrição (e o resto sem nada)
  const pacote=path.join(out,'pacote','capas');fs.rmSync(path.join(out,'pacote'),{recursive:true,force:true});fs.mkdirSync(path.join(pacote,'img'),{recursive:true});
  fs.writeFileSync(path.join(pacote,'img','0123456789abcdef.jpg'),png(240,320,'pacote'));
  fs.writeFileSync(path.join(pacote,'indice.json'),JSON.stringify({v:1,capas:{'rom/nes/jogoinventadoum':'0123456789abcdef'},ids:{'0123456789abcdef':{w:240,h:320,origem:'manual',fonte:'teste'}},gerados:[]}));
  fs.writeFileSync(path.join(pacote,'descricoes.json'),JSON.stringify({v:1,itens:{'nes:jogoinventadoum':{descricao:DESC,fonte:'Wikipédia',url:'https://pt.wikipedia.org/wiki/Jogo_Inventado_Um',idioma:'pt'}}}));
  const profile=path.join(out,'perfil');fs.rmSync(profile,{recursive:true,force:true});fs.mkdirSync(path.join(profile,'retro'),{recursive:true});
  const roms=path.join(out,'roms');fs.rmSync(roms,{recursive:true,force:true});fs.mkdirSync(path.join(roms,'nes'),{recursive:true});
  fs.writeFileSync(path.join(roms,'nes','Jogo Inventado Um (USA).nes'),Buffer.alloc(64,1));fs.writeFileSync(path.join(roms,'nes','Outro Sem Pacote (USA).nes'),Buffer.alloc(64,2));
  fs.writeFileSync(path.join(profile,'retro','config.json'),JSON.stringify({romRoot:roms}));
  const catFile=path.join(out,'catalogo-inventado.json');fs.writeFileSync(catFile,JSON.stringify(ITEMS));
  let child=null;
  async function launch(apiUrl){
    const exe=process.env.LUME_APP_EXE;
    child=spawn(exe||require(path.join(root,'node_modules','electron')),exe?['--remote-debugging-port='+PORT]:['.','--remote-debugging-port='+PORT],{cwd:root,
      env:{...process.env,LUME_HOMEBREW_USER_DATA:profile,LUME_CONVITE_CONTA:'0',LUME_API_URL:apiUrl,LUME_CATALOGO_TESTE:catFile,LUME_LOJA_CAPAS_TESTE:base,LUME_CAPAS_PACOTE:pacote,LUME_OWNER_PASTA:path.join(out,'banco-dono')},stdio:'ignore'});
    const target=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),40000,'janela');
    const m=await cdp(target.webSocketDebuggerUrl);await m.call('Runtime.enable');
    await waitFor(()=>m.evaluate("Boolean(window.lumeNav&&window.lumeLoja&&window.lumeOwner&&window.lumeProfile&&document.body.dataset.catalogoTeste)"),40000,'tela');
    await m.call('Emulation.setDeviceMetricsOverride',{width:1600,height:950,deviceScaleFactor:1,mobile:false});
    return m;
  }
  const stop=async m=>{try{m.close()}catch{};try{child.kill()}catch{};await sleep(1500)};
  const login=async(m,email)=>{
    await m.evaluate("window.desktop.cloudLogout().then(()=>true,()=>true)");
    await m.evaluate("window.desktop.cloudLogin("+JSON.stringify(email)+",'senha-de-teste-123').then(()=>true)");
    await waitFor(()=>m.evaluate("!document.body.classList.contains('gate-on')&&window.lumeProfile.connected"),20000,'login '+email);
    await m.evaluate("document.body.classList.remove('gate-on'),document.getElementById('loginGate').hidden=true,true");
    await sleep(800);
  };
  const ownerOn=m=>m.evaluate("document.body.classList.contains('owner-on')");
  const visiveis=m=>m.evaluate("(()=>{document.getElementById('settingsDialog').showModal();const sel="+JSON.stringify(CONTROLES)+";const r=sel.map(s=>{const e=document.querySelector(s);return e?{s,v:e.offsetParent!==null||getComputedStyle(e).display!=='none'&&e.getClientRects().length>0}:{s,v:false,falta:true}});document.getElementById('settingsDialog').close();return r})()");
  const estado=()=>{try{return JSON.parse(fs.readFileSync(path.join(profile,'owner-estado.json'),'utf8'))}catch{return null}};
  let m;
  try{
    await startServer();
    const reg=async email=>{const a=(await api('POST','/auth/register',{body:{email,password:'senha-de-teste-123'}})).data;await api('PUT','/profile',{token:a.token,body:{nickname:email.split('@')[0],avatar:'lume-panda',color:'#63e6ff'}});return a};
    const dono=await reg('dono@teste.invalid'),comum=await reg('comum@teste.invalid');
    const donoId=(await api('GET','/profile',{token:dono.token})).data.account.id,comumId=(await api('GET','/profile',{token:comum.token})).data.account.id;
    step('Servidor: sem LUME_ADMIN_IDS ninguém é administrador',(await api('GET','/profile',{token:dono.token})).data.account.admin!==true);
    await startServer({LUME_ADMIN_IDS:donoId});       // admin = ID da conta, nunca e-mail
    step('Servidor: com LUME_ADMIN_IDS=<ID> só essa conta é administradora',(await api('GET','/profile',{token:dono.token})).data.account.admin===true&&(await api('GET','/profile',{token:comum.token})).data.account.admin!==true);

    // ================= FASE 1: conta COMUM (nenhuma busca, nenhuma chamada externa)
    m=await launch(API);
    await login(m,'comum@teste.invalid');
    await m.evaluate("window.lumeNav.show('loja'),true");await sleep(8000);                // tempo de sobra para qualquer busca automática começar
    const st1=await m.evaluate("window.desktop.ownerStatus()");
    step('Conta comum: modo dono desligado e o corpo da página não tem owner-on',st1.owner===false&&!(await ownerOn(m))&&estado()?.admin!==true,{st1,estado:estado()});
    const vis1=await visiveis(m);
    step('Conta comum: somem "Sincronizar todas as capas", a chave do TheGamesDB, os contadores e os botões de capas/descrições',vis1.every(x=>!x.v),vis1.filter(x=>x.v));
    const bloq=await m.evaluate("(async()=>{const r={};r.covers=await window.desktop.lojaCoversFill([{key:'ps4:CUSA99002',serial:'CUSA99002',platform:'ps4',kind:'game',names:['Jogo Inventado Dois'],label:'x'}],{});r.info=await window.desktop.lojaInfoFill([{chave:'nes:x',nome:'Jogo X',console:'NES'}],{});r.meta=await window.desktop.lookupGame('','Jogo Inventado Dois',true,'CUSA99002');r.owner=await window.desktop.ownerAuto([],{}).then(()=>'aceitou',e=>String(e.message).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,''));return r})()");
    step('Conta comum: as buscas (capas da Loja, descrições, Wikipédia/PlayStation Store/TheGamesDB) e as ações do dono são recusadas no próprio app',bloq.covers?.bloqueado===true&&bloq.info?.bloqueado===true&&Array.isArray(bloq.meta)&&bloq.meta.length===0&&/desligado/.test(bloq.owner),bloq);
    const libIds=await m.evaluate("window.desktop.retroLibrary().then(l=>Object.fromEntries(l.games.map(g=>[g.base,g.id])))");
    const comPacote=await m.evaluate("window.desktop.retroCover("+JSON.stringify(libIds['Jogo Inventado Um (USA)'])+")");
    const semPacote=await m.evaluate("window.desktop.retroCover("+JSON.stringify(libIds['Outro Sem Pacote (USA)'])+")");
    step('Conta comum: a biblioteca local usa a capa do pacote e, sem capa no pacote, NÃO busca (nada sai da máquina)',/\/capas\/img\//.test(comPacote||'')&&semPacote==='',{comPacote:/capas/.test(comPacote||''),semPacote});
    step('Conta comum: ZERO pedidos à internet (Wikipédia, PlayStation Store, libretro, TheGamesDB)',hits.length===0,hits.slice(0,3));
    // o que vem no pacote aparece (capa e descrição, com a fonte)
    await m.evaluate("(()=>{const b=[...document.querySelectorAll('#lojaSections button')].find(x=>/ROMs/.test(x.textContent));b&&b.click();return true})()");await sleep(800);
    await m.evaluate("(()=>{const b=[...document.querySelectorAll('#lojaSections button')].find(x=>/Jogos/.test(x.textContent));b&&b.click();return true})()");await sleep(800);
    await m.evaluate("openDetails('teste::um'),true");await sleep(800);
    const pk=await m.evaluate("(()=>{const b=document.getElementById('detailsContent');return {capa:b.querySelector('.details-cover')?.src.includes('/capas/img/'),desc:b.querySelector('.details-description')?.textContent||'',fonte:b.querySelector('.loja-fonte')?.textContent||'',buscar:[...b.querySelectorAll('button')].filter(x=>/Buscar capa e dados/.test(x.textContent)).map(x=>getComputedStyle(x).display)}})()");
    step('Conta comum usa o que vem no pacote: capa, descrição curta e "Fonte: Wikipédia"; o botão "Buscar capa e dados" não aparece',pk.capa===true&&pk.desc===DESC&&/^Fonte: Wikipédia/.test(pk.fonte)&&pk.buscar.every(d=>d==='none'),pk);
    await m.shot(path.join(out,'290-1-comum-painel.png'));
    await m.evaluate("document.getElementById('detailsDialog').close(),true");
    // perfil: ID da conta + copiar + aviso
    await m.evaluate("document.getElementById('accountChip').click(),true");
    await waitFor(()=>m.evaluate("document.getElementById('profileDialog').open&&document.getElementById('profileAccountId').textContent!=='—'"),10000,'perfil');
    const per1=await m.evaluate("({id:document.getElementById('profileAccountId').textContent,copiar:Boolean(document.getElementById('profileCopyId')),nota:document.getElementById('profileAdminNote').textContent,notaVisivel:!document.getElementById('profileAdminNote').hidden})");
    step('Perfil mostra o ID da conta com o botão Copiar e explica o que falta para virar administrador (variável do servidor, pelo ID)',per1.id===comumId&&per1.copiar&&per1.notaVisivel&&/LUME_ADMIN_IDS/.test(per1.nota)&&/Conta comum/.test(per1.nota),per1);
    await m.shot(path.join(out,'290-2-comum-perfil.png'));
    await m.evaluate("document.getElementById('profileDialog').close(),true");
    await stop(m);

    // ================= FASE 2: conta ADMINISTRADORA liga o modo dono (sem owner.json)
    m=await launch(API);
    const antes=hits.length;
    await login(m,'dono@teste.invalid');
    await waitFor(()=>ownerOn(m),15000,'owner-on');
    const st2=await m.evaluate("window.desktop.ownerStatus()");
    step('Conta administradora: o modo dono liga pela conta (origem "conta"), sem owner.json, e a conta fica lembrada neste PC',st2.owner===true&&st2.origem==='conta'&&!fs.existsSync(path.join(profile,'owner.json'))&&estado()?.admin===true&&estado()?.id===donoId,{st2,estado:estado()});
    await sleep(500);
    const vis2=await visiveis(m);
    step('Conta administradora: os controles de busca aparecem em Configurações › Capas',vis2.filter(x=>['#bulkMetadata','#gamesKey','#lojaCoverRun','#lojaInfoRun','#lojaCoverBox'].includes(x.s)).every(x=>x.v),vis2.filter(x=>!x.v).map(x=>x.s));
    await waitFor(async()=>hits.length>antes,40000,'busca do dono');
    step('Conta administradora: a busca automática de capas/descrições roda (há pedidos à internet inventada)',hits.length>antes,hits.length-antes);
    await m.evaluate("document.getElementById('accountChip').click(),true");
    await waitFor(()=>m.evaluate("document.getElementById('profileDialog').open&&document.getElementById('profileAccountId').textContent!=='—'"),10000,'perfil admin');
    const per2=await m.evaluate("({id:document.getElementById('profileAccountId').textContent,nota:document.getElementById('profileAdminNote').textContent})");
    step('Perfil da administradora: mostra o ID e diz que o modo dono e a moderação estão ligados',per2.id===donoId&&/administradora/.test(per2.nota)&&/modo dono/.test(per2.nota),per2);
    await m.evaluate("document.getElementById('profileDialog').close(),true");
    step('Sem erros de JavaScript (fases 1 e 2)',m.errors.length===0,m.errors.slice(0,3));
    await stop(m);

    // ================= FASE 3: sem internet e sem login, o app lembra que a conta é administradora
    m=await launch('http://127.0.0.1:9');
    await waitFor(()=>ownerOn(m),15000,'owner-on offline');
    const st3=await m.evaluate("window.desktop.ownerStatus()");
    step('Sem internet e sem conta conectada: o modo dono continua disponível (lembrado neste PC)',st3.owner===true&&(await ownerOn(m))&&(await visiveis(m)).filter(x=>x.s==='#lojaCoverBox').every(x=>x.v),st3);
    await stop(m);

    // ================= FASE 4: uma conta COMUM entra neste mesmo PC: o modo dono desliga
    m=await launch(API);
    await login(m,'comum@teste.invalid');
    await waitFor(async()=>!(await ownerOn(m)),15000,'owner-off');
    const st4=await m.evaluate("window.desktop.ownerStatus()");
    step('Entrar com uma conta comum neste PC desliga o modo dono (a administradora é a única dona)',st4.owner===false&&estado()?.admin===false,{st4,estado:estado()});
    step('Sem erros de JavaScript (fases 3 e 4)',m.errors.length===0,m.errors.slice(0,3));
    await stop(m);
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{fs.writeFileSync(path.join(out,'resultado-dono-290.json'),JSON.stringify(report,null,2));try{m?.close()}catch{};try{child?.kill()}catch{};try{server?.kill()}catch{};mock.close();fs.rmSync(dataDir,{recursive:true,force:true})}
  console.log(failures?failures+' falha(s).':'DONO PELA CONTA 2.9.0 OK');
  process.exit(failures?1:0);
})();
