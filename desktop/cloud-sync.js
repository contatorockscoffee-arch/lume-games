// Saves na nuvem (conta Lume, a mesma do PS4). Contrato: work/lume-games/cloud/README.md.
// Regra igual à do PS4 (ps4-sdl-retro/SDL2/lume_cloud.cpp):
//   só o local mudou -> envia; só a nuvem mudou -> baixa;
//   os dois mudaram -> vence o mtime mais novo. Se a nuvem vence, a cópia local fica como
//   <arquivo>.desktop-<segundos>.bak; se o local vence, vai com force=1 e a nuvem guarda a anterior.
// Caminhos:  retro/saves/<console>/<x>.srm    <-> saves/<console>/<x>.srm          (igual ao PS4)
//            retro/states/<console>/<x>.state <-> states/desktop/<console>/<x>.state (só do desktop)
// Nada sobe sem conta conectada. O token fica em %APPDATA%\Lume Homebrew\cloud\conta.json,
// cifrado com o safeStorage do Windows quando disponível. Não há segredo no código.
const path=require('path');
const fs=require('fs');
const fsp=fs.promises;
const crypto=require('crypto');

const DEFAULT_API='https://lume-api-production-1838468f.up.railway.app';
// Consoles que rodam dentro do app (os de emulador externo guardam o save no próprio emulador).
const CONSOLE_IDS=require('./retro-consoles').WEB_IDS;
// Mesma regra de nome que o servidor aceita (SEG em cloud/server.js).
const SEGMENT=/^[^/\\\u0000-\u001f<>:"|?*]{1,200}$/;
const segmentOk=name=>SEGMENT.test(name)&&name!=='.'&&name!=='..'&&name.trim()===name;
const skipName=name=>/\.(bak|tmp|part)$/i.test(name);
const sha256=data=>crypto.createHash('sha256').update(data).digest('hex');
const cleanCode=code=>String(code||'').toUpperCase().replace(/[^A-Z0-9]/g,'');

function createCloudSync({app,ipcMain,safeStorage,send=()=>{},isPlaying=()=>false,onAccount=()=>{},onLogin=()=>{},imagem=async()=>null,fetchImpl=(...a)=>fetch(...a),now=()=>Date.now()}){
  const cloudDir=()=>path.join(app.getPath('userData'),'cloud');
  const retroDir=()=>path.join(app.getPath('userData'),'retro');
  const accountFile=()=>path.join(cloudDir(),'conta.json');
  const stateFile=()=>path.join(cloudDir(),'sincronizado.json');
  let account=null,running=null,again=false,timer=null;
  let last={at:0,message:'',up:0,down:0,failed:0,conflicts:0};

  // ---------- conta
  function loadAccount(){
    if(account)return account;
    try{account=JSON.parse(fs.readFileSync(accountFile(),'utf8'))}catch{account={}}
    return account;
  }
  function apiUrl(){return String(process.env.LUME_API_URL||loadAccount().apiUrl||DEFAULT_API).trim().replace(/\/+$/,'')}
  function getToken(){
    const a=loadAccount();
    if(a.tokenEnc&&safeStorage?.isEncryptionAvailable?.()){try{return safeStorage.decryptString(Buffer.from(a.tokenEnc,'base64'))}catch{return ''}}
    return a.token||'';
  }
  async function saveAccount(changes){
    const a={...loadAccount(),...changes};
    if('token' in changes){
      delete a.tokenEnc;
      if(changes.token&&safeStorage?.isEncryptionAvailable?.()){a.tokenEnc=safeStorage.encryptString(changes.token).toString('base64');delete a.token}
      if(!changes.token)delete a.token;
    }
    account=a;
    await fsp.mkdir(cloudDir(),{recursive:true});
    await fsp.writeFile(accountFile()+'.tmp',JSON.stringify(a,null,2));
    await fsp.rename(accountFile()+'.tmp',accountFile());
  }
  const connected=()=>Boolean(getToken());
  // id da conta, escrito no próprio token (o catálogo da conta confere de quem é a cópia guardada neste PC)
  const contaId=()=>{try{return String(JSON.parse(Buffer.from(getToken().split('.')[0],'base64url')).sub||'')}catch{return ''}};
  function status(){
    const a=loadAccount();
    return {connected:connected(),email:a.email||'',apiUrl:apiUrl(),syncing:Boolean(running),last};
  }
  const publish=()=>send('cloud-status',status());

  async function call(method,route,{body,headers={},raw=false,auth=true,timeout=30000}={}){
    const token=getToken();
    let response;
    try{
      response=await fetchImpl(apiUrl()+route,{method,signal:AbortSignal.timeout(timeout),
        headers:{...(body!==undefined&&!Buffer.isBuffer(body)?{'content-type':'application/json'}:{}),...(auth&&token?{authorization:'Bearer '+token}:{}),...headers},
        body:body===undefined?undefined:(Buffer.isBuffer(body)?body:JSON.stringify(body))});
    }catch(error){
      const e=new Error('Sem conexão com o serviço Lume ('+(error.cause?.code||error.name||error.message)+').');e.offline=true;throw e;
    }
    if(raw)return response;
    const data=await response.json().catch(()=>({}));
    if(!response.ok){
      const e=new Error(data.error||('O serviço Lume respondeu HTTP '+response.status+'.'));e.status=response.status;e.data=data;
      if(response.status===404&&!data.error)e.message='O serviço Lume ainda não tem essa função (HTTP 404). Talvez o servidor não esteja atualizado.';
      throw e;
    }
    return data;
  }
  async function sessionLost(){
    await saveAccount({token:''});
    last={...last,at:now(),message:'A sessão da conta Lume expirou. Entre de novo para continuar sincronizando.'};
    publish();
  }

  async function authenticate(route,email,password){
    const data=await call('POST','/auth/'+route,{body:{email:String(email||'').trim(),password:String(password||'')},auth:false});
    await saveAccount({token:data.token,email:data.user.email});
    publish();
    syncSoon(0);try{onLogin()}catch{}
    return status();
  }
  async function logout(){
    await saveAccount({token:''});
    last={at:0,message:'',up:0,down:0,failed:0,conflicts:0};
    publish();
    return status();
  }
  async function approve(code){
    if(!connected())throw new Error('Entre na conta Lume antes de conectar um aparelho.');
    const clean=cleanCode(code);
    if(clean.length!==6)throw new Error('O código tem 6 letras/números (aparece na tela do PS4).');
    try{const data=await call('POST','/device/approve',{body:{code:clean}});return {ok:true,device:data.device||'PS4'}}
    catch(error){if(error.status===401)await sessionLost();throw error}
  }

  // Aparelhos ligados à conta (PS4 conectados por código). A pessoa pode desconectar cada um pelo PC.
  async function devices(){
    if(!connected())throw new Error('Entre na conta Lume para ver os aparelhos conectados.');
    try{const data=await call('GET','/devices');return {devices:Array.isArray(data.devices)?data.devices:[]}}
    catch(error){if(error.status===401)await sessionLost();throw error}
  }
  // Catálogo geral com cópia neste PC: sem mudança o servidor responde 304 e nada é baixado; sem internet vale a cópia.
  const geralFile=()=>path.join(cloudDir(),'catalogo-geral.json');
  async function lerGeral(){
    let copia=null;try{copia=JSON.parse(await fsp.readFile(geralFile(),'utf8'));if(!Array.isArray(copia?.dados?.itens)||copia.api!==apiUrl())copia=null}catch{}
    let r;
    try{
      r=await call('GET','/catalog',{auth:false,timeout:60000,raw:true,headers:copia?{'if-none-match':copia.etag}:{}});
      if(r.status===304&&copia)return copia.dados;
      const dados=await r.json().catch(()=>null);
      if(!r.ok||!Array.isArray(dados?.itens)){const e=new Error(dados?.error||'O serviço Lume respondeu HTTP '+r.status+'.');e.status=r.status;throw e}
      const etag=r.headers?.get?.('etag')||'';
      if(etag)try{await fsp.mkdir(cloudDir(),{recursive:true});await fsp.writeFile(geralFile()+'.tmp',JSON.stringify({api:apiUrl(),etag,dados}));await fsp.rename(geralFile()+'.tmp',geralFile())}catch{}
      return dados;
    }catch(e){if(copia)return {...copia.dados,semInternet:true};throw e}
  }
  // 2.9.6: catálogo oficial. Ler é público; o resto o servidor só aceita da conta dona (LUME_ADMIN_IDS).
  async function catalog(action,args={}){
    switch(action){
      case 'ler':return await lerGeral();
      case 'historico':return await call('GET','/admin/catalog/historico');
      case 'publicar':{
        // Sem limite de links: vai em gzip (dezenas de milhares de links cabem em poucos MB).
        const corpo=require('zlib').gzipSync(Buffer.from(JSON.stringify({base:Number(args.base)||0,itens:Array.isArray(args.itens)?args.itens:[]})));
        return await call('PUT','/admin/catalog',{body:corpo,headers:{'content-type':'application/json','content-encoding':'gzip'},timeout:900000});
      }
      case 'desfazer':return await call('POST','/admin/catalog/desfazer',{body:{versao:Number(args.versao)||0}});
      case 'capa':{
        if(args.url){                                         // capa achada na internet: vai a imagem que já está guardada neste PC
          const b=await imagem(String(args.url));if(!b)throw new Error('Não consegui abrir essa imagem.');
          args={tipo:b.subarray(0,4).toString('hex')==='89504e47'?'png':'jpg',dados:b};
        }
        const tipo=String(args.tipo||'').toLowerCase().replace('jpeg','jpg');
        if(!['jpg','png','webp'].includes(tipo))throw new Error('Capa precisa ser jpg, png ou webp.');
        return await call('PUT','/admin/catalog/capa?tipo='+tipo,{body:Buffer.from(args.dados||[]),headers:{'content-type':'application/octet-stream'},timeout:60000});
      }
      default:throw new Error('Ação do catálogo desconhecida.');
    }
  }
  // 2.5.0: perfil na conta, Comunidade e mensagens (lume-api: /profile, /users, /messages, /block).
  async function community(action,args={}){
    if(!connected())throw new Error('Entre na conta Lume para usar o perfil e a Comunidade.');
    const q=v=>encodeURIComponent(String(v||''));
    try{
      switch(action){
        case 'profile-get':{const r=await call('GET','/profile');try{onAccount(r?.account)}catch{}return r}
        case 'profile-put':{const r=await call('PUT','/profile',{body:args.profile||{}});try{onAccount(r?.account)}catch{}return r}
        case 'users':return await call('GET','/users');
        case 'conversations':return await call('GET','/messages');
        case 'thread':return await call('GET','/messages/with?u='+q(args.user)+(args.after?'&after='+q(args.after):''));
        case 'send':return await call('POST','/messages/send',{body:{to:String(args.to||''),text:String(args.text||'')}});
        case 'block':return await call('POST','/block',{body:{id:String(args.id||''),blocked:args.blocked!==false}});
        // salas de bate-papo (estilo mIRC)
        case 'rooms':return await call('GET','/rooms');
        case 'room-create':return await call('POST','/rooms',{body:{name:String(args.name||''),topic:String(args.topic||'')}});
        case 'room-messages':return await call('GET','/rooms/messages?r='+q(args.room)+(args.after?'&after='+q(args.after):''));
        case 'room-send':return await call('POST','/rooms/send',{body:{room:String(args.room||''),text:String(args.text||'')}});
        case 'room-react':return await call('POST','/rooms/react',{body:{room:String(args.room||''),id:String(args.id||''),emoji:String(args.emoji||'')}});
        case 'room-delete-message':return await call('POST','/rooms/delete-message',{body:{room:String(args.room||''),id:String(args.id||'')}});
        case 'room-delete':return await call('POST','/rooms/delete',{body:{room:String(args.room||'')}});
        // moderação (2.6.0): regras, denúncias e painel do moderador (o servidor confere quem é moderador)
        case 'rules':return await call('GET','/community/rules');
        case 'rules-accept':return await call('POST','/community/rules',{body:{}});
        case 'report':return await call('POST','/reports',{body:{kind:String(args.kind||''),room:String(args.room||''),id:String(args.id||''),user:String(args.user||''),reason:String(args.reason||''),note:String(args.note||'')}});
        case 'mod-reports':return await call('GET','/mod/reports'+(args.all?'?status=todas':''));
        case 'mod-users':return await call('GET','/mod/users?q='+q(args.q));
        case 'mod-report':return await call('POST','/mod/report',{body:{id:String(args.id||''),status:args.status==='aberta'?'aberta':'resolvida'}});
        case 'mod-delete-message':return await call('POST','/mod/delete-message',{body:{report:String(args.report||'')}});
        case 'mod-mute':return await call('POST','/mod/mute',{body:{user:String(args.user||''),minutes:Number(args.minutes)||0,reason:String(args.reason||'')}});
        case 'mod-ban':return await call('POST','/mod/ban',{body:{user:String(args.user||''),banned:args.banned!==false,reason:String(args.reason||'')}});
        case 'mod-unlist':return await call('POST','/mod/unlist',{body:{user:String(args.user||''),hidden:args.hidden!==false}});
      }
    }catch(error){if(error.status===401)await sessionLost();throw error}
    throw new Error('Ação desconhecida.');
  }
  async function revoke(id){
    if(!connected())throw new Error('Entre na conta Lume antes de desconectar um aparelho.');
    const clean=String(id||'').trim();
    if(!clean)throw new Error('Aparelho inválido.');
    try{await call('POST','/devices/revoke',{body:{id:clean}});return devices()}
    catch(error){if(error.status===401)await sessionLost();throw error}
  }

  // Sessão do Internet Archive: o desktop mantém o login na partição persistente
  // do Electron e envia somente cookies autorizados, nunca a senha, para o relay
  // criptografado do Railway. O PS4 usa esse relay para os downloads protegidos.
  async function archiveSync(cookies=[]){
    if(!connected())throw new Error('Entre na conta Lume antes de sincronizar o Archive.');
    const safe=Array.isArray(cookies)?cookies.filter(cookie=>cookie&&typeof cookie==='object').map(cookie=>({
      name:String(cookie.name||''),value:String(cookie.value||''),domain:String(cookie.domain||''),
      path:String(cookie.path||'/'),secure:Boolean(cookie.secure),expirationDate:cookie.expirationDate
    })):[];
    const data=await call('PUT','/archive/session',{body:{cookies:safe}});
    return {ok:true,authenticated:Boolean(data.authenticated),savedAt:data.savedAt||null,count:Number(data.count)||safe.length};
  }

  // ---------- arquivos locais
  // devolve Map(caminhoNuvem -> {file, console, name})
  async function localFiles(){
    const map=new Map();
    for(const [kind,folder,prefix] of [['sram','saves','saves'],['state','states','states/desktop']]){
      for(const consoleId of CONSOLE_IDS){
        let entries=[];
        try{entries=await fsp.readdir(path.join(retroDir(),folder,consoleId),{withFileTypes:true})}catch{}
        for(const entry of entries){
          if(!entry.isFile()||skipName(entry.name)||!segmentOk(entry.name))continue;
          map.set(prefix+'/'+consoleId+'/'+entry.name,{kind,console:consoleId,name:entry.name,file:path.join(retroDir(),folder,consoleId,entry.name)});
        }
      }
    }
    return map;
  }
  function localTarget(cloudPath){
    const parts=cloudPath.split('/');
    if(parts[0]==='saves'&&parts.length===3&&CONSOLE_IDS.includes(parts[1])&&segmentOk(parts[2])&&!skipName(parts[2]))
      return {kind:'sram',console:parts[1],name:parts[2],file:path.join(retroDir(),'saves',parts[1],parts[2])};
    if(parts[0]==='states'&&parts[1]==='desktop'&&parts.length===4&&CONSOLE_IDS.includes(parts[2])&&segmentOk(parts[3])&&!skipName(parts[3]))
      return {kind:'state',console:parts[2],name:parts[3],file:path.join(retroDir(),'states',parts[2],parts[3])};
    return null; // states/ps4/... e consoles que o desktop não tem: não mexe
  }
  const gameBase=name=>name.replace(/\.(srm|state)$/i,'');
  async function readSynced(){try{return JSON.parse(await fsp.readFile(stateFile(),'utf8'))}catch{return {}}}
  async function writeSynced(map){await fsp.mkdir(cloudDir(),{recursive:true});await fsp.writeFile(stateFile()+'.tmp',JSON.stringify(map,null,1));await fsp.rename(stateFile()+'.tmp',stateFile())}

  // ---------- sincronização
  async function runSync(reason){
    if(!connected())return {skipped:true,message:'Conta Lume não conectada.'};
    let up=0,down=0,failed=0,conflicts=0,keptLocal=0,keptCloud=0;const errors=[];
    let remote;
    try{remote=await call('GET','/saves')}
    catch(error){
      if(error.status===401){await sessionLost();return {error:last.message}}
      last={at:now(),message:'Nuvem: '+error.message,up,down,failed:1,conflicts};publish();return {error:error.message};
    }
    const synced=await readSynced();
    const locals=await localFiles();
    const remotes=new Map();
    for(const f of remote.files||[]){if(localTarget(f.path))remotes.set(f.path,f)}
    const paths=new Set([...locals.keys(),...remotes.keys()]);
    for(const p of [...Object.keys(synced)])if(!paths.has(p))delete synced[p];
    let lost=false;
    for(const p of paths){
      const target=locals.get(p)||localTarget(p);
      if(isPlaying(target.console,gameBase(target.name)))continue; // o jogo está aberto: sincroniza quando fechar
      const r=remotes.get(p);
      let data=null,stat=null;
      if(locals.has(p)){try{data=await fsp.readFile(target.file);stat=await fsp.stat(target.file)}catch{}}
      const lsha=data?sha256(data):'',rsha=r?.sha256||'',base=synced[p]||'';
      if(!data&&!r){delete synced[p];continue}
      if(data&&r&&lsha===rsha){synced[p]=lsha;continue}
      const localChanged=Boolean(data)&&lsha!==base,remoteChanged=Boolean(r)&&rsha!==base;
      const lmtime=stat?Math.floor(stat.mtimeMs/1000):0,rmtime=Number(r?.mtime)||0;
      let dir;
      if(data&&!r)dir='up';
      else if(!data&&r)dir='down';
      else if(localChanged&&!remoteChanged)dir='up';
      else if(!localChanged&&remoteChanged)dir='down';
      else dir=lmtime>=rmtime?'up':'down';
      const conflict=Boolean(data&&r&&localChanged&&remoteChanged);
      if(conflict)conflicts++;
      try{
        if(dir==='up'){
          const q='/saves/file?p='+encodeURIComponent(p)+'&mtime='+lmtime+(conflict?'&force=1':'');
          await call('PUT',q,{body:data,headers:{'content-type':'application/octet-stream','x-lume-base':r?(base||rsha):'none'}});
          synced[p]=lsha;up++;if(conflict)keptCloud++;
        }else{
          const response=await call('GET','/saves/file?p='+encodeURIComponent(p),{raw:true});
          if(!response.ok){const e=new Error('HTTP '+response.status);e.status=response.status;throw e}
          const got=Buffer.from(await response.arrayBuffer());
          if(sha256(got)!==rsha)throw new Error('o arquivo veio diferente do esperado; tento de novo depois');
          await fsp.mkdir(path.dirname(target.file),{recursive:true});
          if(conflict)await fsp.rename(target.file,target.file+'.desktop-'+Math.floor(now()/1000)+'.bak');
          await fsp.writeFile(target.file+'.tmp',got);
          await fsp.rename(target.file+'.tmp',target.file);
          const when=Number(response.headers.get('x-lume-mtime'))||rmtime;
          if(when)await fsp.utimes(target.file,when,when).catch(()=>{});
          synced[p]=rsha;down++;if(conflict)keptLocal++;
        }
      }catch(error){
        if(error.status===401){lost=true;break}
        failed++;errors.push(p+': '+error.message);
      }
    }
    await writeSynced(synced);
    if(lost){await sessionLost();return {error:last.message}}
    const parts=[];
    if(up)parts.push(up+(up===1?' save enviado':' saves enviados'));
    if(down)parts.push(down+(down===1?' baixado':' baixados'));
    if(keptLocal)parts.push(keptLocal+(keptLocal===1?' conflito: a cópia do PC ficou guardada como .bak':' conflitos: as cópias do PC ficaram guardadas como .bak'));
    if(keptCloud)parts.push(keptCloud+(keptCloud===1?' conflito: a versão anterior ficou guardada na nuvem':' conflitos: as versões anteriores ficaram guardadas na nuvem'));
    if(failed)parts.push(failed+' com erro');
    last={at:now(),reason,up,down,failed,conflicts,errors:errors.slice(0,5),message:parts.length?'Nuvem: '+parts.join(', ')+'.':'Nuvem: tudo em dia.'};
    publish();
    return last;
  }
  // Uma sincronização por vez; pedidos durante uma rodada viram mais uma rodada no fim.
  function sync(reason='manual'){
    if(running){again=true;return running}
    running=(async()=>{
      publish();
      let result;
      try{
        do{again=false;result=await runSync(reason)}while(again);
      }catch(error){result={error:error.message};last={...last,at:now(),message:'Nuvem: '+error.message};}
      finally{running=null;publish()}
      return result;
    })();
    return running;
  }
  function syncSoon(delay=1500,reason='auto'){
    if(!connected())return;
    clearTimeout(timer);
    timer=setTimeout(()=>sync(reason).catch(()=>{}),delay);
  }

  function register(){
    ipcMain.handle('cloud-status',()=>status());
    ipcMain.handle('cloud-login',(_e,{email,password}={})=>authenticate('login',email,password));
    ipcMain.handle('cloud-register',(_e,{email,password}={})=>authenticate('register',email,password));
    ipcMain.handle('cloud-logout',()=>logout());
    ipcMain.handle('cloud-approve',(_e,code)=>approve(code));
    ipcMain.handle('cloud-sync',()=>sync('manual'));
    ipcMain.handle('cloud-devices',()=>devices());
    ipcMain.handle('cloud-revoke',(_e,id)=>revoke(id));
    ipcMain.handle('cloud-catalog',(_e,action,args)=>catalog(String(action||''),args&&typeof args==='object'?args:{}));
    ipcMain.handle('cloud-community',(_e,action,args)=>community(String(action||''),args&&typeof args==='object'?args:{}));
    ipcMain.handle('archive-sync-session',async()=>{
      const cookies=await require('electron').session.fromPartition('persist:lume-archive').cookies.get({});
      return archiveSync(cookies);
    });
  }
  return {register,call,contaId,sessionLost,catalog,status,sync,syncSoon,login:(e,p)=>authenticate('login',e,p),registerAccount:(e,p)=>authenticate('register',e,p),logout,approve,devices,revoke,archiveSync,connected,_internals:{localTarget,localFiles,apiUrl}};
}

module.exports={createCloudSync,DEFAULT_API,CONSOLE_IDS};
