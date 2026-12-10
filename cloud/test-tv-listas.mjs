// Listas da TV na conta (tv-listas.js): cada conta vê só as suas, o aparelho vinculado lê as da conta, a página /tv abre.
// Uso: node cloud/test-tv-listas.mjs   (servidor em porta aleatória, dados em pasta temporária, contas e endereços inventados)
import {portaLivre} from './test-porta.mjs';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-api-tv-'));
const PORT=await portaLivre(),base='http://127.0.0.1:'+PORT;
let falhas=0;
const passo=(nome,ok,detalhe)=>{if(!ok)falhas++;console.log(ok?'OK   ':'FALHA',nome,detalhe!==undefined&&!ok?JSON.stringify(detalhe):'')};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const saida=[];
const server=spawn(process.execPath,[path.join(here,'server.js')],{env:{...process.env,PORT:String(PORT),LUME_DB:path.join(dir,'db.json'),LUME_SESSION_SECRET:'teste-'+Date.now()},stdio:['ignore','pipe','pipe']});
server.stdout.on('data',d=>saida.push(String(d)));server.stderr.on('data',d=>saida.push(String(d)));
async function chama(metodo,rota,{token,body}={}){
  const r=await fetch(base+rota,{method:metodo,headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
  const tipo=r.headers.get('content-type')||'';
  return {status:r.status,data:tipo.includes('json')?await r.json():await r.text()};
}
try{
  for(let i=0;i<50;i++){try{if((await fetch(base+'/health')).ok)break}catch{}await sleep(100)}
  const conta=async email=>(await chama('POST','/auth/register',{body:{email,password:'senha-de-teste-123'}})).data.token;
  const ana=await conta('ana.teste@example.com'),beto=await conta('beto.teste@example.com');
  const URL1='http://example.com:8080/get.php?username=teste&password=segredo-teste&type=m3u_plus';

  passo('sem login não lê',(await chama('GET','/tv/listas')).status===401);
  passo('conta nova começa vazia',JSON.stringify((await chama('GET','/tv/listas',{token:ana})).data)==='{"listas":[]}');
  passo('endereço que não é http é recusado',(await chama('POST','/tv/listas',{token:ana,body:{url:'ftp://example.com/a.m3u'}})).status===400);
  const add=await chama('POST','/tv/listas',{token:ana,body:{nome:'TV Teste',url:URL1}});
  passo('adiciona',add.status===200&&add.data.lista?.nome==='TV Teste'&&add.data.lista.url===URL1,add);
  const dup=await chama('POST','/tv/listas',{token:ana,body:{nome:'Outra',url:URL1}});
  passo('mesmo endereço não duplica',dup.data.jaExistia===true&&(await chama('GET','/tv/listas',{token:ana})).data.listas.length===1);
  const semNome=await chama('POST','/tv/listas',{token:ana,body:{url:'https://example.com/lista2.m3u'}});
  passo('sem nome ganha "Minha lista 2"',semNome.data.lista?.nome==='Minha lista 2',semNome);
  passo('outra conta não vê',(await chama('GET','/tv/listas',{token:beto})).data.listas.length===0);
  passo('outra conta não remove',(await chama('POST','/tv/listas/remover',{token:beto,body:{id:add.data.lista.id}})).status===200&&(await chama('GET','/tv/listas',{token:ana})).data.listas.length===2);

  // aparelho vinculado (Bartop/PS4) lê as listas da conta com o token dele
  const ini=(await chama('POST','/device/start',{body:{name:'Bartop Teste'}})).data;
  await chama('POST','/device/approve',{token:ana,body:{code:ini.code}});
  const dev=(await chama('GET','/device/poll?id='+encodeURIComponent(ini.pollId))).data.token;
  const doAparelho=await chama('GET','/tv/listas',{token:dev});
  passo('aparelho vinculado lê as listas da conta',doAparelho.status===200&&doAparelho.data.listas.map(l=>l.nome).join('|')==='TV Teste|Minha lista 2',doAparelho);

  passo('remove',(await chama('POST','/tv/listas/remover',{token:ana,body:{id:add.data.lista.id}})).status===200&&(await chama('GET','/tv/listas',{token:ana})).data.listas.length===1);
  passo('não aparece em /me nem no perfil',!JSON.stringify((await chama('GET','/me',{token:ana})).data).includes('lista2.m3u'));

  // limite por conta
  let ultimo;for(let i=0;i<25;i++)ultimo=await chama('POST','/tv/listas',{token:beto,body:{url:'https://example.com/l'+i+'.m3u'}});
  passo('no máximo 20 listas por conta',(await chama('GET','/tv/listas',{token:beto})).data.listas.length===20&&ultimo.status!==200,ultimo);

  const pagina=await chama('GET','/tv');
  passo('página /tv abre',pagina.status===200&&String(pagina.data).includes('Listas da TV')&&String(pagina.data).includes('/tv/listas'));
  await sleep(200);
  passo('endereço da lista nunca vai para o registro do servidor',!saida.join('').includes('segredo-teste'));
}catch(e){falhas++;console.error(e)}
finally{server.kill();fs.rmSync(dir,{recursive:true,force:true})}
if(falhas){console.error(falhas+' falha(s)');process.exit(1)}
console.log('test-tv-listas: ok');
