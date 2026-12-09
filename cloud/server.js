import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {criarCatalogo,rotasCatalogo} from './catalogo.js';
import {criarContaCatalogo,rotasConta} from './conta-catalogo.js';
import {criarLigacoes} from './ligacoes.js';

const root=path.dirname(fileURLToPath(import.meta.url));
const dbFile=process.env.LUME_DB||path.join(root,'data.json');
const secret=process.env.LUME_SESSION_SECRET||'change-this-secret-before-deploying';
const donationUrl=process.env.LUME_DONATION_URL||'';
// Saves na nuvem: arquivos no volume (Railway: /data), um índice por usuário.
// Catálogo oficial (2.9.6): todo mundo lê, só LUME_ADMIN_IDS altera. Volume: /data/catalogo.
const catalogoDir=process.env.LUME_CATALOG_DIR||path.join(path.dirname(dbFile),'catalogo');
const catalogo=criarCatalogo({pasta:catalogoDir});
// Catálogo de cada conta: particular, só com a sessão da própria pessoa. Volume: /data/catalogo/contas.
const contaCatalogo=criarContaCatalogo({pasta:catalogoDir,catalogo});
// "Minhas contas": contas da mesma pessoa que recebem a lista da principal.
const ligacoes=criarLigacoes({pasta:catalogoDir,segredo:secret,...(Number(process.env.LUME_LIGACAO_VALIDADE_MS)?{validade:Number(process.env.LUME_LIGACAO_VALIDADE_MS)}:{})});
const savesRoot=process.env.LUME_SAVES_DIR||path.join(path.dirname(dbFile),'saves');
// Sessões do Internet Archive: armazenamos apenas cookies criptografados, nunca a senha.
// O recurso permanece desabilitado até que LUME_ARCHIVE_SESSION_KEY seja configurada no Railway.
const archiveRoot=process.env.LUME_ARCHIVE_DIR||path.join(path.dirname(dbFile),'archive');
const archiveKey=process.env.LUME_ARCHIVE_SESSION_KEY?crypto.createHash('sha256').update(process.env.LUME_ARCHIVE_SESSION_KEY).digest():null;
const quotaBytes=(Number(process.env.LUME_SAVE_QUOTA_MB)||256)*1024*1024;
const maxFileBytes=(Number(process.env.LUME_SAVE_MAX_FILE_MB)||48)*1024*1024;
const keepVersions=3; // versões anteriores guardadas de cada save (desfazer conflito)
const publicUrl=()=>process.env.LUME_PUBLIC_URL||(process.env.RAILWAY_PUBLIC_DOMAIN?'https://'+process.env.RAILWAY_PUBLIC_DOMAIN:'http://localhost:'+(Number(process.env.PORT)||8080));

function readDb(){try{return JSON.parse(fs.readFileSync(dbFile,'utf8'))}catch{return{users:[]}}}
function writeDb(db){fs.mkdirSync(path.dirname(dbFile),{recursive:true});const tmp=dbFile+'.tmp';fs.writeFileSync(tmp,JSON.stringify(db,null,2));fs.renameSync(tmp,dbFile)}
const CORS={'access-control-allow-origin':'*','access-control-allow-headers':'content-type, authorization, x-lume-base','access-control-allow-methods':'GET, POST, PUT, DELETE, OPTIONS','access-control-expose-headers':'x-lume-mtime, x-lume-sha256'};
function json(res,status,data){res.writeHead(status,{'content-type':'application/json; charset=utf-8',...CORS});res.end(JSON.stringify(data))}
function text(res,status,data,type='text/plain; charset=utf-8'){res.writeHead(status,{'content-type':type,...CORS});res.end(data)}
// Sessão: e-mail/senha = 30 dias; aparelho vinculado por código (PS4) = 1 ano, revogável.
function token(id,extra={},days=30){const body=Buffer.from(JSON.stringify({sub:id,...extra,exp:Date.now()+1000*60*60*24*days})).toString('base64url');return body+'.'+crypto.createHmac('sha256',secret).update(body).digest('base64url')}
function secureEqual(a,b){const left=Buffer.from(a),right=Buffer.from(b);return left.length===right.length&&crypto.timingSafeEqual(left,right)}
function auth(req,db){const raw=req.headers.authorization||'';if(!raw.startsWith('Bearer '))return null;const [body,sig]=raw.slice(7).split('.');const expected=body?crypto.createHmac('sha256',secret).update(body).digest('base64url'):'';if(!body||!sig||!secureEqual(sig,expected))return null;let value;try{value=JSON.parse(Buffer.from(body,'base64url'))}catch{return null}if(!(value.exp>Date.now()))return null;const user=db.users.find(u=>u.id===value.sub);if(!user)return null;let touched=false;if(value.dev){const dev=(user.devices||[]).find(d=>d.id===value.dev);if(!dev)return null;if(!dev.lastSeen||Date.now()-Date.parse(dev.lastSeen)>3600e3){dev.lastSeen=new Date().toISOString();touched=true}}return{...value,user,touched}}
function hash(password,salt=crypto.randomBytes(16).toString('hex')){return new Promise((resolve,reject)=>crypto.scrypt(password,salt,64,(e,key)=>e?reject(e):resolve({salt,hash:key.toString('hex')})))}
function body(req){return new Promise((resolve,reject)=>{let data='';req.on('data',chunk=>{data+=chunk;if(data.length>1e6)req.destroy()});req.on('end',()=>{try{resolve(data?JSON.parse(data):{})}catch{reject(new Error('JSON inválido'))}});req.on('error',reject)})}
function rawBody(req,limit){return new Promise((resolve,reject)=>{const parts=[];let size=0;req.on('data',chunk=>{size+=chunk.length;if(size>limit){reject(Object.assign(new Error('Arquivo grande demais.'),{status:413}));req.destroy();return}parts.push(chunk)});req.on('end',()=>resolve(Buffer.concat(parts)));req.on('error',reject)})}

