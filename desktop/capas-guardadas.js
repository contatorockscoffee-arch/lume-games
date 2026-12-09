// 2.9.10 — capas guardadas no PC. Antes a Loja mostrava a capa direto da internet e dependia do cache temporário do
// navegador interno, que tem limite, joga fora as antigas e confere com o site a cada abertura.
// A tela pede lume-capa://c/?u=<endereço>&k=<chave do jogo>. A capa é do jogo, não da lista: o mesmo jogo em outra lista ou conta usa a
// mesma. Ordem: pacote que vem no app (jogo, depois endereço) → guardada neste PC (jogo, depois endereço) → internet, uma vez só.
// Capa escolhida (/conta/capa/…, ou enviada pelo dono na Administração, /catalog/capa/…) vale por ela mesma: não olha o jogo.
// Arquivos em <userData>\cache\capas\<sha1 do endereço>. Nunca expiram: capa trocada no catálogo tem outro endereço.
// O que não baixou fica anotado em capas-falhas.js (continua valendo depois de fechar o app). Capa escolhida pela pessoa
// (/conta/capa/…) vem do catálogo da conta. diagnostico() só tem números: nenhum nome e nenhum endereço.
const fs=require('fs');
const fsp=require('fs/promises');
const path=require('path');
const crypto=require('crypto');
const {fileURLToPath}=require('url');
const K=require('./app/capas-chave.js');
const {createCapasFalhas}=require('./capas-falhas');

