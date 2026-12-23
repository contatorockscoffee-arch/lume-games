const {app,BrowserWindow,ipcMain,dialog,shell,powerSaveBlocker,session,protocol,net,safeStorage,nativeImage,nativeTheme}=require('electron');
const path=require('path');
const fs=require('fs');
const fsp=fs.promises;
const os=require('os');
const {randomUUID}=require('node:crypto');
const ftp=require('basic-ftp');
const {createUpdater}=require('./app-updater');
const {extractArchive}=require('./extract');
const {lookupWikiGames}=require('./wiki-metadata');
const {githubCatalogUrl,publicHttps}=require('./app/catalog-json');
const {createAparencia}=require('./aparencia');
const {registerFtpManager}=require('./ftp-manager');
const {registerRemotePlay}=require('./remote-play');
const {registerBartop}=require('./bartop');
const {registerTorrentEngine,erroDeRedePassageiro}=require('./torrent-engine');
// 3.1.8: falta de recurso de rede (ENOBUFS etc.) num timer do torrent não derruba o app; o resto continua indo para a caixa de erro.
process.on('uncaughtException',error=>{
  if(erroDeRedePassageiro(error)){console.warn('[lume] rede sem recurso no momento; seguindo:',error?.message||error);return}
  console.error(error);
  try{dialog.showErrorBox('Erro no Lume',String(error?.stack||error))}catch{}
});
const {createDownloader,archiveLogado}=require('./downloader');
const {createRenovador}=require('./link-lista');
const {createResolvedor}=require('./link-resolver');
const {registerRetroScheme,createRetro}=require('./retro');
const {createCloudSync}=require('./cloud-sync');
const {registerAdminCatalogo}=require('./admin-catalogo-main');
const {createLojaInfo}=require('./loja-info');
const {createOwnerCovers}=require('./owner-covers');
const {apagarDoDisco,alvoDaCopia}=require('./apagar-disco');
const {createCapasPacote}=require('./capas-pacote');
const {createCapasGuardadas,tipoDe,ESQUEMA:ESQUEMA_CAPA}=require('./capas-guardadas');
const {createCatalogValidator}=require('./catalog-validator');
const {createAcervo}=require('./acervo');
const {createContaCatalogo}=require('./conta-catalogo');
const {createCapasFalhas}=require('./capas-falhas');
const {linkWeb,travaNavegacao,createPastas}=require('./seguranca');
const {createCapasExtras,createContasCapa,doAmbiente}=require('./capas-extras');
const {registerTv}=require('./tv');
let cloudRef=null,ownerRef=null,packRef=null,extrasRef=null;      // preenchidos quando o app abre (o resto do arquivo consulta por aqui)

// Lume Retro: protocolo local para o emulador, as ROMs do usuário e as capas em cache.
registerRetroScheme(protocol);

// Dados do usuário em pasta própria (%APPDATA%/Lume Homebrew), separada do Lume original.
app.setName('Lume Homebrew');
// LUME_HOMEBREW_USER_DATA permite rodar testes com um perfil descartável.
app.setPath('userData',process.env.LUME_HOMEBREW_USER_DATA||path.join(app.getPath('appData'),'Lume Homebrew'));

// Biblioteca mutável do usuário. Em uma instalação no disco D:, a pasta fica
// ao lado do executável (D:\...\Lume Games Data), sem misturar downloads com
// os arquivos que o instalador atualiza. Se o diretório não for gravável
// (por exemplo, Program Files), usamos Documentos como fallback seguro.
let libraryRootCache='';
function canWriteDirectory(directory){
  try{
    fs.mkdirSync(directory,{recursive:true});
    const probe=path.join(directory,'.lume-write-test-'+process.pid);
    fs.writeFileSync(probe,'ok');fs.rmSync(probe,{force:true});
    return true;
  }catch{return false}
}
// 1.9.0: a pasta NÃO pode ficar dentro da pasta do programa. O instalador apaga a pasta do programa
// inteira ao atualizar (e a atualização agora é automática), o que levaria junto os downloads e as ROMs.
//   instalado: ao lado da pasta do programa  (…\Programs\Lume Games Data, D:\Jogos\Lume Games Data)
//   portátil:  ao lado do .exe portátil        (o process.execPath da portátil é uma pasta temporária)
// Se existir a pasta antiga dentro do programa (1.8.x instalada), ela é movida para o lugar novo.
function libraryPreferred(){
  if(!app.isPackaged)return '';
  if(process.env.PORTABLE_EXECUTABLE_DIR)return path.join(process.env.PORTABLE_EXECUTABLE_DIR,'Lume Games Data');
  const installDir=path.dirname(process.execPath);
  const preferred=path.join(path.dirname(installDir),'Lume Games Data');
  const legacy=path.join(installDir,'Lume Games Data');
  try{if(fs.existsSync(legacy)&&!fs.existsSync(preferred))fs.renameSync(legacy,preferred)}catch{}
  return preferred;
}
function libraryRoot(){
  if(libraryRootCache)return libraryRootCache;
  const fallback=path.join(app.getPath('documents'),'Lume Games Data');
  const preferred=libraryPreferred()||fallback;
  libraryRootCache=canWriteDirectory(preferred)?preferred:fallback;
  fs.mkdirSync(libraryRootCache,{recursive:true});
  return libraryRootCache;
}
function libraryDirectory(kind,consoleId){
  const root=libraryRoot();
  if(kind==='rom'){
    const safe=String(consoleId||'outros').toLowerCase().replace(/[^a-z0-9_-]/g,'-')||'outros';
    return path.join(root,'roms',safe);
  }
  if(kind==='homebrew')return path.join(root,'homebrew');
  if(kind==='pkg')return path.join(root,'ps4','pkg');
  return path.join(root,'downloads');
}

