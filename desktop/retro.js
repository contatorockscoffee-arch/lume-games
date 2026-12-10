// Lume Retro (desktop): biblioteca de backups do PRÓPRIO usuário + emulação embutida (EmulatorJS).
// O app nunca baixa ROMs/jogos: só lê as pastas locais. A internet é usada apenas para capas
// (libretro-thumbnails, mesmo esquema de nomes do RetroArch), que ficam em cache no PC.
const path=require('path');
const fs=require('fs');
const fsp=fs.promises;
const crypto=require('crypto');
const {pathToFileURL}=require('url');

const SCHEME='lume-retro';
const {CONSOLES}=require('./retro-consoles');
const {spawn}=require('child_process');
const {apagarDoDisco,alvoDoJogo}=require('./apagar-disco');
const {scanFolder,arquivosDoConsole}=require('./retro-scan');
const {prepareEmulator,readiness}=require('./emu-setup');
const botoes=require('./app/retro/botoes.js');
const estados=require('./app/retro/estados.js');
const ARCHIVES=['zip','7z'];
const REGION_ORDER=['USA','World','Brazil','Europe'];
const byId=Object.fromEntries(CONSOLES.map(c=>[c.id,c]));

const stripTags=name=>String(name).replace(/\s*[([][^)\]]*[)\]]/g,'').trim();
const normalize=name=>stripTags(name).toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'');
// Mesmo tratamento do RetroArch para nomes de miniaturas.
const thumbName=name=>String(name).replace(/[&*/:`<>?\\|"]/g,'_');
const regionRank=name=>{
  const tags=(String(name).match(/\(([^)]*)\)/g)||[]).join(' ');
  const index=REGION_ORDER.findIndex(region=>new RegExp('\\b'+region+'\\b','i').test(tags));
  return index<0?REGION_ORDER.length:index;
};
const bestByRegion=list=>[...list].sort((a,b)=>regionRank(a)-regionRank(b)||a.length-b.length)[0];
const hash=text=>crypto.createHash('sha1').update(text).digest('hex');

function registerRetroScheme(protocol){
  protocol.registerSchemesAsPrivileged([{scheme:SCHEME,privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}},
    {scheme:'lume-capa',privileges:{standard:true,secure:true}},   // capas-guardadas.js (o Electron só aceita uma chamada desta)
    {scheme:'lume-tv',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}}]);   // 3.2.0: canais da TV (tv.js)
}

function createRetro({app,ipcMain,BrowserWindow,shell,dialog,session,net,getWindow,onGameClosed=()=>{},som=()=>({volume:4,mudo:false}),packageCover=()=>'',packageOnly=()=>false,libraryRoot:libraryRootProvider=()=>path.join(app.getPath('documents'),'Lume','roms')}){
  const root=path.join(__dirname,'app','retro');
  const dataDir=()=>path.join(app.getPath('userData'),'retro');
  const configFile=()=>path.join(dataDir(),'config.json');
  let config=null;
  const games=new Map();           // id -> jogo encontrado na última leitura das pastas
  const players=new Map();         // webContents.id -> id do jogo aberto naquela janela
  const playing=new Map();         // webContents.id -> console/base do jogo aberto (para a nuvem)
  const dbCache=new Map();         // console -> {exact:Map, loose:Map}
  const indexCache=new Map();      // repo -> Promise<string[]> (nomes de capas disponíveis)
  let misses=null;

  async function loadConfig(){
    if(config)return config;
    try{config=JSON.parse(await fsp.readFile(configFile(),'utf8'))}catch{config={}}
    // 1.9.0: um caminho salvo dentro da pasta do programa (1.8.x instalada) vai para o lugar novo (main.js libraryRoot).
    const legacy=app.isPackaged&&!process.env.PORTABLE_EXECUTABLE_DIR?path.join(path.dirname(process.execPath),'Lume Games Data'):'';
    if(legacy&&config.romRoot&&path.resolve(config.romRoot).toLowerCase().startsWith(path.resolve(legacy).toLowerCase()))config.romRoot='';
    if(!config.romRoot)config.romRoot=libraryRootProvider();
    return config;
  }
  // ---------- Pastas e discos escaneados (os arquivos ficam onde estão; o Lume só lembra onde)
  const sourcesFile=()=>path.join(dataDir(),'fontes.json');
  let sources=null;
  async function loadSources(){if(sources)return sources;try{sources=JSON.parse(await fsp.readFile(sourcesFile(),'utf8')).sources||[]}catch{sources=[]}return sources}
  async function saveSources(){await fsp.mkdir(dataDir(),{recursive:true});await fsp.writeFile(sourcesFile()+'.tmp',JSON.stringify({sources},null,1));await fsp.rename(sourcesFile()+'.tmp',sourcesFile())}
  const online=async dir=>{try{return (await fsp.stat(dir)).isDirectory()}catch{return false}};
  async function saveConfig(){await fsp.mkdir(dataDir(),{recursive:true});await fsp.writeFile(configFile(),JSON.stringify(config,null,2))}

  async function ensureFolders(romRoot){
    for(const c of CONSOLES)await fsp.mkdir(path.join(romRoot,c.id),{recursive:true});
  }

  // ---------- Informações dos jogos (TSV: key, title, genre, developer, year, players, boxart, summary)
  async function db(consoleId){
    if(dbCache.has(consoleId))return dbCache.get(consoleId);
    const exact=new Map(),loose=new Map();
    try{
      const text=await fsp.readFile(path.join(root,'db',consoleId+'.tsv'),'utf8');
      for(const line of text.split(/\r?\n/)){
        if(!line)continue;
        const [key,title,genre,developer,year,playersCount,boxart,summary]=line.split('\t');
        const row={key,title:title||key,genre,developer,year,players:playersCount,boxart:boxart==='1',summary};
        exact.set(key.toLowerCase(),row);
        const n=normalize(consoleId==='arcade'?row.title:key);
        if(n){if(!loose.has(n))loose.set(n,[]);loose.get(n).push(row)}
      }
    }catch{}
    const entry={exact,loose};
    dbCache.set(consoleId,entry);
    return entry;
  }
  async function lookupInfo(consoleId,base){
    const {exact,loose}=await db(consoleId);
    const hit=exact.get(base.toLowerCase());
    if(hit)return hit;
    if(consoleId==='arcade')return null;
    const candidates=loose.get(normalize(base));
    if(!candidates?.length)return null;
    const best=bestByRegion(candidates.map(row=>row.key));
    return candidates.find(row=>row.key===best);
  }

  // ---------- Leitura das pastas
  function acceptsFile(consoleDef,name){
    const ext=path.extname(name).slice(1).toLowerCase();
    if(!consoleDef.ext.length)return ARCHIVES.includes(ext);              // fliperama: só .zip/.7z
    if(/\(track\s*(?:[2-9]|\d{2,})\)/i.test(name)&&['bin','iso'].includes(ext))return false; // faixas extras de CD
    if(consoleDef.bios?.files.some(b=>b.toLowerCase()===name.toLowerCase()))return false;      // a BIOS não é jogo
    return consoleDef.ext.includes(ext)||ARCHIVES.includes(ext);
  }
  async function scan(){
    const {romRoot}=await loadConfig();
    await ensureFolders(romRoot);
    games.clear();
    const list=[];
    for(const c of CONSOLES){
      for(const entry of await arquivosDoConsole(path.join(romRoot,c.id),{ps3:c.folders==='ps3',cue:c.ext.includes('cue')})){
        const file=entry.file;
        if(entry.folder){
          const eboot=file,stat=await fsp.stat(eboot),id=hash(c.id+'/'+entry.rel).slice(0,20),info=await lookupInfo(c.id,entry.name);
          const game={id,console:c.id,consoleLabel:c.label,consoleName:c.name,file:entry.name,base:entry.name,size:stat.size,mtime:stat.mtimeMs,
            title:info?stripTags(info.title)||info.title:stripTags(entry.name)||entry.name,fullTitle:info?.title||entry.name,genre:info?.genre||'',
            developer:info?.developer||'',year:info?.year||'',players:info?.players||'',summary:info?.summary||'',matchedKey:info?.key||'',hasBoxart:info?info.boxart:null};
          games.set(id,{...game,path:eboot});list.push(game);continue;
        }
        if(!acceptsFile(c,entry.name))continue;
        let stat;try{stat=await fsp.stat(file)}catch{continue}
        const base=entry.name.slice(0,-path.extname(entry.name).length);
        const info=await lookupInfo(c.id,base);
        const id=hash(c.id+'/'+entry.rel).slice(0,20);   // na raiz do console é o mesmo id de antes (saves e favoritos continuam)
        const game={
          id,console:c.id,consoleLabel:c.label,consoleName:c.name,file:entry.name,base,size:stat.size,mtime:stat.mtimeMs,
          title:info?(c.id==='arcade'?info.title:stripTags(info.title)||info.title):stripTags(base)||base,
          fullTitle:info?.title||base,genre:info?.genre||'',developer:info?.developer||'',year:info?.year||'',
          players:info?.players||'',summary:info?.summary||'',matchedKey:info?.key||'',hasBoxart:info?info.boxart:null
        };
        games.set(id,{...game,path:file});
        list.push(game);
      }
    }
    const seen=new Set(list.map(g=>g.console+'/'+g.file.toLowerCase()));
    const sourceInfo=[];
    for(const src of await loadSources()){
      const isOnline=await online(src.path);
      sourceInfo.push({id:src.id,path:src.path,online:isOnline,count:src.games.length,unknownCount:src.unknownCount||0,scannedAt:src.scannedAt});
      if(!isOnline)continue;
      for(const item of src.games){
        const c=byId[item.console];if(!c)continue;
        const key=c.id+'/'+item.file.toLowerCase();if(seen.has(key))continue;seen.add(key);
        const base=item.folder?item.file:item.file.slice(0,-path.extname(item.file).length);
        const info=await lookupInfo(c.id,base);
        const id=hash('fonte/'+item.path).slice(0,20);
        const game={id,console:c.id,consoleLabel:c.label,consoleName:c.name,file:item.file,base,size:item.size,mtime:0,
          title:info?(c.id==='arcade'?info.title:stripTags(info.title)||info.title):stripTags(base)||base,
          fullTitle:info?.title||base,genre:info?.genre||'',developer:info?.developer||'',year:info?.year||'',
          players:info?.players||'',summary:info?.summary||'',matchedKey:info?.key||'',hasBoxart:info?info.boxart:null,
          source:src.path,location:item.folder?path.dirname(path.dirname(path.dirname(item.path))):item.path};
        games.set(id,{...game,path:item.path});list.push(game);
      }
    }
    list.sort((a,b)=>a.title.localeCompare(b.title,'pt-BR'));
    const emus=config.emulators||{};
    return {romRoot,games:list,sources:sourceInfo,consoles:CONSOLES.map(c=>({id:c.id,kind:c.kind,label:c.label,short:c.short,name:c.name,maker:c.maker,year:c.year,color:c.color,core:c.core,
      bios:c.bios||null,video:videoSupport(c),emulator:c.emulator?{name:c.emulator.name,site:c.emulator.site,note:c.emulator.note||'',exe:emus[c.id]?.exe||'',
        bundled:c.emulator.bundled&&bundledExe(c)?{version:c.emulator.bundled.version,license:c.emulator.bundled.license}:null}:null}))};
  }

  // ---------- Capas (libretro-thumbnails, cache local)
  // Keep cover cache beside the active ROM root. This also follows a user
  // selected ROM directory instead of leaving a second cache under AppData.
  const coverCacheRoot=()=>path.join(path.dirname(config.romRoot||libraryRootProvider()),'cache','covers');
  const legacyCoverRoot=()=>path.join(dataDir(),'covers');
  const coverDir=consoleId=>path.join(coverCacheRoot(),consoleId);
  async function loadMisses(){
    if(misses)return misses;
    try{misses=JSON.parse(await fsp.readFile(path.join(coverCacheRoot(),'faltando.json'),'utf8'))}
    catch{try{misses=JSON.parse(await fsp.readFile(path.join(legacyCoverRoot(),'faltando.json'),'utf8'))}catch{misses={}}}
    return misses;
  }
  async function saveMisses(){
    await fsp.mkdir(coverCacheRoot(),{recursive:true});
    await fsp.writeFile(path.join(coverCacheRoot(),'faltando.json'),JSON.stringify(misses));
  }
  async function repoIndex(repo){
    if(indexCache.has(repo))return indexCache.get(repo);
    const task=(async()=>{
      const file=path.join(coverCacheRoot(),'indice-'+repo+'.json');
      try{
        const saved=JSON.parse(await fsp.readFile(file,'utf8'));
        if(Date.now()-saved.at<30*24*3600e3)return saved.names;
      }catch{
        // Keep existing index files usable after an upgrade; the refreshed
        // copy is written to the new library cache when it expires.
        try{
          const saved=JSON.parse(await fsp.readFile(path.join(legacyCoverRoot(),'indice-'+repo+'.json'),'utf8'));
          if(Date.now()-saved.at<30*24*3600e3)return saved.names;
        }catch{}
      }
      const api='https://api.github.com/repos/libretro-thumbnails/'+repo+'/git/trees/master';
      const headers={'Accept':'application/vnd.github+json','User-Agent':'Lume-Homebrew-Desktop'};
      const top=await (await fetch(api,{headers,signal:AbortSignal.timeout(20000)})).json();
      const folder=(top.tree||[]).find(item=>item.path==='Named_Boxarts');
      if(!folder)return [];
      const tree=await (await fetch('https://api.github.com/repos/libretro-thumbnails/'+repo+'/git/trees/'+folder.sha,{headers,signal:AbortSignal.timeout(60000)})).json();
      const names=(tree.tree||[]).map(item=>item.path).filter(name=>/\.png$/i.test(name)).map(name=>name.slice(0,-4));
      await fsp.mkdir(path.dirname(file),{recursive:true});
      await fsp.writeFile(file,JSON.stringify({at:Date.now(),names}));
      return names;
    })().catch(()=>{indexCache.delete(repo);return []});
    indexCache.set(repo,task);
    return task;
  }
  async function tryDownload(repo,name,target){
    const url='https://raw.githubusercontent.com/libretro-thumbnails/'+repo+'/master/Named_Boxarts/'+encodeURIComponent(name)+'.png';
    const response=await fetch(url,{signal:AbortSignal.timeout(20000)});
    if(!response.ok)return false;
    const data=Buffer.from(await response.arrayBuffer());
    if(data.subarray(0,4).toString('hex')!=='89504e47')return false;
    await fsp.mkdir(path.dirname(target),{recursive:true});
    await fsp.writeFile(target+'.tmp',data);
    await fsp.rename(target+'.tmp',target);
    return true;
  }
  const coverJobs=new Map();
  let running=0;const waiting=[];
  const limit=fn=>new Promise((resolve,reject)=>{
    const run=()=>{running++;fn().then(resolve,reject).finally(()=>{running--;waiting.shift()?.()})};
    running<4?run():waiting.push(run);
  });
  async function cover(id){
    const game=games.get(id);
    if(!game)return '';
    const c=byId[game.console];
    // 2.8.0: pacote de capas / banco do dono primeiro (chave rom/<console>/<nome normalizado>); com pacote e sem modo dono, nada é buscado
    {
      const key=require('./app/capas-chave.js').rom(game.console,game.console==='arcade'?(game.fullTitle||game.base):game.base);
      const pk=key?packageCover(key):'';
      if(pk&&pk!=='gerada')return pk;
      if(pk==='gerada'||packageOnly())return '';
    }
    if(!c.repo)return '';
    const file=hash(game.console+'/'+game.base)+'.png';
    const target=path.join(coverDir(game.console),file);
    const url=SCHEME+'://cover/'+game.console+'/'+file;
    try{await fsp.access(target);return url}catch{}
    // Migrate lazily, one visible cover at a time, so existing installations
    // do not redownload hundreds of images after an update.
    try{
      const legacy=path.join(legacyCoverRoot(),game.console,file);
      await fsp.access(legacy);
      await fsp.mkdir(path.dirname(target),{recursive:true});
      await fsp.copyFile(legacy,target);
      return url;
    }catch{}
    if(coverJobs.has(target))return coverJobs.get(target);
    const job=limit(async()=>{
      const missKey=game.console+'/'+game.base;
      const known=await loadMisses();
      if(known[missKey]&&Date.now()-known[missKey]<7*24*3600e3)return '';
      const names=[];
      if(game.console==='arcade'){if(game.fullTitle)names.push(game.fullTitle)}
      else names.push(game.base);
      if(game.matchedKey&&!names.includes(game.matchedKey))names.push(game.matchedKey);
      for(const name of names){
        try{if(await tryDownload(c.repo,thumbName(name),target))return url}catch{}
      }
      // Sem nome exato: procura pelo título sem as (tags), preferindo USA/World/Brazil/Europe.
      const wanted=normalize(game.console==='arcade'?game.fullTitle:game.base);
      if(wanted){
        const index=await repoIndex(c.repo);
        const matches=index.filter(name=>normalize(name)===wanted);
        if(matches.length){
          try{if(await tryDownload(c.repo,bestByRegion(matches),target))return url}catch{}
        }
      }
      known[missKey]=Date.now();
      await saveMisses().catch(()=>{});
      return '';
    }).finally(()=>coverJobs.delete(target));
    coverJobs.set(target,job);
    return job;
  }

  // ---------- Saves (bateria/SRAM) e estados, por jogo
  const savePath=(game,kind)=>path.join(dataDir(),kind==='sram'?'saves':'states',game.console,game.base+(kind==='sram'?'.srm':'.state'));
  // 2.9.5: espaços de estado (app/retro/estados.js). Espaço 1 = o arquivo de sempre (savePath(game,'state')).
  const stateFile=(game,slot)=>path.join(dataDir(),'states',game.console,estados.stateName(game.base,slot));
  async function readOptional(file){try{return await fsp.readFile(file)}catch{return null}}
  async function writeAtomic(file,data){
    await fsp.mkdir(path.dirname(file),{recursive:true});
    await fsp.writeFile(file+'.tmp',Buffer.from(data));
    await fsp.rename(file+'.tmp',file);
  }
  const gameFor=event=>{const id=players.get(event.sender.id);const game=id&&games.get(id);if(!game)throw new Error('Jogo não encontrado.');return game};

  // ---------- Protocolo lume-retro:// (arquivos do player, ROMs da biblioteca e capas em cache)
  async function handle(request){
    const url=new URL(request.url);
    const parts=url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    let file=null;
    if(url.hostname==='app'){
      file=path.join(root,...parts);
      if(!file.startsWith(root+path.sep))return new Response('Proibido',{status:403});
    }else if(url.hostname==='rom'){
      file=games.get(parts[0])?.path;
    }else if(url.hostname==='bios'){
      const game=games.get(parts[0]);
      if(game?.bios)file=game.bios;
    }else if(url.hostname==='cover'){
      if(byId[parts[0]]&&/^[0-9a-f]{40}\.png$/.test(parts[1]||''))file=path.join(coverDir(parts[0]),parts[1]);
    }
    if(!file)return new Response('Não encontrado',{status:404});
    try{
      const response=await net.fetch(pathToFileURL(file).href);
      if(!response.ok)return new Response('Não encontrado',{status:404});
      const headers=new Headers(response.headers);
      headers.set('Access-Control-Allow-Origin','*');
      headers.set('Cross-Origin-Resource-Policy','cross-origin');
      if(url.hostname==='app'&&url.searchParams.get('threads')==='1'){headers.set('Cross-Origin-Opener-Policy','same-origin');headers.set('Cross-Origin-Embedder-Policy','require-corp')}
      if(/\.(?:data|wasm)$/i.test(file))headers.set('Content-Type','application/octet-stream');
      return new Response(response.body,{status:200,headers});
    }catch{return new Response('Não encontrado',{status:404})}
  }
  function playerSession(){
    const retroSession=session.fromPartition('persist:lume-retro');
    if(!retroSession.__lumeReady){
      retroSession.__lumeReady=true;
      retroSession.protocol.handle(SCHEME,handle);
      // O player roda 100% local: nada de CDN, atualização ou netplay em tempo de execução.
      retroSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(_details,callback)=>callback({cancel:true}));
    }
    return retroSession;
  }

  async function play(id){
    const game=games.get(id);
    if(!game)throw new Error('Jogo não encontrado. Atualize a biblioteca.');
    try{await fsp.access(game.path)}catch{throw new Error('O arquivo do jogo não está mais na pasta. Atualize a biblioteca.')}
    const c=byId[game.console];await loadConfig();
    if(c.kind==='external')return launchExternal(c,game);
    game.bios='';
    if(c.bios){
      const folder=path.join(config.romRoot,c.id),own=path.dirname(game.path);
      search:for(const name of c.bios.files){
        for(const candidate of [path.join(folder,name),path.join(folder,'bios',name),path.join(own,name),path.join(own,'bios',name)]){
          try{await fsp.access(candidate);game.bios=candidate;break search}catch{}
        }
      }
      if(!game.bios&&c.bios.required)throw new Error(c.name+' precisa da BIOS do próprio console ('+c.bios.files.join(' ou ')+'). Copie o arquivo para a pasta "'+c.id+'" (ou "'+c.id+'\\bios"). O Lume não baixa BIOS.');
    }
    const win=new BrowserWindow({
      fullscreen:true,backgroundColor:'black',title:game.title+' — Lume',autoHideMenuBar:true,
      icon:path.join(__dirname,'app','lume.png'),
      webPreferences:{preload:path.join(__dirname,'retro-preload.js'),partition:'persist:lume-retro',
        contextIsolation:true,nodeIntegration:false,sandbox:true,autoplayPolicy:'no-user-gesture-required',backgroundThrottling:false}
    });
    win.setMenuBarVisibility(false);
    players.set(win.webContents.id,id);
    playing.set(win.webContents.id,game.console+'/'+game.base);
    const contentsId=win.webContents.id;
    win.on('closed',()=>{players.delete(contentsId);playing.delete(contentsId);try{onGameClosed(game)}catch{}});
    // Fechar a janela (Alt+F4, X) também grava o save de bateria antes de sair.
    let flushed=false;
    win.on('close',event=>{
      if(flushed||win.webContents.isDestroyed())return;
      event.preventDefault();flushed=true;
      win.webContents.send('retro-flush');
      setTimeout(()=>{if(!win.isDestroyed())win.destroy()},2000);
    });
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    win.webContents.on('will-navigate',event=>event.preventDefault());
    playerSession();
    await win.loadURL(SCHEME+'://app/player.html'+(c.threads?'?threads=1':''));
    return {ok:true};
  }

  // ---------- Emuladores de PC: os que vêm com o Lume (vendor/emuladores → resources/emuladores) ou um .exe escolhido
  const emulatorsRoot=()=>app.isPackaged?path.join(process.resourcesPath,'emuladores'):path.join(__dirname,'vendor','emuladores');
  const emulatorData=name=>path.join(app.getPath('userData'),'emuladores',name);
  function bundledExe(c){
    const b=c.emulator?.bundled;if(!b)return '';
    const exe=path.join(emulatorsRoot(),b.dir,b.exe);
    return fs.existsSync(exe)?exe:'';
  }
  // Copia os arquivos do emulador (sobrescreve os do programa; o que a pessoa criou, como saves e configurações, fica).
  async function copyDir(from,to){
    await fsp.mkdir(to,{recursive:true});
    for(const e of await fsp.readdir(from,{withFileTypes:true})){
      const a=path.join(from,e.name),b=path.join(to,e.name);
      if(e.isDirectory())await copyDir(a,b);else await fsp.copyFile(a,b);
    }
  }
  // Na primeira vez (ou quando a versão do emulador muda), copia o emulador para a pasta de dados do Lume.
  async function installToData(b,source,data){
    const marker=path.join(data,'.lume-versao');
    let current='';try{current=(await fsp.readFile(marker,'utf8')).trim()}catch{}
    if(current!==b.version){await copyDir(source,data);await fsp.writeFile(marker,b.version)}
    if(b.portable?.startsWith('file:')){const p=path.join(data,b.portable.slice(5));try{await fsp.access(p)}catch{await fsp.writeFile(p,'')}}
    if(b.portable?.startsWith('dir:'))await fsp.mkdir(path.join(data,b.portable.slice(4)),{recursive:true});
  }
  // Monta o comando: o .exe escolhido pela pessoa tem prioridade; senão, o que vem com o Lume.
  async function emulatorCommand(c){
    const custom=config.emulators?.[c.id]?.exe;
    if(custom){
      try{await fsp.access(custom)}catch{throw new Error('O emulador escolhido para '+c.name+' não está mais em '+custom+'. Escolha de novo ou volte ao que vem com o Lume.')}
      return {exe:custom,pre:[],env:process.env,args:config.emulators[c.id].args||c.emulator.args};
    }
    let exe=bundledExe(c);
    if(!exe)throw new Error(c.emulator.bundled?'O '+c.emulator.name+' que vem com o Lume não foi encontrado nesta instalação. Escolha um .exe na aba Emuladores.':'Escolha primeiro o emulador de '+c.name+' (botão "Escolher emulador" na aba Emuladores).');
    const b=c.emulator.bundled,data=emulatorData(b.dir),pre=[],env={...process.env};
    await fsp.mkdir(data,{recursive:true});
    if(b.copyToData){await installToData(b,path.dirname(exe),data);exe=path.join(data,b.exe)}  // modo portátil, dentro da pasta do Lume
    if(b.env)env[b.env]=data+path.sep;                                                     // RPCS3_CONFIG_DIR
    if(b.userArg)pre.push(b.userArg,data);                                                 // Dolphin -u <pasta>
    const ctl=controlState();
    const extra=await prepareEmulator(b.dir,data,{mode:ctl.efetivo,pad:ctl.pad,romRoot:config.romRoot,hddSource:b.dir==='xemu'?path.join(emulatorsRoot(),'xemu-hdd','xbox_hdd.qcow2'):'',
      consoleId:c.id,video:videoFor(c.id)});
    return {exe,pre:[...pre,...extra],env,args:c.emulator.args,data};
  }
  // ---------- 2.4.0: Tamanho da imagem e abertura do console, por console (mesmos valores do PS4, lume_retro.cpp scaleTo):
  // scale 0 = proporção original, 1 = pixels inteiros (na altura), 2 = esticar na tela. intro = mostrar a abertura do
  // console quando houver BIOS/IPL da própria pessoa (o Lume nunca traz BIOS).
  // O que cada console aceita: núcleos (EmulatorJS) fazem os 3 tamanhos; nos emuladores de PC, só o que o emulador tem.
  const VIDEO_SUPPORT={
    ps1:{scales:[0,1,2],intro:'bios'},ps2:{scales:[0,1,2],intro:'bios'},gamecube:{scales:[0,2],intro:'ipl'},wii:{scales:[0,2]},xbox:{scales:[0,2],intro:'bios'}
  };
  const videoSupport=c=>VIDEO_SUPPORT[c.id]||(c.kind==='web'?{scales:[0,1,2]}:{scales:[]});
  function videoFor(consoleId){
    const v=config?.video?.[consoleId]||{};
    return {scale:[0,1,2].includes(v.scale)?v.scale:0,intro:v.intro!==false};
  }
  // ---------- Controles dos emuladores de PC: "controle" ou "teclado" (automático: controle se algum foi visto)
  let lastPad='';
  const padKind=id=>{const v=/vendor:\s*([0-9a-f]{4})/i.exec(id||'')?.[1]?.toLowerCase(),p=/product:\s*([0-9a-f]{4})/i.exec(id||'')?.[1]?.toLowerCase();
    if(v==='054c')return ['0ce6','0df2'].includes(p)?'dualsense':'dualshock4';return id?'xinput':''};
  function controlState(){
    const modo=config?.controle||'auto';
    const efetivo=modo==='auto'?(lastPad?'controle':'teclado'):modo;
    return {modo,efetivo,pad:padKind(lastPad),padName:(lastPad||'').replace(/\s*\(.*$/,'')};
  }
  // O que falta para o console funcionar (BIOS do PS2/Xbox, firmware do PS3).
  async function consoleReady(consoleId){
    const c=byId[consoleId];if(!c)return {ok:true};
    await loadConfig();
    if(c.kind!=='external'){                                   // núcleo do Lume que só funciona com a BIOS do console
      if(!c.bios?.required)return {ok:true};
      for(const name of c.bios.files)for(const dir of [c.id,path.join(c.id,'bios')])try{await fsp.access(path.join(config.romRoot,dir,name));return {ok:true}}catch{}
      return {ok:false,need:'bios'};
    }
    const data=c.emulator.bundled?emulatorData(c.emulator.bundled.dir):'';
    return readiness(consoleId,{romRoot:config.romRoot,data});
  }
  async function spawnEmulator(cmd,args){
    await new Promise((resolve,reject)=>{
      const child=spawn(cmd.exe,args,{cwd:path.dirname(cmd.exe),env:cmd.env,detached:true,stdio:'ignore',windowsHide:false});
      child.once('error',error=>reject(new Error('Não foi possível abrir '+path.basename(cmd.exe)+': '+error.message)));
      child.once('spawn',()=>{child.unref();resolve()});
    });
  }
  async function launchExternal(c,game){
    if(!config.emulators?.[c.id]?.exe){
      const ready=await consoleReady(c.id);
      if(ready.need==='bios-ps2')throw new Error('Falta a BIOS do PS2. Ela é do seu próprio console e não pode ser baixada: veja o passo a passo na página do PlayStation 2 (aba Emuladores).');
      if(ready.need==='bios-xbox')throw new Error('Faltam os arquivos do seu Xbox (MCPX e BIOS). Veja o passo a passo na página do Xbox (aba Emuladores).');
      if(ready.need==='firmware-ps3')throw new Error('Antes do primeiro jogo, instale o firmware do PS3: botão "Instalar firmware do PS3" na página do PlayStation 3 (aba Emuladores).');
    }
    const cmd=await emulatorCommand(c);
    await spawnEmulator(cmd,[...cmd.pre,...cmd.args.map(a=>a==='{rom}'?game.path:a)]);
    return {ok:true,external:true};
  }
  // Abre só o emulador (para configurar BIOS, firmware, controles...).
  async function openEmulator(consoleId){
    const c=byId[consoleId];if(c?.kind!=='external')throw new Error('Console inválido.');
    await loadConfig();
    const cmd=await emulatorCommand(c);
    await spawnEmulator(cmd,cmd.pre);
    return {ok:true};
  }
  // ---------- Firmware do PS3 (PS3UPDAT.PUP, do site oficial da Sony) → RPCS3 --installfw
  const PS3_PAGE=process.env.LUME_PS3FW_PAGE||'https://www.playstation.com/pt-br/support/hardware/ps3/system-software/';
  const sonyHost=host=>/(^|\.)ps3\.update\.playstation\.net$/i.test(host)||(process.env.LUME_PS3FW_PAGE&&host==='127.0.0.1');
  let ps3Job=null;
  function ps3Status(fase,texto,extra={}){getWindow()?.webContents.send('retro-ps3-status',{fase,texto,...extra})}
  async function installPs3Firmware(pup){
    const c=byId.ps3,b=c.emulator.bundled,exe=bundledExe(c);
    if(!exe)throw new Error('O RPCS3 que vem com o Lume não foi encontrado.');
    const fd=await fsp.open(pup,'r');const head=Buffer.alloc(5);await fd.read(head,0,5,0);await fd.close();
    if(head.toString('latin1')!=='SCEUF')throw new Error('Esse arquivo não é um firmware do PS3 (PS3UPDAT.PUP).');
    const data=emulatorData(b.dir);await fsp.mkdir(data,{recursive:true});
    const vsh=path.join(data,'dev_flash','vsh','module','vsh.self');
    ps3Status('instalando','Instalando o firmware no RPCS3… (leva 1 ou 2 minutos)');
    const child=spawn(exe,['--installfw',pup],{cwd:path.dirname(exe),env:{...process.env,RPCS3_CONFIG_DIR:data+path.sep},stdio:'ignore',windowsHide:false});
    let exited=false;child.once('exit',()=>{exited=true});
    const start=Date.now();
    while(Date.now()-start<(Number(process.env.LUME_PS3FW_TIMEOUT)||10*60*1000)){
      await new Promise(r=>setTimeout(r,1500));
      let ok=false;try{ok=(await fsp.stat(vsh)).size>0}catch{}
      if(ok){await new Promise(r=>setTimeout(r,4000));break}
      if(exited)break;
    }
    try{if(!exited)spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore'})}catch{}
    let ok=false;try{ok=(await fsp.stat(vsh)).size>0}catch{}
    if(!ok)throw new Error('O RPCS3 não terminou de instalar o firmware. Tente de novo.');
    ps3Status('pronto','Firmware do PS3 instalado. Pode jogar!');
    return {ok:true};
  }
  function downloadPs3Firmware(){
    if(ps3Job)return ps3Job;
    ps3Job=new Promise((resolve,reject)=>{
      const sony=session.fromPartition('persist:lume-sony');
      const win=new BrowserWindow({parent:getWindow(),width:1150,height:820,title:'Firmware do PS3 — site oficial da Sony',autoHideMenuBar:true,
        webPreferences:{partition:'persist:lume-sony',contextIsolation:true,sandbox:true,nodeIntegration:false}});
      win.setMenuBarVisibility(false);
      let finished=false,started=false;
      const done=(error,result)=>{if(finished)return;finished=true;sony.removeListener('will-download',onDownload);if(!win.isDestroyed())win.close();ps3Job=null;error?reject(error):resolve(result)};
      const onDownload=(_event,item)=>{
        let host='';try{host=new URL(item.getURL()).hostname}catch{}
        if(!sonyHost(host)||!/^PS3UPDAT\.PUP$/i.test(item.getFilename())){item.cancel();ps3Status('aviso','Esse não é o firmware do PS3. Clique no botão de baixar a atualização do PS3.');return}
        const folder=path.join(emulatorData('rpcs3'),'firmware');fs.mkdirSync(folder,{recursive:true});
        const target=path.join(folder,'PS3UPDAT.PUP');
        started=true;item.setSavePath(target);
        item.on('updated',()=>{const t=item.getTotalBytes(),r=item.getReceivedBytes();ps3Status('baixando','Baixando o firmware da Sony… '+(t?Math.round(r/t*100)+'%':Math.round(r/1048576)+' MB'),{pct:t?r/t:null})});
        item.once('done',(_e,state)=>{
          if(state!=='completed'){done(new Error('O download do firmware foi interrompido. Tente de novo.'));return}
          if(!win.isDestroyed())win.hide();
          installPs3Firmware(target).then(r=>done(null,r),e=>done(e));
        });
      };
      sony.on('will-download',onDownload);
      win.on('closed',()=>{if(!finished&&!started)done(new Error('cancelado'))});
      win.webContents.setWindowOpenHandler(({url})=>{win.loadURL(url);return {action:'deny'}});
      // Destaca o botão de baixar na página da Sony (a pessoa só precisa clicar).
      win.webContents.on('did-finish-load',()=>{
        win.webContents.executeJavaScript(`(()=>{const a=[...document.querySelectorAll('a[href*="PS3UPDAT.PUP"]')][0];if(!a)return false;
          a.scrollIntoView({block:'center'});a.style.outline='5px solid #3ed6f0';a.style.outlineOffset='6px';a.style.borderRadius='8px';
          const tip=document.createElement('div');tip.textContent='Lume: clique no link destacado em azul (baixar a atualização do PS3). O Lume instala sozinho no RPCS3.';
          tip.style.cssText='position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2147483647;background:#0d1728;color:#fff;font:700 16px Segoe UI,sans-serif;padding:12px 18px;border-radius:12px;border:2px solid #3ed6f0;box-shadow:0 10px 30px rgba(0,0,0,.5)';
          document.body.appendChild(tip);return true})()`).catch(()=>{});
      });
      ps3Status('pagina','Abrindo a página oficial da Sony… Clique no botão de baixar a atualização do PS3.');
      win.loadURL(PS3_PAGE).catch(error=>done(new Error('Não foi possível abrir o site da Sony: '+error.message)));
    });
    return ps3Job;
  }
  async function pickPs3Firmware(){
    const chosen=await dialog.showOpenDialog(getWindow(),{title:'Escolha o arquivo PS3UPDAT.PUP',properties:['openFile'],filters:[{name:'Firmware do PS3',extensions:['PUP','pup']}]});
    if(chosen.canceled||!chosen.filePaths.length)return {canceled:true};
    return installPs3Firmware(chosen.filePaths[0]);
  }

  async function pickEmulator(consoleId){
    const c=byId[consoleId];if(c?.kind!=='external')throw new Error('Console inválido.');
    await loadConfig();
    const chosen=await dialog.showOpenDialog(getWindow(),{title:'Emulador de '+c.name+(c.emulator.name?' ('+c.emulator.name+')':''),properties:['openFile'],filters:[{name:'Programa',extensions:['exe']}]});
    if(chosen.canceled||!chosen.filePaths.length)return {canceled:true};
    config.emulators={...(config.emulators||{}),[c.id]:{exe:chosen.filePaths[0]}};
    await saveConfig();
    return {ok:true,exe:chosen.filePaths[0]};
  }

  let scanning=null;
  async function runScan(dir,sender){
    if(scanning)throw new Error('Já existe um escaneamento em andamento.');
    if(!await online(dir))throw new Error('A pasta não está acessível: '+dir);
    await loadConfig();await loadSources();
    const job={stop:false};scanning=job;
    try{
      const result=await scanFolder(dir,{skip:[config.romRoot],shouldStop:()=>job.stop,
        onProgress:p=>{if(!sender.isDestroyed())sender.send('retro-scan-progress',{path:dir,...p})}});
      if(result.canceled)return {canceled:true,path:dir};
      const key=path.resolve(dir).toLowerCase();
      const previous=sources.find(x=>path.resolve(x.path).toLowerCase()===key);
      const entry={id:previous?.id||hash('fonte:'+key+':'+Date.now()).slice(0,12),path:path.resolve(dir),scannedAt:Date.now(),
        games:result.games.map(({path:p,file,console:c,size,folder,how})=>({path:p,file,console:c,size,folder:Boolean(folder),how})),
        unknownCount:result.unknown.length,unknown:result.unknown.slice(0,30)};
      sources=[entry,...sources.filter(x=>x!==previous)];
      await saveSources();
      const byConsole={};for(const g of result.games)byConsole[g.console]=(byConsole[g.console]||0)+1;
      return {ok:true,path:entry.path,found:result.games.length,byConsole,unknownCount:result.unknown.length,unknownExamples:result.unknown.slice(0,5),stats:result.stats};
    }finally{scanning=null}
  }

  function register(){
    session.defaultSession.protocol.handle(SCHEME,handle);
    ipcMain.handle('retro-library',()=>scan());
    ipcMain.handle('retro-cover',(_e,id)=>cover(String(id)));
    ipcMain.handle('retro-play',(_e,id)=>play(String(id)));
    ipcMain.handle('retro-credits',async()=>JSON.parse(await fsp.readFile(path.join(root,'consoles','creditos.json'),'utf8')));
    ipcMain.handle('retro-scan-pick',async()=>{
      const chosen=await dialog.showOpenDialog(getWindow(),{title:'Escolha a pasta ou o disco com os seus jogos',properties:['openDirectory']});
      return chosen.canceled||!chosen.filePaths.length?'':chosen.filePaths[0];
    });
    ipcMain.handle('retro-scan-run',(event,dir)=>runScan(String(dir||''),event.sender));
    ipcMain.handle('retro-scan-cancel',()=>{if(scanning)scanning.stop=true;return true});
    ipcMain.handle('retro-source-remove',async(_e,id)=>{await loadSources();sources=sources.filter(x=>x.id!==String(id));await saveSources();return true});
    ipcMain.handle('retro-source-unknown',async(_e,id)=>(await loadSources()).find(x=>x.id===String(id))?.unknown||[]);
    ipcMain.handle('retro-show-game',(_e,id)=>{const g=games.get(String(id));if(g)shell.showItemInFolder(g.path);return Boolean(g)});
    // 3.1.4: apaga a ROM da pasta do Lume (nunca de pasta escaneada) e não mexe nos saves (dataDir).
    ipcMain.handle('retro-delete-game',async(_e,id)=>{
      const {romRoot}=await loadConfig();const g=games.get(String(id));
      const alvo=alvoDoJogo(g);if(!alvo)throw new Error('Este jogo está fora da pasta do Lume; apague pelo Explorer.');
      const r=await apagarDoDisco(alvo,[romRoot],{protegidos:[dataDir()]});games.delete(String(id));return r;
    });
    ipcMain.handle('retro-pick-emulator',(_e,consoleId)=>pickEmulator(String(consoleId)));
    ipcMain.handle('retro-ready',(_e,consoleId)=>consoleReady(String(consoleId)));
    ipcMain.handle('retro-controls',async()=>{await loadConfig();return controlState()});
    ipcMain.handle('retro-controls-set',async(_e,modo)=>{await loadConfig();config.controle=['auto','controle','teclado'].includes(modo)?modo:'auto';await saveConfig();return controlState()});
    ipcMain.on('retro-gamepad',(_e,id)=>{if(typeof id==='string'&&id.length<200)lastPad=id});
    ipcMain.handle('retro-ps3-firmware',()=>downloadPs3Firmware());
    ipcMain.handle('retro-ps3-firmware-file',()=>pickPs3Firmware());
    ipcMain.handle('retro-open-bios-folder',async(_e,consoleId)=>{await loadConfig();const dir=path.join(config.romRoot,String(consoleId)==='xbox'?'xbox':'ps2','bios');await fsp.mkdir(dir,{recursive:true});return shell.openPath(dir)});
    ipcMain.handle('retro-open-emulator',(_e,consoleId)=>openEmulator(String(consoleId)));
    ipcMain.handle('retro-clear-emulator',async(_e,consoleId)=>{await loadConfig();if(config.emulators)delete config.emulators[String(consoleId)];await saveConfig();return true});
    ipcMain.handle('retro-emulator-site',(_e,consoleId)=>{const site=byId[String(consoleId)]?.emulator?.site;return site?shell.openExternal(site):false});
    ipcMain.handle('retro-open-folder',async(_e,consoleId)=>{
      const {romRoot}=await loadConfig();await ensureFolders(romRoot);
      return shell.openPath(byId[consoleId]?path.join(romRoot,consoleId):romRoot);
    });
    ipcMain.handle('retro-pick-root',async()=>{
      await loadConfig();
      const chosen=await dialog.showOpenDialog(getWindow(),{title:'Pasta raiz das ROMs (uma subpasta por console)',defaultPath:config.romRoot,properties:['openDirectory','createDirectory']});
      if(chosen.canceled||!chosen.filePaths.length)return {canceled:true};
      config.romRoot=chosen.filePaths[0];
      await saveConfig();await ensureFolders(config.romRoot);
      return {ok:true,romRoot:config.romRoot};
    });
    // Chamadas da janela do jogo (retro-preload.js)
    ipcMain.handle('retro-player-info',async event=>{
      const game=gameFor(event);const c=byId[game.console];
      return {
        id:game.id,console:game.console,consoleName:c.name,core:c.core,threads:Boolean(c.threads),title:game.title,file:game.file,
        romUrl:SCHEME+'://rom/'+game.id+'/'+encodeURIComponent(game.file),
        biosUrl:game.bios?SCHEME+'://bios/'+game.id+'/'+encodeURIComponent(path.basename(game.bios)):'',
        gameNumber:parseInt(game.id.slice(0,7),16),hasState:Boolean(await readOptional(savePath(game,'state'))),
        video:videoFor(game.console),videoSupport:videoSupport(c),hasBios:Boolean(game.bios),som:som()
      };
    });
    // A capa para o menu do jogo. A do pacote é um arquivo do PC, que a janela do jogo não enxerga: vai como data:.
    ipcMain.handle('retro-player-cover',async event=>{
      const url=await cover(gameFor(event).id);
      if(!url.startsWith('file:'))return url;
      try{return 'data:image/jpeg;base64,'+(await fsp.readFile(require('url').fileURLToPath(url))).toString('base64')}catch{return ''}
    });
    ipcMain.handle('retro-sram-read',async event=>readOptional(savePath(gameFor(event),'sram')));
    ipcMain.handle('retro-sram-write',async(event,data)=>{if(data?.length)await writeAtomic(savePath(gameFor(event),'sram'),data);return true});
    ipcMain.handle('retro-state-read',async(event,slot)=>readOptional(stateFile(gameFor(event),slot)));
    ipcMain.handle('retro-state-write',async(event,data,slot,thumb)=>{
      if(!data?.length)return false;
      const file=stateFile(gameFor(event),slot);await writeAtomic(file,data);
      // miniatura do espaço (PNG do núcleo); sem miniatura nova, a velha sai para não mostrar a imagem errada
      if(thumb?.length&&thumb.length<4*1024*1024)await writeAtomic(file+'.png',thumb);else await fsp.rm(file+'.png',{force:true});
      return true;
    });
    // Espaços deste jogo: data (ms, 0 = vazio) e miniatura (data: URL ou '').
    ipcMain.handle('retro-state-list',async event=>{
      const game=gameFor(event);const out=[];
      for(let slot=1;slot<=estados.SLOTS;slot++){
        const file=stateFile(game,slot);let time=0,thumb='';
        try{const st=await fsp.stat(file);if(st.size>0)time=st.mtimeMs}catch{}
        if(time){const png=await readOptional(file+'.png');if(png?.length)thumb='data:image/png;base64,'+png.toString('base64')}
        out.push({slot,time,thumb});
      }
      return out;
    });
    // O player já gravou o save antes de pedir para sair; destroy evita repetir o pedido de gravação.
    ipcMain.handle('retro-player-fullscreen',(event,on)=>{const win=BrowserWindow.fromWebContents(event.sender);if(!win||!players.has(event.sender.id))return false;win.setFullScreen(Boolean(on));if(!on){win.setSize(1280,800);win.center()}return win.isFullScreen()});
    // 2.4.0: tamanho da imagem e abertura (player e Configurações › Emuladores usam o mesmo valor salvo)
    ipcMain.handle('retro-video-get',async()=>{await loadConfig();return Object.fromEntries(CONSOLES.map(c=>[c.id,{...videoFor(c.id),support:videoSupport(c)}]))});
    ipcMain.handle('retro-video-set',async(_e,consoleId,patch)=>{
      await loadConfig();const c=byId[String(consoleId)];if(!c)throw new Error('Console inválido.');
      const next={...videoFor(c.id)};
      if(patch&&[0,1,2].includes(patch.scale))next.scale=patch.scale;
      if(patch&&typeof patch.intro==='boolean')next.intro=patch.intro;
      config.video={...(config.video||{}),[c.id]:next};await saveConfig();return {...next,support:videoSupport(c)};
    });
    // 2.9.5: botões do controle dos núcleos (app/retro/botoes.js). Player e Configurações › Emuladores usam o mesmo valor.
    ipcMain.handle('retro-buttons-get',async()=>{await loadConfig();return botoes.sanitize(config.botoes)});
    ipcMain.handle('retro-buttons-set',async(_e,data)=>{await loadConfig();config.botoes=botoes.sanitize(data);await saveConfig();return config.botoes});
    ipcMain.handle('retro-player-exit',event=>{BrowserWindow.fromWebContents(event.sender)?.destroy();return true});
  }

  // Jogo aberto agora (a nuvem não mexe no save dele até fechar).
  const isPlaying=(consoleId,base)=>[...playing.values()].includes(consoleId+'/'+base);
  return {register,scan,cover,play,isPlaying,CONSOLES,_internals:{thumbName,normalize,stripTags,bestByRegion,lookupInfo}};
}

module.exports={registerRetroScheme,createRetro,CONSOLES,thumbName,normalize,stripTags,bestByRegion};
