const downloadHistoryKey='meu-acervo-download-history-v1';
let downloadHistory=[];
try{
  const saved=JSON.parse(localStorage.getItem(downloadHistoryKey));
  if(Array.isArray(saved)){
    downloadHistory=saved.map(entry=>entry.status==='active'
      ?{...entry,status:'interrupted',message:'Aplicativo fechado durante a transferência.'}
      :entry);
  }
}catch{}
let activeTransfer=null;
const localLibraryKey='meu-acervo-local-library-v1';
let localLibrary=[];
try{
  const saved=JSON.parse(localStorage.getItem(localLibraryKey));
  if(Array.isArray(saved))localLibrary=saved;
}catch{}
let currentDownloadTab='progress',libraryRevision=0;
const desktopQueueKey='lume-desktop-download-queue-v1';
// A página mostra até 150 cards. A fila aceita a página inteira; PKG usa
// três conexões e ROMs usam até vinte conexões menores em paralelo.
const MAX_QUEUE_ITEMS=150,MAX_PKG_CONCURRENT_DOWNLOADS=3,MAX_ROM_CONCURRENT_DOWNLOADS=20;
let desktopQueue=[];
// 2.9.4: ao abrir nada está em andamento; pedidos de pausar/cancelar que ficaram salvos travavam o card
// (botão "Pausando…" para sempre e Cancelar sem efeito). Zera essas marcas ao carregar.
function limparJobSalvo(job){const limpo={...job,pauseRequested:false,cancelRequested:false};if(job.status==='active'){limpo.status='queued';limpo.message='Retomando após reabrir o aplicativo.'}return limpo}
try{const saved=JSON.parse(localStorage.getItem(desktopQueueKey));if(Array.isArray(saved))desktopQueue=saved.filter(job=>job?.item&&job?.file).map(limparJobSalvo)}catch{}
function preferredDownloadDirectory(){
  try{
    const settings=JSON.parse(localStorage.getItem('meu-acervo-settings')||'{}');
    return typeof settings.downloadDirectory==='string'&&settings.downloadDirectory.trim()?settings.downloadDirectory.trim():undefined;
  }catch{return undefined}
}

// ---------------------------------------------------------------- a lista de Em andamento
// Uma área só: fila de downloads, torrents, envio direto ao PS4, extração e a fila do FTP aparecem na mesma lista.
const listaAndamento=window.lumeListaDownloads.criar($('#downloadsAndamento')),listaBaixados=window.lumeListaDownloads.criar($('#downloadLibrary')),listaHistorico=window.lumeListaDownloads.criar($('#downloadHistory'));
const conselho=window.lumeListaDownloads.conselho;
let torrentJobs=[],filaFtp=[];
const torrentItens=new Map();                      // id do torrent → {item, directory, refaz}: nome e capa certos na lista
const capasDaLista=new Map();
function capaGuardada(item){                       // procurar no catálogo inteiro a cada novidade pesaria: guarda por item
  if(!item?.id)return '';
  if(!capasDaLista.get(item.id)){
    const atual=state.items.find(entry=>entry.id===item.id),capa=atual?.cover||item.cover||'';
    capasDaLista.set(item.id,capa&&!capa.startsWith('data:')?atual?.cover?capaDoItem(atual):capaLocal(capa):'');
  }
  return capasDaLista.get(item.id);
}
function tipoDoItem(item,rom){
  if(!item)return '';
  const c=typeof catalogPlatforms!=='undefined'?catalogPlatforms.classify(item):null;
  const nome=c?.platforms?.length?catalogPlatforms.labels?.[c.platforms[0]]||'':'';
  return [nome,rom||c?.kind==='rom'?'ROM':item.type==='filmes'?'Filme':''].filter(Boolean).join(' · ');
}
const PC='para este PC',PS4='para o PS4';
function parDeBytes(feito,total){                   // "1,2 de 3,0 GB": a unidade aparece uma vez se for a mesma
  if(!total)return feito?formatBytes(feito):'';
  const a=feito?formatBytes(feito):'0',b=formatBytes(total),u=b.split(' ')[1];
  return (a.endsWith(' '+u)?a.slice(0,-u.length-1):a)+' de '+b;
}
function linhaTorrent(job){
  const dados=torrentItens.get(job.id)||{},erro=job.error||(job.extractState==='erro'?'Não foi possível extrair: '+job.extractError:'');
  const pct=Math.max(0,Math.min(100,(Number(job.progress)||0)*100)),extraindo=job.extractState==='extraindo',pronto=job.done&&!extraindo;
  const fase=erro?erro:extraindo?'Extraindo os arquivos…':job.extractState==='extraido'?'Pronto. Extraído em '+job.extractPath:job.extractState==='nada'?'Pronto. Não havia arquivo compactado para extrair.'
    :job.done?'Pronto':job.paused?'Pausado':job.total?'Baixando de '+(Number(job.peers)||0)+(job.peers===1?' pessoa':' pessoas')+(job.extract?'. Extrai sozinho ao terminar.':''):'Procurando quem tem o arquivo…';
  const acoes=[];
  if(!job.done&&!job.error)acoes.push(['alterna',job.mexendo||(job.paused?'Continuar':'Pausar'),()=>acaoTorrent(job.paused?'resume':'pause',job),{ocupado:Boolean(job.mexendo)}]);
  if(job.error&&dados.refaz)acoes.push(['alterna','Tentar de novo',()=>acaoTorrent('retry',job),{classe:'primary-button'}]);
  if(job.extractState==='extraido')acoes.push(['abre','Abrir pasta',()=>window.desktop.torrentOpenExtracted?.(job.id),{classe:'primary-button'}]);
  acoes.push(['cancela',job.saindo?'Removendo…':job.done||job.error?'Tirar da lista':'Cancelar',()=>acaoTorrent('remove',job),{ocupado:Boolean(job.saindo),classe:job.done||job.error?'ghost-button':'danger-button'}]);
  return {chave:'t:'+job.id,nome:dados.item?.title||job.name||'Torrent',capa:capaGuardada(dados.item),tipo:[tipoDoItem(dados.item),'torrent'].filter(Boolean).join(', '),destino:PC,pasta:dados.directory,
    fase,estado:erro?'erro':pronto?'pronto':job.paused?'espera':'ativo',dica:erro?(job.error?conselho(erro):'Os arquivos baixados continuam na pasta.'):'',
    pct:job.total&&!pronto&&!job.error?pct:null,bytes:parDeBytes(job.downloaded,job.total),velocidade:!job.done&&!job.paused&&job.speed?formatBytes(job.speed)+'/s':'',
    falta:!job.done&&!job.paused&&job.speed&&job.total?formatEta((job.total-job.downloaded)/job.speed):'',acoes};
}
async function acaoTorrent(acao,job){
  // a resposta ao clique é na hora; o motor confirma depois
  if(acao==='remove')job.saindo=true;else job.mexendo=acao==='pause'?'Pausando…':'Retomando…';
  renderDesktopQueue();
  try{
    if(acao==='pause')await window.desktop.torrentPause(job.id);else if(acao==='resume')await window.desktop.torrentResume(job.id);
    else{const dados=torrentItens.get(job.id);await window.desktop.torrentRemove(job.id);torrentItens.delete(job.id);if(acao==='retry')await dados.refaz()}
  }catch(error){showToast(metadataError(error)||'Não foi possível mexer neste torrent.',true)}
  await refreshTorrentQueue();
}
async function refreshTorrentQueue(){try{torrentJobs=await window.desktop.torrentList()}catch(error){console.warn('Fila de torrents indisponível',error)}renderDesktopQueue()}
function updateTorrentJob(snapshot){
  const index=torrentJobs.findIndex(job=>job.id===snapshot.id),antes=torrentJobs[index];
  if(snapshot.removed){if(index>=0)torrentJobs.splice(index,1);renderDesktopQueue();return}
  if(index<0)torrentJobs.push(snapshot);else torrentJobs[index]=snapshot;
  // muita novidade por segundo: se só os números mudaram, pinta só esta linha, no próximo quadro
  const igual=antes&&['paused','done','error','extractState'].every(k=>antes[k]===snapshot[k]);
  if(igual)pintaLogo('t:'+snapshot.id,()=>linhaTorrent(torrentJobs.find(j=>j.id===snapshot.id)||snapshot));else renderDesktopQueue();
}
const aPintar=new Map();let quadroPintar=0;
function pintaLogo(chave,linha){
  aPintar.set(chave,linha);
  if(!quadroPintar)quadroPintar=requestAnimationFrame(()=>{quadroPintar=0;if(!$('#downloadsPage').hidden)for(const f of aPintar.values())listaAndamento.uma(f());aPintar.clear()});
}
window.desktop.onTorrentProgress?.(updateTorrentJob);

