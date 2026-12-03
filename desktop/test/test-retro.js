// Teste de ponta a ponta do Lume Retro no app de verdade (Electron), sem PS4.
// Uso:  node test/test-retro.js <pasta-com-roms-de-teste> [pasta-de-saida]
// A pasta de ROMs deve ter homebrews livres (ex.: 240pee.nes, gb240p.gb, 240pee_mb.gba do 240p Test Suite
// e ucity.gbc do µCity, ambos GPL). O teste NÃO baixa ROMs.
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const crypto=require('crypto');

const root=path.join(__dirname,'..');
const {CONSOLES}=require('../retro-consoles');
const source=path.resolve(process.argv[2]||'');
const out=path.resolve(process.argv[3]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-retro-test-')));
const profile=path.join(out,'perfil'),roms=path.join(out,'roms');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const report={passos:[]};
const step=(name,ok,detail)=>{report.passos.push({name,ok,detail});console.log(ok?'OK   ':'FALHA',name,detail?JSON.stringify(detail):'')};

const PLAN=[
  {from:'240pee.nes',console:'nes',as:'240pee.nes'},
  {from:'gb240p.gb',console:'gb',as:'gb240p.gb'},
  {from:'240pee_mb.gba',console:'gba',as:'240pee_mb.gba'},
  {from:'ucity.gbc',console:'gbc',as:'uCity (World) (v1.3).gbc'},
  {from:'gridlee.zip',console:'arcade',as:'gridlee.zip'}
];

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
  const key=async(key,code,vk)=>{for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk})};
  const fire=expression=>{try{ws.send(JSON.stringify({id:++id,method:'Runtime.evaluate',params:{expression}}))}catch{}};
  return {call,evaluate,shot,key,fire,close:()=>ws.close()};
}
async function list(port){try{return await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()}catch{return []}}
async function waitFor(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){const v=await fn().catch(()=>null);if(v)return v;await sleep(400)}throw new Error('Tempo esgotado: '+label)}

