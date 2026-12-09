// Monta tudo o que o app de verdade precisa para ser testado sem tocar em nada real: perfil vazio, catálogo inventado,
// cloud/server.js local com pessoas inventadas, servidor de arquivos, FTP no lugar do PS4, Bartop de mentira, torrent local e um
// jogo de NES escrito aqui. Precisa do Electron do npm ci; foi feito para o GitHub Actions (grava em Documentos\Lume Games Data).
const fs=require('fs'),path=require('path'),http=require('http'),net=require('net'),dgram=require('dgram'),crypto=require('crypto'),zlib=require('zlib'),{spawn}=require('child_process');
const {liga,dorme}=require('../tela/navegador'),dados=require('../tela/dados'),{startFtpServer}=require('../ftp-servidor-teste');
const desktop=path.join(__dirname,'..','..'),SENHA='senha-de-teste-123',KB=1024,MB=KB*KB;
const bytes=(n,semente)=>{const b=Buffer.alloc(n),s=crypto.createHash('sha256').update(semente).digest();for(let i=0;i<n;i+=32)s.copy(b,i,0,Math.min(32,n-i));return b};
const pkg=(n,s)=>{const b=bytes(n,s);b.writeUInt32BE(0x7f434e54,0);return b};

// NES: conta quadros em $6000/$6001, guarda em $6002 se o A foi apertado e em $6003 quantas vezes o jogo abriu (memória da bateria).
function romNes(){
  const c=[0x78,0xd8,0xa2,0xff,0x9a,0xa9,0,0x85,0x10,0x85,0x11,0x8d,2,0x60,0xee,3,0x60,0x2c,2,0x20,0x10,0xfb,0x2c,2,0x20,0x10,0xfb],volta=0xc000+c.length;
  c.push(0x2c,2,0x20,0x10,0xfb,0xe6,0x10,0xd0,2,0xe6,0x11,0xa5,0x10,0x8d,0,0x60,0xa5,0x11,0x8d,1,0x60,
    0xa9,0x3f,0x8d,6,0x20,0xa9,0,0x8d,6,0x20,0xa5,0x10,0x4a,0x4a,0x4a,0x4a,0x09,0x10,0x8d,7,0x20,0xa9,0,0x8d,6,0x20,0x8d,6,0x20,
    0xa9,1,0x8d,0x16,0x40,0xa9,0,0x8d,0x16,0x40,0xad,0x16,0x40,0x29,1,0x0d,2,0x60,0x8d,2,0x60,0x4c,volta&255,volta>>8);
  const prg=Buffer.alloc(16384,0xea);Buffer.from(c).copy(prg);for(const v of [0x3ffa,0x3ffc,0x3ffe])prg.writeUInt16LE(0xc000,v);
  return Buffer.concat([Buffer.from([0x4e,0x45,0x53,0x1a,1,1,2,0,1,0,0,0,0,0,0,0]),prg,Buffer.alloc(8192)]);
}
const crc=b=>zlib.crc32(b)>>>0;
function zip(arquivos){
  const partes=[],fim=[];let pos=0;
  for(const [nome,b] of arquivos){
    const n=Buffer.from(nome),h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt32LE(crc(b),14);h.writeUInt32LE(b.length,18);h.writeUInt32LE(b.length,22);h.writeUInt16LE(n.length,26);
    const d=Buffer.alloc(46);d.writeUInt32LE(0x02014b50,0);d.writeUInt16LE(20,4);d.writeUInt16LE(20,6);d.writeUInt32LE(crc(b),16);d.writeUInt32LE(b.length,20);d.writeUInt32LE(b.length,24);d.writeUInt16LE(n.length,28);d.writeUInt32LE(pos,42);
    partes.push(h,n,b);fim.push(d,n);pos+=30+n.length+b.length;
  }
  const c=Buffer.concat(fim),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(arquivos.length,8);e.writeUInt16LE(arquivos.length,10);e.writeUInt32LE(c.length,12);e.writeUInt32LE(pos,16);
  return Buffer.concat([...partes,c,e]);
}
const livre=()=>new Promise(r=>{const s=net.createServer().listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p))})});

