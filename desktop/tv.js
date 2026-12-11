// 3.2.0 — TV (IPTV por lista M3U), parte do processo principal.
// - Guarda as listas que a pessoa cadastrou em <userData>/tv (listas.json + uma cópia de cada .m3u). Nada vai para o servidor.
// - Baixa a lista pelo próprio PC e lê com app/tv-m3u.js. Lista com mais de 1 dia é atualizada ao abrir a aba TV.
// - Esquema lume-tv://canal/?u=<endereço>&ua=&r=  : o tocador (hls.js/mpegts.js) pede cada pedaço por aqui.
//   O PC busca direto no endereço do canal (sem CORS, com o User-Agent/Referer da lista) e devolve para a tela.
//   Playlist HLS volta com endereços completos (absolutizarPlaylist), calculados depois de seguir redirecionamentos.
const fs=require('fs');
const fsp=fs.promises;
const path=require('path');
const crypto=require('crypto');
const {lerM3u,absolutizarPlaylist}=require('./app/tv-m3u');
const {classifica,temporadas}=require('./app/tv-secoes');

const ESQUEMA='lume-tv';
const UA_PADRAO='VLC/3.0.20 LibVLC/3.0.20';          // muitas listas só respondem a tocadores conhecidos
const UM_DIA=24*60*60*1000;
const LISTA_MAX=150*1024*1024;
const PLAYLIST_MAX=8*1024*1024;
const COPIAR=['content-type','content-length','content-range','accept-ranges','cache-control','last-modified','etag'];

const ehHttp=u=>/^https?:\/\//i.test(String(u||''));
const pareceHls=(url,tipo)=>/mpegurl/i.test(tipo||'')||/\.m3u8?(\?|$)/i.test(String(url||''));

