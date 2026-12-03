// Atualização automática do Lume Homebrew (desktop), no mesmo esquema do PS4:
// um manifesto ASSINADO (ECDSA P-256, a mesma chave das atualizações do PS4) publicado no GitHub.
//
//   1. Ao abrir (e a cada 6 horas) o app lê o manifesto e confere a assinatura com a chave pública abaixo.
//   2. Se a versão for mais nova, baixa sozinho em segundo plano e confere o SHA-256.
//   3. Pronto para instalar: o app mostra "Reiniciar e atualizar". Se a pessoa só fechar o Lume, o
//      instalador roda ao fechar (versão instalada). Na versão portátil, o .exe novo fica ao lado do antigo
//      e abre no lugar dele; o antigo é apagado na abertura seguinte.
//
// O manifesto é publicado por tools/publicar-desktop.mjs. A chave privada fica só no PC de quem publica
// (%USERPROFILE%\.lume\ps4-update-key.pem) e nunca entra no projeto.
const fs=require('fs');
const fsp=fs.promises;
const path=require('path');
const crypto=require('crypto');
const {spawn}=require('child_process');

const REPO='contatorockscoffee-arch/lume-games';
const MANIFEST_URL=process.env.LUME_UPDATE_MANIFEST||`https://github.com/${REPO}/releases/download/desktop-latest/lume-desktop-update.json`;
const CHECK_EVERY=6*60*60*1000;
// Chave PÚBLICA (ponto não comprimido 04|X|Y), igual a ps4-sdl-retro/SDL2/lume_update_key.h.
const PUBKEY_RAW=Buffer.from('04bf03de17cfd8a0e7cd7727fb88f5883f0cc3f58d896e9c71cdd6de7d96c05ad01552b43aa087904834663' +
  '1f1c736e2019235d8f51fe38ebbf3ca5d960b0a9239','hex');

function publicKey(){
  return crypto.createPublicKey({key:{kty:'EC',crv:'P-256',x:PUBKEY_RAW.subarray(1,33).toString('base64url'),y:PUBKEY_RAW.subarray(33,65).toString('base64url')},format:'jwk'});
}
// Texto assinado. tools/publicar-desktop.mjs monta exatamente o mesmo.
function signedMessage(m){
  const f=x=>[x.name,String(x.size),String(x.sha256).toLowerCase(),x.url].join('\n');
  return ['LUME-DESKTOP-UPDATE-1',m.app,m.version,f(m.installer),f(m.portable)].join('\n');
}
function verifyManifest(m){
  if(!m||m.app!=='Lume Homebrew'||!/^\d+\.\d+\.\d+$/.test(m.version||''))throw new Error('manifesto inválido');
  for(const x of [m.installer,m.portable]){
    if(!x||!/^https:\/\/github\.com\//.test(x.url||'')||!/^[0-9a-f]{64}$/i.test(x.sha256||'')||!(x.size>0)||!/^[\w.-]+\.exe$/i.test(x.name||''))throw new Error('manifesto inválido');
  }
  const ok=/^[0-9a-f]{128}$/i.test(m.sig||'')&&crypto.verify('sha256',Buffer.from(signedMessage(m),'utf8'),{key:publicKey(),dsaEncoding:'ieee-p1363'},Buffer.from(m.sig,'hex'));
  if(!ok)throw new Error('a assinatura da atualização não confere');
  return m;
}
function newer(a,b){const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++){if(x[i]!==y[i])return x[i]>y[i]}return false}
async function sha256File(file){
  return new Promise((resolve,reject)=>{const h=crypto.createHash('sha256');fs.createReadStream(file).on('data',d=>h.update(d)).on('end',()=>resolve(h.digest('hex'))).on('error',reject)});
}
function canWrite(dir){try{const p=path.join(dir,'.lume-update-test-'+process.pid);fs.writeFileSync(p,'');fs.rmSync(p,{force:true});return true}catch{return false}}