const ESQUEMA='lume-capa',MAX=15*1024*1024,W=480,H=640,DIAS_SEM=7,JUNTAS=8;
function tipoDe(b){
  const h=b.subarray(0,4).toString('hex');
  if(h==='89504e47')return 'image/png';
  if(h.startsWith('ffd8ff'))return 'image/jpeg';
  if(h==='52494646'&&b.subarray(8,12).toString('latin1')==='WEBP')return 'image/webp';
  if(h==='47494638')return 'image/gif';
  if(b.subarray(4,8).toString('latin1')==='ftyp'&&/^avi[fs]$/.test(b.subarray(8,12).toString('latin1')))return 'image/avif';
  return '';
}
function createCapasGuardadas({pasta,nativeImage=null,pacote=()=>'',falhas=null,daConta=()=>null,geral=()=>'',fetchImpl=fetch,agora=Date.now}){
  falhas||=createCapasFalhas({arquivo:()=>path.join(pasta(),'..','capas-falhas.json'),agora});
  const emCurso=new Map(),fila=[],vistas=new Map();let ativos=0;
  const conta=(u,de)=>{const k=crypto.createHash('sha1').update(u).digest('hex');if(!['baixada','conta'].includes(vistas.get(k)))vistas.set(k,de)};
  const arquivo=u=>path.join(pasta(),crypto.createHash('sha1').update(u).digest('hex'));
  // apelido do jogo: um arquivinho com o nome da capa já guardada para ele
  const apelido=k=>path.join(pasta(),'j-'+crypto.createHash('sha1').update(k).digest('hex'));
  const arquivoDoJogo=async k=>{const n=(await fsp.readFile(apelido(k),'utf8')).trim();if(!/^[0-9a-f]{40}$/.test(n))throw new Error('apelido inválido');return path.join(pasta(),n)};
  async function apelidar(k,f){try{if((await fsp.readFile(apelido(k),'utf8'))===path.basename(f))return}catch{}try{await fsp.writeFile(apelido(k),path.basename(f))}catch{}}
  const vez=()=>new Promise(ok=>{if(ativos<JUNTAS){ativos++;ok()}else fila.push(ok)});
  const libera=()=>{const p=fila.shift();if(p)p();else ativos--};
  // capa grande vira 480 x 640 no máximo: o dobro do que a tela usa, e ocupa bem menos disco
  function reduz(buf){
    try{
      const img=nativeImage&&/png|jpeg/.test(tipoDe(buf))?nativeImage.createFromBuffer(buf):null;
      if(!img||img.isEmpty())return buf;
      const s=img.getSize(),e=Math.min(W/s.width,H/s.height);if(e>=1)return buf;
      const menor=img.resize({width:Math.max(1,Math.round(s.width*e)),height:Math.max(1,Math.round(s.height*e)),quality:'best'});
      const novo=tipoDe(buf)==='image/png'?menor.toPNG():menor.toJPEG(88);   // PNG continua PNG (pode ter transparência)
      return novo.length&&novo.length<buf.length?novo:buf;
    }catch{return buf}
  }
  async function baixa(u,f){
    await vez();
    if(falhas.espera(u)){libera();conta(u,'espera');return null}      // o site pediu para esperar enquanto esta estava na fila
    let status=0,retry='';
    try{
      const r=await fetchImpl(u,{headers:{Accept:'image/*'},signal:AbortSignal.timeout(30000)});
      status=r.status;retry=r.headers.get('retry-after')||'';
      if(!r.ok)throw new Error('HTTP '+status);
      if(Number(r.headers.get('content-length'))>MAX)throw new Error('grande demais');
      const buf=Buffer.from(await r.arrayBuffer());
      await fsp.mkdir(pasta(),{recursive:true});
      if(!tipoDe(buf)||buf.length>MAX){status=404;throw new Error('não é imagem')}
      const pronto=reduz(buf);
      await fsp.writeFile(f+'.tmp',pronto);await fsp.rename(f+'.tmp',f);await fsp.rm(f+'.nao',{force:true});
      falhas.funcionou(u);conta(u,'baixada');
      return pronto;
    }catch(e){falhas.falhou(u,{status:status>=200&&status<300?0:status,retry});conta(u,status>=300?'falha '+status:'falha de conexão');return null}
    finally{libera()}
  }
  async function daPessoa(u){
    const chave='https://conta.invalid'+u;
    if(falhas.espera(chave))return null;
    try{const b=await daConta(u);if(b){falhas.funcionou(chave);conta(u,'conta')}return b}
    catch(e){falhas.falhou(chave,{status:e.status||0,retry:e.retry||''});conta(u,e.status?'falha '+e.status:'falha de conexão');return null}
  }
  async function pega(u,jogo=''){
    if(u.startsWith('/conta/capa/'))return daPessoa(u);
    if(u.includes('/catalog/capa/'))jogo='';
    if(u.startsWith('/catalog/capa/'))u=geral()+u;
    const https=/^https:\/\//i.test(u);
    for(const chave of [jogo,https?K.url(u):'']){
      const doPacote=chave&&pacote(chave);
      if(/^file:/.test(doPacote||''))try{const b=await fsp.readFile(fileURLToPath(doPacote));conta(u||jogo,'pacote');return b}catch{}
    }
    if(jogo)try{const b=await fsp.readFile(await arquivoDoJogo(jogo));if(tipoDe(b)){conta(u||jogo,'disco');return b}}catch{}
    if(!https)return null;
    const f=arquivo(u),b=await doEndereco(u,f);
    if(b&&jogo)await apelidar(jogo,f);
    return b;
  }
  async function doEndereco(u,f){
    try{const b=await fsp.readFile(f);if(tipoDe(b)){conta(u,'disco');return b}}catch{}
    try{if(agora()-fs.statSync(f+'.nao').mtimeMs<DIAS_SEM*864e5){conta(u,'espera');return null}}catch{}      // marca das versões 2.9.10 a 2.9.14
    if(falhas.espera(u)){conta(u,'espera');return null}
    if(!emCurso.has(u))emCurso.set(u,baixa(u,f).finally(()=>emCurso.delete(u)));
    return emCurso.get(u);
  }
  async function responde(pedido){
    let u='',k='';try{const p=new URL(pedido.url).searchParams;u=p.get('u')||'';k=p.get('k')||''}catch{}
    const b=await pega(u,/^(?:rom|ps4|serial|hb)\/[\w./-]{1,200}$/.test(k)?k:'');
    return b?new Response(b,{headers:{'content-type':tipoDe(b)}}):new Response('',{status:404});
  }
  function diagnostico(){const n={};for(const v of vistas.values())n[v]=(n[v]||0)+1;return n}
  return {pega,responde,diagnostico};
}
module.exports={createCapasGuardadas,ESQUEMA,tipoDe};