function saveDesktopQueue(){try{localStorage.setItem(desktopQueueKey,JSON.stringify(desktopQueue.slice(0,MAX_QUEUE_ITEMS)))}catch{}}
function queueJobs(){return desktopQueue.filter(job=>['queued','active','paused'].includes(job.status))}
function queueTitle(job){return job.file?.name||job.item?.title||'Download'}
function queuePercent(job){return job.total?Math.max(0,Math.min(100,job.done/job.total*100)):0}
function isRomJob(job){
  if(job?.rom===true)return true;
  const source=String(job?.item?.sourceId||'');
  if(/(?:^|[/\\])archive-roms\.json$/i.test(source))return true;
  return String(job?.item?.contentKind||'').toLowerCase()==='rom';
}
function queueType(job){return isRomJob(job)?'rom':'pkg'}
function queueLibraryKind(job){
  if(isRomJob(job))return 'rom';
  const type=String(job?.item?.type||job?.item?.category||'').toLowerCase();
  return type==='homebrew'||type==='apps'||type==='app'?'homebrew':'pkg';
}
function linhaDaFila(job){
  const erro=job.status==='error',ativo=job.status==='active',acoes=[];
  if(job.archiveLogin&&job.status==='paused')acoes.push(['login','Entrar no Archive',()=>queueAction('archive-login',job.id),{classe:'primary-button'}]);
  if(ativo||job.status==='paused')acoes.push(['alterna',job.pauseRequested?'Pausando…':ativo?'Pausar':'Continuar',()=>queueAction(ativo?'pause':'resume',job.id),{ocupado:Boolean(ativo&&(job.cancelRequested||job.pauseRequested))}]);
  if(erro)acoes.push(['alterna','Tentar de novo',()=>queueAction('retry',job.id),{classe:'primary-button'}]);
  if(job.status==='queued'&&desktopQueue.find(entry=>entry.status==='queued')!==job)acoes.push(['alterna','Passar na frente',()=>passaNaFrente(job)]);
  if(erro&&state.items.some(i=>i.id===job.item?.id))acoes.push(['loja','Ver opções',()=>openDetails(job.item.id)]);
  acoes.push(['cancela',job.cancelRequested?'Cancelando…':erro?'Tirar da lista':'Cancelar',()=>queueAction('cancel',job.id),{ocupado:Boolean(job.cancelRequested&&ativo),classe:erro?'ghost-button':'danger-button'}]);
  return {chave:'f:'+job.id,nome:job.item?.title||queueTitle(job),capa:capaGuardada(job.item),tipo:tipoDoItem(job.item,isRomJob(job)),destino:PC,pasta:job.directory,
    fase:job.message||({active:'Baixando',queued:'Esperando a vez na fila',paused:'Pausado'}[job.status]||''),estado:erro?'erro':ativo?'ativo':'espera',
    dica:erro||job.archiveLogin?conselho(job.message):transferSourceText(job),pct:job.total&&(job.done||ativo)&&!erro?queuePercent(job):null,bytes:parDeBytes(job.done,job.total),
    velocidade:ativo&&job.speed?formatBytes(job.speed)+'/s':'',falta:ativo&&job.total&&job.speed?formatEta((job.total-job.done)/job.speed):'',acoes};
}
function passaNaFrente(job){
  desktopQueue=desktopQueue.filter(entry=>entry!==job);
  const i=desktopQueue.findIndex(entry=>entry.status==='queued');desktopQueue.splice(i<0?desktopQueue.length:i,0,job);
  saveDesktopQueue();renderDesktopQueue();showToast('"'+(job.item?.title||queueTitle(job))+'" é o próximo da fila.');
}
// Pausar tudo também segura quem está na fila; Continuar tudo solta todos.
function pausaTudo(){
  const andando=desktopQueue.some(job=>['active','queued'].includes(job.status))||torrentJobs.some(job=>!job.done&&!job.error&&!job.paused);
  for(const job of [...desktopQueue]){
    if(andando&&job.status==='queued'){job.status='paused';job.message='Pausado'}
    else if(andando?job.status==='active':job.status==='paused'&&!job.archiveLogin)queueAction(andando?'pause':'resume',job.id);
  }
  for(const job of torrentJobs)if(!job.done&&!job.error&&job.paused!==andando)acaoTorrent(andando?'pause':'resume',job);
  saveDesktopQueue();renderDesktopQueue();
}
$('#downloadsPausar').addEventListener('click',pausaTudo);
// O envio direto ao PS4 e o "baixar e extrair": um por vez (startTransfer).
let envio=null;
function linhaEnvio(){
  const e=envio,ativo=e.estado==='ativo',parado=e.estado==='espera',acoes=[];
  if(parado||(ativo&&!e.semPausa))acoes.push(['alterna',e.mexendo||(parado?'Continuar':'Pausar'),pausaOuContinua,{ocupado:Boolean(e.mexendo)}]);
  if(e.estado==='erro'&&e.refazer)acoes.push(['alterna','Tentar de novo',()=>{const f=e.refazer;envio=null;f()},{classe:'primary-button'}]);
  if(e.oficial)acoes.push(['oficial',e.oficial[0],e.oficial[1]]);
  if(e.enviarExtraidos&&!ativo)acoes.push(['envia','Enviar ao PS4',e.enviarExtraidos,{classe:'primary-button'}]);
  acoes.push(['cancela',e.cancelando?'Cancelando…':ativo||parado?'Cancelar':'Tirar da lista',cancelaOuTira,{ocupado:Boolean(e.cancelando),classe:ativo?'danger-button':'ghost-button'}]);
  return {chave:'envio',nome:e.nome,capa:capaGuardada(e.item),tipo:tipoDoItem(e.item),destino:e.destino,fase:e.fase,estado:e.estado,dica:e.estado==='erro'?conselho(e.fase):e.origem,
    pct:ativo||parado?e.pct:null,bytes:e.bytes,velocidade:ativo?e.velocidade:'',falta:ativo?e.falta:'',acoes};
}
function linhaFtp(i){
  const anda=i.status==='transferindo',fim=!anda&&i.status!=='fila',erro=i.status==='erro';
  return {chave:'p:'+i.id,nome:i.name,capa:'',tipo:'FTP',destino:i.direction==='up'?PS4:PC,pasta:i.direction==='up'?i.remote:i.local,
    fase:erro?i.error||'Não foi possível transferir.':{fila:'Esperando a vez na fila',transferindo:i.direction==='up'?'Enviando ao PS4':'Baixando do PS4',ok:'Pronto',pulado:'Já existia, não foi enviado de novo',cancelado:'Cancelado'}[i.status]||'',
    estado:erro?'erro':anda?'ativo':fim?'pronto':'espera',dica:erro?conselho('FTP '+i.error):'',pct:anda?(i.size?i.done/i.size*100:0):null,bytes:anda?parDeBytes(i.done,i.size):i.size?formatBytes(i.size):'',
    velocidade:anda&&i.speed?formatBytes(i.speed)+'/s':'',falta:anda&&i.speed&&i.size?formatEta((i.size-i.done)/i.speed):'',acoes:fim?[]:[['cancela','Cancelar',()=>window.desktop.ftpmCancel(i.id),{classe:'danger-button'}]]};
}
const ORDEM={ativo:0,erro:1,espera:2,pronto:3};
let segurando=false;
function renderDesktopQueue(){
  const jobs=queueJobs(),falhas=desktopQueue.filter(job=>job.status==='error');
  const linhas=[...(envio?[linhaEnvio()]:[]),...jobs.map(linhaDaFila),...falhas.map(linhaDaFila),...torrentJobs.map(linhaTorrent),...filaFtp.filter(i=>!/\(pasta\)$/.test(i.name)||i.status==='erro').map(linhaFtp)];
  linhas.sort((a,b)=>ORDEM[a.estado]-ORDEM[b.estado]);
  if(!$('#downloadsPage').hidden)listaAndamento.mostra(linhas);
  $('#downloadsEmpty').hidden=linhas.length>0;
  const andando=linhas.filter(l=>l.estado==='ativo').length,falta=linhas.filter(l=>l.estado==='espera').length;
  $('#downloadsResumo').textContent=linhas.length?[andando+' em andamento',falta?falta+' na espera':''].filter(Boolean).join(' · '):'';
  $('#downloadIndicator').hidden=!andando&&!jobs.some(job=>job.status==='queued');
  const soltos=desktopQueue.some(job=>['active','queued'].includes(job.status))||torrentJobs.some(job=>!job.done&&!job.error&&!job.paused),parados=desktopQueue.some(job=>job.status==='paused'&&!job.archiveLogin)||torrentJobs.some(job=>!job.done&&!job.error&&job.paused);
  $('#downloadsPausar').hidden=!soltos&&!parados;$('#downloadsPausar').textContent=soltos?'Pausar tudo':'Continuar tudo';
  $('#downloadsLimpar').hidden=!linhas.some(l=>l.estado==='pronto');
  $('#downloadsCancelarFtp').hidden=filaFtp.filter(i=>i.status==='fila'||i.status==='transferindo').length<2;
  // com algo andando, o Windows não dorme (a tela pode apagar)
  window.lumeEmulacao?.pintaAndamento();
  if(segurando!==andando>0){segurando=andando>0;window.desktop.queueActivity?.(segurando)}
}
window.lumeDownloads={ativos(){
  const ativo=job=>job.status==='active'||job.status==='queued',envia=filaFtp.filter(i=>i.status==='fila'||i.status==='transferindo').length;
  return {baixando:desktopQueue.filter(ativo).length+torrentJobs.filter(j=>!j.done&&!j.error&&!j.paused).length+(envio?.estado==='ativo'&&envio.destino===PC?1:0),enviando:envia+(envio?.estado==='ativo'&&envio.destino!==PC?1:0)};
}};
window.lumeEmulacao?.peca({solta(){for(const l of [listaAndamento,listaBaixados,listaHistorico])l.mostra([])}});
function newQueueId(){return 'job-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8)}
function enqueueDesktopDownload(item,file,options={}){
  if(queueJobs().length>=MAX_QUEUE_ITEMS){if(!options.quiet)showToast('A fila já tem o limite de '+MAX_QUEUE_ITEMS+' downloads.',true);return false}
  const duplicate=queueJobs().find(job=>job.item?.id===item.id&&job.file?.name===file.name);if(duplicate){if(!options.quiet){showDownloads(true);showToast('Esse arquivo já está na fila.')}return false}
  let requestedHost='';try{requestedHost=new URL(fileUrl(item,file)).hostname}catch{}
  const rom=typeof catalogPlatforms!=='undefined'&&catalogPlatforms.classify(item).kind==='rom';
  const job={id:newQueueId(),title:'Baixando '+file.name,startedAt:Date.now(),status:'queued',item,file,rom,directory:preferredDownloadDirectory(),requestedHost,catalog:file?.source==='official'?'Versão oficial':item.sourceId?'GitHub':'Internet Archive',done:0,total:Number(file.size)||0,message:'Esperando a vez na fila'};
  desktopQueue=desktopQueue.filter(velho=>!(velho.status==='error'&&velho.item?.id===item.id&&velho.file?.name===file.name));
  desktopQueue.push(job);saveDesktopQueue();renderDesktopQueue();syncTransferCards();pumpDesktopQueue();if(!options.quiet)showToast('Adicionado à fila.');return true;
}
function pumpDesktopQueue(){
  let started=true;
  while(started){
    started=false;
    const active=desktopQueue.filter(job=>job.status==='active');
    const counts={rom:active.filter(job=>queueType(job)==='rom').length,pkg:active.filter(job=>queueType(job)==='pkg').length};
    for(const job of desktopQueue){
      if(job.status!=='queued')continue;
      const type=queueType(job),limit=type==='rom'?MAX_ROM_CONCURRENT_DOWNLOADS:MAX_PKG_CONCURRENT_DOWNLOADS;
      if(counts[type]>=limit)continue;
      counts[type]++;started=true;runDesktopJob(job);
    }
  }
  renderDesktopQueue();syncTransferCards();
}
async function runDesktopJob(job){
  job.status='active';job.pauseRequested=false;job.cancelRequested=false;job.message='Baixando';job.startedAt=Date.now();saveDesktopQueue();renderDesktopQueue();syncTransferCards();
  try{const result=await window.desktop.download(job.urlRenovada||fileUrl(job.item,job.file),job.file.name,{renova:renovaDoJob(job),jobId:job.id,directory:job.directory,titleId:job.item?.serial,libraryKind:queueLibraryKind(job),consoleId:job.item?.consoleId||job.item?.console||job.item?.platformId||job.item?.platform||''});if(result.canceled){job.status='canceled';job.message='Cancelado.'}else{job.status='done';job.message='Arquivo salvo em '+result.path;recordLocalCopy(job.item,job.file,result);downloadHistory.unshift({...job,status:'done'});downloadHistory=downloadHistory.slice(0,30)}}
  catch(error){if(job.pauseRequested){job.status='paused';job.message='Pausado'}else if(job.cancelRequested){job.status='canceled';job.message='Cancelado.'}else if(pedeLoginArchive(error)){job.status='paused';job.archiveLogin=true;job.message=metadataError(error);showToast('O Internet Archive pede login. Veja em Downloads.')}else{job.status='error';job.message=metadataError(error);downloadHistory.unshift({...job,status:'error'});downloadHistory=downloadHistory.slice(0,30)}}
  finally{job.pauseRequested=false;job.cancelRequested=false}   // 2.9.4: o pedido terminou; não deixa o card travado
  desktopQueue=desktopQueue.filter(entry=>entry.status!=='done'&&entry.status!=='canceled');
  saveDesktopQueue();saveDownloadHistory();renderDownloadHistory();renderDesktopQueue();syncTransferCards();pumpDesktopQueue();
}
// 3.1.4: o que o Lume precisa para achar o link novo se o da lista vencer (HTTP 401/403/404/410): código, nome, tipo e as listas do item.
function renovaDoJob(job){
  const item=job.item||{},fontes=[item.sourceId];
  try{if(typeof sources!=='undefined')for(const s of sources.values())if(!s.isDefault&&s.kind!=='oficial')fontes.push(s.id)}catch{}
  const kind=job.rom?'rom':String(item.contentKind||'game');
  // 3.4.1: a ROM leva o console (o mesmo da Loja), para a renovação não pegar o arquivo de mesmo nome de outro console
  let consoleId='';
  if(kind==='rom'){try{const C=window.lumeConsolesLoja;consoleId=C?.consoleDoItem(item,globalThis.catalogPlatforms?.classify(item))||[item.lojaConsole,item.platformHints].flat().map(v=>C?.idConsole(v)).find(Boolean)||''}catch{}}
  return {codigo:item.serial||'',nome:item.title||'',arquivo:job.file?.name||'',tipo:kind,versao:item.version||'',console:consoleId,fontes:fontes.filter(Boolean)};
}
// a URL do download trocou (link novo da lista): só a fila guarda; o card e a biblioteca não mudam
window.desktop.onLinkRenovado?.(({jobId,url})=>{const job=desktopQueue.find(j=>j.id===jobId);if(job&&url){job.urlRenovada=url;saveDesktopQueue()}});
const pedeLoginArchive=error=>/O Internet Archive pede login/.test(String(error?.message||''));   // frase de downloader.js
// Entrou no Archive: os downloads que esperavam o login voltam para a fila.
function retomarDepoisDoLogin(){
  let mudou=false;
  for(const job of desktopQueue)if(job.archiveLogin&&job.status==='paused'){job.archiveLogin=false;job.status='queued';job.message='Esperando a vez na fila';mudou=true}
  if(mudou){saveDesktopQueue();pumpDesktopQueue()}
}
async function queueAction(action,id){
  const job=desktopQueue.find(entry=>entry.id===id);if(!job)return;
  // 2.9.4: só espera um pedido em andamento se o download ainda está rodando; pausado/na fila sempre aceita Cancelar
  if(job.status==='active'&&(job.cancelRequested||(job.pauseRequested&&action!=='cancel')))return;
  if(action==='pause'&&job.status==='active'){job.pauseRequested=true;job.message='Pausando…';saveDesktopQueue();renderDesktopQueue();window.desktop.pauseDownload(job.id).catch(()=>{})}
  if(action==='archive-login'){await entrarNoArchive();return}
  if(action==='retry'&&job.status==='error'){job.status='queued';job.message='Esperando a vez na fila';saveDesktopQueue();pumpDesktopQueue();return}
  if(action==='resume'&&job.status==='paused'){job.archiveLogin=false;job.status='queued';job.message='Esperando a vez na fila';saveDesktopQueue();pumpDesktopQueue()}
  if(action==='cancel'){job.cancelRequested=true;if(job.status==='active'){job.message='Cancelando…';saveDesktopQueue();renderDesktopQueue();window.desktop.cancelDownload(job.id).catch(()=>{})}else{
    // 2.8.5: cancelar um item pausado/na fila também apaga o parcial dele.
    if(job.file?.name&&!/^magnet:\?/i.test(String(fileUrl(job.item,job.file)||'')))window.desktop.discardPartial?.({name:job.file.name,directory:job.directory,libraryKind:queueLibraryKind(job),consoleId:job.item?.consoleId||job.item?.console||job.item?.platformId||job.item?.platform||''}).catch(()=>{});
    desktopQueue=desktopQueue.filter(entry=>entry!==job);saveDesktopQueue();renderDesktopQueue();pumpDesktopQueue()}}
}
$('#downloadsLimpar').addEventListener('click',async()=>{
  if(envio?.estado==='pronto')envio=null;
  for(const job of torrentJobs.filter(job=>job.done&&job.extractState!=='extraindo'))try{await window.desktop.torrentRemove(job.id)}catch{}
  window.desktop.ftpmClear?.();refreshTorrentQueue();
});
$('#downloadsCancelarFtp').addEventListener('click',()=>window.desktop.ftpmCancel('todos'));
window.desktop.onFtpmQueue?.(items=>{filaFtp=items;renderDesktopQueue()});

function saveDownloadHistory(){
  try{localStorage.setItem(downloadHistoryKey,JSON.stringify(downloadHistory.slice(0,30)))}catch{}
}

const downloadStatus={done:'Concluído',error:'Falhou',interrupted:'Interrompido'};
function renderDownloadHistory(){
  const finished=downloadHistory.filter(entry=>entry.status!=='active');
  $('#downloadHistoryEmpty').hidden=Boolean(finished.length);$('#downloadHistoryClear').hidden=!finished.length;
  if($('#downloadsPage').hidden||currentDownloadTab!=='history')return;
  listaHistorico.mostra(finished.map(entry=>{
    const item=entry.item,naLoja=item&&state.items.some(i=>i.id===item.id),refaz=entry.resume||(entry.file?{item,file:entry.file}:null),falhou=entry.status!=='done',acoes=[];
    if(falhou&&refaz?.file&&!entry.local)acoes.push(['refaz','Tentar de novo',()=>{setDownloadTab('progress');downloadDesktop(refaz.item,refaz.file)},{classe:'primary-button'}]);
    if(naLoja)acoes.push(['loja','Ver na Loja',()=>openDetails(item.id)]);
    acoes.push(['tira','Tirar da lista',()=>{downloadHistory=downloadHistory.filter(e=>e!==entry);saveDownloadHistory();renderDownloadHistory()}]);
    return {chave:(entry.id||'')+':'+entry.startedAt,nome:item?.title||entry.title,capa:capaGuardada(item),tipo:downloadStatus[entry.status],destino:new Date(entry.startedAt).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}),
      fase:entry.message||'',estado:falhou?'erro':'pronto',dica:entry.status==='error'?conselho(entry.message):transferSourceText(entry),acoes};
  }));
}
$('#downloadHistoryClear').addEventListener('click',async()=>{
  if(!await window.lumeDialogo.confirmar('Limpar o histórico?\nSó a lista some. Os arquivos baixados continuam no PC.',{ok:'Limpar'}))return;
  downloadHistory=downloadHistory.filter(entry=>entry.status==='active');saveDownloadHistory();renderDownloadHistory();
});

