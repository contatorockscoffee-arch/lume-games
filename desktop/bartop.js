// 2.9.10: "Conectar Bartop" — a tela do Bartop dentro do Lume, direto na rede de casa (sem servidor no meio).
// O outro lado é linux/app/compat/lume_remoto.cpp, onde o protocolo está descrito: mudou um, muda o outro.
// O segredo de cada Bartop autorizado fica só no processo principal, cifrado pelo Windows quando dá.
const net=require('node:net'),dgram=require('node:dgram'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const PORTA=8791,SPKI=Buffer.from('302a300506032b656e032100','hex'),MAX=8<<20;
const hash=(nome,...p)=>crypto.createHash('sha256').update(nome).update(Buffer.concat(p)).digest();
const erro=(texto,tipo='')=>Object.assign(new Error(texto),{tipo});

function cifra(chave){
  let n=0n;const nonce=()=>{const b=Buffer.alloc(12);b.writeBigUInt64BE(n++,4);return b};
  return {
    fecha(dados){const c=crypto.createCipheriv('aes-128-gcm',chave,nonce()),d=c.update(dados);c.final();const t=Buffer.alloc(4);t.writeUInt32BE(d.length+16);return Buffer.concat([t,d,c.getAuthTag()])},
    abre(b){const c=crypto.createDecipheriv('aes-128-gcm',chave,nonce(),{authTagLength:16});c.setAuthTag(b.subarray(-16));const d=c.update(b.subarray(0,-16));c.final();return d}
  };
}
// Leitor de pedaços de tamanho certo em cima do socket
function leitor(s){
  let partes=[],total=0,espera=null,fim=null;
  const tenta=()=>{
    if(!espera)return;
    if(total>=espera.n){
      const b=partes.length===1?partes[0]:Buffer.concat(partes),{n,ok}=espera;espera=null;
      partes=b.length>n?[b.subarray(n)]:[];total=b.length-n;ok(b.subarray(0,n));
    }else if(fim){const {nao}=espera;espera=null;nao(fim)}
  };
  s.on('data',d=>{partes.push(d);total+=d.length;tenta()});
  s.on('error',e=>{fim=fim||e;tenta()});s.on('close',()=>{fim=fim||erro('A conexão com o Bartop caiu.');tenta()});
  return n=>new Promise((ok,nao)=>{espera={n,ok,nao};tenta()});
}
function abreSocket(host,porta){
  return new Promise((ok,nao)=>{
    const s=net.connect({host,port:porta});s.setNoDelay(true);
    const t=setTimeout(()=>{s.destroy();nao(erro('O Bartop não respondeu em '+host+'. Ele está ligado e na mesma rede?'))},4000);
    s.once('connect',()=>{clearTimeout(t);ok(s)});
    s.once('error',()=>{clearTimeout(t);nao(erro('Não achei o Bartop em '+host+'. Confira se ele está ligado, na mesma rede e com o Acesso remoto ligado nas Configurações.'))});
  });
}
// Começo comum: troca de chaves. Devolve o socket e as duas cifras; em "P", também o código que aparece na TV.
async function apresenta({host,porta=PORTA,modo,meuId,nome,segredo,bartop}){
  const s=await abreSocket(host,porta),le=leitor(s);s.setTimeout(6000,()=>s.destroy());
  try{
    const par=crypto.generateKeyPairSync('x25519'),kc=par.publicKey.export({type:'spki',format:'der'}).subarray(12);
    const n=Buffer.alloc(40);let t=String(nome||'Computador');while(Buffer.byteLength(t)>40)t=[...t].slice(0,-1).join('');n.write(t);
    const ola=Buffer.concat([Buffer.from('LUMR1'+modo),meuId,kc,n]);s.write(ola);
    const r=await le(86);if(r.toString('latin1',0,5)!=='LUMR1')throw erro('Esse endereço não é de um Bartop.');
    const sit=String.fromCharCode(r[5]),idB=r.subarray(6,22),ks=r.subarray(22,54);
    if(bartop&&!idB.equals(bartop))throw erro('Quem respondeu nesse endereço não é o seu Bartop.');
    if(sit==='N')throw erro('Este computador ainda não foi autorizado no Bartop.','autorizar');
    if(sit==='E')throw erro('O Bartop já tem um pedido na tela ou acabou de recusar um. Espere meio minuto e tente de novo.');
    if(sit!=='S')throw erro('Resposta do Bartop que este Lume não conhece. Atualize os dois.');
    let nc=Buffer.alloc(32),ns=Buffer.alloc(32),codigo='';
    if(modo==='P'){
      nc=crypto.randomBytes(32);s.write(nc);ns=Buffer.from(await le(32));
      if(!hash('lume-remoto compromisso',ns,ks,kc).equals(r.subarray(54,86)))throw erro('A conexão foi alterada no caminho. Nada foi autorizado.');
      codigo=String(hash('lume-remoto codigo',kc,ks,nc,ns).readUInt32BE(0)%1e6).padStart(6,'0');
    }
    const z=crypto.diffieHellman({privateKey:par.privateKey,publicKey:crypto.createPublicKey({key:Buffer.concat([SPKI,ks]),type:'spki',format:'der'})});
    const base=Buffer.concat([z,segredo||Buffer.alloc(32)]),miolo=Buffer.concat([ola.subarray(5,54),r.subarray(6,54),nc,ns]);
    const chave=q=>crypto.createHmac('sha256',base).update('lume-remoto '+q).update(miolo).digest().subarray(0,16);
    const envia=cifra(chave('computador')),abre=cifra(chave('bartop'));
    const recebe=async()=>{const n=(await le(4)).readUInt32BE(0);if(n<17||n>MAX)throw erro('Dados estranhos vindos do Bartop.');return abre.abre(await le(n))};
    return {s,codigo,idB:Buffer.from(idB),manda:d=>{if(!s.destroyed)s.write(envia.fecha(d))},recebe};
  }catch(e){s.destroy();throw e}
}
// Autoriza este computador: mostra(codigo) e espera a pessoa confirmar na TV. Devolve {id,segredo}.
async function autorizar(op,mostra,aoAbrir=()=>{}){
  const c=await apresenta({...op,modo:'P'});aoAbrir(c.s);c.s.setTimeout(100000);mostra(c.codigo);
  try{const m=await c.recebe();if(m[0]!==75||m.length!==33)throw 0;return {id:c.idB,segredo:Buffer.from(m.subarray(1))}}
  catch{throw erro('O Bartop não autorizou. Se havia um jogo aberto nele, saia do jogo e tente de novo.')}
  finally{c.s.destroy()}
}
function pacoteControle(c={}){
  const b=Buffer.alloc(9);b[0]=67;b.writeUInt32BE((Number(c.botoes)||0)>>>0,1);
  for(let i=0;i<4;i++){const v=Math.round(Number(c.eixos?.[i]??128));b[5+i]=v>=0&&v<=255?v:128}
  return b;
}
// Conecta. ao.video({W,H,x,y,w,h,suave,jpeg}), ao.som({hz,pcm}), ao.fim(erro). Devolve {controle(c),fecha()}.
async function conectar(op,ao){
  const c=await apresenta({...op,modo:'C'});let ultimo=pacoteControle(),fechado=false;
  c.manda(ultimo);
  let m;try{m=await c.recebe()}catch{c.s.destroy();throw erro('O Bartop não reconheceu este computador. Autorize de novo.','autorizar')}
  if(m[0]!==79){c.s.destroy();throw erro('Resposta do Bartop que este Lume não conhece. Atualize os dois.')}
  const vivo=setInterval(()=>c.manda(ultimo),250);
  (async()=>{
    let motivo;
    try{
      for(;;){
        m=await c.recebe();
        if(m[0]===86)ao.video({W:m.readUInt16BE(1),H:m.readUInt16BE(3),x:m.readInt16BE(5),y:m.readInt16BE(7),w:m.readUInt16BE(9),h:m.readUInt16BE(11),suave:m[13]===1,jpeg:m.subarray(14)});
        else if(m[0]===65)ao.som({hz:m.readUInt32BE(1),pcm:m.subarray(5)});
      }
    }catch(e){motivo=e}
    clearInterval(vivo);c.s.destroy();if(!fechado)ao.fim(motivo);
  })();
  return {controle(x){const p=pacoteControle(x);if(!p.equals(ultimo)){ultimo=p;c.manda(p)}},fecha(){fechado=true;clearInterval(vivo);c.s.destroy()}};
}
// Um pedido por placa de rede: com VPN ou máquina virtual, o 255.255.255.255 sai só por uma delas.
function procurar(hosts=[],ms=1200,porta=PORTA){
  return new Promise(ok=>{
    const achados=new Map(),s=dgram.createSocket('udp4'),fim=()=>{try{s.close()}catch{}ok([...achados.values()])};
    s.on('error',fim);
    s.on('message',(m,de)=>{try{const j=JSON.parse(m);if(j.lume==='bartop'&&/^[0-9a-f]{32}$/.test(j.id))achados.set(j.id,{id:j.id,versao:String(j.versao||'').slice(0,20),porta:Number(j.porta)||PORTA,host:de.address})}catch{}});
    s.bind(0,()=>{
      s.setBroadcast(true);const alvos=new Set(['255.255.255.255',...hosts]);
      for(const l of Object.values(os.networkInterfaces()))for(const a of l||[])if(a.family==='IPv4'&&!a.internal){const i=a.address.split('.'),k=a.netmask.split('.');alvos.add(i.map((v,q)=>(v&k[q])|(~k[q]&255)).join('.'))}
      const grita=()=>{for(const a of alvos)try{s.send('LUME-BARTOP?',porta,a,()=>{})}catch{}};grita();setTimeout(()=>{try{grita()}catch{}},400);setTimeout(fim,ms);
    });
  });
}

function registerBartop({ipcMain,app,safeStorage,send}){
  const arquivo=()=>path.join(app.getPath('userData'),'bartop.json');
  const le=()=>{try{return JSON.parse(fs.readFileSync(arquivo(),'utf8'))}catch{return {}}};
  const grava=d=>{fs.writeFileSync(arquivo()+'.novo',JSON.stringify(d));fs.renameSync(arquivo()+'.novo',arquivo())};
  const cifrado=()=>Boolean(safeStorage?.isEncryptionAvailable?.());
  function dados(){const d=le();if(!/^[0-9a-f]{32}$/.test(d.eu||'')){d.eu=crypto.randomBytes(16).toString('hex');d.bartops={};grava(d)}d.bartops=d.bartops||{};return d}
  function segredo(b){try{const t=Buffer.from(b.segredo,'base64');const s=b.cifrado?Buffer.from(safeStorage.decryptString(t),'base64'):t;return s.length===32?s:null}catch{return null}}
  const endereco=h=>{h=String(h||'').trim();if(!/^[\w.-]{1,80}$/.test(h))throw erro('Endereço do Bartop inválido.');return h};
  let atual=null,pedido=null,vez=0;
  const fecha=()=>{vez++;atual?.fecha();atual=null;pedido?.destroy();pedido=null};
  // Erro volta como valor: pelo ipc ele perderia o tipo e ganharia um prefixo em inglês.
  const trata=f=>async(_e,a)=>{try{return {ok:true,...await f(a||{})}}catch(e){return {ok:false,erro:e.message,tipo:e.tipo||''}}};
  ipcMain.handle('bt-procurar',trata(async({host})=>{
    const d=dados(),extras=Object.values(d.bartops).map(b=>b.host);if(host)extras.push(endereco(host));
    const lista=await procurar(extras.filter(Boolean));
    return {lista:lista.map(b=>({...b,autorizado:Boolean(d.bartops[b.id]&&segredo(d.bartops[b.id]))}))};
  }));
  ipcMain.handle('bt-autorizar',trata(async({host,porta})=>{
    fecha();const eu=vez,d=dados();
    const r=await autorizar({host:endereco(host),porta,meuId:Buffer.from(d.eu,'hex'),nome:os.hostname()},codigo=>send('bt-codigo',codigo),s=>{if(eu===vez)pedido=s;else s.destroy()});
    const s=cifrado()?safeStorage.encryptString(r.segredo.toString('base64')):r.segredo;
    d.bartops[r.id.toString('hex')]={host,cifrado:cifrado(),segredo:s.toString('base64')};grava(d);return {id:r.id.toString('hex')};
  }));
  ipcMain.handle('bt-conectar',trata(async({host,porta,id})=>{
    fecha();const eu=vez,d=dados(),b=d.bartops[id],s=b&&segredo(b);if(!s)throw erro('Este computador ainda não foi autorizado no Bartop.','autorizar');
    const c=await conectar({host:endereco(host),porta,bartop:Buffer.from(id,'hex'),meuId:Buffer.from(d.eu,'hex'),nome:os.hostname(),segredo:s},{
      video:v=>{if(eu===vez)send('bt-video',v)},som:v=>{if(eu===vez)send('bt-som',v)},fim:()=>{if(eu===vez){atual=null;send('bt-fim','')}}});
    if(eu!==vez){c.fecha();throw erro('Cancelado.')}
    atual=c;if(b.host!==host){b.host=host;grava(d)}return {};
  }));
  ipcMain.handle('bt-fechar',trata(async()=>{fecha();return {}}));
  ipcMain.on('bt-controle',(_e,c)=>atual?.controle(c));
  app.on('before-quit',fecha);
}
module.exports={registerBartop,procurar,autorizar,conectar,pacoteControle,PORTA};