let mainWindow;
// Onde a tela pode mandar gravar: a biblioteca, a pasta padrão dos torrents e o que a pessoa escolheu num diálogo.
const pastas=createPastas({arquivo:()=>path.join(app.getPath('userData'),'pastas-escolhidas.json'),fixas:()=>[libraryRoot(),path.join(app.getPath('downloads'),'Lume')]});
// preload.js, antes dos scripts da tela: as pastas já salvas nos Ajustes (vale uma vez só)
ipcMain.on?.('pastas-migrar',(event,lista)=>{event.returnValue=pastas.migra(lista)});
// FTP do PS4: a pasta do PC se escolhe navegando dentro do app; para receber numa pasta nova, o sistema pergunta.
async function podeReceber(pasta){
  if(pastas.permite(pasta))return true;
  const r=await dialog.showMessageBox(mainWindow,{type:'question',buttons:['Cancelar','Salvar aqui'],defaultId:0,cancelId:0,noLink:true,title:'Lume',message:'Salvar os arquivos do PS4 nesta pasta?',detail:pasta});
  if(r.response!==1)return false;
  pastas.adiciona(pasta);return true;
}
const aparencia=createAparencia({app,ipcMain,nativeTheme});aparencia.register(()=>mainWindow);
const archiveSession=()=>session.fromPartition('persist:lume-archive');
const send=(channel,data)=>{if(mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.send(channel,data)};
const activeDownloadControllers=new Map();

function createWindow({show=true}={}){
  mainWindow=new BrowserWindow({
    width:1440,height:900,minWidth:960,minHeight:640,show,
    backgroundColor:aparencia.corDeFundo(),title:'Lume',icon:path.join(__dirname,'app','lume.png'),
    webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,backgroundThrottling:show}
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname,'app','index.html'));
  // Saiu da tela cheia por fora do app (ex.: atalho do Windows): o Big Picture desliga junto.
  mainWindow.on('leave-full-screen',()=>{mainWindow.webContents.setZoomFactor(1);send('big-picture',{on:false})});
  mainWindow.webContents.on('did-finish-load',()=>mainWindow.webContents.setZoomFactor(1));
  mainWindow.webContents.setWindowOpenHandler(({url})=>{const link=linkWeb(url);if(link)shell.openExternal(link);return{action:'deny'}});
  travaNavegacao(mainWindow.webContents);
}

// imagem que o nativeImage não abre (webp, avif, gif): a página desenha e devolve em PNG
async function converterImagem(buf){
  const tipo=tipoDe(buf);if(!tipo||!mainWindow||mainWindow.isDestroyed())return null;
  const b64=await mainWindow.webContents.executeJavaScript('(async()=>{try{const i=new Image();i.src='+JSON.stringify('data:'+tipo+';base64,'+buf.toString('base64'))+';await i.decode();const c=document.createElement("canvas");c.width=i.naturalWidth;c.height=i.naturalHeight;c.getContext("2d").drawImage(i,0,0);return c.toDataURL("image/png").split(",")[1]}catch{return ""}})()',true).catch(()=>'');
  return b64?Buffer.from(b64,'base64'):null;
}

// Capa escolhida vira JPG ou PNG de até 3 MB: é o que o PS4 e o Bartop abrem. Vem da tela (dados), de um endereço ou do banco do dono.
async function imagemEscolhida({dados,url,chave},capas,owner){
  let b=dados?Buffer.from(dados):url?await capas.pega(String(url)):chave?await owner.imagem(String(chave)):null;
  if(b&&!/png|jpeg/.test(tipoDe(b)))b=await converterImagem(b);
  if(!b)return null;
  const img=nativeImage.createFromBuffer(b);if(img.isEmpty())return null;
  const s=img.getSize(),e=Math.min(1,480/s.width,640/s.height);
  if(e===1&&b.length<=600*1024)return b;
  return img.resize({width:Math.max(1,Math.round(s.width*e)),height:Math.max(1,Math.round(s.height*e)),quality:'best'}).toJPEG(88);
}

// A lista deste PC (acervo.js) e o catálogo da conta (conta-catalogo.js): a tela pede por aqui.
function registrarCatalogoDaConta({cloud,capas,owner}){
  const pasta=()=>path.join(app.getPath('userData'),'acervo'),acervo=createAcervo({pasta});
  const conta=createContaCatalogo({pasta,cloud,lista:acervo.dados,guarda:acervo,avisar:send,imagem:a=>imagemEscolhida(a,capas,owner)});
  const teste=Boolean(process.env.LUME_CATALOGO_TESTE)||process.argv.includes('--gerar-capas-ci');   // lista inventada ou workflow das capas: nada vai para a conta
  let observa=null;
  const gravou=r=>{if(!teste&&!r.igual){clearTimeout(observa);observa=setTimeout(()=>{try{conta.observar()}catch(e){console.log('[catalogo] '+e.code)}},800)}return r};
  const pronto=(event,fn)=>{try{event.returnValue=fn()}catch(e){event.returnValue={erro:e.message}}};
  ipcMain.on('acervo-ler',event=>pronto(event,()=>{const c=teste?{}:conta.inicio();return {...acervo.ler(),conta:c}}));
  ipcMain.on('acervo-gravar-ja',(event,texto)=>pronto(event,()=>gravou(acervo.gravar(texto))));
  ipcMain.handle('acervo-gravar',(_e,texto)=>gravou(acervo.gravar(texto)));
  ipcMain.handle('conta-catalogo',async(_e,acao,args)=>{
    if(teste)return null;
    if(acao!=='responder')return conta.pedido(String(acao||''),args&&typeof args==='object'?args:{});
    return conta.responder(String(args?.escolha||''));
  });
  ipcMain.handle('capas-diagnostico',()=>capas.diagnostico());
  if(teste)return;
  const ligar=ms=>setTimeout(()=>conta.sincronizar().catch(()=>{}),ms);
  mainWindowPronta.then(()=>{ligar(4000);setInterval(()=>conta.sincronizar().catch(()=>{}),5*60e3)});
  contaRef=conta;
}
let contaRef=null,abriuJanela;const mainWindowPronta=new Promise(ok=>{abriuJanela=ok});

