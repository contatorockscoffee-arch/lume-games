// Teste do catálogo oficial (cloud/catalogo.js): servidor de verdade em porta aleatória, dados em pasta temporária,
// itens inventados (Jogo Teste, CUSA9xxxx, example.com, magnet 000…).
// Uso: node cloud/test-catalogo.mjs
import {portaLivre} from './test-porta.mjs';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-api-catalogo-'));
const PORT=await portaLivre();
const base='http://127.0.0.1:'+PORT;
let failures=0;
const step=(name,ok,detail)=>{if(!ok)failures++;console.log(ok?'OK   ':'FALHA',name,!ok&&detail!==undefined?JSON.stringify(detail).slice(0,400):'')};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let server=null;
async function startServer(extra={}){
  if(server){server.kill();await sleep(300)}
  server=spawn(process.execPath,[path.join(here,'server.js')],{env:{...process.env,PORT:String(PORT),LUME_DB:path.join(dir,'db.json'),LUME_SESSION_SECRET:'teste-catalogo',...extra},stdio:'ignore'});
  for(let i=0;i<50;i++){try{if((await fetch(base+'/health')).ok)return}catch{}await sleep(100)}
}
async function call(method,route,{token,body,raw,headers={}}={}){
  const r=await fetch(base+route,{method,headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{}),...headers},body:raw??(body?JSON.stringify(body):undefined)});
  const txt=await r.text();let data={};try{data=JSON.parse(txt)}catch{}
  return {status:r.status,data,headers:r.headers};
}
const MAG='magnet:?xt=urn:btih:'+'0'.repeat(40);
const item=(n,extra={})=>({id:'teste-'+n,nome:'Jogo Teste '+n,arquivo:'Jogo Teste '+n+'.pkg',loja:'pkg',tipo:'jogo',console:'ps4',codigo:'CUSA9999'+n,link:MAG+'&dn=Jogo%20Teste%20'+n+'.pkg',tamanho:1000*n,formato:'pkg',...extra});
const PNG=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3,4]);

