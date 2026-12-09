// 3.1.3: fontes de capa extras (IGDB, SteamGridDB, ScreenScraper) na busca do dono (owner-covers.js autoFind) e na Loja (porNome).
// Servidor falso em 127.0.0.1 (LUME_LOJA_CAPAS_TESTE), nomes e contas inventados; nada vai para a internet.
// Prova: ordem das camadas, fonte sem conta é pulada, nome diferente é recusado, o token do IGDB é reaproveitado,
// 429 pausa a fonte (sem novos pedidos até passar), a conta não vai para o banco, e conta nova faz tentar de novo as geradas.
const assert=require('assert');
const fs=require('fs');
const os=require('os');
const path=require('path');
const http=require('http');

const T=fs.mkdtempSync(path.join(os.tmpdir(),'lume-capas-extras-'));
const PNG=Buffer.from('89504e470d0a1a0a','hex');
const png=t=>Buffer.concat([PNG,Buffer.from(t)]);
let pedidos=[],tokens=0,BASE='';
const CONTAS={igdbId:'id-inventado',igdbSecret:'segredo-inventado',sgdbKey:'chave-inventada',ssDevId:'dev-inventado',ssDevPass:'devsenha-inventada',ssUser:'eu',ssPass:'senha-inventada'};

const servidor=http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://x');let corpo='';for await(const p of req)corpo+=p;
  const json=(o,s=200,h={})=>{res.writeHead(s,{'content-type':'application/json',...h});res.end(JSON.stringify(o))};
  const p=u.pathname;
  if(/^\/(twitch|igdb\/|sgdb|ss\/)/.test(p))pedidos.push(p.split('/')[1]+':'+(decodeURIComponent(p.split('/').pop())||'')+(u.searchParams.get('recherche')?':'+u.searchParams.get('recherche'):''));
  if(p==='/twitch/token'){
    if(req.method!=='POST'||u.searchParams.get('client_secret')!==CONTAS.igdbSecret)return json({},400);
    tokens++;return json({access_token:'tok-'+tokens,expires_in:3600});
  }
  if(p==='/igdb/games'){
    if(!/^Bearer tok-\d+$/.test(req.headers.authorization||'')||req.headers['client-id']!==CONTAS.igdbId)return json({},401);
    const termo=(/search "([^"]*)"/.exec(corpo)||[])[1];
    if(termo==='Jogo Teste')return json([{name:'Outro Jogo Qualquer',cover:{image_id:'outro'},platforms:[48]}]);
    if(termo==='Jogo Teste Dois')return json([{name:'Jogo Teste Dois',cover:{image_id:'dois'},platforms:[48]}]);
    if(termo==='Sonic Teste 2')return json([{name:'Sonic Teste 3',cover:{image_id:'s3'},platforms:[19]}]);
    return json([]);
  }
  if(p.startsWith('/sgdb/')){
    if(req.headers.authorization!=='Bearer '+CONTAS.sgdbKey)return json({success:false},401);
    if(p==='/sgdb/search/autocomplete/'+encodeURIComponent('Jogo Teste'))return json({success:true,data:[{id:7,name:'Jogo Teste'}]});
    if(p==='/sgdb/grids/game/7')return json({success:true,data:[{url:BASE+'/img/sgdb7.png'}]});
    return json({success:true,data:[]});
  }
  if(p==='/ss/jeuRecherche.php'){
    if(u.searchParams.get('devid')!==CONTAS.ssDevId)return json({},403);
    const q=u.searchParams.get('recherche');
    if(q==='Jogo Cheio'){res.writeHead(429,{'retry-after':'120'});return res.end('trop de threads')}
    if(q==='Jogo Retro Teste'&&u.searchParams.get('systemeid')==='4')return json({response:{jeux:[{id:'55',noms:[{region:'ss',text:'Jogo Retro Teste'}],
      medias:[{type:'box-2D',region:'jp',url:BASE+'/img/ss-jp.png?devid='+CONTAS.ssDevId},{type:'box-2D',region:'us',url:BASE+'/img/ss-us.png?devid='+CONTAS.ssDevId}]}]}});
    return json({response:{jeux:[{}]}});
  }
  if(p.startsWith('/img/')||p.startsWith('/igdb-img/')){res.writeHead(200,{'content-type':'image/png'});return res.end(png(p))}
  if(p.startsWith('/lr-index/'))return json([]);
  if(p.startsWith('/wiki/'))return json({query:{pages:[]}});
  json({},404);
});

