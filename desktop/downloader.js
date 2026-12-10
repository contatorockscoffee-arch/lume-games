// Download resistente a quedas usado pelo Lume Homebrew.
// - Tenta de novo continuamente quando a conexão cai (backoff limitado a 30 s).
// - Retoma do arquivo .part com Range; nunca apaga o parcial para recomeçar.
// - Considera "queda silenciosa" quando nenhum byte chega por 60 s.
// - Confere o tamanho final antes de renomear o .part.
// - Se o link do feed falhar (ex.: HTTP 403 ou página HTML do akirabox), tenta o pkg-zone.com
//   pelo title_id antes de desistir, e explica na mensagem qual servidor falhou e por quê.
// Cancelar ou pausar (AbortSignal do usuário) nunca dispara nova tentativa.
const fs=require('fs');
const fsp=fs.promises;
const {Readable,Transform}=require('stream');
const {pipeline}=require('node:stream/promises');
const {createSlowWatch}=require('./velocidade');
const {renovaPode,codigoRenova}=require('./link-lista');

const RETRY_DELAYS=[2000,5000,10000,20000,30000];
const STALL_MS=60000;
const SPEED_SAMPLE_MS=1000;
const SPEED_LOW_RATIO=0.30;
const SPEED_LOW_FOR_MS=15000;
const SPEED_MIN_PROGRESS=1024*1024;
const PKG_SIGNATURES=['7f434e54','7f504b47'];
const RETRYABLE_CODES=new Set(['ECONNRESET','ETIMEDOUT','ECONNREFUSED','ECONNABORTED','EPIPE','ENETUNREACH',
  'ENETDOWN','EHOSTUNREACH','EAI_AGAIN','ENOTFOUND','UND_ERR_SOCKET','UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','UND_ERR_CLOSED','ERR_STREAM_PREMATURE_CLOSE']);

class DownloadError extends Error{
  constructor(message,{retryable=false,host='',status=0,restart=false}={}){
    super(message);
    this.retryable=retryable;this.host=host;this.status=status;this.restart=restart;
  }
}

function isArchiveHost(host){host=String(host||'').toLowerCase();return host==='archive.org'||host.endsWith('.archive.org')}
// Conta do Internet Archive conectada = os dois cookies de login, ainda valendo. Antes qualquer cookie com "a" no nome
// contava como login.
function archiveLogado(cookies,agora=Date.now()/1000){
  const vale=nome=>(cookies||[]).some(c=>c?.name===nome&&c.value&&c.value!=='deleted'&&(!c.expirationDate||c.expirationDate>agora));
  return vale('logged-in-user')&&vale('logged-in-sig');
}
// A tela (downloads.js) reconhece esta frase para oferecer o botão "Entrar no Archive".
const ARCHIVE_PEDE_LOGIN='O Internet Archive pede login para baixar este arquivo.';

function pkgZoneUrl(titleId){
  const id=String(titleId||'').trim().toUpperCase();
  return /^[A-Z]{4}\d{5}$/.test(id)?'https://pkg-zone.com/download/ps4/'+id+'/latest':'';
}

function sleep(ms,signal){
  return new Promise((resolve,reject)=>{
    if(signal?.aborted)return reject(signal.reason||abortError());
    const timer=setTimeout(()=>{signal?.removeEventListener('abort',onAbort);resolve()},ms);
    const onAbort=()=>{clearTimeout(timer);reject(signal.reason||abortError())};
    signal?.addEventListener('abort',onAbort,{once:true});
  });
}
function abortError(){const error=new Error('Download interrompido pelo usuário.');error.name='AbortError';return error}

function errorCodes(error){
  const codes=[];
  for(let current=error,depth=0;current&&depth<5;current=current.cause,depth++){
    if(current.code)codes.push(String(current.code));
  }
  return codes;
}
function describeNetworkError(error){
  const codes=errorCodes(error);
  if(codes.length)return 'conexão caiu ('+codes[0]+')';
  const text=String(error?.message||error);
  if(/terminated|other side closed|socket hang up/i.test(text))return 'conexão caiu ('+text+')';
  return text;
}
function isNetworkError(error){
  if(errorCodes(error).some(code=>RETRYABLE_CODES.has(code)))return true;
  // 3.1.7: o Archive baixa pela rede do Chromium (session.fetch), cujas quedas chegam só como texto
  // "net::ERR_..." (sem código). Sem isto, a queda no meio de um arquivo grande parava o download.
  // Certificado inválido e bloqueio continuam sendo erro de verdade.
  const texto=String(error?.message||'')+' '+String(error?.cause?.message||'');
  if(/net::ERR_(?!CERT_|BLOCKED_|INSECURE_|UNSAFE_|DISALLOWED_)[A-Z0-9_]+/.test(texto))return true;
  return /fetch failed|terminated|other side closed|socket hang up|premature close|network/i
    .test(String(error?.message||'')+' '+String(error?.cause?.message||''));
}