async function runCapasCi(owner){
  const saida=process.env.LUME_CAPAS_SAIDA||path.join(app.getPath('userData'),'capas-ci');
  const log=m=>console.log('[capas-ci] '+m);
  let code=1;
  try{
    createWindow({show:false});
    await new Promise(r=>mainWindow.webContents.once('did-finish-load',r));
    // a parte do app (renderer) espera as fontes, junta os itens com as mesmas chaves da Loja e busca as capas
    // limite de tempo: para a busca e exporta o que já achou (o banco é salvo; a próxima rodada continua)
    const limite=Number(process.env.LUME_CAPAS_LIMITE_MIN)||0,ate=limite>0?Date.now()+limite*60000:Infinity;
    if(limite>0)setTimeout(()=>{log('limite de tempo: parando a busca e exportando');owner.cancelar()},limite*60000).unref?.();
    // erros da parte do app vão para o log (só a mensagem; sem nomes do catálogo)
    mainWindow.webContents.on('console-message',(_e,level,message,line,source)=>{if(level>=3)log('renderer: '+String(message).slice(0,300)+' ('+path.basename(String(source||''))+':'+line+')')});
    const chamada='(async()=>{try{if(typeof window.lumeCapasCi!=="function")return {ok:false,erro:"lumeCapasCi não existe (owner-capas.js não carregou)"};return await window.lumeCapasCi('+JSON.stringify({refazerGeradas:process.env.LUME_CAPAS_REFAZER==='1'})+')}catch(e){return {ok:false,erro:String(e&&e.stack||e).slice(0,600)}}})()';
    const r=await mainWindow.webContents.executeJavaScript(chamada,true);
    log('busca terminou: '+(r&&r.ok?'ok':'falhou'));
    if(!r||!r.ok)throw new Error(r?.erro||'busca não terminou');
    const grandes=await owner.melhorar({ate});      // com o tempo que sobrou
    const d=await owner.exportar({alvo:'desktop',saida:path.join(saida,'desktop','capas')});
    const p=await owner.exportar({alvo:'ps4',saida:path.join(saida,'ps4','capas.pak')});
    log('pacotes gerados (resumo.json, só no Artifacts)');
    fs.writeFileSync(path.join(saida,'resumo.json'),JSON.stringify({em:new Date().toISOString(),busca:r,grandes,desktop:{capas:d.capas,imagens:d.imagens,gerados:d.gerados},ps4:{capas:p.capas,bytes:p.bytes}},null,2));
    // capas que o dono trocou: só estas podem mudar num pacote já publicado (tools/capas-pacote.mjs)
    fs.writeFileSync(path.join(saida,'trocadas.json'),JSON.stringify(Object.entries((await owner.load()).itens||{}).filter(([,e])=>e&&e.id&&(e.dono||e.manual)).map(([k])=>k)));
    // relatório para o dono (vai só para o Artifacts do workflow): itens que ficaram com capa gerada
    const db=await owner.load();
    const sem=Object.entries(db.itens||{}).filter(([,e])=>e&&e.estado==='gerada'&&!e.manual)
      .map(([k,e])=>[e.console||'',e.nome||'',k].join('\t')).sort();
    fs.writeFileSync(path.join(saida,'sem-capa.txt'),'console\tnome\tchave\n'+sem.join('\n')+'\n');
    code=0;
  }catch(error){log('erro: '+(error?.message||error))}
  app.exit(code);
}

app.whenReady().then(()=>{
  // 2.8.0: modo dono (owner.json em userData) e pacote de capas (extraResources\capas).
  const falhas=createCapasFalhas({arquivo:()=>path.join(app.getPath('userData'),'cache','capas-falhas.json')});   // uma lista só de capas que não baixaram
  // 3.1.3: IGDB, SteamGridDB e ScreenScraper, só com conta (variáveis LUME_* no workflow das capas ou Ajustes do dono)
  const contasCapa=createContasCapa({arquivo:()=>path.join(app.getPath('userData'),'fontes-capa.json'),safeStorage});
  const extras=extrasRef=createCapasExtras({contas:()=>({...contasCapa.ler(),...doAmbiente()})});
  const owner=ownerRef=createOwnerCovers({extras,falhas,converter:converterImagem,app,ipcMain,dialog,shell,nativeImage,getWindow:()=>mainWindow,libraryRoot,appRoot:__dirname});
  // electron . --exportar-capas --alvo desktop|ps4 [--saida <caminho>] [--biblioteca <Lume Games Data>]  (sem abrir janela)
  ipcMain.handle('owner-contas-capa',async(_e,novos,opts)=>{if(!owner.enabled())throw new Error('Modo dono desligado.');return novos||opts?.apagar?contasCapa.mudar(novos||{},{apagar:Boolean(opts?.apagar)}):contasCapa.estado()});
  if(process.argv.includes('--exportar-capas')){owner.exportCli(process.argv).then(code=>app.exit(code));return}
  const pack=packRef=createCapasPacote({app,ipcMain,appRoot:__dirname,ownerEnabled:owner.enabled,ownerLookup:owner.lookupUrl});
  const capas=createCapasGuardadas({pasta:()=>path.join(app.getPath('userData'),'cache','capas'),nativeImage,pacote:pack.lookup,falhas,daConta:caminho=>contaRef?contaRef.capa(caminho):null,geral:()=>cloud?._internals.apiUrl()||''});
  session.defaultSession.protocol.handle(ESQUEMA_CAPA,capas.responde);
  registerTv({app,ipcMain,net,session,dialog,shell,getWindow:()=>mainWindow,cloud:()=>cloudRef});   // 3.2.0: aba TV (listas M3U); 3.2.1: listas da conta
  // Saves na nuvem (conta Lume): sincroniza ao abrir o app, ao fechar um jogo e no botão "Sincronizar agora".
  let cloud=null;
  const retro=createRetro({app,ipcMain,BrowserWindow,shell,dialog,session,net,getWindow:()=>mainWindow,
    libraryRoot:()=>path.join(libraryRoot(),'roms'),onGameClosed:()=>cloud?.syncSoon(800,'jogo fechado'),
    som:aparencia.som,packageCover:pack.lookup,packageOnly:()=>!owner.enabled()});     // 2.9.0: quem não é dono só usa as capas do pacote
  cloud=createCloudSync({imagem:url=>imagemEscolhida({url},capas,owner),app,ipcMain,safeStorage,send,isPlaying:retro.isPlaying,onAccount:account=>owner.setAccount(account),onLogin:()=>contaRef?.logo(500)});
  cloudRef=cloud;
  retro.register();cloud.register();registrarCatalogoDaConta({cloud,capas,owner});
  // 2.9.4: electron . --gerar-capas-ci  (workflow "Capas - atualizar pacote"; precisa de LUME_CAPAS_CI=1).
  // Abre o app escondido, espera as fontes padrão sincronizarem, busca as capas que faltam (mesma busca do
  // modo dono) e exporta os dois pacotes em LUME_CAPAS_SAIDA (desktop/capas e ps4/capas.pak).
  if(process.argv.includes('--gerar-capas-ci')&&process.env.LUME_CAPAS_CI==='1'){runCapasCi(owner);return}
  createWindow();
  mainWindow.webContents.once('did-finish-load',()=>{cloud.syncSoon(1500,'abertura');abriuJanela()});
  app.on('before-quit',()=>falhas.gravar());
  app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)createWindow()})});
