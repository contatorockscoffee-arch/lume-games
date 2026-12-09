const sources=new Map();
for(const source of lumeAcervo.fontes())if(source?.id){
  const id=gitCatalog.githubCatalogUrl(source.id)||source.id;
  sources.set(id,{...source,id});
}

function sourceId(item){return item.sourceId||item.archiveId||item.id}
function sourceUrl(id){
  const source=sources.get(id);
  if(source?.kind==='local-json'||id==='archive-roms.json')return source?.url||id;
  return gitCatalog.githubCatalogUrl(id)||'https://archive.org/metadata/'+encodeURIComponent(id)
}
const normalizedItems=new Map();
for(const item of state.items){
  const canonical=gitCatalog.githubCatalogUrl(item.sourceId||'');
  const normalized=canonical&&canonical!==item.sourceId
    ?{...item,id:canonical+item.id.slice(item.sourceId.length),sourceId:canonical}:item;
  normalizedItems.set(normalized.id,mergeSourceItem(normalizedItems.get(normalized.id),normalized));
}
if(state.items.some(item=>normalizedItems.get(item.id)!==item)){
  state.items=[...normalizedItems.values()];
  saveItems();
}
for(const item of state.items){
  const id=sourceId(item);
  if(!sources.has(id))sources.set(id,{id,title:item.virtual?id:item.title,type:'auto'});
}
function saveSources(){lumeAcervo.mudou()}

function mergeSourceItem(previous,incoming){
  if(!previous)return incoming;
  previous=lumeAcervo.despir(previous);      // a capa escolhida volta por cima depois (lumeAcervo.vestir)
  const byName=new Map((previous.files||[]).map(file=>[file.name,file]));
  for(const file of incoming.files)byName.set(file.name,file);
  const files=[...byName.values()];
  return {
    ...previous,...incoming,files,addedAt:previous.addedAt,
    totalSize:files.reduce((sum,file)=>sum+(Number(file.size)||0),0),
    formats:[...new Set(files.map(file=>file.format).filter(Boolean))],
    ...(previous.providerId?{
      cover:incoming.catalogCover?incoming.cover:previous.cover,
      description:incoming.description||previous.description,date:incoming.date||previous.date
    }:{})
  };
}

let sourceBusy=false;
async function synchronizeSource(id,type,{deferRender=false}={}){
  if(sourceBusy)throw new Error('Aguarde a sincronização em andamento.');
  sourceBusy=true;
  try{
    const jsonUrl=gitCatalog.githubCatalogUrl(id);
    const source=sources.get(id);
    const response=(source?.kind==='lume-v2')
      ?await loadLumeV2Source(source)
      :(source?.kind==='local-json'||id==='archive-roms.json')
      ?gitCatalog.parseGitCatalog(await window.desktop.readPackagedCatalog(),source.url||source.id,type,{allowEmpty:true})
      :jsonUrl
        ?gitCatalog.parseGitCatalog(await window.desktop.readGithubCatalog(jsonUrl),jsonUrl,type,{allowEmpty:source?.isDefault===true})
        :await fetchArchiveItem(id,type);
    const incoming=(response.kind==='bundle'?response.items:[response]).filter(item=>lumeAgrupamento.temLink(item)&&!lumeAcervo.removido(item));
    const current=new Map(state.items.map(item=>[item.id,item]));
    // A fonte acrescenta e atualiza; nunca tira. Card que ela deixou de trazer continua na lista (só sai por "Remover").
    // Exceção: o mesmo arquivo voltou com outro id, e aí o card velho seria repetido (2.9.3).
    const anteriores=new Map();
    if(response.kind==='bundle'&&incoming.length){
      current.delete(id);
      for(const [itemId,item] of current)if(sourceId(item)===id){anteriores.set(itemId,item);current.delete(itemId)}
    }
    for(const item of incoming){
      if(!current.has(item.id)&&anteriores.has(item.id))current.set(item.id,anteriores.get(item.id));
      const legacyId=item.serial?id+'::'+item.serial:'';
      const legacy=current.get(legacyId);
      const sameVersion=legacy&&legacy.version===item.version&&Number(legacy.dlc||0)===Number(item.dlc||0);
      if(sameVersion)current.delete(legacyId);
      current.set(item.id,lumeAcervo.vestir(mergeSourceItem(current.get(item.id)||(sameVersion?legacy:null),item)));
    }
    const chegou=new Set(incoming.flatMap(item=>(item.files||[]).map(f=>f.url)).filter(Boolean));
    for(const [itemId,item] of anteriores){
      const links=(item.files||[]).map(f=>f.url).filter(Boolean);
      if(!current.has(itemId)&&links.length&&!links.every(u=>chegou.has(u)))current.set(itemId,item);
    }
    const items=[...current.values()].sort((a,b)=>b.addedAt-a.addedAt);
    const sairam=incoming.length?state.items.filter(item=>!current.has(item.id)).map(item=>item.id):[];
    if(incoming.length)state.items=items;
    sources.set(id,{...source,id,title:source?.isDefault?source.title:response.title||id,type,
      count:incoming.length,syncedAt:Date.now()});
    saveSources();
    await lumeAcervo.retirar(sairam,source?.isDefault?'oficial':'fonte');
    if(!deferRender){render();renderSources()}
    return {count:incoming.length,skipped:response.skipped||0};
  }finally{sourceBusy=false}
}

