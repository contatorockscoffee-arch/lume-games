// Downloads do Internet Archive não passam pelo servidor (2026-12-09: o relay /archive/proxy repassava cada byte
// e gerou 315 GB de saída paga no Railway). Servidor de verdade, com dados inventados e sem internet: um arquivo
// carregado antes do servidor troca o fetch por um que anota a chamada e falha.
// - /archive/proxy responde 410 na hora e nunca busca nada no Archive;
// - /archive/cookie devolve só os cookies da sessão do próprio usuário (para o aparelho baixar direto);
// - sessão ausente, ilegível ou sem login: erro claro, e o servidor continua no ar.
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
const falso=path.join(dir,'fetch-falso.mjs'),chamou=path.join(dir,'chamou-o-archive');
fs.writeFileSync(falso,`import fs from 'node:fs';globalThis.fetch=async()=>{fs.writeFileSync(${JSON.stringify(chamou)},'1');throw Object.assign(new TypeError('fetch failed'),{cause:Object.assign(new Error('Connect Timeout Error'),{code:'UND_ERR_CONNECT_TIMEOUT'})})};`);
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
  const pede=async(p,h=headers)=>{try{const r=await fetch(base+p,{headers:h,signal:AbortSignal.timeout(5000)});return {status:r.status,data:await r.json().catch(()=>({}))}}catch(e){return {status:0,data:{erro:String(e)}}}};
  const vivo=async()=>{await sleep(200);try{return server.exitCode===null&&(await fetch(base+'/health')).ok}catch{return false}};
  const sessao=cookies=>{
    const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',crypto.createHash('sha256').update(KEY).digest(),iv);
    const data=Buffer.concat([c.update(JSON.stringify({v:1,cookies})),c.final()]);
    fs.writeFileSync(arquivo,JSON.stringify({v:1,iv:iv.toString('base64url'),tag:c.getAuthTag().toString('base64url'),data:data.toString('base64url')}));
  };
  const futuro=Math.floor(Date.now()/1000)+86400;
  sessao([{name:'logged-in-user',value:'ana-teste',domain:'.archive.org',path:'/',secure:true,expirationDate:futuro},{name:'logged-in-sig',value:'assinatura-teste',domain:'.archive.org',path:'/',secure:true,expirationDate:futuro}]);

  // o proxy não repassa mais nada: 410 e nenhuma busca no Archive
  let r=await pede('/archive/proxy?u='+encodeURIComponent('https://archive.org/download/jogo-teste/jogo-teste.zip'));
  step('/archive/proxy responde 410 (não repassa arquivo)',r.status===410&&Boolean(r.data.error),r);
  step('/archive/proxy não busca nada no Archive',!fs.existsSync(chamou));

  // o aparelho pega só os cookies da própria sessão e baixa direto
  r=await pede('/archive/cookie');
  step('/archive/cookie devolve os cookies da sessão',r.status===200&&r.data.cookie==='logged-in-user=ana-teste; logged-in-sig=assinatura-teste',r);
  step('/archive/cookie não busca nada no Archive',!fs.existsSync(chamou));
  r=await pede('/archive/cookie',{});
  step('/archive/cookie sem conta Lume: 401',r.status===401,r);

  sessao([]);
  r=await pede('/archive/cookie');
  step('Sessão do Archive vazia: 409 com aviso',r.status===409&&Boolean(r.data.error),r);
  fs.rmSync(arquivo);
  r=await pede('/archive/cookie');
  step('Sem login no Archive: 409 com aviso',r.status===409&&Boolean(r.data.error),r);
  fs.writeFileSync(arquivo,'sessao estragada');
  r=await pede('/archive/cookie');
  step('Sessão do Archive ilegível: responde com erro',r.status>=400,r);
  step('Sessão do Archive ilegível: o servidor continua no ar',await vivo());
}catch(e){step('Teste completo',false,String(e?.message||e))}
finally{server.kill();await saiu;fs.rmSync(dir,{recursive:true,force:true})}
console.log(failures?failures+' falha(s)':'Tudo certo');
process.exit(failures?1:0);
