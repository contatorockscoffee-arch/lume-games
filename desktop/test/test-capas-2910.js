// 2.9.10: capa baixada uma vez fica (capas-guardadas.js) e a capa do catálogo entra no pacote dos três apps
// (owner-covers.js, capasDoCatalogo). Endereços, nomes e imagens inventados; nada vai para a internet.
const assert=require('assert');
const fs=require('fs');
const os=require('os');
const path=require('path');
const {pathToFileURL}=require('url');
const K=require('../app/capas-chave.js');
const {createCapasGuardadas}=require('../capas-guardadas');
const {createOwnerCovers}=require('../owner-covers');

const T=fs.mkdtempSync(path.join(os.tmpdir(),'lume-capas-'));
const png=t=>Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.from(t)]);
const webp=t=>Buffer.concat([Buffer.from('RIFF0000WEBP'),Buffer.from(t)]);
const A='https://exemplo.test/a.png',SUMIU='https://exemplo.test/sumiu.png',CAIU='https://exemplo.test/caiu.png',HTML='https://exemplo.test/pagina',W='https://exemplo.test/w.webp',SO='https://exemplo.test/so-no-catalogo.png';
let pedidos=[],internet=true;
const site={[A]:png('capa A'),[HTML]:Buffer.from('<html>'),[W]:webp('capa W'),[SO]:png('capa só do catálogo')};
async function rede(u){
  pedidos.push(u);
  if(!internet||u===CAIU&&!site[CAIU])throw new Error('sem internet');
  return site[u]?new Response(site[u]):new Response('',{status:404});
}