function setDownloadTab(tab){
  currentDownloadTab=tab;
  $('#downloadProgressPanel').hidden=tab!=='progress';
  $('#downloadLibraryPanel').hidden=tab!=='library';
  $('#downloadHistoryPanel').hidden=tab!=='history';
  for(const button of $$('[data-download-tab]')){
    button.setAttribute('aria-pressed',String(button.dataset.downloadTab===tab));
  }
  if(tab==='library')showLocalLibrary();else if(tab==='history')renderDownloadHistory();else renderDesktopQueue();
}

function recordLocalCopy(item,file,result){
  if(!result?.copy)return;
  const entry={
    id:item.id,type:item.type,title:item.title,serial:item.serial||'',providerTitle:item.providerTitle||'',
    filename:file.name,copy:result.copy,savedAt:Date.now()
  };
  localLibrary=[entry,...localLibrary.filter(previous=>previous.copy.path!==entry.copy.path)];
  try{localStorage.setItem(localLibraryKey,JSON.stringify(localLibrary))}catch{}
  if(currentDownloadTab==='library')showLocalLibrary();
}

// 3.1.4: depois de "Apagar do disco", a cópia sai da lista guardada.
function tirarDaBiblioteca(entry){
  localLibrary=localLibrary.filter(previous=>previous.copy.path!==entry.copy.path);
  try{localStorage.setItem(localLibraryKey,JSON.stringify(localLibrary))}catch{}
  if(currentDownloadTab==='library')showLocalLibrary();
}

