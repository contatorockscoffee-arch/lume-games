// 3.1.4: a partir do link da LISTA, obtém na hora o link direto novo (MediaFire, Google Drive, Pixeldrain,
// Sendspace, página de item do archive.org). Mesmas regras do validador de links (motor.mjs: verMediaFire,
// verDrive, verPixeldrain, verSendspace, verArchive). O link direto é temporário: quem chama (downloader.js)
// o usa só naquela tentativa e continua guardando o link da lista na fila e no .part.json.
// Site desconhecido: o link fica como está. Página com captcha/verificação de robô: erro claro em português.
// `hosts` (nome do host -> tipo) e `apis` (tipo -> endereço base) existem para o teste rodar sem internet.

const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ROBO=/are you a human|just a moment|checking your browser|attention required|verify you are human|challenge-platform|g-recaptcha|h-captcha|cf-turnstile/i;
const LIMITE=1536*1024;

function entidades(s){
  return String(s||'')
    .replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16)))
    .replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&nbsp;/g,' ');
}
// Erro que o downloader mostra como está (não é queda de rede).
class ResolverError extends Error{constructor(message){super(message);this.resolver=true}}
const hostDe=url=>{try{return new URL(url).hostname.toLowerCase().replace(/^www\./,'')}catch{return ''}};
const sufixo=(host,dom)=>host===dom||host.endsWith('.'+dom);

