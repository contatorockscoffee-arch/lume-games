// O que vale para o app todo: Loja (lojas, consoles, gaveta Filtros), barra A–Z, busca de cada tela, voltar, entrada da conta,
// atualização e Big Picture.
(function(){
  const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)];
  const esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const toast=(text,erro)=>showToast(text,erro);
  const clean=error=>String(error?.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
  const nav=()=>window.lumeNav,retroUi=()=>window.lumeRetroUi,pad=()=>window.lumePad;

  // ================================================================ Loja: seções e ordenação
  // 2.9.7: a Loja tem três lojas: Loja PKG · Compactados · ROMs. PKG e Compactados têm as mesmas categorias
  // (Jogos · Homebrew e emuladores); ROMs fica igual, à parte. Regras em compactados.js.
  // A seção é 'pkg:jogos', 'compactados:hbemu'… ou 'roms'.
  const C=window.lumeCompactados;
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
  const soFavoritos=q('#lojaSoFavoritos');soFavoritos.addEventListener('change',()=>{catalogPage=0;render()});
  document.addEventListener('lume-favoritos',()=>{if(soFavoritos.checked&&nav()?.current==='loja')render()});
  if(typeof filteredItems==='function'){
    const baseFiltered=filteredItems;
    // 2.8.5: a seção também filtra ANTES do agrupamento por código (catalog-sources.js): o card de um código
    // aparece na seção se algum item do grupo pertence a ela (ex.: ROM do Archive + torrent do mesmo SLUS).
    window.lumeFiltroSecao=item=>inSection(item,section)&&combinaConsole(item);
    filteredItems=function(){
      state.filter='todos';                            // a seção decide (Filmes virou seção da Loja)
      let list=sortLoja(baseFiltered().filter(item=>inSection(item,section)&&combinaConsole(item)));
      if(soFavoritos.checked)list=list.filter(item=>window.lumeFavorites?.isFavorite('catalog:'+item.id));
      lojaList=list;return list;
    };
  }
  // ---------- gaveta Filtros: ordem, tipo, conteúdo, favoritos, seleção e tamanho das capas
  const sortSelect=q('#lojaSort'),ordem=q('#lojaOrdem'),gaveta=q('#filtrosDialog'),consoleRow=q('#lojaConsoles'),categoryRow=q('#lojaCategorias');
  sortSelect.innerHTML=SORTS.map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('');
  ordem.innerHTML=SORTS.map(([id,label])=>'<button type="button" class="filter-chip focusable" data-ordem="'+id+'">'+label+'</button>').join('');
  const pintaOrdem=()=>{sortSelect.value=sort;for(const b of ordem.children)b.setAttribute('aria-pressed',String(b.dataset.ordem===sort))};
  function mudaOrdem(id){sort=id;localStorage.setItem(SORT_KEY,sort);pintaOrdem();catalogPage=0;render()}
  ordem.addEventListener('click',event=>{const b=event.target.closest('[data-ordem]');if(b)mudaOrdem(b.dataset.ordem)});
  sortSelect.addEventListener('change',()=>mudaOrdem(sortSelect.value));pintaOrdem();
  const FILTROS=['#catalogContent','#catalogTarget'],marcados=()=>FILTROS.filter(id=>q(id).value!=='all').length+Number(soFavoritos.checked)+Number(q('#multipartOnly').checked);
  function pintaFiltros(){const n=marcados(),b=q('#lojaFiltrosQuantos');b.textContent=n||'';b.hidden=!n;q('#lojaLimparFiltros').disabled=!n;q('#lojaVerJogos').textContent='Ver '+(lojaList.length===1?'1 jogo':lojaList.length.toLocaleString('pt-BR')+' jogos')}
  const filtros=()=>{pintaFiltros();gaveta.showModal();pad()?.firstIn(gaveta)?.focus()};
  q('#lojaFiltros').addEventListener('click',filtros);
  q('#lojaLimparFiltros').addEventListener('click',()=>{for(const id of FILTROS)q(id).value='all';soFavoritos.checked=q('#multipartOnly').checked=false;catalogPage=0;render();q('#lojaVerJogos').focus()});
  q('#lojaPararSelecao').addEventListener('click',()=>{window.lumeQueueSelection.liga(false);pad()?.focusEl(q('#lojaFiltros'))});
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
    const html=list.length<2?'':[['todos','Todos',null],...list].map(([id,label,n])=>'<button type="button" class="filter-chip focusable" data-loja-console="'+esc(id)+'" aria-pressed="'+(id===current)+'">'+esc(label)+(n==null?'':' <span>'+n+'</span>')+'</button>').join('');
    if(consoleRow.dataset.html!==html){consoleRow.dataset.html=html;consoleRow.innerHTML=html}
  }
  consoleRow.addEventListener('click',event=>{
    const chip=event.target.closest('[data-loja-console]');if(!chip)return;
    consoleChoice={...consoleChoice,[consoleKey(section)]:chip.dataset.lojaConsole};localStorage.setItem(CONSOLE_KEY,JSON.stringify(consoleChoice));
    catalogPage=0;render();q('#lojaConsoles [data-loja-console="'+CSS.escape(chip.dataset.lojaConsole)+'"]')?.focus();
  });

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
    q('#lojaTipo').hidden=loja==='roms';
    categoryRow.innerHTML=loja==='roms'?'':C.CATEGORIAS.map(([cat,label])=>{
      const id=loja+':'+cat;
      return '<button type="button" class="filter-chip focusable" data-loja-section="'+id+'" aria-pressed="'+(id===section)+'">'+label+' <span>'+c[id]+'</span></button>';
    }).join('');
    pintaFiltros();
    renderConsoleFilters();
  }
  function setSection(id,focusSelector){window.lumeQueueSelection?.clear();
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
    render=function(){if(window.lumeEmulacao.ativo)return;const result=baseRender.apply(this,arguments);renderSections();scheduleRail();return result};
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

  // A barra usa a lista inteira da tela (a grade só desenha o que aparece). A conta das letras é refeita só quando a lista muda.
  const grade=id=>window.lumeGrade.de(q(id));
  function railSource(){
    const view=nav()?.current;
    if(view==='loja')return {kind:'loja',lista:lojaList};
    const g=['tudo','games','roms'].includes(view)?grade('#contentGrid'):view==='emuladores'&&retroUi()?.emuConsole?grade('#retroGrid'):null;
    return g&&{kind:'grade',grade:g,lista:g.lista};
  }
  const tituloDe=x=>x.title||x.g?.title||x.d?.entry.title||x.entry?.title||x.titulo||'';
  let railState=null,railTimer=0,curLetter='';
  function scheduleRail(){cancelAnimationFrame(railTimer);railTimer=requestAnimationFrame(updateRail)}
  function updateRail(){
    const src=railSource();
    if(!src||src.lista.length<12){railState=null;rail.hidden=true;document.body.classList.remove('rail-on');return}
    if(railState?.src.lista!==src.lista){
      const first={},order=[];
      src.lista.forEach((x,i)=>{const l=letterOf(tituloDe(x));if(!(l in first)){first[l]=i;order.push(l)}});
      railState={src,first,order};
      for(const b of rail.children){const tem=b.dataset.letter in first;b.classList.toggle('on',tem);b.setAttribute('aria-disabled',String(!tem))}
    }
    if(rail.hidden){rail.hidden=false;document.body.classList.add('rail-on')}
    markCurrent();
  }
  function focusedIndex(){
    if(!railState)return -1;
    const card=document.activeElement?.closest?.('.media-card');if(!card)return -1;
    if(railState.src.kind==='grade')return railState.src.grade.indice(card);
    if(card.parentElement!==q('#grid'))return -1;
    return catalogPage*catalogPageSize+Array.prototype.indexOf.call(card.parentElement.children,card);
  }
  function markCurrent(){
    if(!railState)return;
    const i=focusedIndex();
    if(i>=0&&railState.src.lista[i])curLetter=letterOf(tituloDe(railState.src.lista[i]));
    else if(!(curLetter in railState.first))curLetter=railState.order[0];
    const antes=rail.querySelector('.cur');
    if(antes?.dataset.letter!==curLetter){antes?.classList.remove('cur');rail.querySelector('[data-letter="'+curLetter+'"]')?.classList.add('cur')}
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
    }else card=railState.src.grade.focar(index);
    curLetter=letter;
    if(card){if(pad())pad().focusEl(card);else card.focus()}
    showFlash(letter);markCurrent();
    return true;
  }
  function jumpLetter(dir){
    if(nav()?.current==='jogos')return window.lumeJogos.letra(dir);
    if(nav()?.current==='downloads'){const b=qa('[data-download-tab]'),i=b.findIndex(x=>x.getAttribute('aria-pressed')==='true')+dir;if(!b[i])return false;b[i].click();pad()?.focusEl(b[i]);return true}   // L2/R2: seção
    updateRail();
    if(!railState)return false;
    const i=focusedIndex();
    const cur=i>=0?letterOf(tituloDe(railState.src.lista[i])):curLetter;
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
    else if(view==='emuladores'&&retroUi()?.emuConsole)input=q('#retroSearch');
    else if(view==='admin')input=q('#adminPage input[type=search]:not([hidden])');
    else if(view==='tv'&&!q('#tvBusca').hidden)return focaBusca(q('#tvBusca'));   // 3.2.0: busca de canal
    if(!input||!input.checkVisibility()){                       // na estante, nos consoles e no resto: busca em todos os seus jogos
      if(!['tudo','games','roms'].includes(view))nav().show('tudo');
      input=q('#contentSearch');
    }
    return focaBusca(input);
  }
  function focaBusca(input){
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
    const view=nav()?.current,foco=document.activeElement;
    if(view==='loja'&&window.lumeQueueSelection?.ligada){window.lumeQueueSelection.liga(false);return true}
    if(foco?.matches?.('input[type=search]')&&foco.value){foco.value='';foco.dispatchEvent(new Event('input',{bubbles:true}));return true}
    if(view==='emuladores'&&retroUi()?.emuConsole){retroUi().backToConsoles();return true}
    if(view==='emuladores'){window.lumeEmulacao.sair();return true}
    if(view==='configuracoes'&&window.lumeAjustes?.voltar())return true;
    if(['tudo','games','roms','favoritos'].includes(view)){nav().show('jogos');return true}
    if(['ftp','remoteplay','bartop'].includes(view)){nav().show('aparelhos');return true}
    if(view==='aparelhos'){nav().voltaAba();return true}
    if(view==='comunidade'&&window.lumeCommunity?.back())return true;
    if(view==='tv'){if(!window.lumeTv?.back())nav().saiTv();return true}   // 3.3.0: seção volta ao início da lista; 3.4.0: no início, sai do modo TV
    if(view!=='jogos'){nav().show('jogos');return true}
    return false;
  }
  new MutationObserver(scheduleRail).observe(q('#emuConsoleView'),{attributes:true,attributeFilter:['hidden']});

  // Foco inicial ao trocar de aba (para o controle): o primeiro card da aba.
  nav()?.onChange((view,previous)=>{
    scheduleRail();
    setTimeout(()=>{
      const el=document.activeElement;
      if(el&&el!==document.body&&!el.closest('.topbar,[hidden]')&&el.getClientRects().length)return;
      pad()?.firstIn()?.focus({preventScroll:true});
    },60);
  });

  // ================================================================ conta Lume: obrigatória na abertura
  const gate=q('#loginGate');
  let gateMode='login',connected=false;
  function setInert(on){for(const node of document.body.children)if(node!==gate&&!['osk','toast','abertura','salaPage'].includes(node.id)&&!['SCRIPT','DIALOG'].includes(node.tagName))node.inert=on}
  function setGate(isConnected,email){
    connected=Boolean(isConnected);
    q('#gateLoading').hidden=true;q('#gateBody').hidden=false;
    document.body.classList.toggle('gate-on',!connected);
    gate.hidden=connected;setInert(!connected);
    renderChip(email);
    if(!connected)setTimeout(()=>{if(window.lumeSala?.aberta)return;const input=q('#gateEmail').value?q('#gatePassword'):q('#gateEmail');input.focus()},50);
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
      if(!window.lumeEmulacao.ativo)nav()?.show('jogos');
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
    q('#accountLogout').addEventListener('click',()=>setTimeout(checkAccount,400));
    checkAccount();
  }else setGate(true);

  // ================================================================ atualização automática
  const pill=q('#updatePill');
  let lastUpdate={},toastedReady='';
  function renderUpdate(s){
    if(!s)return;lastUpdate=s;queueMicrotask(()=>window.lumeAjustes?.pinta());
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
    const busy=!q('#downloadIndicator').hidden;
    if(busy&&!await window.lumeDialogo.confirmar('Reiniciar agora para atualizar?\nHá um download em andamento. Ele continua de onde parou quando o Lume abrir.',{ok:'Reiniciar'}))return;
    try{const r=await window.desktop.updateInstall();if(r&&r.ok===false)toast(r.message,true)}catch(error){toast(clean(error),true)}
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
    q('#bigPictureBtn em').textContent=bigPicture?'Sair do Big Picture':'Big Picture';nav()?.ajeitaTopo();window.lumeAjustes?.pinta();
    q('#bpToggle').textContent=bigPicture?'Sair do Big Picture':'Entrar no Big Picture';
  }
  async function setBigPicture(on){
    on=Boolean(on);
    try{const r=await window.desktop.bigPicture?.(on);bigPicture=r?Boolean(r.on):on}catch{bigPicture=on}
    renderBp();
    setTimeout(scheduleRail,150);
    return bigPicture;
  }
  const toggleBigPicture=()=>window.lumeSala?.ativo?window.lumeSala.inicio():setBigPicture(!bigPicture);   // no Modo TV o Big Picture fica sempre ligado
  q('#bigPictureBtn').addEventListener('click',toggleBigPicture);
  q('#bpToggle').addEventListener('click',toggleBigPicture);q('#bpSair').addEventListener('click',toggleBigPicture);
  const aparelhos=()=>nav().show('aparelhos');q('#bpAparelhos').addEventListener('click',aparelhos);q('#aparelhosConta').addEventListener('click',()=>window.lumeAjustes.abrir('conta','#cloudCode'));
  const relogio=()=>{q('#relogio').textContent=new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})};relogio();window.lumeEmulacao.cada(15000,relogio);
  // bolinha verde: diz em palavras também
  for(const id of ['#openFtp','#openChiaki','#openBartop'])new MutationObserver(()=>q('.connection-dot',q(id)).setAttribute('aria-label',q(id).classList.contains('configured')?'Conectado':'Desconectado')).observe(q(id),{attributes:true,attributeFilter:['class']});
  q('#bpAlways').checked=localStorage.getItem(BP_ALWAYS)==='sim';
  q('#bpOnPad').checked=localStorage.getItem(BP_PAD)==='sim';
  q('#bpAlways').addEventListener('change',e=>{if(e.target.checked)localStorage.setItem(BP_ALWAYS,'sim');else localStorage.removeItem(BP_ALWAYS)});
  q('#bpOnPad').addEventListener('change',e=>{if(e.target.checked)localStorage.setItem(BP_PAD,'sim');else localStorage.removeItem(BP_PAD)});
  window.desktop?.onBigPicture?.(s=>{bigPicture=Boolean(s?.on);renderBp()});
  window.addEventListener('gamepadconnected',()=>{if(!bigPicture&&localStorage.getItem(BP_PAD)==='sim')setBigPicture(true)});
  window.addEventListener('mousemove',()=>{document.body.classList.remove('cursor-idle');clearTimeout(idleTimer);if(bigPicture)idleTimer=setTimeout(()=>document.body.classList.add('cursor-idle'),2500)},{passive:true});
  if(localStorage.getItem(BP_ALWAYS)==='sim')setTimeout(()=>setBigPicture(true),300);

  window.lumeShell={toggleBigPicture,setBigPicture,get bigPicture(){return bigPicture},search,back,filtros,aparelhos,jumpLetter,jumpTo,updateRail,get section(){return section},get sort(){return sort},
    setSection(id){setSection(id)},letterOf};
  render();
})();
