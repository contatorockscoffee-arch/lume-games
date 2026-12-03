// 2.4.0: "Tamanho da imagem" nos emuladores (no lugar de "Tela cheia") e "Abertura do console".
// Uso: node test/test-video-240.js <pasta-com-roms-de-teste> [pasta-de-saida]   (LUME_APP_EXE=<exe> testa o empacotado)
// ROMs: homebrew livre (240pee.nes do 240p Test Suite, GPL). Para o PS1 o teste usa um arquivo INVENTADO como jogo e
// outro inventado como BIOS (bytes de teste, não é BIOS de verdade): confere só que a opção certa vai para o núcleo.
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const {applyVideo,pcsx2Ini}=require('../emu-setup');
const root=path.join(__dirname,'..');
const source=path.resolve(process.argv[2]||'');
const out=path.resolve(process.argv[3]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-240-')));
const PORT=9369;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let failures=0;const report=[];
const step=(name,ok,detail)=>{if(!ok)failures++;report.push({name,ok,detail});console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail):'')};
async function cdp(wsUrl){
  const ws=new WebSocket(wsUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();
  ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.id&&pending.has(msg.id)){pending.get(msg.id)(msg);pending.delete(msg.id)}};
  const call=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.result?.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,300));return r.result?.result?.value};
  const shot=async file=>{const r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(file,Buffer.from(r.result.data,'base64'))};
  return {evaluate,call,shot,close:()=>ws.close()};
}
async function list(){try{return await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json()}catch{return []}}
async function waitFor(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){const v=await fn().catch(()=>null);if(v)return v;await sleep(400)}throw new Error('Tempo esgotado: '+label)}
const near=(a,b,tol)=>Math.abs(a-b)<=tol;