// 1.9.0: modo Big Picture (tela cheia com tudo maior, para usar no sofá com controle).
// O zoom acompanha a tela: ~1,1x em 1080p, mais em telas maiores (até 2x).
function bigPictureZoom(){
  const {screen}=require('electron');
  const w=screen.getDisplayMatching(mainWindow.getBounds()).size.width;
  return Math.min(2,Math.max(1.1,w/1720));
}
ipcMain.handle('big-picture',(_event,on)=>{
  if(!mainWindow||mainWindow.isDestroyed())return {on:false};
  on=Boolean(on);
  mainWindow.setFullScreen(on);
  const zoom=on?bigPictureZoom():1;
  mainWindow.webContents.setZoomFactor(zoom);
  return {on,zoom};
});
// 1.9.0: atualização automática com manifesto assinado (app-updater.js), igual ao PS4.
const updater=createUpdater({app,ipcMain,send,net});
updater.register();
app.whenReady().then(()=>{if(!process.argv.includes("--gerar-capas-ci"))updater.start()});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});

function safeFileName(name){return path.basename(name).replace(/[<>:"/\\|?*\x00-\x1F]/g,'_')}
// Downloads: lógica em downloader.js (tentativas automáticas, retomada pelo .part, fallback pkg-zone).
const isArchiveHost=url=>{const host=new URL(url).hostname;return host==='archive.org'||host.endsWith('.archive.org')};
const archiveConectado=async()=>archiveLogado(await archiveSession().cookies.get({domain:'archive.org'}));
// 3.1.4: link da lista que já responde 401/403/404/410: consulta de novo as listas de onde o item veio (só em memória).
// Ordem: as listas do próprio item (o app manda), o catálogo oficial (servidor lume-api) e as fontes padrão;
// item de ROM também consulta a lista de ROMs do repositório (a mesma que o PS4 consulta).
const LISTA_ROMS='https://raw.githubusercontent.com/contatorockscoffee-arch/lume-games/main/desktop/app/archive-roms.json';
async function lerListaRemota(url){
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error('HTTP '+response.status);
  return JSON.parse((await response.text()).replace(/^\uFEFF/,''));
}
function listasParaRenovar(alvo){
  const tipoDaLista=nome=>/dlc/i.test(nome)?'dlc':/update/i.test(nome)?'update':/^games$/i.test(nome)?'game':'';
  const listas=[],vistos=new Set();
  const poe=(id,rotulo,tipo,ler)=>{if(vistos.has(id))return;vistos.add(id);listas.push({id,rotulo,tipo,ler})};
  for(const fonte of Array.isArray(alvo?.fontes)?alvo.fontes:[]){
    const url=githubCatalogUrl(String(fonte||''));
    if(url)poe(url,new URL(url).hostname+new URL(url).pathname,'',()=>lerListaRemota(url));
  }
  if(cloudRef)poe('lume-oficial','catálogo oficial do Lume','',()=>cloudRef.catalog('ler'));
  if(alvo?.tipo==='rom')poe(LISTA_ROMS,'lista de ROMs do Lume','rom',()=>lerListaRemota(LISTA_ROMS));
  for(const [nome,url] of Object.entries(require('./app/default-sources')))
    if(/^https:/.test(url))poe(url,new URL(url).hostname+new URL(url).pathname,tipoDaLista(nome),()=>lerListaRemota(url));
  return listas;
}
const renovador=createRenovador({listas:listasParaRenovar,log:m=>console.log(m),ttl:5*60*1000})   // a consulta de antes de baixar reaproveita a lista por 5 min; depois de um erro, lê de novo;
const downloader=createDownloader({
  publicHttps,send,archiveConectado,renovarLink:args=>renovador.renovar(args),resolvedor:createResolvedor(),
  fetchFor:url=>isArchiveHost(url)?(input,init)=>archiveSession().fetch(input,init):fetch
});
// 2.8.5: "Cancelar" apaga o parcial (.part e .part.json). Quedas, falhas e "Pausar"
// continuam preservando o .part; só o cancelamento explícito (ou apagar na pasta) remove.
const cancelledDownloads=new Set();
async function removePartial(target){
  for(const file of [target+'.part',target+'.part.json'])
    await fsp.rm(file,{force:true,maxRetries:10,retryDelay:200}).catch(()=>{});
}
async function downloadTo(url,target,operation,originalName=target,jobId,extra={}){
  const controller=new AbortController();
  const key=jobId||randomUUID();
  activeDownloadControllers.set(key,controller);
  try{return await downloader.download(url,target,operation,originalName,jobId,controller.signal,extra)}
  finally{
    activeDownloadControllers.delete(key);
    // O downloader já fechou o arquivo quando a promessa termina.
    if(cancelledDownloads.delete(key))await removePartial(target);
  }
}
ipcMain.handle('cancel-download',async(_event,jobId)=>{
  const keys=jobId?[jobId]:[...activeDownloadControllers.keys()];
  for(const key of keys){const controller=activeDownloadControllers.get(key);if(controller){cancelledDownloads.add(key);controller.abort()}}
  return{ok:true};
});
// Cancelar um item que não está baixando (pausado/na fila): apaga o .part que
// download-file usaria para retomar (mesma pasta e mesmo nome de reserveDownloadPath).
ipcMain.handle('discard-partial',async(_event,{name,directory,libraryKind,consoleId})=>{
  const folder=await downloadFolder(directory,libraryKind,consoleId);
  const parsed=path.parse(safeFileName(String(name||'')));
  if(!parsed.base||parsed.base==='.'||parsed.base==='..')return{ok:false};
  for(let i=0;i<10000;i++){
    const file=path.join(folder,parsed.name+(i?' ('+i+')':'')+parsed.ext);
    if(reservedPaths.has(file.toLowerCase()))continue; // em uso por outro download
    try{await fsp.stat(file);continue}catch(error){if(error.code!=='ENOENT')return{ok:false}}
    await removePartial(file);
    return{ok:true};
  }
  return{ok:false};
});
ipcMain.handle('pause-download',async(_event,jobId)=>{if(jobId)activeDownloadControllers.get(jobId)?.abort();else for(const controller of activeDownloadControllers.values())controller.abort();return{ok:true}});

ipcMain.handle('archive-login',async()=>{
  const win=new BrowserWindow({width:1100,height:760,parent:mainWindow,modal:true,show:true,
    title:'Entrar no Internet Archive',webPreferences:{partition:'persist:lume-archive',contextIsolation:true,nodeIntegration:false}});
  await win.loadURL('https://archive.org/account/login.php');
  return new Promise(resolve=>{win.on('closed',()=>resolve({ok:true}))});
});
ipcMain.handle('archive-logout',async()=>{await archiveSession().clearStorageData({storages:['cookies']});return{ok:true}});
ipcMain.handle('archive-auth-status',async()=>{
  return{authenticated:await archiveConectado()};
});

let lastExtractedFolder;
function sevenZipPath(){return app.isPackaged?path.join(process.resourcesPath,'7zip','7z.exe'):path.join(__dirname,'vendor','7zip-full','7z.exe')}
const extractedFolders=new Set(),reservedPaths=new Set();
let awakeId=null;
ipcMain.on?.('queue-activity',(_event,active)=>{
  if(active&&awakeId===null)awakeId=powerSaveBlocker.start('prevent-app-suspension');
  if(!active&&awakeId!==null){powerSaveBlocker.stop(awakeId);awakeId=null}
});
ipcMain.handle('pick-download-folder',async()=>{
  const selected=await dialog.showOpenDialog(mainWindow,{
    title:'Pasta para os downloads da fila',properties:['openDirectory','createDirectory']
  });
  if(selected.canceled)return null;
  pastas.adiciona(selected.filePaths[0]);
  return selected.filePaths[0];
});
ipcMain.handle('library-info',async()=>({root:libraryRoot(),pkg:libraryDirectory('pkg'),homebrew:libraryDirectory('homebrew'),roms:libraryDirectory('rom')}));
async function downloadFolder(folder,kind,consoleId){
  if(folder)pastas.confere(folder);                  // antes de criar qualquer coisa
  const target=folder||libraryDirectory(kind,consoleId);
  await fsp.mkdir(target,{recursive:true});
  if(!path.isAbsolute(target)||(await fsp.stat(target)).isDirectory()===false){
    throw new Error('A pasta de downloads não está disponível.');
  }
  return target;
}
async function reserveDownloadPath(folder,name){
  const parsed=path.parse(safeFileName(name));
  if(!parsed.base||parsed.base==='.'||parsed.base==='..')throw new Error('Nome de arquivo inválido.');
  for(let i=0;i<10000;i++){
    const file=path.join(folder,parsed.name+(i?' ('+i+')':'')+parsed.ext);
    const key=file.toLowerCase();
    if(reservedPaths.has(key))continue;
    reservedPaths.add(key);
    try{await fsp.stat(file)}
    catch(error){
      if(error.code==='ENOENT')return {file,key};
      reservedPaths.delete(key);
      throw error;
    }
    reservedPaths.delete(key);
  }
  throw new Error('Não foi possível reservar um nome de arquivo.');
}
async function extractedFiles(folder){
  const files=[];
  async function visit(directory){
    for(const entry of await fsp.readdir(directory,{withFileTypes:true})){
      const file=path.join(directory,entry.name);
      if(entry.isDirectory())await visit(file);
      else if(entry.isFile())files.push({relative:path.relative(folder,file),size:(await fsp.stat(file)).size});
    }
  }
  await visit(folder);
  return files;
}

async function localCopyExists(copy){
  if(!copy||typeof copy.path!=='string'||!path.isAbsolute(copy.path))return false;
  try{
    if(copy.files){
      const entries=copy.files;
      if(!Array.isArray(entries)||!entries.length)return false;
      if(!(await fsp.stat(copy.path)).isDirectory())return false;
      for(const entry of entries){
        if(!entry.relative||path.isAbsolute(entry.relative)||entry.relative.split(/[\\/]/).includes('..'))return false;
        const actual=await fsp.stat(path.join(copy.path,entry.relative));
        if(!actual.isFile()||actual.size!==entry.size)return false;
      }
      return true;
    }
    const actual=await fsp.stat(copy.path);
    return actual.isFile()&&actual.size===copy.size;
  }catch{return false}
}

// Jogos: abre no Explorer a pasta de um homebrew baixado (só se a cópia ainda existir).
ipcMain.handle('show-local-copy',async(_event,copy)=>{
  if(!await localCopyExists(copy))return false;
  // Só abre PASTA (com a barra no fim, o Windows não troca por um .exe/.bat de mesmo nome); arquivo só é mostrado.
  if(copy.files){
    if(process.platform==='darwin'&&/\.app[\\/]*$/i.test(copy.path))return false;
    shell.openPath(path.join(copy.path,path.sep));
  }else shell.showItemInFolder(copy.path);
  return true;
});
// 3.1.4: "Apagar do disco" para o que foi baixado. Só dentro da pasta do Lume (apagar-disco.js); saves ficam.
ipcMain.handle('delete-local-copy',async(_event,copy)=>{
  const alvo=alvoDaCopia(copy);
  if(!alvo)throw new Error('Arquivo inválido.');
  return apagarDoDisco(alvo,[libraryRoot()],{protegidos:[path.join(app.getPath('userData'),'retro')]});
});
ipcMain.handle('check-local-copies',async(_event,copies)=>{
  if(!Array.isArray(copies))return [];
  const results=[];
  for(const copy of copies)results.push(await localCopyExists(copy));
  return results;
});
ipcMain.handle('download-extract',async(_event,{id,names,urls,jobId,directory})=>{
  const linked=Array.isArray(urls);
  if(!Array.isArray(names)||!names.length||
     (linked?(urls.length!==names.length||urls.some(url=>!publicHttps(url))):!(/^[a-z0-9._-]+$/i.test(id)))) {
    throw new Error('Conjunto de arquivos inválido.');
  }
  let folder;
  try{
    const chosen=jobId?{filePaths:[await downloadFolder(directory)]}:await dialog.showOpenDialog(mainWindow,{
      title:'Escolher onde salvar e extrair',properties:['openDirectory','createDirectory']
    });
    if(chosen.canceled||!chosen.filePaths.length)return{canceled:true};
    if(!jobId)pastas.adiciona(chosen.filePaths[0]);
    const filenames=names.map(safeFileName);
    if(filenames.some(name=>!name||name==='.'||name==='..'||/[. ]$/.test(name)) ||
       new Set(filenames.map(name=>name.toLowerCase())).size!==filenames.length){
      throw new Error('Os nomes dos volumes são incompatíveis com o Windows.');
    }
    folder=await fsp.mkdtemp(path.join(chosen.filePaths[0],'Meu Acervo - '));
    const volumes=path.join(folder,'Volumes');
    await fsp.mkdir(volumes);
    for(const [index,name] of names.entries()){
      const url=linked?urls[index]:'https://archive.org/download/'+encodeURIComponent(id)+'/'+name.split('/').map(encodeURIComponent).join('/');
      await downloadTo(url,path.join(volumes,filenames[index]),'extract-'+(index+1)+'/'+names.length,filenames[index],jobId);
    }
    const destination=path.join(folder,'Extraído');
    const staging=path.join(folder,'Extração em andamento');
    await fsp.mkdir(staging);
    send('transfer-progress',{jobId,phase:'extract',done:0,percent:null});
    await extractArchive(sevenZipPath(),path.join(volumes,filenames[0]),staging);
    await fsp.rename(staging,destination);
    lastExtractedFolder=destination;
    extractedFolders.add(destination);
    return{ok:true,path:destination,copy:{path:destination,files:await extractedFiles(destination)}};
  }catch(error){
    throw new Error(error.message+(folder?' Pasta da operação: '+folder:''));
  }
});

ipcMain.handle('read-github-catalog',async(_event,input)=>{
  const url=githubCatalogUrl(input);
  if(!url)throw new Error('Informe um link válido para o JSON no GitHub.');
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw new Error('O GitHub respondeu com HTTP '+response.status+'. Confira se o arquivo é público.');
  const limit=16*1024*1024;
  const chunks=[];
  let size=0;
  if(!response.body)throw new Error('O GitHub devolveu um arquivo vazio.');
  for await(const chunk of response.body){
    size+=chunk.length;
    if(size>limit)throw new Error('O catálogo JSON ultrapassa 16 MB.');
    chunks.push(chunk);
  }
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,''))}
  catch{throw new Error('O arquivo do GitHub não contém JSON válido.')}
});
ipcMain.handle('read-packaged-catalog',async()=>{
  const file=path.join(__dirname,'app','archive-roms.json');
  const text=await fsp.readFile(file,'utf8');
  try{return JSON.parse(text.replace(/^\uFEFF/,''))}
  catch{throw new Error('O catálogo ROM empacotado está inválido.')}
});
function validateFtp(config){
  if(!config?.host)throw new Error('Informe o IP do PS4.');
  return{host:String(config.host),port:Number(config.port)||2121,user:String(config.user||'anonymous'),password:String(config.password||''),secure:Boolean(config.secure)};
}
// 2.2.0: conexão com prazo de 10 s e mensagem clara (antes ficava "Conectando…" por ~20 s com IP errado).
async function connectFtp(config){
  const options=validateFtp(config);
  const client=new ftp.Client(20000);
  client.ftp.verbose=false;
  let timer;
  try{
    await Promise.race([client.access(options),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(`O PS4 não respondeu em ${options.host}:${options.port} em 10 s. Confira o IP na tela do PS4 e se o FTP (GoldHEN/etaHEN) está ligado.`)),10000)})]);
    return client;
  }catch(error){
    client.close();
    if(/ECONNREFUSED/.test(error?.code||error?.message||''))throw new Error(`${options.host}:${options.port} recusou a conexão. O FTP do PS4 está ligado nessa porta?`);
    if(/EHOSTUNREACH|ENETUNREACH/.test(error?.code||error?.message||''))throw new Error(`${options.host} não está acessível na rede. PC e PS4 estão na mesma rede?`);
    throw error;
  }finally{clearTimeout(timer)}
}