// Bartop de mentira: o mesmo aperto de mão do lume_remoto.cpp (ver test-bartop-2910.js), com uma imagem JPEG feita na hora.
async function bartop(jpeg){
  const SPKI=Buffer.from('302a300506032b656e032100','hex'),ID=crypto.randomBytes(16),autorizados=new Map(),recebidos=[],H=(n,...p)=>crypto.createHash('sha256').update(n).update(Buffer.concat(p)).digest(),eu={recebidos,codigo:'',quadros:0};
  const gcm=k=>{let n=0;const iv=()=>{const b=Buffer.alloc(12);b.writeUInt32BE(n++,8);return b};return {
    f(d){const c=crypto.createCipheriv('aes-128-gcm',k,iv()),x=Buffer.concat([c.update(d),c.final(),c.getAuthTag()]),t=Buffer.alloc(4);t.writeUInt32BE(x.length);return Buffer.concat([t,x])},
    a(b){const c=crypto.createDecipheriv('aes-128-gcm',k,iv());c.setAuthTag(b.subarray(-16));return Buffer.concat([c.update(b.subarray(0,-16)),c.final()])}}};
  const s=net.createServer(async s=>{
    s.on('error',()=>{});const it=s[Symbol.asyncIterator]();let r=Buffer.alloc(0),relogio;
    const le=async n=>{while(r.length<n){const x=await it.next();if(x.done)throw new Error('fim');r=Buffer.concat([r,x.value])}const a=r.subarray(0,n);r=r.subarray(n);return a};
    try{
      const h=await le(94),m=String.fromCharCode(h[5]),id=h.subarray(6,22).toString('hex'),kc=h.subarray(22,54),par=crypto.generateKeyPairSync('x25519'),ks=par.publicKey.export({type:'spki',format:'der'}).subarray(12);
      let nc=Buffer.alloc(32),ns=Buffer.alloc(32);const real=crypto.randomBytes(32),segredo=m==='C'?autorizados.get(id):Buffer.alloc(32);
      s.write(Buffer.concat([Buffer.from('LUMR1'+(segredo?'S':'N')),ID,ks,m==='P'?H('lume-remoto compromisso',real,ks,kc):Buffer.alloc(32)]));if(!segredo)return s.end();
      if(m==='P'){nc=await le(32);ns=real;s.write(ns);eu.codigo=String(H('lume-remoto codigo',kc,ks,nc,ns).readUInt32BE(0)%1e6).padStart(6,'0')}
      const z=crypto.diffieHellman({privateKey:par.privateKey,publicKey:crypto.createPublicKey({key:Buffer.concat([SPKI,kc]),type:'spki',format:'der'})});
      const k=q=>crypto.createHmac('sha256',Buffer.concat([z,segredo])).update('lume-remoto '+q).update(Buffer.concat([h.subarray(5,54),ID,ks,nc,ns])).digest().subarray(0,16);
      const de=gcm(k('computador')),para=gcm(k('bartop'));
      if(m==='P'){await dorme(1500);const x=crypto.randomBytes(32);autorizados.set(id,x);return s.end(para.f(Buffer.concat([Buffer.from('K'),x])))}
      const msg=async()=>de.a(await le((await le(4)).readUInt32BE(0)));
      await msg();s.write(para.f(Buffer.from('O')));
      const v=Buffer.alloc(14);v[0]=86;[640,480,0,0,640,480].forEach((n,i)=>v.writeInt16BE(n,1+i*2));
      relogio=setInterval(()=>{eu.quadros++;s.write(para.f(Buffer.concat([v,jpeg])));s.write(para.f(Buffer.concat([Buffer.from([65,0,0,0xbb,0x80]),Buffer.alloc(960)])))},50);
      for(;;)recebidos.push(await msg());
    }catch{s.destroy()}finally{clearInterval(relogio)}
  });
  await new Promise(r=>s.listen(0,r));   // o app usa o endereço que respondeu, que pode ser o da placa de rede
  const u=dgram.createSocket('udp4');u.on('message',(m,de)=>{if(String(m)==='LUME-BARTOP?')u.send(JSON.stringify({lume:'bartop',id:ID.toString('hex'),versao:'1.1.0',porta:s.address().port}),de.port,de.address)});
  await new Promise((ok,nao)=>{u.once('error',nao);u.bind(8791,ok)});
  eu.fecha=()=>{u.close();s.close()};return eu;
}