async function allowRepeatDownload(item){
  const matches=localLibrary.filter(entry=>entry.id===item.id||(item.type==='jogos'&&sameGame(entry,item)));
  if(!matches.length)return true;
  try{
    const states=await window.desktop.checkLocalCopies(matches.map(entry=>entry.copy));
    const existing=matches[states.indexOf(true)];
    return !existing||await window.lumeDialogo.confirmar('Baixar de novo?\nVocê já tem “'+item.title+'” neste PC:\n'+existing.copy.path,{ok:'Baixar de novo'});
  }catch{return true}
}

async function showLocalLibrary(){
  const revision=++libraryRevision;
  const status=$('#downloadLibraryStatus'),entries=localLibrary.slice();
  $('#downloadLibraryEmpty').hidden=entries.length>0;
  if(!entries.length){status.textContent='';listaBaixados.mostra([]);return}
  if(!listaBaixados.linhas.size)status.textContent='Conferindo os arquivos…';
  let states;
  try{states=await window.desktop.checkLocalCopies(entries.map(entry=>entry.copy))}
  catch{if(revision===libraryRevision)status.textContent='Não foi possível conferir os arquivos. Saia desta tela e volte para tentar de novo.';return}
  if(revision!==libraryRevision)return;
  const porId=new Map(state.items.map(item=>[item.id,item]));
  listaBaixados.mostra(entries.map((entry,index)=>{
    const item=porId.get(entry.id)||state.items.find(candidate=>sameGame(entry,candidate)),official=item?officialPackage(item):null,temArquivo=states[index],acoes=[];
    const file=item?.files?.find(candidate=>candidate.name===entry.filename)||(official?.name===entry.filename?official:null)||(item?.id===entry.id?item.files?.[0]:null);
    if(temArquivo){
      acoes.push(['abre','Abrir pasta',async()=>{if(!await window.desktop.showLocalCopy(entry.copy)){showToast('O arquivo não está mais no lugar salvo.',true);showLocalLibrary()}},{classe:'primary-button'}]);
      acoes.push(['envia','Enviar ao PS4',()=>window.lumeRetroUi.sendLocalCopy(entry)]);
      if(item)acoes.push(['loja','Ver na Loja',()=>openDetails(item.id)]);
      acoes.push(['apaga','Apagar do disco',()=>window.lumeRetroUi.apagarBaixado(entry)]);
    }else if(item)acoes.push(['refaz',file?'Baixar de novo':'Ver opções de download',()=>{if(file)downloadDesktop(item,file);else openDetails(item.id)},{classe:'primary-button'}]);
    return {chave:entry.copy.path,nome:entry.title,capa:capaGuardada(item||entry),tipo:tipoDoItem(item),destino:entry.copy.path,fase:temArquivo?'':'O arquivo não está mais nesta pasta.',estado:temArquivo?'pronto':'erro',bytes:entry.copy.size?formatBytes(entry.copy.size):'',acoes};
  }));
  const quantos=states.filter(Boolean).length;
  status.textContent=quantos===entries.length?quantos+(quantos===1?' arquivo no PC':' arquivos no PC'):quantos+' de '+entries.length+' arquivos no PC';
}