(async()=>{
  // ---------- emuladores de PC (arquivos de configuração), sem abrir nada
  {
    const d=fs.mkdtempSync(path.join(os.tmpdir(),'lume-240-pc-'));fs.mkdirSync(path.join(d,'inis'));
    fs.writeFileSync(path.join(d,'inis','PCSX2.ini'),pcsx2Ini('C:\\bios'));
    await applyVideo('pcsx2',d,{consoleId:'ps2',video:{scale:1,intro:true}});
    const t=fs.readFileSync(path.join(d,'inis','PCSX2.ini'),'utf8');
    step('PCSX2: abertura ligada (sem fast boot), pixels inteiros, resto do ini intacto',/EnableFastBoot = false/.test(t)&&/IntegerScaling = true/.test(t)&&/AspectRatio = Auto 4:3\/3:2/.test(t)&&/StartFullscreen = true/.test(t));
    await applyVideo('pcsx2',d,{consoleId:'ps2',video:{scale:2,intro:false}});
    const t2=fs.readFileSync(path.join(d,'inis','PCSX2.ini'),'utf8');
    step('PCSX2: esticar e pular abertura',/AspectRatio = Stretch/.test(t2)&&/EnableFastBoot = true/.test(t2)&&(t2.match(/EnableFastBoot/g)||[]).length===1);
    const sem=await applyVideo('dolphin',d,{consoleId:'gamecube',video:{scale:2,intro:true}});
    fs.mkdirSync(path.join(d,'GC','EUR'),{recursive:true});fs.writeFileSync(path.join(d,'GC','EUR','IPL.bin'),'teste');
    const com=await applyVideo('dolphin',d,{consoleId:'gamecube',video:{scale:0,intro:true}});
    step('Dolphin: esticar/automático e abertura do GameCube só com o IPL da pessoa',sem.join(' ')==='-C GFX.Settings.AspectRatio=3 -C Dolphin.Core.SkipIPL=True'&&com.join(' ')==='-C GFX.Settings.AspectRatio=0 -C Dolphin.Core.SkipIPL=False',{sem,com});
    fs.writeFileSync(path.join(d,'xemu.toml'),"[general]\nshow_welcome = false\n");
    await applyVideo('xemu',d,{consoleId:'xbox',video:{scale:2,intro:false}});
    const x=fs.readFileSync(path.join(d,'xemu.toml'),'utf8');
    step('xemu: esticar e pular abertura, sem apagar outras chaves',/fit = 'stretch'/.test(x)&&/skip_boot_anim = true/.test(x)&&/show_welcome = false/.test(x),x);
  }
  // ---------- app de verdade
  const profile=path.join(out,'perfil'),roms=path.join(out,'roms');
  fs.mkdirSync(path.join(profile,'retro'),{recursive:true});
  fs.writeFileSync(path.join(profile,'retro','config.json'),JSON.stringify({romRoot:roms}));
  fs.mkdirSync(path.join(roms,'nes'),{recursive:true});fs.copyFileSync(path.join(source,'240pee.nes'),path.join(roms,'nes','240pee.nes'));
  fs.mkdirSync(path.join(roms,'ps1','bios'),{recursive:true});
  fs.writeFileSync(path.join(roms,'ps1','Jogo inventado de teste.bin'),Buffer.alloc(2352*20,0));
  fs.writeFileSync(path.join(roms,'ps1','bios','scph5501.bin'),Buffer.alloc(524288,0x5a));   // bytes inventados (não é BIOS)
  const exe=process.env.LUME_APP_EXE;
  const electron=exe||require(path.join(root,'node_modules','electron'));
  const child=spawn(electron,exe?['--remote-debugging-port='+PORT]:['.','--remote-debugging-port='+PORT],{cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:profile,LUME_CONVITE_CONTA:'0'},stdio:'ignore'});
  try{
    const mt=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),30000,'janela');
    const main=await cdp(mt.webSocketDebuggerUrl);
    const games=await waitFor(()=>main.evaluate('window.lumeRetroUi&&window.lumeRetroUi.library&&window.lumeRetroUi.library.games.length>=2?window.lumeRetroUi.library.games.map(g=>({id:g.id,console:g.console})):null'),40000,'biblioteca');
    const nes=games.find(g=>g.console==='nes'),ps1=games.find(g=>g.console==='ps1');
    async function openGame(g){
      const before=new Set((await list()).map(t=>t.id));
      await main.evaluate(`window.lumeRetroUi.play(${JSON.stringify(g.id)}),true`);
      const pt=await waitFor(async()=>(await list()).find(t=>!before.has(t.id)&&t.url.startsWith('lume-retro://app/player.html')),20000,'janela do jogo');
      return cdp(pt.webSocketDebuggerUrl);
    }
    async function closeGame(p){await p.evaluate("window.__lumeRetro.act('exit').catch(()=>{}),true").catch(()=>{});await sleep(1500);p.close()}
    // NES: os 3 tamanhos
    let p=await openGame(nes);
    await waitFor(()=>p.evaluate('window.__lumeRetroStarted===true'),40000,'jogo começou');await sleep(1500);
    const measure=`(()=>{const c=document.querySelector('#game canvas');const r=c.getBoundingClientRect();return {rect:[r.left,r.top,r.width,r.height].map(v=>Math.round(v*10)/10),buf:[c.width,c.height],win:[innerWidth,innerHeight,devicePixelRatio],screen:[screen.width,screen.height],fit:window.__lumeRetro.fit}})()`;
    const m0=await p.evaluate(measure);
    const rows=await p.evaluate("window.__lumeRetro.videoRows().map(r=>r.name+'='+r.value)");
    step('Menu Vídeo: "Tamanho da imagem" no lugar de "Tela cheia"',rows[0]==='Tamanho da imagem=Proporção original'&&!rows.some(r=>/Tela cheia/.test(r)),rows);
    step('Janela do jogo em tela cheia',m0.win[0]===m0.screen[0]&&m0.win[1]===m0.screen[1],{janela:m0.win,tela:m0.screen});
    const [gw,gh,aspect]=m0.fit.game;
    step('Proporção original: imagem na proporção do console, centralizada, encostando em cima e embaixo',near(m0.rect[2]/m0.rect[3],aspect,0.01)&&near(m0.rect[3],m0.win[1],1)&&near(m0.rect[0]*2+m0.rect[2],m0.win[0],2),{rect:m0.rect,aspecto:aspect});
    await p.shot(path.join(out,'240-1-original.png'));
    await p.evaluate("window.__lumeRetro.changeVideo('scale',1)");await sleep(800);
    const m1=await p.evaluate(measure);
    const physH=Math.round(m1.rect[3]*m1.win[2]);
    step('Pixels inteiros: altura múltipla exata da altura do jogo (em pixels da tela)',physH%gh===0&&physH<=m1.win[1]*m1.win[2]&&near(m1.rect[2]/m1.rect[3],aspect,0.01),{alturaFisica:physH,altJogo:gh,vezes:physH/gh});
    await p.shot(path.join(out,'240-2-pixels-inteiros.png'));
    await p.evaluate("window.__lumeRetro.changeVideo('scale',1)");await sleep(800);
    const m2=await p.evaluate(measure);
    step('Esticar: imagem ocupa a tela inteira; o tamanho interno continua na proporção do jogo',near(m2.rect[2],m2.win[0],1)&&near(m2.rect[3],m2.win[1],1)&&near(m2.buf[0]/m2.buf[1],aspect,0.01),{rect:m2.rect,interno:m2.buf});
    await p.shot(path.join(out,'240-3-esticar.png'));
    await closeGame(p);
    // salvo por console: reabre já esticado; Configurações mostra o mesmo valor
    p=await openGame(nes);
    await waitFor(()=>p.evaluate('window.__lumeRetroStarted===true'),40000,'jogo começou (2)');await sleep(1500);
    const again=await p.evaluate(measure);
    step('Escolha salva por console: ao abrir de novo, continua "Esticar"',again.fit.scale===2&&near(again.rect[2],again.win[0],1),again.fit);
    await closeGame(p);
    await main.evaluate("(()=>{const g=document.getElementById('loginGate');if(g){g.hidden=true;document.body.classList.remove('gate-on');for(const n of document.body.children)n.inert=false}return true})()");
    await main.evaluate("window.lumeNav.show('configuracoes'),true");
    await main.evaluate("document.getElementById('emuSetCores').open=true,true");
    const sel=await waitFor(()=>main.evaluate(`(()=>{const s=document.querySelector('[data-emuset-scale="nes"]');return s?{valor:s.value,opcoes:[...s.options].map(o=>o.text)}:null})()`),20000,'seletor nes');
    step('Configurações › Emuladores mostra o mesmo valor (NES: Esticar na tela)',sel.valor==='2'&&sel.opcoes.length===3,sel);
    await main.evaluate(`(()=>{const s=document.querySelector('[data-emuset-scale="nes"]');s.value='0';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);await sleep(600);
    const saved=await main.evaluate("window.desktop.retroVideoGet().then(v=>({nes:v.nes.scale,ps2:v.ps2.support.scales,gc:v.gamecube.support,switch:v.switch?.support?.scales}))");
    step('Trocar em Configurações grava; emuladores de PC só mostram o que o emulador tem',saved.nes===0&&saved.ps2.join()==='0,1,2'&&saved.gc.scales.join()==='0,2'&&saved.gc.intro==='ipl'&&(!saved.switch||saved.switch.length===0),saved);
    const ps2row=await main.evaluate(`[...document.querySelectorAll('[data-emuset-scale="ps2"] option')].map(o=>o.text).join('|')+' / abertura='+Boolean(document.querySelector('[data-emuset-intro="ps2"]'))`);
    step('PS2 em Configurações: 3 tamanhos e "Abertura"',ps2row==='Proporção original|Pixels inteiros|Esticar na tela / abertura=true',ps2row);
    await main.shot(path.join(out,'240-4-configuracoes.png'));
    // PS1 com BIOS (inventada): a abertura vai ligada para o núcleo; desligada quando a pessoa escolhe "Pular"
    p=await openGame(ps1);await sleep(2500);
    const intro=await p.evaluate("({opcao:window.EJS_defaultOptions&&window.EJS_defaultOptions.pcsx_rearmed_show_bios_bootlogo,bios:Boolean(window.EJS_biosUrl),linhas:window.__lumeRetro.videoRows().map(r=>r.name+'='+r.value)})");
    step('PS1 com BIOS da pessoa: abertura ligada por padrão e opção no menu Vídeo',intro.opcao==='enabled'&&intro.bios&&intro.linhas.includes('Abertura do console=Mostrar'),intro);
    await p.evaluate("window.__lumeRetro.changeVideo('intro',1)").catch(()=>{});await sleep(500);
    await closeGame(p);
    const after=await main.evaluate("window.desktop.retroVideoGet().then(v=>v.ps1.intro)");
    p=await openGame(ps1);await sleep(2500);
    const intro2=await p.evaluate("window.EJS_defaultOptions&&window.EJS_defaultOptions.pcsx_rearmed_show_bios_bootlogo");
    step('PS1: "Pular" fica salvo e a próxima abertura vai sem o logo',after===false&&intro2==='disabled',{salvo:after,opcao:intro2});
    await closeGame(p);
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{fs.writeFileSync(path.join(out,'resultado-240.json'),JSON.stringify(report,null,2));child.kill()}
  console.log(failures?failures+' falha(s).':'TESTE 2.4.0 OK');
  process.exit(failures?1:0);
})();
