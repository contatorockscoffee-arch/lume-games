// Abas "Emuladores" e "Jogos" (Lume Retro), no mesmo jeito do app do PS4:
// - Emuladores: cards dos consoles; ao abrir um console, aparecem os jogos dele.
// - Jogos: tudo o que você tem (backups de todos os consoles + homebrew baixado), com filtro por console.
// O Lume não baixa jogos: os backups são do próprio usuário, lidos das pastas do PC.
(function(){
  if(!window.desktop?.retroLibrary)return;
  const q=(s,r=document)=>r.querySelector(s);
  const grid=q('#retroGrid'),dialog=q('#retroDialog'),details=q('#retroDetails');
  const consolesGrid=q('#emuConsoles'),consoleView=q('#emuConsoleView'),search=q('#retroSearch');
  const contentGrid=q('#contentGrid'),contentFilters=q('#contentFilters'),contentSearch=q('#contentSearch');
  const esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const bytes=n=>typeof formatBytes==='function'?formatBytes(n):(Number(n)/1048576).toFixed(1)+' MB';
  const toast=text=>typeof showToast==='function'?showToast(text):console.log(text);
  const plural=(n,one,many)=>n+' '+(n===1?one:many);
  let library={games:[],consoles:[],romRoot:''},loaded=false,loading=null;
  let emuConsole=null;            // console aberto na aba Emuladores (null = tela dos consoles)
  let contentFilter='all';        // filtro da aba Jogos: 'all', id do console ou 'homebrew'
  let downloaded=[];              // homebrew baixado que ainda está no PC
  const covers=new Map();
  let consoleFilter='all';        // cards da aba Emuladores: 'all' ou 'games' (só os que têm jogo)
  const PHOTOS=new Set(['nes','snes','n64','gb','gbc','gba','nds','virtualboy','megadrive','mastersystem','gamegear','sg1000','segacd','sega32x','saturn','ps1','psp',
    'pcengine','pcenginecd','supergrafx','pcfx','ngp','ngpc','wonderswan','wonderswancolor','atari2600','atari5200','atari7800','atarilynx','jaguar','colecovision',
    'arcade','fbneo','amstradcpc','zxspectrum','zx81','c64','amiga','ps2','ps3','gamecube','wii','wiiu','3ds','dreamcast','xbox','switch']);
  const rgba=(hex,a)=>{const n=parseInt(String(hex).slice(1),16)||0x32a8ff;return 'rgba('+(n>>16&255)+','+(n>>8&255)+','+(n&255)+','+a+')'};
  const emuName=c=>c.emulator?.name||'emulador instalado';

  function placeholder(game){
    const palettes=[['#32a8ff','#7744ff'],['#63e6ff','#1676ff'],['#ff6ec7','#7b2cff'],['#50fa7b','#008f7a'],['#ffbe44','#ff6b35']];
    let h=0;for(const ch of game.console)h=(h*31+ch.charCodeAt(0))|0;
    const p=palettes[Math.abs(h)%palettes.length];
    const words=game.title.split(/\s+/),lines=[];let line='';
    for(const word of words){if((line+' '+word).trim().length>16&&line){lines.push(line);line=word}else line=(line+' '+word).trim()}
    if(line)lines.push(line);
    const text=lines.slice(0,4).map((l,i)=>'<text x="40" y="'+(300+i*56)+'" fill="white" font-family="Arial,sans-serif" font-size="40" font-weight="900">'+esc(l)+'</text>').join('');
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="600" height="750" viewBox="0 0 600 750"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="'+p[0]+'"/><stop offset="1" stop-color="'+p[1]+'"/></linearGradient></defs><rect width="600" height="750" fill="#07101f"/><circle cx="500" cy="90" r="230" fill="url(#g)" opacity=".5"/>'+text+'</svg>';
    return 'data:image/svg+xml;charset=UTF-8,'+encodeURIComponent(svg);
  }
  const coverOf=game=>covers.get(game.id)||placeholder(game);
  const subtitle=game=>[game.year,game.genre,bytes(game.size)].filter(Boolean).join(' · ');
  const countOf=id=>library.games.filter(g=>g.console===id).length;
  const consoleOf=id=>library.consoles.find(c=>c.id===id);
  const matches=(text,...fields)=>!text||fields.some(f=>String(f||'').toLowerCase().includes(text));

  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting)continue;
      observer.unobserve(entry.target);
      const id=entry.target.dataset.retroId;
      if(covers.has(id))continue;
      window.desktop.retroCover(id).then(url=>{
        if(!url)return;
        covers.set(id,url);
        for(const img of document.querySelectorAll('img[data-cover-for="'+CSS.escape(id)+'"]'))img.src=url;
      }).catch(()=>{});
    }
  },{rootMargin:'400px'});
  const romCard=g=>'<button class="media-card retro-card focusable" data-retro-id="'+esc(g.id)+'" aria-label="Abrir '+esc(g.title)+'"><img class="card-cover" data-cover-for="'+esc(g.id)+'" src="'+esc(coverOf(g))+'" alt="" loading="lazy" decoding="async"><span class="card-gradient"></span><span class="card-type">'+esc(g.consoleLabel)+'</span><span class="card-info"><h3>'+esc(g.title)+'</h3><p>'+esc(subtitle(g))+'</p></span></button>';
  function watchCovers(root){for(const card of root.querySelectorAll('.retro-card'))if(!covers.has(card.dataset.retroId))observer.observe(card)}

  // ---------------------------------------------------------------- aba Emuladores
  function renderConsoles(){
    const total=library.games.length;
    q('#emuKicker').textContent='EMULADORES · '+plural(library.consoles.length,'CONSOLE','CONSOLES');
    q('#retroHeading').textContent='Emuladores';
    q('#emuIntro').textContent='Escolha um console para ver e jogar os seus backups aqui mesmo no PC. O Lume não baixa jogos: coloque os arquivos na pasta de cada console.';
    q('#retroCount').textContent=plural(total,'jogo no total','jogos no total');
    q('#retroEmpty').hidden=total>0;
    const withGames=library.consoles.filter(c=>countOf(c.id));
    if(consoleFilter==='games'&&!withGames.length)consoleFilter='all';
    const list=consoleFilter==='games'?withGames:library.consoles;
    q('#emuFilters').innerHTML=[['all','Todos os consoles',library.consoles.length],['games','Com jogos',withGames.length]]
      .map(([id,label,n])=>'<button type="button" class="filter-chip focusable" data-console-filter="'+id+'" aria-pressed="'+(id===consoleFilter)+'">'+label+' <span>'+n+'</span></button>').join('');
    // Cartão em retrato, igual ao do PS4: foto do console, sigla, nome, fabricante · ano e quantidade de jogos.
    consolesGrid.innerHTML=list.map(c=>{
      const n=countOf(c.id),external=c.kind==='external';
      const art=PHOTOS.has(c.id)?'<span class="ph"><img src="retro/consoles/'+esc(c.id)+'.png" alt="" decoding="async"></span>':'<span class="ph ph-text">'+esc(c.short)+'</span>';
      return '<button class="console-card focusable'+(n?'':' empty')+'" data-console="'+esc(c.id)+'" style="--c:'+esc(c.color)+';--cg:'+rgba(c.color,.55)+';--cs:'+rgba(c.color,.14)+'" aria-label="'+esc(c.name)+', '+plural(n,'jogo','jogos')+'">'+
        '<span class="wm" aria-hidden="true">'+esc(c.short)+'</span>'+art+
        '<span class="tag">'+esc(c.short)+'</span>'+
        (external?'<span class="ext" title="Abre no emulador instalado no PC">'+esc(emuName(c).toUpperCase())+'</span>':'')+
        '<span class="info"><strong class="name">'+esc(c.name)+'</strong><span class="meta">'+esc([c.maker,c.year].filter(Boolean).join(' · '))+'</span>'+
        '<span class="count">'+(n?plural(n,'jogo','jogos'):'Sem jogos')+'</span></span></button>';
    }).join('');
  }
  // Aviso do console aberto: BIOS (embutidos) ou o emulador instalado (PS2, GameCube, Wii, PS3...).
  function renderConsoleNote(c){
    const note=q('#emuConsoleNote');
    if(c.kind==='external'){
      const e=c.emulator||{};
      note.hidden=false;note.className='console-note external';
      // Três situações: .exe escolhido pela pessoa; emulador que vem com o Lume; nenhum (Switch).
      const title=e.exe?'Abre no '+esc(e.name||'emulador escolhido')+' que você escolheu':e.bundled?'Vem com o Lume: '+esc(e.name)+' '+esc(e.bundled.version):'Escolha o emulador de '+esc(c.name);
      const text=e.exe?esc(e.exe):e.bundled?'Já está pronto, não precisa instalar nada. O Lume abre o jogo direto no '+esc(e.name)+' (licença '+esc(e.bundled.license)+'); os saves ficam no próprio emulador.'
        :'Este console roda num emulador instalado no seu PC. O Lume só abre o programa com o jogo; os saves ficam no próprio emulador.';
      note.innerHTML='<div><strong>'+title+'</strong><p>'+text+'</p>'+(e.note?'<p class="muted">'+esc(e.note)+'</p>':'')+'</div>'+
        '<div class="console-note-actions">'+
        (e.exe||e.bundled?'<button type="button" class="primary-button focusable" data-emu-open>Abrir o '+esc(e.exe?(e.name||'emulador'):e.name)+'</button>':'')+
        '<button type="button" class="'+(e.exe||e.bundled?'ghost-button':'primary-button')+' focusable" data-emu-pick>'+(e.exe?'Trocar emulador':e.bundled?'Usar outro emulador':'Escolher emulador (.exe)')+'</button>'+
        (e.exe&&e.bundled?'<button type="button" class="ghost-button focusable" data-emu-clear>Voltar ao que vem com o Lume</button>':e.exe?'<button type="button" class="ghost-button focusable" data-emu-clear>Esquecer</button>':'')+
        (e.site?'<button type="button" class="ghost-button focusable" data-emu-site>Site oficial</button>':'')+'</div>'+
        '<div id="emuReady" class="emu-ready"></div><div id="emuControls" class="emu-controls"></div>';
      fillReady(c);fillControls(c);
      return;
    }
    if(c.bios){
      note.hidden=false;note.className='console-note';
      note.innerHTML='<div><strong>'+(c.bios.required?'Precisa da BIOS do console':'BIOS opcional')+'</strong><p>'+esc(c.bios.files.join(' ou '))+' na pasta "'+esc(c.id)+'" (ou "'+esc(c.id)+'\\bios"). O Lume não baixa BIOS: use a do seu próprio aparelho.</p></div>';
      return;
    }
    note.hidden=true;note.innerHTML='';
  }
  function renderConsoleGames(){
    const c=consoleOf(emuConsole);if(!c){emuConsole=null;return renderEmu()}
    const all=library.games.filter(g=>g.console===c.id),text=fold(search.value.trim());
    const games=all.filter(g=>!text||fold(g.title).includes(text)||fold(g.file).includes(text)).sort(byTitle);
    q('#emuKicker').textContent='EMULADORES · '+c.label;
    q('#retroHeading').textContent=c.name;
    q('#retroCount').textContent=plural(all.length,'jogo','jogos');
    q('#emuIntro').textContent='Seus jogos de '+c.name+'. Clique num jogo para ver os detalhes e jogar.';
    q('#emuConsoleInfo').textContent=plural(games.length,'jogo','jogos')+(c.core?' · núcleo '+c.core:' · abre no '+emuName(c));
    q('#retroEmpty').hidden=true;
    q('#emuFilters').hidden=true;
    renderConsoleNote(c);
    const empty=q('#emuConsoleEmpty');
    empty.hidden=games.length>0;
    empty.textContent=all.length?'Nenhum jogo com esse nome.':'Nenhum jogo de '+c.name+' ainda. Coloque seus backups na pasta "'+c.id+'" e clique em Atualizar biblioteca.';
    grid.innerHTML=games.map(romCard).join('');
    watchCovers(grid);
  }
  function renderEmu(){
    consolesGrid.hidden=Boolean(emuConsole);consoleView.hidden=!emuConsole;q('#emuFilters').hidden=Boolean(emuConsole);
    if(emuConsole)renderConsoleGames();else renderConsoles();
  }
  function openConsole(id){emuConsole=id;search.value='';renderEmu();window.scrollTo({top:0});setTimeout(()=>(grid.querySelector('.retro-card')||q('#emuBack')).focus(),0)}
  function backToConsoles(){const last=emuConsole;emuConsole=null;renderEmu();setTimeout(()=>consolesGrid.querySelector('[data-console="'+CSS.escape(last||'')+'"]')?.focus(),0)}

  // ---------------------------------------------------------------- aba Jogos (tudo o que você tem)
  async function refreshDownloaded(){
    const list=typeof localLibrary!=='undefined'&&Array.isArray(localLibrary)?localLibrary:[];
    const seen=new Set(),entries=[];
    for(const entry of list){ // o mais recente primeiro; um card por item
      if(entry.type==='filmes'||!entry.copy)continue;
      const key=entry.id||entry.copy.path;if(seen.has(key))continue;seen.add(key);entries.push(entry);
    }
    let present=entries.map(()=>false);
    if(entries.length){try{present=await window.desktop.checkLocalCopies(entries.map(e=>e.copy))}catch{}}
    const items=typeof state!=='undefined'?state.items:[];
    downloaded=entries.filter((_,i)=>present[i]).map(entry=>({entry,item:items.find(i=>i.id===entry.id)||(entry.serial?items.find(i=>i.serial===entry.serial):null)||null}));
    renderContent();
  }
  function hbCover(d){return (d.item?.cover&&(typeof capaLocal==='function'?capaLocal(d.item.cover):d.item.cover))||(typeof retroCover==='function'?retroCover(d.entry.title,d.entry.serial||'HOMEBREW',0):'')}
  // 1.9.0: a página de conteúdos serve duas abas, igual ao PS4:
  //   Games = o que você baixou da Loja; ROMs = seus backups de todos os consoles (filtro por console).
  let contentMode='games';
  const fold=v=>String(v||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  const byTitle=(a,b)=>a.title.localeCompare(b.title,'pt-BR',{sensitivity:'base',numeric:true});
  function sortList(list,order){
    if(order==='za')return list.sort((a,b)=>byTitle(b,a));
    if(order==='size')return list.sort((a,b)=>(b.size||0)-(a.size||0)||byTitle(a,b));
    return list.sort(byTitle);
  }
  function contentItems(filter){
    const text=fold(contentSearch.value.trim()),order=q('#contentSort')?.value||'az';
    const has=(...fields)=>!text||fields.some(f=>fold(f).includes(text));
    if(contentMode==='roms')return sortList(library.games.filter(g=>(filter==='all'||g.console===filter)&&has(g.title,g.file)).map(g=>({kind:'rom',title:g.title,size:g.size,g})),order);
    return sortList(downloaded.filter(d=>has(d.entry.title,d.entry.filename,d.entry.serial)).map(d=>({kind:'hb',title:d.entry.title,size:d.entry.copy?.size,d})),order);
  }
  function renderContent(){
    const roms=contentMode==='roms';
    const chips=roms?[['all','Todos os consoles',library.games.length]]:[['all','Baixados',downloaded.length]];
    if(roms)for(const c of library.consoles){const n=countOf(c.id);if(n)chips.push([c.id,c.name,n])}
    if(!chips.some(([id])=>id===contentFilter))contentFilter='all';
    contentFilters.innerHTML=chips.map(([id,label,n])=>'<button type="button" class="filter-chip focusable" data-content-filter="'+esc(id)+'" aria-pressed="'+(id===contentFilter)+'">'+esc(label)+' <span>'+n+'</span></button>').join('')+
      (roms?'':'<button type="button" class="filter-chip focusable" data-content-favorites aria-pressed="false">Favoritos <span id="favoriteCount">'+(window.lumeFavorites?.records?.size??0)+'</span></button>');
    const items=contentItems(contentFilter),chip=chips.find(([id])=>id===contentFilter);
    q('#contentKicker').textContent=roms?'ROMS · '+(contentFilter==='all'?'TODOS OS CONSOLES':chip[1].toUpperCase()):'GAMES · BAIXADOS';
    q('#contentHeading').textContent=roms?'ROMs':'Games';
    q('#contentIntro').textContent=roms?'Seus backups de todos os consoles. Para jogar num console só, use o modo emulação (aba Emuladores).':'O que você já baixou da Loja e ainda está no PC.';
    q('#contentCount').textContent=plural(items.length,'item','itens');
    const nothing=roms?!library.games.length:!downloaded.length;
    q('#contentEmpty').hidden=!nothing;
    q('#contentEmpty p').textContent=roms?'Coloque seus jogos na pasta de cada console ou use "Escanear pasta ou disco" na aba Emuladores.':'Baixe homebrew ou emuladores na Loja: o que estiver no PC aparece aqui.';
    contentGrid.innerHTML=items.map(x=>x.kind==='rom'?romCard(x.g):
      '<button class="media-card hb-card focusable" data-hb-id="'+esc(x.d.entry.id||x.d.entry.copy.path)+'" aria-label="Abrir '+esc(x.title)+'"><img class="card-cover" src="'+esc(hbCover(x.d))+'" alt="" loading="lazy" decoding="async"><span class="card-gradient"></span><span class="card-type">HOMEBREW</span><span class="card-info"><h3>'+esc(x.title)+'</h3><p>'+esc(['Baixado',x.d.entry.serial,bytes(x.d.entry.copy.size)].filter(Boolean).join(' · '))+'</p></span></button>').join('')+
      (!nothing&&!items.length?'<p class="empty-state">Nada encontrado com esse nome.</p>':'');
    for(const img of contentGrid.querySelectorAll('.hb-card img'))img.addEventListener('error',()=>{const d=downloaded.find(x=>(x.entry.id||x.entry.copy.path)===img.closest('.hb-card').dataset.hbId);if(d&&typeof retroCover==='function')img.src=retroCover(d.entry.title,d.entry.serial||'HOMEBREW',0)},{once:true});
    watchCovers(contentGrid);
  }
  async function sendLocalCopy(entry){
    const config=typeof loadFtp==='function'?loadFtp():{};
    if(!config.host){window.lumeNav?.show('ftp');toast('Informe o IP do PS4 e clique em Conectar; depois envie de novo.');return}
    try{
      const r=await window.desktop.ftpmEnqueue({config,direction:'up',items:[{path:entry.copy.path}],remoteFolder:config.remotePath||'/data/pkg',overwrite:false});
      toast(r?.added?'Enviando ao PS4: acompanhe na aba FTP.':'Nada para enviar.');
    }catch(error){toast('Não foi possível enviar ao PS4: '+(error?.message||error))}
  }
  function openHomebrew(key){
    const d=downloaded.find(x=>(x.entry.id||x.entry.copy.path)===key);if(!d)return;
    const {entry,item}=d,file=item?.files?.find(f=>f.name===entry.filename)||null,cover=hbCover(d);
    const rows=[['Arquivo',entry.filename],['Tamanho',bytes(entry.copy.size)],['Código',entry.serial],['Salvo em',entry.copy.path]].filter(([,v])=>v).map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join('');
    details.innerHTML='<div class="details-backdrop" style="background-image:url(\''+esc(cover)+'\')"></div><button class="dialog-close focusable" data-close aria-label="Fechar">×</button><div class="details-body"><div><img class="details-cover" src="'+esc(cover)+'" alt="Capa de '+esc(entry.title)+'"></div><div class="details-copy"><span class="dialog-kicker">HOMEBREW BAIXADO</span><h2>'+esc(entry.title)+'</h2><dl class="retro-meta">'+rows+'</dl><div class="details-actions">'+'<button class="primary-button focusable" data-send>Enviar ao PS4</button>'+'<button class="ghost-button focusable" data-folder>Abrir pasta</button>'+(item?'<button class="ghost-button focusable" data-store>Ver na Loja</button>':'')+'</div></div></div>';
    dialog.showModal();
    (q('[data-send]',details)||q('[data-folder]',details)).focus();
    q('[data-close]',details).onclick=()=>dialog.close();
    q('[data-folder]',details).onclick=async()=>{if(!await window.desktop.showLocalCopy(entry.copy)){toast('O arquivo não está mais no lugar salvo.');dialog.close();refreshDownloaded()}};
    // 2.9.4: envia o arquivo que JÁ está no PC (fila do FTP), sem baixar de novo da internet e mesmo que o item
    // tenha saído da Loja. Antes o botão só aparecia com o item na Loja e baixava tudo de novo para mandar ao PS4.
    q('[data-send]',details).onclick=()=>{dialog.close();sendLocalCopy(entry)};
    if(item)q('[data-store]',details).onclick=()=>{dialog.close();window.lumeNav?.show('loja');window.openDetails(item.id)};
  }

  // ---------------------------------------------------------------- comum
  function render(){renderEmu();renderContent()}
  async function refresh(showMessage){
    if(loading)return loading;
    const button=q('#retroRefresh');button.disabled=true;button.textContent='Lendo pastas…';
    loading=(async()=>{
      try{
        library=await window.desktop.retroLibrary();
        loaded=true;render();renderSources();
        if(showMessage)toast(plural(library.games.length,'jogo','jogos')+' na biblioteca.');
      }catch(error){toast('Não foi possível ler as pastas: '+(error.message||error))}
      finally{button.disabled=false;button.textContent='Atualizar biblioteca';loading=null}
    })();
    return loading;
  }
  // ---------------------------------------------------------------- Emuladores de PC: o que falta e controles
  const GUIDE={
    ps2:{title:'Falta a BIOS do PS2',text:'A BIOS é um arquivo do seu próprio PlayStation 2. Ela é da Sony e não pode ser baixada da internet, por isso o Lume não traz. Como tirar do seu PS2 (só uma vez):',
      steps:['Num PS2 que roda homebrew (com FreeMcBoot, por exemplo), abra o programa gratuito biosdrain a partir de um pendrive.','Ele grava a BIOS no pendrive (um arquivo .bin de 4 MB).','Clique em "Abrir pasta da BIOS" e copie o arquivo para lá. Pronto: o Lume reconhece sozinho e o PCSX2 já está apontado para essa pasta.'],
      link:['Guia oficial do PCSX2','https://pcsx2.net/docs/setup/bios/']},
    xbox:{title:'Faltam os arquivos do seu Xbox',text:'O HD do Xbox já vem com o Lume. Faltam 2 arquivos que são do próprio console (da Microsoft) e não podem ser baixados:',
      steps:['MCPX (um arquivo de 512 bytes) e BIOS (um arquivo de 256 KB ou 1 MB), tirados de um Xbox original destravado. O guia oficial do xemu explica como.','Clique em "Abrir pasta da BIOS" e copie os dois arquivos para lá.','O Lume reconhece pelo tamanho e configura o xemu sozinho.'],
      link:['Guia oficial do xemu','https://xemu.app/docs/required-files/']}
  };
  async function fillReady(c){
    const box=q('#emuReady');if(!box)return;
    let r;try{r=await window.desktop.retroReady(c.id)}catch{return}
    if(q('#emuReady')!==box)return;
    if(c.id==='ps3'){
      box.innerHTML=r.ok?'<p class="ok">✓ Firmware do PS3 instalado. É só jogar.</p>'
        :'<p><strong>Falta instalar o firmware do PS3</strong> (gratuito, do site oficial da Sony). Clique no botão: o Lume abre a página da Sony, você clica em baixar e o resto é automático.</p><div class="console-note-actions"><button type="button" class="primary-button focusable" data-ps3-fw>Instalar firmware do PS3</button><button type="button" class="ghost-button focusable" data-ps3-file>Já tenho o arquivo PS3UPDAT.PUP</button></div><p class="muted" id="ps3Status"></p>';
      return;
    }
    const g=GUIDE[c.id];if(!g){box.innerHTML='';return}
    box.innerHTML=r.ok?'<p class="ok">✓ '+(c.id==='ps2'?'BIOS do PS2 encontrada ('+esc(r.detail)+'). É só jogar.':'Arquivos do Xbox encontrados. É só jogar.')+'</p>'
      :'<p><strong>'+g.title+'</strong>'+(r.detail&&c.id==='xbox'?' ('+esc(r.detail)+')':'')+'</p><p>'+g.text+'</p><ol>'+g.steps.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ol>'+
       '<div class="console-note-actions"><button type="button" class="primary-button focusable" data-bios-folder>Abrir pasta da BIOS</button><button type="button" class="ghost-button focusable" data-guide="'+esc(g.link[1])+'">'+esc(g.link[0])+'</button><button type="button" class="ghost-button focusable" data-recheck>Já coloquei: conferir</button></div>';
  }
  const KEY_HELP={ps2:'setas = direcional · K/L/J/I = ✕ ○ □ △ · Q/E = L1/R1 · 1/3 = L2/R2 · Enter = Start · Backspace = Select · WASD = analógico · Esc = menu',
    wiiu:'setas = direcional · L/K/I/J = A B X Y · Q/E = L/R · 1/3 = ZL/ZR · Enter = + · Backspace = − · WASD e TFGH = analógicos'};
  async function fillControls(c){
    const box=q('#emuControls');if(!box)return;
    let s;try{s=await window.desktop.retroControls()}catch{return}
    if(q('#emuControls')!==box)return;
    const chip=(v,l)=>'<button type="button" class="filter-chip focusable" data-ctl="'+v+'" aria-pressed="'+(s.modo===v)+'">'+l+'</button>';
    box.innerHTML='<p><strong>Jogar com:</strong></p><div class="filter-chips">'+chip('auto','Automático')+chip('controle','Controle')+chip('teclado','Teclado')+'</div>'+
      '<p class="muted">'+(s.padName?'🎮 Controle reconhecido: '+esc(s.padName)+'. ':'Nenhum controle reconhecido ainda (aperte um botão do controle com o Lume aberto). ')+
      'Agora: <b>'+(s.efetivo==='controle'?'controle':'teclado')+'</b>.'+(c.id==='ps2'||c.id==='dreamcast'?' Neste console o teclado e o controle funcionam juntos.':'')+'</p>'+
      (s.efetivo==='teclado'&&KEY_HELP[c.id]?'<p class="muted">Teclado: '+KEY_HELP[c.id]+'</p>':'')+
      (c.id==='3ds'&&s.efetivo==='controle'?'<p class="muted">No 3DS o Azahar usa o teclado por padrão. Para o controle: "Abrir o Azahar" › Emulação › Configurar › Controles › "Mapeamento automático".</p>':'');
  }
  window.desktop.onRetroPs3Status?.(st=>{const p=q('#ps3Status');if(p)p.textContent=st.texto;if(st.fase==='pronto'){const c=consoleOf(emuConsole);if(c)fillReady(c)}});
  window.addEventListener('gamepadconnected',event=>{window.desktop.retroGamepad?.(event.gamepad.id);const c=consoleOf(emuConsole);if(c?.kind==='external')fillControls(c)});

  function enterEmulators(){if(!loaded)refresh(false);else renderEmu();for(const pad of navigator.getGamepads?.()||[])if(pad){window.desktop.retroGamepad?.(pad.id);break}}
  function enterContent(){if(!loaded)refresh(false);refreshDownloaded()}
  // Mantido para os testes e para quem chamava a antiga aba "Jogos".
  function showRetro(visible){if(visible)window.lumeNav?.show('emuladores')}

  q('#retroRefresh').addEventListener('click',()=>refresh(true));
  search.addEventListener('input',renderConsoleGames);
  contentSearch.addEventListener('input',renderContent);
  const openFolder=()=>window.desktop.retroOpenFolder(emuConsole||'');
  q('#retroOpenFolder').addEventListener('click',openFolder);
  q('[data-retro-open]').addEventListener('click',openFolder);
  q('#emuConsoleFolder').addEventListener('click',openFolder);
  q('#emuBack').addEventListener('click',backToConsoles);
  q('#retroPickRoot').addEventListener('click',async()=>{const result=await window.desktop.retroPickRoot();if(result?.ok){covers.clear();await refresh(true)}});
  consolesGrid.addEventListener('click',event=>{const card=event.target.closest('.console-card');if(card)openConsole(card.dataset.console)});
  q('#emuFilters').addEventListener('click',event=>{const chip=event.target.closest('[data-console-filter]');if(!chip)return;consoleFilter=chip.dataset.consoleFilter;renderConsoles();q('#emuFilters [data-console-filter="'+consoleFilter+'"]')?.focus()});
  // Emulador instalado pelo usuário (PS2, GameCube, Wii, PS3, Wii U, 3DS, Dreamcast, Xbox, Switch).
  q('#emuConsoleNote').addEventListener('click',async event=>{
    const c=consoleOf(emuConsole);if(!c)return;
    if(event.target.closest('[data-emu-site]'))return window.desktop.retroEmulatorSite(c.id);
    const ctl=event.target.closest('[data-ctl]');
    if(ctl){await window.desktop.retroControlsSet(ctl.dataset.ctl);return fillControls(c)}
    if(event.target.closest('[data-bios-folder]'))return window.desktop.retroOpenBiosFolder(c.id);
    const guide=event.target.closest('[data-guide]');if(guide)return window.desktop.openExternal(guide.dataset.guide);
    if(event.target.closest('[data-recheck]')){await fillReady(c);toast(q('#emuReady .ok')?'Tudo certo!':'Ainda não encontrei os arquivos nessa pasta.');return}
    if(event.target.closest('[data-ps3-fw],[data-ps3-file]')){
      const file=Boolean(event.target.closest('[data-ps3-file]'));
      for(const b of document.querySelectorAll('[data-ps3-fw],[data-ps3-file]'))b.disabled=true;
      try{const r=file?await window.desktop.retroPs3FirmwareFile():await window.desktop.retroPs3Firmware();if(r?.ok)toast('Firmware do PS3 instalado!')}
      catch(error){const m=String(error.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');if(m!=='cancelado')toast(m)}
      await fillReady(c);return;
    }
    if(event.target.closest('[data-emu-open]')){
      try{await window.desktop.retroOpenEmulator(c.id);toast('Abrindo o '+(c.emulator.name||'emulador')+'…')}
      catch(error){toast(String(error.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,''))}
      return;
    }
    if(event.target.closest('[data-emu-clear]')){await window.desktop.retroClearEmulator(c.id);c.emulator.exe='';return renderConsoleGames()}
    if(event.target.closest('[data-emu-pick]')){
      try{const r=await window.desktop.retroPickEmulator(c.id);if(r?.ok){c.emulator.exe=r.exe;renderConsoleGames();toast('Emulador de '+c.name+' escolhido.')}}
      catch(error){toast(String(error.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,''))}
    }
  });
  // Créditos das fotos dos consoles (licenças do Wikimedia Commons).
  q('#retroCredits').addEventListener('click',async()=>{
    const list=q('#creditsList');
    if(!list.childElementCount){
      try{
        const credits=await window.desktop.retroCredits();
        list.innerHTML=credits.map(c=>'<li><img src="retro/consoles/'+esc(c.console)+'.png" alt=""><div><strong>'+esc(c.name)+'</strong><span>'+esc(c.artist||'Autor não informado')+' · '+esc(c.license)+'</span><button type="button" class="link-button focusable" data-credit-page="'+esc(c.page)+'">'+esc(c.file)+'</button></div></li>').join('');
      }catch{list.innerHTML='<li>Não foi possível ler os créditos.</li>'}
    }
    q('#creditsDialog').showModal();
  });
  q('#creditsList').addEventListener('click',event=>{const b=event.target.closest('[data-credit-page]');if(b)window.desktop.openExternal(b.dataset.creditPage)});
  q('[data-credits-close]').addEventListener('click',()=>q('#creditsDialog').close());

  // ---------------------------------------------------------------- Escanear pasta ou disco (inclusive HD externo)
  const scanDialog=q('#scanDialog'),num=n=>Number(n||0).toLocaleString('pt-BR');
  let lastScan=null;
  const fmtDate=t=>t?new Date(t).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'';
  function renderSources(){
    const list=q('#scanSourceList'),items=library.sources||[];
    q('#retroSources').textContent='Pastas escaneadas'+(items.length?' ('+items.length+')':'');
    list.innerHTML=items.length?items.map(s=>'<li class="'+(s.online?'':'offline')+'"><div><strong>'+esc(s.path)+'</strong><span>'+(s.online?'Conectado':'Desconectado: ligue o HD e clique em Atualizar biblioteca')+' · '+plural(s.count,'jogo','jogos')+(s.unknownCount?' · '+num(s.unknownCount)+' não identificado'+(s.unknownCount===1?'':'s'):'')+' · escaneado em '+esc(fmtDate(s.scannedAt))+'</span></div>'+
      '<div class="scan-source-actions">'+(s.online?'<button type="button" class="ghost-button focusable" data-source-rescan="'+esc(s.path)+'">Escanear de novo</button>':'')+
      (s.unknownCount?'<button type="button" class="ghost-button focusable" data-source-unknown="'+esc(s.id)+'">Ver não identificados</button>':'')+
      '<button type="button" class="ghost-button focusable" data-source-remove="'+esc(s.id)+'">Tirar da lista</button></div></li>').join(''):'<li class="empty">Nenhuma pasta escaneada ainda.</li>';
  }
  function showResult(r){
    const box=q('#scanResult');box.hidden=false;
    if(r.canceled){box.innerHTML='<p>Escaneamento cancelado. Nada foi alterado.</p>';return}
    const names=Object.entries(r.byConsole||{}).sort((a,b)=>b[1]-a[1]).map(([id,n])=>'<li><span>'+esc(consoleOf(id)?.name||id)+'</span><b>'+num(n)+'</b></li>').join('');
    box.innerHTML='<p class="scan-found"><strong>'+plural(r.found,'jogo encontrado','jogos encontrados')+'</strong> em '+esc(r.path)+' ('+num(r.stats?.files)+' arquivos olhados).</p>'+
      (names?'<ul class="scan-consoles">'+names+'</ul>':'')+
      (r.unknownCount?'<p class="item-count">'+num(r.unknownCount)+' arquivo'+(r.unknownCount===1?'':'s')+' que pode'+(r.unknownCount===1?'':'m')+' ser jogo, mas o Lume não soube de qual console (ex.: '+r.unknownExamples.map(x=>esc(x.split(/[\\/]/).pop())).join(', ')+'). Coloque numa pasta com o nome do console (snes, ps2, gamecube...) e escaneie de novo.</p>':'');
  }
  async function startScan(dir){
    if(!dir)return;
    q('#scanResult').hidden=true;q('#scanProgress').hidden=false;q('#scanChoose').disabled=true;
    q('#scanProgressText').textContent='Começando em '+dir+'…';
    try{
      lastScan=await window.desktop.retroScanRun(dir);
      showResult(lastScan);
      await refresh(false);
      if(lastScan.ok)toast(plural(lastScan.found,'jogo encontrado','jogos encontrados')+' em '+lastScan.path+'.');
    }catch(error){q('#scanResult').hidden=false;q('#scanResult').innerHTML='<p>'+esc(String(error.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,''))+'</p>'}
    finally{q('#scanProgress').hidden=true;q('#scanChoose').disabled=false;renderSources()}
  }
  window.desktop.onRetroScanProgress?.(p=>{
    q('#scanProgressText').textContent='Procurando em '+p.path+': '+num(p.dirs)+' pastas, '+num(p.files)+' arquivos, '+plural(p.found,'jogo','jogos')+' até agora.';
  });
  const openScan=()=>{renderSources();scanDialog.showModal()};
  q('#retroScan').addEventListener('click',async()=>{openScan();startScan(await window.desktop.retroScanPick())});
  q('#retroSources').addEventListener('click',openScan);
  q('#scanChoose').addEventListener('click',async()=>startScan(await window.desktop.retroScanPick()));
  q('#scanCancel').addEventListener('click',()=>window.desktop.retroScanCancel());
  q('[data-scan-close]').addEventListener('click',()=>scanDialog.close());
  q('#scanSourceList').addEventListener('click',async event=>{
    const rescan=event.target.closest('[data-source-rescan]'),remove=event.target.closest('[data-source-remove]'),unknown=event.target.closest('[data-source-unknown]');
    if(rescan)return startScan(rescan.dataset.sourceRescan);
    if(remove){await window.desktop.retroSourceRemove(remove.dataset.sourceRemove);await refresh(false);renderSources();toast('Pasta tirada da lista. Os arquivos continuam no lugar.');return}
    if(unknown){
      const files=await window.desktop.retroSourceUnknown(unknown.dataset.sourceUnknown);
      const box=q('#scanResult');box.hidden=false;
      box.innerHTML='<p><strong>Não identificados</strong> (até 30). Coloque numa pasta com o nome do console e escaneie de novo.</p><ul class="scan-unknown">'+files.map(f=>'<li>'+esc(f)+'</li>').join('')+'</ul>';
    }
  });
  q('#contentSort')?.addEventListener('change',renderContent);
  contentFilters.addEventListener('click',event=>{if(event.target.closest('[data-content-favorites]')){window.lumeShell?.openFavorites();return}const chip=event.target.closest('[data-content-filter]');if(!chip)return;contentFilter=chip.dataset.contentFilter;renderContent();contentFilters.querySelector('[data-content-filter="'+CSS.escape(contentFilter)+'"]')?.focus()});

  async function play(id){
    try{
      const result=await window.desktop.retroPlay(id);
      if(result?.external){const g=library.games.find(x=>x.id===id);toast('Abrindo '+(g?g.title:'o jogo')+' no '+emuName(consoleOf(g?.console)||{})+'…')}
    }
    catch(error){toast(String(error.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,''))}
  }
  function openDetails(id){
    const g=library.games.find(game=>game.id===id);if(!g)return;
    const rows=[['Console',g.consoleName],['Gênero',g.genre],['Desenvolvedora',g.developer],['Ano',g.year],['Jogadores',g.players],['Arquivo',g.file],['Tamanho',bytes(g.size)],['Local',g.location||'Pasta do Lume']]
      .filter(([,v])=>v).map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join('');
    details.innerHTML='<div class="details-backdrop" style="background-image:url(\''+esc(coverOf(g))+'\')"></div><button class="dialog-close focusable" data-close aria-label="Fechar">×</button><div class="details-body"><div><img class="details-cover" src="'+esc(coverOf(g))+'" alt="Capa de '+esc(g.title)+'"></div><div class="details-copy"><span class="dialog-kicker">'+esc(g.consoleLabel)+'</span><h2>'+esc(g.title)+'</h2>'+(g.fullTitle&&g.fullTitle!==g.title?'<p class="item-count">'+esc(g.fullTitle)+'</p>':'')+'<dl class="retro-meta">'+rows+'</dl>'+(g.summary?'<p class="details-description">'+esc(g.summary)+'</p>':'')+'<div class="details-actions"><button class="primary-button focusable" data-play>▶ Jogar'+(consoleOf(g.console)?.kind==='external'?' no '+esc(emuName(consoleOf(g.console))):'')+'</button><button class="ghost-button focusable" data-folder>Abrir pasta</button></div><p class="item-count retro-help">No jogo: Esc (ou Home / Select+Start no controle) abre o menu com Continuar, Salvar estado, Carregar estado, Reiniciar e Sair.</p></div></div>';
    dialog.showModal();
    q('[data-play]',details).focus();
    q('[data-close]',details).onclick=()=>dialog.close();
    q('[data-play]',details).onclick=()=>{dialog.close();play(g.id)};
    q('[data-folder]',details).onclick=()=>window.desktop.retroShowGame(g.id);
  }
  for(const node of [grid,contentGrid])node.addEventListener('click',event=>{
    const card=event.target.closest('.retro-card,.hb-card');if(!card)return;
    if(card.dataset.retroId)openDetails(card.dataset.retroId);else openHomebrew(card.dataset.hbId);
  });
  // Setas movem o foco entre os cards (como no controle do PS4).
  for(const [node,selector] of [[grid,'.retro-card'],[contentGrid,'.media-card'],[consolesGrid,'.console-card']])node.addEventListener('keydown',event=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
    const cards=[...node.querySelectorAll(selector)];const index=cards.indexOf(document.activeElement);if(index<0||!cards.length)return;
    const columns=Math.max(1,Math.round(node.clientWidth/cards[0].clientWidth));
    const next=cards[Math.max(0,Math.min(cards.length-1,index+{ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[event.key]))];
    if(next){event.preventDefault();event.stopPropagation();next.focus()}
  });
  // Backspace volta para a tela dos consoles (como a Bola no PS4).
  document.addEventListener('keydown',event=>{
    if(event.key!=='Backspace'||!emuConsole||q('#retroPage').hidden||document.querySelector('dialog[open]'))return;
    if(/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName))return;
    event.preventDefault();backToConsoles();
  });

  // Lê as pastas ao abrir o app (cria as subpastas de cada console na primeira vez).
  refresh(false);
  window.lumeRetroUi={refresh,showRetro,play,openDetails,fillReady,fillControls,startScan,get lastScan(){return lastScan},openConsole,backToConsoles,enterEmulators,enterContent,refreshDownloaded,openHomebrew,
    get library(){return library},get downloaded(){return downloaded},get emuConsole(){return emuConsole},
    get contentFilter(){return contentFilter},setContentFilter(id){contentFilter=id;renderContent()},
    get contentMode(){return contentMode},setContentMode(mode){if(mode!==contentMode){contentMode=mode;contentFilter='all'}if(!loaded)refresh(false);if(mode==='games')refreshDownloaded();else renderContent()},
    renderContent,renderConsoleGames};
})();