registerFtpManager({ipcMain,shell,app,connect:connectFtp,send,podeReceber});
// 2.2.0: Remote Play dentro do Lume (remote-play.js + vendor/remote-play/lume-rp-host.exe).
registerRemotePlay({ipcMain,app,shell,getWindow:()=>mainWindow,send});
registerBartop({ipcMain,app,safeStorage,send});   // 2.9.10: a tela do Bartop dentro do Lume
// 2.9.7: torrent de compactado pode extrair ao terminar (mesmo 7-Zip do download direto).
registerTorrentEngine({ipcMain,app,getWindow:()=>mainWindow,extractTool:sevenZipPath,extractArchive,openPath:folder=>shell.openPath(folder),confereDestino:pastas.confere});
// 2.9.6: Administração do catálogo oficial (só modo dono): planilha, varredura de links e capas.
registerAdminCatalogo({ipcMain,dialog,getWindow:()=>mainWindow,allowed:()=>ownerRef?.enabled()===true});
// 2.7.0: descrição curta em português buscada na Wikipédia (pt; se só houver em inglês, fica para o Claude Code traduzir).
createLojaInfo({app,ipcMain,shell,getWindow:()=>mainWindow,allowed:()=>ownerRef?.enabled()===true,packageDescriptions:()=>packRef?.descricoes()||{}});
createCatalogValidator({app,ipcMain,shell,getWindow:()=>mainWindow});

