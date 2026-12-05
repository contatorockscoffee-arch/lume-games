// 1.9.0: o "casco" do app, igual ao PS4 2.3.x:
//  - Loja com seções (Home · Jogos · Homebrew e emuladores · ROMs · Filmes) e ordenação na linha de cima;
//  - barra A–Z na lateral (Loja, Games, ROMs e jogos do console no modo emulação); L2/R2 pulam de letra;
//  - busca da aba (Quadrado / Ctrl+F);
//  - login da conta Lume obrigatório na abertura;
//  - Configurações como aba, em duas colunas;
//  - aviso de atualização automática no cabeçalho e em Configurações › Atualizações;
//  - modo emulação: Bola/Esc volta do console para os consoles e dos consoles para a aba anterior.
(function(){
  const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)];
  const esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const toast=text=>{if(typeof showToast==='function')showToast(text)};
  const clean=error=>String(error?.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
  const nav=()=>window.lumeNav,retroUi=()=>window.lumeRetroUi,pad=()=>window.lumePad;

  // ================================================================ Loja: seções e ordenação
  // 2.9.7: a Loja tem três lojas: Loja PKG · Compactados · ROMs. PKG e Compactados têm as mesmas categorias
  // (Jogos · Homebrew e emuladores); ROMs fica igual, à parte. Regras em compactados.js.
  // A seção é 'pkg:jogos', 'compactados:hbemu'… ou 'roms'.
  const C=window.lumeCompactados;
  const SECTIONS=C.SECOES.map(id=>[id,id==='roms'?'ROMs':C.CATEGORIAS.find(([c])=>c===C.categoriaDe(id))[1]]);
  const lojaLabel=loja=>C.LOJAS.find(([id])=>id===loja)[1];
  // 2.9.8: filtro Console de verdade. Os botões saem dos consoles que existem na seção (o console marcado na
  // Administração, ou o detectado), com quantos cards cada um tem; escolher um filtra a Loja. Regras em consoles-loja.js.
  // A escolha é lembrada por seção ('pkg:jogos', 'compactados:jogos', 'roms'…). Seção com menos de 2 consoles não mostra a linha.
  const K=window.lumeConsolesLoja;
  const consoleKey=id=>id;
  const consoleOf=item=>K.consoleDoItem(item,(()=>{try{return typeof platformOf==='function'?platformOf(item):catalogPlatforms.classify(item)}catch{return null}})());
  const CONSOLE_KEY='lume-loja-console-v2';
  let consoleChoice=(()=>{try{return JSON.parse(localStorage.getItem(CONSOLE_KEY))||{}}catch{return{}}})();
  const SORTS=[['az','A–Z'],['za','Z–A'],['new','Mais novos'],['size','Maior tamanho'],['list','Ordem da lista']];
  const SORT_KEY='lume-loja-ordem-v1',SECTION_KEY='lume-loja-secao-v1';
  let section=C.secaoValida(localStorage.getItem(SECTION_KEY)||'');
  let sort=localStorage.getItem(SORT_KEY)||'az';
  if(!SORTS.some(([id])=>id===sort))sort='az';
  const kindOf=item=>{
    if(item.type==='filmes')return 'filme';
    try{return (typeof platformOf==='function'?platformOf(item):catalogPlatforms.classify(item)).kind||'game'}catch{return 'game'}
  };
  function inSection(item,id){
    if(id==='pkg'||id==='compactados')return C.CATEGORIAS.some(([cat])=>inSection(item,id+':'+cat));
    return C.naSecao(item,kindOf(item),id);
  }
  const fold=v=>typeof normalizeSearch==='function'?normalizeSearch(v):String(v||'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR');
  const collator=new Intl.Collator('pt-BR',{sensitivity:'base',numeric:true});   // 2.3.0: um comparador só (localeCompare com opções recria a cada chamada)
  const byTitle=(a,b)=>collator.compare(String(a.title||''),String(b.title||''));
  const dateOf=item=>Date.parse(item.release||item.date||'')||Number(item.addedAt)||0;
  function sortLoja(list){
    if(sort==='az')list.sort(byTitle);
    else if(sort==='za')list.sort((a,b)=>byTitle(b,a));
    else if(sort==='new')list.sort((a,b)=>dateOf(b)-dateOf(a)||byTitle(a,b));
    else if(sort==='size')list.sort((a,b)=>(Number(b.totalSize)||0)-(Number(a.totalSize)||0)||byTitle(a,b));
    return list;
  }
  let lojaList=[];
  if(typeof filteredItems==='function'){
    const baseFiltered=filteredItems;
    // 2.8.5: a seção também filtra ANTES do agrupamento por código (catalog-sources.js): o card de um código
    // aparece na seção se algum item do grupo pertence a ela (ex.: ROM do Archive + torrent do mesmo SLUS).
    window.lumeFiltroSecao=item=>inSection(item,section)&&combinaConsole(item);
    filteredItems=function(){
      state.filter='todos';                            // a seção decide (Filmes virou seção da Loja)
      const list=sortLoja(baseFiltered().filter(item=>inSection(item,section)&&combinaConsole(item)));
      lojaList=list;return list;
    };
  }
  // A ordenação antiga (select "Ordenar" dos filtros) fica parada em "ordem da lista": quem ordena é a linha de cima.
  const oldOrder=q('#catalogOrder');if(oldOrder){oldOrder.value='recent';oldOrder.closest('label').hidden=true}
  const sortSelect=q('#lojaSort');
  sortSelect.innerHTML=SORTS.map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('');
  sortSelect.value=sort;
  sortSelect.addEventListener('change',()=>{sort=sortSelect.value;localStorage.setItem(SORT_KEY,sort);catalogPage=0;render()});
  // 2.5.0: filtros por console sempre à mostra (sem "Mais/Menos filtros"). Seleção/baixar selecionados vão para a linha de cima.
  const consoleRow=document.createElement('div');consoleRow.id='lojaConsoles';consoleRow.className='filter-chips console-chips';consoleRow.setAttribute('role','toolbar');consoleRow.setAttribute('aria-label','Console');
  // 2.9.7: linha das categorias (Jogos · Homebrew e emuladores) da loja escolhida; some em ROMs.
  const categoryRow=document.createElement('div');categoryRow.id='lojaCategorias';categoryRow.className='filter-chips section-chips category-chips';categoryRow.setAttribute('role','toolbar');categoryRow.setAttribute('aria-label','Categoria');
  q('#lojaToolbar').after(categoryRow);
  categoryRow.after(consoleRow);
  const bulk=q('#catalogOptions .bulk-download-tools');if(bulk)q('#lojaToolbar').append(bulk);
  q('#toggleFilters').hidden=true;q('#catalogOptions').hidden=true;
  // Botões da seção atual (guardados até a lista ou a seção mudar).
  let consoleCacheKey='',consoleCache=[];
  function consoleButtons(){
    const items=state.items,key=section+'|'+items.length+':'+(items[0]?.id||'')+':'+(items[items.length-1]?.id||'');
    if(key===consoleCacheKey)return consoleCache;
    const grupos=typeof agrupamentoAtual==='function'?agrupamentoAtual().grupoDe:null;
    const daSecao=items.filter(item=>!(typeof gitCatalog!=='undefined'&&gitCatalog.isLegacyPlaceholder?.(item))&&inSection(item,section));
    consoleCache=K.botoes(daSecao,consoleOf,item=>grupos?.get(item.id)?.chave||'id:'+item.id);
    consoleCacheKey=key;return consoleCache;
  }
  const currentConsole=()=>K.escolhaValida(consoleChoice[consoleKey(section)],consoleButtons());
  function combinaConsole(item){const c=currentConsole();return c==='todos'||consoleOf(item)===c}
  function renderConsoleFilters(){
    const list=consoleButtons();
    consoleRow.hidden=list.length<2;
    const current=currentConsole();
    consoleRow.innerHTML=list.length<2?'':'<span class="console-chips-label">Console</span>'+[['todos','Todos',null],...list].map(([id,label,n])=>'<button type="button" class="filter-chip focusable" data-loja-console="'+esc(id)+'" aria-pressed="'+(id===current)+'">'+esc(label)+(n==null?'':' <span>'+n+'</span>')+'</button>').join('');
  }
  consoleRow.addEventListener('click',event=>{
    const chip=event.target.closest('[data-loja-console]');if(!chip)return;
    consoleChoice={...consoleChoice,[consoleKey(section)]:chip.dataset.lojaConsole};localStorage.setItem(CONSOLE_KEY,JSON.stringify(consoleChoice));
    catalogPage=0;render();q('#lojaConsoles [data-loja-console="'+CSS.escape(chip.dataset.lojaConsole)+'"]')?.focus();
  });
  q('#toggleFilters').addEventListener('click',event=>{const box=q('#catalogOptions');box.hidden=!box.hidden;event.currentTarget.setAttribute('aria-expanded',String(!box.hidden));event.currentTarget.textContent=box.hidden?'Mais filtros':'Menos filtros'});

  let countsKey='',counts={};
  function sectionCounts(){
    const items=state.items,key=items.length+':'+(items[0]?.id||'')+':'+(items[items.length-1]?.id||'');
    if(key===countsKey)return counts;
    const ids=[...C.SECOES,'pkg','compactados'];
    counts=Object.fromEntries(ids.map(id=>[id,0]));
    // 2.8.5: conta CARDS (um por grupo de código), não entradas soltas do catálogo
    const grupos=typeof agrupamentoAtual==='function'?agrupamentoAtual().grupoDe:null;
    const vistos=Object.fromEntries(ids.map(id=>[id,new Set()]));
    for(const item of items){
      if(typeof gitCatalog!=='undefined'&&gitCatalog.isLegacyPlaceholder?.(item))continue;
      const chave=grupos?.get(item.id)?.chave||'id:'+item.id;
      for(const id of ids)if(inSection(item,id)&&!vistos[id].has(chave)){vistos[id].add(chave);counts[id]++}
    }
    countsKey=key;return counts;
  }
  // Categoria lembrada por loja: voltar para Compactados abre na última categoria vista lá.
  const lastCategory={};
  if(section!=='roms')lastCategory[C.lojaDe(section)]=C.categoriaDe(section);
  function renderSections(){
    const c=sectionCounts();
    const loja=C.lojaDe(section);
    q('#lojaSections').innerHTML=C.LOJAS.map(([id,label])=>{
      const on=id===loja;
      return '<button type="button" class="filter-chip focusable" data-loja-store="'+id+'" aria-pressed="'+on+'">'+label+' <span>'+c[id]+'</span></button>';
    }).join('');
    categoryRow.hidden=loja==='roms';
    categoryRow.innerHTML=loja==='roms'?'':C.CATEGORIAS.map(([cat,label])=>{
      const id=loja+':'+cat;
      return '<button type="button" class="filter-chip focusable" data-loja-section="'+id+'" aria-pressed="'+(id===section)+'">'+label+' <span>'+c[id]+'</span></button>';
    }).join('');
    const label=SECTIONS.find(([id])=>id===section)[1];
    q('#catalogKicker').textContent=loja==='roms'?'LOJA · ROMS':('LOJA · '+lojaLabel(loja).replace(/^Loja /,'')+' · '+label).toUpperCase();
    q('#catalogHeading').textContent=loja==='roms'?'Loja':lojaLabel(loja).replace(/^Compactados$/,'Loja de compactados');
    renderConsoleFilters();
  }
  function setSection(id,focusSelector){
    section=C.secaoValida(id);
    if(section!=='roms')lastCategory[C.lojaDe(section)]=C.categoriaDe(section);
    localStorage.setItem(SECTION_KEY,section);catalogPage=0;render();
    if(focusSelector)q(focusSelector)?.focus();
  }
  q('#lojaSections').addEventListener('click',event=>{
    const chip=event.target.closest('[data-loja-store]');if(!chip)return;
    const loja=chip.dataset.lojaStore;
    setSection(loja==='roms'?'roms':loja+':'+(lastCategory[loja]||'jogos'),'#lojaSections [data-loja-store="'+loja+'"]');
  });
  categoryRow.addEventListener('click',event=>{
    const chip=event.target.closest('[data-loja-section]');if(!chip)return;
    setSection(chip.dataset.lojaSection,'#lojaCategorias [data-loja-section="'+chip.dataset.lojaSection+'"]');
  });
  if(typeof render==='function'){
    const baseRender=render;
    render=function(){const result=baseRender.apply(this,arguments);renderSections();scheduleRail();return result};
  }

  // ================================================================ barra A–Z
  const LETTERS=['#',...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  function letterOf(title){
    const s=String(title||'').normalize('NFD').replace(/\p{M}/gu,'').toUpperCase();
    for(const ch of s){if(ch>='A'&&ch<='Z')return ch;if(/[\p{L}\p{N}]/u.test(ch))return '#'}
    return '#';
  }
  const rail=document.createElement('nav');
  rail.id='letterRail';rail.className='letter-rail';rail.setAttribute('aria-label','Letras');rail.hidden=true;
  rail.innerHTML=LETTERS.map(l=>'<button type="button" tabindex="-1" data-letter="'+l+'">'+l+'</button>').join('');
  const flash=document.createElement('div');flash.id='letterFlash';flash.className='letter-flash';flash.hidden=true;
  document.body.append(rail,flash);

  // Lista que a barra usa na aba atual: títulos na ordem da tela.
  function railSource(){
    const view=nav()?.current;
    if(view==='loja')return {kind:'loja',titles:lojaList.map(i=>i.title)};
    if(view==='games'||view==='roms')return {kind:'dom',grid:q('#contentGrid'),cards:qa('#contentGrid .media-card')};
    if(view==='emuladores'&&retroUi()?.emuConsole)return {kind:'dom',grid:q('#retroGrid'),cards:qa('#retroGrid .retro-card')};
    return null;
  }
  const cardTitle=card=>q('h3',card)?.textContent||'';
  let railState=null,railTimer=0,curLetter='';
  function scheduleRail(){cancelAnimationFrame(railTimer);railTimer=requestAnimationFrame(updateRail)}
  function updateRail(){
    const src=railSource();
    const titles=src?(src.kind==='loja'?src.titles:src.cards.map(cardTitle)):[];
    if(!src||!titles.length){railState=null;rail.hidden=true;document.body.classList.remove('rail-on');return}
    const first={},order=[];
    titles.forEach((t,i)=>{const l=letterOf(t);if(!(l in first)){first[l]=i;order.push(l)}});
    railState={src,first,order,titles};
    rail.hidden=false;document.body.classList.add('rail-on');
    for(const b of rail.children)b.classList.toggle('on',b.dataset.letter in first);
    markCurrent();
  }
  function focusedIndex(){
    if(!railState)return -1;
    const el=document.activeElement;
    if(railState.src.kind==='loja'){
      const card=el?.closest?.('#grid .media-card');if(!card)return -1;
      return lojaList.findIndex(i=>i.id===card.dataset.id);
    }
    return railState.src.cards.indexOf(el?.closest?.('.media-card'));
  }
  function markCurrent(){
    if(!railState)return;
    const i=focusedIndex();
    if(i>=0)curLetter=letterOf(railState.titles[i]);
    else if(!(curLetter in railState.first))curLetter=railState.order[0];
    for(const b of rail.children)b.classList.toggle('cur',b.dataset.letter===curLetter);
  }
  let flashTimer=0;
  function showFlash(letter){
    flash.textContent=letter;flash.hidden=false;flash.classList.remove('go');void flash.offsetWidth;flash.classList.add('go');
    clearTimeout(flashTimer);flashTimer=setTimeout(()=>{flash.hidden=true},650);
  }
  function jumpTo(letter){
    updateRail();
    if(!railState||!(letter in railState.first))return false;
    const index=railState.first[letter];
    let card=null;
    if(railState.src.kind==='loja'){
      const page=Math.floor(index/catalogPageSize);
      if(page!==catalogPage){catalogPage=page;render()}
      card=qa('#grid .media-card')[index%catalogPageSize];
    }else card=railState.src.cards[index];
    curLetter=letter;
    if(card){if(pad())pad().focusEl(card);else card.focus()}
    showFlash(letter);markCurrent();
    return true;
  }
  function jumpLetter(dir){
    updateRail();
    if(!railState)return false;
    const i=focusedIndex();
    const cur=i>=0?letterOf(railState.titles[i]):curLetter;
    let pos=railState.order.indexOf(cur);
    if(pos<0)pos=dir>0?-1:railState.order.length;
    const next=railState.order[Math.max(0,Math.min(railState.order.length-1,pos+dir))];
    return jumpTo(next);
  }
  rail.addEventListener('click',event=>{const b=event.target.closest('[data-letter]');if(b&&b.classList.contains('on'))jumpTo(b.dataset.letter)});
  document.addEventListener('focusin',()=>{if(railState)markCurrent()});
  for(const id of ['#grid','#contentGrid','#retroGrid'])new MutationObserver(scheduleRail).observe(q(id),{childList:true});

  // ================================================================ busca da aba
  function search(){
    if(document.body.classList.contains('gate-on'))return null;
    const view=nav()?.current;
    let input=null;
    if(view==='loja')input=q('#searchInput');
    else if(view==='games'||view==='roms')input=q('#contentSearch');
    else if(view==='emuladores'){
      if(retroUi()?.emuConsole)input=q('#retroSearch');
      else{toast('Abra um console para buscar os jogos dele.');return null}
    }else{toast('A busca fica na Loja, em Games, em ROMs e nos consoles do modo emulação.');return null}
    input.scrollIntoView({block:'center'});
    input.focus({preventScroll:true});input.select?.();
    return input;
  }
  window.addEventListener('click',event=>{
    if(!event.target.closest?.('#searchToggle'))return;
    event.preventDefault();event.stopPropagation();
    const input=search();if(input&&pad()?.active)pad().openKeyboard(input);
  },true);

  // ================================================================ voltar (Bola / Esc) e modo emulação
  function back(){
    const view=nav()?.current;
    if(view==='emuladores'){
      if(retroUi()?.emuConsole){retroUi().backToConsoles();return true}
      nav().show(nav().lastNonEmu==='emuladores'?'loja':nav().lastNonEmu);return true;
    }
    if(view==='favoritos'){nav().show('games');return true}
    if(view==='ftp'){nav().show('loja');return true}
    if(view==='comunidade'){if(window.lumeCommunity?.back())return true;nav().show('loja');return true}
    return false;
  }
  q('#emuExit').addEventListener('click',back);
  // Ao abrir/voltar do console, a barra A–Z e o topo do modo emulação acompanham.
  function syncEmu(){const open=nav()?.current==='emuladores'&&Boolean(retroUi()?.emuConsole);document.body.classList.toggle('emu-console',open);q('#emuExit').textContent=open?'‹ Consoles':'‹ Sair do modo emulação';scheduleRail()}
  for(const fn of ['openConsole','backToConsoles']){
    const ui=retroUi();if(!ui||typeof ui[fn]!=='function')continue;
    const original=ui[fn];ui[fn]=function(...args){const r=original.apply(this,args);setTimeout(()=>{syncEmu()},0);return r};
  }
  q('#emuConsoles')?.addEventListener('click',()=>setTimeout(syncEmu,0));
  q('#emuBack')?.addEventListener('click',()=>setTimeout(syncEmu,0));

  // Foco inicial ao trocar de aba (para o controle): o primeiro card da aba.
  nav()?.onChange((view,previous)=>{
    scheduleRail();
    syncEmu();
    setTimeout(()=>{
      const el=document.activeElement;
      if(el&&el!==document.body&&!el.closest('.topbar,[hidden]')&&el.getClientRects().length)return;
      const first=pad()?.firstIn();if(first)first.focus({preventScroll:true});
    },60);
  });

  // ================================================================ Configurações em duas colunas (aba)
  (function moveSettings(){
    const form=q('#settingsDialog form');if(!form)return;
    const left=q('#settingsColLeft'),right=q('#settingsColRight'),controls=q('#controlsHeading').closest('section');
    const account=q('#accountSettings'),folder=q('#downloadFolderHeading')?.closest('section'),extract=q('#autoExtract')?.closest('label');
    const sources=q('#sourceHeading')?.closest('section'),archive=q('#archiveAuthHeading')?.closest('section');
    const covers=document.createElement('section');covers.className='source-settings';
    covers.innerHTML='<h3>Capas e metadados</h3>';
    for(const node of [q('#gamesKey')?.closest('label'),form.querySelector(':scope > p.dialog-intro'),q('#coverStats'),q('#coverTrack'),q('#bulkMetadata')?.closest('.dialog-button-row'),q('#settingsStatus')])if(node)covers.append(node);
    const updates=q('#updateSettings');
    for(const node of [account,updates,folder,extract])if(node)left.append(node);
    // 2.3.0: "Fontes do catálogo" sai da tela (as fontes continuam sincronizando sozinhas ao abrir o Lume).
    if(sources)sources.hidden=true;
    for(const node of [archive,covers,q('#emuSettings'),controls])if(node)right.append(node);
    for(const button of qa('button:not([type])',left.parentElement))button.type='button';
    form.querySelector(':scope > h2')?.remove();
    form.querySelector(':scope > button.primary-button.wide')?.remove();
  })();

  // ================================================================ conta Lume: obrigatória na abertura
  const gate=q('#loginGate');
  let gateMode='login',connected=false;
  function setInert(on){for(const node of document.body.children)if(node!==gate&&node.id!=='osk'&&node.id!=='toast'&&node.tagName!=='SCRIPT')node.inert=on}
  function setGate(isConnected,email){
    connected=Boolean(isConnected);
    q('#gateLoading').hidden=true;q('#gateBody').hidden=false;
    document.body.classList.toggle('gate-on',!connected);
    gate.hidden=connected;setInert(!connected);
    renderChip(email);
    if(!connected)setTimeout(()=>{const input=q('#gateEmail').value?q('#gatePassword'):q('#gateEmail');input.focus()},50);
  }
  function renderChip(email){
    q('#accountChipText').textContent=connected?'Seu perfil':'Entrar';   // 2.5.0: o e-mail não aparece mais no cabeçalho
    q('#accountChip').classList.toggle('on',connected);
  }
  function setGateMode(mode){
    gateMode=mode==='register'?'register':'login';
    for(const tab of qa('[data-gate-tab]')){const on=tab.dataset.gateTab===gateMode;tab.classList.toggle('active',on);tab.setAttribute('aria-selected',String(on))}
    q('#gateConfirmField').hidden=gateMode!=='register';
    q('#gatePassword').autocomplete=gateMode==='register'?'new-password':'current-password';
    q('#gateSubmit').textContent=gateMode==='register'?'Criar conta':'Entrar';
    say('');
  }
  const say=(text,ok)=>{const m=q('#gateMessage');m.textContent=text||'';m.classList.toggle('ok',Boolean(ok))};
  for(const tab of qa('[data-gate-tab]'))tab.addEventListener('click',()=>setGateMode(tab.dataset.gateTab));
  q('#gateForm').addEventListener('submit',async event=>{
    event.preventDefault();
    const email=q('#gateEmail').value.trim(),password=q('#gatePassword').value,register=gateMode==='register';
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){say('Informe um e-mail válido.');q('#gateEmail').focus();return}
    if(password.length<8){say('A senha precisa ter 8 caracteres ou mais.');q('#gatePassword').focus();return}
    if(register&&password!==q('#gatePassword2').value){say('As duas senhas não são iguais.');q('#gatePassword2').focus();return}
    const button=q('#gateSubmit'),label=button.textContent;button.disabled=true;button.textContent=register?'Criando…':'Entrando…';
    say(register?'Criando sua conta…':'Entrando…',true);
    try{
      const status=register?await window.desktop.cloudRegister(email,password):await window.desktop.cloudLogin(email,password);
      q('#gatePassword').value='';q('#gatePassword2').value='';
      setGate(status.connected,status.email);
      window.lumeCloudUi?.refresh();
      toast((register?'Conta criada! ':'')+'Conectado como '+status.email+'.');
      nav()?.show('loja');
    }catch(error){
      const m=clean(error);
      say(/fetch|network|ENOTFOUND|ECONN|timeout/i.test(m)?'Sem conexão com o servidor da conta Lume. Confira a internet e tente de novo.':m);
    }finally{button.disabled=false;button.textContent=label}
  });
  async function checkAccount(){
    try{const s=await window.desktop.cloudStatus();setGate(s.connected,s.email)}
    catch{setGate(false)}
  }
  if(window.desktop?.cloudStatus){
    window.desktop.onCloudStatus?.(s=>{if(s&&typeof s.connected==='boolean'&&s.connected!==connected)setGate(s.connected,s.email);else if(s)renderChip(s.email)});
    for(const id of ['#accountLogout','#cloudLogout'])q(id)?.addEventListener('click',()=>setTimeout(checkAccount,400));
    checkAccount();
  }else setGate(true);
  q('#accountChip').addEventListener('click',()=>{nav().show('configuracoes');setTimeout(()=>{const s=q('#accountSettings');s.scrollIntoView({block:'start'});q('button:not([hidden])',s)?.focus({preventScroll:true})},80)});

  // ================================================================ atualização automática
  const pill=q('#updatePill');
  let lastUpdate={},toastedReady='';
  function renderUpdate(s){
    if(!s)return;lastUpdate=s;
    q('#updateCurrent').textContent=s.current||'—';
    q('#updateMode').textContent=s.mode==='portable'?'(versão portátil)':s.mode==='installer'?'(versão instalada)':s.mode==='dev'?'(desenvolvimento)':'';
    q('#updateStatus').textContent=s.message||'O Lume procura atualizações sozinho ao abrir.';
    const downloading=s.state==='downloading',pct=s.total?Math.floor((s.done||0)*100/s.total):0;
    q('#updateTrack').hidden=!downloading;q('#updateBar').style.width=pct+'%';
    if(downloading)q('#updateStatus').textContent='Baixando a versão '+s.version+'… '+pct+'%';
    q('#updateInstallNow').hidden=s.state!=='ready';
    q('#updateCheckNow').disabled=s.state==='checking'||downloading;
    pill.hidden=!(downloading||s.state==='ready');
    pill.classList.toggle('ready',s.state==='ready');
    pill.textContent=s.state==='ready'?'Atualizar para '+s.version:'Baixando '+s.version+' · '+pct+'%';
    pill.title=s.state==='ready'?'Clique para reiniciar o Lume e instalar a versão '+s.version:'Baixando a versão '+s.version;
    if(s.state==='ready'&&toastedReady!==s.version){toastedReady=s.version;toast('A versão '+s.version+' do Lume está pronta. Reinicie para atualizar (ou ela instala quando você fechar).')}
  }
  async function installUpdate(){
    if(lastUpdate.state!=='ready')return;
    const busy=typeof activeTransfer!=='undefined'&&activeTransfer;
    if(busy&&!confirm('Há um download em andamento. Reiniciar agora para atualizar? O download continua de onde parou quando o Lume abrir.'))return;
    try{const r=await window.desktop.updateInstall();if(r&&r.ok===false)toast(r.message)}catch(error){toast(clean(error))}
  }
  pill.addEventListener('click',installUpdate);
  q('#updateInstallNow').addEventListener('click',installUpdate);
  q('#updateCheckNow').addEventListener('click',async()=>{try{renderUpdate(await window.desktop.updateCheck())}catch(error){q('#updateStatus').textContent=clean(error)}});
  window.desktop?.onAppUpdate?.(renderUpdate);
  window.desktop?.updateState?.().then(renderUpdate).catch(()=>{});

  // ================================================================ modo Big Picture
  // Tela cheia com zoom (main.js ajusta pelo tamanho da tela), legenda dos botões no rodapé e o mouse some parado.
  const BP_ALWAYS='lume-big-picture-sempre-v1',BP_PAD='lume-big-picture-controle-v1';
  let bigPicture=false,idleTimer=0;
  function renderBp(){
    document.body.classList.toggle('big-picture',bigPicture);
    q('#bigPictureBtn em').textContent=bigPicture?'Sair do Big Picture':'Big Picture';
    q('#bpToggle').textContent=bigPicture?'Sair do Big Picture':'Entrar no Big Picture';
  }
  async function setBigPicture(on){
    on=Boolean(on);
    try{const r=await window.desktop.bigPicture?.(on);bigPicture=r?Boolean(r.on):on}catch{bigPicture=on}
    renderBp();
    if(bigPicture)toast('Big Picture: Options/Start (ou F11) volta para a janela normal.');
    setTimeout(scheduleRail,150);
    return bigPicture;
  }
  const toggleBigPicture=()=>setBigPicture(!bigPicture);
  q('#bigPictureBtn').addEventListener('click',toggleBigPicture);
  q('#bpToggle').addEventListener('click',toggleBigPicture);
  q('#bpAlways').checked=localStorage.getItem(BP_ALWAYS)==='sim';
  q('#bpOnPad').checked=localStorage.getItem(BP_PAD)==='sim';
  q('#bpAlways').addEventListener('change',e=>{if(e.target.checked)localStorage.setItem(BP_ALWAYS,'sim');else localStorage.removeItem(BP_ALWAYS)});
  q('#bpOnPad').addEventListener('change',e=>{if(e.target.checked)localStorage.setItem(BP_PAD,'sim');else localStorage.removeItem(BP_PAD)});
  window.desktop?.onBigPicture?.(s=>{bigPicture=Boolean(s?.on);renderBp()});
  window.addEventListener('gamepadconnected',()=>{if(!bigPicture&&localStorage.getItem(BP_PAD)==='sim')setBigPicture(true)});
  window.addEventListener('mousemove',()=>{document.body.classList.remove('cursor-idle');clearTimeout(idleTimer);if(bigPicture)idleTimer=setTimeout(()=>document.body.classList.add('cursor-idle'),2500)},{passive:true});
  if(localStorage.getItem(BP_ALWAYS)==='sim')setTimeout(()=>setBigPicture(true),300);

  window.lumeShell={toggleBigPicture,setBigPicture,get bigPicture(){return bigPicture},search,back,jumpLetter,jumpTo,updateRail,openFavorites:()=>nav().show('favoritos'),get section(){return section},get sort(){return sort},
    setSection(id){setSection(id)},letterOf};
  render();
})();
