// node interop.js SERVIDOR PASTA: o programa do Bartop (servidor.cpp) e o do computador (desktop/bartop.js) conversando de verdade.
const assert=require('assert'),{spawn}=require('child_process'),fs=require('fs'),path=require('path'),net=require('net'),crypto=require('crypto');
const B=require('../../../desktop/bartop');
const [,,exe,pasta]=process.argv,arq=path.join(pasta,'remoto.txt'),porta=18791;let saida='';
const p=spawn(exe,[arq,String(porta)],{stdio:['pipe','pipe','inherit']});p.stdout.on('data',d=>saida+=d);p.on('exit',c=>{console.error('o servidor caiu',c,saida);process.exit(1)});
const dorme=ms=>new Promise(r=>setTimeout(r,ms)),diz=t=>p.stdin.write(t+'\n');
const espera=async(f,t,ms=6000)=>{for(const e=Date.now()+ms;Date.now()<e;await dorme(20)){const v=f();if(v)return v}assert.fail('tempo esgotado: '+t+'\n'+saida)};
const op={host:'127.0.0.1',porta,meuId:crypto.randomBytes(16),nome:'PC Inventado'};
const liga=async(s,x={})=>{const c=await B.conectar({...op,...x,segredo:s},{video:v=>{x.v=v;x.n=(x.n||0)+1},som:a=>x.a=a,fim:()=>x.fim=1});return Object.assign(x,{c})};
(async()=>{
  await espera(()=>saida.includes('esperando computadores'),'porta');
  const achei=await B.procurar(['127.0.0.1'],800,porta);assert.strictEqual(achei.find(b=>b.host==='127.0.0.1')?.versao,'9.9.9');
  await assert.rejects(liga(crypto.randomBytes(32)),e=>e.tipo==='autorizar');
  // autorizar: o mesmo código nas duas telas
  let cod='';const r=B.autorizar(op,c=>cod=c);await espera(()=>/TV \d{6} PC Inventado/.test(saida),'janela na TV');
  assert.strictEqual(cod,/TV (\d{6})/.exec(saida)[1]);
  await assert.rejects(B.autorizar({...op,meuId:crypto.randomBytes(16)},()=>{}),/já tem um pedido/);
  diz('sim');const {id,segredo}=await r;assert.strictEqual(id.toString('hex'),achei[0].id);assert.strictEqual(fs.statSync(arq).mode&0o777,0o600);
  // imagem, som e controle
  const a=await liga(segredo,{bartop:id});await espera(()=>a.n>20&&a.a,'imagem e som');
  assert.deepStrictEqual([a.v.W,a.v.H,a.v.x,a.v.y,a.v.w,a.v.h,a.v.suave],[1360,768,168,0,1024,768,false]);assert.strictEqual(a.v.jpeg.readUInt16BE(0),0xffd8);
  fs.writeFileSync(path.join(pasta,'quadro.jpg'),a.v.jpeg);assert.strictEqual(a.a.hz,48000);assert.strictEqual(a.a.pcm.readInt16LE(2),10);
  a.c.controle({botoes:0x4010,eixos:[0,255,128,128]});await espera(()=>saida.includes('CONTROLE 4010 0 255 128 128'),'controle');
  // segredo errado não entra nem derruba quem está usando; computador certo entrando de novo troca a conexão
  await assert.rejects(liga(crypto.randomBytes(32)),e=>e.tipo==='autorizar');const n=a.n;await espera(()=>a.n>n+5,'continua depois do intruso');
  const b=await liga(segredo);await espera(()=>a.fim&&b.n>5,'troca');await espera(()=>/CONTROLE 0 128/.test(saida),'botões soltos na queda');
  // lixo na porta não derruba nada
  for(const x of [Buffer.alloc(94,65),crypto.randomBytes(300),Buffer.from('LUMR1C')]){const s=net.connect(porta,'127.0.0.1');s.on('error',()=>{});s.end(x)}
  await dorme(300);const k=b.n;await espera(()=>b.n>k+5,'continua depois do lixo');
  // desligar derruba e esquece os computadores
  diz('desliga');await espera(()=>b.fim,'desligar');await dorme(700);assert.ok(!fs.readFileSync(arq,'utf8').includes('pc '));
  diz('liga');await dorme(1000);await assert.rejects(liga(segredo),e=>e.tipo==='autorizar');
  // recusar na TV
  saida='';const z=B.autorizar(op,()=>{});const recusou=assert.rejects(z,/não autorizou/);await espera(()=>/TV \d{6}/.test(saida),'janela');diz('nao');await recusou;
  await assert.rejects(B.autorizar(op,()=>{}),/acabou de recusar/);
  console.log('interop ok');p.removeAllListeners('exit');p.kill();process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
