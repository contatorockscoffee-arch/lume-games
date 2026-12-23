// Correções de segurança do servidor (auditoria de 23/12/2026). Servidor local em porta aleatória, contas e arquivos inventados.
// Uso: node cloud/test-seguranca.mjs [pasta cloud/ de outro servidor]   (com o servidor de antes, tem de falhar)
import {portaLivre} from './test-porta.mjs';
import {spawn} from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const pasta=process.argv[2]?path.resolve(process.argv[2]):path.dirname(fileURLToPath(import.meta.url));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-seguranca-')),PORT=await portaLivre(),base='http://127.0.0.1:'+PORT,SEGREDO='teste-seguranca-'+'x'.repeat(32),SENHA='senha-de-teste-123';
let falhas=0,server=null,db='',n=0;
const step=(nome,ok,d)=>{if(!ok)falhas++;console.log(ok?'OK   ':'FALHA',nome,!ok&&d!==undefined?JSON.stringify(d)?.slice(0,300):'')};
const parte=async(nome,fn)=>{try{await fn()}catch(e){step(nome+': erro inesperado',false,String(e&&e.message||e))}};      // uma parte quebrada não esconde as outras
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function desligar(){if(server&&server.exitCode===null&&server.signalCode===null){const fim=new Promise(r=>server.once('exit',r));server.kill();await fim}}
const LIMPO=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(LUME_|RAILWAY_)/.test(k)));
async function ligar(extra={},{novo=true}={}){
  await desligar();if(novo)db=path.join(dir,'s'+(++n),'db.json');
  server=spawn(process.execPath,[path.join(pasta,'server.js')],{env:{...LIMPO,PORT:String(PORT),LUME_DB:db,LUME_SESSION_SECRET:SEGREDO,...extra},stdio:'ignore'});
  for(let i=0;i<100;i++){try{if((await fetch(base+'/health')).ok)return}catch{}await sleep(100)}
  throw Error('o servidor não ligou');
}
async function call(metodo,rota,{token,body,raw,h={}}={}){
  const r=await fetch(base+rota,{method:metodo,headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{}),...h},body:raw??(body?JSON.stringify(body):undefined)});
  const txt=await r.text();let data={};try{data=JSON.parse(txt)}catch{}return {status:r.status,data,txt,h:r.headers};
}
// Pedido lento: manda metade do corpo e só termina quando termina() é chamado (rede ruim, ou alguém de propósito).
async function lento(metodo,rota,corpo,token){
  const b=Buffer.from(JSON.stringify(corpo));let req;
  const fim=new Promise((ok,nao)=>{req=http.request(base+rota,{method:metodo,headers:{'content-type':'application/json','content-length':b.length,...(token?{authorization:'Bearer '+token}:{})}},r=>{let t='';r.on('data',d=>t+=d);r.on('end',()=>ok({status:r.statusCode,txt:t}))});req.on('error',nao)});
  req.write(b.subarray(0,5));await sleep(200);
  return ()=>{req.end(b.subarray(5));return fim};
}
const criar=async(email,h)=>{const r=await call('POST','/auth/register',{body:{email,password:SENHA},h});return {token:r.data.token,id:r.data.user?.id,email}};
const entrar=(email,password=SENHA,h)=>call('POST','/auth/login',{body:{email,password},h});
const lerDb=()=>JSON.parse(fs.readFileSync(db,'utf8')),emails=()=>lerDb().users.map(u=>u.email);
const parear=async(token,h)=>{const i=(await call('POST','/device/start',{body:{name:'PS4'},h})).data;await call('POST','/device/approve',{token,body:{code:i.code},h});return (await call('GET','/device/poll?id='+encodeURIComponent(i.pollId))).data.token};
const uid=t=>JSON.parse(Buffer.from(t.split('.')[0],'base64url'));

