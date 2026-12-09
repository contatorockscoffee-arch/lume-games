// Favoritos locais: funciona para PKG da Loja, ROMs por console e jogos do PC.
(function(){
  const KEY='lume-favorites-v1';
  // 2.3.0: estrela desenhada (SVG) — o caractere ☆ da fonte do Windows ficava torto dentro da bolinha.
  const STAR='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.62 5.53 6.06.75-4.46 4.18 1.15 6.01L12 16.74l-5.37 2.93 1.15-6.01-4.46-4.18 6.06-.75z"/></svg>';
  let records=load();
  const q=(s,r=document)=>r.querySelector(s);
  const esc=v=>typeof escapeHtml==='function'?escapeHtml(v):String(v??'');
  function load(){try{return new Map(Object.entries(JSON.parse(localStorage.getItem(KEY))||{}))}catch{return new Map()}}
  function save(){localStorage.setItem(KEY,JSON.stringify(Object.fromEntries(records)))}
  // vão para a conta os favoritos da Loja e das ROMs; o de homebrew baixado é um caminho deste PC
  const vai=key=>/^(?:catalog|retro):/.test(key);
  const naConta=(key,record)=>vai(key)?{k:'f:'+key,v:record||null}:null;
  const NA_CONTA='lume-favoritos-na-conta';
  if(window.desktop?.contaCatalogo&&localStorage.getItem(NA_CONTA)!=='1'){
    const lista=[...records].map(([k,v])=>naConta(k,v)).filter(Boolean);
    window.desktop.contaCatalogo('mudar',{lista}).then(r=>{if(r!==null)localStorage.setItem(NA_CONTA,'1')}).catch(()=>{});
  }
  function receber(mudancas){                                // [[chave, registro ou null]]
    for(const [k,v] of mudancas)if(v)records.set(k,v);else records.delete(k);
    save();updateCount();for(const [k] of mudancas)updateMarks(k);if(!q('#favoritesPage')?.hidden)render();
  }
  function labels(keys){return (keys||[]).map(key=>catalogPlatforms?.labels?.[key]||key).filter(Boolean)}
  function catalogRecord(item){
    const info=catalogPlatforms.classify(item);
    const systems=labels(info.platforms.length?info.platforms:info.targets);
    const group=info.kind==='rom'
      ?'ROMs · '+(systems.length?systems.join(' · '):'Console não identificado')
      :systems.includes('PS4')?'PS4 · PKG'
        :(systems.length?'PKG · '+systems.join(' · '):'Loja · Homebrew');
    return {key:'catalog:'+item.id,kind:'catalog',id:item.id,title:item.title,cover:item.cover||'',
      subtitle:[item.creator,item.date].filter(Boolean).join(' · '),group};
  }
  function retroRecord(game){
    const name=game.consoleName||game.consoleLabel||game.console||'Console';
    const cover=typeof retroCover==='function'?retroCover(game.title,game.consoleLabel||game.console,0):'';
    return {key:'retro:'+game.id,kind:'retro',id:game.id,title:game.title,cover,
      subtitle:[name,game.year,typeof formatBytes==='function'?formatBytes(game.size):''].filter(Boolean).join(' · '),group:'ROMs · '+name};
  }
  function homebrewRecord(d){
    const id=d.entry.id||d.entry.copy.path;
    return {key:'homebrew:'+id,kind:'homebrew',id,title:d.entry.title,cover:typeof retroCover==='function'?retroCover(d.entry.title,d.entry.serial||'HOMEBREW',0):'',
      subtitle:['Homebrew',d.entry.serial].filter(Boolean).join(' · '),group:'PC · Homebrew'};
  }
  function isFavorite(key){return records.has(key)}
  function updateCount(){const node=q('#favoriteCount');if(node)node.textContent=String(records.size)}
  function markFor(key){return records.get(key)?.title||'favorito'}
  function updateMarks(key){
    document.querySelectorAll('[data-favorite-key="'+CSS.escape(key)+'"]').forEach(node=>{
      const active=isFavorite(key);if(!node.firstElementChild)node.innerHTML=STAR;node.classList.toggle('active',active);
      node.setAttribute('aria-pressed',String(active));node.title=(active?'Remover dos favoritos: ':'Adicionar aos favoritos: ')+markFor(key);
    });
  }
  function toggle(record){
    if(records.has(record.key))records.delete(record.key);else records.set(record.key,record);
    save();const m=naConta(record.key,records.get(record.key));if(m)lumeAcervo.mudar([m]);
    updateCount();updateMarks(record.key);decorate();
    if(!q('#favoritesPage')?.hidden)render();
  }
  function addMark(card,record){
    if(card.querySelector('.favorite-toggle'))return;
    const mark=document.createElement('span');mark.className='favorite-toggle';mark.dataset.favoriteKey=record.key;
    mark.setAttribute('role','button');mark.setAttribute('tabindex','0');mark.setAttribute('aria-label','Favorito');
    mark.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();toggle(record)});
    mark.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();toggle(record)}});
    card.append(mark);updateMarks(record.key);
  }
  // 2.3.0: antes procurava cada card na lista inteira (centenas de ms a cada render). Agora: Map + uma vez por quadro.
  let byIdList=null,byId=new Map(),decorateQueued=false;
  function itemById(id){if(byIdList!==state.items||byId.size!==state.items.length){byIdList=state.items;byId=new Map(state.items.map(i=>[i.id,i]))}return byId.get(id)}
  function scheduleDecorate(){if(decorateQueued)return;decorateQueued=true;requestAnimationFrame(()=>{decorateQueued=false;decorate()})}
  function decorate(){
    for(const card of document.querySelectorAll('#grid .media-card:not(:has(> .favorite-toggle))')){
      const item=itemById(card.dataset.id);if(item)addMark(card,catalogRecord(item));
    }
    const retro=window.lumeRetroUi?.library;
    for(const card of document.querySelectorAll('#retroGrid .retro-card')){
      const game=retro?.games?.find(candidate=>candidate.id===card.dataset.retroId);if(game)addMark(card,retroRecord(game));
    }
    for(const card of document.querySelectorAll('#contentGrid .retro-card')){
      const game=retro?.games?.find(candidate=>candidate.id===card.dataset.retroId);if(game)addMark(card,retroRecord(game));
    }
    for(const card of document.querySelectorAll('#contentGrid .hb-card')){
      const key=card.dataset.hbId;const item=window.lumeRetroUi?.downloaded?.find(entry=>(entry.entry.id||entry.entry.copy.path)===key);if(item)addMark(card,homebrewRecord(item));
    }
    updateCount();
  }
  function favoriteCard(record){
    const card=document.createElement('article');card.className='media-card favorite-card';
    card.innerHTML='<img class="card-cover" src="'+esc(record.kind==='catalog'&&itemById(record.id)?.cover?capaDoItem(itemById(record.id)):capaLocal(record.cover))+'" alt="" loading="lazy" decoding="async"><span class="card-gradient"></span><span class="card-type">'+esc(record.group)+'</span><span class="card-info"><h3>'+esc(record.title)+'</h3><p>'+esc(record.subtitle)+'</p></span>';
    card.addEventListener('click',()=>{
      if(record.kind==='catalog')window.openDetails?.(record.id);
      else if(record.kind==='retro')window.lumeRetroUi?.openDetails(record.id);
      else window.lumeRetroUi?.openHomebrew(record.id);
    });
    if(record.kind==='catalog')ensureCover(q('.card-cover',card),itemById(record.id)||record);
    addMark(card,record);return card;
  }
  function render(){
    const groups=q('#favoritesGroups'),empty=q('#favoritesEmpty'),total=q('#favoritesTotal');if(!groups)return;
    groups.replaceChildren();total.textContent=records.size+(records.size===1?' item':' itens');empty.hidden=records.size>0;
    if(!records.size){updateCount();return}
    const byGroup=new Map();for(const record of records.values()){if(!byGroup.has(record.group))byGroup.set(record.group,[]);byGroup.get(record.group).push(record)}
    for(const [name,items] of byGroup){
      const section=document.createElement('section');section.className='favorite-group';
      const heading=document.createElement('div');heading.className='favorite-group-heading';heading.innerHTML='<h3>'+esc(name)+'</h3><span class="item-count">'+items.length+(items.length===1?' item':' itens')+'</span>';
      const grid=document.createElement('div');grid.className='media-grid';items.sort((a,b)=>a.title.localeCompare(b.title,'pt-BR',{numeric:true})).forEach(item=>grid.append(favoriteCard(item)));
      section.append(heading,grid);groups.append(section);
    }
    updateCount();
  }
  const baseRender=window.render;
  if(typeof baseRender==='function')window.render=function(){const result=baseRender.apply(this,arguments);scheduleDecorate();return result};
  for(const selector of ['#grid','#retroGrid','#contentGrid']){
    const node=q(selector);if(node)new MutationObserver(scheduleDecorate).observe(node,{childList:true});
  }
  window.lumeFavorites={receber,render,decorate,isFavorite,toggle,records};
  updateCount();queueMicrotask(decorate);
})();
