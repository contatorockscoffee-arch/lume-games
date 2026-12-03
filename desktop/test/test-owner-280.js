// 2.8.0: modo dono (banco de capas, busca em camadas, escolha manual), exportador (desktop e PS4) e uso do pacote no app comum.
// Tudo INVENTADO: catálogo, ROMs, capas e "internet" (servidor local no lugar de PlayStation Store, libretro e Wikipédia).
// Uso: node test/test-owner-280.js [pasta-de-saida]      LUME_APP_EXE=<exe> testa o app empacotado
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const http=require('http');
const zlib=require('zlib');
const crypto=require('crypto');
const root=path.join(__dirname,'..');
const out=path.resolve(process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-280-')));
const PORT=9374;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let failures=0;const report=[];
const step=(name,ok,detail)=>{if(!ok)failures++;report.push({name,ok,detail});console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail).slice(0,400):'')};
async function cdp(wsUrl){
  const ws=new WebSocket(wsUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();const errors=[];
  ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails?.exception?.description||msg.params.exceptionDetails?.text);if(msg.id&&pending.has(msg.id)){pending.get(msg.id)(msg);pending.delete(msg.id)}};
  const call=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.result?.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,300));return r.result?.result?.value};
  const shot=async file=>{const r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(file,Buffer.from(r.result.data,'base64'))};
  return {evaluate,call,shot,errors,close:()=>ws.close()};
}
async function list(){try{return await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json()}catch{return []}}
async function waitFor(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){const v=await fn().catch(()=>null);if(v)return v;await sleep(300)}throw new Error('Tempo esgotado: '+label)}

