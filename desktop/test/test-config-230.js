// 2.3.0: Configurações (sem Fontes, Sincronizar todas as capas, Emuladores), layout (estrela, selo do card) e fluidez.
// Não olha conteúdo do catálogo: usa só contagens, posições e tempos. A busca de capas é testada com uma função falsa
// no lugar da consulta à PlayStation Store (nada sai para a internet nesse passo).
// Uso: node test/test-config-230.js [pasta-de-saida]   (LUME_APP_EXE=<exe> testa o empacotado)
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const root=path.join(__dirname,'..');
const out=path.resolve(process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-230-')));
const PORT=9368;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let failures=0;const report=[];
const step=(name,ok,detail)=>{if(!ok)failures++;report.push({name,ok,detail});console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail):'')};
async function cdp(wsUrl){
  const ws=new WebSocket(wsUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();const errors=[];
  ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails?.exception?.description||msg.params.exceptionDetails?.text);if(msg.id&&pending.has(msg.id)){pending.get(msg.id)(msg);pending.delete(msg.id)}};
  const call=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.result?.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,1500));return r.result?.result?.value};
  const shot=async file=>{const r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(file,Buffer.from(r.result.data,'base64'))};
  return {evaluate,call,shot,errors};
}
async function list(){try{return await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json()}catch{return []}}
async function waitFor(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){const v=await fn().catch(()=>null);if(v)return v;await sleep(300)}throw new Error('Tempo esgotado: '+label)}