// conta (opcional): {conectada(), listar(), adicionar({nome,url}), remover(id)} — listas guardadas na conta Lume (cloud/tv-listas.js).
function createTv({pasta,fetch,agora=()=>Date.now(),lerArquivo=p=>fsp.readFile(p,'utf8'),conta=null}){
  const dir=()=>pasta();
  const arquivoListas=()=>path.join(dir(),'listas.json');
  const arquivoM3u=id=>path.join(dir(),id+'.m3u');
  const lidas=new Map();                               // id -> {quando, dados}
  const separadas=new WeakMap();                       // dados -> classificação (ao vivo / filmes / séries), feita uma vez só

  async function listas(){
    try{const l=JSON.parse(await fsp.readFile(arquivoListas(),'utf8'));return Array.isArray(l)?l:[]}catch{return []}
  }
  async function grava(l){await fsp.mkdir(dir(),{recursive:true});await fsp.writeFile(arquivoListas(),JSON.stringify(l,null,1))}
  const naConta=()=>Boolean(conta?.conectada());

  // 3.2.1: traz as listas da conta Lume (cadastradas em outro aparelho ou na página /tv) e tira as que saíram de lá.
  // Sem conta ou sem internet, fica o que já está no PC.
  async function sincroniza(){
    let todas=await listas();
    if(!naConta())return todas;
    let remotas;try{remotas=await conta.listar()}catch{return todas}
    if(!Array.isArray(remotas))return todas;
    const ids=new Set(remotas.map(r=>r.id));let mudou=false;
    for(const l of todas.filter(l=>l.contaId&&!ids.has(l.contaId))){await fsp.rm(arquivoM3u(l.id),{force:true});lidas.delete(l.id);mudou=true}
    todas=todas.filter(l=>!l.contaId||ids.has(l.contaId));
    for(const r of remotas){
      if(!ehHttp(r.url))continue;
      const ja=todas.find(l=>l.contaId===r.id);
      if(!ja){todas.push({id:'c'+r.id,nome:r.nome,url:r.url,contaId:r.id,atualizada:0,total:0,erro:''});mudou=true}
      else if(ja.nome!==r.nome||ja.url!==r.url){if(ja.url!==r.url)ja.atualizada=0;ja.nome=r.nome;ja.url=r.url;mudou=true}
    }
    if(mudou)await grava(todas);
    return todas;
  }

  async function baixaTexto(url){
    const res=await fetch(url,{headers:{'User-Agent':UA_PADRAO}});
    if(!res.ok)throw new Error('A lista respondeu com erro '+res.status+'.');
    const texto=await res.text();
    if(texto.length>LISTA_MAX)throw new Error('A lista é grande demais.');
    return texto;
  }
  async function trazTexto(lista){return lista.url?baixaTexto(lista.url):lerArquivo(lista.arquivo)}

  function confere(texto){
    const dados=lerM3u(texto);
    if(!dados.canais.length)throw new Error('Não achei nenhum canal nessa lista. Confira o endereço.');
    return dados;
  }

  async function atualiza(id){
    const todas=await listas(),lista=todas.find(l=>l.id===id);
    if(!lista)throw new Error('Lista não encontrada.');
    try{
      const texto=await trazTexto(lista),dados=confere(texto);
      await fsp.mkdir(dir(),{recursive:true});await fsp.writeFile(arquivoM3u(id),texto);
      Object.assign(lista,{atualizada:agora(),total:dados.canais.length,erro:''});
      lidas.set(id,{quando:lista.atualizada,dados});
    }catch(error){lista.erro=String(error?.message||error);await grava(todas);throw error}
    await grava(todas);
    return lista;
  }

  async function adiciona({nome,url,arquivo,guardarNaConta}){
    url=String(url||'').trim();
    if(url&&!ehHttp(url))throw new Error('O endereço da lista precisa começar com http:// ou https://');
    if(!url&&!arquivo)throw new Error('Coloque o endereço da lista ou escolha um arquivo .m3u.');
    const todas=await listas();
    let id=crypto.randomUUID().slice(0,8);
    const lista={id,nome:String(nome||'').trim()||'Minha lista '+(todas.length+1),...(url?{url}:{arquivo}),atualizada:0,total:0,erro:''};
    const texto=await trazTexto(lista),dados=confere(texto);          // lista com erro nem entra
    if(guardarNaConta&&url&&naConta()){                                // vai para a conta: aparece no Bartop e nos outros PCs
      let r;try{r=await conta.adicionar({nome:lista.nome,url})}catch(error){throw new Error('A lista abriu, mas não deu para guardar na conta agora: '+String(error?.message||error))}
      const remota=r?.lista;if(!remota?.id)throw new Error('A conta Lume não respondeu como esperado.');
      const ja=todas.find(l=>l.contaId===remota.id);if(ja)return ja;
      Object.assign(lista,{id:id='c'+remota.id,nome:remota.nome,contaId:remota.id});
    }
    await fsp.mkdir(dir(),{recursive:true});await fsp.writeFile(arquivoM3u(id),texto);
    Object.assign(lista,{atualizada:agora(),total:dados.canais.length});
    lidas.set(id,{quando:lista.atualizada,dados});
    todas.push(lista);await grava(todas);
    return lista;
  }

  async function remove(id){
    const lista=(await listas()).find(l=>l.id===id);
    if(lista?.contaId&&naConta())await conta.remover(lista.contaId);   // some também dos outros aparelhos da conta
    await grava((await listas()).filter(l=>l.id!==id));lidas.delete(id);
    await fsp.rm(arquivoM3u(id),{force:true});
  }

  // Canais de uma lista. Velha (mais de 1 dia) tenta atualizar; sem internet, fica a cópia guardada.
  async function canais(id){
    let lista=(await listas()).find(l=>l.id===id);
    if(!lista)throw new Error('Lista não encontrada.');
    if(agora()-(lista.atualizada||0)>UM_DIA){try{lista=await atualiza(id)}catch{}}
    const guardada=lidas.get(id);
    if(guardada&&guardada.quando===lista.atualizada)return guardada.dados;
    const dados=lerM3u(await fsp.readFile(arquivoM3u(id),'utf8'));
    lidas.set(id,{quando:lista.atualizada,dados});
    return dados;
  }


  // 3.3.0: a lista de 300 mil itens fica aqui no processo principal; a tela só recebe o resumo e as páginas que pede.
  async function separa(id){
    const dados=await canais(id);
    let s=separadas.get(dados);
    if(!s){
      s=classifica(dados);
      const tipos=new Uint8Array(dados.canais.length),porUrl=new Map();       // 1 ao vivo, 2 filme (série fica 0)
      for(const i of s.aoVivo)tipos[i]=1;
      for(const i of s.filmes)tipos[i]=2;
      s.secaoDe=tipos;s.porUrl=porUrl;s.porChave=new Map(s.series.map((x,k)=>[x.chave,k]));
      dados.canais.forEach((c,i)=>{if(!porUrl.has(c.url))porUrl.set(c.url,i)});
      separadas.set(dados,s);
    }
    return {dados,s};
  }
  const nTemporadas=serie=>{let n=0,ultima=null;for(const e of serie.eps)if(e.t!==ultima){n++;ultima=e.t}return n};
  const itemCanal=(c,i)=>{const o={i,nome:c.nome,logo:c.logo,grupo:c.grupo,url:c.url,chave:c.url};if(c.ua)o.ua=c.ua;if(c.referer)o.referer=c.referer;return o};

  // Resumo para a tela inicial: quantos de cada tipo e as pastas de cada um (com contagem).
  async function resumo(id){
    const {s}=await separa(id);
    return {
      aoVivo:{total:s.aoVivo.length,pastas:s.pastas.aoVivo},
      filmes:{total:s.filmes.length,pastas:s.pastas.filmes},
      series:{total:s.series.length,episodios:s.episodios,pastas:s.pastas.series}
    };
  }

  // Uma página de uma seção. secao: 'aoVivo' | 'filmes' | 'series'. pasta (opcional) filtra pela pasta.
  // chaves (opcional, para Favoritos e Vistos) = endereços (canais/filmes) ou chaves de série; vale a ordem dada.
  async function secao({id,secao:nome,pasta,busca,chaves,de=0,ate=200}){
    const {dados,s}=await separa(id);
    if(!['aoVivo','filmes','series'].includes(nome))throw new Error('Seção desconhecida.');
    de=Math.max(0,Number(de)||0);ate=Math.min(Number(ate)||0,de+500);
    const q=String(busca||'').trim().toLowerCase();
    const ehSerie=nome==='series',numero=nome==='aoVivo'?1:2;
    let base;                                                               // posições (canais) ou números de série
    if(Array.isArray(chaves)){
      base=[];
      for(const ch of chaves){
        if(ehSerie){const k=s.porChave.get(ch);if(k!==undefined)base.push(k)}
        else{const i=s.porUrl.get(ch);if(i!==undefined&&s.secaoDe[i]===numero)base.push(i)}
      }
    }else base=ehSerie?null:s[nome];
    const nomeDe=x=>ehSerie?s.series[x].nome:dados.canais[x].nome;
    const pastaDe=x=>ehSerie?s.series[x].pasta:dados.canais[x].grupo;
    const passa=x=>(typeof pasta!=='string'||pastaDe(x)===pasta)&&(!q||nomeDe(x).toLowerCase().includes(q));
    const todos=[];
    if(base)for(const x of base){if(passa(x))todos.push(x)}
    else for(let k=0;k<s.series.length;k++){if(passa(k))todos.push(k)}
    const itens=todos.slice(de,ate).map(x=>{
      if(!ehSerie)return itemCanal(dados.canais[x],x);
      const e=s.series[x];
      return {k:x,nome:e.nome,logo:e.logo,pasta:e.pasta,eps:e.eps.length,temporadas:nTemporadas(e),chave:e.chave};
    });
    return {total:todos.length,itens};
  }

  // Temporadas e episódios de uma série.
  async function serie(id,k){
    const {dados,s}=await separa(id),e=s.series[k];
    if(!e)throw new Error('Série não encontrada.');
    return {k,nome:e.nome,logo:e.logo,pasta:e.pasta,chave:e.chave,
      temporadas:temporadas(e).map(t=>({n:t.n,eps:t.eps.map(x=>({...itemCanal(dados.canais[x.i],x.i),e:x.e}))}))};
  }

  // lume-tv://canal/?u=...  → busca no endereço do canal e devolve com Access-Control-Allow-Origin.
  async function responde(request){
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET, HEAD, OPTIONS'}});
    const pedido=new URL(request.url),alvo=pedido.searchParams.get('u');
    if(!ehHttp(alvo))return new Response('endereço inválido',{status:400});
    const headers={'User-Agent':pedido.searchParams.get('ua')||UA_PADRAO};
    const ref=pedido.searchParams.get('r');if(ref)headers.Referer=ref;
    const range=request.headers.get('range');if(range)headers.Range=range;
    let res;
    try{res=await fetch(alvo,{headers,redirect:'follow',signal:request.signal})}
    catch(error){return new Response(String(error?.message||error),{status:502,headers:{'Access-Control-Allow-Origin':'*'}})}
    const h=new Headers({'Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'Content-Length, Content-Range, Content-Type'});
    for(const nome of COPIAR){const v=res.headers.get(nome);if(v)h.set(nome,v)}
    const tipo=res.headers.get('content-type')||'';
    const tamanho=Number(res.headers.get('content-length')||0);
    if(res.ok&&pareceHls(alvo,tipo)&&!(tamanho>PLAYLIST_MAX)){
      const texto=await res.text();
      if(texto.trimStart().startsWith('#EXTM3U')){
        const corpo=absolutizarPlaylist(texto,res.url||alvo);
        h.delete('content-length');h.delete('content-range');
        return new Response(corpo,{status:res.status,headers:h});
      }
      h.delete('content-length');
      return new Response(texto,{status:res.status,headers:h});
    }
    return new Response(res.body,{status:res.status,headers:h});
  }

  return {listas,sincroniza,naConta,adiciona,atualiza,remove,canais,resumo,secao,serie,responde};
}

// conta: o cloud-sync.js (call/connected/status). As listas da conta passam pelo servidor só como nome e endereço.
function registerTv({app,ipcMain,net,session,dialog,shell,getWindow,cloud=()=>null}){
  const conta={
    conectada:()=>Boolean(cloud()?.connected()),
    listar:async()=>(await cloud().call('GET','/tv/listas')).listas||[],
    adicionar:dados=>cloud().call('POST','/tv/listas',{body:dados}),
    remover:id=>cloud().call('POST','/tv/listas/remover',{body:{id}})
  };
  const pagina=()=>{const base=cloud()?.status?.().apiUrl;return base?base+'/tv':''};
  const tv=createTv({pasta:()=>path.join(app.getPath('userData'),'tv'),fetch:(url,opts)=>net.fetch(url,opts),conta});
  session.defaultSession.protocol.handle(ESQUEMA,request=>tv.responde(request));
  ipcMain.handle('tv-listas',async()=>({listas:await tv.sincroniza(),conta:tv.naConta(),pagina:pagina()}));
  ipcMain.handle('tv-abrir-pagina',()=>{const p=pagina();if(p)shell.openExternal(p);return Boolean(p)});
  ipcMain.handle('tv-adicionar',async(_e,dados)=>{
    dados={...(dados||{})};
    if(dados.escolherArquivo){
      const win=getWindow();
      const r=await dialog.showOpenDialog(win,{title:'Escolher lista de canais',properties:['openFile'],filters:[{name:'Lista de canais',extensions:['m3u','m3u8','txt']}]});
      if(r.canceled||!r.filePaths[0])return null;
      dados={nome:dados.nome||path.basename(r.filePaths[0]).replace(/\.[^.]+$/,''),arquivo:r.filePaths[0]};
    }
    return tv.adiciona(dados);
  });
  ipcMain.handle('tv-atualizar',(_e,id)=>tv.atualiza(id));
  ipcMain.handle('tv-remover',(_e,id)=>tv.remove(id));
  ipcMain.handle('tv-canais',(_e,id)=>tv.canais(id));
  ipcMain.handle('tv-resumo',(_e,id)=>tv.resumo(id));
  ipcMain.handle('tv-secao',(_e,pedido)=>tv.secao(pedido||{}));
  ipcMain.handle('tv-serie',(_e,id,k)=>tv.serie(id,k));
  // Tela cheia do Windows enquanto o canal está em tela cheia; ao sair, volta como estava.
  const telaCheia=telaCheiaTv(getWindow);
  ipcMain.handle('tv-tela-cheia',(_e,pedido)=>telaCheia(pedido));
  return tv;
}

// 3.4.0: a janela fica em tela cheia enquanto alguém pede: o modo TV (a aba inteira) e o vídeo (canal ou filme).
// Fechar o vídeo não tira a tela cheia do modo TV; quando o último sai, a janela volta como estava antes.
// pedido: {quem:'modo'|'video', on} (true/false sozinho vale como o vídeo, como na 3.2.0).
function telaCheiaTv(getWindow){
  const quem=new Set();let antes=null;
  return pedido=>{
    const p=pedido&&typeof pedido==='object'?pedido:{quem:'video',on:Boolean(pedido)};
    const win=getWindow();if(!win||win.isDestroyed())return false;
    const k=p.quem==='modo'?'modo':'video';
    if(p.on){if(!quem.size)antes=win.isFullScreen();quem.add(k);if(!win.isFullScreen())win.setFullScreen(true)}
    else if(quem.delete(k)&&!quem.size){if(win.isFullScreen()&&!antes)win.setFullScreen(false);antes=null}
    return true;
  };
}

module.exports={createTv,registerTv,telaCheiaTv,ESQUEMA,UA_PADRAO};
