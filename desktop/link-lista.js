// 3.1.4: renovar o link de um download consultando de novo as listas de onde o item veio.
// Igual ao PS4/Bartop (ps4/SDL2/main.cpp refreshCatalogUrl/refreshExpiringUrl; regras em lume_dlguard.h).
// Serve para o caso em que o PRÓPRIO link da lista já responde 401/403/404/410 (sem redirecionar).
// A lista nova só é lida em memória: nunca mexe na biblioteca nem nos cards mostrados.
// Este arquivo não conhece Electron: quem monta as listas e o `ler` é o main.js (e o teste).
// 3.4.1: a ROM tem console. O mesmo nome em outro console (o arquivo de Mega Drive para um download de Super
// Nintendo) não é o mesmo jogo. O console vira o mesmo id da Loja ('snes', 'megadrive'...): app/consoles-loja.js.
const {findPlatforms}=require('./app/catalog-platforms');
const {idConsole}=require('./app/consoles-loja');
const consoleId=v=>{for(const x of [v].flat(2))if(typeof x==='string'){const id=idConsole(x,findPlatforms);if(id)return id}return ''};

// Só http(s). Magnet e .torrent nunca; link Fast (CDN da PlayStation) também não.
function renovaPode(url){
  if(typeof url!=='string'||!/^https?:\/\//i.test(url))return false;
  let u;try{u=new URL(url)}catch{return false}
  if(/\.torrent$/i.test(u.pathname))return false;
  const h=u.hostname.toLowerCase();
  if(h.endsWith('.playstation.net')||h.endsWith('.playstation.com')||h==='playstation.net'||h==='playstation.com')return false;
  return true;
}
// Código HTTP que pede link novo (vencido ou recusado).
const CODIGOS_RENOVA=[401,403,404,410];
function codigoRenova(status){return CODIGOS_RENOVA.includes(Number(status))?Number(status):0}

const igual=(a,b)=>Boolean(a)&&Boolean(b)&&String(a).trim().toLowerCase()===String(b).trim().toLowerCase();
const texto=v=>typeof v==='string'?v.trim():'';
function folha(url){try{const f=new URL(url).pathname.split('/').pop()||'';try{return decodeURIComponent(f)}catch{return f}}catch{return ''}}
function caminho(url){try{return decodeURIComponent(new URL(url).pathname)}catch{return ''}}

function tipoDoTexto(t){
  t=String(t||'').toLowerCase();
  if(!t)return '';
  if(/dlc/.test(t))return 'dlc';
  if(/update|atualiza|patch/.test(t))return 'update';
  if(/\brom\b|roms/.test(t))return 'rom';
  if(/game|jogo/.test(t))return 'game';
  return '';
}

// Junta os links http(s)/magnet de uma entrada, nos campos que as listas usam.
function linksDe(entry){
  const achados=[];
  const visitar=v=>{
    if(typeof v==='string'){const s=v.trim();if(/^(?:https?:\/\/|magnet:\?)/i.test(s)&&!achados.includes(s))achados.push(s)}
    else if(Array.isArray(v))v.forEach(visitar);
    else if(v&&typeof v==='object')visitar(v.url??v.href??v.link??v.magnet??v.download??v.downloadUrl??v.download_url);
  };
  for(const c of ['url','link','links','urls','download','downloads','downloadUrl','download_url','magnet','magnets','files'])visitar(entry?.[c]);
  return achados;
}

// Lê uma lista (catálogo oficial {itens}, FPKGi {DATA}, ou lista/objeto com games|items|files|downloads)
// e devolve entradas {codigo,nome,arquivo,tipo,versao,links}. `tipoLista` vale quando a entrada não diz o tipo.
function extrairEntradas(json,tipoLista=''){
  const saida=[];
  const empurra=(entry,urlChave)=>{
    if(!entry||typeof entry!=='object')return;
    const links=urlChave?[urlChave]:linksDe(entry);
    if(!links.length)return;
    const codigo=texto(entry.codigo??entry.serial??entry.title_id??entry.titleId??entry.identity).toUpperCase();
    const nome=texto(entry.nome??entry.title??entry.name??entry.game_title??entry.game);
    const arquivo=texto(entry.arquivo??entry.filename??entry.file_name??entry.fileName)||'';
    const tipo=tipoDoTexto(entry.loja==='roms'?'rom':entry.tipo??entry.content_type??entry.contentKind??entry.kind)||tipoLista;
    const idCons=consoleId([entry.console,entry.platform,entry.platforms,entry.system,entry.sistema]);
    saida.push({codigo,nome,arquivo,tipo,versao:texto(String(entry.versao??entry.version??'')),links,console:idCons});
  };
  if(json&&typeof json==='object'&&!Array.isArray(json)&&json.DATA&&typeof json.DATA==='object'&&!Array.isArray(json.DATA)){
    for(const [url,campos] of Object.entries(json.DATA))empurra(campos&&typeof campos==='object'?campos:{},url);
    return saida;
  }
  const lista=Array.isArray(json)?json:json?.itens??json?.games??json?.items??json?.files??json?.downloads;
  if(Array.isArray(lista))for(const e of lista)empurra(typeof e==='string'?{url:e}:e);
  return saida;
}

// Procura o item numa lista. Devolve {url,etapa} ou null.
//   etapa 'codigo': mesmo código do título (CUSA etc.), no mesmo tipo (jogo/DLC/atualização/ROM);
//   etapa 'nome':   só quando o item não tem código: nome exato do arquivo ou do item (nunca outra região);
//   etapa 'url':    por último, o mesmo caminho do endereço antigo com outro host/token.
// Nunca chuta: se mais de um item serve e nada desempata, não devolve nada. O link novo tem que ser
// http(s) renovável e diferente do antigo.
function acharNaLista(entradas,alvo){
  const velha=alvo.urlVelha||'';
  const serve=url=>renovaPode(url)&&url!==velha;
  // tipo e console: um lado sem a informação não barra; os dois com ela têm que bater
  const consoleAlvo=consoleId(alvo.console||'');
  const tipoOk=e=>(!e.tipo||!alvo.tipo||e.tipo===alvo.tipo)&&(!consoleAlvo||!e.console||e.console===consoleAlvo);
  // escolhe um link da entrada: o de nome igual ao do arquivo, ou o único
  const escolhe=e=>{
    const ok=e.links.filter(serve);
    if(!ok.length)return '';
    const porNome=alvo.arquivo?ok.filter(u=>igual(folha(u),alvo.arquivo)):[];
    if(porNome.length)return porNome[0];
    return ok.length===1?ok[0]:'';
  };
  // varre os candidatos, desempatando por arquivo e por versão
  const decide=cands=>{
    if(!cands.length)return '';
    let c=cands;
    const porArquivo=alvo.arquivo?c.filter(e=>igual(e.arquivo,alvo.arquivo)||e.links.some(u=>igual(folha(u),alvo.arquivo))):[];
    if(porArquivo.length)c=porArquivo;
    else{
      const porVersao=alvo.versao?c.filter(e=>igual(e.versao,alvo.versao)):[];
      if(porVersao.length)c=porVersao;
    }
    const urls=[...new Set(c.map(escolhe).filter(Boolean))];
    // entradas que só trazem o link antigo (igual ao velho) não contam como "outra opção"
    const todas=[...new Set(c.flatMap(e=>e.links.filter(renovaPode)))];
    if(urls.length===1)return urls[0];
    if(urls.length>1&&c.length>1&&todas.length>1)return '';
    return urls[0]||'';
  };
  if(alvo.codigo){
    const url=decide(entradas.filter(e=>igual(e.codigo,alvo.codigo)&&tipoOk(e)));
    return url?{url,etapa:'codigo'}:(velhaPorCaminho()||null);
  }
  const porNome=entradas.filter(e=>tipoOk(e)&&((alvo.arquivo&&(igual(e.arquivo,alvo.arquivo)||e.links.some(u=>igual(folha(u),alvo.arquivo))))));
  let url=decide(porNome);
  if(!url&&alvo.nome)url=decide(entradas.filter(e=>tipoOk(e)&&igual(e.nome,alvo.nome)));
  if(url)return {url,etapa:'nome'};
  return velhaPorCaminho()||null;

  function velhaPorCaminho(){
    const p=caminho(velha);
    if(!velha||p.length<4)return null;
    for(const e of entradas)for(const u of e.links)if(serve(u)&&caminho(u)===p)return {url:u,etapa:'url'};
    return null;
  }
}

const rotuloLista=l=>String(l.rotulo||l.id||'lista');

// listas(alvo) → [{id,rotulo,tipo,ler:async()=>json}] na ordem de consulta.
// renovar({url,alvo,status}) → {url,lista,host,status} ou null. Cada lista é lida uma vez por chamada.
function createRenovador({listas,log=()=>{},ttl=30000,agora=Date.now}){
  const cache=new Map();
  async function ler(lista,fresco){
    const antes=cache.get(lista.id);
    if(!fresco&&antes&&agora()-antes.em<ttl)return antes.entradas;
    const entradas=extrairEntradas(await lista.ler(),lista.tipo||'');
    cache.set(lista.id,{em:agora(),entradas});
    return entradas;
  }
  async function renovar({url,alvo,status=0,fresco=false}){
    if(!renovaPode(url))return null;
    const quando=status?'HTTP '+status:'antes de baixar';
    let nome=null,porUrl=null;
    for(const lista of await listas(alvo)){
      let entradas;
      try{entradas=await ler(lista,fresco)}catch{continue}   // lista fora do ar: tenta a próxima
      const achou=acharNaLista(entradas,{...alvo,urlVelha:url});
      if(!achou)continue;
      const r={url:achou.url,lista:rotuloLista(lista),host:new URL(achou.url).hostname,status,quando};
      if(achou.etapa==='codigo'){log('[lume] renovar link: achado na lista '+r.lista+'; url nova de '+r.host+' ('+quando+')');return r}
      if(achou.etapa==='nome'&&!nome)nome=r;
      if(achou.etapa==='url'&&!porUrl)porUrl=r;
    }
    const r=nome||porUrl;
    if(r){log('[lume] renovar link: achado na lista '+r.lista+'; url nova de '+r.host+' ('+quando+')');return r}
    if(status)log('[lume] renovar link: item não achado nas listas (HTTP '+status+' antes)');
    return null;
  }
  return {renovar};
}

module.exports={renovaPode,codigoRenova,extrairEntradas,acharNaLista,createRenovador,CODIGOS_RENOVA,consoleId};