(async()=>{
  const profile=path.join(out,'perfil');fs.mkdirSync(profile,{recursive:true});fs.writeFileSync(path.join(profile,'owner.json'),'{}');   // 2.9.0: sincronizar capas é do dono
  const exe=process.env.LUME_APP_EXE;
  const electron=exe||require(path.join(root,'node_modules','electron'));
  const child=spawn(electron,exe?['--remote-debugging-port='+PORT]:['.','--remote-debugging-port='+PORT],{cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:profile,LUME_CONVITE_CONTA:'0'},stdio:'ignore'});
  try{
    const target=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),30000,'janela');
    const m=await cdp(target.webSocketDebuggerUrl);
    await m.call('Runtime.enable');
    await m.call('Emulation.setDeviceMetricsOverride',{width:1600,height:950,deviceScaleFactor:1,mobile:false});
    await waitFor(()=>m.evaluate('Boolean(window.lumeNav&&window.lumeCovers)'),30000,'tela');
    await waitFor(()=>m.evaluate('state.items.length>100'),40000,'catálogo');
    await sleep(1500);
    await m.evaluate("(()=>{const g=document.getElementById('loginGate');if(g){g.hidden=true;document.body.classList.remove('gate-on');for(const n of document.body.children)n.inert=false}return true})()");
    // ---------- Configurações
    await m.evaluate("window.lumeNav.show('configuracoes'),true");await sleep(1500);
    const cfg=await m.evaluate(`(()=>{const vis=el=>Boolean(el&&el.getClientRects().length&&!el.closest('[hidden]'));const btn=document.getElementById('bulkMetadata');
      return {fontes:vis(document.getElementById('sourceHeading')),fontesNoDom:Boolean(document.getElementById('sourceList')),archive:vis(document.getElementById('archiveLogin')),
        capas:btn?.textContent,capasVisivel:vis(btn)&&Boolean(btn.closest('#settingsPage')),stats:document.getElementById('coverStats')?.textContent||'',
        bp:vis(document.getElementById('bpToggle')),conta:vis(document.getElementById('accountSettings')),atualizacoes:vis(document.getElementById('updateCheckNow')),pasta:vis(document.getElementById('chooseDownloadFolder')),
        transborda:[...document.querySelectorAll('#settingsPage .source-settings')].filter(s=>s.scrollWidth>s.clientWidth+2).map(s=>s.querySelector('h3')?.textContent)}})()`);
    step('"Fontes do catálogo" não aparece (continua no app, escondido)',!cfg.fontes&&cfg.fontesNoDom,{visivel:cfg.fontes});
    step('Continuam: Big Picture, Conta Lume, Atualizações, Downloads no computador, Internet Archive',cfg.bp&&cfg.conta&&cfg.atualizacoes&&cfg.pasta&&cfg.archive,cfg);
    step('Botão "Sincronizar todas as capas" em Capas e metadados, com a contagem',cfg.capas==='Sincronizar todas as capas'&&cfg.capasVisivel&&/sem capa/.test(cfg.stats),{botao:cfg.capas,contagem:cfg.stats});
    step('Nenhum quadro de Configurações com texto vazando',!cfg.transborda.length,cfg.transborda);
    await waitFor(()=>m.evaluate("document.querySelectorAll('#emuSetExternalRows .emu-set-row').length>0"),20000,'emuladores');
    const emu=await m.evaluate("({pc:document.querySelectorAll('#emuSetExternalRows .emu-set-row').length,nucleos:document.querySelectorAll('#emuSetCoresRows .emu-set-row').length,configurar:document.querySelectorAll('#emuSetExternalRows [data-emuset=\"open-emu\"]').length,bios:document.querySelectorAll('#emuSetExternalRows [data-emuset=\"bios\"]').length,jogarCom:document.querySelectorAll('#emuSetControls [data-emuset-ctl]').length,pastaRoms:document.getElementById('emuSetRoot').textContent})");
    step('Configurações › Emuladores: emuladores de PC, núcleos, jogar com e pasta das ROMs',emu.pc>=9&&emu.nucleos>=40&&emu.configurar>=8&&emu.bios===2&&emu.jogarCom===3&&emu.pastaRoms.length>3,emu);
    await m.shot(path.join(out,'230-configuracoes.png'));
    // ---------- Sincronizar todas as capas (consulta falsa: nada vai para a internet)
    const covers=await m.evaluate(`(async()=>{
      const before=window.lumeCovers.stats();
      const fake={id:'teste-230:capa',title:'Jogo de Teste 230',type:'jogos',serial:'CUSA99999',cover:'',files:[],formats:[],totalSize:0,addedAt:Date.now()};
      const other={id:'teste-230:wiki',title:'Outro Teste 230',type:'jogos',serial:'',cover:'',files:[],formats:[],totalSize:0,addedAt:Date.now()};
      state.items.push(fake,other);
      const seen=[];const original=lookup;
      lookup=async(item)=>{seen.push(item.id);if(item.id==='teste-230:capa')return [{id:'sony:CUSA99999',title:'Jogo de Teste 230™ (nome diferente)',cover:'https://image.api.playstation.com/teste.png',sourceUrl:'https://store.playstation.com/x'}];return []};
      const t=performance.now();
      try{await window.lumeCovers.sync()}finally{lookup=original}
      const r={antes:before,depois:window.lumeCovers.stats(),consultados:seen.length,capaNova:fake.cover,fonte:fake.providerSource,status:document.getElementById('settingsStatus').textContent,ms:Math.round(performance.now()-t)};
      state.items=state.items.filter(i=>i!==fake&&i!==other);return r})()`);
    step('Sincronizar todas as capas: consulta só as que faltam e aceita a capa da PlayStation Store pelo CUSA (mesmo com nome diferente)',covers.capaNova==='https://image.api.playstation.com/teste.png'&&covers.consultados>=covers.antes.missing-5&&/Pronto/.test(covers.status),covers);
    // ---------- Loja: estrela e selo
    await m.evaluate("window.lumeNav.show('loja'),true");await sleep(1500);
    const card=await m.evaluate(`(()=>{const c=document.querySelector('#grid .media-card');const st=c.querySelector('.favorite-toggle');const svg=st.querySelector('svg');const a=st.getBoundingClientRect(),b=svg.getBoundingClientRect();
      const sel=c.querySelector('.queue-select')?.getBoundingClientRect(),type=c.querySelector('.card-type').getBoundingClientRect();
      return {svg:Boolean(svg),dx:Math.abs((a.x+a.width/2)-(b.x+b.width/2)),dy:Math.abs((a.y+a.height/2)-(b.y+b.height/2)),sobrepoe:sel?!(sel.right<=type.left||type.right<=sel.left||sel.bottom<=type.top||type.bottom<=sel.top):false,blur:[...document.querySelectorAll('#grid *')].filter(e=>getComputedStyle(e).backdropFilter!=='none').length}})()`);
    step('Estrela desenhada e centralizada na bolinha',card.svg&&card.dx<0.6&&card.dy<0.6,card);
    step('Selo do console não fica embaixo do quadradinho de seleção',!card.sobrepoe,card);
    step('Cards sem desfoque de fundo (rolagem leve)',card.blur===0,{elementos:card.blur});
    // ---------- Fluidez
    const perf=await m.evaluate(`(async()=>{
      const frames=async(n,fn)=>{const ds=[];let last=performance.now();for(let i=0;i<n;i++){await new Promise(r=>requestAnimationFrame(r));const now=performance.now();ds.push(now-last);last=now;fn&&fn(i)}ds.sort((a,b)=>a-b);return {mediana:Math.round(ds[Math.floor(n/2)]*10)/10,p95:Math.round(ds[Math.floor(n*.95)]*10)/10}};
      window.scrollTo(0,0);const rolagem=await frames(120,()=>window.scrollBy(0,60));window.scrollTo(0,0);
      const tick=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));
      let t=performance.now();[...document.querySelectorAll('#lojaSections [data-loja-section]')][1]?.click();await tick();const filtro=performance.now()-t;
      [...document.querySelectorAll('#lojaSections [data-loja-section]')][0]?.click();await tick();
      t=performance.now();render();await tick();const redesenho=performance.now()-t;
      t=performance.now();document.querySelector('#grid .media-card').click();await tick();const detalhes=performance.now()-t;document.querySelector('dialog[open]')?.close();
      return {rolagem,filtroMs:Math.round(filtro),redesenhoMs:Math.round(redesenho),detalhesMs:Math.round(detalhes)}})()`);
    step('Rolagem fluida na Loja (~60 quadros/s)',perf.rolagem.mediana<20&&perf.rolagem.p95<26,perf.rolagem);
    step('Filtro, redesenho e abrir card rápidos (< 350 ms)',perf.filtroMs<350&&perf.redesenhoMs<350&&perf.detalhesMs<350,perf);
    // ---------- Botões de download respondem na hora (fila do PC)
    const dl=await m.evaluate(`(async()=>{
      const job={id:'teste-230-job',status:'paused',item:{id:'x',title:'Teste 230'},file:{name:'teste.pkg',size:1},directory:'',message:'Pausado.'};
      desktopQueue.push(job);renderDesktopQueue();window.lumeNav.show('downloads');await new Promise(r=>setTimeout(r,300));
      const btn=document.querySelector('[data-queue-action="cancel"][data-job-id="teste-230-job"]');const exists=Boolean(btn);
      const t=performance.now();btn?.click();const gone=!desktopQueue.includes(job);const ms=Math.round(performance.now()-t);
      desktopQueue=desktopQueue.filter(j=>j!==job);saveDesktopQueue();renderDesktopQueue();return {exists,gone,ms}})()`);
    step('Cancelar na fila de downloads responde na hora',dl.exists&&dl.gone&&dl.ms<100,dl);
    await m.evaluate("window.lumeNav.show('games'),true");await sleep(600);
    await m.shot(path.join(out,'230-games.png'));
    const footer=await m.evaluate("(()=>{const f=document.querySelector('body>footer').getBoundingClientRect();return Math.round(window.innerHeight-f.bottom)})()");
    step('Rodapé encostado no fim da tela em página curta',footer<=1,{folgaPx:footer});
    step('Sem erros de JavaScript durante o teste',m.errors.length===0,m.errors.slice(0,3));
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{fs.writeFileSync(path.join(out,'resultado-230.json'),JSON.stringify(report,null,2));child.kill()}
  console.log(failures?failures+' falha(s).':'TESTE 2.3.0 OK');
  process.exit(failures?1:0);
})();