(async()=>{
  // ---------- chave pelo endereço
  assert.match(K.url(A),/^url\/[0-9a-f]{16}$/);
  assert.notStrictEqual(K.url(A),K.url(SO));
  assert.strictEqual(K.url('https://um.test/catalog/capa/ab.png'),K.url('https://outro.test/catalog/capa/ab.png'),'capa enviada ao servidor não depende do endereço dele');
  assert.strictEqual(K.url('data:image/png;base64,AA'),'');assert.strictEqual(K.url(''),'');

  // ---------- PC: baixa uma vez e fica
  let hora=Date.now(),doPacote={};
  const {createCapasFalhas}=require('../capas-falhas');let falhas=null;
  const abre=()=>{falhas?.gravar();falhas=createCapasFalhas({arquivo:()=>path.join(T,'capas-falhas.json'),agora:()=>hora});return createCapasGuardadas({falhas,pasta:()=>path.join(T,'capas'),fetchImpl:rede,pacote:k=>doPacote[k]||'',agora:()=>hora})};
  let app=abre();
  const [x,y]=await Promise.all([app.pega(A),app.pega(A)]);
  assert.ok(x.equals(site[A])&&y.equals(site[A]));assert.deepStrictEqual(pedidos,[A],'dois cards com a mesma capa: um download');
  for(let i=0;i<3;i++){app=abre();assert.ok((await app.pega(A)).equals(site[A]))}
  assert.deepStrictEqual(pedidos,[A],'reabrir o app não baixa de novo');
  internet=false;hora+=400*864e5;app=abre();assert.ok((await app.pega(A)).equals(site[A]),'um ano depois e sem internet, a capa continua');
  internet=true;hora=Date.now();

  // a que não existe (ou não é imagem) só é pedida de novo depois de 7 dias, mesmo reabrindo
  pedidos=[];for(const u of [SUMIU,HTML])for(let i=0;i<3;i++){app=abre();assert.strictEqual(await app.pega(u),null)}
  assert.deepStrictEqual(pedidos,[SUMIU,HTML]);
  hora+=8*864e5;site[SUMIU]=png('voltou');assert.ok(await abre().pega(SUMIU));
  hora=Date.now();assert.ok(await abre().pega(SUMIU),'depois que voltou, fica guardada');
  // internet caiu: não marca como inexistente; tenta de novo em 10 minutos
  pedidos=[];app=abre();assert.strictEqual(await app.pega(CAIU),null);assert.strictEqual(await app.pega(CAIU),null);assert.strictEqual(pedidos.length,1);
  site[CAIU]=png('chegou');hora+=11*60*1000;assert.ok(await app.pega(CAIU));
  // o pacote do app vem antes da internet
  pedidos=[];const f=path.join(T,'pacote.jpg');fs.writeFileSync(f,png('do pacote'));doPacote={[K.url(SO)]:pathToFileURL(f).href};
  assert.ok((await abre().pega(SO)).equals(png('do pacote')));assert.deepStrictEqual(pedidos,[]);
  // ---------- a capa é do jogo: outra lista, outro endereço, mesmo jogo
  const OUTRO='https://outra-lista.test/mesmo-jogo.png',DONO='https://servidor.test/catalog/capa/'+'a'.repeat(64)+'.png';site[OUTRO]=png('de outra lista');site[DONO]=png('trocada na Administração');
  doPacote={'ps4/CUSA90001':pathToFileURL(f).href};pedidos=[];
  assert.ok((await abre().pega(OUTRO,'ps4/CUSA90001')).equals(png('do pacote')),'o pacote vem antes da capa da lista');assert.deepStrictEqual(pedidos,[]);
  assert.ok((await abre().pega(A,'ps4/CUSA90002')).equals(site[A]));assert.ok((await abre().pega(OUTRO,'ps4/CUSA90002')).equals(site[A]),'mesmo jogo em outra lista: usa a já guardada');
  assert.deepStrictEqual(pedidos,[],'nenhum pedido na segunda abertura, nem com outra lista');
  doPacote={};for(const k of ['ps4/CUSA90002',''])assert.ok(await abre().pega(A,k));assert.deepStrictEqual(pedidos,[],'app atualizado com pacote menor: o que está no PC continua');
  doPacote={'ps4/CUSA90001':pathToFileURL(f).href};assert.ok((await abre().pega(DONO,'ps4/CUSA90001')).equals(site[DONO]),'a que o dono trocou na Administração vence o pacote');
  assert.ok((await abre().responde({url:'lume-capa://c/?k=ps4%2FCUSA90001&u='+encodeURIComponent(OUTRO)})).status===200);pedidos=[];doPacote={};
  // resposta para a tela
  const r=await app.responde({url:'lume-capa://c/?u='+encodeURIComponent(A)});assert.strictEqual(r.headers.get('content-type'),'image/png');
  assert.strictEqual((await app.responde({url:'lume-capa://c/?u='+encodeURIComponent('file:///c:/segredo.png')})).status,404);
  assert.strictEqual((await app.responde({url:'lume-capa://c/'})).status,404);

  // ---------- pacote: a capa do catálogo entra, achada pelo endereço
  const img=b=>({isEmpty:()=>!b.subarray(0,4).equals(Buffer.from('89504e47','hex')),getSize:()=>({width:240,height:320}),crop(){return this},resize(){return this},toJPEG:q=>Buffer.concat([Buffer.from('ffd8ff','hex'),Buffer.from(q+':'),b])});
  process.env.LUME_CAPAS_CI='1';process.env.LUME_OWNER_PASTA=path.join(T,'banco');
  const dono=()=>createOwnerCovers({app:{getPath:()=>T,isPackaged:false},ipcMain:{handle(){}},nativeImage:{createFromBuffer:img},libraryRoot:()=>T,appRoot:T,fetchImpl:rede,converter:async b=>png('convertida '+b.length)});
  let d=dono(),db=await d.load();
  const id=await d.storeImage(png('achada pelo nome'));
  db.itens['rom/snes/zeta']={id,estado:'auto',origem:'libretro',fonte:'x'};
  db.itens['rom/snes/beta']={estado:'gerada',origem:'gerada'};
  db.itens['rom/snes/minha']={estado:'gerada',origem:'gerada',manual:true};
  const lista=[{url:A,chave:'rom/snes/zeta'},{url:SO,chave:'rom/snes/beta',nome:'Beta Teste'},{url:W,chave:'rom/snes/minha'},{url:SO},{url:'https://exemplo.test/nada.png'},{url:''}];
  pedidos=[];let res=await d.capasDoCatalogo(lista);
  assert.deepStrictEqual({...res},{total:4,guardadas:3,falhas:1,canceled:false});
  assert.ok(!pedidos.includes(A),'item que já tem imagem no banco não baixa outra');
  assert.strictEqual(db.itens[K.url(A)].id,id);
  assert.strictEqual(db.itens['rom/snes/beta'].id,db.itens[K.url(SO)].id,'o item sem capa passa a usar a do catálogo');
  assert.ok(db.itens[K.url(W)].id,'webp é convertida');assert.ok(!db.itens['rom/snes/minha'].id,'a escolha manual não muda');
  d=dono();pedidos=[];await d.capasDoCatalogo(lista);assert.deepStrictEqual(pedidos,['https://exemplo.test/nada.png'],'a rodada seguinte só tenta o que falta');

  // o dono trocou a capa na Administração: o endereço novo mostra a imagem nova, e o jogo passa a usá-la no pacote
  pedidos=[];await d.capasDoCatalogo([{url:DONO,chave:'rom/snes/zeta',nome:'Zeta Teste'}]);db=await d.load();
  assert.deepStrictEqual(pedidos,[DONO]);assert.notStrictEqual(db.itens[K.url(DONO)].id,id);assert.strictEqual(db.itens['rom/snes/zeta'].id,db.itens[K.url(DONO)].id);assert.strictEqual(db.itens['rom/snes/zeta'].dono,true);
  pedidos=[];await d.capasDoCatalogo([{url:DONO,chave:'rom/snes/zeta'}]);assert.deepStrictEqual(pedidos,[]);

  const pak=path.join(T,'capas.pak');await d.exportar({alvo:'ps4',saida:pak});
  const b=fs.readFileSync(pak),n=b.readUInt32LE(4),hs=[];for(let i=0;i<n;i++)hs.push(b.readBigUInt64LE(16+i*16));
  for(const u of [A,SO,W])assert.ok(hs.includes(K.fnv1a64(K.url(u))),'PS4 e Bartop acham pelo endereço');
  await d.exportar({alvo:'desktop',saida:path.join(T,'desk')});
  const idx=JSON.parse(fs.readFileSync(path.join(T,'desk','indice.json'),'utf8'));
  assert.ok(idx.capas[K.url(SO)]);assert.ok(!JSON.stringify(idx).includes('exemplo.test'),'o pacote não leva os endereços do catálogo');

  // ---------- cópia grande para a estante: até 360x480, nunca ampliada, e só da mesma imagem
  const lado=b=>{const m=/(\d+)x(\d+)/.exec(b.toString('latin1'));return m?{width:+m[1],height:+m[2]}:{width:240,height:320}};
  const img2=(b,s=lado(b))=>({isEmpty:()=>!/^(89504e47|ffd8ff)/.test(b.subarray(0,4).toString('hex')),getSize:()=>s,crop(){return this},resize:r=>img2(b,{width:r.width,height:r.height}),toJPEG:()=>Buffer.concat([Buffer.from('ffd8ff','hex'),Buffer.from(s.width+'x'+s.height)])});
  process.env.LUME_OWNER_PASTA=path.join(T,'banco2');const site2={'https://exemplo.test/igual.png':png('900x1200 igual'),'https://exemplo.test/mudou.png':png('900x1200 outra imagem')};let vezes=0;
  const d2=()=>createOwnerCovers({app:{getPath:()=>T,isPackaged:false},ipcMain:{handle(){}},nativeImage:{createFromBuffer:b=>img2(b)},libraryRoot:()=>T,appRoot:T,fetchImpl:async u=>{vezes++;return site2[u]?new Response(site2[u]):new Response('',{status:404})}});
  let e2=d2(),b2=await e2.load();const g2=i=>{try{return fs.readFileSync(path.join(T,'banco2','grande',i+'.jpg')).subarray(3).toString()}catch{return ''}};
  const alta=await e2.storeImage(png('900x1200 alta')),media=await e2.storeImage(png('300x400 media')),mini=await e2.storeImage(png('100x133 mini')),deitada=await e2.storeImage(png('800x400 deitada'));
  assert.deepStrictEqual([alta,media,mini,deitada].map(g2),['360x480','300x400','','300x400']);
  const igual=await e2.storeImage(site2['https://exemplo.test/igual.png']),mudou=await e2.storeImage(png('900x1200 como era'));
  fs.rmSync(path.join(T,'banco2','grande'),{recursive:true});fs.rmSync(path.join(T,'banco2','orig'),{recursive:true});      // o banco publicado antes das grandes
  b2.itens['ps4/CUSA90001']={id:igual,estado:'auto',fonte:'https://exemplo.test/igual.png'};b2.itens['ps4/CUSA90002']={id:mudou,estado:'auto',fonte:'https://exemplo.test/mudou.png'};
  vezes=0;assert.deepStrictEqual(await e2.melhorar({ate:0}),{total:2,feitas:0});assert.strictEqual(vezes,0,'sem tempo sobrando não baixa');
  assert.deepStrictEqual(await e2.melhorar(),{total:2,feitas:1});assert.strictEqual(g2(igual),'360x480');assert.strictEqual(g2(mudou),'','outra imagem no mesmo endereço não entra');
  e2=d2();vezes=0;await e2.melhorar();assert.strictEqual(vezes,0,'a rodada seguinte não baixa de novo');
  await e2.exportar({alvo:'ps4',saida:path.join(T,'p2','capas.pak')});const P2=await import('../tools/capas-pacote.mjs'),tam=(f,k)=>P2.lerPak(path.join(T,'p2',f)).get(K.fnv1a64(k)).subarray(3).toString();
  assert.deepStrictEqual([tam('capas.pak','ps4/CUSA90001'),tam('capas-grandes.pak','ps4/CUSA90001'),tam('capas-grandes.pak','ps4/CUSA90002')],['120x160','360x480','240x320'],'o capas.pak que os Bartops instalados baixam não muda de tamanho');
  fs.rmSync(T,{recursive:true,force:true});console.log('test-capas-2910: ok');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