function showDownloads(visible){window.lumeNav?.show(visible?'downloads':'loja')}

function setTransferProgress(percent,bytes=''){if(envio){envio.pct=Number.isFinite(percent)?percent:null;envio.bytes=bytes}}
function formatEta(seconds){if(!Number.isFinite(seconds)||seconds<0)return '';seconds=Math.ceil(seconds);const h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60);return h?'faltam '+h+' h '+m+' min':m?'faltam '+m+' min':seconds===1?'falta 1 s':'faltam '+seconds+' s'}

function progressLabel(percent){
  if(percent>0&&percent<1)return '<1%';
  return Math.max(0,Math.min(100,Math.floor(percent)))+'%';
}

function transferSourceText(entry){
  if(entry.local)return 'Origem: arquivos extraídos no PC';
  const host=entry.actualHost||entry.requestedHost;
  const archive=host==='archive.org'||host?.endsWith('.archive.org');
  const github=host==='github.com'||host?.endsWith('.githubusercontent.com');
  const domain=archive?'Internet Archive ('+host+')':github?'GitHub ('+host+')':host;
  return [
    entry.catalog?'Catálogo: '+entry.catalog:'',
    domain?'Servidor do arquivo: '+domain:''
  ].filter(Boolean).join(' · ');
}

function renderTransferSource(entry){if(envio)envio.origem=transferSourceText(entry)}

