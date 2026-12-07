// 2.9.10 — "Conectar Bartop" (bartop.js) contra um Bartop de mentira, em 127.0.0.1, com imagem e som inventados.
// A conversa com o programa de verdade do Bartop (lume_remoto.cpp) é testada em linux/tests/remoto, com este mesmo bartop.js.
const assert=require('assert'),net=require('net'),crypto=require('crypto'),dgram=require('dgram');
const B=require('../bartop');
const SPKI=Buffer.from('302a300506032b656e032100','hex'),ID=crypto.randomBytes(16),autorizados=new Map();
const H=(n,...p)=>crypto.createHash('sha256').update(n+'').update(Buffer.concat(p)).digest();
let modoTeste='',codigoTv='',recebidos=[];
const gcm=k=>{let n=0;const iv=()=>{const b=Buffer.alloc(12);b.writeUInt32BE(n++,8);return b};return {
  f(d){const c=crypto.createCipheriv('aes-128-gcm',k,iv()),x=Buffer.concat([c.update(d),c.final(),c.getAuthTag()]),t=Buffer.alloc(4);t.writeUInt32BE(x.length);return Buffer.concat([t,x])},
  a(b){const c=crypto.createDecipheriv('aes-128-gcm',k,iv());c.setAuthTag(b.subarray(-16));return Buffer.concat([c.update(b.subarray(0,-16)),c.final()])}}};
const servidor=net.createServer(async s=>{
  s.on('error',()=>{});const it=s[Symbol.asyncIterator]();let r=Buffer.alloc(0);
  const le=async n=>{while(r.length<n){const x=await it.next();if(x.done)throw new Error('fim');r=Buffer.concat([r,x.value])}const a=r.subarray(0,n);r=r.subarray(n);return a};
  try{
    const h=await le(94),m=String.fromCharCode(h[5]),id=h.subarray(6,22).toString('hex'),kc=h.subarray(22,54),par=crypto.generateKeyPairSync('x25519'),ks=par.publicKey.export({type:'spki',format:'der'}).subarray(12);
    let nc=Buffer.alloc(32),ns=Buffer.alloc(32);const real=crypto.randomBytes(32),segredo=m==='C'?autorizados.get(id):Buffer.alloc(32);
    s.write(Buffer.concat([Buffer.from('LUMR1'+(segredo?'S':'N')),ID,ks,m==='P'?H('lume-remoto compromisso',real,ks,kc):Buffer.alloc(32)]));if(!segredo)return s.end();
    if(m==='P'){nc=await le(32);ns=modoTeste==='no-meio'?crypto.randomBytes(32):real;s.write(ns);codigoTv=String(H('lume-remoto codigo',kc,ks,nc,ns).readUInt32BE(0)%1e6).padStart(6,'0')}
    const z=crypto.diffieHellman({privateKey:par.privateKey,publicKey:crypto.createPublicKey({key:Buffer.concat([SPKI,kc]),type:'spki',format:'der'})});
    const k=q=>crypto.createHmac('sha256',Buffer.concat([z,segredo])).update('lume-remoto '+q).update(Buffer.concat([h.subarray(5,54),ID,ks,nc,ns])).digest().subarray(0,16);
    const de=gcm(k('computador')),para=gcm(k('bartop'));
    if(m==='P'){if(modoTeste==='recusa')return s.end();const x=crypto.randomBytes(32);autorizados.set(id,x);return s.end(para.f(Buffer.concat([Buffer.from('K'),x])))}
    const msg=async()=>de.a(await le((await le(4)).readUInt32BE(0)));
    await msg();s.write(para.f(Buffer.from('O')));
    const v=Buffer.alloc(14);v[0]=86;[1360,768,-8,24,960,720].forEach((n,i)=>v.writeInt16BE(n,1+i*2));v[13]=0;
    const video=para.f(Buffer.concat([v,Buffer.from('imagem inventada')]));if(modoTeste==='estraga')video[20]^=1;
    s.write(video.subarray(0,7));await new Promise(x=>setTimeout(x,20));s.write(video.subarray(7));   // chega em pedaços
    s.write(para.f(Buffer.concat([Buffer.from([65,0,0,0xbb,0x80]),Buffer.from([1,0,2,0])])));
    for(;;)recebidos.push(await msg());
  }catch{s.destroy()}
});
const espera=async(f,t)=>{for(let i=0;i<200;i++){if(f())return;await new Promise(r=>setTimeout(r,15))}assert.fail('tempo esgotado: '+t)};
(async()=>{
  await new Promise(r=>servidor.listen(0,'127.0.0.1',r));const base={host:'127.0.0.1',porta:servidor.address().port,meuId:crypto.randomBytes(16),nome:'Computador de teste com um nome comprido demais é'};
  await assert.rejects(B.conectar({...base,segredo:crypto.randomBytes(32)},{}),e=>e.tipo==='autorizar');
  modoTeste='no-meio';let mostrou='';await assert.rejects(B.autorizar(base,c=>mostrou=c),/alterada no caminho/);assert.strictEqual(mostrou,'','não mostra código de conexão adulterada');
  modoTeste='recusa';await assert.rejects(B.autorizar(base,()=>{}),/não autorizou/);
  modoTeste='';const r=await B.autorizar(base,c=>mostrou=c);assert.match(mostrou,/^\d{6}$/);assert.strictEqual(mostrou,codigoTv,'o mesmo código nas duas telas');assert.ok(r.id.equals(ID));
  await assert.rejects(B.conectar({...base,segredo:crypto.randomBytes(32)},{}),e=>e.tipo==='autorizar','segredo errado');
  await assert.rejects(B.conectar({...base,segredo:r.segredo,bartop:crypto.randomBytes(16)},{}),/não é o seu Bartop/);
  const ev={};const c=await B.conectar({...base,segredo:r.segredo,bartop:ID},{video:v=>ev.v=v,som:a=>ev.a=a,fim:()=>ev.fim=1});
  await espera(()=>ev.v&&ev.a,'imagem e som');
  assert.deepStrictEqual([ev.v.W,ev.v.H,ev.v.x,ev.v.y,ev.v.w,ev.v.h,ev.v.suave,String(ev.v.jpeg)],[1360,768,-8,24,960,720,false,'imagem inventada']);
  assert.deepStrictEqual([ev.a.hz,[...ev.a.pcm]],[48000,[1,0,2,0]]);
  recebidos=[];c.controle({botoes:0x104000,eixos:[0,255,128,999]});await espera(()=>recebidos.some(m=>m.toString('hex')==='430010400000ff8080'),'controle');
  c.fecha();await new Promise(x=>setTimeout(x,60));assert.ok(!ev.fim,'encerrar não conta como queda');
  modoTeste='estraga';const q={};await B.conectar({...base,segredo:r.segredo},{video:()=>q.v=1,som(){},fim:()=>q.fim=1});await espera(()=>q.fim,'queda');assert.ok(!q.v,'imagem adulterada não aparece');
  // achar na rede
  const u=dgram.createSocket('udp4');u.on('message',(m,de)=>u.send(String(m)==='LUME-BARTOP?'?JSON.stringify({lume:'bartop',id:ID.toString('hex'),versao:'1.1.0',porta:8791}):'x',de.port,de.address));
  await new Promise(x=>u.bind(0,'127.0.0.1',x));const l=await B.procurar(['127.0.0.1'],700,u.address().port);assert.strictEqual(l.length,1);assert.deepStrictEqual([l[0].id,l[0].host],[ID.toString('hex'),'127.0.0.1']);
  u.close();servidor.close();console.log('test-bartop-2910: ok');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