function archiveFile(id){return path.join(archiveRoot,id.replace(/[^a-zA-Z0-9-]/g,'' )+'.bin')}
function archiveEncrypt(cookies){
  if(!archiveKey)throw Object.assign(new Error('Sessão do Archive ainda não está configurada no servidor.'),{status:503});
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',archiveKey,iv);
  const body=Buffer.from(JSON.stringify({v:1,cookies,savedAt:new Date().toISOString()}));
  const data=Buffer.concat([cipher.update(body),cipher.final()]);
  return JSON.stringify({v:1,iv:iv.toString('base64url'),tag:cipher.getAuthTag().toString('base64url'),data:data.toString('base64url')});
}
function archiveDecrypt(text){
  if(!archiveKey)throw Object.assign(new Error('Sessão do Archive ainda não está configurada no servidor.'),{status:503});
  const box=JSON.parse(text),dec=crypto.createDecipheriv('aes-256-gcm',archiveKey,Buffer.from(box.iv,'base64url'));dec.setAuthTag(Buffer.from(box.tag,'base64url'));
  return JSON.parse(Buffer.concat([dec.update(Buffer.from(box.data,'base64url')),dec.final()]).toString('utf8'));
}
async function archiveRead(id){try{return archiveDecrypt(await fsp.readFile(archiveFile(id),'utf8'))}catch(error){if(error.code==='ENOENT')return null;throw error}}
async function archiveWrite(id,cookies){await fsp.mkdir(archiveRoot,{recursive:true});const file=archiveFile(id),tmp=file+'.tmp';await fsp.writeFile(tmp,archiveEncrypt(cookies),{mode:0o600});await fsp.rename(tmp,file)}
function normalizeArchiveCookies(input){
  const source=Array.isArray(input)?input:input?.cookies;
  if(!Array.isArray(source)||source.length>100)throw Object.assign(new Error('Lista de cookies inválida.'),{status:400});
  const now=Math.floor(Date.now()/1000),out=[];
  for(const c of source){
    const name=String(c?.name||''); const value=String(c?.value||''); const domain=String(c?.domain||'').toLowerCase();
    if(!/^[A-Za-z0-9._-]{1,120}$/.test(name)||value.length>4096||!/^(?:\.?archive\.org|\.[A-Za-z0-9.-]+\.archive\.org)$/.test(domain))continue;
    if(c?.expirationDate&&Number(c.expirationDate)<=now)continue;
    out.push({name,value,domain,path:String(c?.path||'/').slice(0,200),secure:Boolean(c?.secure),expirationDate:c?.expirationDate?Number(c.expirationDate):undefined});
  }
  if(!out.length)throw Object.assign(new Error('Nenhum cookie válido do Internet Archive foi recebido.'),{status:400});
  return out;
}
// Login opcional pelo celular: a senha só existe durante esta requisição e nunca é
// gravada. O Archive devolve cookies de sessão pelo endpoint xauthn; guardamos apenas
// os cookies de autenticação necessários para o relay, cifrados por archiveWrite().
async function archiveLogin(email,password){
  const form=new URLSearchParams({email,password});
  const response=await fetch('https://archive.org/services/xauthn/?op=login',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded','accept':'application/json','user-agent':'Lume Games Archive login'},body:form,signal:AbortSignal.timeout(15000)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||data.success!==true){
    const reason=String(data?.values?.reason||data?.error||'');
    if(/bad_password|account_not_found|invalid/i.test(reason))throw Object.assign(new Error('E-mail ou senha do Internet Archive incorretos.'),{status:401});
    throw Object.assign(new Error('O Internet Archive recusou o login.'),{status:502});
  }
  const raw=data?.values?.cookies||{};
  const cookies=[];
  if(Array.isArray(raw)){
    for(const c of raw){const name=String(c?.name||'');if(name==='logged-in-user'||name==='logged-in-sig')cookies.push({...c,domain:c.domain||'.archive.org',path:c.path||'/',secure:true})}
  }else{
    for(const name of ['logged-in-user','logged-in-sig'])if(raw[name])cookies.push({name,value:String(raw[name]),domain:'.archive.org',path:'/',secure:true});
  }
  return {cookies:normalizeArchiveCookies(cookies),screenname:String(data?.values?.screenname||'')};
}
function archiveCookieHeader(data,target){
  const host=target.hostname.toLowerCase(),now=Math.floor(Date.now()/1000);
  return (data?.cookies||[]).filter(c=>!c.expirationDate||c.expirationDate>now).filter(c=>{const d=String(c.domain||'').toLowerCase().replace(/^\./,'');return host===d||host.endsWith('.'+d)}).map(c=>c.name+'='+c.value).join('; ');
}
function archiveTarget(raw){
  let u;try{u=new URL(String(raw||''))}catch{return null}
  if(u.protocol!=='https:')return null;
  const host=u.hostname.toLowerCase(); if(!(host==='archive.org'||host.endsWith('.archive.org')))return null;
  u.username='';u.password='';return u;
}
async function archiveProxy(req,res,db,url){
  const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão Lume inválida.'});
  const target=archiveTarget(url.searchParams.get('u'));if(!target)return json(res,400,{error:'Destino Archive inválido.'});
  const saved=await archiveRead(value.user.id);if(!saved)return json(res,409,{error:'Faça login no Internet Archive no Desktop antes de baixar no PS4.'});
  let current=target;
  // Se o PS4 desconectar (queda, pausa, troca de item), cancela o download no
  // Archive na hora. Antes o servidor continuava puxando o arquivo inteiro.
  const abort=new AbortController();
  res.on('close',()=>{if(!res.writableFinished)abort.abort()});
  for(let hop=0;hop<6;hop++){
    // identity: o corpo chega exatamente como o Archive guarda, e o
    // Content-Length/Content-Range repassados continuam corretos.
    const headers={cookie:archiveCookieHeader(saved,current),'user-agent':'Lume Games Archive relay','accept':'*/*','accept-encoding':'identity'};
    const range=req.headers.range;if(range)headers.range=range;
    let upstream;
    try{upstream=await fetch(current,{redirect:'manual',headers,signal:abort.signal})}
    catch(e){if(abort.signal.aborted)return;console.error('[archive-proxy]',e?.cause?.code||e?.name||'erro de conexão');return json(res,502,{error:'O Internet Archive não respondeu. Tente de novo em instantes.'})}
    if(upstream.status>=300&&upstream.status<400&&upstream.headers.get('location')){const next=new URL(upstream.headers.get('location'),current);if(!archiveTarget(next.href))return json(res,502,{error:'O redirecionamento saiu do Internet Archive.'});current=next;continue}
    const allowed=['content-type','content-length','content-range','accept-ranges','etag','last-modified'];const out={};for(const h of allowed){const v=upstream.headers.get(h);if(v)out[h]=v}out['cache-control']='no-store';
    res.writeHead(upstream.status,out);if(!upstream.body)return res.end();
    // pipeline respeita o ritmo do PS4 (backpressure): só lê do Archive o que
    // o console já consumiu. O laço anterior (res.write sem esperar 'drain')
    // acumulava o arquivo na memória, encostava no limite de 24 GB do Railway
    // e derrubava todos os downloads de uma vez.
    try{await pipeline(Readable.fromWeb(upstream.body),res)}
    catch(e){if(!abort.signal.aborted&&!res.destroyed)console.error('[archive-proxy]',e?.code||e?.name||'erro de stream');abort.abort()}
    return;
  }
  return json(res,502,{error:'Redirecionamentos demais no Internet Archive.'});
}

// Limite simples por IP (protege login e pareamento de tentativa e erro).
const hits=new Map();
function limited(req,bucket,max,windowMs=10*60*1000){const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim();const key=bucket+'|'+ip,now=Date.now();let h=hits.get(key);if(!h||h.reset<now){h={count:0,reset:now+windowMs};hits.set(key,h)}h.count++;if(hits.size>50000)for(const [k,v] of hits)if(v.reset<now)hits.delete(k);return h.count>max}

// ---------- Vincular aparelho por código (o PS4 mostra o código; a pessoa confirma no celular ou no desktop)
const pairings=new Map(); // pollId -> {code,name,expires,token,email}
const CODE_CHARS='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode(){let c='';for(let i=0;i<6;i++)c+=CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];return c}
function cleanCode(s){return String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'')}
function sweepPairings(){const now=Date.now();for(const [k,v] of pairings)if(v.expires<now-60000)pairings.delete(k)}

