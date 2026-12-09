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

const multipart=$('#multipartOnly');
filteredItems=function(){
  const terms=normalizeSearch(state.query).split(/\s+/).filter(Boolean);
  const items=state.items.filter(item=>{
    // 2.8.5: o código achado no nome do arquivo/URL também entra na busca (ex.: buscar "CUSA12345")
    const searchable=normalizeSearch([item.title,item.providerTitle,item.creator,item.serial,
      typeof lumeAgrupamento!=='undefined'?lumeAgrupamento.codigoDoItem(item)?.codigo:''].join(' '));
    return (state.filter==='todos'||(state.filter==='loja'?item.type!=='filmes':item.type===state.filter)) &&
      (!multipart.checked||hasMultipart(item)) && terms.every(word=>searchable.includes(word));
  });
  return items;                                      // a ordem é da Loja (shell.js)
};

const renderCatalog=render;
render=function(){
  renderCatalog();
  $('#noResults').hidden=!state.items.length||el.grid.childElementCount>0;
  document.body.classList.toggle('has-catalog',state.items.length>0);
  const itemsById=new Map(state.items.map(item=>[item.id,item]));
  for(const card of $$('.media-card',el.grid))ensureCover($('.card-cover',card),itemsById.get(card.dataset.id));
};

function ensureCover(image,item){
  if(!image||!item)return;
  const fallback=()=>retroCover(item.title,item.serial||typeLabel(item.type),0);
  // 2.3.0: capa que não carrega conta como "faltando" para o Sincronizar todas as capas.
  image.addEventListener('error',()=>{if(state.items.includes(item))lumeAcervo.quebrou(item);image.src=fallback()},{once:true});
  if(!item.cover||(image.complete&&!image.naturalWidth))image.src=fallback();
}

multipart.addEventListener('change',()=>render());

$('#autoExtract').checked=preferences.autoExtract!==false;
$('#gamesKey').value=preferences.gamesKey||'';
function renderDownloadFolder(){
  const node=$('#downloadFolderPath');
  if(node)node.textContent=preferences.downloadDirectory||'Pasta padrão do Lume';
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
  showToast('Os downloads voltam para a pasta padrão.');
};
async function refreshArchiveAuth(){try{const state=await window.desktop.archiveAuthStatus();$('#archiveAuthStatus').textContent=state.authenticated?'Conectado ao Internet Archive.':'Você ainda não entrou no Internet Archive.'}catch{$('#archiveAuthStatus').textContent='Não foi possível verificar a sessão.'}}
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
refreshArchiveAuth();
// Os dois valem na hora em que mudam (antes só ao fechar uma janela que não abre mais, e nunca eram guardados).
$('#autoExtract').addEventListener('change',event=>{preferences.autoExtract=event.target.checked;savePreferences()});
$('#gamesKey').addEventListener('change',event=>{
  const chave=event.target.value.trim();if(chave===(preferences.gamesKey||''))return;
  preferences.gamesKey=chave;savePreferences();
});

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
  if(!startTransfer(item.title,'Preparando para baixar e extrair…',{item,file}))return;
  try{
    const urls=item.sourceId?names.map(name=>fileUrl(item,item.files.find(file=>file.name===name))):undefined;
    const result=await window.desktop.downloadExtract(item.archiveId||item.id,names,urls,{directory:preferences.downloadDirectory});
    if(result.canceled){cancelTransfer();return}
    showExtractedResult(result.path,item);
    recordLocalCopy(item,file,result);
  }catch(error){failTransfer(error)}
};

let extractedItem=null;
function showExtractedResult(path,item=null){
  extractedItem=item;
  finishTransfer('Pronto. Extraído em '+path);
  if(envio)envio.enviarExtraidos=enviarExtraidos;
  renderDesktopQueue();
}
async function enviarExtraidos(){
  const config=loadFtp();
  if(!config.host){window.lumeNav.show('ftp');showToast('Informe o IP do PS4 e clique em Conectar. Depois volte em Downloads e envie.');return}
  const antes=envio;
  if(!startTransfer(extractedItem?.title||'Arquivos extraídos','Escolha os arquivos da pasta extraída',{item:extractedItem,local:true,refazer:enviarExtraidos}))return;
  try{
    const result=await window.desktop.sendExtracted(config);
    if(result.canceled){cancelTransfer();envio=antes;renderDesktopQueue()}
    else{finishTransfer(result.count+(result.count===1?' arquivo enviado a ':' arquivos enviados a ')+result.remotePath);if(envio)envio.enviarExtraidos=enviarExtraidos;renderDesktopQueue()}
  }catch(error){failTransfer(error)}
}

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
  if(envio)envio.oficial=[mode==='ps4'?'Enviar a versão oficial':'Baixar a versão oficial',()=>mode==='ps4'?sendDesktop(item,alternative):downloadDesktop(item,alternative)];
  renderDesktopQueue();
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
    $('#gameQuery').value=window.lumeLoja?.cleanName(item.title)||item.title;   // 3.1.1: só o nome do jogo, não o do arquivo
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

