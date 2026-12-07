// 2.9.10 — capas guardadas no PC. Antes a Loja mostrava a capa direto da internet e dependia do cache temporário do
// navegador interno, que tem limite, joga fora as antigas e confere com o site a cada abertura.
// A tela pede lume-capa://c/?u=<endereço>. Ordem: pacote que vem no app (pelo endereço) → arquivo guardado → internet, uma vez só.
// Arquivos em <userData>\cache\capas\<sha1 do endereço>. Nunca expiram: capa trocada no catálogo tem outro endereço.
const fs=require('fs');
const fsp=require('fs/promises');
const path=require('path');
const crypto=require('crypto');
const {fileURLToPath}=require('url');
const K=require('./app/capas-chave.js');

const ESQUEMA='lume-capa',MAX=15*1024*1024,W=480,H=640,DIAS_SEM=7,ESPERA=10*60*1000,JUNTAS=8;
function tipoDe(b){
  const h=b.subarray(0,4).toString('hex');
  if(h==='89504e47')return 'image/png';
  if(h.startsWith('ffd8ff'))return 'image/jpeg';
  if(h==='52494646'&&b.subarray(8,12).toString('latin1')==='WEBP')return 'image/webp';
  if(h==='47494638')return 'image/gif';
  if(b.subarray(4,8).toString('latin1')==='ftyp'&&/^avi[fs]$/.test(b.subarray(8,12).toString('latin1')))return 'image/avif';
  return '';
}
function createCapasGuardadas({pasta,nativeImage=null,pacote=()=>'',fetchImpl=fetch,agora=Date.now}){
  const emCurso=new Map(),falhou=new Map(),fila=[];let ativos=0;
  const arquivo=u=>path.join(pasta(),crypto.createHash('sha1').update(u).digest('hex'));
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
    try{
      const r=await fetchImpl(u,{headers:{Accept:'image/*'},signal:AbortSignal.timeout(30000)});
      const naoExiste=r.status===404||r.status===410;
      if(!r.ok&&!naoExiste)throw new Error('HTTP '+r.status);
      if(Number(r.headers.get('content-length'))>MAX)throw new Error('grande demais');
      const buf=naoExiste?Buffer.alloc(0):Buffer.from(await r.arrayBuffer());
      await fsp.mkdir(pasta(),{recursive:true});
      if(!tipoDe(buf)||buf.length>MAX){await fsp.writeFile(f+'.nao','');return null}
      const pronto=reduz(buf);
      await fsp.writeFile(f+'.tmp',pronto);await fsp.rename(f+'.tmp',f);await fsp.rm(f+'.nao',{force:true});
      return pronto;
    }catch{falhou.set(u,agora());return null}      // internet caiu ou site ocupado: tenta de novo em 10 minutos
    finally{libera()}
  }
  async function pega(u){
    if(!/^https:\/\//i.test(u))return null;
    const doPacote=pacote(K.url(u));
    if(/^file:/.test(doPacote||''))try{return await fsp.readFile(fileURLToPath(doPacote))}catch{}
    const f=arquivo(u);
    try{const b=await fsp.readFile(f);if(tipoDe(b))return b}catch{}
    try{if(agora()-fs.statSync(f+'.nao').mtimeMs<DIAS_SEM*864e5)return null}catch{}
    if(agora()-(falhou.get(u)??-Infinity)<ESPERA)return null;
    if(!emCurso.has(u))emCurso.set(u,baixa(u,f).finally(()=>emCurso.delete(u)));
    return emCurso.get(u);
  }
  async function responde(pedido){
    let u='';try{u=new URL(pedido.url).searchParams.get('u')||''}catch{}
    const b=await pega(u);
    return b?new Response(b,{headers:{'content-type':tipoDe(b)}}):new Response('',{status:404});
  }
  return {pega,responde};
}
module.exports={createCapasGuardadas,ESQUEMA,tipoDe};