function createUpdater({app,ipcMain,send,net}){
  const portableExe=process.env.PORTABLE_EXECUTABLE_FILE||'';
  const mode=!app.isPackaged?'dev':portableExe?'portable':'installer';
  let state={state:'idle',current:app.getVersion(),mode};
  let manifest=null,readyFile='',installOnQuit=false,checking=null,timer=null;
  const set=patch=>{state={...state,...patch,current:app.getVersion(),mode};send('app-update',state);return state};
  const updatesDir=()=>path.join(app.getPath('userData'),'atualizacoes');

  async function fetchJson(url){
    const r=await net.fetch(url+(url.includes('?')?'&':'?')+'t='+Date.now(),{cache:'no-store'});
    if(r.status===404)return null;
    if(!r.ok)throw new Error('servidor respondeu '+r.status);
    return r.json();
  }
  async function download(entry,target,onProgress){
    const part=target+'.part';
    let start=0;try{start=fs.statSync(part).size}catch{}
    if(start>entry.size){fs.rmSync(part,{force:true});start=0}
    if(start<entry.size){
      const r=await net.fetch(entry.url,{headers:start?{Range:'bytes='+start+'-'}:{}});
      if(!r.ok)throw new Error('download respondeu '+r.status);
      if(start&&r.status!==206)start=0;               // o servidor ignorou o Range: recomeça
      const out=fs.createWriteStream(part,{flags:start?'a':'w'});
      let done=start,last=0;
      try{
        for await(const chunk of r.body){
          if(!out.write(chunk))await new Promise(res=>out.once('drain',res));
          done+=chunk.length;
          const now=Date.now();if(now-last>400){last=now;onProgress(done)}
        }
      }finally{await new Promise(res=>out.end(res))}
    }
    onProgress(entry.size);
    const hash=await sha256File(part);
    if(hash.toLowerCase()!==entry.sha256.toLowerCase()){fs.rmSync(part,{force:true});throw new Error('o arquivo baixado não confere (SHA-256)')}
    fs.rmSync(target,{force:true});fs.renameSync(part,target);
    return target;
  }

  async function check(manual=false){
    if(checking)return checking;
    if(state.state==='ready')return state;
    checking=(async()=>{
      if(mode==='dev'&&!process.env.LUME_UPDATE_MANIFEST)return set({state:'dev',message:'Versão de desenvolvimento: a atualização automática só funciona no app instalado ou portátil.'});
      set({state:'checking',message:'Procurando atualização…'});
      try{
        const raw=await fetchJson(MANIFEST_URL);
        if(!raw)return set({state:'none',message:'Você está na versão mais nova.',checkedAt:Date.now()});
        manifest=verifyManifest(raw);
        if(!newer(manifest.version,app.getVersion()))return set({state:'none',message:'Você está na versão mais nova.',checkedAt:Date.now()});
        const entry=mode==='portable'?manifest.portable:manifest.installer;
        let dir=updatesDir();
        if(mode==='portable'){const d=path.dirname(portableExe);if(canWrite(d))dir=d}
        fs.mkdirSync(dir,{recursive:true});
        const target=path.join(dir,entry.name);
        set({state:'downloading',version:manifest.version,notes:manifest.notes||'',total:entry.size,done:0,message:'Baixando a versão '+manifest.version+'…'});
        await download(entry,target,done=>set({done}));
        readyFile=target;installOnQuit=mode==='installer';
        return set({state:'ready',version:manifest.version,notes:manifest.notes||'',message:'A versão '+manifest.version+' está pronta. Reinicie o Lume para atualizar.'});
      }catch(error){
        return set({state:'error',message:(manual?'Não foi possível atualizar: ':'Atualização indisponível agora: ')+(error?.message||error)});
      }
    })().finally(()=>{checking=null});
    return checking;
  }

  function runInstaller(relaunch){
    const args=['/S','--updated'];if(relaunch)args.push('--force-run');
    try{
      const child=spawn(readyFile,args,{detached:true,stdio:'ignore'});
      child.on('error',()=>elevated(args));
      child.unref();
    }catch{elevated(args)}
  }
  // Instalação "para todos os usuários" (Arquivos de Programas) pede permissão de administrador.
  function elevated(args){
    const ps="Start-Process -FilePath '"+readyFile.replace(/'/g,"''")+"' -ArgumentList '"+args.join(' ')+"' -Verb RunAs";
    spawn('powershell.exe',['-NoProfile','-WindowStyle','Hidden','-Command',ps],{detached:true,stdio:'ignore'}).unref();
  }
  function install(){
    if(state.state!=='ready'||!readyFile||!fs.existsSync(readyFile))return {ok:false,message:'Nenhuma atualização pronta.'};
    if(mode==='portable'){
      // O .exe novo abre e apaga o antigo depois que este fechar.
      spawn(readyFile,[],{detached:true,stdio:'ignore',env:{...process.env,PORTABLE_EXECUTABLE_FILE:'',LUME_PORTATIL_ANTIGO:portableExe}}).unref();
    }else{installOnQuit=false;runInstaller(true)}
    setTimeout(()=>app.quit(),300);
    return {ok:true};
  }
  // Fechou sem clicar em reiniciar: a versão instalada atualiza ao fechar.
  app.on('will-quit',()=>{if(installOnQuit&&readyFile&&fs.existsSync(readyFile)){installOnQuit=false;runInstaller(false)}});

  // Portátil: apaga o .exe da versão anterior (só se o nome for de um Lume Homebrew portátil).
  function cleanupOldPortable(){
    const old=process.env.LUME_PORTATIL_ANTIGO||'';
    if(!old||old===portableExe||!/^Lume-Homebrew-[\w.-]*Portable[\w.-]*\.exe$/i.test(path.basename(old)))return;
    let tries=0;const tick=()=>{try{fs.rmSync(old,{force:true})}catch{if(++tries<10)setTimeout(tick,3000)}};setTimeout(tick,4000);
  }
  // Instalada: limpa instaladores de versões antigas que ficaram na pasta de atualizações.
  async function cleanupOldInstallers(){
    // Só apaga versões já instaladas (iguais ou mais velhas); um download pela metade de uma versão nova fica para retomar.
    try{for(const name of await fsp.readdir(updatesDir())){const v=name.match(/(\d+\.\d+\.\d+)/)?.[1];if(v&&!newer(v,app.getVersion()))await fsp.rm(path.join(updatesDir(),name),{force:true})}}catch{}
  }

  function register(){
    ipcMain.handle('app-update-state',()=>state);
    ipcMain.handle('app-update-check',()=>check(true));
    ipcMain.handle('app-update-install',()=>install());
    // Compatibilidade com a 1.8.x (o download já é automático).
    ipcMain.handle('app-update-download',()=>check(true));
    cleanupOldPortable();
    if(mode==='installer')cleanupOldInstallers();
  }
  function start(){
    setTimeout(()=>check(false),8000);
    timer=setInterval(()=>check(false),CHECK_EVERY);timer.unref?.();
  }
  return {register,start,check,install,get state(){return state}};
}

module.exports={createUpdater,signedMessage,verifyManifest,MANIFEST_URL};
