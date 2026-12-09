// Catálogo da conta (cloud/conta-catalogo.js): servidor de verdade em porta aleatória, pasta temporária, dados inventados.
// Uso: node cloud/test-conta-catalogo.mjs
import {portaLivre} from './test-porta.mjs';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-api-conta-'));
const PORT=await portaLivre(),base='http://127.0.0.1:'+PORT;
let falhas=0,server=null,registro='';
const step=(nome,ok,detalhe)=>{if(!ok)falhas++;console.log(ok?'OK   ':'FALHA',nome,!ok&&detalhe!==undefined?JSON.stringify(detalhe)?.slice(0,500):'')};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let env={};
async function ligar(extra){
  if(extra)env=extra;
  if(server){const fim=new Promise(r=>server.once('exit',r));server.kill();await fim}
  server=spawn(process.execPath,[path.join(here,'server.js')],{env:{...process.env,PORT:String(PORT),LUME_DB:path.join(dir,'db.json'),LUME_SESSION_SECRET:'teste-conta',...env},stdio:['ignore','pipe','pipe']});
  server.stdout.on('data',d=>registro+=d);server.stderr.on('data',d=>registro+=d);
  for(let i=0;i<80;i++){try{if((await fetch(base+'/health')).ok)return}catch{}await sleep(100)}
}
async function call(metodo,rota,{token,body,raw,headers={}}={}){
  const r=await fetch(base+rota,{method:metodo,headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{}),...headers},body:raw??(body?JSON.stringify(body):undefined)});
  const txt=await r.text();let data={};try{data=JSON.parse(txt)}catch{}
  return {status:r.status,data,headers:r.headers,txt};
}
const MAG='magnet:?xt=urn:btih:'+'0'.repeat(40);
const card=(n,extra={})=>({title:'Jogo Segredo '+n,type:'jogos',serial:'CUSA9'+String(n).padStart(4,'0'),cover:'https://example.com/'+n+'.jpg',files:[{name:'segredo'+n+'.pkg',url:MAG+'&dn=segredo'+n+'.pkg',size:10*n}],_p:'pkg|jogo|ps4',...extra});
const rec=(v,t=1000)=>({t,v});
const JPG=Buffer.from([0xff,0xd8,0xff,0xe0,1,2,3,4]);
async function aparelho(token,nome){
  const i=(await call('POST','/device/start',{body:{name:nome}})).data;
  await call('POST','/device/approve',{token,body:{code:i.code}});
  return (await call('GET','/device/poll?id='+encodeURIComponent(i.pollId))).data.token;
}