try{
  // Dockerfile tem que copiar todo arquivo local que o server.js importa (senão o Railway sobe quebrado).
  const docker=fs.readFileSync(path.join(here,'Dockerfile'),'utf8');
  const locais=[...fs.readFileSync(path.join(here,'server.js'),'utf8').matchAll(/from\s+'\.\/([^']+)'/g)].map(m=>m[1]);
  step('Dockerfile copia server.js e '+(locais.join(', ')||'nada mais'),locais.every(f=>new RegExp('COPY[^\\n]*\\b'+f.replace('.','\\.')+'\\b').test(docker)),locais);

  await startServer();
  const reg=async email=>(await call('POST','/auth/register',{body:{email,password:'senha-de-teste-123'}})).data;
  const dono=await reg('dono@teste.invalid'),ana=await reg('ana@teste.invalid');
  const donoId=(await call('GET','/me',{token:dono.token})).data.user.id;
  await startServer({LUME_ADMIN_IDS:donoId});

  let r=await call('GET','/catalog');
  step('GET /catalog vazio: versão 0 e lista vazia',r.status===200&&r.data.versao===0&&Array.isArray(r.data.itens)&&r.data.itens.length===0,r.data);

  r=await call('PUT','/admin/catalog',{body:{base:0,itens:[item(1)]}});
  step('sem login: 401',r.status===401,r);
  r=await call('PUT','/admin/catalog',{token:ana.token,body:{base:0,itens:[item(1)]}});
  step('conta que não é dona: 403',r.status===403,r);
  r=await call('GET','/admin/catalog/historico',{token:ana.token});
  step('histórico também é só do dono',r.status===403,r);

  r=await call('PUT','/admin/catalog',{token:dono.token,body:{base:0,itens:[item(1),item(2,{loja:'compactados',formato:'7z',link:'https://example.com/Jogo%20Teste%202.7z',fonte:'link'}),item(3,{loja:'roms',console:'snes',tipo:'jogo',codigo:''})]}});
  step('dono publica: versão 1 com 3 itens',r.status===200&&r.data.versao===1&&r.data.total===3,r.data);

  r=await call('GET','/catalog');
  const etag=r.headers.get('etag');
  step('todo mundo lê o catálogo publicado (sem login), sem o id de quem publicou',r.status===200&&r.data.versao===1&&!('por' in r.data)&&r.data.itens.length===3&&r.data.itens[1].loja==='compactados',r.data);
  step('itens normalizados (código em maiúsculas, fonte deduzida)',r.data.itens[0].codigo==='CUSA99991'&&r.data.itens[0].arquivo==='Jogo Teste 1.pkg'&&r.data.itens[0].fonte==='torrent'&&r.data.itens[1].fonte==='link',r.data.itens);
  r=await call('GET','/catalog',{headers:{'if-none-match':etag}});
  step('ETag: sem mudança responde 304',r.status===304,r.status);
  const gz=await fetch(base+'/catalog',{headers:{'accept-encoding':'gzip'}});
  step('responde compactado com gzip quando o app pede',gz.headers.get('content-encoding')==='gzip'&&(await gz.json()).versao===1,gz.headers.get('content-encoding'));

  r=await call('PUT','/admin/catalog',{token:dono.token,body:{base:1,itens:[item(1,{link:'ftp://example.com/x.pkg'})]}});
  step('link que não é magnet/https: recusa e diz o item',r.status===400&&/item 1/.test(r.data.error),r.data);
  r=await call('PUT','/admin/catalog',{token:dono.token,body:{base:1,itens:[item(1,{link:'magnet:?dn=sem-btih'})]}});
  step('magnet sem btih: recusa',r.status===400,r.data);
  r=await call('PUT','/admin/catalog',{token:dono.token,body:{base:1,itens:[item(1),item(1)]}});
  step('id repetido: recusa',r.status===400&&/repetido/.test(r.data.error),r.data);
  r=await call('PUT','/admin/catalog',{token:dono.token,body:{base:1,itens:[item(1,{loja:'outra'})]}});
  step('loja desconhecida: recusa',r.status===400,r.data);
  r=await call('GET','/catalog');
  step('pedido recusado não muda nada',r.data.versao===1&&r.data.itens.length===3,r.data.versao);

  r=await call('PUT','/admin/catalog',{token:dono.token,body:{base:0,itens:[item(1)]}});
  step('base antiga (outra janela publicou): 409 com a versão atual',r.status===409&&r.data.versao===1,r.data);

  r=await call('PUT','/admin/catalog',{token:dono.token,body:{base:1,itens:[item(1),item(3,{loja:'roms',console:'snes'})]}});
  step('dono remove um item: versão 2',r.status===200&&r.data.versao===2&&r.data.total===2,r.data);
  r=await call('GET','/admin/catalog/historico',{token:dono.token});
  step('histórico guarda a versão 1',r.status===200&&r.data.versoes.some(v=>v.versao===1&&v.total===3),r.data);
  r=await call('POST','/admin/catalog/desfazer',{token:dono.token,body:{versao:1}});
  step('desfazer: a versão 1 volta como versão 3',r.status===200&&r.data.versao===3&&r.data.total===3,r.data);
  r=await call('POST','/admin/catalog/desfazer',{token:dono.token,body:{versao:99}});
  step('desfazer versão que não existe: 404',r.status===404,r.data);

  r=await call('PUT','/admin/catalog/capa?tipo=png',{token:dono.token,raw:PNG,headers:{'content-type':'image/png'}});
  step('dono envia capa png',r.status===200&&/^\/catalog\/capa\/[0-9a-f]{64}\.png$/.test(r.data.url),r.data);
  const capaUrl=r.data.url;
  const capa=await fetch(base+capaUrl);
  step('todo mundo baixa a capa',capa.status===200&&capa.headers.get('content-type')==='image/png'&&Buffer.from(await capa.arrayBuffer()).equals(PNG),capa.status);
  r=await call('PUT','/admin/catalog/capa?tipo=png',{token:dono.token,raw:Buffer.from('não sou imagem')});
  step('arquivo que não é imagem: recusa',r.status===400,r.data);
  r=await call('PUT','/admin/catalog/capa?tipo=png',{token:ana.token,raw:PNG});
  step('capa também é só do dono',r.status===403,r.data);
  r=await call('PUT','/admin/catalog',{token:dono.token,body:{base:3,itens:[item(1,{capa:capaUrl}),item(4,{capa:'https://example.com/capa.jpg'})]}});
  step('item usa capa enviada ou capa https',r.status===200&&r.data.versao===4,r.data);
  r=await call('PUT','/admin/catalog',{token:dono.token,body:{base:4,itens:[item(1,{capa:'javascript:alert(1)'})]}});
  step('capa com endereço estranho: recusa',r.status===400,r.data);

  await startServer({LUME_ADMIN_IDS:donoId});
  r=await call('GET','/catalog');
  step('depois de reiniciar o servidor o catálogo continua',r.data.versao===4&&r.data.itens.length===2&&r.data.itens[0].capa===capaUrl,r.data);

  // PS4: mesmo catálogo no formato que o app do PS4 lê, uma lista por tipo
  r=await call('PUT','/admin/catalog',{token:dono.token,body:{base:4,itens:[
    item(1,{capa:capaUrl,versao:'1.00'}),
    item(2,{tipo:'atualizacao',versao:'1.05'}),
    item(3,{tipo:'dlc'}),
    item(4,{console:'ps2',codigo:'SLUS99999'}),
    item(5,{loja:'roms',console:'snes',codigo:'',arquivo:'Rom Teste.sfc',link:'https://example.com/Rom%20Teste.sfc',fonte:'link',capa:'https://example.com/c.webp'}),
    item(6,{loja:'compactados',formato:'7z',arquivo:'Jogo Teste 6.7z'}),
    item(7,{tipo:'emulador',nome:'Emulador Teste'}),
    item(9,{loja:'roms',console:'Super Nintendo Entertainment System',codigo:'',arquivo:'Rom Teste 9.sfc',link:'https://example.com/9.sfc',fonte:'link'}),
    item(8,{loja:'compactados',formato:'rar',arquivo:'Jogo Teste 8.rar'}),
  ]}});
  step('dono publica a lista com todos os tipos',r.status===200&&r.data.versao===5,r.data);
  r=await call('GET','/catalog/ps4/estado.json');
  step('PS4: estado diz a versão e as listas',r.status===200&&r.data.versao===5&&r.data.listas.includes('roms')&&r.data.listas.includes('compactados'),r.data);
  const lista=async n=>(await call('GET','/catalog/ps4/'+n+'.json')).data;
  const jogos=await lista('jogos'),upd=await lista('atualizacoes'),dlc=await lista('dlc'),ps2=await lista('ps2'),roms=await lista('roms'),emu=await lista('emuladores');
  const um=(f,n)=>Object.values(f.DATA||{})[n||0]||{};
  step('PS4 jogos: só o jogo base de PS4, com código, versão e capa com endereço completo',Object.keys(jogos.DATA).length===1&&um(jogos).name==='Jogo Teste 1'&&um(jogos).title_id==='CUSA99991'&&um(jogos).version==='1.00'&&/^http:\/\/localhost:\d+\/catalog\/capa\/[0-9a-f]{64}\.png$/.test(um(jogos).cover_url||''),jogos);
  step('PS4 atualizações e DLC em listas separadas',Object.keys(upd.DATA).length===1&&um(upd).version==='1.05'&&Object.keys(dlc.DATA).length===1,{upd,dlc});
  step('PS4 PS2 em PKG na lista ps2',Object.keys(ps2.DATA).length===1&&um(ps2).title_id==='SLUS99999',ps2);
  step('PS4 ROMs com console e nome do arquivo (capa webp fica de fora: o PS4 não abre)',Object.keys(roms.DATA)[0]==='https://example.com/Rom%20Teste.sfc'&&um(roms).console==='snes'&&um(roms).file==='Rom Teste.sfc'&&!('cover_url' in um(roms)),roms);
  step('console escrito por extenso chega inteiro ao PS4',um(roms,1).console==='super nintendo entertainment system',um(roms,1));
  const comp=await lista('compactados');
  step('PS4 emuladores separados; compactado só na lista compactados',Object.keys(emu.DATA).length===1&&!JSON.stringify([jogos,upd,dlc,ps2,roms,emu]).includes('Jogo Teste 6'),emu);
  step('PS4 compactados: .7z com nome do arquivo e código; .rar fica de fora (o PS4 não abre)',Object.keys(comp.DATA).length===1&&um(comp).name==='Jogo Teste 6'&&um(comp).file==='Jogo Teste 6.7z'&&um(comp).title_id==='CUSA99996',comp);
  // compactado de PS4 gravado como ROM antes da regra: sai de ROMs sem publicar de novo, e a versão publicada não muda
  const arqAtual=path.join(dir,'catalogo','atual.json'),antes=fs.readFileSync(arqAtual,'utf8'),cru=JSON.parse(antes);
  const base0={...cru.itens[0],tipo:'jogo',loja:'roms',codigo:''};
  cru.itens=[{...base0,id:'v1',nome:'Jogo Teste V1',console:'sonyplaystation4',formato:'7z',arquivo:'Jogo Teste V1.7z',link:'https://example.com/V1.7z'},
    {...base0,id:'v2',nome:'Rom Teste V2',console:'snes',formato:'zip',arquivo:'Rom Teste V2.zip',link:'https://example.com/V2.zip'}];
  fs.writeFileSync(arqAtual,JSON.stringify(cru));await startServer({LUME_ADMIN_IDS:donoId});
  const nm=f=>Object.values(f.DATA).map(e=>e.name).join(),geral=(await call('GET','/catalog')).data;
  step('já publicado como ROM: compactado de PS4 vai para compactados; ROM de SNES fica em ROMs',nm(await lista('compactados'))==='Jogo Teste V1'&&nm(await lista('roms'))==='Rom Teste V2'&&geral.versao===5&&geral.itens[0].loja==='compactados'&&geral.itens[0].console==='ps4',geral);
  fs.writeFileSync(arqAtual,antes);await startServer({LUME_ADMIN_IDS:donoId});
  r=await call('GET','/catalog/ps4/nada.json');
  step('PS4: lista desconhecida 404',r.status===404,r.status);
  r=await call('PUT','/admin/catalog',{token:dono.token,body:{base:5,itens:[]}});
  const vazio=await lista('jogos');
  step('Loja zerada: PS4 recebe versão 6 com listas vazias',r.data.versao===6&&vazio.versao===6&&Object.keys(vazio.DATA).length===0,vazio);

  // 2.9.7: cards juntados pelo dono (grupo) e catálogo grande em gzip
  r=await call('PUT','/admin/catalog',{token:dono.token,body:{base:6,itens:[
    item(1,{grupo:'gteste1',grupoNome:'Card Teste'}),
    item(2,{codigo:'',grupo:'gteste1',grupoNome:'Card Teste'}),
    item(3,{grupo:'Inválido!'}),
  ]}});
  step('grupo com caracteres inválidos é recusado',r.status===400&&/grupo/.test(r.data.error||''),r.data);
  r=await call('PUT','/admin/catalog',{token:dono.token,body:{base:6,itens:[
    item(1,{grupo:'gteste1',grupoNome:'Card Teste'}),
    item(2,{codigo:'',grupo:'gteste1',grupoNome:'Card Teste'}),
    item(3),
  ]}});
  const pub=(await call('GET','/catalog')).data;
  const j2=await lista('jogos');
  const nomes=Object.values(j2.DATA).map(e=>e.name+'|'+(e.title_id||''));
  step('card juntado: servidor guarda grupo e nome; PS4 recebe o mesmo nome e o mesmo código no grupo',r.status===200&&pub.itens[0].grupo==='gteste1'&&pub.itens[1].grupoNome==='Card Teste'&&!('grupo' in pub.itens[2])
    &&nomes.filter(n=>n==='Card Teste|CUSA99991').length===2&&nomes.includes('Jogo Teste 3|CUSA99993'),{pub:pub.itens,nomes});
  const N=60000;
  const muitos=Array.from({length:N},(_,i)=>item(i+10,{link:MAG.slice(0,-12)+String(i).padStart(12,'0')+'&dn=Jogo%20Teste%20'+i+'.pkg',capa:'https://example.com/capas/CUSA'+String(i).padStart(5,'0')+'.jpg'}));
  const gzMuitos=zlib.gzipSync(Buffer.from(JSON.stringify({base:7,itens:muitos})));
  r=await call('PUT','/admin/catalog',{token:dono.token,raw:gzMuitos,headers:{"content-type":"application/json","content-encoding":"gzip"}});
  const grande=(await call('GET','/catalog')).data;
  step(N+' links em gzip ('+Math.round(gzMuitos.length/1048576)+' MB comprimido): publica inteiro, sem cortar',r.status===200&&r.data.total===N&&grande.itens.length===N,{status:r.status,data:r.data});
  r=await call('PUT','/admin/catalog',{token:dono.token,raw:Buffer.from('nao e gzip'),headers:{'content-type':'application/json','content-encoding':'gzip'}});
  step('gzip quebrado: 400',r.status===400,r);
}catch(e){failures++;console.log('FALHA',e.stack)}
finally{server?.kill();await sleep(200);fs.rmSync(dir,{recursive:true,force:true})}
console.log(failures?`${failures} falha(s)`:'test-catalogo: ok');
process.exit(failures?1:0);
