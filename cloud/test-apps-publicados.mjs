// Os apps já publicados (Desktop 2.9.12, PS4 2.5.3, Bartop 1.1.1) continuam funcionando quando este servidor entra no ar.
// Liga o servidor que estava no ar com eles, cria dados inventados, troca pelo novo NA MESMA PASTA e compara as respostas; depois volta ao antigo.
// Uso: node cloud/test-apps-publicados.mjs <pasta cloud/ do servidor antigo>   (o workflow tira do commit 0da997d)
import {portaLivre} from './test-porta.mjs';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const novo=path.dirname(fileURLToPath(import.meta.url)),antigo=process.argv[2]&&path.resolve(process.argv[2]);
if(!antigo||!fs.existsSync(path.join(antigo,'server.js'))){console.error('Diga a pasta do servidor antigo.');process.exit(2)}
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-publicados-')),PORT=await portaLivre(),base='http://127.0.0.1:'+PORT,db=path.join(dir,'db.json');
let falhas=0,server=null,adm='';
const step=(nome,ok,d)=>{if(!ok)falhas++;console.log(ok?'OK   ':'FALHA',nome,!ok&&d!==undefined?JSON.stringify(d)?.slice(0,600):'')};
async function desligar(){if(server&&server.exitCode===null){const fim=new Promise(r=>server.once('exit',r));server.kill();await fim}}
async function ligar(pasta){
  await desligar();
  server=spawn(process.execPath,[path.join(pasta,'server.js')],{env:{...process.env,PORT:String(PORT),LUME_DB:db,LUME_SESSION_SECRET:'teste-publicados',LUME_PUBLIC_URL:'https://example.com',LUME_ADMIN_IDS:adm},stdio:'ignore'});
  for(let i=0;i<100;i++){try{if((await fetch(base+'/health')).ok)return}catch{}await new Promise(r=>setTimeout(r,100))}
  throw Error('o servidor não ligou: '+pasta);
}
async function call(metodo,rota,{token,body,raw}={}){
  const r=await fetch(base+rota,{method:metodo,headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{})},body:raw??(body?JSON.stringify(body):undefined)});
  const b=Buffer.from(await r.arrayBuffer());let data=null;try{data=JSON.parse(b)}catch{}
  return {status:r.status,tipo:r.headers.get('content-type'),data,resumo:data?undefined:crypto.createHash('sha256').update(b).digest('hex')};
}
// Tudo o que o antigo respondia tem de vir igual; campo a mais pode. Devolve o caminho da primeira diferença.
function falta(a,b,onde=''){
  if(a===null||typeof a!=='object')return Object.is(a,b)?'':onde+': '+JSON.stringify(a)+' virou '+JSON.stringify(b);
  if(b===null||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b)||(Array.isArray(a)&&a.length!==b.length))return onde+': forma diferente';
  for(const k of Object.keys(a)){const d=falta(a[k],b[k],onde+'/'+k);if(d)return d}
  return '';
}
const sem=(o,c)=>JSON.parse(JSON.stringify(o??null,(k,v)=>c.includes(k)?undefined:v));
const VARIA=['lastSeen','online','serverTime','now','agora'];          // relógio e presença
const MAG=n=>'magnet:?xt=urn:btih:'+String(n).padStart(40,'0');
const item=(n,x={})=>({id:'teste-'+n,nome:'Jogo Teste '+n,arquivo:'Jogo Teste '+n+'.pkg',loja:'pkg',tipo:'jogo',console:'ps4',codigo:'CUSA9000'+n,link:MAG(n),tamanho:1000*n,formato:'pkg',...x});
const LISTAS=['estado','jogos','dlc','atualizacoes','ps2','ps1','psp','homebrew','emuladores','temas','roms','compactados'];