async function monta(pasta){
  fs.mkdirSync(pasta,{recursive:true});const em=(...p)=>path.join(pasta,...p),fins=[];
  const perfil=em('perfil'),roms=em('roms'),ps4=em('ps4'),pc=em('pc'),baixados=em('baixados'),externo=em('jogos-soltos');
  for(const d of [path.join(perfil,'retro'),path.join(roms,'nes'),path.join(ps4,'data','pkg'),path.join(ps4,'data','outra'),pc,baixados,externo])fs.mkdirSync(d,{recursive:true});
  // ---------- arquivos para baixar; /lento/ manda 1 MB/s e aceita retomada
  const ARQ={'grande.pkg':pkg(14*MB,'grande'),'pequeno.pkg':pkg(300*KB,'pequeno'),'pequeno2.pkg':pkg(200*KB,'pequeno2'),'duplo.pkg':pkg(250*KB,'duplo'),'duplo-patch.pkg':pkg(120*KB,'patch'),'jogo-baixado.nes':romNes(),'pacote.zip':zip([['leia.txt',Buffer.from('arquivo inventado')],['dados/jogo.bin',bytes(50*KB,'zip')]])},pedidos=[];
  const servidor=http.createServer(async(req,res)=>{
    const nome=decodeURIComponent(new URL(req.url,'http://x').pathname).split('/').pop(),b=ARQ[nome],lento=req.url.includes('/lento/');pedidos.push([nome,req.headers.range||'']);
    if(!b){res.writeHead(404);return res.end('não tem')}
    const ini=Number(/bytes=(\d+)-/.exec(req.headers.range||'')?.[1]||0);
    res.writeHead(ini?206:200,{'content-type':'application/octet-stream','accept-ranges':'bytes','content-length':b.length-ini,etag:'"'+nome+'"',...(ini?{'content-range':`bytes ${ini}-${b.length-1}/${b.length}`}:{})});
    for(let i=ini;i<b.length&&!res.destroyed;i+=lento?100*KB:b.length){res.write(b.subarray(i,i+(lento?100*KB:b.length)));if(lento)await dorme(100)}
    res.end();
  });
  await new Promise(r=>servidor.listen(0,'127.0.0.1',r));fins.push(()=>{servidor.closeAllConnections();servidor.close()});
  // ---------- torrent servido aqui mesmo
  let magnet='';const conteudo=bytes(6*MB,'torrent');
  try{
    const WT=require('webtorrent'),semente=new WT({dht:false,tracker:false,utp:false});const t=await new Promise((ok,nao)=>{setTimeout(()=>nao(new Error('torrent não subiu')),15000);semente.seed(Object.assign(Buffer.from(conteudo),{name:'torrent-teste.pkg'}),{announce:[],uploadLimit:-1},ok)});
    for(let i=0;i<50&&!semente.torrentPort;i++)await dorme(100);
    magnet='magnet:?xt=urn:btih:'+t.infoHash+'&dn=torrent-teste.pkg&x.pe=127.0.0.1:'+semente.torrentPort;fins.push(()=>semente.destroy());
  }catch(e){console.log('AVISO torrent:',e.message)}
  // ---------- catálogo inventado
  const item=(id,title,dica,arqs,mais={})=>({id:'real::'+id,sourceId:'teste-inventado.json',title,creator:mais.serial||'',serial:'',version:'',region:'',year:'2001',genre:'Ação',type:'jogos',contentKind:'',platformHints:dica,cover:'',description:'Jogo inventado.',
    files:arqs.map(([name,url,size=1])=>({name,url,size,source:'original'})),formats:[arqs[0][0].split('.').pop().toUpperCase()],totalSize:arqs[0][2]||1,addedAt:1800000000000,...mais});
  const u=n=>'https://arquivos.example.com/'+n;
  const catalogo=[item('grande','AA Jogo Grande','PS4',[['grande.pkg',u('lento/grande.pkg'),14*MB]],{serial:'CUSA98001'}),item('pequeno','AA Jogo Pequeno','PS4',[['pequeno.pkg',u('pequeno.pkg'),300*KB]],{serial:'CUSA98002',detailsUrl:'https://example.com/jogo-pequeno'}),
    item('pequeno2','AA Jogo Segundo','PS4',[['pequeno2.pkg',u('pequeno2.pkg'),200*KB]],{serial:'CUSA98003'}),item('sumido','AA Jogo Sumido','PS4',[['sumido.pkg',u('sumido.pkg'),300*KB]],{serial:'CUSA98004'}),
    item('torrent','AA Jogo Torrent','PS4',[['torrent-teste.pkg',magnet||'magnet:?xt=urn:btih:'+'0'.repeat(40),6*MB]],{serial:'CUSA98005'}),item('zip','AA Pacote Compactado','PS2',[['pacote.zip',u('pacote.zip'),ARQ['pacote.zip'].length]]),
    item('duplo','AB Jogo Duplo','PS4',[['duplo.pkg',u('duplo.pkg'),250*KB]],{serial:'CUSA98006',contentKind:'game'}),item('duplo-patch','AB Jogo Duplo','PS4',[['duplo-patch.pkg',u('duplo-patch.pkg'),120*KB]],{serial:'CUSA98006',version:'1.05',contentKind:'patch'}),
    item('rom','AA Rom Baixada','NES',[['jogo-baixado.nes',u('jogo-baixado.nes'),ARQ['jogo-baixado.nes'].length]]),...dados.catalogo(1400)];
  fs.writeFileSync(em('catalogo.json'),JSON.stringify(catalogo));
  // ---------- jogos, PC e PS4 de mentira
  fs.writeFileSync(path.join(perfil,'retro','config.json'),JSON.stringify({romRoot:roms,emulators:{ps2:{exe:process.execPath,args:['-e',"require('fs').writeFileSync(process.argv[1]+'.aberto','ok')",'{rom}']}}}));
  fs.writeFileSync(path.join(perfil,'owner.json'),'{}');fs.writeFileSync(em('outro-emulador.exe'),'');
  fs.writeFileSync(path.join(roms,'nes','Vale das Mares.nes'),romNes());fs.writeFileSync(path.join(roms,'nes','Farol do Norte.nes'),Buffer.concat([romNes(),Buffer.from([1])]));
  fs.mkdirSync(path.join(roms,'ps2'),{recursive:true});fs.writeFileSync(path.join(roms,'ps2','Torre Sem Fim.iso'),bytes(3*MB,'ps2'));
  fs.writeFileSync(path.join(externo,'Nuvem Partida.nes'),Buffer.concat([romNes(),Buffer.from([2])]));fs.writeFileSync(path.join(externo,'coisa estranha.xyz'),'nada');
  fs.writeFileSync(path.join(ps4,'data','pkg','ja no ps4.pkg'),bytes(300*KB,'ps4'));fs.writeFileSync(path.join(pc,'um.pkg'),bytes(200*KB,'um'));fs.mkdirSync(path.join(pc,'pasta'));fs.writeFileSync(path.join(pc,'pasta','dois.pkg'),bytes(100*KB,'dois'));fs.writeFileSync(path.join(pc,'enorme.pkg'),bytes(60*MB,'enorme'));
  const ftp=await startFtpServer(ps4);
  // ---------- conta
  const portaApi=await livre(),API='http://127.0.0.1:'+portaApi;let filho;
  const sobe=async admin=>{
    if(filho){const f=new Promise(r=>filho.once('exit',r));filho.kill();await f}
    filho=spawn(process.execPath,[path.join(desktop,'..','cloud','server.js')],{stdio:'ignore',env:{...process.env,PORT:String(portaApi),LUME_DB:em('db.json'),LUME_SAVES_DIR:em('saves'),LUME_CATALOG_DIR:em('cat'),LUME_MESSAGES_DIR:em('msg'),LUME_ARCHIVE_DIR:em('arq'),LUME_SESSION_SECRET:'teste',LUME_FLOOD_PER_10S:'1000',LUME_ADMIN_IDS:admin||'',LUME_GITHUB_API:'http://127.0.0.1:9'}});
    for(let i=0;i<80;i++){try{if((await fetch(API+'/health')).ok)return}catch{}await dorme(100)}throw new Error('cloud não subiu');
  };
  const api=async(method,rota,token,body)=>(await fetch(API+rota,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined})).json();
  await sobe();
  const pessoa=async(email,nick)=>{const a=await api('POST','/auth/register','',{email,password:SENHA});await api('PUT','/profile',a.token,{nickname:nick,avatar:'lume-gato',favorite:'PS2',color:'#ff6fd0',bio:'Pessoa inventada.'});await api('POST','/community/rules',a.token,{});return {...a,eu:(await api('GET','/me',a.token)).user}};
  const dono=await pessoa('dono@teste.invalid','Dono Teste'),ana=await pessoa('ana@teste.invalid','Ana Inventada'),beto=await pessoa('beto@teste.invalid','Beto Inventado');
  await sobe(dono.eu.id);fins.push(()=>filho.kill());
  const manifesto=http.createServer((_q,r)=>{r.writeHead(404);r.end()});await new Promise(r=>manifesto.listen(0,'127.0.0.1',r));fins.push(()=>manifesto.close());

  // ---------- o app
  const portaCdp=await livre(),portaCtl=await livre();let app;
  const ctl=async(rota,v)=>(await fetch('http://127.0.0.1:'+portaCtl+rota,{method:'POST',body:JSON.stringify(v??null)})).json();
  const alvos=async()=>{try{return await(await fetch('http://127.0.0.1:'+portaCdp+'/json/list')).json()}catch{return []}};
  const janela=async(trecho,ms=45000)=>{for(const fim=Date.now()+ms;Date.now()<fim;await dorme(200)){const t=(await alvos()).find(t=>t.type==='page'&&t.url.includes(trecho));if(t){const p=await liga(t.webSocketDebuggerUrl);if(trecho!=='index.html')return p;return p}}throw new Error('A janela '+trecho+' não abriu.')};
  async function abre(raiz=desktop){
    const electron=require(path.join(desktop,'node_modules','electron'));
    app=spawn(electron,['-r',path.join(__dirname,'preparo.js'),'.','--remote-debugging-port='+portaCdp,'--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows'],{cwd:raiz,stdio:['ignore','pipe','pipe'],
      env:{...process.env,LUME_HOMEBREW_USER_DATA:perfil,LUME_CATALOGO_TESTE:em('catalogo.json'),LUME_API_URL:API,LUME_CONVITE_CONTA:'0',LUME_UPDATE_MANIFEST:'http://127.0.0.1:'+manifesto.address().port+'/x.json',LUME_OWNER_PASTA:em('capas-dono'),LUME_TESTE_ARQUIVOS:'http://127.0.0.1:'+servidor.address().port,LUME_TESTE_CONTROLE:String(portaCtl)}});
    const diario=fs.createWriteStream(em('app.log'),{flags:'a'});app.stdout.pipe(diario);app.stderr.pipe(diario);
    return janela('index.html');
  }
  async function fechaApp(){if(!app||app.exitCode!==null)return;const f=new Promise(r=>app.once('exit',r));try{const v=await(await fetch('http://127.0.0.1:'+portaCdp+'/json/version')).json(),n=new WebSocket(v.webSocketDebuggerUrl);await new Promise(r=>n.onopen=r);n.send('{"id":1,"method":"Browser.close"}')}catch{}await Promise.race([f,dorme(6000)]);if(app.exitCode===null){app.kill();await Promise.race([f,dorme(3000)])}}
  return {pasta,perfil,roms,ps4,pc,baixados,externo,ARQ,conteudo,pedidos,magnet,catalogo,ftp,API,api,dono,ana,beto,SENHA,abre,fechaApp,janela,alvos,ctl,bartop,async fecha(){await fechaApp();for(const f of fins)try{f()}catch{}}};
}
module.exports={monta,romNes,zip,dorme};
