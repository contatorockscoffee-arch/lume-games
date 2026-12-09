// Janela do jogo: EmulatorJS local + menu de pausa do Lume + saves de bateria (SRAM) no disco.
(async function(){
  const $=selector=>document.querySelector(selector);
  const menu=$('#menu'),toastEl=$('#toast');
  let toastTimer,lastSram='',emulator=null,started=false,menuOpen=false,busy=false;
  const som=nome=>window.lumeSom?.toca(nome);
  const toast=(text,erro)=>{toastEl.textContent=text;toastEl.classList.toggle('erro',Boolean(erro));toastEl.classList.add('show');if(erro)som('erro');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.classList.remove('show'),erro?5000:2200)};
  setTimeout(()=>$('#hint').classList.add('fade'),5000);

  const info=await window.lumeRetro.info();
  document.title=info.title+' — Lume';
  $('#menuConsole').textContent=info.consoleName;
  $('#menuTitle').textContent=info.title;$('#menuTitle').title=info.title;
  if(info.som)window.lumeSom?.muda(info.som,false);         // volume e mudo escolhidos em Ajustes; o som do jogo não muda
  window.lumeRetro.cover?.().then(url=>{if(!url)return;const img=new Image();img.alt='';img.onload=()=>$('#menuCapa').replaceChildren(img);img.src=url}).catch(()=>{});

  const gm=()=>emulator?.gameManager;
  const fingerprint=data=>{let h=0;for(let i=0;i<data.length;i+=Math.max(1,data.length>>12))h=(h*31+data[i])|0;return data.length+':'+h};

  // ---------- Save de bateria (SRAM)
  async function restoreSram(){
    const data=await window.lumeRetro.readSram();
    if(!data||!data.length||!gm())return;
    const FS=gm().FS,file=gm().getSaveFilePath();
    let folder='';
    for(const part of file.split('/').slice(0,-1)){if(!part)continue;folder+='/'+part;if(!FS.analyzePath(folder).exists)FS.mkdir(folder)}
    if(FS.analyzePath(file).exists)FS.unlink(file);
    FS.writeFile(file,new Uint8Array(data));
    gm().loadSaveFiles();
    lastSram=fingerprint(new Uint8Array(data));
  }
  async function persistSram(force=false){
    if(!started||!gm())return;
    try{
      const data=gm().getSaveFile();
      if(!data||!data.length)return;
      const print=fingerprint(data);
      if(print===lastSram&&!force)return;
      await window.lumeRetro.writeSram(data);
      lastSram=print;
    }catch(error){console.warn('SRAM',error)}
  }

  // ---------- Menu de pausa (páginas: principal, Vídeo, Controles)
  let page='main',remapping=false;
  const pages=[...menu.querySelectorAll('.menu-page')];
  const visibleButtons=()=>[...menu.querySelectorAll('.menu-page:not([hidden]) button')];
  function showPage(name,focusAction){
    page=name;
    for(const p of pages)p.hidden=p.dataset.page!==name;
    if(name==='video')renderVideo();
    if(name==='controls')renderKeys();
    if(name==='buttons')renderButtons();
    const list=visibleButtons();
    (list.find(b=>b.dataset.action===focusAction||b.dataset.video===focusAction||b.dataset.btn===focusAction)||list[0])?.focus();
    mostraFoto();
  }
  // Foto grande do espaço: em Salvar/Carregar mostra o mais recente; na lista de espaços, o que está escolhido.
  const foto=$('#foto');
  function mostraFoto(){
    const a=document.activeElement?.dataset?.action||'';
    const s=page==='slots'&&a.startsWith('slot-')?slotList.find(x=>'slot-'+x.slot===a):page==='main'&&(a==='save'||a==='load')?[...slotList].sort((x,y)=>y.time-x.time)[0]:null;
    const tem=Boolean(s?.time&&fotoValida(s.thumb));
    if(tem){const img=foto.querySelector('img');if(img.src!==s.thumb)img.src=s.thumb;foto.querySelector('figcaption').textContent=E.label(s.slot,s.time)}
    foto.classList.toggle('on',tem);
  }
  const fotoValida=t=>/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(t||'');
  async function leEspacos(){
    try{slotList=await window.lumeRetro.listStates()}catch{slotList=[]}
    if(!Array.isArray(slotList)||!slotList.length)slotList=Array.from({length:E.SLOTS},(_,i)=>({slot:i+1,time:0,thumb:''}));
  }
  menu.addEventListener('focusin',mostraFoto);
  function openMenu(){
    if(!started||menuOpen)return;
    $('#hint').hidden=true;
    menuOpen=true;emulator.pause(true);menu.hidden=false;showPage('main');som('confirmar');
    persistSram();leEspacos().then(mostraFoto);
  }
  function closeMenu(){
    if(!menuOpen)return;
    menuOpen=false;menu.hidden=true;emulator.play(true);som('voltar');
    emulator.elements?.parent?.focus?.();
  }
  const back=()=>{if(page==='main')closeMenu();else{som('voltar');showPage('main',page==='slots'?slotMode:page==='video'?'video':page==='buttons'?'buttons':'controls')}};
  const changer=el=>Boolean(el?.dataset?.video||el?.dataset?.btn);

  // ---------- Vídeo: tamanho da imagem, suavização, filtro (2x/4x, CRT...), resolução interna e abertura do console
  // 2.4.0: a janela do jogo fica SEMPRE em tela cheia. "Tamanho da imagem" decide como o jogo ocupa a tela, igual ao PS4
  // (lume_retro.cpp scaleTo): 0 proporção original, 1 pixels inteiros (na altura), 2 esticar. Tamanho e abertura ficam
  // salvos por console no Lume (Ajustes › Emuladores mostra o mesmo valor); o resto fica salvo aqui.
  const videoKey='lume-video-'+info.console;
  let video={smooth:false,filter:'disabled',internal:{},scale:info.video?.scale??0,intro:info.video?.intro!==false};
  try{const saved=JSON.parse(localStorage.getItem(videoKey)||'{}');delete saved.fullscreen;delete saved.scale;delete saved.intro;video={...video,...saved}}catch{}
  const saveVideo=()=>{const {scale,intro,...rest}=video;localStorage.setItem(videoKey,JSON.stringify(rest))};
  const SCALES=[[0,'Proporção original'],[1,'Pixels inteiros'],[2,'Esticar na tela']];
  // Abertura do console: só onde o núcleo tem a opção e a BIOS da pessoa está na pasta (PS1: logo da BIOS da Sony).
  const INTRO_OPTION={ps1:'pcsx_rearmed_show_bios_bootlogo'}[info.console]||'';
  const introAvailable=Boolean(INTRO_OPTION&&info.hasBios);
  // Encaixa o jogo na tela: o canvas recebe o tamanho certo e fica no centro; "esticar" amplia com transform
  // (o tamanho interno continua o do jogo, então o RetroArch não coloca bordas pretas de novo).
  let lastFit='';
  function fitGame(force){
    const canvas=emulator?.canvas||document.querySelector('#game canvas');if(!canvas||!gm())return;
    const dpr=window.devicePixelRatio||1,W=window.innerWidth,H=window.innerHeight;
    let gw=0,gh=0,aspect=0;try{gw=gm().getVideoDimensions('width');gh=gm().getVideoDimensions('height');aspect=gm().getVideoDimensions('aspect')}catch{}
    if(!(gw>0&&gh>0))return;
    if(!(aspect>0.3&&aspect<4))aspect=gw/gh;
    const key=[W,H,dpr,gw,gh,aspect.toFixed(4),video.scale].join(':');if(key===lastFit&&!force)return;lastFit=key;
    let dh=H*dpr,dw=dh*aspect;if(dw>W*dpr){dw=W*dpr;dh=dw/aspect}
    if(video.scale===1&&dh>=gh){const k=Math.floor(dh/gh);dh=k*gh;dw=dh*aspect;if(dw>W*dpr){dw=W*dpr}}   // em pixels físicos
    dw=Math.round(dw)/dpr;dh=Math.round(dh)/dpr;
    canvas.style.width=dw+'px';canvas.style.height=dh+'px';
    canvas.style.transform=video.scale===2?'scale('+(W/dw).toFixed(5)+','+(H/dh).toFixed(5)+')':'';
    window.__lumeFit={scale:video.scale,css:[dw,dh],game:[gw,gh,aspect],win:[W,H,dpr]};
  }
  window.addEventListener('resize',()=>fitGame(true));
  setInterval(()=>{if(started)fitGame(false)},400);   // o jogo pode trocar de resolução (menus, 480i...)
  const FILTERS=[['disabled','Nenhum'],['2xScaleHQ.glslp','Nitidez 2x'],['4xScaleHQ.glslp','Nitidez 4x'],['sabr','Contornos suaves (SABR)'],
    ['crt-easymode.glslp','CRT (TV antiga)'],['crt-geom.glslp','CRT com curvatura'],['crt-zfast','CRT leve']];
  const availableFilters=()=>FILTERS.filter(([id])=>id==='disabled'||emulator?.config?.shaders?.[id]);
  // Opção de resolução do núcleo (PS1, N64, PSP, Saturn, DS...): achada pelo nome nas opções do núcleo.
  function resolutionOption(){
    let text='';try{text=gm()?.getCoreOptions()||''}catch{}
    for(const line of text.split('\n')){
      const [name,values]=line.split('; ');if(!name||!values)continue;
      const key=name.split('|')[0];
      if(/aspect|ratio|crop|overscan|fps|frame/i.test(key))continue;
      if(/internal_resolution|resolution|screensize|neon_enhancement|upscal|render_scale|scale_factor/i.test(key)){
        const list=values.split('|').map(v=>v.replace('(Default) ',''));
        if(list.length>1)return {key,values:list,current:video.internal[key]||emulator.settings?.[key]||(name.split('|')[1])||list[0]};
      }
    }
    return null;
  }
  const shaderFor=()=>video.filter!=='disabled'&&emulator?.config?.shaders?.[video.filter]?video.filter:(video.smooth&&emulator?.config?.shaders?.bicubic?'bicubic':'disabled');
  async function applyVideo(){
    try{emulator.menuOptionChanged('shader',shaderFor())}catch(error){console.warn('shader',error)}
    for(const [key,value] of Object.entries(video.internal||{})){try{emulator.menuOptionChanged(key,value)}catch{}}
    try{await window.lumeRetro.setFullscreen(true)}catch{}
    fitGame(true);
  }
  const label=value=>({enabled:'Ligada',disabled:'Desligada'})[value]||value;
  function videoRows(){
    const rows=[
      {id:'scale',name:'Tamanho da imagem',value:(SCALES.find(([v])=>v===video.scale)||SCALES[0])[1]},
      {id:'smooth',name:'Suavização',value:video.smooth?'Ligada':'Desligada (pixels nítidos)'},
      {id:'filter',name:'Filtro',value:(availableFilters().find(([id])=>id===video.filter)||FILTERS[0])[1]}
    ];
    const res=resolutionOption();
    if(res)rows.push({id:'resolution',name:'Resolução interna',value:label(res.current),res});
    if(introAvailable)rows.push({id:'intro',name:'Abertura do console',value:video.intro?'Mostrar':'Pular'});
    return rows;
  }
  function renderVideo(){
    const list=document.getElementById('videoList');
    list.innerHTML=videoRows().map(r=>'<button role="menuitem" data-video="'+r.id+'"><span>'+r.name+'</span><b>‹ '+r.value+'\u00a0›</b></button>').join('')+
      '<button role="menuitem" data-action="back"><span>Voltar</span></button>';
  }
  async function changeVideo(id,step){
    if(id==='scale'){const i=SCALES.findIndex(([v])=>v===video.scale);video.scale=SCALES[(Math.max(0,i)+step+SCALES.length)%SCALES.length][0];try{await window.lumeRetro.setVideo(info.console,{scale:video.scale})}catch{}}
    if(id==='intro'){video.intro=!video.intro;try{await window.lumeRetro.setVideo(info.console,{intro:video.intro})}catch{}}
    if(id==='smooth')video.smooth=!video.smooth;
    if(id==='filter'){const list=availableFilters();const i=list.findIndex(([f])=>f===video.filter);video.filter=list[(Math.max(0,i)+step+list.length)%list.length][0]}
    if(id==='resolution'){
      const res=resolutionOption();if(!res)return;
      const i=res.values.indexOf(res.current);const value=res.values[(Math.max(0,i)+step+res.values.length)%res.values.length];
      video.internal={...video.internal,[res.key]:value};
    }
    saveVideo();await applyVideo();renderVideo();
    document.querySelector('[data-video="'+id+'"]')?.focus();
    if(id==='resolution')toast('Alguns núcleos só aplicam a resolução depois de Reiniciar.');
    if(id==='intro')toast(video.intro?'A abertura aparece na próxima vez que o jogo abrir.':'A abertura será pulada na próxima vez que o jogo abrir.');
  }

  // ---------- Controles: teclas atuais do jogador 1 (mapa do EmulatorJS) e troca de teclas
  const controlsKey='lume-controles-'+info.console;
  const KEY_NAMES={'up arrow':'↑','down arrow':'↓','left arrow':'←','right arrow':'→',enter:'Enter',tab:'Tab',space:'Espaço',shift:'Shift',backspace:'Backspace',escape:'Esc'};
  const keyName=v=>{if(v===undefined||v===null||v==='')return '—';const n=typeof v==='number'||/^\d+$/.test(String(v))?(emulator?.keyMap?.[v]||String(v)):String(v);return KEY_NAMES[n]||n.toUpperCase()};
  const ACTIONS=[[[4,5,6,7],'Direcional'],[[8],'A'],[[0],'B'],[[9],'X'],[[1],'Y'],[[10],'L'],[[11],'R'],[[12],'L2'],[[13],'R2'],[[3],'Start'],[[2],'Select'],[[16,17,18,19],'Analógico esquerdo']];
  function renderKeys(){
    const map=(emulator?.controls||emulator?.defaultControllers||{})[0]||{};
    const rows=ACTIONS.map(([ids,name])=>{const keys=ids.map(i=>keyName(map[i]?.value));return keys.every(k=>k==='—')?'':'<div><span>'+name+'</span><b>'+(ids.length>1?keys.join(' '):keys[0])+'</b></div>'}).join('');
    document.getElementById('keysTable').innerHTML='<p class="menu-note">Teclado (jogador 1)</p><div class="keys-grid">'+rows+'<div><span>Menu do Lume</span><b>Esc</b></div></div>'+
      '<p class="menu-note">Controle: é só conectar (USB ou Bluetooth). L3 e R3 juntos, Home ou Select+Start abrem este menu. Para trocar os botões do controle, use Botões do controle.<br>Mouse: funciona nos jogos que usam (DOS, Amiga, PS1 com mouse); clique na tela do jogo.</p>';
  }
  function openRemap(){
    const panel=emulator?.controlMenu;if(!panel){toast('A troca de teclas não está disponível neste núcleo.');return}
    remapping=true;menu.hidden=true;panel.style.display='';
    const watch=new MutationObserver(()=>{
      if(panel.style.display!=='none')return;
      watch.disconnect();remapping=false;
      try{localStorage.setItem(controlsKey,JSON.stringify(emulator.controls));emulator.saveSettings?.()}catch{}
      menu.hidden=false;showPage('controls','remap');toast('Teclas salvas para '+info.consoleName+'.');
    });
    watch.observe(panel,{attributes:true,attributeFilter:['style']});
  }
  function resetKeys(){
    try{emulator.controls=JSON.parse(JSON.stringify(emulator.defaultControllers));localStorage.removeItem(controlsKey);emulator.saveSettings?.();emulator.setupKeys?.()}catch{}
    applyButtons();renderKeys();toast('Teclas padrão de volta.');
  }

  // ---------- Botões do controle (2.9.5, app/retro/botoes.js): função do jogo -> botão do controle, para todos os
  // consoles ou só para este. Salvo no Lume (config.json), igual ao PS4. O teclado continua na página "Teclado".
  const B=window.lumeBotoes;
  let buttons=B.sanitize(null),onlyThis=false;
  try{buttons=B.sanitize(await window.lumeRetro.buttonsGet());onlyThis=B.hasLayer(buttons,info.console)}catch(error){console.warn('botões',error)}
  const layerId=()=>onlyThis?info.console:null;
  function applyButtons(){
    if(!emulator?.controls)return;
    try{B.applyToControls(emulator.controls,B.effective(buttons,info.console));emulator.checkGamepadInputs?.()}catch(error){console.warn('botões',error)}
  }
  // Controle ligado enquanto o jogo ainda carregava: o EmulatorJS o vê, mas não o dá a nenhum jogador.
  function ligaControles(){
    const lugares=emulator?.gamepadSelection;if(!lugares)return;
    for(const g of emulator.gamepad?.gamepads||[]){const nome=g&&g.id+'_'+g.index,livre=lugares.indexOf('');if(g&&!lugares.includes(nome)&&livre>=0)lugares[livre]=nome}
    emulator.updateGamepadLabels?.();
  }
  function renderButtons(){
    const map=B.effective(buttons,layerId());
    const rows=['<button role="menuitem" data-btn="scope"><span>Valer para</span><b>‹ '+(onlyThis?info.consoleName:'Todos os consoles')+'\u00a0›</b></button>'];
    for(const f of B.FUNCS){
      const other=B.conflict(map,f.id);
      rows.push('<button role="menuitem" data-btn="'+f.id+'"><span>Função '+f.name+(other?'<small>também em '+other+'</small>':'')+'</span><b>‹ '+B.physName(map[f.id])+'\u00a0›</b></button>');
    }
    rows.push('<button role="menuitem" data-action="btn-swap"><span>Inverter Cruz e Bola</span></button>',
      '<button role="menuitem" data-action="btn-reset"><span>'+(onlyThis?'Restaurar padrão (usar os de todos os consoles)':'Restaurar padrão')+'</span></button>',
      '<button role="menuitem" data-action="back"><span>Voltar</span></button>');
    document.getElementById('buttonsList').innerHTML=rows.join('');
  }
  async function saveButtons(focus,message){
    try{buttons=B.sanitize(await window.lumeRetro.buttonsSet(buttons))}catch(error){toast('Não deu para salvar: '+(error.message||error),true)}
    applyButtons();renderButtons();
    (document.querySelector('#buttonsList [data-btn="'+focus+'"]')||document.querySelector('#buttonsList [data-action="'+focus+'"]'))?.focus();
    if(message)toast(message);
  }
  async function changeButton(id,step){
    if(id==='scope'){onlyThis=!onlyThis;renderButtons();document.querySelector('#buttonsList [data-btn="scope"]')?.focus();return}
    buttons=B.cycle(buttons,layerId(),id,step);
    await saveButtons(id);
  }

  // ---------- Espaços de estado (2.9.5, app/retro/estados.js): Salvar/Carregar estado abrem a lista de espaços com
  // data, hora e miniatura. Espaço 1 é o arquivo de antes. Igual ao PS4 (lume_estados.h).
  const E=window.lumeEstados;
  let slotMode='save',slotList=[],lastSlot=1;
  async function openSlots(mode){
    slotMode=mode;
    await leEspacos();
    document.getElementById('slotsTitle').textContent=mode==='save'?'Salvar estado':'Carregar estado';
    document.getElementById('slotsNote').textContent=mode==='save'?'Escolha o espaço. Salvar num espaço com data substitui o que estava nele.':'Escolha o espaço que quer carregar.';
    document.getElementById('slotsList').innerHTML=slotList.map(s=>{
      const img=fotoValida(s.thumb)?'<img src="'+s.thumb+'" alt="">':'<i class="slot-empty"></i>';
      return '<button role="menuitem" class="slot-row" data-action="slot-'+s.slot+'">'+img+'<span>'+E.label(s.slot,s.time)+'</span></button>';
    }).join('')+'<button role="menuitem" data-action="back"><span>Voltar</span></button>';
    showPage('slots','slot-'+lastSlot);
  }
  // Miniatura: a imagem do núcleo (PNG). Se demorar ou falhar, salva sem ela.
  // O núcleo só entrega a imagem com o jogo andando: o estado já foi lido e o menu fecha em seguida.
  async function thumbnail(){
    emulator.play(true);
    try{const png=await Promise.race([gm().screenshot(),new Promise(r=>setTimeout(()=>r(null),1500))]);return png&&png.length?png:null}catch{return null}
  }
  async function useSlot(slot){
    slot=E.slotOf(slot);
    if(slotMode==='save'){
      const state=gm().getState();
      const thumb=await thumbnail();
      await window.lumeRetro.writeState(state,slot,thumb);
      lastSlot=slot;toast('Estado salvo no espaço '+slot+'.');closeMenu();return;
    }
    if(!slotList.find(s=>s.slot===slot)?.time){toast('O espaço '+slot+' está vazio.');return}
    const state=await window.lumeRetro.readState(slot);
    if(!state||!state.length){toast('O espaço '+slot+' está vazio.');return}
    gm().loadState(new Uint8Array(state));lastSlot=slot;toast('Estado do espaço '+slot+' carregado.');closeMenu();
  }

  async function act(action){
    if(busy)return;busy=true;
    try{
      if(action==='continue')closeMenu();
      if(action==='save'||action==='load')await openSlots(action);
      if(action.startsWith('slot-'))await useSlot(action.slice(5));
      if(action==='video')showPage('video');
      if(action==='controls')showPage('controls');
      if(action==='buttons')showPage('buttons');
      if(action==='btn-swap'){buttons=B.swap(buttons,layerId());await saveButtons('btn-swap','Cruz e Bola trocados'+(onlyThis?' em '+info.consoleName:' em todos os consoles')+'.')}
      if(action==='btn-reset'){buttons=B.reset(buttons,layerId());await saveButtons('btn-reset',onlyThis?info.consoleName+' voltou a usar os botões de todos os consoles.':'Botões de volta ao padrão.')}
      if(action==='back')back();
      if(action==='remap')openRemap();
      if(action==='keys-reset')resetKeys();
      if(action==='restart'){gm().restart();toast('Jogo reiniciado.');closeMenu()}
      if(action==='exit'){await persistSram();await window.lumeRetro.exit()}
    }catch(error){toast('Não foi possível: '+(error.message||error),true)}
    finally{busy=false}
  }
  const activate=(element,step=1)=>{som(changer(element)?'mover':'confirmar');if(element?.dataset?.video)changeVideo(element.dataset.video,step);else if(element?.dataset?.btn)changeButton(element.dataset.btn,step);else act(element?.dataset?.action||'continue')};
  menu.addEventListener('click',event=>{const button=event.target.closest('button[data-action],button[data-video],button[data-btn]');if(button)activate(button,1)});
  const move=delta=>{const list=visibleButtons();const index=list.indexOf(document.activeElement);list[(index+delta+list.length)%list.length]?.focus();som('mover')};

  // Teclado: Esc abre/fecha (ou volta uma página); com o menu aberto, setas/Enter navegam (capturado antes do emulador).
  window.addEventListener('keydown',event=>{
    if(remapping)return;   // a tela de trocar teclas do EmulatorJS precisa receber as teclas
    if(event.key==='Escape'||event.key==='F1'){event.preventDefault();event.stopImmediatePropagation();menuOpen?back():openMenu();return}
    if(!menuOpen)return;
    event.stopImmediatePropagation();
    if(event.key==='ArrowDown'){event.preventDefault();move(1)}
    if(event.key==='ArrowUp'){event.preventDefault();move(-1)}
    if((event.key==='ArrowRight'||event.key==='ArrowLeft')&&changer(document.activeElement)){event.preventDefault();activate(document.activeElement,event.key==='ArrowRight'?1:-1)}
    if(event.key==='Enter'||event.key===' '){event.preventDefault();activate(document.activeElement,1)}
    if(event.key==='Backspace'){event.preventDefault();back()}
  },true);
  window.addEventListener('keyup',event=>{if(!remapping&&(menuOpen||event.key==='Escape'))event.stopImmediatePropagation()},true);

  // Controle: Home (botão 16), Select+Start ou L3+R3 abrem o menu; no menu, direcional/analógico, A confirma, B volta.
  // L3 e R3 são botões de jogo: só valem como atalho se os dois ficarem apertados juntos por um instante.
  const previous=new Map(),juntos=new Map(),SEGURA=250;
  function l3r3(pad,agora){
    if(!pad.buttons[10]?.pressed||!pad.buttons[11]?.pressed){juntos.delete(pad.index);return false}
    const desde=juntos.get(pad.index);
    if(desde===undefined){juntos.set(pad.index,agora);return false}
    if(desde<0||agora-desde<SEGURA)return false;
    juntos.set(pad.index,-1);return true;                  // uma vez por aperto
  }
  function pollPads(){
    for(const pad of navigator.getGamepads?.()||[]){
      if(!pad)continue;
      const now=pad.buttons.map(button=>button.pressed);
      const axisY=pad.axes[1]||0,axisX=pad.axes[0]||0;
      now.push(axisY>0.6,axisY<-0.6,axisX>0.6,axisX<-0.6);
      const before=previous.get(pad.index)||[];
      const pressed=index=>now[index]&&!before[index];
      const n=now.length;
      if(remapping){previous.set(pad.index,now);continue}
      const atalho=l3r3(pad,performance.now());
      if(atalho||pressed(16)||(now[8]&&now[9]&&(pressed(8)||pressed(9))))menuOpen?closeMenu():openMenu();
      else if(menuOpen){
        if(pressed(13)||pressed(n-4))move(1);
        if(pressed(12)||pressed(n-3))move(-1);
        if((pressed(15)||pressed(n-2))&&changer(document.activeElement))activate(document.activeElement,1);
        if((pressed(14)||pressed(n-1))&&changer(document.activeElement))activate(document.activeElement,-1);
        if(pressed(0))activate(document.activeElement,1);
        if(pressed(1))back();
      }
      previous.set(pad.index,now);
    }
    requestAnimationFrame(pollPads);
  }
  requestAnimationFrame(pollPads);

  window.lumeRetro.onFlush(async()=>{await persistSram();await window.lumeRetro.exit()});
  window.addEventListener('blur',()=>persistSram());
  setInterval(persistSram,5000);

  // ---------- EmulatorJS (arquivos locais em lume-retro://app/emulatorjs/)
  const hidden={},cor=nome=>getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
  for(const key of ['playPause','play','pause','restart','mute','unmute','settings','fullscreen','saveState','loadState',
    'screenRecord','gamepad','cheat','volume','saveSavFiles','loadSavFiles','quickSave','quickLoad','screenshot',
    'cacheManager','exitEmulation','netplay','diskButton'])hidden[key]=false;
  Object.assign(window,{
    EJS_player:'#game',EJS_core:info.core,EJS_gameUrl:info.romUrl,EJS_gameName:info.file.replace(/\.[^.]+$/,''),
    EJS_gameID:info.gameNumber,EJS_pathtodata:'lume-retro://app/emulatorjs/',EJS_startOnLoaded:true,
    EJS_language:'pt-BR',EJS_disableAutoLang:true,EJS_Buttons:hidden,EJS_color:cor('--brasa'),EJS_backgroundColor:cor('--palco'),
    EJS_disableDatabases:true,EJS_threads:Boolean(info.threads),EJS_noAutoFocus:false,
    EJS_defaultOptions:{'save-save-interval':'0',...(introAvailable?{[INTRO_OPTION]:video.intro?'enabled':'disabled'}:{})},
    EJS_onGameStart:async()=>{
      emulator=window.EJS_emulator;
      try{await restoreSram()}catch(error){console.warn('Não foi possível restaurar o save',error)}
      applyButtons();   // botões do Lume valem mais que os guardados pelo EmulatorJS
      try{ligaControles()}catch(error){console.warn('controles',error)}
      started=true;
      window.__lumeRetroStarted=true;
      applyVideo();
    }
  });
  if(info.biosUrl)window.EJS_biosUrl=info.biosUrl;
  // O EmulatorJS guarda as opções do núcleo por jogo e elas valeriam mais que EJS_defaultOptions: a escolha do Lume vence.
  if(introAvailable){
    for(let i=0;i<localStorage.length;i++){
      const k=localStorage.key(i);if(!k||!k.includes('-'+info.core))continue;
      try{const v=JSON.parse(localStorage.getItem(k));if(v&&v.settings&&typeof v.settings==='object'&&INTRO_OPTION in v.settings){v.settings[INTRO_OPTION]=video.intro?'enabled':'disabled';localStorage.setItem(k,JSON.stringify(v))}}catch{}
    }
  }
  // Teclas trocadas pela pessoa valem para todos os jogos deste console.
  try{const saved=JSON.parse(localStorage.getItem(controlsKey)||'null');if(saved)window.EJS_defaultControls=saved}catch{}
  const loader=document.createElement('script');
  loader.src='lume-retro://app/emulatorjs/loader.js';
  document.body.append(loader);

  // Para os testes automáticos (test/test-retro.js) conseguirem acionar o menu.
  window.__lumeRetro={openMenu,closeMenu,act,persistSram,showPage,openSlots,useSlot,changeVideo,changeButton,applyButtons,get buttons(){return buttons},videoRows,openRemap,fitGame,get fit(){return window.__lumeFit},get video(){return video},get page(){return page},get remapping(){return remapping},get started(){return started},get menuOpen(){return menuOpen}};
})();
