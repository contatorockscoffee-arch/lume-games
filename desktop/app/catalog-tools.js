const settingsDialog=$('#settingsDialog');
const metadataDialog=$('#metadataDialog');
const settingsKey='meu-acervo-settings';
let preferences={};
try{preferences=JSON.parse(localStorage.getItem(settingsKey))||{}}catch{}

function savePreferences(){
  localStorage.setItem(settingsKey,JSON.stringify(preferences));
}

// 2.3.0: cache — antes cada busca/filtro/abrir card normalizava milhares de títulos de novo (centenas de ms).
const normalizeCache=new Map(),matchCache=new Map();
function normalizeSearch(value){
  const key=String(value||'');let hit=normalizeCache.get(key);
  if(hit===undefined){if(normalizeCache.size>120000)normalizeCache.clear();hit=key.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR');normalizeCache.set(key,hit)}
  return hit;
}

function matchTitle(value){
  const key=String(value||'');let hit=matchCache.get(key);
  if(hit===undefined){if(matchCache.size>120000)matchCache.clear();hit=normalizeSearch(key).replace(/[^\p{L}\p{N}]+/gu,' ').trim();matchCache.set(key,hit)}
  return hit;
}
const titleCollator=new Intl.Collator('pt-BR',{sensitivity:'base',numeric:true});

function hasMultipart(item){
  return (item.files||[]).some(file=>/\.part\d+\.rar$|\.(?:7z|zip)\.\d{3,}$|\.r\d{2,}$/i.test(file.name));
}

const category=$('#catalogCategory'), order=$('#catalogOrder'), multipart=$('#multipartOnly');
filteredItems=function(){
  const terms=normalizeSearch(state.query).split(/\s+/).filter(Boolean);
  const items=state.items.filter(item=>{
    // 2.8.5: o código achado no nome do arquivo/URL também entra na busca (ex.: buscar "CUSA12345")
    const searchable=normalizeSearch([item.title,item.providerTitle,item.creator,item.serial,
      typeof lumeAgrupamento!=='undefined'?lumeAgrupamento.codigoDoItem(item)?.codigo:''].join(' '));
    return (state.filter==='todos'||(state.filter==='loja'?item.type!=='filmes':item.type===state.filter)) &&
      (!multipart.checked||hasMultipart(item)) && terms.every(word=>searchable.includes(word));
  });
  const compare=(a,b)=>titleCollator.compare(a.title,b.title);
  if(order.value==='az')items.sort(compare);
  if(order.value==='za')items.sort((a,b)=>compare(b,a));
  if(order.value==='size')items.sort((a,b)=>b.totalSize-a.totalSize);
  return items;
};

const renderCatalog=render;
render=function(){
  renderCatalog();
  category.value=state.filter;
  $('#noResults').hidden=!state.items.length||el.grid.childElementCount>0;
  document.body.classList.toggle('has-catalog',state.items.length>0);
  const itemsById=new Map(state.items.map(item=>[item.id,item]));
  for(const card of $$('.media-card',el.grid))ensureCover($('.card-cover',card),itemsById.get(card.dataset.id));
};

function ensureCover(image,item){
  if(!image||!item)return;
  const fallback=()=>retroCover(item.title,item.serial||typeLabel(item.type),0);
  // 2.3.0: capa que não carrega conta como "faltando" para o Sincronizar todas as capas.
  image.addEventListener('error',()=>{item.coverBroken=true;image.src=fallback()},{once:true});
  if(!item.cover||(image.complete&&!image.naturalWidth))image.src=fallback();
}

category.addEventListener('change',()=>{
  state.filter=category.value;
  render();
});
for(const control of [order,multipart])control.addEventListener('change',()=>render());
$('#searchToggle').addEventListener('click',event=>{
  event.stopImmediatePropagation();
  el.search.focus();
},true);

$('#autoExtract').checked=preferences.autoExtract!==false;
$('#gamesKey').value=preferences.gamesKey||'';
function renderDownloadFolder(){
  const node=$('#downloadFolderPath');
  if(node)node.textContent=preferences.downloadDirectory||'Nenhuma pasta definida — será usada a pasta Downloads do Windows.';
}
renderDownloadFolder();
$('#chooseDownloadFolder').onclick=async()=>{
  const folder=await window.desktop.pickDownloadFolder();
  if(!folder)return;
  preferences.downloadDirectory=folder;
  savePreferences();
  renderDownloadFolder();
  showToast('Pasta de download definida.');
};
$('#clearDownloadFolder').onclick=()=>{
  delete preferences.downloadDirectory;
  savePreferences();
  renderDownloadFolder();
  showToast('A pasta Downloads do Windows será usada.');
};
$('#openSettings').onclick=()=>settingsDialog.showModal();
async function refreshArchiveAuth(){try{const state=await window.desktop.archiveAuthStatus();$('#archiveAuthStatus').textContent=state.authenticated?'Sessão do Archive ativa neste computador.':'Sessão do Archive não detectada.'}catch{$('#archiveAuthStatus').textContent='Não foi possível verificar a sessão.'}}
async function entrarNoArchive(){
  await window.desktop.archiveLogin();
  await refreshArchiveAuth();
  // fechou a janela sem entrar: nada a sincronizar nem a retomar
  if(!(await window.desktop.archiveAuthStatus().catch(()=>null))?.authenticated)return false;
  document.dispatchEvent(new CustomEvent('lume-archive-login'));
  retomarDepoisDoLogin();
  try{
    const result=await window.desktop.archiveSyncSession?.();
    if(result?.authenticated)$('#archiveAuthStatus').textContent='Sessão do Archive ativa e sincronizada com a conta Lume.';
  }catch(error){
    // O login local continua válido; se a conta Lume ainda não estiver conectada,
    // o cloud-ui repetirá a sincronização assim que ela for conectada.
    if(error)$('#archiveAuthStatus').textContent='Sessão ativa neste PC; conecte a conta Lume para sincronizar com o PS4.';
  }
  return true;
}
$('#archiveLogin').onclick=entrarNoArchive;
$('#archiveLogout').onclick=async()=>{await window.desktop.archiveLogout();refreshArchiveAuth()};
settingsDialog.addEventListener('focusin',refreshArchiveAuth);   // Configurações é uma página: o evento 'open' nunca acontecia
refreshArchiveAuth();
settingsDialog.addEventListener('close',()=>{
  const previousKey=preferences.gamesKey;
  preferences.autoExtract=$('#autoExtract').checked;
  preferences.gamesKey=$('#gamesKey').value.trim();
  renderDownloadFolder();
  savePreferences();
  if(previousKey!==preferences.gamesKey)refreshMetadata();
});

async function refreshDownloadOption(item,file){
  if(!item||!file||typeof synchronizeSource!=='function')return {item,file};
  const source=sources?.get?.(item.sourceId);
  if(!source)return {item,file};
  try{
    await synchronizeSource(item.sourceId,source.type||'auto',{deferRender:true});
    const candidates=state.items.filter(candidate=>
      sourceId(candidate)===item.sourceId &&
      ((item.serial&&candidate.serial===item.serial)||
       String(candidate.title||'').toLowerCase()===String(item.title||'').toLowerCase()));
    const fresh=candidates[0];
    if(!fresh)return {item,file};
    const freshFile=(fresh.files||[]).find(candidate=>candidate.name===file.name)||
      (fresh.files||[]).find(candidate=>candidate.url===file.url)||
      (fresh.files||[])[0];
    return freshFile?{item:fresh,file:freshFile}:{item,file};
  }catch{
    return {item,file};
  }
}
const downloadOne=downloadDesktop;
downloadDesktop=async function(item,file){
  // 2.9.7: a caixa "Extrair ao terminar o download" do painel (compactados-ui.js) decide; sem ela, a preferência.
  // Lido antes de qualquer await: o painel fecha logo depois do clique.
  // Sem o compactados-ui.js não extrai nada: extrair é só da Loja de compactados (ROM e PKG ficam como vieram).
  const extrair=typeof window.lumeDeveExtrair==='function'?window.lumeDeveExtrair(item,file):false;
  // Torrent não passa pelo download direto: o motor de torrent extrai quando terminar.
  if(/^magnet:\?/i.test(String(file?.url||'')))return downloadOne(item,file,{extrair});
  let names;
  try{
    if(extrair)names=archiveVolumes(item.files,file);
  }catch(error){showToast(error.message);return}
  if(!names)return downloadOne(item,file);
  if(!await allowRepeatDownload(item))return;
  if(!startTransfer('Baixando e extraindo '+item.title,undefined,{item,file}))return;
  try{
    const urls=item.sourceId?names.map(name=>fileUrl(item,item.files.find(file=>file.name===name))):undefined;
    const result=await window.desktop.downloadExtract(item.archiveId||item.id,names,urls,{directory:preferences.downloadDirectory});
    if(result.canceled){cancelTransfer();return}
    showExtractedResult(result.path,item);
    recordLocalCopy(item,file,result);
  }catch(error){failTransfer(error)}
};

const extractedActions=$('#extractedActions');
let extractedPath='';
let extractedItem=null;
function showExtractedResult(path,item=null){
  extractedPath=path;
  extractedItem=item;
  finishTransfer('Extração concluída. Arquivos salvos em '+path);
  extractedActions.hidden=false;
}

$('#sendExtracted').onclick=async()=>{
  const config=loadFtp();
  if(!config.host){
    populateFtp();
    ftpDialog.showModal();
    setFtpStatus('Configure o endereço do PS4 e salve. Depois selecione Enviar ao PS4.',false);
    return;
  }
  if(!startTransfer('Enviar arquivos extraídos','Escolha arquivos dentro da pasta extraída.',{item:extractedItem,local:true}))return;
  try{
    const result=await window.desktop.sendExtracted(config);
    if(result.canceled){
      cancelTransfer();
      $('#transferCard').hidden=false;
      $('#transferTitle').textContent='Arquivos extraídos';
      $('#transferPhase').textContent=extractedPath;
      setTransferProgress(100,'','Extração concluída');
    }else{
      finishTransfer(result.count+' arquivo(s) enviado(s) a '+result.remotePath+'.');
    }
  }catch(error){failTransfer(error)}
  finally{
    extractedActions.hidden=false;
    renderDownloadHistory();
  }
};

const showItemDetails=openDetails;
const officialPsnes={
  name:'IV0001-PSNE00001_00-PSNE000016070000.pkg',
  url:'https://github.com/Cpasjuste/pemu/releases/download/v6.7.1/IV0001-PSNE00001_00-PSNE000016070000.pkg',
  size:42598400,format:'PKG',source:'official'
};
function officialPackage(item){
  return String(item.serial).toUpperCase()==='PSNE00001'?officialPsnes:null;
}
function officialDownloadButton(item,mode){
  const file=officialPackage(item);
  const button=document.createElement('button');
  button.type='button';
  button.className=mode==='ps4'?'ps4-button focusable':'ghost-button focusable';
  button.textContent=mode==='ps4'?'Enviar versão oficial 6.7.1 ao PS4':'Baixar versão oficial 6.7.1';
  button.onclick=()=>{
    if(el.detailsDialog.open)el.detailsDialog.close();
    if(mode==='ps4')sendDesktop(item,file);
    else downloadDesktop(item,file);
  };
  return button;
}
function offerOfficialDownload(item,file,error,mode){
  const alternative=officialPackage(item);
  if(!alternative||file.url===alternative.url||!/HTTP (?:403|404|410)\b/.test(error.message))return;
  const target=$('#downloadRecovery');
  target.replaceChildren(officialDownloadButton(item,mode));
  target.hidden=false;
}

openDetails=function(id){
  showItemDetails(id);
  const item=state.items.find(candidate=>candidate.id===id);
  if(!item)return;
  ensureCover($('.details-cover',el.details),item);
  if(item.type!=='jogos')return;
  const actions=$('.details-actions',el.details);
  if(officialPackage(item))actions.append(officialDownloadButton(item,'pc'),officialDownloadButton(item,'ps4'));
  const button=document.createElement('button');
  button.className='ghost-button focusable owner-only';
  button.textContent='Buscar capa e dados';
  button.onclick=()=>{
    el.detailsDialog.close();
    $('#gameQuery').value=item.title;
    $('#metadataResults').replaceChildren();
    metadataDialog.showModal();
    lookupMetadata(item);
  };
  actions.append(button);
  if(item.providerSource){
    const source=document.createElement('button');
    source.className='ghost-button focusable';
    source.textContent=/playstation\.com/i.test(item.providerSource)?'Fonte da capa · PlayStation Store':'Fonte da capa · Wikipédia';
    source.onclick=()=>window.desktop.openExternal(item.providerSource);
    actions.append(source);
  }
};

function applyGameMetadata(item,game,manual=false){
  if(game.cover&&(manual||!item.catalogCover))item.cover=game.cover;
  if(game.description&&(!game.sourceUrl||!item.description||item.virtual))item.description=game.description;
  if(game.date)item.date=game.date.slice(0,4);
  item.providerId=game.id;
  item.providerTitle=game.title;
  item.providerSource=game.sourceUrl||'';
}

function lookup(item,title,key){
  return window.desktop.lookupGame(key||'',title,Boolean(item.serial?.startsWith('CUSA')),item.serial||'');
}

function retryTime(retryAt){
  return new Date(retryAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
}

function metadataError(error){
  return error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
}

let lookupRevision=0;
async function lookupMetadata(item){
  if(!window.lumeOwner?.enabled)return;       // 2.9.0: só a conta dona busca capa/dados
  const revision=++lookupRevision;
  const results=$('#metadataResults'),status=$('#metadataStatus');
  results.replaceChildren();
  status.textContent='Buscando capas e dados…';
  $('#metadataSearch').onsubmit=event=>{event.preventDefault();lookupMetadata(item)};
  try{
    const matches=await lookup(item,$('#gameQuery').value.trim(),preferences.gamesKey);
    if(revision!==lookupRevision||!metadataDialog.open)return;
    if(matches.retryAt){
      status.textContent='A Wikipédia limitou as consultas. Tente de novo a partir de '+retryTime(matches.retryAt)+'.';
      return;
    }
    status.textContent=matches.length?'Escolha o item e a plataforma.':'Nenhum item encontrado. Tente outro nome.';
    for(const game of matches){
      const row=document.createElement('button');
      row.type='button';
      row.className='ghost-button metadata-result';
      if(game.cover){
        const cover=document.createElement('img');
        cover.src=game.cover;
        cover.alt='';
        row.append(cover);
      }
      row.append(document.createTextNode([game.title,game.platform,game.date.slice(0,4)].filter(Boolean).join(' · ')));
      row.onclick=()=>{
        applyGameMetadata(item,game,true);
        saveItems();
        render();
        metadataDialog.close();
        openDetails(item.id);
      };
      results.append(row);
    }
  }catch(error){
    if(revision===lookupRevision)status.textContent=metadataError(error);
  }
}
$('#closeMetadata').onclick=()=>metadataDialog.close();
let metadataRunning=false,metadataStop=false;
const attempted=new Map();
async function refreshMetadata(manual=false){
  if(!window.lumeOwner?.enabled)return;       // 2.9.0: sem busca automática de capas para quem não é dono
  const button=$('#bulkMetadata'),status=$('#settingsStatus');
  const key=(manual?$('#gamesKey').value:preferences.gamesKey||'').trim();
  const source=key||'wiki';
  if(metadataRunning)return;
  metadataRunning=true;
  let updated=0,checked=0,resumed=false;
  // 2.3.0: o botão fica livre: clicar nele para esta busca automática e começa a "Sincronizar todas as capas".
  try{
    if(manual)attempted.clear();else await window.lumeLoja?.pronto?.();
    while(!metadataStop){
      const item=state.items.find(game=>game.type==='jogos'&&!game.catalogCover&&
        (!game.providerId||!game.cover||game.cover.startsWith('data:'))&&
        (manual||!(game.coverCheckedUntil>Date.now())&&!window.lumeLoja?.temCapa?.(game))&&   // 2.9.10: com capa, não pergunta de novo a cada abertura
        attempted.get(game.id)!==source);
      if(!item)break;
      status.textContent='Buscando capas e descrições… '+checked+' consultados.';
      const matches=await lookup(item,item.title,key);
      if(matches.retryAt){
        const delay=Math.max(0,matches.retryAt-Date.now());
        const prefix=updated+' capas atualizadas. A Wikipédia limitou as consultas. ';
        if(resumed||delay>15*60*1000){
          status.textContent=prefix+'Você pode retomar a partir de '+retryTime(matches.retryAt)+'.';
          return;
        }
        status.textContent=prefix+'A busca retoma às '+retryTime(matches.retryAt)+'.';
        resumed=true;
        await new Promise(resolve=>setTimeout(resolve,delay+250));
        continue;
      }
      attempted.set(item.id,source);
      checked++;
      const exact=matches.filter(game=>matchTitle(game.title)===matchTitle(item.title)&&game.cover);
      if(!state.items.includes(item))continue;
      if(exact.length!==1){
        item.coverCheckedUntil=Date.now()+24*60*60*1000;
        saveItems();
        continue;
      }
      applyGameMetadata(item,exact[0]);
      saveItems();
      updated++;
    }
    status.textContent=updated+' atualizados. '+(checked-updated)+' sem correspondência única.';
  }catch(error){status.textContent=updated+' atualizados. '+metadataError(error)}
  finally{metadataRunning=false;button.disabled=false;render()}
}
// ---------------------------------------------------------------- 2.3.0: Sincronizar todas as capas
// Confere a lista inteira e preenche só as capas que faltam (sem capa, capa provisória ou capa que não carrega).
// Fonte principal: PlayStation Store pelo código CUSA (resposta da Sony para esse código = aceita direto).
// Sem CUSA: Wikipédia/TheGamesDB, aceitando só quando o nome bate exatamente (regra antiga).
const coverMissing=item=>item.type==='jogos'&&(!item.cover||String(item.cover).startsWith('data:')||item.coverBroken);
function coverStats(){
  const games=state.items.filter(item=>item.type==='jogos');
  const missing=games.filter(coverMissing).length;
  const node=$('#coverStats');
  if(node)node.innerHTML=games.length?'<b>'+games.length.toLocaleString('pt-BR')+'</b> jogos · <b>'+(games.length-missing).toLocaleString('pt-BR')+'</b> com capa · <b class="'+(missing?'warn':'ok')+'">'+missing.toLocaleString('pt-BR')+'</b> sem capa':'Nenhum jogo na lista ainda.';
  return {total:games.length,missing};
}
let coverRun=null;
async function syncAllCovers(){
  if(coverRun||!window.lumeOwner?.enabled)return;
  const button=$('#bulkMetadata'),stop=$('#stopCovers'),status=$('#settingsStatus'),track=$('#coverTrack'),bar=$('#coverBar');
  // a busca automática em segundo plano para e esta assume
  if(metadataRunning){metadataStop=true;status.textContent='Parando a busca automática…';while(metadataRunning)await new Promise(r=>setTimeout(r,150))}
  metadataStop=false;
  const key=($('#gamesKey').value||preferences.gamesKey||'').trim();
  const queue=state.items.filter(coverMissing);
  const run=coverRun={cancel:false,done:0,found:0,none:0,total:queue.length};
  button.disabled=true;stop.hidden=false;track.hidden=!queue.length;bar.style.width='0%';
  const paint=()=>{bar.style.width=(run.total?Math.round(run.done/run.total*100):100)+'%';status.textContent='Conferindo capas… '+run.done+' de '+run.total+' · '+run.found+' novas';};
  let wikiPausedUntil=0,lastRender=Date.now();
  async function work(){
    while(!run.cancel&&queue.length){
      const item=queue.shift();
      const serial=String(item.serial||'').toUpperCase();
      const cusa=/^CUSA\d{5}$/.test(serial);
      try{
        if(!cusa&&!key&&Date.now()<wikiPausedUntil){run.none++;continue}
        const matches=await lookup(item,item.title,key);
        if(matches.retryAt){wikiPausedUntil=matches.retryAt;run.none++;continue}
        const official=cusa?matches.find(game=>game.id==='sony:'+serial&&game.cover):null;
        const exact=matches.filter(game=>matchTitle(game.title)===matchTitle(item.title)&&game.cover);
        const pick=official||(exact.length===1?exact[0]:null);
        if(pick&&state.items.includes(item)){applyGameMetadata(item,pick,true);item.coverBroken=false;item.coverCheckedUntil=0;run.found++;saveItems()}
        else{item.coverCheckedUntil=Date.now()+24*60*60*1000;run.none++}
      }catch{run.none++}
      finally{run.done++;paint();if(Date.now()-lastRender>4000&&run.found){lastRender=Date.now();render()}}
    }
  }
  paint();
  try{await Promise.all(Array.from({length:Math.min(4,queue.length||1)},work))}
  finally{
    coverRun=null;button.disabled=false;stop.hidden=true;track.hidden=true;
    render();const after=coverStats();
    status.textContent=(run.cancel?'Parado. ':'Pronto. ')+run.found+' capa(s) nova(s)'+(run.none?' · '+run.none+' sem capa encontrada':'')+(after.missing?' · ainda faltam '+after.missing+'.':' · nenhuma capa faltando.');
  }
}
// 2.9.4: o texto antigo dizia que este app busca capas na Store/Wikipédia, mas desde a 2.9.0 só o modo dono busca;
// os outros usam o pacote de capas que vem no app, e o botão não fazia nada. Agora o texto e o botão seguem o modo dono.
function textoCapasConfig(dono){
  const intro=$('#coversIntro'),botao=$('#bulkMetadata'),chave=$('#gamesKey')?.closest('label'),stats=$('#coverStats');
  if(intro)intro.innerHTML=dono
    ?'<strong>Modo dono.</strong> Em <strong>Capas</strong> o Lume busca em camadas: PlayStation Store pelo código CUSA, depois libretro-thumbnails, depois Wikipédia; sem nada, gera uma capa. Você também escolhe à mão. O pacote que vai no desktop e no PS4 é refeito pelo workflow <em>Capas - atualizar pacote</em> no GitHub (toda segunda ou na hora).'
    :'As capas vêm prontas no <strong>pacote de capas do Lume</strong>, que é atualizado junto com o app. Este PC não busca capas na internet.';
  if(botao){botao.textContent='Abrir Capas (modo dono)';botao.hidden=!dono}
  if(chave)chave.hidden=!dono;
  if(stats)stats.hidden=!dono;
}
textoCapasConfig(false);
window.lumeCapasTexto=textoCapasConfig;
$('#bulkMetadata').onclick=()=>{if(window.lumeOwner?.enabled)window.lumeOwner.open()};
$('#stopCovers').onclick=()=>{if(coverRun)coverRun.cancel=true};
window.lumeCovers={sync:syncAllCovers,stats:coverStats,get running(){return Boolean(coverRun)}};
el.form.addEventListener('submit',()=>{
  if(!el.importButton.disabled)return;
  el.importDialog.addEventListener('close',()=>refreshMetadata(),{once:true});
});

render();
refreshMetadata();