function transferCardLabel(entry){
  if(entry.phase==='extract')return 'Extraindo';
  if(entry.phase==='upload'||entry.local){
    return 'Enviando'+(Number.isFinite(entry.percent)?' '+progressLabel(entry.percent):'');
  }
  if(entry.phase==='download'){
    return 'Baixando'+(Number.isFinite(entry.percent)?' '+progressLabel(entry.percent):'');
  }
  return 'Preparando';
}

function syncTransferCards(){
  const transfers=[...desktopQueue.filter(job=>['queued','active','paused'].includes(job.status)),...(activeTransfer?[activeTransfer]:[])];
  // 2.3.0: sem downloads, só limpa os selos (antes procurava cada card na lista inteira a cada render).
  if(!transfers.length){for(const card of $$('.media-card.transfer-active',el.grid)){card.classList.toggle('transfer-active',false);const old=$('.card-transfer',card);if(old)old.replaceWith()}return}
  const byId=new Map(state.items.map(entry=>[entry.id,entry]));
  for(const card of $$('.media-card',el.grid)){
    const candidate=byId.get(card.dataset.id);
    const transfer=transfers.find(entry=>candidate&&entry.item&&(candidate.id===entry.item.id||sameGame(entry.item,candidate)));
    const isActive=Boolean(transfer);
    card.classList.toggle('transfer-active',isActive);
    const previous=$('.card-transfer',card);
    if(!isActive){previous?.remove();continue}
    const label=transfer.status==='queued'?'Na fila':transfer.status==='paused'?'Pausado':transferCardLabel(transfer);
    if(previous){previous.textContent=label;continue}
    const badge=document.createElement('span');
    badge.className='card-transfer';
    badge.textContent=label;
    card.append(badge);
  }
}