ipcMain.handle('read-lume-v2-catalog',async(_event,source='consolidado')=>{
  const file=source==='legacy'
    ? path.join(__dirname,'app','archive-roms.json')
    : path.join(__dirname,'app','lume-catalogs',source==='pegasus'?'pegasus.metadata.json':source==='archive-funcionando'?'archive-funcionando.metadata.json':source==='torrent-verificado'?'torrent-verificado.metadata.json':'consolidado.metadata.json');
  const text=await fsp.readFile(file,'utf8');
  return JSON.parse(text);
});

// 2.5.0: catálogo INVENTADO para testes e capturas (LUME_CATALOGO_TESTE=<arquivo .json com uma lista de itens>).
// Com ele, o app não carrega as fontes nem o catálogo de verdade.
ipcMain.handle('read-test-catalog',async()=>{
  const file=process.env.LUME_CATALOGO_TESTE;if(!file)return null;
  try{const data=JSON.parse(await fsp.readFile(file,'utf8'));return Array.isArray(data)?data:null}catch{return null}
});

ipcMain.handle('ftp-test',async(_e,config)=>{
  const client=await connectFtp(config);
  try{return{ok:true,message:'PS4 conectado com sucesso.'}}finally{client.close()}
});

ipcMain.handle('download-file',async(_e,{url,name,jobId,directory,titleId,libraryKind,consoleId,renova})=>{
  // renova: o que identifica o item para achar o link novo; o app avisa a fila quando a URL troca
  const alvo=renova&&typeof renova==='object'?{codigo:String(renova.codigo||titleId||''),nome:String(renova.nome||''),arquivo:String(renova.arquivo||name||''),tipo:String(renova.tipo||''),versao:String(renova.versao||''),console:String(renova.console||''),fontes:Array.isArray(renova.fontes)?renova.fontes.slice(0,40).map(String):[]}:undefined;
  const onUrl=novo=>send('link-renovado',{jobId,url:novo});
  if(jobId){
    const {file,key}=await reserveDownloadPath(await downloadFolder(directory,libraryKind,consoleId),name);
    try{
      await downloadTo(url,file,'pc',name,jobId,{titleId,alvo,onUrl});
      return {ok:true,path:file,copy:{path:file,size:(await fsp.stat(file)).size}};
    }finally{reservedPaths.delete(key)}
  }
  const chosen=await dialog.showSaveDialog(mainWindow,{title:'Salvar no computador',defaultPath:safeFileName(name)});
  if(chosen.canceled||!chosen.filePath)return{canceled:true};
  const operation=`pc-${Date.now()}`;
  await downloadTo(url,chosen.filePath,operation,name,undefined,{titleId});
  return{ok:true,path:chosen.filePath,copy:{path:chosen.filePath,size:(await fsp.stat(chosen.filePath)).size}};
});