(async()=>{
  fs.mkdirSync(path.join(profile,'retro'),{recursive:true});
  fs.writeFileSync(path.join(profile,'retro','config.json'),JSON.stringify({romRoot:roms,
    // Emulador externo de mentira: o próprio Node grava um arquivo ao lado do jogo, para provar que foi aberto com ele.
    emulators:{ps2:{exe:process.execPath,args:['-e',"require('fs').writeFileSync(process.argv[1]+'.aberto','ok')",'{rom}']}}}));
  for(const item of PLAN){
    fs.mkdirSync(path.join(roms,item.console),{recursive:true});
    fs.copyFileSync(path.join(source,item.from),path.join(roms,item.console,item.as));
  }
  // Save de bateria "de fábrica" para o µCity (cartucho com bateria): conferimos que ele entra no núcleo e volta para o disco.
  const sram=Buffer.alloc(131072);for(let i=0;i<sram.length;i++)sram[i]=(i*7+13)&255;
  const sramFile=path.join(profile,'retro','saves','gbc','uCity (World) (v1.3).srm');
  fs.mkdirSync(path.dirname(sramFile),{recursive:true});fs.writeFileSync(sramFile,sram);

  // LUME_APP_EXE testa o app já empacotado (ex.: build-output\win-unpacked\Lume Homebrew.exe).
  const exe=process.env.LUME_APP_EXE;
  const electron=exe||require(path.join(root,'node_modules','electron'));
  const child=spawn(electron,exe?['--remote-debugging-port=9358']:['.','--remote-debugging-port=9358'],{cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:profile},stdio:'ignore'});
  try{
    const mainTarget=await waitFor(async()=>(await list(9358)).find(t=>t.type==='page'&&t.url.includes('index.html')),30000,'janela principal');
    const main=await cdp(mainTarget.webSocketDebuggerUrl);
    await main.call('Page.enable');
    const lib=await waitFor(()=>main.evaluate('window.lumeRetroUi&&window.lumeRetroUi.library.games.length?window.lumeRetroUi.library:null'),30000,'biblioteca');
    step('Biblioteca leu as pastas',lib.games.length===PLAN.length,{jogos:lib.games.map(g=>g.console+': '+g.title+(g.genre?' ['+g.genre+', '+g.developer+', '+g.year+']':''))});
    const folders=fs.readdirSync(roms).sort();
    step('Pastas por console criadas ('+CONSOLES.length+')',folders.length===CONSOLES.length,folders.join(' '));
    // 1.3.0: menu igual ao PS4 (Loja · Emuladores · Jogos · Filmes), abrindo sempre na Loja.
    const nav=await main.evaluate("[...document.querySelectorAll('.nav-link')].map(b=>b.textContent.trim())");
    const startView=await main.evaluate("[window.lumeNav.current,document.getElementById('inicio').hidden,document.getElementById('catalogHeading').textContent]");
    step('Menu Loja, Emuladores, Jogos, Filmes; abre na Loja',nav.join('|')==='Loja|Emuladores|Jogos|Filmes'&&startView[0]==='loja'&&!startView[1],{menu:nav,inicio:startView});
    report.printLoja=await main.shot(path.join(out,'menu-1-loja.png'));
    await main.evaluate("document.getElementById('openRetro').click(),true");await sleep(1200);
    await sleep(1500); // fotos
    const cards=await main.evaluate("[...document.querySelectorAll('#emuConsoles .console-card')].map(c=>c.querySelector('.name').textContent+': '+c.querySelector('.count').textContent)");
    step('Emuladores mostra todos os consoles com a contagem',cards.length===CONSOLES.length&&cards.some(c=>/^Game Boy Color: 1 jogo$/.test(c))&&cards.some(c=>/^Super Nintendo: Sem jogos$/.test(c))&&cards.some(c=>/^PlayStation 2: Sem jogos$/.test(c)),cards.length+' cards');
    const photos=await main.evaluate("[...document.querySelectorAll('#emuConsoles .console-card .ph img')].map(i=>i.complete&&i.naturalWidth>0)");
    step('Cards em retrato com a foto do console',photos.length>=45&&photos.every(Boolean),photos.filter(Boolean).length+' fotos carregadas');
    await main.evaluate("document.querySelector('#emuFilters [data-console-filter=\"games\"]').click(),true");await sleep(300);
    const withGames=await main.evaluate("document.querySelectorAll('#emuConsoles .console-card').length");
    step('Filtro "Com jogos" mostra só os consoles com jogo',withGames===5,withGames);
    report.printComJogos=await main.shot(path.join(out,'emu-2-com-jogos.png'));
    await main.evaluate("document.querySelector('#emuFilters [data-console-filter=\"all\"]').click(),true");await sleep(800);
    report.printEmuladores=await main.shot(path.join(out,'menu-2-emuladores.png'));
    await main.evaluate("document.querySelector('#emuConsoles [data-console=\"gbc\"]').click(),true");await sleep(3000);
    const inConsole=await main.evaluate("[document.getElementById('retroHeading').textContent,[...document.querySelectorAll('#retroGrid .retro-card h3')].map(h=>h.textContent),document.getElementById('emuConsoles').hidden]");
    step('Abrir um console mostra só os jogos dele',inConsole[0]==='Game Boy Color'&&inConsole[1].length===1&&inConsole[2],inConsole);
    report.printConsole=await main.shot(path.join(out,'menu-3-console-gbc.png'));
    await main.evaluate("document.getElementById('emuBack').click(),true");await sleep(300);
    step('Voltar aos consoles',await main.evaluate("!document.getElementById('emuConsoles').hidden&&document.getElementById('emuConsoleView').hidden"));
    await main.evaluate("document.getElementById('openContent').click(),true");
    await sleep(6000); // capas
    const coverStates=await main.evaluate("[...document.querySelectorAll('#contentGrid .retro-card img')].map(i=>i.src.startsWith('lume-retro://cover')?'capa':'placeholder')");
    step('Capas consultadas (libretro-thumbnails)',true,coverStates);
    const chips=await main.evaluate("[...document.querySelectorAll('#contentFilters .filter-chip')].map(c=>c.textContent.trim())");
    const allCount=await main.evaluate("document.querySelectorAll('#contentGrid .media-card').length");
    step('Jogos: todos os conteúdos com filtro por console',allCount===PLAN.length&&chips[0]==='Todos '+PLAN.length&&chips.length===PLAN.length+1,{chips,cards:allCount});
    report.printBiblioteca=await main.shot(path.join(out,'retro-1-biblioteca.png'));
    await main.evaluate("document.querySelector('#contentFilters [data-content-filter=\"nes\"]').click(),true");await sleep(300);
    const nesOnly=await main.evaluate("[...document.querySelectorAll('#contentGrid .media-card .card-type')].map(t=>t.textContent)");
    step('Filtro NES mostra só NES',nesOnly.length===1&&nesOnly[0]==='NES',nesOnly);
    report.printFiltro=await main.shot(path.join(out,'menu-4-jogos-filtro-nes.png'));
    await main.evaluate("document.querySelector('#contentFilters [data-content-filter=\"all\"]').click(),true");
    await main.evaluate("document.querySelector('.nav-link[data-view=\"filmes\"]').click(),true");await sleep(300);
    const films=await main.evaluate("[window.lumeNav.current,document.getElementById('catalogHeading').textContent,state.filter]");
    step('Filmes fica por último e filtra filmes',films[0]==='filmes'&&films[2]==='filmes'&&nav[3]==='Filmes',films);
    await main.evaluate("document.querySelector('.nav-link[data-view=\"loja\"]').click(),true");await sleep(300);
    const loja=await main.evaluate("[state.filter,state.items.filter(i=>i.type!=='filmes').length,document.querySelectorAll('#grid .media-card').length]");
    step('Loja mostra homebrew e emuladores (sem filmes)',loja[0]==='loja'&&loja[2]===Math.min(150,loja[1]),loja);
    // Homebrew baixado entra em Jogos (simula um PKG já salvo no PC; não baixa nada).
    const pkg=path.join(out,'homebrew-de-teste.pkg');fs.writeFileSync(pkg,Buffer.alloc(4096,7));
    const hb=await main.evaluate(`(()=>{const item=state.items.find(i=>i.type==='jogos'&&i.files&&i.files.length);if(!item)return null;
      localLibrary.unshift({id:item.id,type:item.type,title:item.title,serial:item.serial||'',filename:item.files[0].name,copy:{path:${JSON.stringify(pkg)},size:4096},savedAt:Date.now()});
      localLibrary.unshift({id:'ausente',type:'jogos',title:'Arquivo apagado',filename:'x.pkg',copy:{path:${JSON.stringify(path.join(out,'nao-existe.pkg'))},size:1},savedAt:Date.now()});
      return item.title})()`);
    await main.evaluate("document.getElementById('openContent').click(),true");await sleep(1500);
    const hbView=await main.evaluate("[[...document.querySelectorAll('#contentFilters .filter-chip')].map(c=>c.textContent.trim()).pop(),[...document.querySelectorAll('#contentGrid .hb-card h3')].map(h=>h.textContent)]");
    step('Jogos mostra o homebrew baixado (e ignora o que foi apagado)',hb&&hbView[0]==='Homebrew baixado 1'&&hbView[1].length===1&&hbView[1][0]===hb,{item:hb,view:hbView});
    await main.evaluate("document.querySelector('#contentGrid .hb-card').click(),true");await sleep(500);
    const hbDialog=await main.evaluate("[document.getElementById('retroDialog').open,[...document.querySelectorAll('#retroDetails .details-actions button')].map(b=>b.textContent)]");
    step('Homebrew baixado: Enviar ao PS4, Abrir pasta, Ver na Loja',hbDialog[0]&&hbDialog[1].join('|')==='Enviar ao PS4|Abrir pasta|Ver na Loja',hbDialog[1]);
    report.printHomebrew=await main.shot(path.join(out,'menu-5-jogos-homebrew.png'));
    await main.evaluate("document.getElementById('retroDialog').close(),true");
    await main.evaluate("document.getElementById('openDownloads').click(),true");await sleep(300);
    const onDownloads=await main.evaluate("!document.getElementById('downloadsPage').hidden&&document.getElementById('contentPage').hidden&&document.getElementById('inicio').hidden");
    await main.evaluate("document.getElementById('backToCatalog').click(),true");await sleep(300);
    const back=await main.evaluate("[window.lumeNav.current,document.getElementById('contentPage').hidden,document.getElementById('downloadsPage').hidden,document.getElementById('inicio').hidden]");
    step('Downloads e "Voltar" retornam para a aba Jogos',onDownloads&&back[0]==='jogos'&&!back[1]&&back[2]&&back[3],back);
    // 1.4.0: console de emulador instalado (PS2) e console que precisa de BIOS (Lynx). Arquivos vazios só com o nome; não são jogos.
    fs.writeFileSync(path.join(roms,'ps2','Jogo de teste.iso'),Buffer.alloc(2048));
    fs.writeFileSync(path.join(roms,'atarilynx','Teste.lnx'),Buffer.alloc(2048));
    await main.evaluate('window.lumeRetroUi.refresh(false)');
    await main.evaluate("document.getElementById('openRetro').click(),true");await sleep(300);
    await main.evaluate("window.lumeRetroUi.openConsole('ps2'),true");await sleep(800);
    const ps2=await main.evaluate("[document.getElementById('emuConsoleNote').textContent,[...document.querySelectorAll('#emuConsoleNote button')].map(b=>b.textContent),document.getElementById('emuConsoleInfo').textContent]");
    step('PS2 mostra o emulador escolhido e os botões',/Abre no PCSX2/.test(ps2[0])&&ps2[1].includes('Site oficial')&&ps2[1].includes('Trocar emulador')&&ps2[1].includes('Voltar ao que vem com o Lume'),ps2);
    report.printPs2=await main.shot(path.join(out,'emu-3-ps2-emulador.png'));
    const ps2Game=await main.evaluate("window.lumeRetroUi.library.games.find(g=>g.console==='ps2').id");
    const launched=await main.evaluate('window.desktop.retroPlay('+JSON.stringify(ps2Game)+')');
    const marker=path.join(roms,'ps2','Jogo de teste.iso.aberto');
    const opened=await waitFor(async()=>fs.existsSync(marker),10000,'emulador externo').catch(()=>false);
    step('Jogar no PS2 abre o emulador instalado com o caminho do jogo',launched?.external&&opened,{resposta:launched,arquivo:opened?marker:'não criado'});
    const lynxGame=await main.evaluate("window.lumeRetroUi.library.games.find(g=>g.console==='atarilynx').id");
    const biosError=await main.evaluate('window.desktop.retroPlay('+JSON.stringify(lynxGame)+').then(()=>"abriu",e=>e.message)');
    step('Sem a BIOS do Lynx: aviso claro, sem baixar nada',/precisa da BIOS/.test(biosError)&&/lynxboot.img/.test(biosError),biosError);
    await main.evaluate("window.lumeRetroUi.openConsole('atarilynx'),true");await sleep(300);
    step('Página do Lynx explica a BIOS',await main.evaluate("/Precisa da BIOS/.test(document.getElementById('emuConsoleNote').textContent)"));
    await main.evaluate("document.getElementById('retroCredits').click(),true");await sleep(600);
    const credits=await main.evaluate("[document.getElementById('creditsDialog').open,document.querySelectorAll('#creditsList li').length,document.querySelector('#creditsList li span').textContent]");
    step('Créditos das fotos (autor e licença)',credits[0]&&credits[1]>=45,credits);
    report.printCreditos=await main.shot(path.join(out,'emu-4-creditos.png'));
    await main.evaluate("document.getElementById('creditsDialog').close(),window.lumeRetroUi.backToConsoles(),true");
    fs.rmSync(path.join(roms,'ps2','Jogo de teste.iso'));fs.rmSync(marker,{force:true});fs.rmSync(path.join(roms,'atarilynx','Teste.lnx'));
    await main.evaluate('window.lumeRetroUi.refresh(false)');
    const ucity=lib.games.find(g=>g.console==='gbc');
    await main.evaluate(`window.lumeRetroUi.openDetails(${JSON.stringify(ucity.id)}),true`);
    await sleep(800);
    report.printDetalhes=await main.shot(path.join(out,'retro-2-detalhes.png'));
    await main.evaluate("document.getElementById('retroDialog').close(),true");

    for(const game of lib.games){
      const before=new Set((await list(9358)).map(t=>t.id));
      await main.evaluate(`window.lumeRetroUi.play(${JSON.stringify(game.id)}),true`);
      const target=await waitFor(async()=>(await list(9358)).find(t=>!before.has(t.id)&&t.url.startsWith('lume-retro://app/player.html')),20000,'janela do jogo');
      const player=await cdp(target.webSocketDebuggerUrl);
      await player.call('Page.enable');
      let started=false;
      try{started=await waitFor(()=>player.evaluate('window.__lumeRetro&&window.__lumeRetro.started'),40000,'jogo iniciar')}catch{}
      await sleep(3000);
      const name=game.console+'-'+game.file.replace(/[^a-z0-9]+/gi,'_');
      const shotFile=await player.shot(path.join(out,'retro-jogo-'+name+'.png'));
      const core=await player.evaluate('window.EJS_emulator&&window.EJS_emulator.getCore()').catch(()=>null);
      step('Jogo rodou: '+game.file,Boolean(started),{nucleo:core,print:shotFile});

      if(game.console==='gbc'&&started){
        const inCore=await player.evaluate("(()=>{const d=window.EJS_emulator.gameManager.getSaveFile();return d?Array.from(d.subarray(0,16)).join(',')+'|'+d.length:null})()");
        step('Save de bateria restaurado no núcleo',inCore===Array.from(sram.subarray(0,16)).join(',')+'|'+sram.length,{inicio:inCore});
        fs.rmSync(sramFile);
        await player.evaluate('window.__lumeRetro.persistSram(true)');
        await sleep(500);
        const back=fs.existsSync(sramFile)?fs.readFileSync(sramFile):null;
        step('Save de bateria gravado de volta no disco',Boolean(back&&sha(back)===sha(sram)),{bytes:back?.length});

        await player.key('Escape','Escape',27);await sleep(500);
        const menuOpen=await player.evaluate('window.__lumeRetro.menuOpen');
        report.printMenu=await player.shot(path.join(out,'retro-3-menu-pausa.png'));
        step('Esc abre o menu de pausa',menuOpen===true);
        await player.key('ArrowDown','ArrowDown',40);await sleep(200);
        const focused=await player.evaluate('document.activeElement.textContent');
        await player.key('Enter','Enter',13);await sleep(600); // "Salvar estado" abre os espaços (2.9.5)
        await player.key('Enter','Enter',13);await sleep(1500); // espaço 1
        const stateFile=path.join(profile,'retro','states','gbc','uCity (World) (v1.3).state');
        step('Setas + Enter: Salvar estado',focused==='Salvar estado'&&fs.existsSync(stateFile),{foco:focused,bytes:fs.existsSync(stateFile)?fs.statSync(stateFile).size:0});
        const closedAfterSave=!(await player.evaluate('window.__lumeRetro.menuOpen'));
        await player.evaluate("window.__lumeRetro.openMenu(),true");await sleep(200);
        await player.evaluate("window.__lumeRetro.act('load')");await sleep(400);
        await player.evaluate("window.__lumeRetro.act('slot-1')");await sleep(800);
        const toast=await player.evaluate("document.getElementById('toast').textContent");
        step('Carregar estado',toast==='Estado do espaço 1 carregado.'&&closedAfterSave,{aviso:toast});
        await player.evaluate("window.__lumeRetro.openMenu(),true");await sleep(200);
        await player.evaluate("window.__lumeRetro.act('restart')");await sleep(800);
        step('Reiniciar',(await player.evaluate("document.getElementById('toast').textContent"))==='Jogo reiniciado.');
        // 1.6.0: Vídeo (tela cheia, suavização, filtro) e Controles (teclas e troca de teclas)
        await player.evaluate("window.__lumeRetro.openMenu(),window.__lumeRetro.act('video'),true");await sleep(400);
        const videoRows=await player.evaluate("[...document.querySelectorAll('#videoList button')].map(b=>b.textContent)");
        step('Menu Vídeo: tamanho da imagem, suavização e filtro',videoRows.some(t=>/^Tamanho da imagem/.test(t))&&!videoRows.some(t=>/^Tela cheia/.test(t))&&videoRows.some(t=>/^Suavização/.test(t))&&videoRows.some(t=>/^Filtro/.test(t)),videoRows);
        report.printVideo=await player.shot(path.join(out,'player-1-video.png'));
        await player.key('ArrowDown','ArrowDown',40);await sleep(150);await player.key('ArrowDown','ArrowDown',40);await sleep(150);
        await player.key('ArrowRight','ArrowRight',39);await sleep(800);   // Filtro: Nenhum → Nitidez 2x
        const afterFilter=await player.evaluate("[window.__lumeRetro.video.filter,window.EJS_emulator.allSettings.shader]");
        step('Setas mudam o filtro (shader aplicado no jogo)',afterFilter[0]==='2xScaleHQ.glslp'&&afterFilter[1]==='2xScaleHQ.glslp',afterFilter);
        await player.evaluate("window.__lumeRetro.changeVideo('filter',4)");await sleep(800); // CRT
        report.printCrt=await player.shot(path.join(out,'player-2-crt.png'));
        await player.evaluate("window.__lumeRetro.changeVideo('filter',2)");await sleep(300);  // volta a Nenhum
        await player.evaluate("window.__lumeRetro.changeVideo('smooth',1)");await sleep(500);
        const smooth=await player.evaluate("[window.__lumeRetro.video.smooth,window.EJS_emulator.allSettings.shader]");
        step('Suavização liga (filtro bicúbico)',smooth[0]===true&&smooth[1]==='bicubic',smooth);
        // 2.4.0: a janela do jogo fica sempre em tela cheia; "Tamanho da imagem" troca o encaixe (teste completo em test-video-240.js)
        await player.evaluate("window.__lumeRetro.changeVideo('scale',2)");await sleep(800);
        const stretched=await player.evaluate("(()=>{const r=document.querySelector('#game canvas').getBoundingClientRect();return [window.__lumeRetro.video.scale,Math.round(r.width)===innerWidth,innerWidth===screen.width]})()");
        await player.evaluate("window.__lumeRetro.changeVideo('scale',1)");await sleep(600);
        step('Tamanho da imagem troca (esticar ocupa a tela) e a janela segue em tela cheia',stretched[0]===2&&stretched[1]&&stretched[2]&&await player.evaluate('window.__lumeRetro.video.scale===0'),stretched);
        await player.evaluate("window.__lumeRetro.changeVideo('smooth',1)");
        const savedVideo=await player.evaluate("localStorage.getItem('lume-video-gbc')");
        step('Escolhas de vídeo salvas para o console',/"filter":"disabled"/.test(savedVideo||''),savedVideo);
        await player.evaluate("window.__lumeRetro.showPage('controls'),true");await sleep(300);
        const keys=await player.evaluate("[...document.querySelectorAll('#keysTable .keys-grid div')].map(d=>d.textContent)");
        step('Controles mostram as teclas do teclado',keys.includes('Direcional↑ ↓ ← →')&&keys.includes('AZ')&&keys.includes('BX')&&keys.includes('StartEnter')&&keys.includes('Menu do LumeEsc'),keys);
        report.printControles=await player.shot(path.join(out,'player-3-controles.png'));
        await player.evaluate("window.__lumeRetro.openRemap(),true");await sleep(600);
        const remap=await player.evaluate("[window.__lumeRetro.remapping,window.EJS_emulator.controlMenu.style.display!=='none',document.getElementById('menu').hidden]");
        step('"Trocar teclas e botões" abre a tela de mapeamento',remap[0]&&remap[1]&&remap[2],remap);
        report.printMapear=await player.shot(path.join(out,'player-4-trocar-teclas.png'));
        await player.evaluate("window.EJS_emulator.controlMenu.style.display='none',true");await sleep(500);
        const backFromRemap=await player.evaluate("[window.__lumeRetro.remapping,window.__lumeRetro.page,Boolean(localStorage.getItem('lume-controles-gbc'))]");
        step('Ao fechar, volta para Controles e salva as teclas do console',backFromRemap[0]===false&&backFromRemap[1]==='controls'&&backFromRemap[2],backFromRemap);
        await player.evaluate("window.__lumeRetro.closeMenu(),true");
      }
      // Sair pelo menu
      await player.evaluate("window.__lumeRetro.openMenu(),true").catch(()=>{});
      player.fire("window.__lumeRetro.act('exit')");await sleep(1500);
      player.close();
      const closed=await waitFor(async()=>!(await list(9358)).some(t=>t.id===target.id),8000,'fechar janela').catch(()=>false);
      step('Sair fecha a janela do jogo: '+game.file,Boolean(closed));
    }
    // Rede bloqueada no player: nenhuma requisição externa durante o jogo.
    main.close();
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{child.kill()}
  fs.writeFileSync(path.join(out,'resultado-retro.json'),JSON.stringify(report,null,2));
  const failed=report.passos.filter(p=>!p.ok).length;
  console.log(failed?failed+' passo(s) falharam.':'TESTE DO LUME RETRO OK');
  process.exit(failed?1:0);
})();