// Dados escolhidos à mão em "Buscar capa e dados". A capa vai por lumeAcervo.escolherCapa.
function applyGameMetadata(item,game){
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
        cover.src=capaLocal(game.cover);
        cover.alt='';
        row.append(cover);
      }
      row.append(document.createTextNode([game.title,game.platform,game.date.slice(0,4)].filter(Boolean).join(' · ')));
      row.onclick=async()=>{
        applyGameMetadata(item,game);
        saveItems();
        if(game.cover){status.textContent='Guardando a capa…';try{await lumeAcervo.escolherCapa(membrosDoGrupo(item),{url:game.cover})}catch(error){status.textContent=metadataError(error);return}}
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
// ---------------------------------------------------------------- contagem de capas
// Quem procura capa é um lugar só: a janela Capas (owner-capas.js e owner-covers.js).
const coverMissing=item=>item.type==='jogos'&&(!item.cover||String(item.cover).startsWith('data:')||item.coverBroken);
function coverStats(){
  const games=state.items.filter(item=>item.type==='jogos');
  const missing=games.filter(coverMissing).length;
  const node=$('#coverStats');
  if(node)node.innerHTML=games.length?'<b>'+games.length.toLocaleString('pt-BR')+'</b> jogos · <b>'+(games.length-missing).toLocaleString('pt-BR')+'</b> com capa · <b class="'+(missing?'warn':'ok')+'">'+missing.toLocaleString('pt-BR')+'</b> sem capa':'Nenhum jogo na lista ainda.';
  return {total:games.length,missing};
}
// 2.9.4: o texto antigo dizia que este app busca capas na Store/Wikipédia, mas desde a 2.9.0 só o modo dono busca;
// os outros usam o pacote de capas que vem no app, e o botão não fazia nada. Agora o texto e o botão seguem o modo dono.
function textoCapasConfig(dono){
  const intro=$('#coversIntro'),botao=$('#bulkMetadata'),chave=$('#gamesKey')?.closest('label'),stats=$('#coverStats');
  if(intro)intro.innerHTML=dono
    ?'<strong>Modo dono.</strong> Em <strong>Capas</strong> o Lume busca em camadas: PlayStation Store pelo código CUSA, depois libretro-thumbnails, depois IGDB, SteamGridDB e ScreenScraper (só as que tiverem conta preenchida abaixo), depois Wikipédia; sem nada, gera uma capa. Você também escolhe à mão. O pacote que vai no desktop e no PS4 é refeito pelo workflow <em>Capas - atualizar pacote</em> no GitHub (toda segunda ou na hora).'
    :'As capas vêm prontas no <strong>pacote de capas do Lume</strong>, que é atualizado junto com o app. Este PC não busca capas na internet.';
  if(botao)botao.hidden=!dono;
  if(chave)chave.hidden=!dono;
  if(stats)stats.hidden=!dono;
  if(dono)contasCapaEstado();
}
// 3.1.3: contas das fontes extras (IGDB, SteamGridDB, ScreenScraper). O app nunca devolve o valor guardado, só se está preenchido.
const NOMES_FONTE={igdb:'IGDB',steamgriddb:'SteamGridDB',screenscraper:'ScreenScraper'};
function pintarContasCapa(e){
  if(!e||!e.campos)return;
  for(const input of document.querySelectorAll('#contasCapa input[data-campo]')){input.value='';input.placeholder=e.campos[input.dataset.campo]?'guardado (digite para trocar)':''}
  const n=$('#contasCapaEstado');
  if(n)n.textContent=e.ativas?.length?'Em uso: '+e.ativas.map(f=>NOMES_FONTE[f]||f).join(', ')+'.':'Nenhuma fonte extra em uso.';
}
async function contasCapaEstado(novos,opts){
  if(!window.desktop.ownerContasCapa)return;
  try{pintarContasCapa(await window.desktop.ownerContasCapa(novos,opts))}catch{}
}
for(const input of document.querySelectorAll('#contasCapa input[data-campo]'))input.addEventListener('change',event=>{
  const valor=event.target.value.trim();if(!valor)return;
  contasCapaEstado({[event.target.dataset.campo]:valor});
});
// Botão de cada fonte: abre no navegador a página onde se pega a chave (os sites não têm login para outros programas).
for(const b of document.querySelectorAll('#contasCapa [data-site]'))b.addEventListener('click',()=>window.desktop.openExternal?.(b.dataset.site));
$('#contasCapaApagar')?.addEventListener('click',()=>contasCapaEstado(null,{apagar:true}));
textoCapasConfig(false);
window.lumeCapasTexto=textoCapasConfig;
$('#bulkMetadata').onclick=()=>{if(window.lumeOwner?.enabled)window.lumeOwner.open()};
window.lumeCovers={stats:coverStats};

render();
