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
  // ---------- salas (estilo mIRC)
  r=await call('GET','/rooms',{token:bia.token});
  step('6 salas oficiais (Geral, Ajuda, Jogos antigos, PS4, Emuladores, Homebrew)',['Geral','Ajuda','Jogos antigos','PS4','Emuladores','Homebrew'].every(n=>r.data.rooms.some(x=>x.name===n&&x.official))&&r.data.reactions.length===8,r.data.rooms.map(x=>x.name));
  r=await call('POST','/rooms',{token:bia.token,body:{name:'Corrida retrô',topic:'Jogos de corrida antigos'}});
  const corrida=r.data.room;
  step('Criar sala própria',r.status===201&&corrida.mine===true,r.data);
  r=await call('POST','/rooms',{token:caio.token,body:{name:'corrida RETRÔ'}});
  step('Nome de sala repetido é recusado',r.status===409,r.data);
  r=await call('POST','/rooms',{token:caio.token,body:{name:'ab'}});
  step('Nome de sala curto é recusado',r.status===400,r.data);
  for(const n of ['Sala A1','Sala A2'])await call('POST','/rooms',{token:bia.token,body:{name:n}});
  r=await call('POST','/rooms',{token:bia.token,body:{name:'Sala A3'}});
  step('Máximo de 3 salas por pessoa',r.status===400,r.data);
  r=await call('POST','/rooms/send',{token:bia.token,body:{room:'geral',text:'Oi, pessoal! 🎮'}});
  const m1=r.data.message;
  step('Mandar mensagem na sala Geral (com emoji)',r.status===200&&m1.text==='Oi, pessoal! 🎮'&&m1.author.nickname==='Bia',r.data);
  r=await call('GET','/rooms/messages?r=geral',{token:ana.token});
  step('Quem entra na sala vê a mensagem, o autor e quem está na sala',r.data.messages.some(x=>x.id===m1.id&&!x.mine)&&r.data.here.some(u=>u.nickname==='Bia')&&!JSON.stringify(r.data).includes('@teste.invalid'),{here:r.data.here.map(u=>u.nickname)});
  r=await call('POST','/rooms/react',{token:ana.token,body:{room:'geral',id:m1.id,emoji:'🔥'}});
  step('Reagir com emoji',r.data.message.reactions.some(x=>x.emoji==='🔥'&&x.count===1&&x.mine),r.data.message.reactions);
  r=await call('POST','/rooms/react',{token:ana.token,body:{room:'geral',id:m1.id,emoji:'🔥'}});
  step('Reagir de novo tira a reação',!r.data.message.reactions.length,r.data.message.reactions);
  r=await call('POST','/rooms/react',{token:ana.token,body:{room:'geral',id:m1.id,emoji:'💩'}});
  step('Só reações da lista',r.status===400,r.data);
  const at=(await call('GET','/rooms/messages?r=geral',{token:ana.token})).data.messages.at(-1).at;
  await call('POST','/rooms/send',{token:ana.token,body:{room:'geral',text:'Bem-vinda!'}});
  r=await call('GET','/rooms/messages?r=geral&after='+encodeURIComponent(at),{token:bia.token});
  step('"after" traz as novas e as que mudaram (reações) da sala',r.data.messages.some(x=>x.text==='Bem-vinda!')&&r.data.messages.length<=2,r.data.messages.map(x=>x.text));
  r=await call('POST','/rooms/delete-message',{token:ana.token,body:{room:'geral',id:m1.id}});
  step('Não dá para apagar mensagem de outra pessoa (sala oficial)',r.status===403,r.data);
  r=await call('POST','/rooms/delete-message',{token:bia.token,body:{room:'geral',id:m1.id}});
  step('Apagar a própria mensagem',r.status===200&&!(await call('GET','/rooms/messages?r=geral',{token:bia.token})).data.messages.some(x=>x.id===m1.id));
  await call('POST','/rooms/send',{token:bia.token,body:{room:corrida.id,text:'primeira da sala'}});
  await call('POST','/block',{token:ana.token,body:{id:biaId,blocked:true}});
  r=await call('GET','/rooms/messages?r='+corrida.id,{token:ana.token});
  step('Mensagens de quem você bloqueou não aparecem nas salas',!r.data.messages.some(x=>x.author.nickname==='Bia'),r.data.messages.map(x=>x.author.nickname));
  await call('POST','/block',{token:ana.token,body:{id:biaId,blocked:false}});
  r=await call('POST','/rooms/delete',{token:ana.token,body:{room:corrida.id}});
  step('Só quem criou apaga a sala',r.status===403,r.data);
  r=await call('POST','/rooms/delete',{token:bia.token,body:{room:'geral'}});
  step('Sala oficial não pode ser apagada',r.status===404,r.data);
  r=await call('POST','/rooms/delete',{token:bia.token,body:{room:corrida.id}});
  step('Quem criou apaga a própria sala',r.status===200&&!(await call('GET','/rooms',{token:bia.token})).data.rooms.some(x=>x.id===corrida.id));
  // sem conta
  r=await call('GET','/rooms');
  step('Sem conta: nada das salas',r.status===401);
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
