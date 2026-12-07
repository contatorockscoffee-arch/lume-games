// 1.9.0: cabeçalho fixo igual ao do PS4 (2.3.x):
//   Loja · Games · ROMs · Downloads · Emuladores · Configurações
// - Troca de aba só com L1/R1 no controle (Ctrl+Shift+Tab / Ctrl+Tab no teclado) ou com o mouse.
//   O direcional e as setas nunca entram no cabeçalho (gamepad.js tira o cabeçalho da navegação).
// - A busca é de cada aba e é limpa ao trocar de aba.
// - Emuladores abre o "modo emulação": uma tela só de emulação, sem o cabeçalho (shell.css).
(function(){
  const TABS=['loja','games','roms','downloads','emuladores','comunidade','configuracoes'];
  const VIEWS={
    loja:{page:'#inicio',tab:'loja'},
    games:{page:'#contentPage',tab:'games'},
    roms:{page:'#contentPage',tab:'roms'},
    favoritos:{page:'#favoritesPage',tab:'games'},
    downloads:{page:'#downloadsPage',tab:'downloads'},
    emuladores:{page:'#retroPage',tab:'emuladores'},
    configuracoes:{page:'#settingsPage',tab:'configuracoes'},
    ftp:{page:'#ftpPage',tab:''},
    remoteplay:{page:'#rpPage',tab:''},
    bartop:{page:'#btPage',tab:''},
    comunidade:{page:'#communityPage',tab:'comunidade'},
    admin:{page:'#adminPage',tab:'admin'}   // 2.9.7: Administração do catálogo (só modo dono, admin-ui.js)
  };
  const PAGES=['#inicio','#retroPage','#contentPage','#favoritesPage','#ftpPage','#rpPage','#btPage','#communityPage','#downloadsPage','#settingsPage','#adminPage'];
  const SEARCHES=['#searchInput','#contentSearch','#retroSearch'];
  let current='loja',lastNonEmu='loja';
  const listeners=[];

  function clearSearches(){
    for(const selector of SEARCHES){const input=$(selector);if(input&&input.value){input.value='';input.dispatchEvent(new Event('input',{bubbles:true}))}}
  }
  function show(view,options={}){
    if(!VIEWS[view])view='loja';
    const previous=current,v=VIEWS[view];
    const changedTab=VIEWS[previous]?.tab!==v.tab||(view!==previous&&(view==='games'||view==='roms'));
    if(changedTab)clearSearches();
    current=view;if(view!=='emuladores')lastNonEmu=view;
    for(const selector of PAGES){const node=$(selector);if(node)node.hidden=selector!==v.page}
    for(const link of $$('.nav-link[data-view]')){
      const on=link.dataset.view===v.tab;
      link.classList.toggle('active',on);if(on)link.scrollIntoView({block:'nearest',inline:'nearest'});
      if(on)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    }
    $('#openDownloads')?.setAttribute('aria-pressed',String(view==='downloads'));
    document.getElementById('openFtp')?.classList.toggle('active',view==='ftp');
    document.getElementById('openChiaki')?.classList.toggle('active',view==='remoteplay');
    document.getElementById('openBartop')?.classList.toggle('active',view==='bartop');
    document.body.dataset.view=view;
    document.body.classList.toggle('emu-mode',view==='emuladores');

    if(view==='loja'&&typeof render==='function'&&changedTab)render();
    if(view==='games'||view==='roms')window.lumeRetroUi?.setContentMode(view);
    if(view==='favoritos')window.lumeFavorites?.render();
    if(view==='emuladores')window.lumeRetroUi?.enterEmulators();
    if(view==='ftp')window.lumeFtpPage?.enter();
    window.lumeRemotePlay?.visible(view==='remoteplay');
    window.lumeBartop?.visible(view==='bartop');
    window.lumeCommunity?.visible(view==='comunidade');
    if(view==='downloads'){
      if(typeof activeTransfer!=='undefined'&&activeTransfer&&typeof setDownloadTab==='function')setDownloadTab('progress');
      if(typeof renderDownloadHistory==='function')renderDownloadHistory();
      if(typeof currentDownloadTab!=='undefined'&&currentDownloadTab==='library'&&typeof showLocalLibrary==='function')showLocalLibrary();
    }
    if(view==='configuracoes'&&!options.fromClick){
      // O clique no cabeçalho já dispara estes; L1/R1 não clicam, então atualiza aqui.
      if(typeof renderSources==='function')renderSources();
      window.lumeCloudUi?.refresh().then(()=>window.lumeCloudUi?.loadDevices());
    }
    if(!options.keepScroll)window.scrollTo({top:0});
    for(const fn of listeners)try{fn(view,previous,options)}catch(error){console.error(error)}
  }
  function step(direction){
    const tab=VIEWS[current]?.tab||'loja';
    const index=TABS.indexOf(tab);
    const next=TABS[(Math.max(0,index)+direction+TABS.length)%TABS.length];
    show(next,{viaShoulder:true});
  }

  for(const link of $$('.nav-link[data-view]'))link.addEventListener('click',()=>show(link.dataset.view,{fromClick:true}));
  $('.brand')?.addEventListener('click',event=>{event.preventDefault();show('loja')});
  // O botão "FTP do PS4" abre a aba FTP (estilo FileZilla).
  $('#openFtp')?.addEventListener('click',event=>{event.stopImmediatePropagation();show('ftp')},true);
  // 2.2.0: "Conectar PS4" abre a aba Remote Play (a tela do PS4 fica dentro do Lume).
  $('#openChiaki')?.addEventListener('click',event=>{event.stopImmediatePropagation();show('remoteplay')},true);
  $('#openBartop')?.addEventListener('click',()=>show('bartop'));

  // Downloads agora é uma aba do cabeçalho.
  if(typeof showDownloads==='function'){
    const originalShowDownloads=showDownloads;
    showDownloads=function(visible){
      if(!visible)return;                        // "voltar" não existe mais: as abas ficam no cabeçalho
      originalShowDownloads(true,false);
      if(current!=='downloads')show('downloads');
      else for(const selector of PAGES){const node=$(selector);if(node)node.hidden=selector!=='#downloadsPage'}
    };
  }
  // Configurações agora é uma aba: o que abria a janela abre a aba.
  const settingsDialog=$('#settingsDialog');
  if(settingsDialog){settingsDialog.showModal=()=>{if(current!=='configuracoes')show('configuracoes',{fromClick:true})};settingsDialog.close=()=>{}}
  // Um homebrew recém-baixado entra na aba Games.
  if(typeof recordLocalCopy==='function'){
    const originalRecord=recordLocalCopy;
    recordLocalCopy=function(...args){originalRecord(...args);if(!$('#contentPage').hidden)window.lumeRetroUi?.refreshDownloaded()};
  }

  window.lumeNav={show,step,TABS,onChange(fn){listeners.push(fn)},get current(){return current},get lastNonEmu(){return lastNonEmu}};
  show('loja');
})();