async function loadLumeV2Source(source){
  const data=await window.desktop.readLumeV2Catalog(source.key);
  const items=(data.items||data||[]).map((entry,index)=>{
    const rawText=[entry.title,entry.kind,entry.platform,entry.format,entry.contentKind].filter(Boolean).join(' ');
    const ps4Marker=/\b(?:ps4|for ps4|to ps4|cusa|pshd)\b/i.test(rawText);
    const romMarker=/\b(?:rom|dump)\b|\.(?:nes|fds|sfc|smc|z64|n64|v64|wbfs|wud|wux|nsp|xci|gb|gbc|gba|nds|3ds|sms|gg|md|gen|smd|gdi|pce|a26|a52|a78|a8|chd|iso)\b/i.test(rawText);
    const inferredKind=String(entry.contentKind||entry.kind||'').toLowerCase()==='rom'||(romMarker&&!ps4Marker)?'rom':
      String(entry.contentKind||entry.kind||'').toLowerCase().includes('dlc')?'dlc':
      String(entry.contentKind||entry.kind||'').toLowerCase().includes('update')?'update':'game';
    const sizeText=String(entry.description||'').match(/(?:^|\b)size\s*:\s*([\d.,]+)\s*(kb|mb|gb|tb)\b/i);
    const sizeUnit={kb:1024,mb:1024**2,gb:1024**3,tb:1024**4};
    const parsedSize=sizeText?Number(sizeText[1].replace(',','.'))*sizeUnit[sizeText[2].toLowerCase()]:0;
    const size=Number(entry.size)||parsedSize||0;
    const files=linksDaEntrada(entry).map((url,fileIndex,all)=>/^magnet:/i.test(url)
      ?{name:`[TORRENT] ${entry.title} magnet ${fileIndex+1}.torrent`,url,size,format:'MAGNET',source:'Torrent',magnet:true}
      :{name:nomeDoLink(url,entry.title,fileIndex,all.length),url,size:all.length===1?size:0,format:extensao(url),source:'original'});
    return {id:`lume-v2:${source.key}:${index}`,sourceId:source.id,title:entry.title,creator:[entry.identity,entry.version?'v'+entry.version:''].filter(Boolean).join(' · '),serial:entry.identity,version:entry.version||'',region:entry.region||'',release:entry.release||'',platformHints:entry.platform,contentKind:inferredKind,date:String(entry.release||'').match(/\b(?:19|20)\d{2}\b/)?.[0]||'',description:entry.description||'',type:'jogos',cover:entry.cover||'',catalogCover:Boolean(entry.cover),detailsUrl:'',files,totalSize:files.reduce((sum,file)=>sum+file.size,0),formats:[...new Set(files.map(file=>file.format))],addedAt:Date.now()};
  });
  // 2.9.3: entrada sem nenhum link não vira item (antes virava card vazio, só com capa/nome)
  const comLink=items.filter(item=>lumeAgrupamento.temLink(item));
  return {kind:'bundle',title:source.title,items:comLink,skipped:items.length-comLink.length};
}
// 2.9.3: links de uma entrada dos catálogos embutidos. "magnets" é o campo oficial (tools/prepare-lume-catalogs.mjs);
// links http(s) diretos também são aceitos em url/urls/links/downloads/files. Capa e página de detalhes não contam.
function linksDaEntrada(entry){
  const achados=new Set();
  const visitar=valor=>{
    if(typeof valor==='string'){const s=valor.trim();if(/^magnet:\?/i.test(s)||/^https?:\/\//i.test(s))achados.add(s)}
    else if(Array.isArray(valor))valor.forEach(visitar);
    else if(valor&&typeof valor==='object')visitar(valor.url??valor.href??valor.link??valor.magnet??valor.download);
  };
  for(const campo of ['magnets','magnet','url','urls','links','downloads','download','files'])visitar(entry?.[campo]);
  return [...achados];
}
function extensao(url){try{const m=new URL(url).pathname.match(/\.([a-z0-9]{2,4})$/i);return m?m[1].toUpperCase():'LINK'}catch{return 'LINK'}}
function nomeDoLink(url,titulo,indice,total){
  try{const folha=decodeURIComponent(new URL(url).pathname.split('/').pop()||'');if(folha&&/\.[a-z0-9]{2,4}$/i.test(folha))return folha}catch{}
  return String(titulo||'Arquivo')+(total>1?' parte '+(indice+1):'');
}

async function importCatalogSource(){
  if(el.importButton.disabled)return;
  const id=gitCatalog.githubCatalogUrl(el.input.value)||parseIdentifier(el.input.value);
  if(!id){el.status.textContent='Informe um link do Archive ou para o JSON público no GitHub.';return}
  el.importButton.classList.add('loading');
  el.importButton.disabled=true;
  el.status.textContent='Lendo a fonte do catálogo…';
  try{
    const {count,skipped}=await synchronizeSource(id,$('input[name="mediaType"]:checked').value);
    el.form.reset();
    el.importDialog.close();
    showToast(count+' opções lidas.'+(skipped?' '+skipped+' registros ou links inválidos ignorados.':''));
  }catch(error){el.status.textContent=metadataError(error)}
  finally{el.importButton.classList.remove('loading');el.importButton.disabled=false}
}

function renderSources(){
  const list=$('#sourceList');
  $('#sourceCount').textContent=sources.size+' '+(sources.size===1?'link':'links');
  list.replaceChildren();
  if(!sources.size){list.textContent='Nenhum link adicionado.';return}
  for(const source of sources.values()){
    const row=document.createElement('div');
    row.className='source-row';
    const info=document.createElement('div');
    const label=document.createElement('strong');
    label.textContent=source.title;
    const url=document.createElement('a');
    url.href=sourceUrl(source.id);
    url.textContent=url.href;
    url.onclick=event=>{event.preventDefault();window.desktop.openExternal(url.href)};
    info.append(label,url);
    if(source.isDefault){
      const status=document.createElement('small');
      status.className='item-count';
      status.textContent=source.syncedAt?(source.count?source.count+' entradas':'Sem entradas na fonte'):'Ainda não consultada';
      info.append(status);
    }
    const button=document.createElement('button');
    button.type='button';
    button.className='ghost-button focusable';
    button.textContent='Sincronizar';
    button.setAttribute('aria-label','Sincronizar '+source.title);
    button.onclick=async()=>{
      if(sourceBusy)return;
      const status=$('#sourceStatus');
      status.textContent='Sincronizando '+source.title+'…';
      button.disabled=true;
      try{
        const {count,skipped}=await synchronizeSource(source.id,source.type);
        status.textContent=count+' opções lidas de '+source.title+'.'+(skipped?' '+skipped+' registros ou links inválidos ignorados.':'');
      }catch(error){status.textContent=metadataError(error)}
      finally{button.disabled=false}
    };
    row.append(info,button);
    list.append(row);
  }
}
$('#openSettings').addEventListener('click',renderSources);
$('#addSource').onclick=()=>{settingsDialog.close();openImport()};
let syncingDefaults=false;
async function syncDefaultSources(force=false){
  if(syncingDefaults||sourceBusy)return;
  const registered=[...sources.values()].filter(source=>source.isDefault&&(force||!source.syncedAt));
  if(!registered.length)return;
  const button=$('#syncDefaultSources'),status=$('#sourceStatus');
  syncingDefaults=true;
  button.disabled=true;
  let completed=0;const falhas=[];
  try{
    for(const source of registered){
      status.textContent='Consultando '+source.title+'…';
      try{await synchronizeSource(source.id,source.type,{deferRender:true});completed++}
      catch(error){falhas.push(source.title+': '+metadataError(error))}
    }
    status.textContent=completed+' fontes consultadas.'+(falhas.length?' Não deu para ler '+falhas.length+': '+falhas.join(' · '):'');
  }finally{
    syncingDefaults=false;
    button.disabled=false;
    render();
    renderSources();
  }
}
// 2.9.3: muda quando a regra de limpeza muda; na primeira abertura com valor novo o app limpa a lista guardada
// e consulta de novo todas as fontes padrão. (A 2.9.2 usava este nome sem declarar: ReferenceError ao abrir,
// as fontes padrão não eram registradas nem sincronizadas.)
const CATALOG_SYNC_VERSION='2.9.3';
const CATALOG_SYNC_KEY='meu-acervo-catalog-sync-version';
// Fontes embutidas que saíram do app. "Acervo legado" lia o consolidado.metadata.json, que tem os mesmos jogos do
// "Torrent verificado" MAS com os magnets que não passaram na verificação: só gerava card repetido e link morto.
const FONTES_REMOVIDAS=new Set(['lume-v2-legacy']);
const FONTES_EMBUTIDAS=[['Torrent — 769 links verificados','lume-v2-torrent-verificado','torrent-verificado'],['Archive — 802 itens verificados','lume-v2-archive-funcionando','archive-funcionando'],['Pegasus — 866 itens','lume-v2-pegasus','pegasus']];
function limparListaGuardada(){
  const embutidas=new Set(FONTES_EMBUTIDAS.map(([,id])=>id));
  const antes=state.items;
  state.items=state.items.filter(item=>{
    const origem=sourceId(item);
    if(FONTES_REMOVIDAS.has(origem))return false;
    if(String(item.id||'').startsWith('lume-v2:')&&!embutidas.has(origem))return false;   // fonte embutida que não existe mais
    return lumeAgrupamento.temLink(item);
  });
  for(const id of FONTES_REMOVIDAS)sources.delete(id);
  if(state.items.length!==antes.length){
    const ficam=new Set(state.items.map(item=>item.id));saveItems();
    lumeAcervo.retirar(antes.filter(item=>!ficam.has(item.id)).map(item=>item.id),'oficial');
  }
}
function registerDefaultSources(){
  const precisaRessincronizar=localStorage.getItem(CATALOG_SYNC_KEY)!==CATALOG_SYNC_VERSION;
  limparListaGuardada();
  for(const [name,id] of Object.entries(globalThis.defaultCatalogFeeds||{})){
    const previous=sources.get(id);
    const local=id==='archive-roms.json';
    sources.set(id,{...previous,id,title:name,type:previous?.type||'auto',isDefault:true,
      ...(local?{kind:'local-json',url:id}:{} )});
  }
  for(const [title,id,key] of FONTES_EMBUTIDAS)sources.set(id,{...sources.get(id),id,title,type:'auto',kind:'lume-v2',key,isDefault:true});
  // regra nova: força uma consulta de todas as fontes padrão (a sincronização troca os itens velhos de cada fonte)
  if(precisaRessincronizar){
    for(const source of sources.values())if(source.isDefault)delete source.syncedAt;
    localStorage.setItem(CATALOG_SYNC_KEY,CATALOG_SYNC_VERSION);
  }
  saveSources();
}
$('#syncDefaultSources').onclick=()=>syncDefaultSources(true);
// 2.9.4: usado pelo workflow de capas (owner-capas.js → lumeCapasCi) para saber quando a Loja terminou de carregar
window.lumeFontesEstado=()=>({ocupado:syncingDefaults||sourceBusy,registradas:[...sources.values()].filter(source=>source.isDefault||source.kind==='oficial').length,
  pendentes:[...sources.values()].filter(source=>source.isDefault&&!source.syncedAt).length});
$('#exportPs4Catalog').onclick=async()=>{
  const catalog=gitCatalog.ps4Catalog(state.items);
  const count=Object.keys(catalog.DATA).length;
  const status=$('#sourceStatus');
  if(!count){status.textContent='Adicione um catálogo do GitHub com arquivos .pkg para exportar.';return}
  try{
    const result=await window.desktop.exportPs4Catalog(catalog);
    if(result.ok)status.textContent=count+' links PKG do GitHub exportados para o PS4.';
  }catch(error){status.textContent=metadataError(error)}
};

function sameGame(a,b){
  if(a.id===b.id)return true;
  if(a.type!=='jogos'||b.type!=='jogos')return false;
  const title=matchTitle(a.providerTitle||a.title);
  return Boolean(a.serial&&a.serial===b.serial)||Boolean(title&&title===matchTitle(b.providerTitle||b.title))
    || Boolean(matchTitle(a.title)&&matchTitle(a.title)===matchTitle(b.title));
}

const catalogMatches=filteredItems;
const sourceFilter={value:'all',addEventListener(){}};
const platformFilter=$('#catalogPlatform');
const contentFilter=$('#catalogContent');
const targetFilter=$('#catalogTarget');
const platformCache=new WeakMap();
function platformOf(item){
  if(!platformCache.has(item))platformCache.set(item,catalogPlatforms.classify(item));
  return platformCache.get(item);
}
function setFacetOptions(control,choices,labels){
  const selected=control.value;
  control.replaceChildren(new Option('Todos','all'));
  for(const [key,label] of Object.entries(labels)){
    if(choices.has(key))control.add(new Option(label,key));
  }
  control.value=choices.has(selected)?selected:'all';
}
function updatePlatformFilters(){
  const platforms=new Set(),kinds=new Set(),targets=new Set();
  for(const item of state.items.filter(matchesSource)){
    const info=platformOf(item);
    for(const key of info.platforms)platforms.add(key);
    if(info.kind)kinds.add(info.kind);
    for(const key of info.targets)targets.add(key);
    if(info.kind==='emulator'&&!info.targets.length)targets.add('unknown');
  }
  setFacetOptions(platformFilter,platforms,catalogPlatforms.labels);
  setFacetOptions(contentFilter,kinds,catalogPlatforms.contents);
  setFacetOptions(targetFilter,targets,catalogPlatforms.labels);
  $('#emulatorFilterLabel').hidden=!targets.size;
}

function matchesSource(item){
  if(gitCatalog.isLegacyPlaceholder(item))return false;
  if(sourceFilter.value==='all')return true;
  const kind=gitCatalog.githubCatalogUrl(item.sourceId||'')?'github':'archive';
  return kind===sourceFilter.value;
}
function matchesFacets(item){
  if(!matchesSource(item))return false;
  const info=platformOf(item);
  return (platformFilter.value==='all'||info.platforms.includes(platformFilter.value))&&
    (contentFilter.value==='all'||info.kind===contentFilter.value)&&
    (targetFilter.value==='all'||info.targets.includes(targetFilter.value)||
      (targetFilter.value==='unknown'&&info.kind==='emulator'&&!info.targets.length));
}
for(const control of [sourceFilter,platformFilter,contentFilter,targetFilter]){
  control.addEventListener('change',()=>render());
}
// 2.8.5: um card por CÓDIGO do título (CUSA/SLUS…; ver agrupamento-codigo.js). Itens sem código seguem a regra
// antiga (série/nome). Os grupos são montados sobre a lista inteira; o card é escolhido entre os itens que passaram
// nos filtros/busca/seção, então um filtro que esconde o jogo base mas aceita o DLC ainda mostra o card.
const tipoDaOpcao=item=>lumeAgrupamento.tipoPorKind(platformOf(item).kind);
const regrasGrupo={
  plataformas:item=>platformOf(item).platforms,
  chavesNome:item=>{
    // 2.9.9: ROM junta só com ROM do mesmo console, pelo nome sem etiquetas (lumeAgrupamento.chaveRom)
    const info=platformOf(item);
    if(info.kind==='rom'){
      const consoleRom=window.lumeConsolesLoja?.consoleDoItem(item,info)||(info.platforms||[]).find(p=>p!=='unknown'&&p!=='multi')||'';
      return [item.serial?'serial:'+item.serial:'',lumeAgrupamento.chaveRom(item.title,consoleRom)].filter(Boolean);
    }
    const title=matchTitle(lumeAgrupamento.semRegiao(item.title)),preferred=matchTitle(lumeAgrupamento.semRegiao(item.providerTitle||item.title));
    return [item.serial?'serial:'+item.serial:'',title?'title:'+title:'',preferred?'preferred:'+preferred:''].filter(Boolean);
  },
  tipo:tipoDaOpcao
};
let grupoCache={lista:null,tamanho:-1,valor:null};
function agrupamentoAtual(){
  if(grupoCache.lista!==state.items||grupoCache.tamanho!==state.items.length)
    grupoCache={lista:state.items,tamanho:state.items.length,valor:lumeAgrupamento.agrupar(state.items.filter(item=>!gitCatalog.isLegacyPlaceholder(item)),regrasGrupo)};
  return grupoCache.valor;
}
function membrosDoGrupo(item){return agrupamentoAtual().grupoDe.get(item?.id)?.membros||(item?[item]:[])}
function opcoesDoGrupo(item){
  return lumeAgrupamento.opcoes(membrosDoGrupo(item),{tipo:tipoDaOpcao,fonte:variant=>sourceDisplayName(variant,sources.get(sourceId(variant)))});
}
filteredItems=function(){
  const secao=typeof window.lumeFiltroSecao==='function'?window.lumeFiltroSecao:null;
  const items=catalogMatches().filter(item=>matchesFacets(item)&&(!secao||secao(item)));
  return lumeAgrupamento.cards(items,agrupamentoAtual(),tipoDaOpcao);
};

const renderPlatformCards=render;
function updateCatalogSummary(){
  const node=$('#catalogSummary');
  if(!node)return;
  const counts={total:0,rom:0,pkg:0,emulator:0,homebrew:0,dlc:0};
  for(const item of state.items){
    if(gitCatalog.isLegacyPlaceholder(item))continue;   // 2.9.3: sem link não conta
    const info=platformOf(item);
    counts.total++;
    if(info.kind==='rom')counts.rom++;
    else if(info.kind==='emulator')counts.emulator++;
    else if(info.kind==='homebrew')counts.homebrew++;
    else if(info.kind==='dlc')counts.dlc++;
    else counts.pkg++;
  }
  node.textContent=`${counts.total} itens · ${counts.pkg} PKG · ${counts.rom} ROMs · ${counts.emulator} emuladores · ${counts.homebrew} homebrew${counts.dlc?' · '+counts.dlc+' DLC':''}`;
}
render=function(){
  updatePlatformFilters();
  renderPlatformCards();
  const items=new Map(state.items.map(item=>[item.id,item]));
  for(const card of $$('.media-card',el.grid)){
    const entry=items.get(card.dataset.id);
    const info=platformOf(entry);
    if(info.platforms.length){
      const label=info.platforms.map(key=>catalogPlatforms.labels[key]).join(' · ');
      const kind=info.kind==='game'?'':catalogPlatforms.contents[info.kind];
      $('.card-type',card).textContent=[label,kind].filter(Boolean).join(' · ');
    }
    // 2.8.5: selo "N opções" (+ Patch/DLC) quando o mesmo código tem mais de uma opção de download
    $('.card-opcoes',card)?.remove();
    const grupo=entry?membrosDoGrupo(entry):[];
    if(grupo.length>1){
      const resumo=lumeAgrupamento.resumo(grupo,{tipo:tipoDaOpcao});
      if(resumo.total>1||resumo.tags.length){
        const selo=document.createElement('span');
        selo.className='card-opcoes';
        selo.innerHTML=(resumo.total>1?'<b>'+resumo.total+' opções</b>':'')+resumo.tags.map(tag=>'<i>'+escapeHtml(tag)+'</i>').join('');
        $('.card-info',card)?.prepend(selo);
      }
    }
  }
  updateCatalogSummary();
  syncTransferCards();
};

const variantDetails=openDetails;
function sourceDisplayName(variant,source){
  const id=String(variant?.sourceId||'').toLowerCase(), raw=String(source?.title||source?.id||'');
  if(id.includes('consolidado')||/torrent/i.test(raw))return 'Torrent';
  if(id.includes('pegasus')||/pegasus/i.test(raw))return 'Pegasus';
  if(id==='archive-roms.json'||id.includes('legacy')||/archive|acervo/i.test(raw))return 'Archive';
  if(/^(games|dlc|updates|demos|apps|homebrew|emulators|themes)$/i.test(raw)||/fast|fpkgi/i.test(raw))return 'Fast';
  return raw||'Catálogo';
}
function variantRegion(variant){
  const direct=String(variant?.region||'').trim();if(direct)return direct.toUpperCase();
  const text=[variant?.title,variant?.creator,variant?.description,...(variant?.files||[]).map(file=>file.name)].join(' ');
  const match=text.match(/\b(USA|US|EUR|EU|JAP|JPN|JP|ASIA|CHN|KOR|LATAM|BRA|BR)\b/i);
  return match?({US:'USA',EU:'EUR',JPN:'JAP',JP:'JAP',BR:'BRA'}[match[1].toUpperCase()]||match[1].toUpperCase()):'—';
}
function fileRegion(file){
  const text=[file?.name,file?.url].join(' ');
  const match=text.match(/\b(USA|US|EUR|EU|JAP|JPN|JP|ASIA|CHN|KOR|LATAM|BRA|BR)\b/i);
  return match?({US:'USA',EU:'EUR',JPN:'JAP',JP:'JAP',BR:'BRA'}[match[1].toUpperCase()]||match[1].toUpperCase()):'';
}
openDetails=function(id){
  const item=state.items.find(candidate=>candidate.id===id);
  if(!item)return;
  variantDetails(id);
  const info=platformOf(item);
  if(info.platforms.length||item.region||item.minFirmware||item.release){
    const metadata=document.createElement('p');
    metadata.className='details-meta';
    const targets=info.targets.map(key=>catalogPlatforms.labels[key]).join(', ');
    metadata.textContent=[info.platforms.map(key=>catalogPlatforms.labels[key]).join(', '),
      targets?'Emula '+targets:'',item.region,item.minFirmware?'Firmware mínimo '+item.minFirmware:'',
      item.release?'Lançamento '+item.release:''].filter(Boolean).join(' · ');
    $('.details-actions',el.details).before(metadata);
  }
  // 2.8.5: todas as opções do mesmo código (jogo base → patches → DLCs → resto). Cada linha baixa SÓ aquele item,
  // pelos caminhos de sempre (downloadDesktop: HTTP ou torrent para magnet; sendDesktop: envio ao PS4).
  const lista=opcoesDoGrupo(item);
  if(lista.length<2)return;
  const box=document.createElement('section');
  box.className='grupo-opcoes';
  const titulo=document.createElement('h3');
  titulo.textContent='Opções de download ('+lista.length+')';
  box.append(titulo);
  for(const opcao of lista){
    const row=document.createElement('div');
    row.className='grupo-opcao'+(opcao.item.id===id?' atual':'');
    row.dataset.tipo=opcao.tipo;
    const nome=document.createElement('button');
    nome.type='button';nome.className='grupo-opcao-nome focusable';
    const regiao=fileRegion(opcao.file)||(variantRegion(opcao.item)!=='—'?variantRegion(opcao.item):'');
    nome.textContent=opcao.rotulo+(regiao?' · '+regiao:'');
    nome.title=(opcao.file?.name||opcao.item.title||'')+(opcao.item.id===id?'':' — abrir detalhes desta opção');
    nome.onclick=()=>{if(opcao.item.id!==id){el.detailsDialog.close();openDetails(opcao.item.id)}};
    const acoes=document.createElement('span');
    acoes.className='file-actions';
    const baixar=document.createElement('button');
    baixar.type='button';baixar.className='download-mini focusable';baixar.textContent=opcao.torrent?'Torrent':'PC';
    baixar.setAttribute('aria-label','Baixar '+opcao.rotulo);
    baixar.onclick=()=>{el.detailsDialog.close();downloadDesktop(opcao.item,opcao.file)};
    acoes.append(baixar);
    if(!opcao.torrent){
      const enviar=document.createElement('button');
      enviar.type='button';enviar.className='send-mini focusable';enviar.textContent='PS4';
      enviar.setAttribute('aria-label','Enviar ao PS4 '+opcao.rotulo);
      enviar.onclick=()=>{el.detailsDialog.close();sendDesktop(opcao.item,opcao.file)};
      acoes.append(enviar);
    }
    row.append(nome,acoes);
    box.append(row);
  }
  $('.details-actions',el.details).after(box);
};

// 2.5.0: nos testes/capturas (LUME_CATALOGO_TESTE) entra só o catálogo inventado; as fontes reais não são lidas.
(async()=>{
  let test=null;try{test=await window.desktop.readTestCatalog?.()}catch{}
  if(test){lumeAcervo.parar();state.items=test;render();document.body.dataset.catalogoTeste='1';return}
  // 2.9.6: com catálogo oficial publicado pelo dono, as fontes padrão/embutidas não voltam (catalogo-oficial.js).
  let oficial=false;try{oficial=await window.lumeCatalogoOficial?.carregar()}catch{}
  if(oficial){limparListaGuardada();render();renderSources();return}
  registerDefaultSources();
  render();
  if(window.desktop.readGithubCatalog&&globalThis.defaultCatalogFeeds){
    setTimeout(()=>syncDefaultSources(false),0);
  }
})();