try{
  await ligar(antigo);
  const conta=async e=>{const r=await call('POST','/auth/register',{body:{email:e,password:'senha-de-teste-123'}});return {token:r.data.token,id:r.data.user.id}};
  const dono=await conta('dono@teste.invalid'),ana=await conta('ana@teste.invalid');adm=dono.id;await ligar(antigo);
  const parear=async()=>{const i=(await call('POST','/device/start',{body:{name:'PS4'}})).data;await call('POST','/device/approve',{token:ana.token,body:{code:i.code}});return (await call('GET','/device/poll?id='+encodeURIComponent(i.pollId))).data.token};
  const ps4=await parear();
  const itens=[item(1,{capa:'https://example.com/1.jpg'}),item(2,{tipo:'dlc'}),item(3,{tipo:'atualizacao',versao:'01.02'}),item(4,{console:'ps2'}),item(5,{loja:'roms',console:'snes',formato:'sfc',arquivo:'Jogo Teste 5.sfc',codigo:''}),
    item(6,{loja:'compactados',formato:'7z',arquivo:'Jogo Teste 6.7z'}),item(7,{grupo:'junto',grupoNome:'Jogo Teste Junto'}),item(8,{grupo:'junto',grupoNome:'Jogo Teste Junto',codigo:''}),item(9,{capa:'https://example.com/9.webp'})];
  let r=await call('PUT','/admin/catalog',{token:dono.token,body:{base:0,itens}});step('antigo: lista geral inventada publicada',r.status===200,r);
  r=await call('PUT','/saves/file?p='+encodeURIComponent('saves/snes/jogo-teste.srm')+'&mtime=1000',{token:ps4,raw:Buffer.from('save inventado')});step('antigo: save enviado pelo PS4',r.status===200,r);
  await call('POST','/messages/send',{token:ana.token,body:{to:dono.id,text:'oi, teste'}});

  const rotas=[['/health'],['/donations/config'],['/me',ana.token],['/me',ps4],['/devices',ana.token],['/profile',ana.token],['/users',ana.token],['/messages',ana.token],['/messages/with?id='+dono.id,ana.token],['/community/rules',ana.token],['/rooms',ana.token],
    ['/archive/session',ana.token],['/saves',ps4],['/saves?format=tsv',ps4],['/saves/file?p='+encodeURIComponent('saves/snes/jogo-teste.srm'),ps4],['/catalog'],['/admin/catalog/historico',dono.token],['/admin/catalog/historico',ana.token],['/mod/reports',dono.token],['/nada'],
    ...LISTAS.map(n=>['/catalog/ps4/'+n+'.json'])];
  const foto=async()=>{const o={};for(const [p,t] of rotas)o[p+(t===ps4?' (PS4)':t===dono.token?' (dono)':'')]=sem(await call('GET',p,{token:t}),VARIA);return o};
  const compara=(a,b)=>Object.keys(a).map(k=>{const d=falta(a[k],b[k]);return d&&k+d}).filter(Boolean);
  const antes=await foto(),usuarios=()=>sem(JSON.parse(fs.readFileSync(db,'utf8')).users,['lastSeen']),u0=usuarios();
  step('a foto tem conteúdo (lista, save, mensagem e grupo)',Object.keys(antes['/catalog/ps4/jogos.json'].data.DATA).length===4&&antes['/saves (PS4)'].data.files.length===1&&antes['/messages'].status===200,antes);

  await ligar(novo);
  const depois=await foto();let d=compara(antes,depois);
  step(`servidor novo na mesma pasta: ${rotas.length} respostas iguais às de antes`,!d.length,d);
  step('as sessões do PC e do PS4 continuam valendo',depois['/me (PS4)'].status===200&&depois['/me'].status===200);
  step('o banco de usuários não muda ao trocar de servidor',!falta(u0,usuarios()),falta(u0,usuarios()));

  // a conta usa o que é novo; quem tem app antigo não percebe
  r=await call('POST','/conta/catalogo',{token:ana.token,body:{base:0,mudancas:{'c:um':{t:1000,v:{title:'Jogo Segredo',type:'jogos',serial:'CUSA90099',files:[{name:'segredo.pkg',url:MAG(99),size:5}],_p:'pkg|jogo|ps4'}},['x:lume-oficial::teste-1']:{t:1000,v:{em:1}}}}});
  step('novo: a conta guarda a lista particular',r.status===200&&r.data.versao===1,r);
  const codigo=await call('POST','/device/start',{body:{name:'PS4'}});
  d=compara(antes,await foto());step('lista particular guardada: as respostas dos apps antigos não mudam',!d.length,d);
  step('a lista particular não vaza na lista geral',!JSON.stringify([await call('GET','/catalog'),...await Promise.all(LISTAS.map(n=>call('GET','/catalog/ps4/'+n+'.json')))]).includes('Segredo'));

  // ações dos apps antigos no servidor novo
  const ps4b=await parear();step('app antigo: vincular aparelho',codigo.status===200&&Boolean(ps4b)&&(await call('GET','/me',{token:ps4b})).status===200);
  step('app antigo: entrar com e-mail e senha',(await call('POST','/auth/login',{body:{email:'ana@teste.invalid',password:'senha-de-teste-123'}})).status===200);
  r=await call('PUT','/saves/file?p='+encodeURIComponent('saves/snes/jogo-teste.srm')+'&mtime=2000',{token:ps4,raw:Buffer.from('save 2')});step('app antigo: enviar save',r.status===200,r);
  r=await call('PUT','/admin/catalog',{token:dono.token,body:{base:1,itens:[...itens,item(10,{codigo:'CUSA90010'})]}});step('app antigo: publicar a lista geral',r.status===200&&r.data.versao===2,r);
  r=await call('POST','/admin/catalog/desfazer',{token:dono.token,body:{versao:1}});step('app antigo: desfazer a publicação',r.status===200,r);

  // se for preciso voltar atrás
  const n=await foto(),un=usuarios();await ligar(antigo);d=compara(await foto(),n);
  step('voltar ao servidor antigo: abre a mesma pasta e nada se perde',!d.length&&!falta(un,usuarios()),d);
  await ligar(novo);r=await call('GET','/conta/catalogo',{token:ana.token});
  step('e, de volta ao novo, a lista particular continua lá',r.data?.versao===1&&r.data.registros['c:um']?.v.title==='Jogo Segredo',r);
}catch(e){falhas++;console.error(e)}finally{await desligar();fs.rmSync(dir,{recursive:true,force:true})}
console.log(falhas?falhas+' falha(s)':'tudo certo');process.exit(falhas?1:0);