// ---------- Saves
// Caminhos aceitos: saves/<console>/<arquivo>  e  states/<aparelho>/<console>/<arquivo>
const SEG=/^[^/\\\u0000-\u001f<>:"|?*]{1,200}$/;
function savePathOk(p){if(typeof p!=='string'||p.length>400)return false;const s=p.split('/');if(!s.every(x=>SEG.test(x)&&x!=='.'&&x!=='..'&&x.trim()===x))return false;return(s[0]==='saves'&&s.length===3)||(s[0]==='states'&&s.length===4)}
const userDir=id=>path.join(savesRoot,id.replace(/[^a-zA-Z0-9-]/g,''));
const blobName=p=>crypto.createHash('sha256').update(p).digest('hex');
async function readIndex(id){try{return JSON.parse(await fsp.readFile(path.join(userDir(id),'index.json'),'utf8'))}catch{return{files:{}}}}
async function writeIndex(id,index){const dir=userDir(id);await fsp.mkdir(dir,{recursive:true});const tmp=path.join(dir,'index.json.tmp');await fsp.writeFile(tmp,JSON.stringify(index));await fsp.rename(tmp,path.join(dir,'index.json'))}
const used=index=>Object.values(index.files).reduce((a,f)=>a+f.size,0);
async function keepOldVersion(id,name){const dir=path.join(userDir(id),'blobs'),cur=path.join(dir,name+'.bin');try{await fsp.rename(cur,path.join(dir,name+'.'+Date.now()+'.old'))}catch{return}const olds=(await fsp.readdir(dir)).filter(f=>f.startsWith(name+'.')&&f.endsWith('.old')).sort();for(const f of olds.slice(0,Math.max(0,olds.length-keepVersions)))await fsp.rm(path.join(dir,f),{force:true})}
// Uma escrita por usuário por vez (o índice é um arquivo só)
const locks=new Map();
function withLock(id,fn){const prev=locks.get(id)||Promise.resolve();const run=prev.then(fn,fn);locks.set(id,run.catch(()=>{}));return run}

// ---------- Perfil, Comunidade e Mensagens (desktop 2.5.0)
// Perfil fica na conta (db.users[].profile). Público: apelido, avatar, bio, console favorito, online.
// NUNCA vai para os outros: e-mail e idade. Quem desliga "aparecer na lista" some da Comunidade.
// Mensagens: um arquivo por conversa no volume (LUME_MESSAGES_DIR), no máximo as 300 últimas.
// Qualquer pessoa da lista pode receber mensagem; quem bloqueia não recebe mais nada da outra pessoa.
const messagesRoot=process.env.LUME_MESSAGES_DIR||path.join(path.dirname(dbFile),'mensagens');
const AVATAR_ID=/^[a-z0-9-]{1,40}$/;
const clip=(v,n)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
function cleanProfile(input,current={}){
  const p={...current};
  if('nickname' in input){const n=clip(input.nickname,24);if(n&&n.length<2)throw Object.assign(new Error('O apelido precisa ter pelo menos 2 letras.'),{status:400});if(n&&hasBad(n))throw Object.assign(new Error('Esse apelido não é permitido. Escolha outro.'),{status:400});p.nickname=n}
  if('avatar' in input){const a=String(input.avatar||'');if(a&&!AVATAR_ID.test(a))throw Object.assign(new Error('Avatar inválido.'),{status:400});p.avatar=a}
  if('age' in input){const a=input.age===''||input.age===null?null:Math.floor(Number(input.age));if(a!==null&&!(a>=5&&a<=120))throw Object.assign(new Error('Idade inválida.'),{status:400});p.age=a}
  if('bio' in input)p.bio=censor(clip(input.bio,160));
  if('city' in input&&hasBad(String(input.city||'')))throw Object.assign(new Error('Essa cidade não é permitida.'),{status:400});
  if('favorite' in input)p.favorite=clip(input.favorite,40);
  if('city' in input)p.city=clip(input.city,40);
  if('color' in input){const c=String(input.color||'');p.color=/^#[0-9a-fA-F]{6}$/.test(c)?c:''}
  if('listed' in input)p.listed=input.listed!==false;
  p.updatedAt=new Date().toISOString();
  return p;
}
const ONLINE_MS=3*60*1000;
function publicProfile(user){
  const p=user.profile||{};
  return {id:user.id,nickname:p.nickname||'Jogador Lume',avatar:p.avatar||'',bio:p.bio||'',favorite:p.favorite||'',city:p.city||'',color:p.color||'',
    online:Boolean(user.activeAt&&Date.now()-Date.parse(user.activeAt)<ONLINE_MS),activeAt:user.activeAt||null,admin:isAdmin(user)};
}
// "Visto por último": grava no máximo 1 vez por minuto por usuário (o db é um arquivo só).
function touchActive(userId){
  const db=readDb(),u=db.users.find(x=>x.id===userId);if(!u)return;
  if(u.activeAt&&Date.now()-Date.parse(u.activeAt)<60000)return;
  u.activeAt=new Date().toISOString();writeDb(db);
}
const blocked=(a,b)=>(a.blocked||[]).includes(b.id)||(b.blocked||[]).includes(a.id);
const pairKey=(a,b)=>crypto.createHash('sha256').update([a,b].sort().join('|')).digest('hex').slice(0,40);
const convFile=(a,b)=>path.join(messagesRoot,pairKey(a,b)+'.json');
async function readConv(a,b){try{return JSON.parse(await fsp.readFile(convFile(a,b),'utf8'))}catch{return{users:[a,b].sort(),messages:[]}}}
async function writeConv(a,b,conv){await fsp.mkdir(messagesRoot,{recursive:true});const f=convFile(a,b),tmp=f+'.tmp';await fsp.writeFile(tmp,JSON.stringify(conv));await fsp.rename(tmp,f)}
// Resumo das conversas de cada usuário fica no db (lista "Conversas" rápida, com não lidas).
function noteConversation(db,ownerId,otherId,msg,unreadDelta){
  const u=db.users.find(x=>x.id===ownerId);if(!u)return;
  u.conversations=u.conversations||{};
  const c=u.conversations[otherId]||{unread:0};
  c.lastAt=msg.at;c.lastText=msg.text.slice(0,80);c.lastFrom=msg.from;c.unread=unreadDelta<0?0:(c.unread||0)+unreadDelta;
  u.conversations[otherId]=c;
}

// ---------- Moderação da Comunidade (desktop 2.6.0)
// Admin = ids de conta na variável LUME_ADMIN_IDS (separados por vírgula). Nunca pelo e-mail.
const ADMIN_IDS=new Set(String(process.env.LUME_ADMIN_IDS||'').split(',').map(s=>s.trim()).filter(Boolean));
const isAdmin=u=>Boolean(u&&ADMIN_IDS.has(u.id));
const RULES_VERSION=1;
const RULES=[
  'Respeite todo mundo: nada de ofensas, preconceito, ameaças ou assédio.',
  'Nada de spam, flood ou propaganda.',
  'Não compartilhe dados pessoais (seus ou de outras pessoas): telefone, endereço, senhas, documentos.',
  'Não mande links de golpe, vírus ou pirataria.',
  'Use a sala certa: dúvidas vão na #Ajuda.',
  'Quem desrespeitar as regras pode ser silenciado ou banido da Comunidade. Viu algo errado? Use "Denunciar".'
];
const rulesOk=u=>(u?.rulesAccepted||0)>=RULES_VERSION;
// Filtro de palavrões e ofensas: troca a palavra por asteriscos (a primeira letra fica). Lista editável + LUME_BAD_WORDS.
const BAD_WORDS=new Set([
  'caralho','porra','puta','puto','putaria','merda','bosta','buceta','boceta','cu','cuzao','foda','fodase','foder','fodido','fdp','vsf','vtnc','tnc','pqp','krl','crl',
  'arrombado','arrombada','desgracado','desgracada','filhodaputa','corno','corna','otario','otaria','babaca','escroto','escrota','vagabundo','vagabunda','piranha','vadia',
  'viado','viadinho','bicha','sapatao','traveco','retardado','retardada','mongoloide','macaca','fuck','fucking','shit','bitch','asshole','dick','pussy','cunt','nigger','nigga','faggot','retard',
  ...String(process.env.LUME_BAD_WORDS||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean)
]);
const LEET={'0':'o','1':'i','3':'e','4':'a','5':'s','7':'t','@':'a','$':'s'};
const foldLeet=w=>w.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[013457@$]/g,c=>LEET[c]);
const collapse=w=>w.replace(/(.)\1+/g,'$1');
const BAD_COLLAPSED=new Set([...BAD_WORDS].map(w=>collapse(foldLeet(w))));
// Compara a palavra (sem acento, com 0/1/3/4/5/7/@/$ trocados por letras) e também com letras repetidas juntas (poooorra).
const badWord=w=>{const f=foldLeet(w),c=collapse(f);return BAD_WORDS.has(f)||BAD_COLLAPSED.has(c)||(c.length>3&&BAD_COLLAPSED.has(c.replace(/s$/,'')))};
function censor(text){return String(text).replace(/[\p{L}\p{N}@$]+/gu,w=>badWord(w)?w[0]+'*'.repeat(Math.max(1,[...w].length-1)):w)}
const hasBad=text=>/[\p{L}\p{N}@$]+/gu.test(text)&&String(text).match(/[\p{L}\p{N}@$]+/gu).some(badWord);
// Links: contas com menos de LUME_LINK_MIN_DAYS dias (padrão 7) não mandam links (admin pode).
const LINK_RE=/(https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|br|io|gg|xyz|me|tv|ly|app|link|site|top|info|co|biz|ru|cc)\b)/i;
const linkMinDays=Number(process.env.LUME_LINK_MIN_DAYS??7);
const accountDays=u=>u?.createdAt?(Date.now()-Date.parse(u.createdAt))/86400000:0;
// Anti-flood: no máximo 5 mensagens em 10 s e nada de repetir a mesma mensagem seguida (por pessoa, salas + privado).
const recentSends=new Map();
function floodCheck(userId,text){
  const now=Date.now(),list=(recentSends.get(userId)||[]).filter(x=>now-x.at<60000);
  if(list.filter(x=>now-x.at<10000).length>=(Number(process.env.LUME_FLOOD_PER_10S)||5))return 'Calma! Muitas mensagens seguidas. Espere alguns segundos.';
  const norm=text.toLowerCase().replace(/\s+/g,' ').trim();
  if(list.slice(-2).filter(x=>x.text===norm).length>=2)return 'Mensagem repetida. Evite flood.';
  list.push({at:now,text:norm});recentSends.set(userId,list.slice(-20));return '';
}
const mutedUntil=u=>u?.mutedUntil&&Date.parse(u.mutedUntil)>Date.now()?u.mutedUntil:null;
// Quem pode ler/participar. write=true: mandar, reagir, criar sala.
function communityGuard(u,write){
  if(u?.banned)return {status:403,error:'Sua conta foi banida da Comunidade'+(u.banned.reason?' ('+u.banned.reason+')':'')+'.',banned:true};
  if(!write)return null;
  if(!rulesOk(u))return {status:428,error:'Aceite as regras da Comunidade antes de participar.',needRules:true};
  const mu=mutedUntil(u);if(mu)return {status:403,error:'Você está silenciado até '+new Date(mu).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})+(u.muteReason?' ('+u.muteReason+')':'')+'.',muted:mu};
  return null;
}
// Texto de mensagem: anti-flood, links de contas novas e palavrões.
function checkText(u,text){
  if(!isAdmin(u)){
    const flood=floodCheck(u.id,text);if(flood)return {status:429,error:flood};
    if(LINK_RE.test(text)&&accountDays(u)<linkMinDays)return {status:403,error:'Contas com menos de '+linkMinDays+' dias ainda não podem mandar links.'};
  }
  return {text:censor(text)};
}
const REPORT_REASONS={ofensa:'Ofensa ou assédio',spam:'Spam ou flood',improprio:'Conteúdo impróprio',golpe:'Golpe ou link suspeito',dados:'Dados pessoais',outro:'Outro motivo'};

// ---------- Salas de bate-papo (estilo mIRC): só texto, emoji e reações. Salas oficiais + salas criadas pelas pessoas.
// Mensagens: um arquivo por sala (as 500 últimas). "Na sala agora" fica na memória (quem abriu a sala nos últimos 90 s).
const OFFICIAL_ROOMS=[
  {id:'geral',name:'Geral',topic:'Conversa livre sobre tudo.'},
  {id:'ajuda',name:'Ajuda',topic:'Peça ajuda com o Lume, o PS4, emuladores e downloads. Quem souber, responde!'},
  {id:'jogos-antigos',name:'Jogos antigos',topic:'Clássicos, fliperama e consoles que marcaram época.'},
  {id:'ps4',name:'PS4',topic:'Tudo sobre o PS4, homebrew e o Lume no console.'},
  {id:'emuladores',name:'Emuladores',topic:'Configurações, controles e dicas de emulação.'},
  {id:'homebrew',name:'Homebrew',topic:'Apps e jogos feitos pela comunidade.'}
];
const REACTIONS=['👍','❤️','😂','😮','😢','🔥','🎮','👏'];
const roomHere=new Map(); // sala -> Map(usuário -> visto em ms)
const HERE_MS=90*1000;
function allRooms(db){return [...OFFICIAL_ROOMS.map(r=>({...r,official:true})),...(db.rooms||[]).map(r=>({...r,official:false}))]}
function findRoom(db,id){return allRooms(db).find(r=>r.id===String(id||''))}
function hereList(roomId){const m=roomHere.get(roomId);if(!m)return [];const now=Date.now();for(const [k,v] of m)if(now-v>HERE_MS)m.delete(k);return [...m.keys()]}
function markHere(roomId,userId){if(!roomHere.has(roomId))roomHere.set(roomId,new Map());roomHere.get(roomId).set(userId,Date.now())}
const roomFile=id=>path.join(messagesRoot,'sala-'+String(id).replace(/[^a-z0-9-]/g,'')+'.json');
async function readRoom(id){try{return JSON.parse(await fsp.readFile(roomFile(id),'utf8'))}catch{return{messages:[]}}}
async function writeRoom(id,data){await fsp.mkdir(messagesRoot,{recursive:true});const f=roomFile(id),tmp=f+'.tmp';await fsp.writeFile(tmp,JSON.stringify(data));await fsp.rename(tmp,f)}
function roomMessageOut(db,me,m){
  const author=db.users.find(u=>u.id===m.from);const pub=author?publicProfile(author):{id:m.from,nickname:'Jogador Lume',avatar:'',color:''};
  return {id:m.id,text:m.text,at:m.at,mine:m.from===me.id,author:{id:pub.id,nickname:pub.nickname,avatar:pub.avatar,color:pub.color,admin:Boolean(pub.admin)},
    reactions:REACTIONS.map(e=>({emoji:e,count:(m.reactions?.[e]||[]).length,mine:(m.reactions?.[e]||[]).includes(me.id)})).filter(r=>r.count)};
}