function startTransfer(title,message='Preparando arquivo…',{item,file,local=false,destino='',refazer=null}={}){
  if(activeTransfer){
    showDownloads(true);
    showToast('Já existe uma transferência em andamento.',true);
    return false;
  }
  let requestedHost='';
  try{if(item&&file)requestedHost=new URL(fileUrl(item,file)).hostname}catch{}
  const identity=item?{id:item.id,type:item.type,title:item.title,serial:item.serial,providerTitle:item.providerTitle}:null;
  const catalog=item?(file?.source==='official'?'Versão oficial':item.sourceId?'GitHub':'Internet Archive'):'';
  activeTransfer={title,startedAt:Date.now(),status:'active',item:identity,catalog,requestedHost,local,
    resume:item&&file?{item,file}:null};
  downloadHistory=[activeTransfer,...downloadHistory].slice(0,30);
  saveDownloadHistory();
  envio={nome:title,item,fase:message,estado:'ativo',pct:0,bytes:'',velocidade:'',falta:'',semPausa:local,destino:destino||(local?PS4:PC),refazer:refazer||(item&&file?()=>downloadDesktop(item,file):null)};
  renderTransferSource(activeTransfer);
  renderDesktopQueue();
  syncTransferCards();
  renderDownloadHistory();
  showToast('Transferência iniciada. Acompanhe na aba Downloads.');
  return true;
}

function endTransfer(status,message){
  if(!activeTransfer)return;
  activeTransfer.status=status;
  activeTransfer.message=message;
  if(status==='canceled')downloadHistory=downloadHistory.filter(entry=>entry!==activeTransfer);
  activeTransfer=null;
  syncTransferCards();
  saveDownloadHistory();
  if(status==='canceled')envio=null;
  else if(envio)Object.assign(envio,{estado:status==='done'?'pronto':'erro',fase:message,pct:null,bytes:'',mexendo:'',cancelando:false});
  renderDesktopQueue();renderDownloadHistory();
  if($('#downloadsPage').hidden&&status!=='canceled'){
    showToast(status==='done'?'Transferência concluída. Veja em Downloads.':'A transferência falhou. Veja o que fazer em Downloads.',status!=='done');
  }
}

