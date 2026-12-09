// Catálogo da conta no Desktop: descobre o que mudou neste PC, junta com o que mudou nos outros aparelhos e envia.
// Protocolo e regras: docs/catalogo.md. Servidor: cloud/conta-catalogo.js. Teste: test/test-conta-catalogo.js.
//
// Registro = chave -> {t: hora da mudança, v: valor ou null, m: motivo}. Chaves:
//   c:<id> card · s:<id> fonte · f:<chave> favorito · x:<id> removido pela pessoa · k:<id> capa escolhida · l:<id> linha do rascunho do catálogo geral
// <userData>\acervo\conta\ base.json (última versão recebida) · pendentes.json (mudanças daqui ainda não enviadas: a fila sem internet)
//                          capas\<sha256>.(jpg|png) (capas escolhidas)
// Conta ligada a uma principal ("Minhas contas"): a lista é só leitura. A lista própria sai inteira para acervo\conta-<resumo> e volta ao desligar.
// Card que some da tela sem motivo conhecido NUNCA vira remoção: uma lista vazia neste PC não apaga nada na conta.
const fs=require('fs');
const fsp=fs.promises;
const path=require('path');
const crypto=require('crypto');
const zlib=require('zlib');
const os=require('os');

const ORIGEM='lume-oficial';
const DE_FORA=new Set(['addedAt','coverCheckedUntil','coverBroken','capaEscolhida','coverCatalogo','_p','_r','syncedAt','count','varredura','certeza','motivo','lojaDita']);
const ehObjeto=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function canonico(v,raiz=true){
  if(Array.isArray(v))return '['+v.map(x=>canonico(x,false)).join(',')+']';
  if(!ehObjeto(v))return JSON.stringify(v)??'null';
  return '{'+Object.keys(v).filter(k=>v[k]!==undefined&&!(raiz&&DE_FORA.has(k))).sort().map(k=>JSON.stringify(k)+':'+canonico(v[k],false)).join(',')+'}';
}
const vazio=v=>v===undefined||v===null||v===''||v===0||(Array.isArray(v)&&!v.length);
const igual=(a,b)=>(a??null)===(b??null)||(ehObjeto(a)&&ehObjeto(b)&&canonico(a)===canonico(b));
// a classificação (_p) só muda por uma regra mais nova (_r): dois PCs com versões diferentes do app não ficam se desfazendo
const regraNova=(novo,velho)=>ehObjeto(novo)&&ehObjeto(velho)&&(novo._r||0)>(velho._r||0)&&novo._p!==velho._p;

// Junta duas mudanças do mesmo registro. base = o que os dois tinham antes. Devolve {v,t,m,perdeu}.
function juntar(base,local,remoto,preferirLocal=false){
  if(igual(local.v,remoto.v))return {...(local.t>=remoto.t?local:remoto)};
  if(base&&igual(base.v,remoto.v))return {...local};
  if(base&&igual(base.v,local.v))return {...remoto};
  const localVence=local.t===remoto.t?preferirLocal:local.t>remoto.t,[vence,perde]=localVence?[local,remoto]:[remoto,local];
  if(!ehObjeto(local.v)||!ehObjeto(remoto.v))return {...vence,perdeu:perde};
  const b=ehObjeto(base?.v)?base.v:{},v={...vence.v};let choque=false;
  for(const k of new Set([...Object.keys(local.v),...Object.keys(remoto.v)])){
    const mv=vence.v[k],mp=perde.v[k],mb=b[k],ig=(x,y)=>canonico(x??null,false)===canonico(y??null,false);
    if(ig(mv,mp))continue;
    if(base?ig(mv,mb):vazio(mv)){if(mp===undefined)delete v[k];else v[k]=mp;continue}      // só o outro lado mexeu neste campo
    if(base?ig(mp,mb):vazio(mp))continue;
    if(!DE_FORA.has(k))choque=true;
  }
  return {t:Math.max(local.t,remoto.t),v,...(choque?{perdeu:perde}:{})};
}

