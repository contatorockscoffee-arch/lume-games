// Teste local de Perfil, Comunidade e Mensagens do lume-api (servidor em porta aleatória, dados em pasta temporária).
// Uso: node cloud/test-comunidade.mjs
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-api-comunidade-'));
const PORT=20000+Math.floor(Math.random()*20000);
const base='http://127.0.0.1:'+PORT;
let failures=0;
const step=(name,ok,detail)=>{if(!ok)failures++;console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail):'')};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const server=spawn(process.execPath,[path.join(here,'server.js')],{env:{...process.env,PORT:String(PORT),LUME_DB:path.join(dir,'db.json'),LUME_SESSION_SECRET:'teste-'+Date.now()},stdio:'ignore'});
async function call(method,route,{token,body}={}){
  const r=await fetch(base+route,{method,headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
  return {status:r.status,data:await r.json().catch(()=>({}))};
}
try{
  for(let i=0;i<50;i++){try{if((await fetch(base+'/health')).ok)break}catch{}await sleep(100)}
  const reg=async email=>(await call('POST','/auth/register',{body:{email,password:'senha-de-teste-123'}})).data;
  const ana=await reg('ana@teste.invalid'),bia=await reg('bia@teste.invalid'),caio=await reg('caio@teste.invalid');
  step('Três contas de teste criadas',Boolean(ana.token&&bia.token&&caio.token));
  // perfil
  let r=await call('PUT','/profile',{token:ana.token,body:{nickname:'Ana Gamer',avatar:'lume-estrela',age:19,bio:'Gosto de jogos de corrida',favorite:'PS2',color:'#63e6ff'}});
  step('PUT /profile grava apelido, avatar, idade, bio',r.status===200&&r.data.profile.nickname==='Ana Gamer'&&r.data.profile.age===19,r.data);
  r=await call('GET','/profile',{token:ana.token});
  step('GET /profile devolve o próprio perfil (com idade)',r.data.profile.avatar==='lume-estrela'&&r.data.profile.age===19&&r.data.profile.listed===true,r.data);
  r=await call('PUT','/profile',{token:ana.token,body:{nickname:'A'}});
  step('Apelido curto demais é recusado',r.status===400,r.data);
  r=await call('PUT','/profile',{token:ana.token,body:{avatar:'../../etc'}});
  step('Avatar inválido é recusado',r.status===400,r.data);
  r=await call('PUT','/profile',{token:ana.token,body:{age:300}});
  step('Idade inválida é recusada',r.status===400,r.data);
  await call('PUT','/profile',{token:bia.token,body:{nickname:'Bia',avatar:'lume-controle'}});
  await call('PUT','/profile',{token:caio.token,body:{nickname:'Caio',listed:false}});
  // comunidade
  r=await call('GET','/users',{token:bia.token});
  const names=r.data.users.map(u=>u.nickname);
  const leak=JSON.stringify(r.data).match(/@teste\.invalid|"age"|"email"/);
  step('GET /users lista quem aparece (Ana) e esconde quem saiu da lista (Caio)',names.includes('Ana Gamer')&&!names.includes('Caio')&&!names.includes('Bia'),names);
  step('Lista não mostra e-mail nem idade de ninguém',!leak,leak?.[0]);
  step('Quem acabou de usar aparece como online',r.data.users.find(u=>u.nickname==='Ana Gamer')?.online===true,r.data.users[0]);
  // mensagens
  const anaId=r.data.users.find(u=>u.nickname==='Ana Gamer').id;
  r=await call('POST','/messages/send',{token:bia.token,body:{to:anaId,text:'Oi Ana! Bora jogar?'}});
  step('Bia manda mensagem para Ana (sem precisar adicionar)',r.status===200&&r.data.message.mine===true,r.data);
  const biaId=(await call('GET','/users',{token:ana.token})).data.users.find(u=>u.nickname==='Bia').id;
  r=await call('GET','/messages',{token:ana.token});
  step('Ana vê a conversa com 1 não lida',r.data.unread===1&&r.data.conversations[0].user.nickname==='Bia'&&r.data.conversations[0].lastText==='Oi Ana! Bora jogar?',r.data);
  r=await call('GET','/messages/with?u='+biaId,{token:ana.token});
  step('Abrir a conversa mostra a mensagem (dela, não minha)',r.data.messages.length===1&&r.data.messages[0].mine===false,r.data.messages);
  r=await call('GET','/messages',{token:ana.token});
  step('Depois de abrir, não lidas zera',r.data.unread===0,r.data.unread);
  await call('POST','/messages/send',{token:ana.token,body:{to:biaId,text:'Bora! Linha 1\nLinha 2'}});
  r=await call('GET','/messages/with?u='+anaId,{token:bia.token});
  step('Resposta chega com quebra de linha e na ordem',r.data.messages.length===2&&r.data.messages[1].text==='Bora! Linha 1\nLinha 2'&&r.data.messages[1].mine===false,r.data.messages);
  r=await call('GET','/messages/with?u='+anaId+'&after='+encodeURIComponent(r.data.messages[0].at),{token:bia.token});
  step('"after" traz só as novas',r.data.messages.length===1,r.data.messages.length);
  r=await call('POST','/messages/send',{token:bia.token,body:{to:anaId,text:'   '}});
  step('Mensagem vazia é recusada',r.status===400,r.data);
  r=await call('POST','/messages/send',{token:bia.token,body:{to:anaId,text:'x'.repeat(5000)}});
  r=await call('GET','/messages/with?u='+anaId,{token:bia.token});
  step('Mensagem longa é cortada em 1000 caracteres',r.data.messages.at(-1).text.length===1000,r.data.messages.at(-1).text.length);
  // bloquear
  r=await call('POST','/block',{token:ana.token,body:{id:biaId,blocked:true}});
  step('Ana bloqueia Bia',r.data.blocked===true,r.data);
  r=await call('POST','/messages/send',{token:bia.token,body:{to:anaId,text:'oi?'}});
  step('Bia não consegue mais mandar mensagem para Ana',r.status===403,r.data);
  r=await call('GET','/users',{token:bia.token});
  step('Ana some da lista da Bia (e a Bia da lista da Ana)',!r.data.users.some(u=>u.id===anaId)&&!(await call('GET','/users',{token:ana.token})).data.users.some(u=>u.id===biaId));
  r=await call('POST','/block',{token:ana.token,body:{id:biaId,blocked:false}});
  r=await call('POST','/messages/send',{token:bia.token,body:{to:anaId,text:'voltei'}});
  step('Desbloquear volta a permitir mensagens',r.status===200,r.data);
  // sem conta
  r=await call('GET','/users');
  step('Sem conta: nada da comunidade',r.status===401);
  // rotas antigas continuam
  r=await call('GET','/me',{token:ana.token});
  step('Rotas antigas continuam (/me)',r.status===200&&r.data.user.email==='ana@teste.invalid');
  r=await call('GET','/saves',{token:ana.token});
  step('Rotas antigas continuam (/saves)',r.status===200&&Array.isArray(r.data.files));
}catch(error){step('Erro inesperado',false,String(error.message||error))}
finally{server.kill();fs.rmSync(dir,{recursive:true,force:true})}
console.log(failures?failures+' falha(s).':'COMUNIDADE OK');
process.exit(failures?1:0);