// ---- imagens inventadas (PNG) e leitor independente de JPEG/PAK
function png(w,h,seed){
  const hs=crypto.createHash('sha1').update(seed).digest(),c1=[hs[0],hs[1],hs[2]],c2=[hs[3],hs[4],hs[5]];
  const raw=Buffer.alloc((w*3+1)*h);
  for(let y=0;y<h;y++){raw[y*(w*3+1)]=0;for(let x=0;x<w;x++){const t=y/h,o=y*(w*3+1)+1+x*3;raw[o]=c1[0]+(c2[0]-c1[0])*t;raw[o+1]=c1[1]+(c2[1]-c1[1])*t;raw[o+2]=c1[2]+(c2[2]-c1[2])*t}}
  const tbl=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
  const crc=b=>{let c=0xffffffff;for(const x of b)c=tbl[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0};
  const chunk=(t,d)=>{const tb=Buffer.from(t),len=Buffer.alloc(4),cc=Buffer.alloc(4);len.writeUInt32BE(d.length);cc.writeUInt32BE(crc(Buffer.concat([tb,d])));return Buffer.concat([len,tb,d,cc])};
  const ih=Buffer.alloc(13);ih.writeUInt32BE(w,0);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
function jpegInfo(b){
  if(!b||b[0]!==0xff||b[1]!==0xd8)return null;let i=2;
  while(i<b.length-8){if(b[i]!==0xff){i++;continue}const m=b[i+1];if(m===0xd8||m===0x01||(m>=0xd0&&m<=0xd7)){i+=2;continue}
    if(m===0xc0||m===0xc1||m===0xc2)return {baseline:m!==0xc2,h:b.readUInt16BE(i+5),w:b.readUInt16BE(i+7)};
    i+=2+b.readUInt16BE(i+2)}
  return null;
}
function fnv(key){let h=0xcbf29ce484222325n;for(const x of Buffer.from(key,'utf8')){h^=BigInt(x);h=(h*0x100000001b3n)&0xffffffffffffffffn}return h}
function readPak(file){
  const b=fs.readFileSync(file);const res={magic:b.subarray(0,4).toString('ascii'),count:b.readUInt32LE(4),res1:b.readUInt32LE(8),res2:b.readUInt32LE(12),entries:[],size:b.length};
  for(let i=0;i<res.count;i++){const o=16+i*16;res.entries.push({hash:b.readBigUInt64LE(o),offset:b.readUInt32LE(o+8),size:b.readUInt32LE(o+12)})}
  res.blob=e=>b.subarray(e.offset,e.offset+e.size);return res;
}

// ---- "internet" inventada
const INDEX={
  'Nintendo_-_Nintendo_Entertainment_System':{Named_Boxarts:['Aventura Inventada do Robo (USA) (Rev 1)','Corrida Ficticia 2 (Europe)','Aventura Inventada do Robo 2 (USA)','Jogo Da Biblioteca Inventado (USA)'],Named_Titles:['Titulo Sem Capa Mas Com Tela (USA)'],Named_Snaps:[]},
  'Nintendo_-_Super_Nintendo_Entertainment_System':{Named_Boxarts:['Outro Jogo Ficticio (Japan)'],Named_Titles:[],Named_Snaps:[]}
};
const hits=[];let base='';
const mock=http.createServer((q,r)=>{
  const u=decodeURIComponent(q.url);hits.push(u);
  const json=o=>{r.setHeader('content-type','application/json');r.end(JSON.stringify(o))};
  let m;
  if((m=u.match(/^\/lr-index\/([^/]+)\/([^/?]+)/)))return json((INDEX[m[1]]||{})[m[2]]||[]);
  if(u.startsWith('/lr-img/')){r.setHeader('content-type','image/png');return r.end(png(/Snaps|Titles/.test(u)?320:200,/Snaps|Titles/.test(u)?224:280,u))}   // título/tela em paisagem: será recortado
  if(u==='/store/CUSA99001')return json({images:[{type:10,url:base+'/img/store-capa.png'}]});
  if(u.startsWith('/img/')||u.startsWith('/wiki-img/')){r.setHeader('content-type','image/png');return r.end(png(300,300,u))}
  if(u.startsWith('/wiki/')){
    const params=new URLSearchParams(u.slice(u.indexOf('?')+1));const term=(params.get('gsrsearch')||'').replace(/ (jogo eletr[^ ]*|video game)$/,'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
    if(u.startsWith('/wiki/pt')&&term==='jogo com artigo na wikipedia')return json({query:{pages:[{pageid:7,index:1,title:'Jogo Com Artigo Na Wikipedia (jogo eletrônico)',extract:'Jogo Com Artigo Na Wikipedia é um jogo eletrônico de aventura inventado.',thumbnail:{source:base+'/wiki-img/artigo.png'}}]}});
    return json({query:{pages:[]}});
  }
  r.statusCode=404;r.end('');
});
const COVER_HIT=/^\/(lr-index|lr-img|store\/|img\/|wiki-img)/;

const ITEMS=[
  {key:'ps4',title:'Jogo Inventado Estelar',serial:'CUSA99001',hints:'PS4',file:'Jogo Inventado Estelar [CUSA99001] [1.05].pkg'},
  {key:'robo',title:'Aventura Inventada do Robo (USA) (Rev 1)',hints:'NES',file:'Aventura Inventada do Robo (USA) (Rev 1).nes'},
  {key:'corrida',title:'Corrida Fictícia II (Europe)',hints:'NES',file:'Corrida Ficticia II (Europe).nes'},
  {key:'titulo',title:'Titulo Sem Capa Mas Com Tela (USA)',hints:'NES',file:'Titulo Sem Capa Mas Com Tela (USA).nes'},
  {key:'wiki',title:'Jogo Com Artigo Na Wikipedia (Japan)',hints:'SNES',file:'Jogo Com Artigo Na Wikipedia (Japan).sfc'},
  {key:'nada',title:'Jogo Que Nao Existe (Japan)',hints:'SNES',file:'Jogo Que Nao Existe (Japan).sfc'},
  {key:'robo3',title:'Aventura Inventada do Robo 3 (USA)',hints:'NES',file:'Aventura Inventada do Robo 3 (USA).nes'},
  {key:'hb',title:'Ferramenta Homebrew Inventada',hints:'PS4',file:'ferramenta-inventada.pkg',kind:'homebrew'}
].map((x,i)=>({id:'teste::'+x.key,sourceId:'teste-inventado.json',title:x.title,creator:x.serial||'',serial:x.serial||'',version:'',region:'',type:'jogos',contentKind:x.kind||'',
  platformHints:x.hints,cover:'',description:'',files:[{name:x.file,size:1048576*(i+3),url:'https://example.invalid/'+i,source:'original'}],formats:[x.file.split('.').pop().toUpperCase()],totalSize:1048576*(i+3),addedAt:Date.now()-i*1000}));
const K={ps4:'ps4/CUSA99001',robo:'rom/nes/aventurainventadadorobo',corrida:'rom/nes/corridaficticia2',titulo:'rom/nes/titulosemcapamascomtela',wiki:'rom/snes/jogocomartigonawikipedia',
  nada:'rom/snes/jogoquenaoexiste',robo3:'rom/nes/aventurainventadadorobo3',hb:'hb/ferramenta-homebrew-inventada',lib:'rom/nes/jogodabibliotecainventado'};

async function launch(name,{owner,pacote}){
  const profile=path.join(out,'perfil-'+name);fs.rmSync(profile,{recursive:true,force:true});fs.mkdirSync(path.join(profile,'retro'),{recursive:true});
  const roms=path.join(out,'roms');fs.mkdirSync(path.join(roms,'nes'),{recursive:true});fs.writeFileSync(path.join(roms,'nes','Jogo Da Biblioteca Inventado (USA).nes'),Buffer.alloc(64,1));
  fs.writeFileSync(path.join(profile,'retro','config.json'),JSON.stringify({romRoot:roms}));
  if(owner)fs.writeFileSync(path.join(profile,'owner.json'),JSON.stringify({dono:true}));
  const catFile=path.join(out,'catalogo-inventado.json');fs.writeFileSync(catFile,JSON.stringify(ITEMS));
  const exe=process.env.LUME_APP_EXE;
  const env={...process.env,LUME_HOMEBREW_USER_DATA:profile,LUME_CONVITE_CONTA:'0',LUME_CATALOGO_TESTE:catFile,LUME_LOJA_CAPAS_TESTE:base,LUME_API_URL:'http://127.0.0.1:9',LUME_OWNER_PASTA:path.join(out,'banco-dono')};
  if(pacote)env.LUME_CAPAS_PACOTE=pacote;else delete env.LUME_CAPAS_PACOTE;
  const child=spawn(exe||require(path.join(root,'node_modules','electron')),exe?['--remote-debugging-port='+PORT]:['.','--remote-debugging-port='+PORT],{cwd:root,env,stdio:'ignore'});
  const target=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),40000,'janela '+name);
  const m=await cdp(target.webSocketDebuggerUrl);await m.call('Runtime.enable');
  await waitFor(()=>m.evaluate("Boolean(window.lumeNav&&window.lumeLoja&&window.lumeOwner&&document.body.dataset.catalogoTeste)"),40000,'tela '+name);
  await m.evaluate("document.body.classList.remove('gate-on'),document.querySelectorAll('.gate,#loginGate,#accountGate').forEach(e=>e.hidden=true),true");
  await m.call('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
  return {child,m,profile};
}
const stop=async a=>{try{a.m.close()}catch{};try{a.child.kill()}catch{};await sleep(1500)};
const MSG=/^Error invoking remote method '[^']+': (?:Error: )?/;

(async()=>{
  await new Promise(r=>mock.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+mock.address().port;
  fs.mkdirSync(out,{recursive:true});fs.rmSync(path.join(out,'banco-dono'),{recursive:true,force:true});fs.rmSync(path.join(out,'pacote'),{recursive:true,force:true});
  const pacoteDir=path.join(out,'pacote','capas'),pakFile=path.join(out,'pacote','capas.pak');
  let a1,a2;
  try{
    // ================= FASE 1: dono
    a1=await launch('dono',{owner:true});const m=a1.m;
    const st=await m.evaluate("window.desktop.ownerStatus()");
    step('Com owner.json o modo dono liga e aponta para o banco do dono',st.owner===true&&/banco-dono$/.test(st.pasta),st);
    await m.evaluate("window.lumeNav.show('loja'),true");
    await m.evaluate("(()=>{document.getElementById('settingsDialog').showModal();return true})()");await sleep(600);
    const btn=await m.evaluate("(()=>{const b=document.getElementById('lojaOwnerOpen');return {existe:Boolean(b),visivel:b?!b.hidden:false}})()");
    await m.evaluate("document.getElementById('settingsDialog').close(),true");
    step('Configurações › Capas mostra o botão "Capas do dono…" (só no modo dono)',btn.existe&&btn.visivel,btn);
    await m.evaluate("window.lumeOwner.open().then(()=>true)");
    await waitFor(()=>m.evaluate("window.lumeOwner.items.length>=9"),20000,'lista do dono');
    const itens=await m.evaluate("window.lumeOwner.items.map(i=>({k:i.chave,o:[...i.origens]}))");
    const keys=itens.map(i=>i.k).sort();
    step('A tela lista a biblioteca local, a Loja (jogos, ROMs, PS4) e o homebrew, cada um com a chave do formato v1',JSON.stringify(keys)===JSON.stringify(Object.values(K).sort())&&itens.find(i=>i.k===K.lib).o.includes('biblioteca')&&itens.find(i=>i.k===K.ps4).o.includes('ps4')&&itens.find(i=>i.k===K.hb).o.includes('hb'),keys);
    const c0=await m.evaluate("document.getElementById('ocResumo').textContent");
    step('No começo tudo está "sem capa"',/9 itens/.test(c0)&&/sem capa 9/.test(c0),c0);
    await m.shot(path.join(out,'dono-1-lista.png'));
    // busca automática em camadas
    await m.evaluate("document.getElementById('ocAutoAll').click(),true");
    await waitFor(()=>m.evaluate("Object.keys(window.lumeOwner.states).length>=9"),40000,'busca automática');await sleep(800);
    const S=await m.evaluate("JSON.parse(JSON.stringify(window.lumeOwner.states))");
    const bank=p=>path.join(out,'banco-dono',p);
    step('Camada 0: jogo de PS4 pelo código CUSA (PlayStation Store)',S[K.ps4]?.estado==='auto'&&S[K.ps4].origem==='playstation-store',S[K.ps4]);
    step('Camadas 1-2: nome exato e comparação tolerante (libretro)',S[K.robo]?.origem==='libretro'&&S[K.robo].how==='exato'&&S[K.corrida]?.origem==='libretro'&&S[K.corrida].how==='tolerante'&&S[K.lib]?.origem==='libretro',[S[K.robo]?.how,S[K.corrida]?.how,S[K.lib]?.how]);
    step('Camada 3: imagem da Wikipédia (artigo com o mesmo nome)',S[K.wiki]?.origem==='wikipedia'&&/pt\.wikipedia\.org/.test(S[K.wiki].fonte),S[K.wiki]);
    step('Camada 4: outro tipo do libretro (título) quando não há capa',S[K.titulo]?.origem==='libretro'&&S[K.titulo].how==='Named_Titles',S[K.titulo]);
    step('Camada 5: sem nada (e "Robo 3" não pega a capa do "Robo 2"): capa gerada, só um registro',['nada','robo3','hb'].every(k=>S[K[k]]?.estado==='gerada'&&!S[K[k]].id),['nada','robo3','hb'].map(k=>S[K[k]]?.estado));
    const imgs=fs.existsSync(bank('capa'+'s'))?[]:[];                       // (o banco fica em banco-dono\\img)
    const jpgs=fs.existsSync(bank('img'))?fs.readdirSync(bank('img')).filter(f=>/\.jpg$/.test(f)):[];
    const infos=jpgs.map(f=>jpegInfo(fs.readFileSync(bank('img/'+f))));
    step('O banco guarda o original e um JPEG baseline 240x320 por capa (imagens de paisagem foram recortadas)',jpgs.length===6&&infos.every(i=>i&&i.baseline&&i.w===240&&i.h===320)&&fs.readdirSync(bank('orig')).length===6,{jpgs:jpgs.length,infos:infos.slice(0,2)});
    const after=hits.length;
    await m.shot(path.join(out,'dono-2-depois-da-busca.png'));
    // escolha manual
    const robo3=itens.find(i=>i.k===K.robo3);
    await m.evaluate("(()=>{document.querySelector('.oc-row[data-k=\"rom/nes/aventurainventadadorobo3\"] [data-a=\"pick\"]').click();return true})()");
    await waitFor(()=>m.evaluate("document.querySelectorAll('#ownerPickDialog .oc-card').length>=1"),15000,'grade');
    await m.evaluate("(()=>{const q=document.getElementById('ocQuery');q.value='Robo 2';document.getElementById('ocBuscar').click();return true})()");
    await sleep(1500);
    const grade=await m.evaluate("[...document.querySelectorAll('#ownerPickDialog .oc-card span')].map(s=>s.textContent)");
    step('Escolher à mão: a grade mostra capas parecidas da base e a busca é editável',grade[0]==='Aventura Inventada do Robo 2 (USA)',grade);
    await m.shot(path.join(out,'dono-3-escolher.png'));
    await m.evaluate("(()=>{document.querySelector('#ownerPickDialog .oc-card').click();return true})()");
    await waitFor(()=>m.evaluate("window.lumeOwner.states['rom/nes/aventurainventadadorobo3']?.manual===true"),15000,'manual robo3');
    const manual=await m.evaluate("JSON.parse(JSON.stringify(window.lumeOwner.states['rom/nes/aventurainventadadorobo3']))");
    // mesma imagem para o homebrew (vai compartilhar id/offset), imagem do PC para o item da Wikipédia, capa gerada à mão para "nada"
    const item=k=>({chave:K[k],nome:k,console:k==='hb'?'':'nes',tipo:k==='hb'?'hb':'rom'});
    const hbPick=await m.evaluate("window.desktop.ownerPick('"+K.hb+"',{chave:'"+K.hb+"',nome:'Ferramenta Homebrew Inventada',console:'',tipo:'hb'},{tipo:'libretro',repo:'Nintendo_-_Nintendo_Entertainment_System',pasta:'capa',name:'Aventura Inventada do Robo 2 (USA)'})").catch(e=>({erro:String(e.message).replace(MSG,'')}));
    step('Um item sem console não aceita base de capas de outro console (escolha inválida é recusada)',typeof hbPick.erro==='string'&&/Base de capas inválida/.test(hbPick.erro),hbPick);
    const hbPick2=await m.evaluate("window.desktop.ownerPick('"+K.hb+"',{chave:'"+K.hb+"',nome:'Ferramenta Homebrew Inventada',console:'nes',tipo:'hb'},{tipo:'libretro',repo:'Nintendo_-_Nintendo_Entertainment_System',pasta:'capa',name:'Aventura Inventada do Robo 2 (USA)'})");
    const pcFile=path.join(out,'imagem-do-pc.png');fs.writeFileSync(pcFile,png(300,200,'pc'));
    const pcPick=await m.evaluate("window.desktop.ownerPick('"+K.wiki+"',{chave:'"+K.wiki+"',nome:'wiki',console:'snes',tipo:'rom'},{tipo:'arquivo',path:"+JSON.stringify(pcFile)+"})");
    const httpPick=await m.evaluate("window.desktop.ownerPick('"+K.nada+"',{chave:'"+K.nada+"',nome:'nada',console:'snes',tipo:'rom'},{tipo:'url',url:'http://inseguro.invalid/x.png'})").catch(e=>({erro:String(e.message).replace(MSG,'')}));
    const gen=await m.evaluate("window.desktop.ownerGenerate('"+K.nada+"',{nome:'nada',console:'snes',tipo:'rom'})");
    step('Escolha manual guardada: da grade, imagem do PC e capa gerada à mão; link http (inseguro) é recusado',manual.manual&&manual.origem==='manual'&&hbPick2.manual&&hbPick2.id===manual.id&&pcPick.manual&&pcPick.fonte==='imagem-do-pc.png'&&/https/.test(httpPick.erro||'')&&gen.estado==='gerada'&&gen.manual,{mesmoId:hbPick2.id===manual.id,httpPick});
    // a manual nunca é sobrescrita
    const before=await m.evaluate("window.desktop.ownerState(['"+K.robo3+"','"+K.hb+"','"+K.wiki+"','"+K.nada+"'])");
    const run1=await m.evaluate("window.desktop.ownerAuto([{chave:'"+K.robo3+"',nome:'Aventura Inventada do Robo 3',console:'nes',tipo:'rom',names:['Aventura Inventada do Robo 3 (USA)']},{chave:'"+K.wiki+"',nome:'Jogo Com Artigo Na Wikipedia',console:'snes',tipo:'rom',names:[]},{chave:'"+K.nada+"',nome:'Jogo Que Nao Existe',console:'snes',tipo:'rom',names:[]}],{force:true})");
    const after2=await m.evaluate("window.desktop.ownerState(['"+K.robo3+"','"+K.hb+"','"+K.wiki+"','"+K.nada+"'])");
    step('A escolha manual NUNCA é sobrescrita por busca automática (nem forçada)',run1.total===0&&[K.robo3,K.hb,K.wiki,K.nada].every(k=>after2[k].id===before[k].id&&after2[k].manual===true&&after2[k].origem===before[k].origem),run1);
    await m.evaluate("window.lumeOwner.loadStates().then(()=>true)");
    // exportar (desktop e PS4) pela tela
    const expD=await m.evaluate("window.desktop.ownerExport('desktop',"+JSON.stringify(pacoteDir)+")");
    const idx=JSON.parse(fs.readFileSync(path.join(pacoteDir,'indice.json'),'utf8'));
    const expKeys=[K.ps4,K.robo,K.corrida,K.titulo,K.wiki,K.robo3,K.hb,K.lib].sort();
    step('Pacote do desktop: indice.json v1 (chaves → id, ids com w/h/origem/fonte, gerados) e capas/img/<id>.jpg',idx.v===1&&JSON.stringify(Object.keys(idx.capas).sort())===JSON.stringify(expKeys)&&JSON.stringify(idx.gerados)===JSON.stringify([K.nada])&&Object.keys(idx.ids).length===7&&idx.capas[K.robo3]===idx.capas[K.hb]&&expD.capas===8,{capas:Object.keys(idx.capas).length,ids:Object.keys(idx.ids).length,gerados:idx.gerados});
    const dj=fs.readdirSync(path.join(pacoteDir,'img'));
    step('As imagens do pacote são JPEG baseline 240x320 e o registro de cada id tem a origem (libretro/wikipedia/manual/playstation-store)',dj.length===7&&dj.every(f=>{const i=jpegInfo(fs.readFileSync(path.join(pacoteDir,'img',f)));return i&&i.baseline&&i.w===240&&i.h===320})&&Object.values(idx.ids).every(v=>v.w===240&&v.h===320&&['libretro','wikipedia','manual','playstation-store'].includes(v.origem)),Object.values(idx.ids).map(v=>v.origem));
    const cred=fs.readFileSync(path.join(pacoteDir,'CREDITOS.txt'),'utf8');
    step('CREDITOS.txt lista as origens (libretro-thumbnails, PlayStation Store, Wikipédia, manuais, geradas)',/libretro-thumbnails/.test(cred)&&/PlayStation Store/.test(cred)&&/Wikipédia/.test(cred)&&/à mão pelo dono: 2/.test(cred)&&/geradas pelo app \(sem imagem\): 1/.test(cred),cred.split('\n').length);
    const expP=await m.evaluate("window.desktop.ownerExport('ps4',"+JSON.stringify(pakFile)+")");
    const pak=readPak(pakFile);
    const hashes=pak.entries.map(e=>e.hash);
    const sorted=hashes.every((h,i)=>i===0||hashes[i-1]<h);
    const expectedHashes=new Set(expKeys.map(k=>fnv(k)));
    step('capas.pak: cabeçalho LCP1, contagem e reservados zerados; entradas ordenadas por keyHash (FNV-1a 64 da chave)',pak.magic==='LCP1'&&pak.count===8&&pak.res1===0&&pak.res2===0&&sorted&&pak.entries.every(e=>expectedHashes.has(e.hash))&&!hashes.includes(fnv(K.nada)),{count:pak.count,sorted});
    const blobs=pak.entries.map(e=>({e,i:jpegInfo(pak.blob(e))}));
    const offs=new Map();pak.entries.forEach(e=>offs.set(e.offset,(offs.get(e.offset)||0)+1));
    const robo3E=pak.entries.find(e=>e.hash===fnv(K.robo3)),hbE=pak.entries.find(e=>e.hash===fnv(K.hb));
    step('Blobs do .pak: JPEG baseline 120x160; chaves com a mesma imagem compartilham o offset; tudo dentro do arquivo',blobs.every(x=>x.i&&x.i.baseline&&x.i.w===120&&x.i.h===160&&x.e.offset+x.e.size<=pak.size)&&robo3E.offset===hbE.offset&&offs.size===7&&expP.imagens===7&&expP.colisoes===0,{offsets:offs.size,tamanho:pak.size,primeiro:blobs[0].e.size});
    // linha de comando (sem janela): usa o mesmo banco
    const pakCli=path.join(out,'pacote','capas-cli.pak');
    const cli=await new Promise(resolve=>{const c=spawn(process.env.LUME_APP_EXE||require(path.join(root,'node_modules','electron')),process.env.LUME_APP_EXE?['--exportar-capas','--alvo','ps4','--saida',pakCli]:['.','--exportar-capas','--alvo','ps4','--saida',pakCli],{cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:path.join(out,'perfil-cli'),LUME_OWNER_PASTA:path.join(out,'banco-dono')},stdio:['ignore','pipe','pipe']});let o='';c.stdout.on('data',d=>o+=d);c.stderr.on('data',d=>o+=d);c.on('exit',code=>resolve({code,o}))});
    step('Linha de comando: electron . --exportar-capas --alvo ps4 gera o mesmo arquivo, sem abrir janela',cli.code===0&&fs.existsSync(pakCli)&&readPak(pakCli).count===8&&/exportado/.test(cli.o)&&!/Robo|Corrida|Estelar/.test(cli.o),cli.o.slice(-160));
    // o app do dono mostra as capas do banco
    await m.evaluate("document.getElementById('ownerCapasDialog').close(),true");
    await m.evaluate("window.lumeNav.show('loja'),true");await sleep(400);
    await m.evaluate("(()=>{const b=[...document.querySelectorAll('#lojaSections button')].find(x=>/ROMs/.test(x.textContent));b&&b.click();return true})()");await sleep(1200);
    const cardsD=await m.evaluate("[...document.querySelectorAll('#grid .media-card')].map(c=>{const i=c.querySelector('.card-cover');return {id:c.dataset.id,banco:i.src.includes('/banco-dono/'),ok:i.complete&&i.naturalWidth>0}})");
    step('No app do dono os cartões já usam as capas do banco',cardsD.filter(c=>c.banco&&c.ok).length>=4,cardsD);
    const lib=await m.evaluate("window.desktop.retroLibrary().then(l=>l.games.map(g=>g.id))");
    const libCover=await m.evaluate("window.desktop.retroCover("+JSON.stringify(lib[0])+")");
    step('A biblioteca local também usa o banco do dono (retroCover)',/banco-dono/.test(libCover||''),libCover);
    step('Sem erros de JavaScript (dono)',m.errors.length===0,m.errors.slice(0,3));
    await stop(a1);a1=null;

    // ================= FASE 2: usuário comum, só com o pacote
    const hitsAntes=hits.filter(u=>COVER_HIT.test(u)).length;
    a2=await launch('comum',{owner:false,pacote:pacoteDir});const n=a2.m;
    const st2=await n.evaluate("window.desktop.ownerStatus()");
    const est=await n.evaluate("window.desktop.capasPacoteEstado()");
    const negado=await n.evaluate("window.desktop.ownerAuto([],{}).then(()=>'aceitou',e=>String(e.message).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,''))");
    step('Sem owner.json: modo dono desligado e as ações do dono são recusadas',st2.owner===false&&/desligado/.test(negado),{st2,negado});
    step('O app comum reconhece o pacote (ativo, sem modo dono)',est.ativo===true&&est.dono===false&&est.total===9,est);
    await waitFor(()=>n.evaluate("window.lumeLoja.packMap.size>=8"),20000,'pacote carregado');
    await n.evaluate("window.lumeNav.show('loja'),true");await sleep(400);
    await n.evaluate("(()=>{const b=[...document.querySelectorAll('#lojaSections button')].find(x=>/ROMs/.test(x.textContent));b&&b.click();return true})()");await sleep(1500);
    const cards=await n.evaluate("[...document.querySelectorAll('#grid .media-card')].map(c=>{const i=c.querySelector('.card-cover');return {id:c.dataset.id,pacote:i.src.includes('/capas/img/'),gerada:i.src.startsWith('data:'),ok:i.complete&&i.naturalWidth>0}})");
    const byId=Object.fromEntries(cards.map(c=>[c.id,c]));
    step('Loja › ROMs: capas vêm do pacote; o item "gerado" mostra a capa desenhada pelo app',byId['teste::robo']?.pacote&&byId['teste::corrida']?.pacote&&byId['teste::titulo']?.pacote&&byId['teste::wiki']?.pacote&&byId['teste::robo3']?.pacote&&byId['teste::nada']?.gerada&&cards.every(c=>c.ok),cards);
    await n.shot(path.join(out,'comum-1-loja-roms.png'));
    await n.evaluate("(()=>{const b=[...document.querySelectorAll('#lojaSections button')].find(x=>/Jogos/.test(x.textContent));b&&b.click();return true})()");await sleep(1200);
    const cardsJ=await n.evaluate("[...document.querySelectorAll('#grid .media-card')].map(c=>{const i=c.querySelector('.card-cover');return {id:c.dataset.id,pacote:i.src.includes('/capas/img/')}})");
    step('Loja › Jogos: o jogo de PS4 (ps4/CUSA...) usa a capa do pacote',cardsJ.find(c=>c.id==='teste::ps4')?.pacote===true,cardsJ);
    const libId=(await n.evaluate("window.desktop.retroLibrary().then(l=>l.games.map(g=>g.id))"))[0];
    const libC=await n.evaluate("window.desktop.retroCover("+JSON.stringify(libId)+")");
    step('Biblioteca local: a capa vem do pacote (rom/nes/...)',/\/capas\/img\//.test(libC||''),libC);
    await sleep(2500);
    const hitsDepois=hits.filter(u=>COVER_HIT.test(u)).length;
    step('O usuário comum NÃO busca capa nenhuma (zero pedidos a PlayStation Store, libretro ou Wikipédia para imagens)',hitsDepois===hitsAntes,[hitsAntes,hitsDepois]);
    const conf=await n.evaluate("(()=>{document.getElementById('settingsDialog').showModal();const r=document.getElementById('lojaCoverRun'),t=document.getElementById('lojaCoverStatus')?.textContent||'',o=document.getElementById('lojaOwnerOpen');const x={botaoBuscarOculto:r?.hidden===true,texto:t,donoOculto:o?.hidden===true};document.getElementById('settingsDialog').close();return x})()");
    step('Configurações: sem botão de buscar capa e sem "Capas do dono"; texto diz que as capas vêm no pacote',conf.botaoBuscarOculto&&conf.donoOculto&&/vêm no pacote do Lume/.test(conf.texto),conf);
    step('Sem erros de JavaScript (usuário comum)',n.errors.length===0,n.errors.slice(0,3));
    await stop(a2);a2=null;
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{fs.writeFileSync(path.join(out,'resultado-owner-280.json'),JSON.stringify(report,null,2));for(const a of [a1,a2]){try{a?.child.kill()}catch{}}mock.close()}
  console.log(failures?failures+' falha(s).':'MODO DONO 2.8.0 OK');
  process.exit(failures?1:0);
})();
