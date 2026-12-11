// Abas do cabeçalho: Jogos · Loja · TV · Emuladores · Downloads · Comunidade · Ajustes (e Administração, só no modo dono).
// - Jogos reúne a estante, a grade de tudo, Games, ROMs e Favoritos (segunda linha, #jogosNav).
// - Troca de aba com L1/R1 no controle (Ctrl+Shift+Tab / Ctrl+Tab no teclado) ou com o mouse.
//   O direcional e as setas não passam pelas abas; para cima, no alto da tela, chega em Buscar, Aparelhos, Big Picture e perfil (gamepad.js).
// - FTP do PS4, Conectar PS4 e Conectar Bartop ficam na tela Aparelhos.
// - A busca é de cada tela e é limpa ao trocar de aba.
(function(){
  const TABS=['jogos','loja','tv','emuladores','downloads','comunidade','configuracoes'];
  const VIEWS={
    jogos:{page:'#jogosPage',tab:'jogos'},
    tudo:{page:'#contentPage',tab:'jogos'},
    games:{page:'#contentPage',tab:'jogos'},
    roms:{page:'#contentPage',tab:'jogos'},
    emuladores:{page:'#retroPage',tab:'emuladores'},
    favoritos:{page:'#favoritesPage',tab:'jogos'},
    loja:{page:'#inicio',tab:'loja'},
    tv:{page:'#tvPage',tab:'tv'},          // 3.2.0: listas M3U (tv.js)
    downloads:{page:'#downloadsPage',tab:'downloads'},
    comunidade:{page:'#communityPage',tab:'comunidade'},
    configuracoes:{page:'#settingsPage',tab:'configuracoes'},
    aparelhos:{page:'#aparelhosPage',tab:''},
    ftp:{page:'#ftpPage',tab:''},
    remoteplay:{page:'#rpPage',tab:''},
    bartop:{page:'#btPage',tab:''},
    admin:{page:'#adminPage',tab:'admin'}   // 2.9.7: Administração do catálogo (só modo dono, admin-ui.js)
  };
  const PAGES=['#jogosPage','#inicio','#retroPage','#contentPage','#favoritesPage','#tvPage','#aparelhosPage','#ftpPage','#rpPage','#btPage','#communityPage','#downloadsPage','#settingsPage','#adminPage'];
  const SEARCHES=['#searchInput','#contentSearch','#retroSearch','#tvBusca'];
  const APARELHOS=new Set(['aparelhos','ftp','remoteplay','bartop']),CONTEUDO=new Set(['tudo','games','roms']);
  let current='',ultimaAba='jogos';
  const listeners=[];
  const abas=()=>document.body.classList.contains('owner-on')?[...TABS,'admin']:TABS;

  function clearSearches(){
    for(const selector of SEARCHES){const input=$(selector);if(input&&input.value){input.value='';input.dispatchEvent(new Event('input',{bubbles:true}))}}
  }
  // A pílula laranja desliza até a aba atual (só transform: a largura sai de uma escala medida uma vez por troca).
  const pilula=$('.nav .pilula');
  function poePilula(semAnimar){
    const ativa=$('.nav-link.active');
    if(!pilula)return;
    pilula.style.opacity=ativa?'':'0';if(!ativa)return;
    if(semAnimar)pilula.style.transition='none';
    pilula.style.width=ativa.offsetWidth+'px';pilula.style.transform='translateX('+ativa.offsetLeft+'px)';
    if(semAnimar){void pilula.offsetWidth;pilula.style.transition=''}
  }
  // Tudo numa linha só quando cabe; senão as abas descem para a segunda linha (nada fica por cima de nada).
  const topo=$('.topbar');
  function ajeitaTopo(){
    topo.classList.remove('duas-linhas');
    topo.classList.toggle('duas-linhas',topo.scrollWidth>topo.clientWidth||$('.nav').scrollWidth>$('.nav').clientWidth+1);
    document.documentElement.style.setProperty('--topo-h',topo.offsetHeight+'px');poePilula(true);
  }
  let largura=0;new ResizeObserver(()=>{if(topo.clientWidth!==largura){largura=topo.clientWidth;ajeitaTopo()}}).observe(topo);
  new MutationObserver(ajeitaTopo).observe($('#updatePill'),{attributes:true,attributeFilter:['hidden']});
  document.fonts?.ready.then(ajeitaTopo);

  let recusou='';                                           // L1/R1 disse não para o modo emulação: na próxima passa direto
  const modoTv=window.lumeTvModo?.criaModoTv({body:document.body,telaCheia:window.desktop?.tvTelaCheia});   // 3.4.0: a TV ocupa o Lume inteiro
  // Entrar e sair de Emuladores pergunta antes (emulacao.js). Quem chama recebe a promessa com a resposta.
  function show(view,options={}){
    if(!VIEWS[view])view='jogos';
    const emu=window.lumeEmulacao;
    if(emu&&!options.emulacao){
      if(view==='emuladores'){if(!emu.ativo)return emu.entrar()}
      else if(emu.ativo)return emu.sair({para:view});
    }
    recusou='';
    const previous=current,v=VIEWS[view],antes=VIEWS[previous];
    const changedTab=antes?.tab!==v.tab||(view!==previous&&CONTEUDO.has(view));
    if(changedTab)clearSearches();
    current=view;
    modoTv?.muda(view,previous);
    for(const selector of PAGES){const node=$(selector);if(node)node.hidden=selector!==v.page}
    for(const link of $$('.nav-link[data-view]')){
      const on=link.dataset.view===v.tab;
      link.classList.toggle('active',on);
      if(on)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    }
    for(const link of $$('.sub-link[data-view]')){const on=link.dataset.view===view;link.classList.toggle('active',on);if(on)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current')}
    $('#jogosNav').hidden=v.tab!=='jogos';
    $('#openAparelhos').classList.toggle('active',APARELHOS.has(view));
    poePilula(!previous);
    $('#openDownloads')?.setAttribute('aria-pressed',String(view==='downloads'));
    document.body.dataset.view=view;
    if(v.tab&&v.tab!==ultimaAba){
      const lista=abas();window.lumeFundo?.anda(Math.sign(lista.indexOf(v.tab)-lista.indexOf(ultimaAba)));ultimaAba=v.tab;
    }
    window.lumeFundo?.confere();
    if(previous&&previous!==view){const pagina=$(v.page);pagina.classList.remove('entra');void pagina.offsetWidth;pagina.classList.add('entra');pagina.addEventListener('animationend',()=>pagina.classList.remove('entra'),{once:true})}

    if(view==='jogos')window.lumeJogos?.entra();
    if(view==='loja'&&typeof render==='function'&&changedTab)render();
    if(CONTEUDO.has(view))window.lumeRetroUi?.setContentMode(view);
    if(view==='favoritos')window.lumeFavorites?.render();
    if(view==='emuladores')window.lumeRetroUi?.enterEmulators();
    if(view==='ftp')window.lumeFtpPage?.enter();
    window.lumeRemotePlay?.visible(view==='remoteplay');
    window.lumeBartop?.visible(view==='bartop');
    window.lumeTv?.visible(view==='tv');
    window.lumeCommunity?.visible(view==='comunidade');
    if(view==='downloads'){
      if(typeof activeTransfer!=='undefined'&&activeTransfer&&typeof setDownloadTab==='function')setDownloadTab('progress');
      if(typeof renderDownloadHistory==='function')renderDownloadHistory();
      if(typeof refreshTorrentQueue==='function')refreshTorrentQueue();
      if(typeof currentDownloadTab!=='undefined'&&currentDownloadTab==='library'&&typeof showLocalLibrary==='function')showLocalLibrary();
    }
    if(view==='configuracoes'){
      if(typeof renderSources==='function')renderSources();
      if(typeof refreshArchiveAuth==='function')refreshArchiveAuth();
      window.lumeCloudUi?.refresh().then(()=>window.lumeCloudUi?.loadDevices());
    }
    if(!options.keepScroll){window.lumeRolagem?.para();window.scrollTo({top:0})}
    for(const fn of listeners)try{fn(view,previous,options)}catch(error){console.error(error)}
    return Promise.resolve(true);
  }
  function step(direction){
    if(window.lumeEmulacao?.ativo){window.lumeSom?.toca('limite');return}
    if(current==='tv'){window.lumeSom?.toca(window.lumeTv?.troca(direction)?'aba':'limite');return}   // modo TV: L1/R1 trocam de seção
    const lista=abas(),index=lista.indexOf(VIEWS[current]?.tab||ultimaAba),em=n=>lista[(Math.max(0,index)+direction*n+lista.length)%lista.length];
    let alvo=em(1);window.lumeSom?.toca('aba');
    if(alvo==='emuladores'){
      if(recusou!==current){const aqui=current;Promise.resolve(show(alvo,{viaShoulder:true})).then(foi=>{if(!foi&&current===aqui)recusou=aqui});return}
      alvo=em(2);
    }
    show(alvo,{viaShoulder:true});
  }
  // Voltar de uma tela sem aba (Aparelhos) leva para a última aba usada.
  const voltaAba=()=>show(ultimaAba);

  for(const link of $$('.nav-link[data-view],.sub-link[data-view]'))link.addEventListener('click',()=>{window.lumeSom?.toca('aba');show(link.dataset.view,{fromClick:true})});
  $('.brand')?.addEventListener('click',event=>{event.preventDefault();window.lumeSom?.toca('aba');show('jogos')});
  for(const [id,view] of [['#openFtp','ftp'],['#openChiaki','remoteplay'],['#openBartop','bartop']])$(id).addEventListener('click',()=>show(view));
  for(const b of $$('[data-voltar-aparelhos]'))b.addEventListener('click',()=>show('aparelhos'));
  $('#openAparelhos').addEventListener('click',()=>{window.lumeSom?.toca('aba');show('aparelhos')});

  // Um homebrew recém-baixado entra em Jogos na hora.
  if(typeof recordLocalCopy==='function'){
    const originalRecord=recordLocalCopy;
    recordLocalCopy=function(...args){originalRecord(...args);if(VIEWS[current]?.tab==='jogos')window.lumeRetroUi?.refreshDownloaded()};
  }

  const saiTv=()=>show(modoTv?.volta||'jogos');
  window.lumeNav={show,step,voltaAba,saiTv,get modoTv(){return Boolean(modoTv?.ativo)},ajeitaTopo,aparelhos:APARELHOS,TABS,get abas(){return abas()},abaDe:view=>VIEWS[view]?.tab||'',onChange(fn){listeners.push(fn)},get current(){return current}};
  show('jogos');
})();