ipcMain.handle('send-to-ps4',async(_e,{url,name,config,jobId,titleId})=>{
  const operation=`ps4-${Date.now()}`;
  const tempDir=await fsp.mkdtemp(path.join(os.tmpdir(),'meu-acervo-'));
  const tempFile=path.join(tempDir,safeFileName(name));
  let client;
  try{
    await downloadTo(url,tempFile,operation,name,jobId,{titleId});
    client=await connectFtp(config);
    const remoteBase=String(config.remotePath||'/data/pkg').replace(/\\/g,'/');
    await client.ensureDir(remoteBase);
    const total=(await fsp.stat(tempFile)).size;let uploaded=0;
    client.trackProgress(info=>{uploaded=info.bytesOverall;send('transfer-progress',{jobId,operation,phase:'upload',done:uploaded,total,percent:total?Math.min(100,Math.round(uploaded/total*100)):null})});
    await client.uploadFrom(tempFile,safeFileName(name));
    client.trackProgress();
    return{ok:true,remotePath:`${remoteBase.replace(/\/$/,'')}/${safeFileName(name)}`};
  }finally{
    if(client)client.close();
    await fsp.rm(tempDir,{recursive:true,force:true}).catch(()=>{});
  }
});

let uploadingExtracted=false;
ipcMain.handle('send-extracted-to-ps4',async(_event,config,options={})=>{
  const selectedFolder=options.path||lastExtractedFolder;
  if(!selectedFolder||!extractedFolders.has(selectedFolder))throw new Error('Extraia um arquivo no PC antes de enviar.');
  if(uploadingExtracted)throw new Error('Já existe um envio em andamento.');
  uploadingExtracted=true;
  let client;
  try{
    const folder=await fsp.realpath(selectedFolder);
    const chosen=await dialog.showOpenDialog(mainWindow,{
      title:'Escolher arquivos extraídos para enviar ao PS4',
      defaultPath:folder,properties:['openFile','multiSelections']
    });
    if(chosen.canceled||!chosen.filePaths.length)return {canceled:true};
    const files=[];
    for(const file of chosen.filePaths){
      const actual=await fsp.realpath(file);
      const relative=path.relative(folder,actual);
      if(!relative||path.isAbsolute(relative)||relative.split(path.sep)[0]==='..'){
        throw new Error('Escolha arquivos dentro da pasta extraída.');
      }
      const stat=await fsp.stat(actual);
      if(!stat.isFile())throw new Error('Selecione arquivos válidos para enviar.');
      files.push({path:actual,name:path.basename(actual),size:stat.size});
    }
    if(new Set(files.map(file=>file.name.toLowerCase())).size!==files.length){
      throw new Error('Selecione arquivos com nomes diferentes.');
    }
    client=await connectFtp(config);
    const remoteBase=String(config.remotePath||'/data/pkg').replace(/\\/g,'/');
    await client.ensureDir(remoteBase);
    const total=files.reduce((sum,file)=>sum+file.size,0);
    client.trackProgress(info=>send('transfer-progress',{
      jobId:options.jobId,phase:'upload',done:info.bytesOverall,total,
      percent:total?Math.min(100,Math.round(info.bytesOverall/total*100)):null
    }));
    for(const file of files)await client.uploadFrom(file.path,file.name);
    return {ok:true,count:files.length,remotePath:remoteBase};
  }finally{
    if(client)client.close();
    uploadingExtracted=false;
  }
});

