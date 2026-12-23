const state={items:lumeAcervo.itens(),filter:'loja',query:'',selected:null};
const CARD_SIZE_KEY='lume-card-size-v1';
const $=(s,r=document)=>r.querySelector(s);const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const el={grid:$('#grid'),empty:$('#emptyState'),count:$('#itemCount'),importDialog:$('#importDialog'),detailsDialog:$('#detailsDialog'),details:$('#detailsContent'),form:$('#importForm'),input:$('#archiveInput'),status:$('#importStatus'),importButton:$('#importButton'),search:$('#searchInput'),searchBox:$('#searchBox'),toast:$('#toast')};
// 2.2.0: "Conectar PS4" abre a aba Remote Play dentro do Lume (nav.js + rp-page.js); não abre mais o chiaki-ng por fora.
function setupCardDensity(){const input=$('#cardSize');if(!input)return;const saved=Number(localStorage.getItem(CARD_SIZE_KEY));const value=Number.isFinite(saved)?Math.max(160,Math.min(300,saved)):205;const apply=()=>{document.documentElement.style.setProperty('--card-min',`${input.value}px`);const output=$('#cardSizeValue');if(output){output.value=`${input.value}px`;output.textContent=`${input.value}px`}localStorage.setItem(CARD_SIZE_KEY,input.value)};input.value=String(value);apply();input.addEventListener('input',apply)}