function finishTransfer(message){endTransfer('done',message)}
function failTransfer(error){
  if(activeTransfer?.pauseRequested){activeTransfer.pauseRequested=false;pauseTransfer();return}   // o "erro" é a própria pausa
  endTransfer('error',metadataError(error));
}
function cancelTransfer(){endTransfer('canceled','Transferência cancelada.')}
function pauseTransfer(){
  if(!activeTransfer)return;
  activeTransfer.status='paused';activeTransfer.message='Pausado';activeTransfer.phase='paused';saveDownloadHistory();
  if(envio)Object.assign(envio,{estado:'espera',fase:activeTransfer.message,mexendo:''});
  renderDesktopQueue();showToast('Download pausado.');
}
async function pausaOuContinua(){
  if(!activeTransfer)return;
  if(activeTransfer.status==='paused'){
    const continua=envio?.refazer;if(!continua)return;
    downloadHistory=downloadHistory.filter(entry=>entry!==activeTransfer);saveDownloadHistory();activeTransfer=null;envio=null;
    await continua();return;
  }
  activeTransfer.pauseRequested=true;envio.mexendo='Pausando…';renderDesktopQueue();
  try{await window.desktop.pauseDownload()}
  catch{if(activeTransfer)activeTransfer.pauseRequested=false;if(envio)envio.mexendo='';renderDesktopQueue();showToast('Não foi possível pausar.',true)}
}
async function cancelaOuTira(){
  if(!activeTransfer){envio=null;renderDesktopQueue();return}
  if(activeTransfer.status==='paused'){cancelTransfer();return}
  envio.cancelando=true;renderDesktopQueue();
  try{await window.desktop.cancelDownload();cancelTransfer()}catch{failTransfer(new Error('Não foi possível cancelar a transferência.'))}
}

window.desktop.onProgress(progress=>{
  const queued=desktopQueue.find(job=>job.id===progress.jobId);
  if(queued){
    queued.phase=progress.phase;queued.done=progress.done||0;queued.total=progress.total||queued.total||0;queued.percent=progress.percent;
    if(progress.host)queued.actualHost=progress.host;
    if(queued.baseDone==null||queued.baseAt!==queued.startedAt){queued.baseDone=queued.done;queued.baseAt=queued.startedAt}const elapsed=Math.max(.2,(Date.now()-queued.startedAt)/1000);queued.speed=Math.max(0,queued.done-queued.baseDone)/elapsed;
    queued.message=progress.retry?progress.message+' '+progress.retry.reason+' Nova tentativa em '+progress.retry.waitSeconds+' s.'
      :progress.phase==='download'?'Baixando'+(progress.note?'. '+progress.note:''):progress.phase||'Em andamento…';
    guardaFilaLogo();pintaLogo('f:'+queued.id,()=>linhaDaFila(queued));marcaCartoesLogo();return;
  }
  if(!activeTransfer)return;
  activeTransfer.phase=progress.phase;
  activeTransfer.percent=progress.percent;
  if(progress.host&&activeTransfer.actualHost!==progress.host){
    activeTransfer.actualHost=progress.host;
    renderTransferSource(activeTransfer);
  }
  const phase=progress.phase==='upload'?'Enviando ao PS4 por FTP…'
    :progress.phase==='extract'?'Extraindo com 7-Zip…'
    :progress.operation?.startsWith('extract-')?'Baixando volume '+progress.operation.slice(8)
    :progress.retry?progress.message+' '+progress.retry.reason+' Nova tentativa em '+progress.retry.waitSeconds+' s.'
    :'Baixando'+(progress.note?'. '+progress.note:'');
  if(!envio)return;
  if(!envio.mexendo)envio.fase=phase;
  const bytes=progress.phase==='extract'?'':[
    formatBytes(progress.done),progress.total?formatBytes(progress.total):''
  ].filter(Boolean).join(' de ');
  setTransferProgress(progress.percent,bytes);
  if(progress.phase==='download'&&progress.done>0){
    // 2.8.7: a velocidade conta só o que foi baixado nesta sessão (não o .part retomado).
    if(activeTransfer.baseDone==null)activeTransfer.baseDone=progress.done;
    const elapsed=Math.max(.2,(Date.now()-activeTransfer.startedAt)/1000);
    const speed=Math.max(0,progress.done-activeTransfer.baseDone)/elapsed;
    envio.velocidade=formatBytes(speed)+'/s';
    envio.falta=progress.total&&speed>0?formatEta((progress.total-progress.done)/speed):'';
  }
  pintaLogo('envio',()=>envio?linhaEnvio():{chave:''});
  const label=transferCardLabel(activeTransfer);
  for(const badge of $$('.card-transfer',el.grid))if(badge.textContent!==label)badge.textContent=label;
});

// O andamento chega várias vezes por segundo: grava e atualiza os selos da Loja só de vez em quando.
let esperaGravar=0,esperaSelos=0;
function guardaFilaLogo(){if(!esperaGravar)esperaGravar=setTimeout(()=>{esperaGravar=0;saveDesktopQueue()},1000)}
function marcaCartoesLogo(){if(!esperaSelos)esperaSelos=setTimeout(()=>{esperaSelos=0;if(!$('#inicio').hidden)syncTransferCards()},500)}
window.addEventListener('beforeunload',saveDesktopQueue);
for(const button of $$('[data-download-tab]')){
  button.onclick=()=>setDownloadTab(button.dataset.downloadTab);
}
$('#downloadsVerLoja').addEventListener('click',()=>window.lumeNav.show('loja'));
saveDownloadHistory();
renderDownloadHistory();
refreshTorrentQueue();
setTimeout(pumpDesktopQueue,700);

// Se o aplicativo foi fechado com uma transferência ativa, o arquivo .part
// permanece no disco e o processo principal retoma via HTTP Range.
const pendingResume=downloadHistory.find(entry=>entry.status==='active'&&entry.resume?.item&&entry.resume?.file);
if(pendingResume){
  setTimeout(()=>{if(typeof downloadDesktop==='function'&&!activeTransfer)downloadDesktop(pendingResume.resume.item,pendingResume.resume.file)},700);
}