try{
  await parte('1. banco sem cópia velha',async()=>{
    await ligar();const mod=await criar('mod@teste.invalid');await ligar({LUME_ADMIN_IDS:mod.id},{novo:false});
    const ana=await criar('ana@teste.invalid'),ps4=await parear(ana.token);
    let termina=await lento('POST','/auth/register',{email:'lenta@teste.invalid',password:SENHA});
    const bia=await criar('bia@teste.invalid');
    await call('POST','/mod/ban',{token:mod.token,body:{user:bia.id,reason:'teste'}});
    await call('POST','/devices/revoke',{token:ana.token,body:{id:uid(ps4).dev}});
    let r=await termina();
    step('cadastro lento não apaga a conta criada no meio',r.status===201&&emails().includes('bia@teste.invalid')&&emails().includes('lenta@teste.invalid'),emails());
    step('cadastro lento não desfaz banimento',Boolean(lerDb().users.find(u=>u.id===bia.id)?.banned));
    step('cadastro lento não devolve o aparelho desconectado',(await call('GET','/me',{token:ps4})).status===401);
    const id=(await call('POST','/tv/listas',{token:ana.token,body:{url:'https://example.com/z.m3u'}})).data.lista.id;
    for(const [nome,rota,corpo] of [['lista da TV','/tv/listas',{nome:'TV Teste',url:'https://example.com/a.m3u'}],['desconectar aparelho','/devices/revoke',{id:'nenhum'}],['remover lista','/tv/listas/remover',{id}]]){
      termina=await lento('POST',rota,corpo,ana.token);const e='meio'+rota.replace(/\W/g,'')+'@teste.invalid';await criar(e);r=await termina();
      step(nome+' com corpo lento não apaga conta nova',r.status===200&&emails().includes(e),r);
    }
    const i=(await call('POST','/device/start',{body:{name:'PS4'}})).data;
    termina=await lento('POST','/device/approve',{code:i.code},ana.token);await criar('meio-aprova@teste.invalid');r=await termina();
    step('aprovar aparelho com corpo lento não apaga conta nova',r.status===200&&emails().includes('meio-aprova@teste.invalid'),r);
    const muitos=await Promise.all(Array.from({length:10},(_,k)=>call('POST','/auth/register',{body:{email:'junto'+k+'@teste.invalid',password:SENHA}})));
    step('10 cadastros ao mesmo tempo: 10 contas salvas',muitos.every(x=>x.status===201)&&emails().filter(e=>e.startsWith('junto')).length===10,emails().filter(e=>e.startsWith('junto')));
    const iguais=await Promise.all(Array.from({length:5},()=>call('POST','/auth/register',{body:{email:'igual@teste.invalid',password:SENHA}})));
    step('o mesmo e-mail 5 vezes ao mesmo tempo: uma conta só',iguais.filter(x=>x.status===201).length===1&&emails().filter(e=>e==='igual@teste.invalid').length===1,iguais.map(x=>x.status));
    const ps4b=await parear(ana.token);termina=await lento('POST','/tv/listas',{url:'https://example.com/b.m3u'},ps4b);
    await call('POST','/devices/revoke',{token:ana.token,body:{id:uid(ps4b).dev}});r=await termina();
    step('aparelho desconectado no meio do envio não grava',r.status===401&&!JSON.stringify(lerDb()).includes('b.m3u'),r);
  });

  await parte('2. tamanhos',async()=>{
    await ligar();
    const t=Date.now(),grande=call('POST','/auth/register',{body:{email:'@'.repeat(40000),password:SENHA}});await sleep(20);
    await call('GET','/health');const parado=Date.now()-t;
    step('e-mail enorme não trava o servidor',parado<1000&&[400,413].includes((await grande).status),{parado,status:(await grande).status});
    step('e-mail de 255 caracteres é recusado; de 254 entra',(await criar('a'.repeat(242)+'@teste.invalid')).id===undefined&&Boolean((await criar('a'.repeat(240)+'@teste.invalid')).id));
    step('senha gigante é recusada',(await call('POST','/auth/register',{body:{email:'s@teste.invalid',password:'x'.repeat(5000)}})).status===400);
    step('corpo de 100 KB no login: 413',(await call('POST','/auth/login',{body:{email:'a@teste.invalid',password:'x'.repeat(100000)}})).status===413);
    const ok=[];for(const e of ['ana.b+c@teste.invalid','ÁÉ@teste.invalid','x@a.b'])ok.push((await call('POST','/auth/register',{body:{email:e,password:SENHA}})).status);
    const ruim=[];for(const e of ['x','@a.b','x@a','x@.b','x@a.','x y@a.b'])ruim.push((await call('POST','/auth/register',{body:{email:e,password:SENHA}})).status);
    step('a regra do e-mail continua a mesma',ok.every(s=>s===201)&&ruim.every(s=>s===400),{ok,ruim});
  });

  await parte('3. banco ilegível',async()=>{
    await ligar();const ana=await criar('ana@teste.invalid');await criar('bia@teste.invalid');
    const copias=()=>fs.readdirSync(path.dirname(db)).filter(f=>/\.copia-\d+$/.test(f));
    step('há cópia de segurança do banco, e ela abre',copias().length>=1&&copias().every(f=>Array.isArray(JSON.parse(fs.readFileSync(path.join(path.dirname(db),f),'utf8')).users)),fs.readdirSync(path.dirname(db)));
    const bom=fs.readFileSync(db),ruim=bom.subarray(0,bom.length-40);fs.writeFileSync(db,ruim);
    step('banco cortado: sessão recebe 503 (com 401 os apps sairiam da conta)',(await call('GET','/me',{token:ana.token})).status===503);
    step('banco cortado: cadastro recebe 503 e o arquivo fica como estava',(await call('POST','/auth/register',{body:{email:'c@teste.invalid',password:SENHA}})).status===503&&fs.readFileSync(db).equals(ruim));
    step('banco cortado: /health continua respondendo',(await call('GET','/health')).status===200);
    fs.rmSync(db);step('banco sumiu, mas há cópia: 503, não começa do zero',(await call('POST','/auth/register',{body:{email:'c@teste.invalid',password:SENHA}})).status===503&&!fs.existsSync(db));
    fs.writeFileSync(db,bom);step('banco de volta: a sessão continua valendo',(await call('GET','/me',{token:ana.token})).status===200);
    // rotação: cópias antigas inventadas, uma por hora em 12 dias
    for(let h=0;h<12*24;h++)fs.writeFileSync(db+'.copia-'+(Date.now()-3600e3*(h+2)),bom);
    await ligar({},{novo:false});for(const c of copias())if(Date.now()-Number(c.split('-').pop())<3600e3)fs.rmSync(path.join(path.dirname(db),c));
    await ligar({},{novo:false});await criar('d@teste.invalid');
    step('cópias rotativas: no máximo 12',copias().length>=7&&copias().length<=12,copias().length);
    const salvo=path.join(path.dirname(db),'saves',ana.id);await call('PUT','/saves/file?p='+encodeURIComponent('saves/snes/a.srm'),{token:ana.token,raw:Buffer.from('um')});
    fs.writeFileSync(path.join(salvo,'index.json'),'{"files":{"sav');
    step('índice de saves ilegível: 503 e nada é gravado por cima',(await call('PUT','/saves/file?p='+encodeURIComponent('saves/snes/b.srm'),{token:ana.token,raw:Buffer.from('dois')})).status===503&&fs.readFileSync(path.join(salvo,'index.json'),'utf8')==='{"files":{"sav');
  });

  await parte('4. cota de saves',async()=>{
    await ligar({LUME_SAVE_QUOTA_MB:'1'});const ana=await criar('ana@teste.invalid'),KB=1024;
    const por=(nome,kb)=>call('PUT','/saves/file?p='+encodeURIComponent('saves/snes/'+nome),{token:ana.token,raw:crypto.randomBytes(kb*KB)});
    const disco=()=>{const d=path.join(path.dirname(db),'saves',ana.id,'blobs');return fs.readdirSync(d).reduce((t,f)=>t+fs.statSync(path.join(d,f)).size,0)};
    const st=[];for(let i=0;i<20;i++){st.push((await por('apagado'+i+'.srm',200)).status);await call('DELETE','/saves/file?p='+encodeURIComponent('saves/snes/apagado'+i+'.srm'),{token:ana.token})}
    step('mandar e apagar sem parar não enche o disco',st.every(s=>s===200)&&disco()<=1.25*KB*KB,{mb:disco()/KB/KB,st});
    for(let i=0;i<6;i++)st.push((await por('jogo.srm',150)).status);
    const olds=fs.readdirSync(path.join(path.dirname(db),'saves',ana.id,'blobs')).filter(f=>f.startsWith(crypto.createHash('sha256').update('saves/snes/jogo.srm').digest('hex'))&&f.endsWith('.old'));
    step('uso normal: o save novo entra e as 3 versões anteriores ficam',st.every(s=>s===200)&&olds.length===3,{st,olds:olds.length});
    step('conta quase cheia: o save atual ainda é trocado',(await por('grande.srm',800)).status===200&&(await por('grande.srm',800)).status===200&&disco()<=1.25*KB*KB,disco());
    step('acima da cota continua 413',(await por('outro.srm',200)).status===413);
  });

  await parte('5. IP e limites',async()=>{
    const erra=(email,h)=>entrar(email,'senha-errada-123',h).then(r=>r.status);
    await ligar();let s=[];for(let i=0;i<35;i++)s.push(await erra('x'+i+'@teste.invalid',{'x-forwarded-for':'203.0.113.'+i,'x-real-ip':'203.0.113.'+i,'cf-connecting-ip':'203.0.113.'+i}));
    step('padrão: inventar cabeçalho de IP não escapa do limite',s.filter(x=>x===429).length===5,s);
    for(const [proxy,cab] of [['railway','x-real-ip'],['cloudflare','cf-connecting-ip'],['caddy','x-forwarded-for']]){
      await ligar(proxy==='railway'?{RAILWAY_PUBLIC_DOMAIN:'teste.invalid'}:{LUME_PROXY:proxy});s=[];
      const ip=proxy==='caddy'?i=>'203.0.113.'+i+', 198.51.100.7':()=>'198.51.100.7';
      for(let i=0;i<32;i++)s.push(await erra('x'+i+'@teste.invalid',{'x-forwarded-for':'203.0.113.'+i,[cab]:ip(i)}));
      const outro=await erra('y@teste.invalid',{[cab]:'198.51.100.8'});
      step(proxy+': conta pelo IP que o proxy escreveu, e outra pessoa não é afetada',s.filter(x=>x===429).length===2&&outro===401,{s,outro});
    }
    await ligar({LUME_PROXY:'cloudflare'});const de=ip=>({'cf-connecting-ip':ip});await criar('ana@teste.invalid',de('198.51.100.1'));
    s=[];for(let i=0;i<12;i++)s.push(await erra('ana@teste.invalid',de('198.51.100.9')));
    step('mesma conta, mesmo IP: para depois de 10 erros',s.filter(x=>x===401).length===10&&s.at(-1)===429,s);
    for(let i=0;i<30;i++)await erra('ana@teste.invalid',de('203.0.113.'+i));
    s=[];for(let i=0;i<5;i++)s.push(await erra('ana@teste.invalid',de('203.0.113.200')));
    step('ataque espalhado: cada IP novo tem só 3 tentativas',s.join()==='401,401,401,429,429',s);
    step('e a dona da conta, no IP dela, continua entrando',(await entrar('ana@teste.invalid',SENHA,de('198.51.100.1'))).status===200);
    s=[];for(let i=0;i<20;i++)s.push((await entrar('ana@teste.invalid',SENHA,de('198.51.100.2'))).status);
    step('entrar certo várias vezes não gasta tentativas da conta',s.every(x=>x===200),s);
    s=[];for(let i=0;i<32;i++)s.push(await erra('z'+i+'@teste.invalid',de('2001:db8:1:2::'+(i+1).toString(16))));
    step('IPv6: trocar o final do endereço não escapa',s.filter(x=>x===429).length===2,s);
  });

  await parte('6. segredo',async()=>{
    await desligar();
    const tenta=segredo=>new Promise(ok=>{const p=spawn(process.execPath,[path.join(pasta,'server.js')],{env:{...LIMPO,PORT:String(PORT),LUME_DB:path.join(dir,'seg.json'),...(segredo===undefined?{}:{LUME_SESSION_SECRET:segredo})},stdio:'ignore'});const t=setTimeout(()=>p.kill(),2500);p.once('exit',c=>{clearTimeout(t);ok(c)})});
    for(const [nome,v] of [['sem segredo',undefined],['segredo vazio',''],['segredo padrão do código','change-this-secret-before-deploying'],['segredo do exemplo','generate-a-long-random-secret']])step(nome+': o servidor não liga',await tenta(v)===1);
  });

  await parte('7. médias e baixas',async()=>{
    await ligar();const ana=await criar('ana@teste.invalid'),bia=await criar('bia@teste.invalid');
    const i=(await call('POST','/device/start',{body:{name:'PS4 da sala'}})).data;let r=await call('POST','/device/info',{token:ana.token,body:{code:i.code}});
    step('/device/info mostra o aparelho sem conectar',r.status===200&&r.data.device==='PS4 da sala'&&(await call('GET','/device/poll?id='+i.pollId)).status===202&&(await call('POST','/device/info',{body:{code:i.code}})).status===401,r);
    r=await call('GET','/vincular?c='+i.code);const j=await call('GET','/health');
    step('cabeçalhos de proteção na página e na API',[r,j].every(x=>x.h.get('x-content-type-options')==='nosniff'&&x.h.get('x-frame-options')==='DENY'&&/frame-ancestors 'none'/.test(x.h.get('content-security-policy')||'')));
    const casa=path.join(path.dirname(db),'saves',ana.id);fs.mkdirSync(casa,{recursive:true});fs.writeFileSync(path.join(casa,'blobs'),'');
    r=await call('PUT','/saves/file?p='+encodeURIComponent('saves/snes/a.srm'),{token:ana.token,raw:Buffer.from('um')});
    step('erro interno não mostra caminho do servidor',r.status===500&&r.data.error==='Erro interno.',r.txt);
    for(const t of [ana,bia])await call('POST','/community/rules',{token:t.token});
    await call('PUT','/profile',{token:bia.token,body:{nickname:'Bia Escondida',bio:'Segredinho',city:'Cidade Teste',listed:false}});
    const abre=()=>call('GET','/messages/with?u='+bia.id,{token:ana.token});r=await abre();
    step('quem se ocultou não mostra o perfil; a conversa ainda abre',r.status===200&&r.data.user.id===bia.id&&!/Escondida|Segredinho|Cidade/.test(r.txt)&&r.data.user.activeAt===null,r.txt);
    await call('POST','/messages/send',{token:ana.token,body:{to:bia.id,text:'oi'}});
    step('mandar mensagem não revela quem se ocultou',!/Escondida|Segredinho/.test((await abre()).txt+(await call('GET','/messages',{token:ana.token})).txt));
    await call('POST','/messages/send',{token:bia.token,body:{to:ana.id,text:'oi, sou a Bia'}});await call('POST','/messages/send',{token:ana.token,body:{to:bia.id,text:'legal'}});
    step('depois que ela responde, o perfil aparece',/Escondida/.test((await abre()).txt)&&/Escondida/.test((await call('GET','/messages',{token:ana.token})).txt));
    // sair de todos
    const ps4=await parear(ana.token),outra=(await entrar('ana@teste.invalid')).data.token;
    step('sessão de sempre não ganhou campo novo',!('tv' in uid(outra)));
    step('aparelho não pode sair de todos',(await call('POST','/auth/sair-de-todos',{token:ps4})).status===403);
    r=await call('POST','/auth/sair-de-todos',{token:ana.token});
    const vivos=[];for(const t of [ana.token,outra,ps4,r.data.token,bia.token])vivos.push((await call('GET','/me',{token:t})).status);
    step('sair de todos: derruba PCs e aparelhos, devolve sessão nova e não mexe nas outras contas',r.status===200&&vivos.join()==='401,401,401,200,200',vivos);
    step('e dá para entrar de novo',(await call('GET','/me',{token:(await entrar('ana@teste.invalid')).data.token})).status===200);
    // lista da conta: uso intenso normal passa; exagero para
    const s=[];for(let k=0;k<125;k++)s.push((await call('POST','/conta/catalogo',{token:bia.token,body:{base:0,mudancas:{}}})).status);
    step('/conta/catalogo: 120 envios em 10 minutos passam, depois 429',s.slice(0,120).every(x=>x===200)&&s.slice(120).every(x=>x===429),s.slice(115));
  });
}catch(e){falhas++;console.error(e)}finally{await desligar();fs.rmSync(dir,{recursive:true,force:true})}
console.log(falhas?falhas+' falha(s)':'test-seguranca: ok');process.exit(falhas?1:0);