// Lê/grava um pequeno arquivo ao lado do .part para retomar e conferir o tamanho.
async function readPartInfo(file){try{return JSON.parse(await fsp.readFile(file,'utf8'))}catch{return null}}
async function writePartInfo(file,info){await fsp.writeFile(file,JSON.stringify(info),'utf8').catch(()=>{})}
async function partSize(partial){try{return (await fsp.stat(partial)).size}catch{return 0}}
async function fileSignature(file){
  const handle=await fsp.open(file,'r');
  try{const buffer=Buffer.alloc(4);await handle.read(buffer,0,4,0);return buffer.toString('hex')}
  finally{await handle.close()}
}

function totalFromResponse(response,existing){
  if(response.status===206){
    const range=/\/(\d+)\s*$/.exec(response.headers.get('content-range')||'');
    if(range)return Number(range[1]);
  }
  const length=Number(response.headers.get('content-length'))||0;
  return length?length+(response.status===206?existing:0):0;
}

// renovarLink({url,alvo,status}) -> {url}|null: consulta de novo as listas (link-lista.js). Sem ele, nada muda.
function createDownloader({fetchFor,send=()=>{},publicHttps,archiveConectado=async()=>false,retryDelays=RETRY_DELAYS,stallMs=STALL_MS,renovarLink=null,resolvedor=null}){
  // Uma tentativa: baixa (ou retoma) url para partial. Lança DownloadError com retryable=true em quedas.
  async function attempt({url,resolvedor,partial,infoFile,isPackage,checkHtml,progress,userSignal,slowWatch=createSlowWatch()}){
    const host0=new URL(url).hostname;
    const info=await readPartInfo(infoFile);
    let existing=await partSize(partial);
    // Não descarte o parcial só porque o app foi atualizado ou a URL mudou.
    // A resposta precisa provar que é o mesmo arquivo; caso contrário a
    // tentativa falha preservando o .part para inspeção/retomada.

    const controller=new AbortController();
    const onUserAbort=()=>controller.abort(userSignal.reason);
    if(userSignal?.aborted)throw userSignal.reason||abortError();
    userSignal?.addEventListener('abort',onUserAbort,{once:true});
    let stalled=false,slow=false,stallTimer,speedTimer;
    const armStall=()=>{clearTimeout(stallTimer);stallTimer=setTimeout(()=>{stalled=true;controller.abort(new Error('stall'))},stallMs)};
    const translate=(error,host)=>{
      if(userSignal?.aborted)return userSignal.reason||abortError();
      if(stalled)return new DownloadError('O servidor '+host+' parou de enviar dados por '+Math.round(stallMs/1000)+' s.',{retryable:true,host});
      if(slow)return Object.assign(new DownloadError('A velocidade de '+host+' caiu para menos de 30% do normal; reconectando do ponto salvo.',{retryable:true,host}),{slow:true});
      if(error instanceof DownloadError)return error;
      if(error?.resolver)return new DownloadError(error.message,{host});   // captcha, item removido… (link-resolver.js)
      if(isNetworkError(error))return new DownloadError('O servidor '+host+': '+describeNetworkError(error)+'.',{retryable:true,host});
      return error;
    };

    let host=host0,response;
    // 2.8.7: ao retomar, mostra logo a porcentagem do .part (antes ficava em 0% até o
    // servidor responder, o que no Archive/relay pode levar vários segundos).
    if(existing>0)progress({host:host0,done:existing,total:info?.total||0,percent:info?.total?Math.min(100,existing/info.total*100):null});
    try{
      armStall();
      // 3.1.4: o link guardado (fila e .part.json) é o da lista; o link direto de agora (MediaFire, Drive…) vale só nesta tentativa
      let fetchUrl=url,extraHeaders={};
      if(resolvedor?.reconhece(url)){const r=await resolvedor.resolver(url);fetchUrl=r.url;extraHeaders=r.headers||{}}
      const doFetch=headers=>fetchFor(fetchUrl)(fetchUrl,{redirect:'follow',signal:controller.signal,headers:{...extraHeaders,...headers}});
      response=await doFetch(existing?{Range:`bytes=${existing}-`}:{});
      host=new URL(response.url||url).hostname;
      // Alguns datanodes/relays ignoram Range e devolvem 200 com o arquivo
      // inteiro. Isso não é motivo para apagar horas de progresso: abaixo o
      // downloader descarta os `existing` primeiros bytes dessa resposta e
      // anexa somente o restante ao .part. Se o tamanho não bater, falhamos
      // sem tocar no parcial; nunca reiniciamos silenciosamente.
      const responseTotal=totalFromResponse(response,existing);
      const fullResponseCanResume=existing&&response.status===200&&(!info?.total||responseTotal===info.total);
      const rangeMatch=response.status===206?/^bytes\s+(\d+)-\d+\/(\d+|\*)$/i.exec(response.headers.get('content-range')||''):null;
      const rangeStartsAtPartial=!existing||!rangeMatch||Number(rangeMatch[1])===existing;
      if(existing&&response.status===206&&!rangeStartsAtPartial){
        await response.body?.cancel().catch(()=>{});
        throw new DownloadError('O servidor '+host+' retomou em um offset diferente do parcial; o arquivo foi preservado.',{host});
      }
      // resposta de erro (401, 404, 503…) segue para o tratamento abaixo, que diz o motivo e tenta de novo se for passageiro
      if(existing&&response.ok&&response.status!==206&&!fullResponseCanResume){
        await response.body?.cancel().catch(()=>{});
        throw new DownloadError('O servidor '+host+' não confirmou a retomada e o parcial foi preservado.',{host});
      }
      if(!response.ok||!response.body){
        await response.body?.cancel().catch(()=>{});
        const status=response.status;
        if(status===401&&isArchiveHost(host)){
          const message=await archiveConectado()
            ?'O Internet Archive não liberou este arquivo para a sua conta (HTTP 401). Ele pode ser restrito, ou a sessão venceu: entre de novo em Ajustes, Internet Archive, ou use outra opção de download do jogo.'
            :ARCHIVE_PEDE_LOGIN+' Entre na sua conta (é gratuita) e o download continua.';
          throw new DownloadError(message,{host,status});
        }
        const retryable=status>=500||status===408||status===429;
        const reason=status===401?'exige autorização (HTTP 401)'
          :status===403?'recusou o download (HTTP 403, provável proteção anti-robô)'
          :status===404?'não encontrou o arquivo (HTTP 404)'
          :status===416?'não aceitou a retomada (HTTP 416)'
          :'respondeu HTTP '+status;
        const erro=new DownloadError('O servidor '+host+' '+reason+'. O parcial foi preservado.',{retryable,host,status});
        // 3.1.4: o link da lista redirecionou para um endereço final temporário que já venceu (403/404/410).
        // O endereço final nunca é guardado: withRetries pede o link ORIGINAL de novo, que gera um endereço novo.
        erro.renew=[403,404,410].includes(status)&&Boolean(response.url)&&response.url!==fetchUrl;
        throw erro;
      }
      if(checkHtml&&/(?:text\/html|application\/xhtml\+xml)/i.test(response.headers.get('content-type')||'')){
        await response.body.cancel().catch(()=>{});
        throw new DownloadError('O servidor '+host+' entregou uma página HTML em vez do arquivo.',{host,status:response.status});
      }
      if(isPackage&&/application\/json/i.test(response.headers.get('content-type')||'')){
        await response.body.cancel().catch(()=>{});
        throw new DownloadError('O servidor '+host+' respondeu com uma mensagem JSON em vez do PKG (o item provavelmente não existe lá).',{host,status:response.status});
      }

      const total=totalFromResponse(response,existing);
      await writePartInfo(infoFile,{url,total});
      let done=existing,lastUpdate=0,checked=existing>=4||!isPackage,head=Buffer.alloc(0);
      // 2.9.6: reconexão por lentidão (velocidade.js), também no Archive. O vigia guarda a
      // melhor velocidade do download inteiro e a espera entre reconexões (slowWatch vem de
      // withRetries e sobrevive às tentativas). Resposta 200 a um Range não reconecta por
      // lentidão: cada reconexão baixaria de novo o trecho já salvo.
      slowWatch.start(Date.now(),{canReconnect:!(existing&&response.status===200)});
      const speedSample=()=>{
        if(slowWatch.sample(Date.now(),done-existing)){slow=true;controller.abort(new Error('slow'))}
      };
      speedTimer=setInterval(speedSample,SPEED_SAMPLE_MS);
      // Em uma resposta 200 após uma retomada, o corpo começa no byte zero.
      // Não podemos gravá-lo inteiro no modo append, pois duplicaria o
      // parcial; descarte exatamente o prefixo já existente.
      let discard=existing&&response.status===200?existing:0;
      const publish=()=>progress({host,done,total,percent:total?Math.min(100,done/total*100):null});
      publish();
      const meter=new Transform({transform(chunk,_enc,callback){
        armStall();
        if(discard>0){
          const skip=Math.min(discard,chunk.length); discard-=skip; chunk=chunk.subarray(skip);
          if(!chunk.length){callback();return;}
        }
        if(!checked){
          head=Buffer.concat([head,chunk]).subarray(0,4);
          if(head.length>=4){
            checked=true;
            if(!PKG_SIGNATURES.includes(head.toString('hex'))){
              return callback(new DownloadError('O servidor '+host+' não entregou um arquivo PKG válido; o parcial foi preservado.',{host}));
            }
          }
        }
        done+=chunk.length;
        const now=Date.now();
        if(now-lastUpdate>=200){lastUpdate=now;publish()}
        callback(null,chunk);
      }});
      // O signal derruba o fluxo inteiro em queda silenciosa ou pausa, mesmo que o corpo esteja travado.
      await pipeline(Readable.fromWeb(response.body),meter,fs.createWriteStream(partial,{flags:existing?'a':'w'}),{signal:controller.signal});
      clearTimeout(stallTimer);
      const actual=await partSize(partial);
      if(total&&actual<total){
        throw new DownloadError('O servidor '+host+' encerrou a conexão antes do fim ('+actual+' de '+total+' bytes).',{retryable:true,host});
      }
      if(total&&actual>total){
        throw new DownloadError('O arquivo de '+host+' ficou maior que o esperado ('+actual+' de '+total+' bytes); o parcial foi preservado.',{host});
      }
      if(isPackage&&!PKG_SIGNATURES.includes(await fileSignature(partial))){
        throw new DownloadError('O servidor '+host+' não entregou um arquivo PKG válido; o parcial foi preservado.',{host});
      }
      publish();
      return {host,size:actual,total};
    }catch(error){
      const translated=translate(error,host);
      throw translated;
    }finally{
      clearTimeout(stallTimer);
      clearInterval(speedTimer);
      userSignal?.removeEventListener('abort',onUserAbort);
    }
  }

  // Várias tentativas no mesmo servidor, sempre retomando do .part.
  async function withRetries(options){
    options={slowWatch:createSlowWatch(),...options};
    let renovacoes=0,consultouAposErro=false,resolveuDeNovo=false;
    // 3.1.4: consulta as listas (antes de começar, e uma vez depois de 401/403/404/410) e troca só a URL:
    // o .part e o Range continuam. Devolve true se trocou.
    const renovaPelaLista=async status=>{
      if(!renovarLink||!options.alvo||!renovaPode(options.url))return false;
      if(status){if(consultouAposErro)return false;consultouAposErro=true}
      let r=null;
      try{r=await renovarLink({url:options.url,alvo:options.alvo,status,fresco:Boolean(status)})}catch{}
      const novo=r?.url;
      if(!novo||novo===options.url||!renovaPode(novo)||!publicHttps(novo))return false;
      options.url=novo;
      if(await partSize(options.partial)>0)await writePartInfo(options.infoFile,{...((await readPartInfo(options.infoFile))||{}),url:novo});
      options.onUrl?.(novo);
      return true;
    };
    await renovaPelaLista(0);
    for(let retry=0;;retry++){
      const before=await partSize(options.partial);
      try{return await attempt(options)}
      catch(error){
        if(options.userSignal?.aborted)throw error;
        // endereço final vencido: volta ao link original (outro redirecionamento), retomando do .part; até 2 vezes
        if(error instanceof DownloadError&&error.renew&&renovacoes<2){
          renovacoes++;
          options.onRetry?.({attempt:renovacoes,max:2,waitSeconds:0,reason:'O endereço temporário venceu; pedindo o link da lista de novo.'});
          await sleep(250,options.userSignal);
          retry--;continue;
        }
        // site que gera link direto (MediaFire, Drive…): o direto venceu; a próxima tentativa pede outro a partir do link da lista (uma vez)
        if(error instanceof DownloadError&&codigoRenova(error.status)&&resolvedor?.reconhece(options.url)&&!resolveuDeNovo){resolveuDeNovo=true;retry--;continue}
        if(error instanceof DownloadError&&codigoRenova(error.status)&&await renovaPelaLista(error.status)){retry--;resolveuDeNovo=false;continue}
        if(!(error instanceof DownloadError)||!error.retryable)throw error;
        // 2.8.7: se a conexão caiu depois de baixar algo (ex.: servidor que corta a cada
        // N minutos), reconecta rápido em vez de esperar cada vez mais.
        if(await partSize(options.partial)>before+SPEED_MIN_PROGRESS)retry=0;
        // Reconexão por lentidão não é falha: volta na hora.
        const wait=error.slow?250:(retryDelays[Math.min(retry,retryDelays.length-1)]||30000);
        options.onRetry?.({attempt:retry+1,max:'∞',waitSeconds:Math.round(wait/1000),reason:error.message});
        await sleep(wait,options.userSignal);
      }
    }
  }

  async function download(url,target,operation,originalName=target,jobId,signal,extra={}){
    const current=publicHttps(url);
    if(!current)throw new Error('O download precisa usar um endereço HTTPS público.');
    const partial=target+'.part',infoFile=target+'.part.json';
    const isPackage=/\.pkg$/i.test(originalName);
    const checkHtml=/\.(?:pkg|zip|rar|7z)(?:\.\d+)?$/i.test(originalName);
    let lastHost=new URL(current).hostname,lastTotal=0,lastDone=0,note='';
    const progress=({host,done,total,percent})=>{
      lastHost=host;lastDone=done;lastTotal=total;
      send('transfer-progress',{jobId,operation,phase:'download',host,done,total,percent,note});
    };
    const onRetry=({attempt,max,waitSeconds,reason})=>send('transfer-progress',{
      jobId,operation,phase:'download',host:lastHost,done:lastDone,total:lastTotal,
      percent:lastTotal?Math.min(100,lastDone/lastTotal*100):null,
      retry:{attempt,max,waitSeconds,reason},message:'Tentando de novo ('+attempt+')…'
    });
    const run=async source=>{
      await withRetries({url:source,partial,infoFile,isPackage,checkHtml,progress,userSignal:signal,onRetry,alvo:extra.alvo,onUrl:extra.onUrl,resolvedor});
      await fsp.rename(partial,target);
      await fsp.rm(infoFile,{force:true}).catch(()=>{});
    };
    try{await run(current)}
    catch(error){
      if(signal?.aborted)throw error;
      // Com progresso existente, nunca troque de origem e force uma nova
      // transferência. O usuário pode cancelar explicitamente se quiser
      // abandonar esse parcial.
      if(await partSize(partial)>0)throw new Error(error.message);
      const fallback=isPackage?pkgZoneUrl(extra.titleId):'';
      const primaryHost=error.host||new URL(current).hostname;
      if(!fallback||primaryHost==='pkg-zone.com'||primaryHost.endsWith('.pkg-zone.com')||new URL(current).hostname==='pkg-zone.com'){
        throw new Error(error.message);
      }
      note='Servidor do feed falhou; usando pkg-zone.com.';
      send('transfer-progress',{jobId,operation,phase:'download',host:'pkg-zone.com',done:0,total:0,percent:null,note});
      try{await run(fallback)}
      catch(fallbackError){
        if(signal?.aborted)throw fallbackError;
        // falta de login no Archive: é isso que resolve; a falha do servidor alternativo só confundia
        if(error.status===401&&isArchiveHost(primaryHost)){
          send('transfer-progress',{jobId,operation,phase:'download',host:primaryHost,done:0,total:0,percent:null});
          throw new Error(error.message);
        }
        throw new Error('Servidor do feed: '+error.message+' Servidor alternativo (pkg-zone.com): '+fallbackError.message);
      }
    }
  }

  return {download,attempt};
}

module.exports={createDownloader,archiveLogado,ARCHIVE_PEDE_LOGIN,createSlowWatch,pkgZoneUrl,DownloadError,RETRY_DELAYS,STALL_MS,SPEED_SAMPLE_MS,SPEED_LOW_RATIO,SPEED_LOW_FOR_MS};
