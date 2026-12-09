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
    return {key:'retro:'+game.id,kind:'retro',id:game.id,title:game.title,cover:'',
      subtitle:[name,game.year,typeof formatBytes==='function'?formatBytes(game.size):''].filter(Boolean).join(' · '),group:'ROMs · '+name};
  }
  function homebrewRecord(d){
    const id=d.entry.id||d.entry.copy.path;
    return {key:'homebrew:'+id,kind:'homebrew',id,title:d.entry.title,cover:'',
      subtitle:['Homebrew',d.entry.serial].filter(Boolean).join(' · '),group:'PC · Homebrew'};
  }
  function isFavorite(key){return records.has(key)}
  function updateCount(){const node=q('#favoriteCount');if(node){node.textContent=String(records.size);node.hidden=!records.size}}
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
    updateCount();updateMarks(record.key);window.lumeJogos?.pintaFavoritos();document.dispatchEvent(new CustomEvent('lume-favoritos'));
    if(!q('#favoritesPage')?.hidden)render();
  }
  function addMark(card,record){
    if(card.querySelector('.favorite-toggle'))return;
    const mark=document.createElement('span');mark.className='favorite-toggle';mark.dataset.favoriteKey=record.key;
    mark.setAttribute('role','button');mark.setAttribute('tabindex','-1');   // no controle e no teclado: Opções (triângulo)
    mark.setAttribute('aria-label','Favorito');
    mark.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();toggle(record)});
    mark.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();toggle(record)}});
    card.append(mark);updateMarks(record.key);
  }
  // 2.3.0: antes procurava cada card na lista inteira (centenas de ms a cada render). Agora: Map + uma vez por quadro.
  let byIdList=null,byId=new Map(),decorateQueued=false;
  function itemById(id){if(byIdList!==state.items||byId.size!==state.items.length){byIdList=state.items;byId=new Map(state.items.map(i=>[i.id,i]))}return byId.get(id)}
  function scheduleDecorate(){if(decorateQueued)return;decorateQueued=true;requestAnimationFrame(()=>{decorateQueued=false;decorate()})}
  let romLista=null,romPorId=new Map();
  function romById(id){const l=window.lumeRetroUi?.library?.games||[];if(l!==romLista){romLista=l;romPorId=new Map(l.map(g=>[g.id,g]))}return romPorId.get(id)}
  const baixadoPorId=id=>window.lumeRetroUi?.downloaded?.find(d=>(d.entry.id||d.entry.copy.path)===id);
  // Favorito que corresponde a um cartão de qualquer grade (Loja, ROMs, baixados, Favoritos).
  function recordOf(card){
    if(card.dataset.favorito)return records.get(card.dataset.favorito)||null;
    if(card.dataset.retroId){const g=romById(card.dataset.retroId);return g?retroRecord(g):null}
    if(card.dataset.hbId){const d=baixadoPorId(card.dataset.hbId);return d?homebrewRecord(d):null}
    const item=itemById(card.dataset.id);return item?catalogRecord(item):null;
  }
  function decorate(){
    for(const card of document.querySelectorAll('#grid .media-card:not(:has(> .favorite-toggle))')){
      const item=itemById(card.dataset.id);if(item)addMark(card,catalogRecord(item));
    }
    for(const card of document.querySelectorAll(':is(#retroGrid,#contentGrid) .media-card:not(:has(> .favorite-toggle))')){const r=recordOf(card);if(r)addMark(card,r)}
    updateCount();
  }
  // A capa é sempre a de agora; a guardada só vale se o item saiu do catálogo (as antigas, desenhadas pelo Lume, são refeitas).
  function coverOf(record){
    const desenhada=window.lumeTema.capa(record.title,record.kind==='retro'?record.group.replace(/^ROMs · /,''):'');
    if(record.kind==='retro'){const g=romById(record.id);return g?window.lumeRetroUi.capaDe(g):desenhada}
    if(record.kind==='homebrew'){const d=baixadoPorId(record.id);return d?window.lumeRetroUi.capaBaixado(d):desenhada}
    const item=itemById(record.id),capa=item?.cover||record.cover;
    return !capa||capa.startsWith('data:')?desenhada:item?.cover?capaDoItem(item):capaLocal(capa);
  }
  function favoriteCard(record){
    const card=document.createElement('button');card.type='button';card.className='media-card favorite-card focusable';card.dataset.favorito=record.key;card.setAttribute('aria-label','Abrir '+record.title);
    card.innerHTML='<img class="card-cover" alt="" loading="lazy" decoding="async"><span class="card-info"><h3>'+esc(record.title)+'</h3><p>'+esc(record.subtitle)+'</p></span>';
    const img=card.firstElementChild,item=record.kind==='catalog'?itemById(record.id):null;
    if(record.kind==='retro'&&romById(record.id)){img.dataset.coverFor=record.id;window.lumeRetroUi.pedeCapa(record.id)}
    img.src=coverOf(record);
    if(item&&typeof ensureCover==='function')ensureCover(img,item);      // mesma escolha de capa da Loja (pacote, guardada, desenhada)
    else img.addEventListener('error',()=>{img.src=window.lumeTema.capa(record.title,'')},{once:true});
    card.addEventListener('click',()=>abrir(record));
    addMark(card,record);return card;
  }
  function abrir(record){
    if(record.kind==='catalog'){if(itemById(record.id))window.openDetails?.(record.id);else showToast('Este jogo não está mais na Loja.',true)}
    else if(record.kind==='retro'){if(romById(record.id))window.lumeRetroUi?.openDetails(record.id);else showToast('O arquivo deste jogo não foi encontrado. Ligue o HD e atualize a biblioteca.',true)}
    else if(baixadoPorId(record.id))window.lumeRetroUi?.openHomebrew(record.id);else showToast('O arquivo deste jogo não está mais no PC.',true);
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
  window.lumeEmulacao.peca({solta(){q('#favoritesGroups')?.replaceChildren()}});       // nav.js desenha de novo ao abrir Favoritos
  window.lumeFavorites={receber,render,decorate,isFavorite,toggle,records,recordOf,retroRecord,homebrewRecord,abrir};
  updateCount();queueMicrotask(decorate);
})();