(async()=>{
  await new Promise(r=>servidor.listen(0,'127.0.0.1',r));
  BASE='http://127.0.0.1:'+servidor.address().port;
  process.env.LUME_LOJA_CAPAS_TESTE=BASE;process.env.LUME_OWNER_PASTA=path.join(T,'banco');
  for(const k of Object.keys(process.env))if(/^LUME_(IGDB|STEAMGRIDDB|SS)_/.test(k))delete process.env[k];
  const {createCapasExtras,createContasCapa,mesmoNome,doAmbiente}=require('../capas-extras');
  const {createOwnerCovers}=require('../owner-covers');
  const img=b=>({isEmpty:()=>!b.subarray(0,8).equals(PNG),getSize:()=>({width:240,height:320}),crop(){return this},resize(){return this},toJPEG:()=>Buffer.concat([Buffer.from('ffd8ff','hex'),b])});
  let contas={},hora=Date.now();const avisos=[];
  const extras=createCapasExtras({contas:()=>contas,agora:()=>hora,log:m=>avisos.push(m)});
  const dono=createOwnerCovers({extras,app:{getPath:()=>T,isPackaged:false},ipcMain:{handle(){}},nativeImage:{createFromBuffer:img},libraryRoot:()=>T,appRoot:T});
  const ps4={chave:'ps4/CUSA90001',nome:'Jogo Teste',console:'ps4',serial:'CUSA90001',tipo:'jogo'};

  // ---------- sem conta: as três fontes são puladas, sem nenhum pedido
  assert.deepStrictEqual(extras.ativas(),[]);
  assert.strictEqual(await dono.autoFind(ps4),null);
  assert.deepStrictEqual(pedidos,[],'sem conta, nenhuma fonte extra é consultada');
  assert.deepStrictEqual(doAmbiente({LUME_IGDB_ID:' a ',LUME_STEAMGRIDDB_KEY:''}),{igdbId:'a'},'segredo que não existe chega vazio e é ignorado');

  // ---------- com conta, PS4: IGDB (nome diferente: recusado) → SteamGridDB (achou). ScreenScraper não tem PS4: nem é pedido.
  contas={...CONTAS};pedidos=[];
  assert.deepStrictEqual(extras.ativas(),['igdb','steamgriddb','screenscraper']);
  let c=await dono.autoFind(ps4);
  assert.strictEqual(c.origem,'steamgriddb','"Outro Jogo Qualquer" não é "Jogo Teste": vale a camada seguinte');
  assert.ok(c.buf.toString().includes('/img/sgdb7.png'));
  assert.deepStrictEqual(pedidos,['twitch:token','igdb:games','sgdb:Jogo Teste','sgdb:7'],'ordem: IGDB e depois SteamGridDB');
  // IGDB acha o segundo jogo e reaproveita o token
  pedidos=[];c=await dono.autoFind({...ps4,chave:'ps4/CUSA90002',serial:'CUSA90002',nome:'Jogo Teste Dois'});
  assert.strictEqual(c.origem,'igdb');assert.ok(c.buf.toString().includes('/igdb-img/dois.jpg'));
  assert.deepStrictEqual(pedidos,['igdb:games'],'o token do IGDB é reaproveitado');
  assert.strictEqual(tokens,1);
  // o token venceu: pede outro uma vez
  hora+=2*3600e3;pedidos=[];await dono.autoFind({...ps4,chave:'ps4/CUSA90002',serial:'CUSA90002',nome:'Jogo Teste Dois'});
  assert.strictEqual(tokens,2);assert.deepStrictEqual(pedidos,['twitch:token','igdb:games']);

  // ---------- ROM: libretro (vazio) → ScreenScraper primeiro; a conta não fica no banco nem na fonte
  pedidos=[];c=await dono.autoFind({chave:'rom/snes/jogo retro teste',nome:'Jogo Retro Teste',console:'snes',tipo:'jogo'});
  assert.strictEqual(c.origem,'screenscraper');assert.ok(c.buf.toString().includes('/img/ss-us.png'),'região dos EUA antes do Japão');
  assert.strictEqual(pedidos[0],'ss:jeuRecherche.php:Jogo Retro Teste','ROM: ScreenScraper antes do IGDB');
  assert.ok(!pedidos.some(x=>/^(igdb|sgdb)/.test(x)),'achou no ScreenScraper: não pergunta às outras');
  assert.strictEqual(c.fonte,'https://www.screenscraper.fr/gameinfos.php?gameid=55');
  assert.ok(!JSON.stringify(c.fonte+c.how).includes('inventad'),'a conta não vai para a fonte guardada');
  await dono.auto([{chave:'rom/snes/jogo retro teste',nome:'Jogo Retro Teste',console:'snes',tipo:'jogo'}]);
  const banco=fs.readFileSync(path.join(T,'banco','banco.json'),'utf8');
  assert.ok(banco.includes('screenscraper')&&!banco.includes('inventad'),'banco sem a conta');
  // "Sonic Teste 2" não pode pegar a capa do "Sonic Teste 3"
  assert.strictEqual(await extras.buscar('igdb',{nome:'Sonic Teste 2',console:'snes'}),null);
  assert.strictEqual(mesmoNome(['Jogo Teste'],[{nomes:['Jogo Teste: Edição Completa']}]),null);
  assert.ok(mesmoNome(['The Jogo Teste II'],[{nomes:['Jogo Teste 2']}]),'tolerante: "The" e romanos');

  // ---------- 429 no ScreenScraper: pausa a fonte, item fica para depois (não vira capa gerada)
  pedidos=[];
  await assert.rejects(dono.autoFind({chave:'rom/snes/jogo cheio',nome:'Jogo Cheio',console:'snes'}),e=>e.passageira===true);
  assert.strictEqual(pedidos.filter(x=>x.startsWith('ss:')).length,1);
  assert.ok(avisos.some(a=>/ScreenScraper pediu para esperar \(HTTP 429\)/.test(a))&&!avisos.join().includes('inventad'),'aviso sem a conta');
  pedidos=[];
  await assert.rejects(dono.autoFind({chave:'rom/snes/outro',nome:'Jogo Retro Teste',console:'snes'}),e=>e.passageira===true);
  assert.strictEqual(pedidos.filter(x=>x.startsWith('ss:')).length,0,'durante a pausa nenhum pedido ao ScreenScraper');
  assert.ok(pedidos.some(x=>x.startsWith('igdb')),'as outras fontes continuam');
  hora+=3*60e3;pedidos=[];
  assert.strictEqual((await dono.autoFind({chave:'rom/snes/outro',nome:'Jogo Retro Teste',console:'snes'})).origem,'screenscraper','passou a pausa (Retry-After 120 s): volta a pedir');

  // ---------- capa gerada: só tenta de novo quando aparece uma fonte que ainda não foi tentada
  const db=await dono.load();
  db.itens['rom/snes/velho']={estado:'gerada',origem:'gerada'};
  db.itens['rom/snes/visto']={estado:'gerada',origem:'gerada',tentou:['igdb','steamgriddb','screenscraper']};
  const r=await dono.auto([{chave:'rom/snes/velho',nome:'Nada Teste',console:'snes'},{chave:'rom/snes/visto',nome:'Nada Teste',console:'snes'}]);
  assert.strictEqual(r.total,1,'só a gerada antes das contas é tentada de novo');
  assert.deepStrictEqual(db.itens['rom/snes/velho'].tentou,['igdb','steamgriddb','screenscraper']);

  // ---------- Loja e Administração (lookupGame): IGDB e SteamGridDB, só com o nome certo
  let g=await extras.porNome('Jogo Teste',{console:'ps4'});
  assert.deepStrictEqual(g.map(x=>[x.platform,x.title]),[['SteamGridDB','Jogo Teste']]);
  assert.ok(g[0].cover.startsWith(BASE));
  contas={};assert.deepStrictEqual(await extras.porNome('Jogo Teste',{console:'ps4'}),[]);

  // ---------- chave recusada: a fonte é desligada nesta rodada, com aviso sem a chave
  contas={sgdbKey:'chave-errada-inventada'};pedidos=[];
  assert.strictEqual(await extras.buscar('steamgriddb',{nome:'Jogo Teste'}),null);
  assert.deepStrictEqual(extras.ativas(),[]);assert.ok(avisos.some(a=>/SteamGridDB recusou/.test(a))&&!avisos.join().includes('chave-errada'));

  // ---------- contas digitadas em Ajustes: cifradas, e a tela só sabe se estão preenchidas
  const falso={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s).reverse(),decryptString:b=>Buffer.from(b).reverse().toString()};
  const arq=path.join(T,'fontes-capa.json'),cc=createContasCapa({arquivo:()=>arq,safeStorage:falso});
  assert.deepStrictEqual(cc.estado().ativas,[]);
  let e=cc.mudar({sgdbKey:'chave-guardada-inventada',outra:'x'});
  assert.deepStrictEqual(e.ativas,['steamgriddb']);assert.strictEqual(e.campos.sgdbKey,true);
  assert.ok(!JSON.stringify(e).includes('chave-guardada'),'a tela nunca recebe o valor');
  assert.ok(!fs.readFileSync(arq,'utf8').includes('chave-guardada'),'o arquivo fica cifrado');
  cc.mudar({igdbId:'id-guardado'});assert.deepStrictEqual(cc.ler(),{sgdbKey:'chave-guardada-inventada',igdbId:'id-guardado'},'campo vazio não apaga os outros');
  assert.deepStrictEqual(cc.mudar({},{apagar:true}).ativas,[]);

  servidor.close();
  console.log('test-capas-extras-313: ok');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