async function exportJson(data,title,defaultPath){
  const chosen=await dialog.showSaveDialog(mainWindow,{title,defaultPath,filters:[{name:'Catálogo JSON',extensions:['json']}]});
  if(chosen.canceled||!chosen.filePath)return{canceled:true};
  await fsp.writeFile(chosen.filePath,JSON.stringify(data,null,2),'utf8');
  return{ok:true,path:chosen.filePath};
}
ipcMain.handle('export-catalog',(_e,data)=>exportJson(data,'Exportar catálogo','meu-acervo-catalogo.json'));
ipcMain.handle('export-ps4-catalog',(_e,data)=>exportJson(data,'Exportar lista PKG do PS4','meu-acervo-ps4.json'));

ipcMain.handle('open-external',(_e,url)=>{
  const destination=publicHttps(url);
  if(destination)return shell.openExternal(destination);
});

ipcMain.handle('game-metadata',async(_event,{key,title,ps4,serial})=>{
  if(ownerRef?.enabled()!==true)return [];      // 2.9.0: só a conta dona consulta Wikipédia/PlayStation Store/TheGamesDB/IGDB/SteamGridDB
  if(ps4){
    try{
      const games=await lookupPlaystationStore(serial||title);
      if(games.some(game=>game.cover))return games;
    }catch{/* Store metadata is an optional authoritative cover provider. */}
  }
  if(key){
    try{
      const games=await lookupTheGamesDb(key,title,ps4);
      if(games.some(game=>game.cover))return games;
    }catch{
      // Keep cover synchronization available if the provider rejects the key.
    }
  }
  // 3.1.3: IGDB e SteamGridDB pelo nome (só com conta cadastrada; o nome precisa bater)
  try{
    const games=await extrasRef?.porNome(title,{console:ps4?'ps4':''});
    if(games?.length)return games;
  }catch{/* fonte extra fora do ar: segue para a Wikipédia */}
  return lookupWikiGames(title);
});

// Fonte oficial de capas/metadados: endpoint público usado pela PlayStation Store.
// O CUSA é suficiente para consultar a capa selecionada pela Sony, sem baixar o conteúdo.
async function lookupPlaystationStore(title){
  const serial=String(title||'').match(/\bCUSA\d{5}\b/i)?.[0]?.toUpperCase();
  if(!serial)return [];
  const regions=[['us','en'],['br','pt']];
  for(const [country,language] of regions){
    const url=`https://store.playstation.com/store/api/chihiro/00_09_000/titlecontainer/${country}/${language}/999/${serial}_00`;
    const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(12000)});
    if(!response.ok)continue;
    const data=await response.json();
    const images=Array.isArray(data.images)?data.images:[];
    const cover=(images.find(image=>Number(image.type)===10)||images.find(image=>image?.url))?.url||'';
    if(cover)return [{id:'sony:'+serial,title:data.title_name||data.name||title,description:data.long_desc||data.short_name||'',date:String(data.release_date||''),platform:'PS4',cover:cover.startsWith('https://')?cover:'',sourceUrl:`https://store.playstation.com/${country}-${language}/concept/${serial}_00`}];
  }
  return [];
}

async function lookupTheGamesDb(key,title,ps4){
  const query=new URLSearchParams({apikey:key,name:title,include:'boxart,platform',fields:'overview,platform'});
  if(ps4)query.set('filter[platform]','4919');
  let response;
  try{
    response=await fetch('https://api.thegamesdb.net/v1/Games/ByGameName?'+query,{
      redirect:'error',signal:AbortSignal.timeout(15000)
    });
  }catch{throw new Error('O TheGamesDB está indisponível. Tente novamente.')}
  if(!response.ok)throw new Error(response.status===403||response.status===429
    ?'Confira a chave ou o limite de consultas do TheGamesDB.'
    :'O TheGamesDB respondeu com HTTP '+response.status+'.');
  const result=await response.json();
  const images=result.include?.boxart;
  const base=images?.base_url?.medium||images?.base_url?.original;
  return (result.data?.games||[]).map(game=>{
    const art=(images?.data?.[game.id]||[]).find(image=>image.side==='front');
    const secureBase=base?.replace(/^http:/,'https:');
    const cover=secureBase&&art?.filename?new URL(art.filename,secureBase).href:'';
    return {
      id:game.id,title:game.game_title,description:game.overview||'',date:game.release_date||'',
      platform:result.include?.platform?.data?.[game.platform]?.name||'Plataforma '+game.platform,
      cover:cover.startsWith('https://')?cover:''
    };
  });
}