try{
  await ligar();
  const reg=async e=>(await call('POST','/auth/register',{body:{email:e,password:'senha-de-teste-123'}})).data.token;
  const ana=await reg('ana@teste.invalid'),bia=await reg('bia@teste.invalid');
  const anaId=(await call('GET','/me',{token:ana})).data.user.id;
  let r;

  for(const [m,p] of [['GET','/conta/catalogo'],['POST','/conta/catalogo'],['GET','/conta/ps4/estado.json'],['GET','/conta/ps4/jogos.json'],['GET','/conta/catalogo/resumo'],['GET','/conta/catalogo/copias'],['GET','/conta/catalogo/aparelhos'],['GET','/conta/capa/'+'0'.repeat(64)+'.jpg']])
    {r=await call(m,p);if(r.status!==401)break}
  step('sem login nada da conta responde',r.status===401,r);
  r=await call('GET','/conta/ps4/estado.json',{token:ana});
  step('conta sem lista e nada publicado: versão 0 (o aparelho fica com as listas de antes)',r.status===200&&r.data.versao===0&&r.data.conta===anaId,r.data);

  r=await call('POST','/conta/catalogo',{token:ana,body:{base:0,mudancas:{'c:um':rec(card(1)),'c:dois':rec(card(2))}}});
  step('primeiro envio vira a versão 1',r.status===200&&r.data.versao===1,r.data);
  r=await call('POST','/conta/catalogo',{token:ana,body:{base:0,mudancas:{'c:tres':rec(card(3))}}});
  step('base antiga: 409 com a versão atual e nada muda',r.status===409&&r.data.versao===1,r.data);
  const z=zlib.gzipSync(JSON.stringify({base:1,mudancas:{'c:um':rec(card(1,{title:'Jogo Segredo Novo'}),2000),'f:store:um':rec({title:'x'}),'x:dois':rec({em:1})}}));
  r=await call('POST','/conta/catalogo',{token:ana,raw:z,headers:{'content-encoding':'gzip'}});
  step('envio em gzip',r.status===200&&r.data.versao===2,r.data);
  r=await call('GET','/conta/catalogo?desde=1',{token:ana});
  step('"desde" traz só o que mudou',!r.data.completo&&Object.keys(r.data.registros).sort().join()==='c:um,f:store:um,x:dois'&&r.data.versao===2,r.data);
  r=await call('GET','/conta/catalogo',{token:ana});
  step('sem "desde" traz tudo; resposta particular',r.data.completo&&Object.keys(r.data.registros).length===4&&/private/.test(r.headers.get('cache-control')),r.data);
  const etag=r.headers.get('etag');
  step('ETag: igual responde 304',(await call('GET','/conta/catalogo',{token:ana,headers:{'if-none-match':etag}})).status===304);
  const gz=await fetch(base+'/conta/catalogo',{headers:{authorization:'Bearer '+ana,'accept-encoding':'gzip'}});
  step('resposta em gzip',gz.headers.get('content-encoding')==='gzip'&&(await gz.json()).versao===2);

  const ao=await Promise.all(Array.from({length:8},(_,i)=>call('POST','/conta/catalogo',{token:ana,body:{base:2,mudancas:{['c:ao'+i]:rec(card(10+i))}}})));
  step('8 envios ao mesmo tempo: um entra, os outros recebem 409',ao.filter(x=>x.status===200).length===1&&ao.filter(x=>x.status===409).length===7,ao.map(x=>x.status));
  r=await call('POST','/conta/catalogo',{token:ana,body:{base:3,mudancas:{'c:futuro':rec(card(30),Date.now()+9e9)}}});
  const fut=(await call('GET','/conta/catalogo?desde=3',{token:ana})).data.registros['c:futuro'];
  step('relógio adiantado é trazido para a hora do servidor',fut.t<=Date.now()+1000,fut);
  for(const [nome,m] of [['chave estranha',{'z:a':rec({})}],['valor que não é objeto',{'c:a':{t:1,v:'x'}}],['capa javascript',{'k:a':rec({capa:'javascript:1'})}],['capa de outra rota',{'k:a':rec({capa:'/conta/capa/../../db.json'})}]])
    {r=await call('POST','/conta/catalogo',{token:ana,body:{base:4,mudancas:m}});step('recusa '+nome+' sem mudar nada',r.status===400&&(await call('GET','/conta/catalogo?desde=4',{token:ana})).data.versao===4,r.data)}
  r=await call('POST','/conta/catalogo',{token:ana,raw:'{"base":4,"mudancas":{"c:a": Jogo Segredo',headers:{'content-type':'application/json'}});
  step('erro não repete o conteúdo enviado',r.status===400&&!/Segredo/.test(r.txt),r.txt);

  // capas escolhidas
  r=await call('PUT','/conta/capa',{token:ana,raw:JPG});
  const capa=r.data.capa;
  step('capa escolhida é guardada na conta',r.status===200&&/^\/conta\/capa\/[0-9a-f]{64}\.jpg$/.test(capa),r.data);
  step('a própria conta baixa a capa',Buffer.from(await (await fetch(base+capa,{headers:{authorization:'Bearer '+ana}})).arrayBuffer()).equals(JPG));
  step('recusa capa que não é JPG/PNG',(await call('PUT','/conta/capa',{token:ana,raw:Buffer.from('RIFF----WEBP')})).status===400);

  // conversão
  r=await call('POST','/conta/catalogo',{token:ana,body:{base:4,mudancas:{
    'k:um':rec({capa}),
    'c:rar':rec(card(40,{title:'Jogo Segredo Rar',files:[{name:'a.rar',url:'https://example.com/a.rar',size:1}],_p:'compactados|jogo|ps4'})),
    'c:zip':rec(card(41,{title:'Jogo Segredo Zip',files:[{name:'a.zip',url:'https://example.com/a.zip',size:1}]})),
    'c:rep':rec(card(42,{title:'Jogo Segredo Repetido',files:[{name:'segredo1.pkg',url:card(1).files[0].url,size:1}]})),
    'c:rom':rec(card(43,{title:'Rom Segredo',serial:'',files:[{name:'r.sfc',url:'https://example.com/r.sfc',size:1},{name:'foto.jpg',url:'https://example.com/foto.jpg',size:1}],cover:'https://example.com/c.webp',_p:'roms|jogo|snes'})),
    'c:ftp':rec(card(44,{title:'Jogo Segredo Ftp',files:[{name:'f.pkg',url:'ftp://example.com/f.pkg',size:1}]})),
    'c:arq-teste':rec(card(45,{title:'Jogo Segredo Archive',files:[{name:'pasta/a b.pkg',size:7}]})),
    'c:filme':rec(card(46,{title:'Filme Segredo',type:'filmes'})),
  }}});
  const lista=async(n,t=ana)=>(await call('GET','/conta/ps4/'+n+'.json',{token:t})).data;
  const jogos=await lista('jogos'),comp=await lista('compactados'),roms=await lista('roms');
  const nomes=l=>Object.values(l.DATA).map(e=>e.name);
  step('PS4: edição chega, removido some, capa escolhida vai marcada',nomes(jogos).includes('Jogo Segredo Novo')&&!nomes(jogos).includes('Jogo Segredo 2')&&jogos.DATA[card(1).files[0].url].cover_own==='1'&&jogos.DATA[card(1).files[0].url].cover_url.endsWith(capa),jogos);
  step('PS4: arquivo do Archive sem link ganha o endereço',Boolean(jogos.DATA['https://archive.org/download/arq-teste/pasta/a%20b.pkg']),Object.keys(jogos.DATA));
  step('PS4: .zip vai em compactados; ROM com console; lista fechada com a mesma marca',nomes(comp).join()==='Jogo Segredo Zip'&&Object.values(roms.DATA)[0].console==='snes'&&jogos.marca===roms.marca&&jogos.fim===jogos.marca&&jogos.conta===anaId,{comp,roms});
  r=(await call('GET','/conta/catalogo/resumo',{token:ana})).data;
  const mot=(l,c)=>l.motivos.find(m=>m.codigo===c);
  step('resumo do PS4 diz o que não foi e por quê',mot(r.ps4,'compactado')?.exemplos.join()==='Jogo Segredo Rar'&&mot(r.ps4,'repetido')?.exemplos.join()==='Jogo Segredo Repetido'&&mot(r.ps4,'link')?.total===1&&mot(r.ps4,'filme')?.total===1&&mot(r.ps4,'formato')?.total===1&&r.semCapa===1,r);
  step('nada some calado: enviados + motivos = todos os arquivos visíveis (3 cards de antes + 8 arquivos novos)',r.ps4.enviados+r.ps4.motivos.reduce((n,m)=>n+m.total,0)===3+8,r.ps4);
  step('resumo do Bartop: só ROMs, e diz isso',r.bartop.enviados===1&&/só as ROMs/.test(mot(r.bartop,'bartop')?.texto||''),r.bartop);

  // aparelhos
  const ps4=await aparelho(ana,'PS4 Teste'),est=(await call('GET','/conta/ps4/estado.json',{token:ps4})).data;
  let ap=(await call('GET','/conta/catalogo/aparelhos',{token:ana})).data;
  step('aparelho ligado que ainda não recebeu',ap.aparelhos.length===1&&ap.aparelhos[0].recebeu===null&&!ap.aparelhos[0].emDia,ap);
  await call('POST','/conta/catalogo/recebido',{token:ps4,body:{marca:est.marca,versao:est.versao,itens:5,tipo:'ps4',pulados:[{motivo:'switch',total:2}]}});
  await call('POST','/conta/catalogo/recebido',{token:ana,body:{aparelho:'pc-teste-0001',lista:(await call('GET','/conta/catalogo',{token:ana})).data.lista,nome:'PC Teste',versao:5}});
  ap=(await call('GET','/conta/catalogo/aparelhos',{token:ana})).data.aparelhos;
  step('cada aparelho mostra a versão recebida e o que pulou',ap.length===2&&ap.every(a=>a.emDia)&&ap[0].recebeu.pulados[0].total===2,ap);
  await call('POST','/conta/catalogo',{token:ana,body:{base:5,mudancas:{'c:mais':rec(card(50))}}});
  ap=(await call('GET','/conta/catalogo/aparelhos',{token:ana})).data.aparelhos;
  step('mudou a lista: nenhum está em dia',ap.every(a=>!a.emDia),ap);

  // histórico
  await call('POST','/conta/catalogo',{token:ana,body:{base:6,mudancas:{},substituidas:[{k:'c:um',t:1,v:card(1)}]}});
  r=(await call('GET','/conta/catalogo/substituidas',{token:ana})).data.substituidas;
  step('edição que perdeu o choque fica no histórico',r.length===1&&r[0].k==='c:um'&&r[0].v.title==='Jogo Segredo 1',r);
  r=(await call('GET','/conta/catalogo/copias',{token:ana})).data.copias;
  step('cópias anteriores guardadas',r.length>=4&&r[0].versao===5,r);
  r=await call('POST','/conta/catalogo/voltar',{token:ana,body:{versao:5}});
  const volta=(await call('GET','/conta/catalogo?desde=6',{token:ana})).data;
  step('voltar a uma cópia vira versão nova e chega como mudança',r.data.versao===7&&volta.registros['c:mais']?.v===null&&Object.keys(volta.registros).length===1,volta);

  // outra conta
  const ps4b=await aparelho(bia,'PS4 da Bia');
  for(const t of [bia,ps4b]){
    const tudo=await Promise.all(['/conta/catalogo','/conta/ps4/estado.json','/conta/ps4/jogos.json','/conta/ps4/roms.json','/conta/catalogo/resumo','/conta/catalogo/copias','/conta/catalogo/aparelhos','/conta/catalogo/substituidas',capa].map(p=>call('GET',p,{token:t})));
    step('a outra conta não vê nada',!tudo.some(x=>/Segredo|segredo/.test(x.txt)||x.txt.includes(anaId))&&tudo.at(-1).status===404,tudo.map(x=>x.status));
  }
  const pub=await Promise.all(['/catalog','/catalog/ps4/estado.json','/catalog/ps4/jogos.json','/catalog/ps4/roms.json'].map(p=>call('GET',p)));
  step('rotas públicas não mudam nem mostram lista particular',!pub.some(x=>/egredo/.test(x.txt))&&pub[0].data.versao===0&&pub[1].data.versao===0&&Object.keys(pub[1].data).join()==='versao,listas',pub.map(x=>x.data));

  // catálogo geral + conta
  await ligar({LUME_ADMIN_IDS:anaId});
  const it=(n,e={})=>({id:'geral-'+n,nome:'Jogo Geral '+n,arquivo:'g'+n+'.pkg',loja:'pkg',tipo:'jogo',console:'ps4',codigo:'CUSA8000'+n,link:MAG+'&dn=g'+n,tamanho:1,formato:'pkg',...e});
  await call('PUT','/admin/catalog',{token:ana,body:{base:0,itens:[it(1,{grupo:'g1',grupoNome:'Card Geral'}),it(2,{grupo:'g1',grupoNome:'Card Geral'}),it(3),it(4)]}});
  r=await lista('jogos',ps4b);
  step('conta sem lista própria recebe o catálogo geral',nomes(r).length===4&&r.versao>0,r);
  const cg=Object.values(r.DATA).filter(e=>e.name==='Card Geral');
  step('card juntado com códigos diferentes vai com o mesmo grupo e cada um com o seu código',cg.length===2&&cg.every(e=>e.group==='g1')&&new Set(cg.map(e=>e.title_id)).size===2,cg);
  await call('POST','/conta/catalogo',{token:ana,body:{base:7,mudancas:{'l:geral-3':rec({...it(3),nome:'Jogo Geral Editado'}),'l:geral-4':rec({fora:1}),'l:novo':rec({...it(5),nome:'Jogo Rascunho'}),'x:lume-oficial::g-g1':rec({em:1}),'k:lume-oficial::geral-3':rec({capa})}}});
  r=nomes(await lista('jogos'));
  step('rascunho, remoção e capa do dono valem nos aparelhos dele antes de publicar',r.includes('Jogo Geral Editado')&&r.includes('Jogo Rascunho')&&!r.includes('Jogo Geral 4')&&!r.includes('Card Geral')&&r.includes('Jogo Segredo Novo'),r);
  r=nomes(await lista('jogos',ps4b));
  step('… e não aparecem para os outros',r.includes('Jogo Geral 4')&&!r.includes('Jogo Rascunho'),r);

  r=await call('POST','/conta/catalogo',{token:bia,body:{base:0,mudancas:{'k:x':rec({capa:'/catalog/capa/'+'a'.repeat(64)+'.webp'})}}});const ruim=await call('POST','/conta/catalogo',{token:bia,body:{base:1,mudancas:{'k:x':rec({capa:'/catalog/capa/../../x.png'})}}});
  step('capa enviada para o catálogo geral pode ser a escolhida; outro caminho não',r.status===200&&ruim.status===400,[r.data,ruim.status]);

  // reinício, arquivo pela metade e estrago no disco
  const contas=path.join(dir,'catalogo','contas');
  fs.writeFileSync(path.join(contas,fs.readdirSync(contas)[0],'atual.json.gz.0000.tmp'),'pela metade');
  await ligar();
  r=(await call('GET','/conta/catalogo',{token:ana})).data;
  step('depois de reiniciar (com gravação pela metade no disco) a lista continua',r.versao===8&&r.registros['c:um'].v.title==='Jogo Segredo Novo',r.versao);
  const pastaAna=fs.readdirSync(contas).map(n=>path.join(contas,n)).find(p=>fs.existsSync(path.join(p,'atual.json.gz'))&&zlib.gunzipSync(fs.readFileSync(path.join(p,'atual.json.gz'))).includes('Jogo Segredo Novo'));
  const bom=fs.readFileSync(path.join(pastaAna,'atual.json.gz'));
  fs.writeFileSync(path.join(pastaAna,'atual.json.gz'),bom.subarray(0,50));await ligar();
  r=await call('GET','/conta/catalogo',{token:ana});const g=await call('POST','/conta/catalogo',{token:ana,body:{base:0,mudancas:{'c:a':rec(card(1))}}});
  step('arquivo ilegível vira erro, nunca lista vazia',r.status===503&&g.status===503&&fs.statSync(path.join(pastaAna,'atual.json.gz')).size===50,[r.status,g.status]);
  fs.writeFileSync(path.join(pastaAna,'atual.json.gz'),bom);

  // tamanho
  const muitos={};for(let i=0;i<15000;i++)muitos['c:grande-'+i]=rec(card(i,{files:[{name:'g'+i+'.pkg',url:MAG+'&dn=grande'+i+'&tr='+'x'.repeat(300),size:i}]}));
  r=await call('POST','/conta/catalogo',{token:bia,raw:zlib.gzipSync(JSON.stringify({base:1,mudancas:muitos})),headers:{'content-encoding':'gzip'}});
  step('15.000 cards de uma vez',r.status===200&&Object.keys((await lista('jogos',bia)).DATA).length===15004,r.data);
  r=await call('POST','/conta/catalogo',{token:bia,body:{base:2,mudancas:{'c:a':rec({title:'x'.repeat(600*1024)})}}});
  step('item grande demais: 413',r.status===413,r.status);
  step('registro do servidor não tem título, link, e-mail nem id',!/egredo|example|btih|teste\.invalid/.test(registro)&&!registro.includes(anaId),registro);
}catch(e){falhas++;console.error(e)}
finally{server?.kill();await sleep(200);fs.rmSync(dir,{recursive:true,force:true})}
console.log(falhas?'test-conta-catalogo: '+falhas+' falha(s)':'test-conta-catalogo: ok');
process.exit(falhas?1:0);
