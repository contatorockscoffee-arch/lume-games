// Aba "FTP do PS4" (estilo FileZilla): pastas do PC e do PS4 lado a lado + fila de transferências.
// Navegação usa conexões curtas; a fila usa uma conexão própria e transfere um item por vez.
// Envio: grava "<nome>.lumi-XXXX.part" e renomeia no fim (o PS4 nunca vê arquivo pela metade).
// Recebimento: grava ".part" no PC e renomeia no fim. Excluir no PC manda para a Lixeira.
const path=require('node:path');
const fs=require('node:fs');
const fsp=fs.promises;
const os=require('node:os');
const {randomUUID}=require('node:crypto');

function remotePath(input){
  if(typeof input!=='string'||!input.startsWith('/')||/[\u0000-\u001f\\]/.test(input)){
    throw new Error('Informe um caminho absoluto do PS4, como /data/pkg.');
  }
  return path.posix.normalize(input).replace(/\/+$/,'')||'/';
}

function remoteName(input){
  if(typeof input!=='string'||!input.trim()||input==='.'||input==='..'||/[/\\\u0000-\u001f]/.test(input)){
    throw new Error('Informe um nome válido sem barras.');
  }
  return input;
}

const localName=input=>{
  if(typeof input!=='string'||!input.trim()||/[<>:"/\\|?*\u0000-\u001f]/.test(input)||input==='.'||input==='..')throw new Error('Nome inválido para o Windows.');
  return input.trim();
};
const localDir=input=>{
  if(typeof input!=='string'||!path.isAbsolute(input))throw new Error('Caminho do PC inválido.');
  return path.resolve(input);
};
// 2.2.0: data também quando o servidor só manda LIST estilo Unix ("Nov 30 12:00" ou "Nov 30 2025"),
// para a coluna "Modificado" ordenar certo. GoldHEN usa MLSD e já vem com data completa.
const MONTHS={jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11};
function parseUnixDate(raw){
  const m=/^([A-Za-z]{3})\s+(\d{1,2})\s+(?:(\d{4})|(\d{1,2}):(\d{2}))$/.exec(String(raw||'').trim());
  if(!m||MONTHS[m[1].toLowerCase()]===undefined)return null;
  const now=new Date();let year=m[3]?Number(m[3]):now.getFullYear();
  const d=new Date(year,MONTHS[m[1].toLowerCase()],Number(m[2]),Number(m[4]||0),Number(m[5]||0));
  if(!m[3]&&d-now>86400000)d.setFullYear(year-1);   // "Dez 31 10:00" visto em janeiro é do ano passado
  return isNaN(d)?null:d.toISOString();
}
function entriesFrom(list){
  return list.filter(e=>e.name!=='.'&&e.name!=='..').map(e=>({name:e.name,type:e.isDirectory?'folder':e.isFile?'file':'other',size:e.size||0,modifiedAt:e.modifiedAt?.toISOString?.()||parseUnixDate(e.rawModifiedAt),raw:e.rawModifiedAt||''}));
}

function registerFtpManager({ipcMain,shell,app,connect,send,podeReceber=async()=>true}){
  // ---------- PC
  async function drives(){
    const list=[];
    for(const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ'){const root=letter+':\\';try{await fsp.access(root);list.push({name:root,type:'drive',size:0,modifiedAt:null})}catch{}}
    return list;
  }
  ipcMain.handle('ftpm-local-list',async(_e,dir)=>{
    if(!dir)return {folder:'',parent:null,entries:await drives()};
    const folder=localDir(dir);
    const items=await fsp.readdir(folder,{withFileTypes:true});
    const entries=[];
    for(const item of items){
      if(item.name.startsWith('$')||/^(System Volume Information|desktop\.ini|thumbs\.db)$/i.test(item.name))continue;
      let stat=null;try{stat=await fsp.stat(path.join(folder,item.name))}catch{continue}
      entries.push({name:item.name,type:stat.isDirectory()?'folder':'file',size:stat.isDirectory()?0:stat.size,modifiedAt:stat.mtime.toISOString()});
    }
    const parent=path.dirname(folder);
    return {folder,parent:parent===folder?'':parent,entries};
  });
  ipcMain.handle('ftpm-local-places',()=>{
    const p=name=>{try{return app.getPath(name)}catch{return ''}};
    return [{name:'Este PC',path:''},{name:'Área de trabalho',path:p('desktop')},{name:'Downloads',path:p('downloads')},{name:'Documentos',path:p('documents')}].filter(x=>x.path!==undefined);
  });
  ipcMain.handle('ftpm-local-edit',async(_e,{folder,action,name,nextName})=>{
    const dir=localDir(folder);
    if(action==='mkdir'){await fsp.mkdir(path.join(dir,localName(name)));return {ok:true}}
    const target=path.join(dir,localName(name));
    if(action==='rename'){
      const next=path.join(dir,localName(nextName));
      let taken=false;try{await fsp.access(next);taken=true}catch{}
      if(taken)throw new Error('Já existe um item com esse nome.');
      await fsp.rename(target,next);return {ok:true};
    }
    if(action==='trash'){await shell.trashItem(target);return {ok:true}}
    if(action==='open'){shell.showItemInFolder(target);return {ok:true}}
    throw new Error('Operação desconhecida.');
  });

  // ---------- PS4
  async function withClient(config,action){const client=await connect(config);try{return await action(client)}finally{client.close()}}
  ipcMain.handle('ftpm-remote-list',(_e,{config,folder})=>withClient(config,async client=>{
    const dir=remotePath(folder);
    return {folder:dir,parent:dir==='/'?null:path.posix.dirname(dir),entries:entriesFrom(await client.list(dir))};
  }));
  ipcMain.handle('ftpm-remote-edit',(_e,{config,folder,action,name,nextName,destination})=>withClient(config,async client=>{
    const dir=remotePath(folder);
    if(action==='mkdir'){await client.send('MKD '+path.posix.join(dir,remoteName(name)));return {ok:true}}
    const target=path.posix.join(dir,remoteName(name));
    if(action==='rename'){await client.rename(target,path.posix.join(dir,remoteName(nextName)));return {ok:true}}
    if(action==='move'){                                                              // nunca por cima de outro nem para dentro de si
      const outra=remotePath(destination),novo=path.posix.join(outra,remoteName(name));
      if(novo===target)return {ok:true};
      if(outra===target||outra.startsWith(target+'/'))throw new Error('Escolha uma pasta fora do próprio item.');
      if(entriesFrom(await client.list(outra)).some(e=>e.name===name))throw new Error('Já existe um item com esse nome no destino.');
      await client.rename(target,novo);return {ok:true};
    }
    if(action==='delete-file'){await client.remove(target);return {ok:true}}
    if(action==='delete-folder'){await client.removeDir(target);return {ok:true}}   // apaga a pasta e o que tem dentro
    throw new Error('Operação desconhecida.');
  }));

  // ---------- Fila de transferências
  const queue=[];let running=false,current=null,currentClient=null;
  const publish=()=>send('ftpm-queue',queue.map(({id,direction,name,size,done,status,error,speed,local,remote})=>({id,direction,name,size,done,status,error,speed,local,remote})));
  async function expandUpload(local,remoteFolder,out){
    const stat=await fsp.stat(local);
    if(stat.isDirectory()){
      const base=path.posix.join(remoteFolder,remoteName(path.basename(local)));
      out.push({kind:'mkdir',remote:base});
      for(const child of await fsp.readdir(local))await expandUpload(path.join(local,child),base,out);
    }else out.push({kind:'file',local,remote:path.posix.join(remoteFolder,remoteName(path.basename(local))),size:stat.size});
  }
  async function expandDownload(client,remote,localFolder,type,size,out){
    if(type==='folder'){
      const base=path.join(localFolder,localName(path.posix.basename(remote).replace(/[<>:"|?*]/g,'_')));
      out.push({kind:'mkdir',local:base});
      for(const e of entriesFrom(await client.list(remote)))if(e.type!=='other')await expandDownload(client,path.posix.join(remote,e.name),base,e.type,e.size,out);
    }else out.push({kind:'file',remote,local:path.join(localFolder,path.posix.basename(remote).replace(/[<>:"|?*\\]/g,'_')),size});   // \ também: o nome vem do aparelho e não pode sair da pasta
  }
  ipcMain.handle('ftpm-enqueue',async(_e,{config,direction,items,localFolder,remoteFolder,overwrite})=>{
    const plan=[];
    if(direction==='up'){const dest=remotePath(remoteFolder);for(const it of items)await expandUpload(localDir(it.path),dest,plan)}
    else{
      const dest=localDir(localFolder);
      if(!await podeReceber(dest))return {ok:false,added:0};
      await withClient(config,async client=>{for(const it of items)await expandDownload(client,remotePath(it.path),dest,it.type,it.size||0,plan)});
    }
    for(const step of plan){
      queue.push({id:randomUUID(),config,direction,overwrite:Boolean(overwrite),...step,
        name:step.kind==='mkdir'?(direction==='up'?step.remote:step.local)+' (pasta)':path.basename(direction==='up'?step.local:step.local),
        size:step.size||0,done:0,status:'fila',error:'',speed:0});
    }
    publish();run();
    return {ok:true,added:plan.filter(s=>s.kind==='file').length};
  });
  ipcMain.handle('ftpm-cancel',(_e,id)=>{
    for(const item of queue)if((id==='todos'||item.id===id)&&item.status==='fila')item.status='cancelado';
    if(current&&(id==='todos'||current.id===id)){current.status='cancelado';try{currentClient?.close()}catch{}}
    publish();return true;
  });
  ipcMain.handle('ftpm-clear',()=>{for(let i=queue.length-1;i>=0;i--)if(!['fila','transferindo'].includes(queue[i].status))queue.splice(i,1);publish();return true});
  ipcMain.handle('ftpm-queue',()=>queue.map(({id,direction,name,size,done,status,error,speed})=>({id,direction,name,size,done,status,error,speed})));

  async function run(){
    if(running)return;running=true;
    try{
      while(true){
        const item=queue.find(x=>x.status==='fila');if(!item)break;
        current=item;item.status='transferindo';publish();
        try{
          if(!currentClient||currentClient.closed||currentClient.__host!==item.config.host){try{currentClient?.close()}catch{};currentClient=await connect(item.config);currentClient.__host=item.config.host}
          await transfer(currentClient,item);
          if(item.status==='transferindo')item.status=item.skipped?'pulado':'ok';
        }catch(error){
          if(item.status!=='cancelado'){item.status='erro';item.error=String(error.message||error)}
          try{currentClient?.close()}catch{};currentClient=null;
        }
        current=null;publish();
      }
    }finally{running=false;try{currentClient?.close()}catch{};currentClient=null}
  }
  async function transfer(client,item){
    if(item.kind==='mkdir'){
      if(item.direction==='up'){await client.ensureDir(item.remote);await client.cd('/')}
      else await fsp.mkdir(item.local,{recursive:true});
      return;
    }
    let last={t:Date.now(),b:0};
    client.trackProgress(info=>{
      item.done=Math.min(info.bytes,item.size||info.bytes);
      const now=Date.now();if(now-last.t>=500){item.speed=(info.bytes-last.b)/((now-last.t)/1000);last={t:now,b:info.bytes};publish()}
    });
    try{
      if(item.direction==='up'){
        const dir=path.posix.dirname(item.remote),name=path.posix.basename(item.remote);
        const exists=entriesFrom(await client.list(dir)).some(e=>e.name===name);
        if(exists&&!item.overwrite){item.skipped=true;item.done=item.size;return}
        const partial=path.posix.join(dir,name+'.lumi-'+randomUUID().slice(0,8)+'.part');
        try{
          await client.uploadFrom(item.local,partial);
          if(exists)await client.remove(item.remote).catch(()=>{});
          await client.rename(partial,item.remote);
        }catch(error){if(!client.closed)await client.remove(partial,true).catch(()=>{});throw error}
      }else{
        let exists=false;try{await fsp.access(item.local);exists=true}catch{}
        if(exists&&!item.overwrite){item.skipped=true;item.done=item.size;return}
        await fsp.mkdir(path.dirname(item.local),{recursive:true});
        const partial=item.local+'.lumi-'+randomUUID().slice(0,8)+'.part';
        try{await client.downloadTo(partial,item.remote);await fsp.rm(item.local,{force:true});await fsp.rename(partial,item.local)}
        finally{await fsp.unlink(partial).catch(()=>{})}
      }
      item.done=item.size;
    }finally{client.trackProgress()}
  }
}

module.exports={registerFtpManager};