// grava em arquivo, juntando gravações seguidas (acervo-tela.js)
function saveItems(){lumeAcervo.mudou()}
function escapeHtml(v=''){return String(v).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}
// DOMParser: o documento fica parado, nada do texto de terceiros roda nem carrega (innerHTML rodaria <img onerror>).
function stripHtml(v=''){return new DOMParser().parseFromString(String(v??''),'text/html').body.textContent||''}
function asArray(v){return Array.isArray(v)?v:v?[v]:[]}
function formatBytes(n){n=Number(n)||0;if(!n)return '—';const u=['B','KB','MB','GB','TB'];const i=Math.min(Math.floor(Math.log(n)/Math.log(1024)),4);return `${(n/1024**i).toFixed(i>1?1:0).replace('.',',')} ${u[i]}`}
function parseIdentifier(value){
  const input=value.trim();
  try{
    if(/^[\w.-]+$/.test(input)&&!['.','..'].includes(input))return input;
    const url=new URL(/^https?:\/\//i.test(input)?input:'https://'+input);
    if(!['archive.org','www.archive.org'].includes(url.hostname))return '';
    const [,kind,encoded]=url.pathname.split('/');
    const id=decodeURIComponent(encoded||'');
    return ['details','download','metadata'].includes(kind)&&/^[\w.-]+$/.test(id)&&!['.','..'].includes(id)?id:'';
  }catch{return ''}
}
function inferType(meta,override){if(override!=='auto')return override;const mediatype=String(meta.mediatype||'').toLowerCase();const subjects=asArray(meta.subject).join(' ').toLowerCase();if(mediatype==='movies'||/movie|film|cinema|video/.test(subjects))return 'filmes';return 'jogos'}
// 3.1.2: o card mostra só o nome do jogo ("Jogo - [US] [1.04].pkg" -> "Jogo"); homebrew e emulador ficam como vêm. Os detalhes mostram o nome inteiro.
function nomeDoCard(i){try{const d=window.lumeLoja?.describe(i);if(d&&d.tipoKey&&d.tipoKey!=="hb"&&d.name)return d.name}catch{}return i.title}
function typeLabel(t){return({jogos:'HOMEBREW',filmes:'FILME'})[t]||'ITEM'}
function safeDownloadUrl(id,name){return `https://archive.org/download/${encodeURIComponent(id)}/${name.split('/').map(encodeURIComponent).join('/')}`}
function relevantFiles(files=[]){return files.filter(f=>f.name&&!f.name.startsWith('__')&&!/(_meta\.xml|_files\.xml|_reviews\.xml|_archive\.torrent|_itemimage\.png)$/i.test(f.name)&&!/^(metadata|itemimage|reviews|torrent)$/i.test(String(f.format||''))).map(f=>({name:f.name,size:Number(f.size)||0,format:f.format||'',source:f.source||''})).sort((a,b)=>(b.source==='original')-(a.source==='original')||b.size-a.size)}

function hashText(value){let h=2166136261;for(const c of value){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return Math.abs(h)}
// 2.9.10: capa da internet passa pelo cofre do PC (capas-guardadas.js): baixa uma vez e fica
// (a escolhida pela pessoa, /conta/capa/…, também)
function capaLocal(u){return /^(?:https:\/\/|\/(?:conta|catalog)\/capa\/)/i.test(u||'')?'lume-capa://c/?u='+encodeURIComponent(u).replace(/'/g,'%27'):u||''}
// Capa de um card: leva também a chave do jogo, para usar a do pacote ou a já guardada antes de pedir à internet. A escolhida vale por ela mesma.
const capaPropria=item=>Boolean(item.capaEscolhida)||/\/catalog\/capa\//.test(item.cover||'');
function capaDoItem(item){
  const u=capaLocal(item.cover);if(!u.startsWith('lume-capa:')||capaPropria(item))return u;
  if(!window.lumeLoja)return '';                                            // a página ainda está abrindo: sem a chave, pediria à toa
  const k=window.lumeLoja.describe(item).specKey;return k?u+'&k='+encodeURIComponent(k):u;
}
// Capa desenhada pelo Lume para quem não tem foto (cores em tema.js).
const retroCover=(title,serial)=>window.lumeTema.capa(title,serial||'');
function splitPs4Bundle(identifier,metadata,files){
  const groups=new Map();
  for(const file of files){
    const match=file.name.match(/^(.*?)\s*\[(CUSA\d{5})\]\s*\[([^\]]+)\](?:\s*\[\+?(\d+)\s+DLC\])?/i);
    if(!match)continue;
    const [,name,code,release,extra]=match;
    const serial=code.toUpperCase(),version=release.trim(),dlc=Number(extra||0);
    const key=[serial,version,dlc].join(':');
    if(!groups.has(key))groups.set(key,{title:name.trim(),serial,version,dlc,files:[]});
    groups.get(key).files.push(file);
  }
  if(!groups.size)return null;
  const items=[...groups].map(([key,game],index)=>({
    ...game,id:identifier+'::'+key,archiveId:identifier,virtual:true,
    creator:game.serial+' · v'+game.version,date:'',
    description:'Versão '+game.version+' para PlayStation 4.',
    type:'jogos',cover:retroCover(game.title,game.serial,index),
    detailsUrl:'https://archive.org/details/'+encodeURIComponent(identifier),
    totalSize:game.files.reduce((sum,file)=>sum+file.size,0),
    formats:[...new Set(game.files.map(file=>file.format).filter(Boolean))],addedAt:Date.now()+index
  }));
  return {kind:'bundle',archiveId:identifier,title:asArray(metadata.title)[0]||identifier,items};
}

async function fetchArchiveItem(identifier,typeOverride){const response=await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`,{signal:AbortSignal.timeout(20000)});if(!response.ok)throw new Error('Não consegui encontrar esse item no Internet Archive.');const data=await response.json();if(!data.metadata||!data.metadata.identifier)throw new Error('O item não possui metadados públicos disponíveis.');const m=data.metadata;const files=relevantFiles(data.files);const bundle=splitPs4Bundle(identifier,m,files);if(bundle)return bundle;const title=asArray(m.title)[0]||identifier;const creator=asArray(m.creator).join(', ')||'Autor não informado';const date=String(asArray(m.date)[0]||asArray(m.publicdate)[0]||'').slice(0,4);return{id:identifier,title,creator,date,platformHints:m.platform||m.system,platformTags:[...asArray(m.collection),...asArray(m.subject)],description:stripHtml(asArray(m.description)[0]||'Sem descrição disponível.'),type:inferType(m,typeOverride),cover:`https://archive.org/services/img/${encodeURIComponent(identifier)}`,detailsUrl:`https://archive.org/details/${encodeURIComponent(identifier)}`,files,totalSize:files.reduce((a,f)=>a+f.size,0),formats:[...new Set(files.map(f=>f.format).filter(Boolean))],addedAt:Date.now()}}

function filteredItems(){return state.items.filter(i=>(state.filter==='todos'||(state.filter==='loja'?i.type!=='filmes':i.type===state.filter))&&(!state.query||`${i.title} ${i.creator}`.toLowerCase().includes(state.query)))}
const catalogPageSize=150;
let catalogPage=0,previousCatalogView='';
function render(){
  const items=filteredItems();
  const view=JSON.stringify([state.filter,state.query,...['catalogSourceFilter','catalogPlatform','catalogContent',
    'catalogTarget'].map(id=>$('#'+id)?.value),$('#multipartOnly')?.checked]);
  if(view!==previousCatalogView){catalogPage=0;previousCatalogView=view}
  const pages=Math.max(1,Math.ceil(items.length/catalogPageSize));
  catalogPage=Math.min(catalogPage,pages-1);
  const offset=catalogPage*catalogPageSize;
  const visible=items.slice(offset,offset+catalogPageSize);
  el.empty.hidden=state.items.length>0;
  el.grid.hidden=state.items.length===0;
  el.count.textContent=items.length+(items.length===1?' item':' itens');
  el.grid.innerHTML=visible.map(i=>`<button class="media-card focusable" data-id="${escapeHtml(i.id)}" aria-label="Abrir ${escapeHtml(i.title)}"><img class="card-cover" src="${escapeHtml(capaDoItem(i))}" alt="" loading="lazy" decoding="async"><span class="card-gradient"></span><span class="card-type">${typeLabel(i.type)}</span><span class="card-info"><h3>${escapeHtml(nomeDoCard(i))}</h3><p>${escapeHtml([i.creator,i.date].filter(Boolean).join(' · '))}</p></span></button>`).join('');
  $('#catalogPages').hidden=pages<=1;
  $('#catalogPageLabel').textContent=(offset+1)+'–'+(offset+visible.length)+' de '+items.length;
  $('#catalogPrevious').disabled=catalogPage===0;
  $('#catalogNext').disabled=catalogPage+1>=pages;
}
el.grid.addEventListener('click',event=>{
  const card=event.target.closest('.media-card');
  if(card)openDetails(card.dataset.id);
});
for(const [id,step] of [['catalogPrevious',-1],['catalogNext',1]]){
  $('#'+id).onclick=()=>{
    catalogPage+=step;
    render();
    $('#library').scrollIntoView?.({block:'start'});
  };
}

// Modo emulação: a grade da Loja sai da tela; pedidos de desenhar esperam a volta.
window.lumeEmulacao.peca({solta(){el.grid.replaceChildren()},volta(){window.render()}});
function openImport(){if(!lumeAcervo.podeMudar())return;el.status.textContent='';el.importDialog.showModal();setTimeout(()=>el.input.focus(),50)}
function closeDialog(dialog){dialog.close()}
// Aviso curto. Com erro=true fica vermelho, dura mais e toca o som de erro. Aparece por cima até de janela aberta.
function showToast(message,erro=false){
  el.toast.textContent=message;el.toast.classList.toggle('erro',Boolean(erro));window.lumeDialogo.porCima(el.toast);
  void el.toast.offsetWidth;el.toast.classList.add('show');if(erro)window.lumeSom?.toca('erro');
  clearTimeout(showToast.t);showToast.t=setTimeout(()=>{el.toast.classList.remove('show');showToast.t=setTimeout(()=>window.lumeDialogo.guarda(el.toast),220)},erro?5000:2600);
}
function compactDescription(value){
  const text=stripHtml(value).replace(/\s+/g,' ').trim();
  if(!text)return '';
  const cutoff=text.search(/When playing on PS5|Online features require|Software subject to|One-time license fee|Terms of Service|privacy policy/i);
  const clean=(cutoff>80?text.slice(0,cutoff):text).trim();
  return clean.length>420?clean.slice(0,417).replace(/\s+\S*$/,'')+'…':clean;
}
function localizedSummary(item){
  const info=[];
  const kind=typeof catalogPlatforms!=='undefined'?catalogPlatforms.classify(item)?.kind:'';
  if(kind&&catalogPlatforms.contents[kind])info.push(catalogPlatforms.contents[kind]);
  if(item.region)info.push('Região '+String(item.region).toUpperCase());
  if(item.version)info.push('Versão '+item.version);
  if(item.minFirmware)info.push('Firmware mínimo '+item.minFirmware);
  if(item.release)info.push('Lançamento '+item.release);
  let size=item.totalSize?formatBytes(item.totalSize):'';
  if(!size){const match=String(item.description||'').match(/(?:^|\b)size\s*:\s*([\d.,]+)\s*(KB|MB|GB|TB)\b/i);if(match)size=match[1].replace('.',',')+' '+match[2].toUpperCase()}
  if(size)info.push('Tamanho '+size);
  return info.join(' · ')||compactDescription(item.description)||'Informações resumidas indisponíveis.';
}

function importItem(event){event.preventDefault();return importCatalogSource()}

var openDetails;                                     // definida mais abaixo e completada por outros arquivos (window.openDetails)

el.form.addEventListener('submit',importItem);
{let searchTimer=0;el.search.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{state.query=el.search.value.trim().toLowerCase();render()},90)})}
for(const dialog of document.querySelectorAll('dialog')){
  dialog.addEventListener('click',event=>{if(event.target===dialog&&!dialog.matches('#profileDialog,#reportDialog'))dialog.close()});   // clique fora fecha, menos onde se escreve
  for(const button of dialog.querySelectorAll('[data-close]'))button.addEventListener('click',()=>dialog.close());
}
// Capas desenhadas por versões antigas (neon) que ficaram guardadas na lista: refaz com a cara de agora.
for(const item of state.items)if(String(item.cover||'').startsWith('data:image/svg')&&/MEU%20ACERVO|MEU ACERVO/.test(item.cover))item.cover='';
setupCardDensity();
render();

// 1.9.0: as atualizações do app ficam em shell.js (aviso no cabeçalho e Configurações › Atualizações).
// Recursos exclusivos da edição Windows
const FTP_KEY='meu-acervo-ftp-v1';
function loadFtp(){try{return JSON.parse(localStorage.getItem(FTP_KEY))||{}}catch{return{}}}
function fileUrl(item,file){return file.url||safeDownloadUrl(item.archiveId||item.id,file.name)}
async function downloadDesktop(item,file,options={}){
  if(/^magnet:\?/i.test(String(file?.url||''))){
    const extract=Boolean(options.extrair);   // 2.9.7: compactado com "Extrair ao terminar" (catalog-tools.js)
    try{
      const classification=typeof catalogPlatforms!=='undefined'?catalogPlatforms.classify(item):null;
      const library=classification?.kind==='rom'?await window.desktop.libraryInfo():null;
      const consoleId=classification?.platforms?.[0]||'outros';
      // Jogos/PKG usam a pasta escolhida em Configurações; ROMs usam a biblioteca de ROMs.
      const directory=library?.root?library.root.replace(/[\\/]$/,'')+'/roms/'+consoleId:(typeof preferredDownloadDirectory==='function'?preferredDownloadDirectory():undefined);
      const r=await window.desktop.torrentAdd({magnet:file.url,directory,extract});
      if(r?.id&&typeof torrentItens!=='undefined')torrentItens.set(r.id,{item,directory,refaz:()=>downloadDesktop(item,file,options)});
      if(typeof renderDesktopQueue==='function')renderDesktopQueue();
      showToast(classification?.kind==='rom'?'Baixando. A ROM vai para a pasta do console.':extract?'Baixando. Extrai sozinho ao terminar.':'Baixando. Acompanhe em Downloads.');return
    }
    catch(error){showToast(error.message||'Não foi possível iniciar o torrent.',true);return}
  }
  if(!await allowRepeatDownload(item))return;
  enqueueDesktopDownload(item,file);
}
async function sendDesktop(item,file){
  const config=loadFtp();
  if(!config.host){
    if(el.detailsDialog.open)el.detailsDialog.close();
    window.lumeNav.show('ftp');showToast('Informe o IP do PS4 e clique em Conectar; depois envie de novo.');return;
  }
  if(!startTransfer(item.title||file.name,undefined,{item,file,destino:'para o PS4',refazer:()=>sendDesktop(item,file)}))return;
  try{
    const result=await window.desktop.sendToPs4(fileUrl(item,file),file.name,config,undefined,item.serial);
    finishTransfer('Enviado para '+result.remotePath);
  }catch(error){failTransfer(error);offerOfficialDownload(item,file,error,'ps4')}
}

openDetails=function(id){
  const marker='|file|',selectedFile=id.indexOf(marker)>=0?Number(id.slice(id.indexOf(marker)+marker.length)):NaN;
  const itemId=id.indexOf(marker)>=0?id.slice(0,id.indexOf(marker)):id;
  const item=state.items.find(function(i){return i.id===itemId});if(!item)return;
  state.selected=itemId;const files=item.files||[];const primary=Number.isInteger(selectedFile)&&files[selectedFile]?files[selectedFile]:(files.find(function(f){return f.source==='original'&&f.size})||files[0]);
  const fileRows=files.length?files.slice(0,60).map(function(f,index){return '<div class="file-row"><span class="file-name" title="'+escapeHtml(f.name)+'">'+escapeHtml(f.name)+'</span><span class="file-size">'+formatBytes(f.size)+'</span><span class="file-actions"><button class="download-mini focusable" data-file="'+index+'">PC</button><button class="send-mini focusable" data-send="'+index+'">PS4</button></span></div>'}).join(''):'<p class="item-count">Nenhum arquivo público encontrado.</p>';
  el.details.innerHTML='<div class="details-backdrop" style="background-image:url(&quot;'+escapeHtml(capaDoItem(item))+'&quot;)"></div><button class="dialog-close focusable" data-close-details aria-label="Fechar">×</button><div class="details-body"><div><img class="details-cover" src="'+escapeHtml(capaDoItem(item))+'" alt="Capa de '+escapeHtml(item.title)+'"></div><div class="details-copy"><span class="dialog-kicker">'+typeLabel(item.type)+'</span><h2>'+escapeHtml(item.title)+'</h2><div class="details-meta"><span>'+escapeHtml(item.creator)+'</span>'+(item.date?'<span>·</span><span>'+escapeHtml(item.date)+'</span>':'')+'<span>·</span><span>'+files.length+' arquivos</span><span>·</span><span>'+formatBytes(item.totalSize)+'</span></div><p class="details-description">'+escapeHtml(localizedSummary(item))+'</p><div class="details-actions">'+(primary?'<button class="pc-button focusable" data-primary-download>Baixar no PC · '+formatBytes(primary.size)+'</button><button class="ps4-button focusable" data-primary-send>Enviar ao PS4</button>':'')+'<button class="ghost-button focusable" data-original'+(item.detailsUrl?'':' hidden')+'>Visualizar original</button><button class="danger-button focusable" data-remove>Remover</button></div><div class="files-title"><h3>Arquivos disponíveis</h3><span class="item-count">'+item.formats.slice(0,3).map(escapeHtml).join(' · ')+'</span></div><div class="files-list">'+fileRows+'</div></div></div>';
  el.detailsDialog.showModal();
  $('[data-close-details]',el.details).onclick=function(){closeDialog(el.detailsDialog)};
  $('[data-original]',el.details).onclick=function(){window.desktop.openExternal(item.detailsUrl)};
  if(primary){$('[data-primary-download]',el.details).onclick=function(){closeDialog(el.detailsDialog);downloadDesktop(item,primary)};$('[data-primary-send]',el.details).onclick=function(){closeDialog(el.detailsDialog);sendDesktop(item,primary)}}
  $$('[data-file]',el.details).forEach(function(button){button.onclick=function(){closeDialog(el.detailsDialog);downloadDesktop(item,files[Number(button.dataset.file)])}});
  $$('[data-send]',el.details).forEach(function(button){button.onclick=function(){closeDialog(el.detailsDialog);sendDesktop(item,files[Number(button.dataset.send)])}});
  $('[data-remove]',el.details).onclick=async function(){if(await window.lumeDialogo.confirmar('Remover “'+item.title+'” da sua lista?\nEle sai de todos os aparelhos desta conta. Para trazer de volta: Ajustes › Catálogo e capas.',{ok:'Remover',perigo:true})){lumeAcervo.remover([item]);render();closeDialog(el.detailsDialog);showToast('Removido da sua lista.')}};
};

$('#exportCatalog').addEventListener('click',async function(){const result=await window.desktop.exportCatalog({version:1,exportedAt:new Date().toISOString(),items:state.items});if(result&&result.ok)showToast('Catálogo exportado.')});

document.addEventListener('click',async event=>{
  const link=event.target.closest('a');
  if(!link||!el.details?.contains(link))return;
  const item=state.items.find(entry=>entry.id===state.selected);
  const row=link.closest('.file-row');
  const name=row?.querySelector('.file-name')?.textContent?.trim();
  const file=(item?.files||[]).find(entry=>entry.name===name)||(item?.files||[]).find(entry=>entry.magnet);
  if(!file||typeof file.url!=='string'||!/^magnet:\?/i.test(file.url))return;
  event.preventDefault();
  try{await window.desktop.torrentAdd({magnet:file.url});showToast('Torrent adicionado à fila.')}catch(error){showToast(error.message||String(error),true)}
});

