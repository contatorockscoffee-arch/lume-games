// Emuladores de PC que vêm com o Lume (PCSX2, RPCS3, Dolphin, Cemu, Azahar, Flycast, xemu).
// Uso: node test/test-emuladores.js [pasta-de-saida]
// Para cada console: cria um arquivo FALSO com o nome do jogo (não é jogo), manda "Jogar", confere que o processo do
// emulador abriu com o caminho do jogo na linha de comando e que as configurações ficaram na pasta de dados do Lume
// (modo portátil). Depois fecha o emulador. Não baixa nada, não usa BIOS nem jogos de verdade.
const {spawn,execFileSync}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const {CONSOLES}=require('../retro-consoles');

const root=path.join(__dirname,'..');
const out=path.resolve(process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-emus-')));
const profile=path.join(out,'perfil'),roms=path.join(out,'roms');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const PORT=9364;let failures=0;const report=[];
const step=(name,ok,detail)=>{if(!ok)failures++;report.push({name,ok,detail});console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail):'')};
async function cdp(wsUrl){
  const ws=new WebSocket(wsUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();
  ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.id&&pending.has(msg.id)){pending.get(msg.id)(msg);pending.delete(msg.id)}};
  const call=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});return r.result?.result?.value};
  const shot=async file=>{const r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(file,Buffer.from(r.result.data,'base64'));return file};
  return {evaluate,shot};
}
async function list(){try{return await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json()}catch{return []}}
async function waitFor(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){const v=await fn().catch(()=>null);if(v)return v;await sleep(500)}throw new Error('Tempo esgotado: '+label)}
// Processos cuja linha de comando contém um texto (PowerShell/CIM).
function processesWith(text){
  const ps='Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like \'*'+text.replace(/'/g,"''")+'*\' -and $_.Name -ne \'powershell.exe\' } | ForEach-Object { \"$($_.ProcessId)|$($_.Name)|$($_.ExecutablePath)\" }';
  try{return execFileSync('powershell',['-NoProfile','-Command',ps],{encoding:'utf8'}).split(/\r?\n/).filter(Boolean).map(l=>{const [pid,name,exe]=l.split('|');return {pid,name,exe}})}catch{return []}
}
const kill=pid=>{try{execFileSync('taskkill',['/PID',pid,'/T','/F'],{stdio:'ignore'})}catch{}};

(async()=>{
  const external=CONSOLES.filter(c=>c.kind==='external'&&c.emulator.bundled);
  fs.mkdirSync(path.join(profile,'retro'),{recursive:true});
  fs.writeFileSync(path.join(profile,'retro','config.json'),JSON.stringify({romRoot:roms}));
  for(const c of external){
    fs.mkdirSync(path.join(roms,c.id),{recursive:true});
    fs.writeFileSync(path.join(roms,c.id,'Lume teste '+c.id+'.'+c.ext[0]),Buffer.alloc(4096));
  }
  // "Página da Sony" de teste: um link para um PS3UPDAT.PUP FALSO (começa com SCEUF, mas não é firmware).
  const http=require('http');
  const fakePup=Buffer.concat([Buffer.from('SCEUF'),Buffer.alloc(2*1024*1024)]);
  const sony=http.createServer((req,res)=>{
    if(req.url.startsWith('/fw/PS3UPDAT.PUP')){res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename=PS3UPDAT.PUP','Content-Length':fakePup.length});return res.end(fakePup)}
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end('<html><body><h1>PS3 (teste)</h1><p>texto</p><a id="baixar" href="/fw/PS3UPDAT.PUP">Baixar atualização do PS3</a></body></html>');
  });
  await new Promise(r=>sony.listen(0,'127.0.0.1',r));
  const sonyUrl='http://127.0.0.1:'+sony.address().port+'/ps3/';
  const exe=process.env.LUME_APP_EXE;
  const electron=exe||require(path.join(root,'node_modules','electron'));
  const child=spawn(electron,exe?['--remote-debugging-port='+PORT]:['.','--remote-debugging-port='+PORT],{cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:profile,LUME_PS3FW_PAGE:sonyUrl,LUME_PS3FW_TIMEOUT:'40000'},stdio:'ignore'});
  const play=async(main,id)=>main.evaluate('window.desktop.retroPlay('+JSON.stringify(id)+').then(r=>r,e=>({erro:e.message}))');
  try{
    const mainTarget=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),30000,'janela principal');
    const main=await cdp(mainTarget.webSocketDebuggerUrl);
    const lib=await waitFor(()=>main.evaluate('window.lumeRetroUi&&window.lumeRetroUi.library.games.length?window.lumeRetroUi.library:null'),30000,'biblioteca');
    const gameOf=id=>lib.games.find(g=>g.console===id).id;
    // Painel do PS2: emulador que vem com o Lume + o que falta (BIOS) + "Jogar com"
    await main.evaluate("document.getElementById('openRetro').click(),window.lumeRetroUi.openConsole('ps2'),true");await sleep(1200);
    const panel=await main.evaluate("[document.querySelector('#emuConsoleNote strong').textContent,[...document.querySelectorAll('#emuConsoleNote button')].map(b=>b.textContent),document.getElementById('emuReady').textContent,document.getElementById('emuControls').textContent]");
    step('PS2: "Vem com o Lume: PCSX2", guia da BIOS e "Jogar com"',/Vem com o Lume: PCSX2 2\.8\.2/.test(panel[0])&&panel[1].includes('Abrir pasta da BIOS')&&/Falta a BIOS do PS2/.test(panel[2])&&/Automático/.test(panel[3]),panel.slice(0,3));
    await main.shot(path.join(out,'emu-1-ps2-falta-bios.png'));
    // Sem BIOS: não abre e explica
    const noBios=await play(main,gameOf('ps2'));
    step('PS2 sem BIOS: aviso claro (não abre o PCSX2 à toa)',/Falta a BIOS do PS2/.test(noBios.erro||''),noBios.erro);
    const noFw=await play(main,gameOf('ps3'));
    step('PS3 sem firmware: aviso claro',/firmware do PS3/.test(noFw.erro||''),noFw.erro);
    const noXbox=await play(main,gameOf('xbox'));
    step('Xbox sem os arquivos do console: aviso claro',/MCPX e BIOS/.test(noXbox.erro||''),noXbox.erro);
    // BIOS falsas com o tamanho certo (só para o teste; não são BIOS de verdade)
    fs.mkdirSync(path.join(roms,'ps2','bios'),{recursive:true});fs.writeFileSync(path.join(roms,'ps2','bios','bios-teste.bin'),Buffer.alloc(4194304));
    fs.mkdirSync(path.join(roms,'xbox','bios'),{recursive:true});fs.writeFileSync(path.join(roms,'xbox','bios','mcpx-teste.bin'),Buffer.alloc(512));fs.writeFileSync(path.join(roms,'xbox','bios','flash-teste.bin'),Buffer.alloc(1048576));
    await main.evaluate("document.querySelector('[data-recheck]').click(),true");await sleep(800);
    step('Com a BIOS na pasta, o Lume reconhece sozinho',/BIOS do PS2 encontrada/.test(await main.evaluate("document.getElementById('emuReady').textContent")));
    await main.shot(path.join(out,'emu-2-ps2-pronto.png'));

    // PS3: firmware pela "página da Sony" (o teste clica no link, como a pessoa faria)
    await main.evaluate("window.lumeRetroUi.openConsole('ps3'),true");await sleep(800);
    await main.evaluate("document.querySelector('[data-ps3-fw]').click(),true");
    const sonyWin=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.startsWith(sonyUrl)),20000,'janela da Sony');
    const sonyPage=await cdp(sonyWin.webSocketDebuggerUrl);
    const highlighted=await waitFor(()=>sonyPage.evaluate("document.getElementById('baixar')?.style.outline.includes('solid')&&document.body.textContent.includes('Lume: clique no link destacado')"),10000,'destaque').catch(()=>false);
    step('Janela da Sony abre com o botão de baixar destacado',highlighted);
    await sonyPage.shot(path.join(out,'emu-3-ps3-pagina.png'));
    sonyPage.evaluate("document.getElementById('baixar').click(),true").catch(()=>{});
    const saved=path.join(profile,'emuladores','rpcs3','firmware','PS3UPDAT.PUP');
    await waitFor(async()=>fs.existsSync(saved)&&fs.statSync(saved).size===fakePup.length,20000,'download').catch(()=>{});
    step('Download do PS3UPDAT.PUP salvo na pasta do RPCS3',fs.existsSync(saved)&&fs.statSync(saved).size===fakePup.length);
    const status=await waitFor(()=>main.evaluate("(()=>{const t=document.getElementById('ps3Status')?.textContent||'';return /Instalando|não terminou|instalado/.test(t)?t:null})()"),20000,'instalação').catch(()=>'');
    step('Depois do download, o Lume chama o RPCS3 para instalar (--installfw)',/Instalando o firmware/.test(status)||processesWith('--installfw').length>0,status);
    for(const p of processesWith('--installfw'))kill(p.pid);
    await sleep(1500);
    // Simula firmware instalado para conferir o resto do fluxo do PS3
    const vsh=path.join(profile,'emuladores','rpcs3','dev_flash','vsh','module');fs.mkdirSync(vsh,{recursive:true});fs.writeFileSync(path.join(vsh,'vsh.self'),Buffer.alloc(1024));
    await main.evaluate("window.lumeRetroUi.openConsole('ps3'),true");await sleep(800);
    step('Com o firmware instalado, o PS3 fica pronto',/Firmware do PS3 instalado/.test(await main.evaluate("document.getElementById('emuReady').textContent")));

    // Controles: modo "controle" e depois "teclado"
    for(const modo of ['controle','teclado']){
      await main.evaluate("window.desktop.retroControlsSet('"+modo+"')");
      for(const c of external){
        const r=await play(main,gameOf(c.id));
        const marker='Lume teste '+c.id;
        let procs=[];try{procs=await waitFor(async()=>{const p=processesWith(marker);return p.length?p:null},20000,'processo')}catch{}
        const proc=procs.find(p=>p.name.toLowerCase()===c.emulator.bundled.exe.toLowerCase());
        await sleep(modo==='controle'?3500:2000);
        if(modo==='controle')step('Jogar '+c.name+' abre o '+c.emulator.name+' com o jogo',Boolean(r?.external&&proc),{resposta:r.erro||'ok',pasta:proc&&path.dirname(proc.exe)});
        else if(!proc)step('Jogar '+c.name+' (teclado) abre o '+c.emulator.name,false,r);
        for(const p of procs)kill(p.pid);
        await sleep(1200);
      }
      const data=n=>path.join(profile,'emuladores',n);
      const read=f=>fs.existsSync(f)?fs.readFileSync(f,'utf8'):'';
      const gc=read(path.join(data('dolphin'),'Config','GCPadNew.ini')),rp=read(path.join(data('rpcs3'),'config','input_configs','global','Default.yml'));
      const cemu=read(path.join(data('cemu'),'portable','controllerProfiles','controller0.xml')),xemu=read(path.join(data('xemu'),'xemu.toml'));
      if(modo==='controle')step('Modo controle: Dolphin, RPCS3 e Cemu no XInput; xemu pega o controle sozinho',gc.includes('XInput/0/Gamepad')&&rp.includes('Handler: XInput')&&cemu.includes('<api>XInput</api>')&&!/port1 = 'keyboard'/.test(xemu),{dolphin:gc.split(/\r?\n/)[1],rpcs3:rp.trim().split('\n')[1],cemu:/<api>(\w+)/.exec(cemu)?.[1]});
      else step('Modo teclado: Dolphin no teclado padrão, RPCS3 Keyboard, Cemu Keyboard, xemu porta 1 no teclado',!gc&&rp.includes('Handler: Keyboard')&&cemu.includes('<api>Keyboard</api>')&&/port1 = 'keyboard'/.test(xemu),{dolphin:gc?'XInput':'padrão (teclado)',rpcs3:rp.trim().split('\n')[1],cemu:/<api>(\w+)/.exec(cemu)?.[1]});
    }
    // PCSX2: o ini do Lume sobrevive à abertura (sem "resetar configurações") e tem teclado + controle
    const ini=read=>fs.existsSync(read)?fs.readFileSync(read,'utf8'):'';
    const pcsx2=ini(path.join(profile,'emuladores','pcsx2','inis','PCSX2.ini'));
    step('PCSX2: configurações mantidas (sem assistente nem "resetar"), BIOS em roms\\ps2\\bios',/SetupWizardIncomplete = false/.test(pcsx2)&&/SettingsVersion = 1/.test(pcsx2)&&pcsx2.includes(path.join(roms,'ps2','bios')));
    step('PCSX2: jogador 1 no teclado E no controle',/Cross = Keyboard\/K/.test(pcsx2)&&/Cross = SDL-0\/FaceSouth/.test(pcsx2));
    const xt=ini(path.join(profile,'emuladores','xemu','xemu.toml'));
    step('xemu: HD (vem com o Lume), MCPX e BIOS configurados sozinhos',xt.includes('xbox_hdd.qcow2')&&xt.includes('mcpx-teste.bin')&&xt.includes('flash-teste.bin')&&fs.existsSync(path.join(profile,'emuladores','xemu','xbox_hdd.qcow2')),xt.split('\n').filter(l=>/_path/.test(l)).map(l=>l.replace(/'.*\\/,"'…\\")));
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{
    fs.writeFileSync(path.join(out,'resultado-teste-emuladores.json'),JSON.stringify(report,null,2));
    child.kill();sony.close();
    for(const c of CONSOLES.filter(c=>c.kind==='external'))for(const p of processesWith('Lume teste '+c.id))kill(p.pid);
    for(const p of processesWith('--installfw'))kill(p.pid);
  }
  console.log(failures?failures+' falha(s).':'TESTE DOS EMULADORES DE PC OK');
  process.exit(failures?1:0);
})();