function createResolvedor({fetchImpl=(...a)=>fetch(...a),hosts={},apis={},timeoutMs=20000}={}){
  function tipoDe(url){
    if(!/^https?:\/\//i.test(String(url||'')))return '';
    const host=hostDe(url);
    if(hosts[host])return hosts[host];
    let path='';try{path=new URL(url).pathname}catch{}
    if(sufixo(host,'mediafire.com'))return /\/folder\//i.test(path)?'':'mediafire';
    if(host==='drive.google.com'||host==='drive.usercontent.google.com'){
      return /\/folders\//i.test(path)?'':(/\/file\/d\/[\w-]+/i.test(path)||/[?&]id=[\w-]+/i.test(url))?'drive':'';
    }
    if(sufixo(host,'pixeldrain.com')||host==='pixeldra.in')return /^\/(?:u|api\/file)\/[\w-]+/i.test(path)?'pixeldrain':'';
    if(sufixo(host,'sendspace.com'))return /^\/(?:file|pro\/dl)\//i.test(path)?'sendspace':'';
    if(sufixo(host,'archive.org'))return /^\/details\/[^/]+/i.test(path)?'archive':'';
    return '';
  }
  const base=(tipo,padrao)=>String(apis[tipo]||padrao).replace(/\/+$/,'');
  const nomeSite={mediafire:'MediaFire',drive:'O Google Drive',pixeldrain:'Pixeldrain',sendspace:'Sendspace',archive:'O archive.org'};
  const pedeRobo=tipo=>new ResolverError((nomeSite[tipo]||'O site')+' pediu verificação de robô (captcha) e o Lume não consegue passar por ela. Abra o link no navegador, baixe à mão e use "Adicionar arquivo".');

  async function pedir(url,{headers={},max=LIMITE}={}){
    const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),timeoutMs);
    try{
      const resp=await fetchImpl(url,{redirect:'follow',signal:ac.signal,headers:{'User-Agent':UA,Accept:'*/*','Accept-Language':'en-US,en;q=0.9,pt-BR;q=0.7',...headers}});
      const ctype=resp.headers.get('content-type')||'';
      const html=/text\/html|application\/json|text\/plain|application\/xhtml/i.test(ctype);
      let buf=Buffer.alloc(0);
      if(resp.body){
        if(html){
          const partes=[];let n=0;const leitor=resp.body.getReader();
          while(n<max){const {done,value}=await leitor.read();if(done)break;partes.push(Buffer.from(value));n+=value.length}
          try{await leitor.cancel()}catch{}
          buf=Buffer.concat(partes);
        }else await resp.body.cancel().catch(()=>{});     // é o arquivo: só os cabeçalhos interessam
      }
      return {status:resp.status,url:resp.url||url,ctype,ehHtml:/text\/html/i.test(ctype),texto:buf.toString('utf8')};
    }finally{clearTimeout(timer)}
  }

  async function mediafire(link){
    const r=await pedir(link);
    if(/error\.php/i.test(r.url)||r.status===404||r.status===410)throw new ResolverError('O MediaFire diz que este arquivo foi removido ou o link é inválido.');
    if(!r.ehHtml)return {url:link};                      // o link já era o arquivo
    if(ROBO.test(r.texto)&&!/id="downloadButton"/i.test(r.texto))throw pedeRobo('mediafire');
    const tag=/<a\b[^>]*id="downloadButton"[^>]*>/i.exec(r.texto);
    let direto='';
    if(tag){
      const sc=/data-scrambled-url="([^"]+)"/i.exec(tag[0]);
      if(sc){try{direto=Buffer.from(sc[1],'base64').toString('utf8')}catch{}}
      if(!/^https?:\/\//i.test(direto)){const h=/href="(https?:\/\/[^"]+)"/i.exec(tag[0]);direto=h?entidades(h[1]):''}
    }
    if(direto)return {url:direto};
    if(/File Removed|Invalid or Deleted File|no longer available|has been removed/i.test(r.texto))throw new ResolverError('O MediaFire diz que este arquivo foi removido.');
    throw new ResolverError('A página do MediaFire abriu, mas não achei o botão de download nela.');
  }

  async function drive(link){
    const id=(/\/file\/d\/([\w-]+)/i.exec(link)||/[?&]id=([\w-]+)/i.exec(link))[1];
    const raiz=base('drive','https://drive.usercontent.google.com');
    const inicial=raiz+'/download?id='+id+'&export=download&confirm=t';
    const r=await pedir(inicial);
    if(/accounts\.google\.com/i.test(r.url))throw new ResolverError('O dono não deixou este arquivo do Google Drive público: o Google pede login.');
    if(!r.ehHtml)return {url:inicial};   // veio o arquivo (ou um erro HTTP, que o download mostra)
    if(/id="download-form"/i.test(r.texto)){
      // aviso de "arquivo grande demais para verificar vírus": o próprio aviso traz os campos para seguir
      const acao=/<form[^>]*id="download-form"[^>]*action="([^"]+)"/i.exec(r.texto);
      const u=new URL(acao?entidades(acao[1]):raiz+'/download');
      const rx=/<input[^>]*type="hidden"[^>]*name="([^"]+)"[^>]*value="([^"]*)"/gi;let m;
      while((m=rx.exec(r.texto)))u.searchParams.set(m[1],entidades(m[2]));
      return {url:u.toString()};
    }
    if(ROBO.test(r.texto))throw pedeRobo('drive');
    if(/Too many users have viewed or downloaded|quota|excedeu|muitos usuários/i.test(r.texto))throw new ResolverError('O Google Drive travou este arquivo por excesso de downloads (cota). Costuma voltar em até 24 horas.');
    if(/not found|não foi possível encontrar|does not exist/i.test(r.texto))throw new ResolverError('O Google Drive diz que o arquivo não existe mais.');
    throw new ResolverError('O Google Drive devolveu uma página em vez do arquivo.');
  }

  async function pixeldrain(link){
    const id=/pixeldrain\.com\/(?:u|api\/file)\/([\w-]+)|pixeldra\.in\/(?:u|api\/file)\/([\w-]+)|\/(?:u|api\/file)\/([\w-]+)/i.exec(link);
    return {url:base('pixeldrain','https://pixeldrain.com')+'/api/file/'+(id[1]||id[2]||id[3])};
  }

  async function sendspace(link){
    const r=await pedir(link);
    if(r.status===404||/file you requested is not available|has been deleted|no longer available/i.test(r.texto))throw new ResolverError('O Sendspace diz que este arquivo não existe mais.');
    if(ROBO.test(r.texto))throw pedeRobo('sendspace');
    const tag=/<a\b[^>]*id="download_button"[^>]*>/i.exec(r.texto);
    const h=tag?/href="(https?:\/\/[^"]+)"/i.exec(tag[0]):null;
    if(!h)throw new ResolverError('A página do Sendspace abriu, mas não achei o botão de download nela.');
    return {url:entidades(h[1]),headers:{Referer:link}};
  }

  async function archive(link){
    const id=decodeURIComponent(/\/details\/([^/?#]+)/i.exec(new URL(link).pathname)[1]);
    const raiz=base('archive','https://archive.org');
    const r=await pedir(raiz+'/metadata/'+encodeURIComponent(id),{max:48*1024*1024});
    let j=null;try{j=JSON.parse(r.texto)}catch{}
    if(!j||!j.metadata)throw new ResolverError('O archive.org diz que este item não existe.');
    if(j.is_dark)throw new ResolverError('O archive.org retirou este item do ar.');
    const arqs=(j.files||[]).filter(f=>f.source==='original'&&!/_(meta|files|reviews)\.(xml|sqlite)$|__ia_thumb/i.test(f.name));
    if(!arqs.length)throw new ResolverError('O item do archive.org existe, mas não tem arquivos.');
    const maior=arqs.reduce((a,b)=>((parseInt(b.size||'0',10)||0)>(parseInt(a.size||'0',10)||0)?b:a));
    return {url:raiz+'/download/'+encodeURIComponent(id)+'/'+maior.name.split('/').map(encodeURIComponent).join('/')};
  }

  const porTipo={mediafire,drive,pixeldrain,sendspace,archive};
  return {
    reconhece:url=>Boolean(tipoDe(url)),
    // {url,headers} do link direto de agora; link de site desconhecido volta igual
    async resolver(link){
      const tipo=tipoDe(link);
      if(!tipo)return {url:link};
      return porTipo[tipo](link);
    }
  };
}

module.exports={createResolvedor,ResolverError,ROBO};