const CAPA=/^(?:\/conta\/capa\/[0-9a-f]{64}\.(?:jpg|png)|\/catalog\/capa\/[0-9a-f]{64}\.(?:jpg|png|webp)|https:\/\/[^\s]{1,2000})$/i;
const nomeEspaco=c=>'conta-'+crypto.createHash('sha1').update(c).digest('hex').slice(0,12);
// imagem: transforma a origem da capa escolhida ({dados} | {url} | {chave do banco do dono}) em JPG ou PNG
// guarda: {guardarComo,trazer} do acervo.js, para trocar a lista junto com a conta
function createContaCatalogo({pasta,cloud,lista=()=>null,guarda={guardarComo(){},trazer(){}},imagem=async a=>a.dados,avisar=()=>{},agora=Date.now,esperaEnvio=4000,nomePc=()=>os.hostname()}){
  const arq=(...n)=>path.join(pasta(),'conta',...n);
  let base=null,pend=null,ultimo={em:0,erro:'',passo:''},rodando=null,denovo=false,timer=null,falhas=0,id='',contas=null;

  // ---------------------------------------------------------------- arquivos
  function grava(nome,dados){
    fs.mkdirSync(arq(),{recursive:true});
    const t=JSON.stringify(dados),f=arq(nome);
    fs.writeFileSync(f+'.tmp',t);
    if(fs.readFileSync(f+'.tmp','utf8')!==t){fs.rmSync(f+'.tmp',{force:true});throw new Error('Não consegui gravar a cópia da conta neste PC.')}
    fs.renameSync(f+'.tmp',f);
  }
  const le=(nome,nada)=>{let t;try{t=fs.readFileSync(arq(nome),'utf8')}catch(e){if(e.code==='ENOENT')return nada;throw e}try{return JSON.parse(t)}catch{fs.copyFileSync(arq(nome),arq(nome+'.estragado'));return nada}};
  function abre(){
    if(base)return;
    if(fs.existsSync(path.join(pasta(),'troca.json')))trocar();      // a troca de lista parou no meio: termina agora
    base={conta:'',versao:0,dif:0,iniciado:false,registros:{},aplicar:[],...le('base.json',{})};
    pend=le('pendentes.json',{});
    for(const [k,p] of Object.entries(pend))if(base.registros[k]&&igual(base.registros[k].v,p.v)&&!regraNova(p.v,base.registros[k].v))delete pend[k];
  }
  function aparelho(){
    if(id)return id;
    const f=path.join(pasta(),'aparelho.json');
    try{id=JSON.parse(fs.readFileSync(f,'utf8')).id}catch{}
    if(!/^[a-z0-9-]{8,60}$/i.test(id||'')){id=crypto.randomUUID();fs.mkdirSync(pasta(),{recursive:true});fs.writeFileSync(f,JSON.stringify({id}))}
    return id;
  }
  const hora=()=>agora()+(base.dif||0);                  // na hora do servidor: relógio errado de um PC não ganha do outro
  const reg=k=>pend[k]||base.registros[k];
  const valor=k=>reg(k)?.v??null;
  const todas=function*(tipo){for(const k of new Set([...Object.keys(base.registros),...Object.keys(pend)]))if(k[0]===tipo&&valor(k))yield k};
  const conta=tipo=>{let n=0;for(const _ of todas(tipo))n++;return n};

  // ---------------------------------------------------------------- troca de lista (outra conta, ou conta ligada/desligada)
  function mover(de,para){try{fs.renameSync(de,para)}catch{fs.cpSync(de,para,{recursive:true});fs.rmSync(de,{recursive:true,force:true,maxRetries:5,retryDelay:100})}}
  // Anota o que vai fazer e faz; cada passo pode ser repetido. A lista própria nunca é apagada; a recebida de outra conta, sim: ela mora lá.
  function trocar(novo){
    const nota=path.join(pasta(),'troca.json');
    if(novo){
      if(!base.segue)guarda.guardarComo(path.join('conta','lista-guardada.json'));
      fs.writeFileSync(nota+'.tmp',JSON.stringify(novo));fs.renameSync(nota+'.tmp',nota);
    }
    const t=JSON.parse(fs.readFileSync(nota,'utf8')),b=le('base.json',null),chegou=b&&b.conta===t.conta&&(b.segue||'')===t.segue;
    if(!chegou){
      if(fs.existsSync(arq())){
        if(b?.segue)fs.rmSync(arq(),{recursive:true,force:true,maxRetries:5,retryDelay:100});
        else{const velha=path.join(pasta(),nomeEspaco(b?.conta||'sem-conta'));if(fs.existsSync(velha))mover(velha,velha+'-'+agora());mover(arq(),velha)}
      }
      const guardada=path.join(pasta(),nomeEspaco(t.conta));
      if(!t.segue&&fs.existsSync(guardada))mover(guardada,arq());
      else{base={conta:t.conta,segue:t.segue,principal:t.principal,versao:0,dif:0,iniciado:true,registros:{},aplicar:[]};grava('base.json',base)}
    }
    guarda.trazer(path.join('conta','lista-guardada.json'));
    fs.rmSync(nota,{force:true});base=null;pend=null;abre();
  }
  // favoritos são de cada conta: os marcados enquanto a lista é a da principal esperam a lista própria voltar
  const arqFav=()=>path.join(pasta(),'favoritos-espera.json'),leFav=()=>{try{return JSON.parse(fs.readFileSync(arqFav(),'utf8'))}catch{return {}}};
  function trazerFavoritos(){
    const todos=leFav(),meus=todos[base.conta];if(!meus)return;
    for(const [k,r] of Object.entries(meus))por(k,r.v,{t:r.t});
    grava('pendentes.json',pend);delete todos[base.conta];fs.writeFileSync(arqFav(),JSON.stringify(todos));
  }
  const soLe=()=>'Esta conta só recebe a lista. Quem muda é a conta '+(base.principal||'principal')+'.';

  // ---------------------------------------------------------------- o que mudou neste PC
  function por(k,v,{t=hora(),m}={}){
    const b=base.registros[k];
    if(igual(v,b?.v??null)&&!regraNova(v,b?.v)){if(pend[k]){delete pend[k];return true}return false}
    if(pend[k]&&igual(pend[k].v,v)&&!regraNova(v,pend[k].v))return false;
    pend[k]={t,v,...(m?{m}:{})};return true;
  }
  const limpo=item=>{const v={...item};if(v.capaEscolhida)v.cover=v.coverCatalogo||'';for(const k of ['id','capaEscolhida','coverCatalogo','coverBroken'])delete v[k];return v};
  // Confere a lista gravada com o que a conta conhece. Só acrescenta e altera; remover é sempre um pedido à parte (retirar/ocultar).
  function observar(dados=lista()){
    abre();if(!dados||base.segue)return false;
    const espera=new Set(base.aplicar),t=base.iniciado?hora():1;let mudou=false;       // na primeira vez não se sabe a data: conta como antigo
    for(const item of dados.itens||[]){
      if(!item?.id||(item.sourceId||'')===ORIGEM)continue;
      const k='c:'+item.id;if(espera.has(k)||espera.has('x:'+item.id)||valor('x:'+item.id))continue;
      if(por(k,limpo(item),{t}))mudou=true;
    }
    for(const f of dados.fontes||[]){
      if(!f?.id||f.isDefault||f.kind==='oficial'||f.id===ORIGEM)continue;
      const k='s:'+f.id;if(espera.has(k))continue;
      const {id:_,syncedAt,count,...v}=f;if(por(k,v,{t}))mudou=true;
    }
    if(!base.iniciado){base.iniciado=true;grava('base.json',base)}
    if(mudou){grava('pendentes.json',pend);logo()}
    return mudou;
  }
  function mudar(lista){                                   // [{k,v,m}]
    abre();let n=0;
    if(base.segue){
      const f=lista.filter(x=>/^f:./.test(x.k));if(!f.length)return 0;
      const todos=leFav(),meus=todos[base.conta]||={};for(const {k,v} of f)meus[k]={t:hora(),v:v??null};
      fs.writeFileSync(arqFav(),JSON.stringify(todos));return f.length;
    }
    for(const {k,v,m} of lista)if(/^[cxsfkl]:./.test(k)&&(k[0]!=='k'||!v||CAPA.test(v.capa||''))&&por(k,v??null,{m}))n++;
    if(n){grava('pendentes.json',pend);logo()}
    return n;
  }
  function rascunho(linhas){                               // todas as diferenças do rascunho do dono para o catálogo geral
    abre();if(base.segue)throw new Error(soLe());const l=[];
    for(const [idl,v] of Object.entries(linhas||{}))l.push({k:'l:'+idl,v});
    for(const k of todas('l'))if(!Object.hasOwn(linhas||{},k.slice(2)))l.push({k,v:null});
    return mudar(l);
  }

  // ---------------------------------------------------------------- capas escolhidas
  const nomeCapa=c=>(/^\/conta\/capa\/([0-9a-f]{64}\.(?:jpg|png))$/.exec(c||'')||[])[1]||'';
  async function guardarCapa(dados){
    dados=Buffer.from(dados);const h=dados.subarray(0,4).toString('hex'),tipo=h==='89504e47'?'png':h.startsWith('ffd8ff')?'jpg':'';
    if(!tipo||dados.length>3*1024*1024)throw new Error('A capa precisa ser JPG ou PNG de até 3 MB.');
    const nome=crypto.createHash('sha256').update(dados).digest('hex')+'.'+tipo;
    await fsp.mkdir(arq('capas'),{recursive:true});await fsp.writeFile(arq('capas',nome+'.tmp'),dados);await fsp.rename(arq('capas',nome+'.tmp'),arq('capas',nome));
    return '/conta/capa/'+nome;
  }
  async function capa(caminho){
    const nome=nomeCapa(caminho);if(!nome)return null;
    try{return await fsp.readFile(arq('capas',nome))}catch{}
    if(!cloud.connected())return null;
    const r=await cloud.call('GET','/conta/capa/'+nome,{raw:true});
    if(!r.ok){const e=new Error('HTTP '+r.status);e.status=r.status;e.retry=r.headers.get('retry-after');throw e}
    const b=Buffer.from(await r.arrayBuffer());
    if(crypto.createHash('sha256').update(b).digest('hex')!==nome.slice(0,64))throw new Error('capa incompleta');
    await guardarCapa(b);return b;
  }

  // ---------------------------------------------------------------- proteção: remoção grande só com resposta da pessoa
  const demais=(n,total)=>n>Math.max(50,total*0.2);
  const visivel=k=>valor(k)&&!valor('x:'+k.slice(2));
  // ids de cards que sairiam (menos os que entram na mesma leva); 'oficial' = as fontes antigas saíram porque o catálogo geral entrou
  function saldo(lista,temAntes){
    let saem=[],entram=0;
    for(const [k,r] of lista){
      if(k[0]==='c'){if(!r.v&&r.m!=='oficial'&&temAntes(k))saem.push(k);else if(r.v&&!temAntes(k))entram++}
      else if(k[0]==='x'&&r.v&&temAntes('c:'+k.slice(2)))saem.push(k);
    }
    return {saem,n:saem.length-entram};
  }

  // ---------------------------------------------------------------- receber
  async function receber(){
    const r=await cloud.call('GET','/conta/catalogo'+(base.versao?'?desde='+base.versao:''),{timeout:300000});
    if(!ehObjeto(r.registros)||!Number.isInteger(r.versao))throw new Error('O servidor respondeu uma lista incompleta.');
    if(r.lista!==contas.lista)throw new Error('A ligação entre as contas mudou agora. Vou conferir de novo.');
    base.dif=Number(r.agora)?Number(r.agora)-agora():0;
    if(base.segue){                                         // a principal manda: aqui não há o que juntar nem perguntar
      const antes=Object.fromEntries(Object.keys(r.completo?{...base.registros,...r.registros}:r.registros).map(k=>[k,valor(k)]));
      if(r.completo)base.registros={};
      for(const [k,{n:_,...rem}] of Object.entries(r.registros))base.registros[k]=rem;
      base.aplicar=[...new Set([...base.aplicar,...Object.keys(antes).filter(k=>!igual(antes[k],valor(k)))])];
      base.versao=r.versao;grava('base.json',base);return [];
    }
    const novos=Object.entries(r.registros),primeira=base.versao===0,total=conta('c');
    if(base.versao&&r.completo){                            // o servidor voltou no tempo: o que só este PC conhece é enviado de novo
      for(const [k,b] of Object.entries(base.registros))if(!r.registros[k]&&!pend[k])pend[k]={t:b.t,v:b.v,...(b.m?{m:b.m}:{})};
      base.registros={};
    }
    if(!novos.length){base.versao=r.versao;return []}
    const s=saldo(novos,visivel),fixos=new Set();
    if(demais(s.n,total)&&base.aceita!==r.versao){
      if(base.manter!==r.versao){base.pergunta={tipo:'receber',total:s.saem.length,de:total,versao:r.versao};grava('base.json',base);throw Object.assign(new Error('espera resposta'),{pergunta:true})}
      for(const k of s.saem){fixos.add(k);pend[k]={t:hora(),v:k[0]==='x'?null:valor(k)}}      // "manter": a lista deste PC volta para a conta
    }
    const maior=primeira&&total>novos.filter(([k,x])=>k[0]==='c'&&x.v).length;
    const aplicar=new Set(base.aplicar),perdidas=[];
    for(const [k,{n:_,...rem}] of novos){
      const antes=valor(k),p=pend[k];
      if(p&&!fixos.has(k)){
        const j=juntar(base.registros[k],p,rem,maior),{perdeu,...fica}=j;
        if(perdeu)perdidas.push({k,v:perdeu.v,t:perdeu.t});
        if(igual(fica.v,rem.v)&&!regraNova(fica.v,rem.v))delete pend[k];else pend[k]=fica;
      }
      base.registros[k]=rem;
      if(!igual(antes,valor(k)))aplicar.add(k);
    }
    base.versao=r.versao;base.aplicar=[...aplicar];delete base.pergunta;
    grava('pendentes.json',pend);grava('base.json',base);
    return perdidas;
  }

  // ---------------------------------------------------------------- uma rodada
  const passo=p=>{ultimo.passo=p;avisar('conta-catalogo',estado())};
  async function rodada({pedida}={}){
    abre();
    if(!cloud.connected())return {parado:'sem-conta'};
    const eu=cloud.contaId();if(!eu)return {parado:'sem-conta'};
    contas=await cloud.call('GET','/conta/contas');
    const segue=contas.principal?contas.lista:'';
    if(!base.conta){base.conta=eu;grava('base.json',base)}
    if(base.conta!==eu||(base.segue||'')!==segue){
      // entre duas listas próprias a pessoa escolhe; conta ligada ou desligada já foi uma escolha dela: a tela troca sozinha
      base.pergunta=segue||base.segue?{tipo:'ligacao',principal:contas.principal?.conta||''}:{tipo:'outra-conta',total:conta('c')};
      return {parado:'pergunta'};
    }
    if(/^(?:outra-conta|ligacao)$/.test(base.pergunta?.tipo))delete base.pergunta;
    if(base.segue)base.principal=contas.principal.conta;else trazerFavoritos();
    observar();
    let substituidas=[...(base.substituidas||[])];
    for(let volta=0;volta<8;volta++){
      passo('Conferindo a conta…');
      const novas=await receber();
      if(base.segue)break;
      if(novas.length){substituidas.push(...novas);base.substituidas=substituidas;grava('base.json',base)}
      const envio={...pend};
      if(!Object.keys(envio).length&&!substituidas.length)break;
      const s=saldo(Object.entries(envio),k=>Boolean(base.registros[k]?.v&&!base.registros['x:'+k.slice(2)]?.v)),daConta=Object.entries(base.registros).filter(([k,r])=>k[0]==='c'&&r.v).length;
      if(demais(s.n,daConta)&&!base.enviaRemocao){base.pergunta={tipo:'enviar',total:s.saem.length,de:daConta};grava('base.json',base);throw Object.assign(new Error('espera resposta'),{pergunta:true})}
      const capas=[...new Set(Object.entries(envio).filter(([k,r])=>k[0]==='k'&&r.v).map(([,r])=>nomeCapa(r.v.capa)).filter(Boolean))].filter(n=>!(base.capasNaConta||[]).includes(n));
      for(const [i,nome] of capas.entries()){
        passo('Enviando capas: '+(i+1)+' de '+capas.length);
        let dados;try{dados=await fsp.readFile(arq('capas',nome))}catch{continue}
        await cloud.call('PUT','/conta/capa',{body:dados,headers:{'content-type':'application/octet-stream'},timeout:120000});
        base.capasNaConta=[...(base.capasNaConta||[]),nome];
      }
      const n=Object.keys(envio).length;passo('Enviando '+n.toLocaleString('pt-BR')+(n===1?' mudança…':' mudanças…'));
      const corpo=zlib.gzipSync(Buffer.from(JSON.stringify({base:base.versao,mudancas:envio,substituidas})));
      let r;
      try{r=await cloud.call('POST','/conta/catalogo',{body:corpo,headers:{'content-type':'application/json','content-encoding':'gzip','x-lume-aparelho':aparelho()},timeout:900000})}
      catch(e){if(e.status===409)continue;throw e}            // outro aparelho enviou antes: recebe, junta e tenta de novo
      for(const [k,p] of Object.entries(envio)){base.registros[k]=p;if(pend[k]===p)delete pend[k]}
      base.versao=r.versao;substituidas=[];delete base.substituidas;delete base.pergunta;delete base.enviaRemocao;
      grava('base.json',base);grava('pendentes.json',pend);
      if(!Object.keys(pend).length)break;
    }
    if(base.aplicar.length)avisar('conta-catalogo-aplicar',{total:base.aplicar.length});
    else await confirmar();
    ultimo={...ultimo,em:agora(),erro:'',passo:''};falhas=0;
    return {ok:true};
  }
  async function confirmar(){
    if(!base.versao||base.avisada===base.versao&&base.avisadaEm>agora()-864e5)return;
    await cloud.call('POST','/conta/catalogo/recebido',{body:{aparelho:aparelho(),nome:String(nomePc()).slice(0,40),versao:base.versao,lista:contas.lista,itens:conta('c')}});
    base.avisada=base.versao;base.avisadaEm=agora();grava('base.json',base);
  }
  function sincronizar(op={}){
    if(rodando){denovo=true;return rodando}
    clearTimeout(timer);timer=null;
    rodando=(async()=>{
      let r;
      try{do{denovo=false;r=await rodada(op)}while(denovo)}
      catch(e){
        if(e.pergunta)r={parado:'pergunta'};
        else{
          falhas++;if(e.status===401)await cloud.sessionLost?.();
          ultimo.erro=e.status===404?'O servidor ainda não tem o catálogo da conta. Suas mudanças ficam guardadas neste PC.':e.offline?'Sem internet. Suas mudanças ficam guardadas neste PC e vão sozinhas depois.':e.message;
          r={erro:ultimo.erro};
          if(!e.status||e.status>=500||e.status===429)logo(Math.min(30*60e3,30e3*2**Math.min(falhas,6)));
        }
      }finally{rodando=null;ultimo.passo='';avisar('conta-catalogo',estado())}
      return r;
    })();
    return rodando;
  }
  function logo(ms=esperaEnvio){if(!cloud.connected())return;clearTimeout(timer);timer=setTimeout(()=>sincronizar().catch(()=>{}),ms);timer.unref?.()}

  // ---------------------------------------------------------------- o que a tela pede
  function estado(){
    abre();
    return {aparelho:aparelho(),conectado:cloud.connected(),versao:base.versao,cards:conta('c'),pendentes:Object.keys(pend).length,aplicar:base.aplicar.length,removidos:conta('x'),pergunta:base.pergunta||null,
      enviando:Boolean(rodando),passo:ultimo.passo,em:ultimo.em,erro:ultimo.erro,iniciado:base.iniciado,principal:base.segue?base.principal:'',contas};
  }
  // o que a tela precisa já na abertura, antes de qualquer pedido à internet
  function inicio(){
    abre();const m=t=>Object.fromEntries([...todas(t)].map(k=>[k.slice(2),valor(k)]));
    return {removidos:m('x'),capas:Object.fromEntries(Object.entries(m('k')).map(([k,v])=>[k,v.capa])),linhas:m('l'),favoritos:m('f'),principal:base.segue?base.principal:''};
  }
  const pegar=()=>{abre();return base.aplicar.map(k=>({k,v:valor(k),m:reg(k)?.m||''}))};
  async function aplicado(chaves){                          // a tela já gravou a lista com estas mudanças
    abre();const s=new Set(chaves);base.aplicar=base.aplicar.filter(k=>!s.has(k));grava('base.json',base);
    if(!base.aplicar.length&&cloud.connected())await confirmar().catch(()=>{});
    avisar('conta-catalogo',estado());return true;
  }
  const valores=ids=>{abre();return Object.fromEntries((ids||[]).map(i=>[i,valor('c:'+i)]).filter(([,v])=>v))};
  async function responder(escolha){
    abre();const p=base.pergunta;if(!p)return estado();
    if(p.tipo==='receber')base[escolha==='manter'?'manter':'aceita']=p.versao;
    else if(p.tipo==='enviar'){
      if(escolha==='aceitar')base.enviaRemocao=true;
      else{const volta=saldo(Object.entries(pend),k=>Boolean(base.registros[k]?.v)).saem;for(const k of volta)delete pend[k];base.aplicar=[...new Set([...base.aplicar,...volta])];grava('pendentes.json',pend)}
    }else if(p.tipo==='outra-conta'||p.tipo==='ligacao'){
      if(escolha==='juntar'&&p.tipo==='outra-conta'){
        const tudo={};for(const k of new Set([...Object.keys(base.registros),...Object.keys(pend)]))if(valor(k))tudo[k]={t:1,v:valor(k)};
        fs.cpSync(arq(),path.join(pasta(),nomeEspaco(base.conta)),{recursive:true});
        base={conta:cloud.contaId(),versao:0,dif:0,iniciado:true,registros:{},aplicar:[]};pend=tudo;grava('pendentes.json',pend);
      }else{
        const eu=cloud.contaId();if(!eu||!contas)return estado();
        trocar({conta:eu,segue:contas.principal?contas.lista:'',principal:contas.principal?.conta||''});
      }
    }
    if(base.pergunta)delete base.pergunta;
    grava('base.json',base);logo(0);return estado();
  }
  const servidor=(m,r,o)=>cloud.call(m,r,o).catch(e=>{throw new Error(e.status===404&&/^(?:Rota|HTTP)/.test(e.message)?'O servidor ainda não tem essa função.':e.message)});
  async function pedido(acao,a={}){
    switch(acao){
      case 'estado':return estado();
      case 'mudar':return mudar(Array.isArray(a.lista)?a.lista:[]);
      case 'rascunho':return rascunho(a.linhas);
      case 'pegar':return pegar();
      case 'aplicado':return aplicado(a.chaves||[]);
      case 'valores':return valores(a.ids);
      case 'contas':return contas=await servidor('GET','/conta/contas');
      case 'contas-codigo':return servidor('POST','/conta/contas/codigo',{body:{}});
      case 'contas-ligar':await sincronizar();await servidor('POST','/conta/contas/ligar',{body:{codigo:String(a.codigo||'')}});return {...await sincronizar(),estado:estado()};
      case 'contas-desligar':await servidor('POST','/conta/contas/desligar',{body:{id:String(a.id||'')}});return {...await sincronizar(),estado:estado()};
      case 'capa':{abre();if(base.segue)throw new Error(soLe());const b=await imagem(a);if(!b)throw new Error('Não consegui abrir essa imagem.');return guardarCapa(b)}
      case 'enviar':return {...await sincronizar({pedida:true}),estado:estado()};
      case 'aparelhos':return servidor('GET','/conta/catalogo/aparelhos');
      case 'resumo':return servidor('GET','/conta/catalogo/resumo',{timeout:120000});
      case 'copias':return servidor('GET','/conta/catalogo/copias');
      case 'voltar':{await servidor('POST','/conta/catalogo/voltar',{body:{versao:Number(a.versao)||0}});abre();base.aceita=base.versao+1;return {...await sincronizar(),estado:estado()}}
      case 'substituidas':return servidor('GET','/conta/catalogo/substituidas');
      default:throw new Error('Pedido desconhecido.');
    }
  }
  return {estado,inicio,observar,mudar,rascunho,sincronizar,logo,pegar,aplicado,responder,capa,guardarCapa,pedido,parar(){clearTimeout(timer)},aparelho};
}
module.exports={createContaCatalogo,juntar,canonico,igual,ORIGEM};
