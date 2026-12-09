// O Internet Archive fora do ar não pode derrubar o lume-api (queda de 2026-12-06: ConnectTimeoutError no
// relay /archive/proxy encerrava o processo inteiro). Servidor de verdade, com dados inventados e sem internet:
// um arquivo carregado antes do servidor troca o fetch por um que sempre falha.
// Uso: node cloud/test-archive-queda.mjs
import {portaLivre} from './test-porta.mjs';
import {spawn} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-api-archive-'));
const PORT=await portaLivre(),base='http://127.0.0.1:'+PORT,KEY='chave-de-teste';
let failures=0;
const step=(name,ok,detail)=>{if(!ok)failures++;console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail):'')};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const falso=path.join(dir,'fetch-falso.mjs');
fs.writeFileSync(falso,`globalThis.fetch=async()=>{throw Object.assign(new TypeError('fetch failed'),{cause:Object.assign(new Error('Connect Timeout Error'),{code:'UND_ERR_CONNECT_TIMEOUT'})})};`);
const server=spawn(process.execPath,['--import',pathToFileURL(falso).href,path.join(here,'server.js')],
  {env:{...process.env,PORT:String(PORT),LUME_DB:path.join(dir,'db.json'),LUME_ARCHIVE_DIR:path.join(dir,'archive'),LUME_SESSION_SECRET:'teste',LUME_ARCHIVE_SESSION_KEY:KEY},stdio:'ignore'});
const saiu=new Promise(r=>server.once('exit',r));
try{
  for(let i=0;i<50;i++){try{if((await fetch(base+'/health')).ok)break}catch{}await sleep(100)}
  const reg=await (await fetch(base+'/auth/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'ana@teste.invalid',password:'senha-de-teste-123'})})).json();
  const headers={authorization:'Bearer '+reg.token};
  const id=(await (await fetch(base+'/profile',{headers})).json()).account.id;
  const arquivo=path.join(dir,'archive',id.replace(/[^a-zA-Z0-9-]/g,'')+'.bin');
  fs.mkdirSync(path.dirname(arquivo),{recursive:true});
  const proxy=async()=>{try{const r=await fetch(base+'/archive/proxy?u='+encodeURIComponent('https://archive.org/download/jogo-teste/jogo-teste.zip'),{headers,signal:AbortSignal.timeout(5000)});return {status:r.status,data:await r.json().catch(()=>({}))}}catch(e){return {status:0,erro:e.cause?.code||e.name}}};
  const vivo=async()=>{await sleep(200);try{return server.exitCode===null&&(await fetch(base+'/health')).ok}catch{return false}};

  // sessão do Archive inventada, no mesmo formato cifrado do servidor
  const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',crypto.createHash('sha256').update(KEY).digest(),iv);
  const data=Buffer.concat([c.update(JSON.stringify({v:1,cookies:[]})),c.final()]);
  fs.writeFileSync(arquivo,JSON.stringify({v:1,iv:iv.toString('base64url'),tag:c.getAuthTag().toString('base64url'),data:data.toString('base64url')}));
  let r=await proxy();
  step('Archive sem resposta: 502 (o PS4 tenta de novo)',r.status===502&&Boolean(r.data.error),r);
  step('Archive sem resposta: o servidor continua no ar',await vivo());

  // qualquer outro erro do relay também vira resposta, nunca queda
  fs.writeFileSync(arquivo,'sessao estragada');
  r=await proxy();
  step('Sessão do Archive ilegível: responde com erro',r.status>=400,r);
  step('Sessão do Archive ilegível: o servidor continua no ar',await vivo());
}catch(e){step('Teste completo',false,String(e?.message||e))}
finally{server.kill();await saiu;fs.rmSync(dir,{recursive:true,force:true})}
console.log(failures?failures+' falha(s)':'Tudo certo');
process.exit(failures?1:0);