// ----- Atualização online do PS4 e do Bartop: a versão mais nova publicada no GitHub (releases "ps4-v<versão>",
// criadas por ps4-sdl-retro/tools/release/publicar-ps4.mjs com o PKG e o lume-ps4-update.json assinado).
// O Bartop é igual, com "bartop-v<versão>" e lume-bartop-update.json (publicar-bartop.mjs).
// O aparelho confere a assinatura com a chave pública que vai no app; aqui só repassamos o manifesto.
const releaseRepo=process.env.LUME_RELEASE_REPO||'contatorockscoffee-arch/lume-games';
const githubApi=process.env.LUME_GITHUB_API||'https://api.github.com';
const CANAIS={ps4:{app:'Lume Games PS4',content_id:'IV0000-LUME00003_00-LUMERETRO0000000'},bartop:{app:'Lume Bartop',content_id:'LUME-BARTOP'}};
const emptyRelease=canal=>({app:CANAIS[canal].app,version:'0.0.0',url:'',content_id:CANAIS[canal].content_id,sha256:'',size:0});
const releaseCache={ps4:{at:0,data:null,pending:null},bartop:{at:0,data:null,pending:null}};
const versionKey=v=>String(v||'').split('.').map(n=>Number(n)||0);
function newerVersion(a,b){const x=versionKey(a),y=versionKey(b);for(let i=0;i<4;i++){if((x[i]||0)!==(y[i]||0))return (x[i]||0)>(y[i]||0)}return false}
async function fetchLatestRelease(canal){
  const headers={accept:'application/vnd.github+json','user-agent':'lume-api'};if(process.env.GITHUB_TOKEN)headers.authorization='Bearer '+process.env.GITHUB_TOKEN;
  const r=await fetch(githubApi+'/repos/'+releaseRepo+'/releases?per_page=50',{headers});if(!r.ok)throw new Error('GitHub '+r.status);
  let best=null;
  for(const rel of await r.json()){
    if(rel.draft||rel.prerelease||!String(rel.tag_name||'').startsWith(canal+'-v')||!/-v\d+\.\d+\.\d+$/.test(rel.tag_name))continue;
    const asset=(rel.assets||[]).find(a=>a.name==='lume-'+canal+'-update.json');if(!asset)continue;
    const v=rel.tag_name.slice(canal.length+2);if(!best||newerVersion(v,best.v))best={v,asset};
  }
  if(!best)return emptyRelease(canal);
  const m=await (await fetch(best.asset.browser_download_url,{headers:{'user-agent':'lume-api'}})).json();
  if(m.version!==best.v||!/^https:\/\//.test(m.url||'')||!/^[0-9a-f]{64}$/i.test(m.sha256||'')||!(m.size>0)||!/^[0-9a-f]{128}$/i.test(m.sig||''))throw new Error('manifesto inválido em '+canal+'-v'+best.v);
  return{app:CANAIS[canal].app,version:m.version,url:m.url,content_id:m.content_id,sha256:m.sha256,size:m.size,sig:m.sig,notes:String(m.notes||'').slice(0,600)};
}
async function latestRelease(canal){
  const c=releaseCache[canal];
  if(c.data&&Date.now()-c.at<60000)return c.data;
  if(!c.pending)c.pending=fetchLatestRelease(canal).then(d=>{Object.assign(c,{at:Date.now(),data:d,pending:null});return d},e=>{console.error('release '+canal+':',e.message);c.pending=null;c.at=Date.now()-45000;return c.data||emptyRelease(canal)});
  return c.pending;
}

function linkPage(code){const c=cleanCode(code).slice(0,6);return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><meta name="theme-color" content="#0f0d0b" media="(prefers-color-scheme:dark)"><meta name="theme-color" content="#f3f1ee" media="(prefers-color-scheme:light)"><title>Conectar aparelho — Lume</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'%3E%3Crect width='512' height='512' rx='112' fill='%23ff7a1f'/%3E%3Cg transform='translate(42 66) scale(4)'%3E%3Cpath d='M27 17V57A21 21 0 0 0 48 78H49' fill='none' stroke='%231c0d02' stroke-width='22' stroke-linecap='round'/%3E%3Ccircle cx='80' cy='78' r='11' fill='%23fff3e4'/%3E%3C/g%3E%3C/svg%3E">
<style>
/* Visual do Lume (docs/visual/README.md): carvão e brasa, tema escuro ou claro conforme o aparelho. Só os valores mudam entre os temas. */
:root{color-scheme:dark light;--carvao:#0f0d0b;--chapa:#1b1815;--chapa2:#2a2520;--linha:#3a332c;--texto:#f6f0e8;--apoio:#b5aa9d;--brasa:#ff7a1f;--luz:#ffc48a;--sobre-brasa:#1c0d02;--ok:#86cf93;--erro:#ff7466;--msg:#2a2520;--brilho:rgba(255,122,31,.14);--fonte:Hind,"Segoe UI",system-ui,-apple-system,Roboto,"Helvetica Neue",Arial,sans-serif}
@media(prefers-color-scheme:light){:root{--carvao:#f3f1ee;--chapa:#ffffff;--chapa2:#e6e1da;--linha:#d8d2ca;--texto:#1b1714;--apoio:#655b51;--luz:#d95300;--ok:#207a37;--erro:#c22d20;--msg:#ffffff;--brilho:rgba(255,122,31,.16)}}
*{box-sizing:border-box;margin:0}
[hidden]{display:none!important}
html{-webkit-text-size-adjust:100%}
body{min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:20px 16px;background:var(--carvao) radial-gradient(70% 50% at 50% 0,var(--brilho),transparent) no-repeat;color:var(--texto);font:400 16px/1.5 var(--fonte)}
main{width:100%;max-width:440px;background:var(--chapa);border:1px solid var(--linha);border-radius:24px;padding:28px 24px 24px}
.marca{display:flex;align-items:center;gap:12px;font-weight:500;font-size:28px;line-height:1;margin-bottom:28px}
.marca svg{width:34px;height:38px;flex:none}.mL{fill:none;stroke:var(--brasa);stroke-width:22;stroke-linecap:round}.mP{fill:var(--luz)}
h1{font-weight:300;font-size:32px;line-height:1.15;margin-bottom:10px}
h2{font-weight:500;font-size:20px;line-height:1.2;margin-bottom:6px}
p{color:var(--apoio)}
form{display:grid;gap:6px;margin-top:22px}
label{font-weight:500;margin-top:10px}
input{width:100%;height:52px;padding:0 16px;border-radius:16px;border:1.5px solid var(--apoio);background:var(--carvao);color:var(--texto);font:400 16px/1.2 var(--fonte)}
input:focus-visible,.botao:focus-visible,a:focus-visible{outline:3px solid var(--luz);outline-offset:3px}
input:focus-visible{border-color:var(--luz)}
#code{height:64px;font-size:30px;font-weight:500;letter-spacing:.28em;text-indent:.28em;text-align:center;text-transform:uppercase}
.dica{font-size:14px;color:var(--apoio)}
.botao{display:flex;align-items:center;justify-content:center;width:100%;height:56px;margin-top:18px;padding:0 24px;border:0;border-radius:28px;background:var(--brasa);color:var(--sobre-brasa);font:500 17px/1 var(--fonte);text-align:center;cursor:pointer;transition:transform 160ms cubic-bezier(.2,.8,.2,1)}
@supports(text-box:trim-both cap alphabetic){.botao{text-box:trim-both cap alphabetic}}
.botao:hover{transform:scale(1.02)}.botao:active{transform:scale(.97)}
.botao:disabled{opacity:.6;cursor:progress;transform:none}
.botao.sec{background:var(--chapa2);color:var(--texto)}
a{color:var(--texto);font-weight:500;text-decoration:underline;text-decoration-color:var(--brasa);text-decoration-thickness:2px;text-underline-offset:4px;border-radius:6px}
.troca{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:0 6px;margin-top:10px;min-height:44px;text-align:center}
.troca a{display:inline-flex;align-items:center;min-height:44px;padding:0 4px}
.msg{margin-top:16px;padding:12px 16px;border-radius:16px;border:1px solid var(--linha);background:var(--msg);color:var(--texto);overflow-wrap:anywhere}
.msg:empty{display:none}
.msg.ok{color:var(--ok);border-color:var(--ok);font-weight:500}
.msg.err{color:var(--erro);border-color:var(--erro);font-weight:500}
.painel{margin-top:24px;padding-top:24px;border-top:1px solid var(--linha)}
.painel form{margin-top:16px}
@media(max-width:380px){main{padding:24px 18px 20px;border-radius:20px}h1{font-size:28px}#code{font-size:28px}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head>
<body><main>
<div class="marca"><svg viewBox="16 6 75 83" aria-hidden="true" focusable="false"><path class="mL" d="M49 78H48A21 21 0 0 1 27 57V17"/><circle class="mP" cx="80" cy="78" r="11"/></svg>Lume</div>
<h1 id="titulo">Conectar aparelho</h1><p id="intro">Digite o código que aparece na tela do aparelho e entre na sua conta Lume. Seus saves e downloads passam a funcionar nele.</p>
<form id="f"><label for="code">Código do aparelho</label><input id="code" maxlength="7" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" aria-describedby="dica" value="${c}" required><span class="dica" id="dica">São 6 letras e números.</span>
<label for="email">E-mail da conta Lume</label><input id="email" type="email" autocomplete="username" required>
<label for="pass">Senha da conta Lume</label><input id="pass" type="password" autocomplete="current-password" minlength="8" required>
<button id="go" class="botao">Entrar e conectar</button></form>
<p class="troca" id="troca"><span id="tl">Ainda não tem conta?</span> <a href="#" id="toggle">Criar conta agora</a></p><div id="msg" class="msg" role="status" aria-live="polite"></div>
<section id="archive" class="painel" hidden><h2>Internet Archive</h2><p>Opcional. Entre com sua conta do Internet Archive para liberar itens que pedem login. A senha é usada só agora e não fica salva no Lume.</p>
<form id="af"><label for="aemail">E-mail do Archive</label><input id="aemail" type="email" autocomplete="username" required><label for="apass">Senha do Archive</label><input id="apass" type="password" autocomplete="current-password" required><button id="ago" class="botao">Salvar sessão do Archive</button></form><div id="amsg" class="msg" role="status" aria-live="polite"></div><button id="skip" class="botao sec" type="button">Concluir sem configurar agora</button></section></main>
<script>let register=false,lumeToken='';const $=id=>document.getElementById(id);
$('toggle').onclick=e=>{e.preventDefault();register=!register;$('go').textContent=register?'Criar conta e conectar':'Entrar e conectar';$('toggle').textContent=register?'Entrar':'Criar conta agora';$('tl').textContent=register?'Já tem conta?':'Ainda não tem conta?';$('pass').autocomplete=register?'new-password':'current-password'};
$('f').onsubmit=async e=>{e.preventDefault();const msg=$('msg');msg.className='msg';msg.textContent='Conectando…';$('go').disabled=true;
try{const r=await fetch(register?'/auth/register':'/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:$('email').value,password:$('pass').value})});const a=await r.json();if(!r.ok)throw new Error(a.error||'Não deu para entrar.');lumeToken=a.token;
const p=await fetch('/device/approve',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+lumeToken},body:JSON.stringify({code:$('code').value})});const b=await p.json();if(!p.ok)throw new Error(b.error||'Código inválido.');
msg.className='msg ok';msg.textContent='Aparelho "'+b.device+'" conectado à conta '+a.user.email+'.';$('f').style.display='none';$('toggle').style.display='none';$('troca').hidden=true;$('intro').hidden=true;$('titulo').textContent='Aparelho conectado';$('archive').hidden=false}catch(err){msg.className='msg err';msg.textContent=err.message}finally{$('go').disabled=false}};
$('af').onsubmit=async e=>{e.preventDefault();const msg=$('amsg');msg.className='msg';msg.textContent='Autenticando no Archive…';$('ago').disabled=true;try{const r=await fetch('/archive/login',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+lumeToken},body:JSON.stringify({email:$('aemail').value,password:$('apass').value})});const b=await r.json();if(!r.ok)throw new Error(b.error||'Não foi possível entrar no Archive.');$('apass').value='';msg.className='msg ok';msg.textContent='Sessão do Archive salva. Você pode voltar ao aparelho.';$('af').style.display='none'}catch(err){msg.className='msg err';msg.textContent=err.message}finally{$('ago').disabled=false}};
$('skip').onclick=()=>{$('archive').hidden=true;$('msg').textContent+=' Pode voltar ao aparelho.'};</script></body></html>`}

const server=http.createServer(async(req,res)=>{try{
  const url=new URL(req.url,'http://localhost'),db=readDb();
  if(req.method==='OPTIONS'){res.writeHead(204,CORS);return res.end()}
  if(req.method==='GET'&&url.pathname==='/health')return json(res,200,{ok:true,service:'lume-games-api'});
  if(req.method==='GET'&&url.pathname==='/release/latest'){
    // Variáveis LUME_LATEST_VERSION/LUME_RELEASE_URL (configuração manual antiga) continuam valendo se existirem.
    if(process.env.LUME_LATEST_VERSION&&process.env.LUME_RELEASE_URL)return json(res,200,{app:'Lume Games PS4',version:process.env.LUME_LATEST_VERSION,url:process.env.LUME_RELEASE_URL,content_id:process.env.LUME_RELEASE_CONTENT_ID||'IV0000-LUME00003_00-LUMERETRO0000000',sha256:process.env.LUME_RELEASE_SHA256||'',size:Number(process.env.LUME_RELEASE_SIZE)||0,sig:process.env.LUME_RELEASE_SIG||''});
    return json(res,200,await latestRelease('ps4'));
  }
  if(req.method==='GET'&&url.pathname==='/release/bartop')return json(res,200,await latestRelease('bartop'));
  if(await rotasCatalogo({req,res,url,catalogo,auth:r=>auth(r,db),isAdmin,json,rawBody,cors:CORS,base:publicUrl}))return;
  if(await rotasConta({req,res,url,conta:contaCatalogo,ligacoes,usuario:id=>id?db.users.find(u=>u.id===id):undefined,limite:b=>limited(req,b,60),auth:r=>{const v=auth(r,db);if(v?.touched)writeDb(db);return v},json,rawBody,cors:CORS,base:publicUrl}))return;
  if(req.method==='GET'&&url.pathname==='/donations/config')return json(res,200,{url:donationUrl,message:'Apoie o projeto se desejar. A doação é opcional.'});
  if(req.method==='POST'&&url.pathname==='/auth/register'){if(limited(req,'auth',30))return json(res,429,{error:'Muitas tentativas. Espere alguns minutos.'});const input=await body(req),email=String(input.email||'').trim().toLowerCase(),password=String(input.password||'');if(!/^\S+@\S+\.\S+$/.test(email)||password.length<8)return json(res,400,{error:'E-mail ou senha inválidos (a senha precisa de 8 caracteres ou mais).'});if(db.users.some(u=>u.email===email))return json(res,409,{error:'Conta já cadastrada.'});const credentials=await hash(password);const user={id:crypto.randomUUID(),email,createdAt:new Date().toISOString(),...credentials};db.users.push(user);writeDb(db);return json(res,201,{token:token(user.id),user:{id:user.id,email}})}
  if(req.method==='POST'&&url.pathname==='/auth/login'){if(limited(req,'auth',30))return json(res,429,{error:'Muitas tentativas. Espere alguns minutos.'});const input=await body(req),user=db.users.find(u=>u.email===String(input.email||'').trim().toLowerCase());if(!user)return json(res,401,{error:'Credenciais inválidas.'});const credentials=await hash(String(input.password||''),user.salt);if(!crypto.timingSafeEqual(Buffer.from(credentials.hash,'hex'),Buffer.from(user.hash,'hex')))return json(res,401,{error:'Credenciais inválidas.'});return json(res,200,{token:token(user.id),user:{id:user.id,email:user.email}})}
  if(req.method==='GET'&&url.pathname==='/me'){const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão inválida.'});return json(res,200,{user:{id:value.user.id,email:value.user.email},device:value.dev||null})}

  // ----- Sessão do Internet Archive (cookies cifrados; a senha nunca é armazenada)
  if(url.pathname==='/archive/session'){
    const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão Lume inválida.'});
    if(req.method==='GET'){
      const saved=await archiveRead(value.user.id);return json(res,200,{enabled:Boolean(archiveKey),authenticated:Boolean(saved),savedAt:saved?.savedAt||null});
    }
    if(req.method==='PUT'||req.method==='POST'){
      const cookies=normalizeArchiveCookies(await body(req));await archiveWrite(value.user.id,cookies);return json(res,200,{ok:true,authenticated:true,savedAt:new Date().toISOString(),cookies:cookies.length});
    }
    if(req.method==='DELETE'){await fsp.rm(archiveFile(value.user.id),{force:true});return json(res,200,{ok:true,authenticated:false});}
  }
  // Login opcional pelo celular. A senha é enviada apenas ao endpoint xauthn do
  // Archive durante esta chamada e descartada; somente os cookies resultantes são
  // cifrados no volume do Railway.
  if(req.method==='POST'&&url.pathname==='/archive/login'){
    if(limited(req,'archive-login',8,15*60*1000))return json(res,429,{error:'Muitas tentativas de login no Archive. Espere alguns minutos.'});
    const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão Lume inválida.'});
    const input=await body(req);const email=String(input.email||'').trim(),password=String(input.password||'');
    if(!/^\S+@\S+\.\S+$/.test(email)||!password)return json(res,400,{error:'Informe o e-mail e a senha do Internet Archive.'});
    try{const result=await archiveLogin(email,password);await archiveWrite(value.user.id,result.cookies);return json(res,200,{ok:true,authenticated:true,screenname:result.screenname||'',savedAt:new Date().toISOString()});}
    catch(error){return json(res,error.status||502,{error:error.message||'Não foi possível autenticar no Internet Archive.'});}
  }
  // await: sem ele, um erro do relay escapa do catch do servidor e encerra o processo.
  if(req.method==='GET'&&url.pathname==='/archive/proxy')return await archiveProxy(req,res,db,url);

  // ----- aparelhos
  if(req.method==='GET'&&(url.pathname==='/vincular'||url.pathname==='/link'))return text(res,200,linkPage(url.searchParams.get('c')),'text/html; charset=utf-8');
  if(req.method==='POST'&&url.pathname==='/device/start'){if(limited(req,'pair',20))return json(res,429,{error:'Muitas tentativas. Espere alguns minutos.'});sweepPairings();const input=await body(req).catch(()=>({}));const name=String(input.name||'PS4').slice(0,40);let code;do code=newCode();while([...pairings.values()].some(p=>p.code===code));const pollId=crypto.randomBytes(24).toString('base64url');pairings.set(pollId,{code,name,expires:Date.now()+10*60*1000});const link=publicUrl()+'/vincular?c='+code;return json(res,200,{code,pollId,expiresIn:600,url:publicUrl()+'/vincular',link})}
  if(req.method==='GET'&&url.pathname==='/device/poll'){const p=pairings.get(String(url.searchParams.get('id')||''));if(!p||p.expires<Date.now())return json(res,410,{error:'Código expirado.'});if(!p.token)return json(res,202,{status:'pending'});pairings.delete(String(url.searchParams.get('id')));return json(res,200,{status:'ok',token:p.token,email:p.email})}
  if(req.method==='POST'&&url.pathname==='/device/approve'){if(limited(req,'approve',30))return json(res,429,{error:'Muitas tentativas. Espere alguns minutos.'});const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão inválida.'});const code=cleanCode((await body(req)).code);const p=[...pairings.values()].find(x=>x.code===code&&x.expires>Date.now()&&!x.token);if(!p)return json(res,404,{error:'Código não encontrado ou expirado. Gere outro no aparelho.'});const dev={id:crypto.randomUUID(),name:p.name,createdAt:new Date().toISOString()};value.user.devices=[...(value.user.devices||[]),dev];writeDb(db);p.token=token(value.user.id,{dev:dev.id},365);p.email=value.user.email;return json(res,200,{ok:true,device:dev.name})}
  if(req.method==='GET'&&url.pathname==='/devices'){const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão inválida.'});return json(res,200,{devices:(value.user.devices||[]).map(({id,name,createdAt,lastSeen})=>({id,name,createdAt,lastSeen}))})}
  if(req.method==='POST'&&url.pathname==='/devices/revoke'){const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão inválida.'});const id=String((await body(req)).id||value.dev||'');value.user.devices=(value.user.devices||[]).filter(d=>d.id!==id);writeDb(db);return json(res,200,{ok:true})}

  // ----- perfil, comunidade e mensagens
  if(url.pathname==='/profile'){
    const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão inválida.'});
    if(req.method==='GET'){touchActive(value.user.id);const p=value.user.profile||{};return json(res,200,{profile:{nickname:p.nickname||'',avatar:p.avatar||'',age:p.age??null,bio:p.bio||'',favorite:p.favorite||'',city:p.city||'',color:p.color||'',listed:p.listed!==false,updatedAt:p.updatedAt||null},
      account:{id:value.user.id,admin:isAdmin(value.user),rulesAccepted:rulesOk(value.user),rulesVersion:RULES_VERSION,mutedUntil:mutedUntil(value.user),muteReason:mutedUntil(value.user)?value.user.muteReason||'':'',banned:Boolean(value.user.banned),bannedReason:value.user.banned?.reason||'',hidden:Boolean(value.user.modHidden)}})}
    if(req.method==='PUT'){
      if(limited(req,'profile',60))return json(res,429,{error:'Muitas alterações seguidas. Espere um pouco.'});
      const input=await body(req);
      const fresh=readDb(),u=fresh.users.find(x=>x.id===value.user.id);if(!u)return json(res,401,{error:'Sessão inválida.'});
      u.profile=cleanProfile(input,u.profile||{});writeDb(fresh);
      return json(res,200,{ok:true,profile:{...u.profile,listed:u.profile.listed!==false}});
    }
  }
  if(req.method==='GET'&&url.pathname==='/users'){
    const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão inválida.'});
    {const g=communityGuard(value.user,false);if(g)return json(res,g.status,g)}
    touchActive(value.user.id);
    const me=value.user;
    const list=db.users.filter(u=>u.id!==me.id&&(u.profile?.listed!==false)&&!u.banned&&!u.modHidden&&!blocked(me,u)).map(publicProfile)
      .sort((a,b)=>(b.online-a.online)||String(b.activeAt||'').localeCompare(String(a.activeAt||''))||a.nickname.localeCompare(b.nickname,'pt-BR'))
      .slice(0,500);
    return json(res,200,{users:list,me:publicProfile(me)});
  }
  if(req.method==='GET'&&url.pathname==='/messages'){
    const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão inválida.'});
    {const g=communityGuard(value.user,false);if(g)return json(res,g.status,g)}
    touchActive(value.user.id);
    const me=value.user,convs=Object.entries(me.conversations||{});
    const out=convs.map(([id,c])=>{const other=db.users.find(u=>u.id===id);return other?{user:publicProfile(other),lastAt:c.lastAt,lastText:c.lastText,mine:c.lastFrom===me.id,unread:c.unread||0,blocked:(me.blocked||[]).includes(id)}:null})
      .filter(Boolean).sort((a,b)=>String(b.lastAt).localeCompare(String(a.lastAt)));
    return json(res,200,{conversations:out,unread:out.reduce((t,c)=>t+c.unread,0)});
  }
  if(req.method==='GET'&&url.pathname==='/messages/with'){
    const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão inválida.'});
    {const g=communityGuard(value.user,false);if(g)return json(res,g.status,g)}
    const other=db.users.find(u=>u.id===String(url.searchParams.get('u')||''));if(!other||other.id===value.user.id)return json(res,404,{error:'Usuário não encontrado.'});
    const conv=await readConv(value.user.id,other.id);
    if(value.user.conversations?.[other.id]?.unread){const fresh=readDb(),u=fresh.users.find(x=>x.id===value.user.id);if(u?.conversations?.[other.id]){u.conversations[other.id].unread=0;writeDb(fresh)}}
    const after=String(url.searchParams.get('after')||'');
    return json(res,200,{user:publicProfile(other),blocked:(value.user.blocked||[]).includes(other.id),blockedMe:(other.blocked||[]).includes(value.user.id),
      messages:conv.messages.filter(m=>!after||m.at>after).slice(-100).map(m=>({id:m.id,mine:m.from===value.user.id,text:m.text,at:m.at}))});
  }
  if(req.method==='POST'&&url.pathname==='/messages/send'){
    const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão inválida.'});
    if(limited(req,'msg:'+value.user.id,40,60*1000))return json(res,429,{error:'Muitas mensagens seguidas. Espere um pouco.'});
    {const g=communityGuard(value.user,true);if(g)return json(res,g.status,g)}
    const input=await body(req);let text=String(input.text||'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'').trim().slice(0,1000);
    if(!text)return json(res,400,{error:'Escreva uma mensagem.'});
    {const c=checkText(value.user,text);if(c.error)return json(res,c.status,c);text=c.text}
    const fresh=readDb(),me=fresh.users.find(u=>u.id===value.user.id),other=fresh.users.find(u=>u.id===String(input.to||''));
    if(other?.banned)return json(res,403,{error:'Essa pessoa não está mais na Comunidade.'});
    if(!me||!other||other.id===me.id)return json(res,404,{error:'Usuário não encontrado.'});
    if((me.blocked||[]).includes(other.id))return json(res,403,{error:'Você bloqueou essa pessoa. Desbloqueie para conversar.'});
    if((other.blocked||[]).includes(me.id))return json(res,403,{error:'Essa pessoa não está recebendo mensagens suas.'});
    const msg={id:crypto.randomBytes(8).toString('hex'),from:me.id,text,at:new Date().toISOString()};
    return await withLock('conv:'+pairKey(me.id,other.id),async()=>{
      const conv=await readConv(me.id,other.id);conv.messages.push(msg);if(conv.messages.length>300)conv.messages=conv.messages.slice(-300);
      await writeConv(me.id,other.id,conv);
      const db2=readDb();noteConversation(db2,me.id,other.id,msg,-1);noteConversation(db2,other.id,me.id,msg,1);
      const u=db2.users.find(x=>x.id===me.id);if(u)u.activeAt=msg.at;writeDb(db2);
      return json(res,200,{ok:true,message:{id:msg.id,mine:true,text:msg.text,at:msg.at}});
    });
  }
  if(req.method==='POST'&&url.pathname==='/block'){
    const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão inválida.'});
    const input=await body(req);const id=String(input.id||'');
    const fresh=readDb(),me=fresh.users.find(u=>u.id===value.user.id);if(!me||!fresh.users.some(u=>u.id===id)||id===me.id)return json(res,404,{error:'Usuário não encontrado.'});
    const set=new Set(me.blocked||[]);if(input.blocked===false)set.delete(id);else set.add(id);me.blocked=[...set];writeDb(fresh);
    return json(res,200,{ok:true,blocked:set.has(id)});
  }

  // ----- regras da Comunidade
  if(url.pathname==='/community/rules'){
    const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão inválida.'});
    if(req.method==='GET')return json(res,200,{version:RULES_VERSION,rules:RULES,accepted:rulesOk(value.user)});
    if(req.method==='POST'){const fresh=readDb(),u=fresh.users.find(x=>x.id===value.user.id);u.rulesAccepted=RULES_VERSION;u.rulesAcceptedAt=new Date().toISOString();writeDb(fresh);return json(res,200,{ok:true,accepted:true})}
  }
  // ----- denúncias (qualquer pessoa da Comunidade)
  if(req.method==='POST'&&url.pathname==='/reports'){
    const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão inválida.'});
    {const g=communityGuard(value.user,false);if(g)return json(res,g.status,g)}
    if(limited(req,'report:'+value.user.id,15,60*60*1000))return json(res,429,{error:'Muitas denúncias em pouco tempo. Espere um pouco.'});
    const input=await body(req),me=value.user,kind=String(input.kind||''),reason=REPORT_REASONS[input.reason]?String(input.reason):'outro';
    let target=null,snapshot='',room='',messageId='';
    if(kind==='sala'){
      const r=findRoom(db,input.room);if(!r)return json(res,404,{error:'Sala não encontrada.'});
      const m=(await readRoom(r.id)).messages.find(x=>x.id===String(input.id||''));if(!m)return json(res,404,{error:'Mensagem não encontrada.'});
      target=db.users.find(u=>u.id===m.from);snapshot=m.text;room=r.id;messageId=m.id;
    }else if(kind==='privado'){
      const other=db.users.find(u=>u.id===String(input.user||''));if(!other)return json(res,404,{error:'Usuário não encontrado.'});
      const m=(await readConv(me.id,other.id)).messages.find(x=>x.id===String(input.id||''));if(!m||m.from!==other.id)return json(res,404,{error:'Mensagem não encontrada.'});
      target=other;snapshot=m.text;messageId=m.id;
    }else if(kind==='perfil'){
      target=db.users.find(u=>u.id===String(input.user||''));if(!target)return json(res,404,{error:'Usuário não encontrado.'});
      snapshot=[target.profile?.nickname,target.profile?.bio].filter(Boolean).join(' — ');
    }else return json(res,400,{error:'Tipo de denúncia inválido.'});
    if(!target||target.id===me.id)return json(res,400,{error:'Não dá para denunciar isso.'});
    const fresh=readDb();fresh.reports=fresh.reports||[];
    if(fresh.reports.some(x=>x.status==='aberta'&&x.by===me.id&&x.target===target.id&&x.messageId===messageId&&x.kind===kind))return json(res,200,{ok:true,duplicate:true});
    fresh.reports.push({id:crypto.randomBytes(6).toString('hex'),kind,by:me.id,target:target.id,room,messageId,text:String(snapshot).slice(0,1000),reason,note:clip(input.note,300),at:new Date().toISOString(),status:'aberta'});
    if(fresh.reports.length>3000)fresh.reports=fresh.reports.slice(-3000);
    writeDb(fresh);return json(res,201,{ok:true});
  }
  // ----- painel do moderador (só LUME_ADMIN_IDS)
  if(url.pathname.startsWith('/mod/')){
    const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão inválida.'});
    if(!isAdmin(value.user))return json(res,403,{error:'Só a moderação do Lume pode usar isso.'});
    const status=u=>({muted:mutedUntil(u),muteReason:mutedUntil(u)?u.muteReason||'':'',banned:Boolean(u.banned),bannedReason:u.banned?.reason||'',hidden:Boolean(u.modHidden),listed:u.profile?.listed!==false,days:Math.floor(accountDays(u))});
    const person=u=>u?{...publicProfile(u),...status(u),reports:(db.reports||[]).filter(r=>r.target===u.id).length}:null;
    if(req.method==='GET'&&url.pathname==='/mod/reports'){
      const all=url.searchParams.get('status')==='todas';
      const list=(db.reports||[]).filter(r=>all||r.status==='aberta').slice(-300).reverse().map(r=>({...r,by:person(db.users.find(u=>u.id===r.by)),target:person(db.users.find(u=>u.id===r.target)),reasonText:REPORT_REASONS[r.reason]||r.reason,
        roomName:r.room?findRoom(db,r.room)?.name||r.room:''}));
      return json(res,200,{reports:list,open:(db.reports||[]).filter(r=>r.status==='aberta').length,reasons:REPORT_REASONS});
    }
    if(req.method==='GET'&&url.pathname==='/mod/users'){
      const term=String(url.searchParams.get('q')||'').toLowerCase();
      const list=db.users.filter(u=>!term||String(u.profile?.nickname||'jogador lume').toLowerCase().includes(term)).map(person).sort((a,b)=>(b.reports-a.reports)||a.nickname.localeCompare(b.nickname,'pt-BR')).slice(0,300);
      return json(res,200,{users:list});
    }
    if(req.method==='POST'){
      const input=await body(req);const fresh=readDb();
      const target=fresh.users.find(u=>u.id===String(input.user||''));
      const audit=(action,extra={})=>{fresh.modLog=fresh.modLog||[];fresh.modLog.push({at:new Date().toISOString(),by:value.user.id,action,user:target?.id||'',...extra});if(fresh.modLog.length>3000)fresh.modLog=fresh.modLog.slice(-3000)};
      if(url.pathname==='/mod/report'){const r=(fresh.reports||[]).find(x=>x.id===String(input.id||''));if(!r)return json(res,404,{error:'Denúncia não encontrada.'});r.status=input.status==='aberta'?'aberta':'resolvida';r.resolvedAt=new Date().toISOString();audit('denuncia-'+r.status,{report:r.id});writeDb(fresh);return json(res,200,{ok:true,status:r.status})}
      if(url.pathname==='/mod/delete-message'){
        const r=(fresh.reports||[]).find(x=>x.id===String(input.report||''));if(!r||!r.messageId)return json(res,404,{error:'Denúncia sem mensagem.'});
        if(r.kind==='sala'){await withLock('room:'+r.room,async()=>{const data=await readRoom(r.room);data.messages=data.messages.filter(m=>m.id!==r.messageId);await writeRoom(r.room,data)})}
        else{await withLock('conv:'+pairKey(r.by,r.target),async()=>{const conv=await readConv(r.by,r.target);conv.messages=conv.messages.filter(m=>m.id!==r.messageId);await writeConv(r.by,r.target,conv)})}
        r.messageDeleted=true;audit('apagar-mensagem',{report:r.id});writeDb(fresh);return json(res,200,{ok:true});
      }
      if(!target)return json(res,404,{error:'Usuário não encontrado.'});
      if(isAdmin(target)&&target.id!==value.user.id&&url.pathname!=='/mod/unlist')return json(res,400,{error:'Não dá para moderar outra conta de moderação.'});
      if(url.pathname==='/mod/mute'){const min=Math.max(0,Math.min(60*24*30,Math.floor(Number(input.minutes)||0)));if(min){target.mutedUntil=new Date(Date.now()+min*60000).toISOString();target.muteReason=clip(input.reason,120)}else{delete target.mutedUntil;delete target.muteReason}audit(min?'silenciar':'tirar-silencio',{minutes:min});writeDb(fresh);return json(res,200,{ok:true,mutedUntil:target.mutedUntil||null})}
      if(url.pathname==='/mod/ban'){if(input.banned===false)delete target.banned;else target.banned={at:new Date().toISOString(),reason:clip(input.reason,120)};audit(target.banned?'banir':'desbanir');writeDb(fresh);return json(res,200,{ok:true,banned:Boolean(target.banned)})}
      if(url.pathname==='/mod/unlist'){if(input.hidden===false)delete target.modHidden;else target.modHidden=true;audit(target.modHidden?'tirar-da-lista':'voltar-para-lista');writeDb(fresh);return json(res,200,{ok:true,hidden:Boolean(target.modHidden)})}
    }
    return json(res,404,{error:'Rota de moderação não encontrada.'});
  }

  // ----- salas de bate-papo
  if(url.pathname==='/rooms'||url.pathname.startsWith('/rooms/')){
    const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão inválida.'});
    const me=value.user;touchActive(me.id);
    {const g=communityGuard(me,req.method==='POST'&&url.pathname!=='/rooms/delete-message'&&url.pathname!=='/rooms/delete');if(g)return json(res,g.status,g)}
    if(req.method==='GET'&&url.pathname==='/rooms'){
      const rooms=await Promise.all(allRooms(db).map(async r=>{const data=await readRoom(r.id);const last=data.messages.at(-1);
        return {id:r.id,name:r.name,topic:r.topic||'',official:r.official,mine:r.createdBy===me.id,here:hereList(r.id).length,lastAt:last?.at||null,count:data.messages.length}}));
      return json(res,200,{rooms,reactions:REACTIONS});
    }
    if(req.method==='POST'&&url.pathname==='/rooms'){
      if(limited(req,'room-create:'+me.id,5,60*60*1000))return json(res,429,{error:'Você criou salas demais em pouco tempo. Espere um pouco.'});
      const input=await body(req);const name=clip(input.name,32),topic=censor(clip(input.topic,120));
      if(name.length<3)return json(res,400,{error:'O nome da sala precisa ter pelo menos 3 letras.'});
      if(hasBad(name))return json(res,400,{error:'Esse nome de sala não é permitido.'});
      if(!isAdmin(me)&&LINK_RE.test(name+' '+topic))return json(res,400,{error:'Nome e tema da sala não podem ter links.'});
      const fresh=readDb();fresh.rooms=fresh.rooms||[];
      if(allRooms(fresh).some(r=>r.name.toLowerCase()===name.toLowerCase()))return json(res,409,{error:'Já existe uma sala com esse nome.'});
      if(fresh.rooms.filter(r=>r.createdBy===me.id).length>=3)return json(res,400,{error:'Cada pessoa pode criar até 3 salas.'});
      if(fresh.rooms.length>=200)return json(res,400,{error:'O limite de salas foi atingido.'});
      const room={id:'u-'+crypto.randomBytes(5).toString('hex'),name,topic,createdBy:me.id,createdAt:new Date().toISOString()};
      fresh.rooms.push(room);writeDb(fresh);
      return json(res,201,{room:{id:room.id,name,topic,official:false,mine:true,here:0,lastAt:null,count:0}});
    }
    if(req.method==='GET'&&url.pathname==='/rooms/messages'){
      const room=findRoom(db,url.searchParams.get('r'));if(!room)return json(res,404,{error:'Sala não encontrada.'});
      markHere(room.id,me.id);
      const data=await readRoom(room.id),after=String(url.searchParams.get('after')||''),hidden=new Set(me.blocked||[]);
      const messages=data.messages.filter(m=>{const a=db.users.find(u=>u.id===m.from);return !hidden.has(m.from)&&!(a?.blocked||[]).includes(me.id)&&!a?.banned});
      const here=hereList(room.id).map(id=>db.users.find(u=>u.id===id)).filter(u=>u&&!u.banned&&!u.modHidden&&!blocked(me,u)).map(publicProfile);
      return json(res,200,{room:{id:room.id,name:room.name,topic:room.topic||'',official:room.official,mine:room.createdBy===me.id},here,reactions:REACTIONS,
        messages:(after?messages.filter(m=>m.at>after||m.editedAt>after):messages).slice(-150).map(m=>roomMessageOut(db,me,m))});
    }
    if(req.method==='POST'&&url.pathname==='/rooms/send'){
      if(limited(req,'room-msg:'+me.id,20,60*1000))return json(res,429,{error:'Muitas mensagens seguidas. Espere um pouco.'});
      const input=await body(req);const room=findRoom(readDb(),input.room);if(!room)return json(res,404,{error:'Sala não encontrada.'});
      let text=String(input.text||'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'').trim().slice(0,500);
      if(!text)return json(res,400,{error:'Escreva uma mensagem.'});
      {const c=checkText(me,text);if(c.error)return json(res,c.status,c);text=c.text}
      const msg={id:crypto.randomBytes(8).toString('hex'),from:me.id,text,at:new Date().toISOString(),reactions:{}};
      return await withLock('room:'+room.id,async()=>{
        const data=await readRoom(room.id);data.messages.push(msg);if(data.messages.length>500)data.messages=data.messages.slice(-500);
        await writeRoom(room.id,data);markHere(room.id,me.id);
        return json(res,200,{ok:true,message:roomMessageOut(readDb(),me,msg)});
      });
    }
    if(req.method==='POST'&&url.pathname==='/rooms/react'){
      if(limited(req,'room-react:'+me.id,60,60*1000))return json(res,429,{error:'Muitas reações seguidas. Espere um pouco.'});
      const input=await body(req);const room=findRoom(readDb(),input.room);if(!room)return json(res,404,{error:'Sala não encontrada.'});
      const emoji=String(input.emoji||'');if(!REACTIONS.includes(emoji))return json(res,400,{error:'Reação inválida.'});
      return await withLock('room:'+room.id,async()=>{
        const data=await readRoom(room.id);const m=data.messages.find(x=>x.id===String(input.id||''));if(!m)return json(res,404,{error:'Mensagem não encontrada.'});
        m.reactions=m.reactions||{};const set=new Set(m.reactions[emoji]||[]);if(set.has(me.id))set.delete(me.id);else set.add(me.id);
        if(set.size)m.reactions[emoji]=[...set];else delete m.reactions[emoji];
        m.editedAt=new Date().toISOString();await writeRoom(room.id,data);
        return json(res,200,{ok:true,message:roomMessageOut(readDb(),me,m)});
      });
    }
    if(req.method==='POST'&&url.pathname==='/rooms/delete-message'){
      const input=await body(req);const room=findRoom(readDb(),input.room);if(!room)return json(res,404,{error:'Sala não encontrada.'});
      return await withLock('room:'+room.id,async()=>{
        const data=await readRoom(room.id);const m=data.messages.find(x=>x.id===String(input.id||''));
        if(!m)return json(res,404,{error:'Mensagem não encontrada.'});
        if(m.from!==me.id&&room.createdBy!==me.id&&!isAdmin(me))return json(res,403,{error:'Só quem escreveu (ou quem criou a sala) pode apagar.'});
        data.messages=data.messages.filter(x=>x!==m);await writeRoom(room.id,data);return json(res,200,{ok:true});
      });
    }
    if(req.method==='POST'&&url.pathname==='/rooms/delete'){
      const input=await body(req);const fresh=readDb();const room=(fresh.rooms||[]).find(r=>r.id===String(input.room||''));
      if(!room)return json(res,404,{error:'Sala não encontrada (as salas oficiais não podem ser apagadas).'});
      if(room.createdBy!==me.id&&!isAdmin(me))return json(res,403,{error:'Só quem criou a sala pode apagar.'});
      fresh.rooms=fresh.rooms.filter(r=>r!==room);writeDb(fresh);await fsp.rm(roomFile(room.id),{force:true});roomHere.delete(room.id);
      return json(res,200,{ok:true});
    }
  }

  // ----- saves
  if(url.pathname==='/saves'||url.pathname==='/saves/file'){
    const value=auth(req,db);if(!value)return json(res,401,{error:'Sessão inválida.'});
    if(value.touched)writeDb(db); // lastSeen do aparelho (no máximo 1 vez por hora)
    const uid=value.user.id;
    if(req.method==='GET'&&url.pathname==='/saves'){const index=await readIndex(uid);const files=Object.entries(index.files).map(([p,f])=>({path:p,size:f.size,mtime:f.mtime,sha256:f.sha256,updatedAt:f.updatedAt,device:f.device||''}));
      if(url.searchParams.get('format')==='tsv')return text(res,200,files.map(f=>[f.path,f.size,f.mtime,f.sha256].join('\t')).join('\n')+(files.length?'\n':''));
      return json(res,200,{files,usedBytes:used(index),quotaBytes})}
    const p=url.searchParams.get('p')||'';if(!savePathOk(p))return json(res,400,{error:'Caminho de save inválido.'});
    const name=blobName(p),blob=path.join(userDir(uid),'blobs',name+'.bin');
    if(req.method==='GET'){const index=await readIndex(uid),f=index.files[p];if(!f)return json(res,404,{error:'Save não encontrado.'});const data=await fsp.readFile(blob);res.writeHead(200,{'content-type':'application/octet-stream','content-length':data.length,'x-lume-mtime':String(f.mtime),'x-lume-sha256':f.sha256,...CORS});return res.end(data)}
    if(req.method==='PUT'){const data=await rawBody(req,maxFileBytes);const sha=crypto.createHash('sha256').update(data).digest('hex');const mtime=Math.floor(Number(url.searchParams.get('mtime'))||Date.now()/1000);const base=String(req.headers['x-lume-base']||'');const force=url.searchParams.get('force')==='1';
      return await withLock(uid,async()=>{const index=await readIndex(uid),cur=index.files[p];
        if(cur&&cur.sha256===sha){cur.mtime=Math.max(cur.mtime,mtime);await writeIndex(uid,index);return json(res,200,{ok:true,sha256:sha,unchanged:true})}
        if(!force&&base&&(cur?cur.sha256:'none')!==base)return json(res,409,{error:'O save mudou na nuvem desde a última sincronização.',current:cur?{size:cur.size,mtime:cur.mtime,sha256:cur.sha256}:null});
        if(used(index)-(cur?cur.size:0)+data.length>quotaBytes)return json(res,413,{error:'Espaço da nuvem cheio para esta conta.'});
        await fsp.mkdir(path.dirname(blob),{recursive:true});if(cur)await keepOldVersion(uid,name);
        const tmp=blob+'.tmp';await fsp.writeFile(tmp,data);await fsp.rename(tmp,blob);
        index.files[p]={size:data.length,mtime,sha256:sha,updatedAt:new Date().toISOString(),device:value.dev?((value.user.devices||[]).find(d=>d.id===value.dev)||{}).name||'':'desktop'};
        await writeIndex(uid,index);return json(res,200,{ok:true,sha256:sha})})}
    if(req.method==='DELETE')return await withLock(uid,async()=>{const index=await readIndex(uid);if(!index.files[p])return json(res,404,{error:'Save não encontrado.'});await keepOldVersion(uid,name);delete index.files[p];await writeIndex(uid,index);return json(res,200,{ok:true})});
  }
  return json(res,404,{error:'Rota não encontrada.'});
}catch(error){return json(res,error.status||400,{error:error.message||'Erro interno.'})}});
server.listen(Number(process.env.PORT)||8080,()=>console.log('Lume Games API pronta'));

