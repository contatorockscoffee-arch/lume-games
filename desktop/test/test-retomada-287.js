// 2.8.7: retomada sem voltar a 0% e reconexão rápida após queda com progresso.
// Offline: usa respostas sintéticas (nenhum arquivo real, nenhuma rede).
const fs=require('fs'),path=require('path'),os=require('os');
const {createDownloader}=require('../downloader');
const MB=1024*1024,TOTAL=10*MB;
const data=Buffer.alloc(TOTAL,7);Buffer.from('7f434e54','hex').copy(data,0);
const publicHttps=u=>u;
let ok=0,fail=0;const check=(c,m)=>{if(c){ok++;console.log('ok  ',m)}else{fail++;console.log('FALHA',m)}};
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-retomada-'));

function ranged(init,{dropAfter}={}){
  const m=/bytes=(\d+)-/.exec(init.headers?.Range||'');const start=m?Number(m[1]):0;
  let slice=data.subarray(start);
  const headers={'content-length':String(slice.length),'content-type':'application/octet-stream'};
  if(m)headers['content-range']=`bytes ${start}-${TOTAL-1}/${TOTAL}`;
  // Envia em pedaços de 64 KB (como a rede) e, se pedido, derruba a conexão depois de dropAfter bytes.
  if(dropAfter!=null)slice=slice.subarray(0,dropAfter);
  let pos=0;
  const body=new ReadableStream({async pull(c){
    if(pos>=slice.length){if(dropAfter!=null){await new Promise(r=>setTimeout(r,50));return c.error(Object.assign(new Error('read ECONNRESET'),{code:'ECONNRESET'}))}return c.close()}
    c.enqueue(slice.subarray(pos,pos+65536));pos+=65536;
  }});
  return {status:m?206:200,ok:true,url:'https://ia800000.us.archive.org/x.pkg',headers:new Headers(headers),body};
}

(async()=>{
  // 1) Ao retomar, a primeira atualização já traz a porcentagem do .part, antes do servidor responder.
  {
    const target=path.join(dir,'a.pkg');
    fs.writeFileSync(target+'.part',data.subarray(0,3*MB));
    fs.writeFileSync(target+'.part.json',JSON.stringify({url:'https://archive.org/x.pkg',total:TOTAL}));
    const events=[];let fetched=false,eventsBeforeFetch=null;
    const fetchFor=()=>async(_u,init)=>{eventsBeforeFetch=events.slice();fetched=true;await new Promise(r=>setTimeout(r,200));return ranged(init)};
    const d=createDownloader({fetchFor,send:(_c,e)=>events.push(e),publicHttps});
    await d.download('https://archive.org/x.pkg',target,'t','x.pkg','A');
    const first=eventsBeforeFetch?.[0];
    check(fetched&&first&&first.done===3*MB&&Math.round(first.percent)===30,'progresso inicial = 30% antes da resposta ('+JSON.stringify(first&&{done:first.done,percent:first.percent})+')');
    check(!events.some(e=>e.phase==='download'&&e.done<3*MB),'nunca mostrou menos que o parcial');
    check(fs.statSync(target).size===TOTAL,'arquivo completo');
  }
  // 2) Quedas depois de baixar 2 MB: a espera volta para a primeira (não cresce).
  {
    const target=path.join(dir,'b.pkg');
    const events=[];let n=0;
    const fetchFor=()=>async(_u,init)=>ranged(init,n++<3?{dropAfter:2*MB}:{});
    const d=createDownloader({fetchFor,send:(_c,e)=>events.push(e),publicHttps,retryDelays:[1000,7000,9000]});
    const t0=Date.now();
    await d.download('https://archive.org/y.pkg',target,'t','x.pkg','B');
    const waits=events.filter(e=>e.retry).map(e=>e.retry.waitSeconds);
    check(waits.length===3&&waits.every(w=>w===1),'esperas após queda com progresso = '+JSON.stringify(waits));
    check(Date.now()-t0<6000,'terminou rápido ('+(Date.now()-t0)+' ms)');
    check(fs.statSync(target).size===TOTAL,'arquivo completo após 3 quedas');
  }
  // 3) Quedas sem progresso continuam com espera crescente.
  {
    const target=path.join(dir,'c.pkg');
    const events=[];let n=0;
    const fetchFor=()=>async(_u,init)=>{if(n++<2)throw Object.assign(new Error('fetch failed'),{cause:{code:'ECONNRESET'}});return ranged(init)};
    const d=createDownloader({fetchFor,send:(_c,e)=>events.push(e),publicHttps,retryDelays:[100,200,300]});
    await d.download('https://archive.org/z.pkg',target,'t','x.pkg','C');
    const waits=events.filter(e=>e.retry).map(e=>e.retry.attempt);
    check(JSON.stringify(waits)==='[1,2]','sem progresso a contagem segue '+JSON.stringify(waits));
  }
  fs.rmSync(dir,{recursive:true,force:true});
  console.log(fail?fail+' falha(s)':'Todos os '+ok+' testes passaram.');process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
