// 3.3.0 — Aba TV: a lista vira três partes — TV ao vivo, Filmes e Séries.
//   Tela inicial com três cartões (só quando a lista tem filmes ou séries; lista só de canais vai direto para a TV ao vivo).
//   TV ao vivo: pastas à esquerda, canais no meio, prévia à direita; Cruz/A (ou clique) no canal da prévia abre a tela cheia.
//   Filmes e Séries: pastas à esquerda e grade de capas (carrega aos poucos). Filme abre detalhes e toca em tela cheia;
//   série abre temporadas e episódios, e no fim de um episódio vai para o próximo sozinha.
//   A lista de centenas de milhares de itens fica no processo principal (tv.js): aqui só chegam o resumo e as páginas pedidas.
//   Os vídeos passam pelo lume-tv:// (tv.js): o PC busca direto no endereço, com Range (pular no filme funciona).
(function(){
  const $=s=>document.querySelector(s);
  const api=window.desktop||{};
  const {tipoDoCanal}=window.lumeTvM3u;
  const LOTE=120,ESPERA_PREVIA=650,DESISTE=15000,POSICOES_MAX=300,VISTOS_MAX=40;
  const TODOS='\u0000todos',FAVS='\u0000favoritos',VISTOS='\u0000vistos';
  const guarda=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
  const le=(k,p)=>{try{return JSON.parse(localStorage.getItem(k))??p}catch{return p}};
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const inicial=nome=>(String(nome||'?').replace(/^[^\p{L}\p{N}]+/u,'')[0]||'?').toUpperCase();
  const tom=nome=>{let h=0;for(const c of String(nome))h=(h*31+c.charCodeAt(0))>>>0;return h%360};
  const num2=n=>String(n).padStart(2,'0');
  const tempo=s=>{s=Math.max(0,Math.floor(Number(s)||0));const h=Math.floor(s/3600),m=Math.floor(s%3600/60),r=s%60;return (h?h+':'+num2(m):m)+':'+num2(r)};
  const NOMES={aoVivo:'TV ao vivo',filmes:'Filmes',series:'Séries'};
  const SINGULAR={aoVivo:' canal',filmes:' filme',series:' série'},PLURAL={aoVivo:' canais',filmes:' filmes',series:' séries'};
  const TODOS_NOME={aoVivo:'Todos os canais',filmes:'Todos os filmes',series:'Todas as séries'};

  const el={
    pagina:$('#tvPage'),vazio:$('#tvVazio'),inicio:$('#tvInicio'),inicioBtn:$('#tvInicioBtn'),grade:$('#tvGrade'),grupos:$('#tvGrupos'),canais:$('#tvCanais'),
    titulo:$('#tvGrupoTitulo'),busca:$('#tvBusca'),lista:$('#tvLista'),listasBtn:$('#tvListasBtn'),
    caixa:$('#tvVideoBox'),video:$('#tvVideo'),estado:$('#tvEstado'),info:$('#tvInfo'),
    tela:$('#tvTela'),telaVideo:$('#tvTelaVideo'),faixa:$('#tvFaixa'),zap:$('#tvZap'),volume:$('#tvVolume'),
    dlg:$('#tvListasDlg'),dlgLista:$('#tvListasLinhas'),
    det:$('#tvDetalhe'),detCorpo:$('#tvDetalheCorpo'),
    filme:$('#tvFilme'),filmeVid:$('#tvFilmeVid'),filmeCaixa:$('#tvFilmeCaixa'),filmeEstado:$('#tvFilmeEstado'),filmeAviso:$('#tvFilmeAviso'),
    filmeZap:$('#tvFilmeZap'),filmeBarra:$('#tvFilmeBarra'),filmeSub:$('#tvFilmeSub'),filmeTitulo:$('#tvFilmeTitulo'),
    filmeAgora:$('#tvFilmeAgora'),filmeTotal:$('#tvFilmeTotal'),filmeProg:$('#tvFilmeProg'),filmeCheia:$('#tvFilmeCheia')
  };
  const chaveFav=sec=>sec==='aoVivo'?'lume-tv-fav':'lume-tv-fav-'+sec,chaveVistos=sec=>sec==='aoVivo'?'lume-tv-vistos':'lume-tv-vistos-'+sec;
  const st={
    listas:[],listaId:le('lume-tv-lista',''),resumo:null,temVod:false,vista:'inicio',
    sec:'aoVivo',pasta:TODOS,busca:'',itens:[],total:0,pedido:0,carregando:false,
    atual:null,focado:-1,
    fav:{},vistos:{},contas:{},
    carregou:false,visivel:false
  };
  for(const s of ['aoVivo','filmes','series']){st.fav[s]=new Set(le(chaveFav(s),[]));st.vistos[s]=le(chaveVistos(s),[])}
  const posicoes=()=>le('lume-tv-posicoes',[]);

  // ---------------------------------------------------------------- tocador (TV ao vivo)
  const proxy=(url,canal)=>'lume-tv://canal/?u='+encodeURIComponent(url)+(canal?.ua?'&ua='+encodeURIComponent(canal.ua):'')+(canal?.referer?'&r='+encodeURIComponent(canal.referer):'');
  let motor=null,geracao=0,relogio=0;
  function para(){
    geracao++;clearTimeout(relogio);
    try{motor?.destroy()}catch{}
    motor=null;
    const v=el.video;v.removeAttribute('src');try{v.load()}catch{}
  }
  function tentativas(canal){
    const t=tipoDoCanal(canal.url);
    if(t==='hls')return ['hls','ts'];
    if(t==='ts')return ['ts','hls'];
    if(t==='flv')return ['flv'];
    return ['nativo'];
  }
  function toca(canal){
    if(!canal)return;
    para();const minha=geracao,v=el.video,ordem=tentativas(canal);
    st.atual=canal;marcaAtual();mostraInfo();estado('carregando','Abrindo '+canal.nome+'…');
    lembraVisto('aoVivo',canal.url);
    const proxima=()=>{
      if(minha!==geracao)return;
      try{motor?.destroy()}catch{}motor=null;
      const jeito=ordem.shift();
      if(!jeito){estado('erro','Este canal não abriu agora. Ele pode estar fora do ar ou a lista pode ter mudado.');return}
      clearTimeout(relogio);relogio=setTimeout(proxima,DESISTE);
      try{
        if(jeito==='hls'){
          if(!window.Hls?.isSupported())return proxima();
          const hls=new Hls({xhrSetup:(xhr,u)=>xhr.open('GET',proxy(u,canal),true),backBufferLength:30,enableWorker:true});
          motor=hls;
          hls.on(Hls.Events.ERROR,(_e,d)=>{if(d.fatal&&minha===geracao)proxima()});
          hls.loadSource(canal.url);hls.attachMedia(v);
        }else if(jeito==='ts'||jeito==='flv'){
          if(!window.mpegts?.isSupported())return proxima();
          const p=mpegts.createPlayer({type:jeito==='flv'?'flv':'mpegts',isLive:true,url:proxy(canal.url,canal)},
            {enableWorker:false,lazyLoad:false,liveBufferLatencyChasing:true,liveBufferLatencyMaxLatency:6,liveBufferLatencyMinRemain:1.5});
          motor=p;
          p.on(mpegts.Events.ERROR,()=>{if(minha===geracao)proxima()});
          p.attachMediaElement(v);p.load();
        }else{
          motor={destroy(){}};v.src=proxy(canal.url,canal);
        }
        const r=v.play();if(r?.catch)r.catch(()=>{});
      }catch(error){console.warn('[tv]',error);proxima()}
    };
    v.onplaying=()=>{if(minha!==geracao)return;clearTimeout(relogio);estado('','')};
    v.onwaiting=()=>{if(minha===geracao&&!v.paused)estado('carregando','Carregando…')};
    v.onerror=()=>{if(minha===geracao)proxima()};
    proxima();
  }
  function estado(tipo,texto){
    el.caixa.dataset.estado=tipo;
    el.estado.innerHTML=tipo==='erro'?'<p>'+esc(texto)+'</p><button type="button" class="ghost-button focusable" data-tv="tentar">Tentar de novo</button>':(texto?'<span class="tv-roda" aria-hidden="true"></span><p>'+esc(texto)+'</p>':'');
    el.estado.hidden=!tipo;
  }

  // ---------------------------------------------------------------- favoritos, vistos e posições
  let contaTempo=0;
  function lembraVisto(sec,chave){
    st.vistos[sec]=[chave,...st.vistos[sec].filter(u=>u!==chave)].slice(0,VISTOS_MAX);guarda(chaveVistos(sec),st.vistos[sec]);
    clearTimeout(contaTempo);contaTempo=setTimeout(()=>{if(st.resumo&&st.vista!=='inicio'&&!el.grupos.contains(document.activeElement))contaPastas()},400);
  }
  function alternaFav(sec,item){
    if(!item)return false;
    const f=st.fav[sec];
    if(f.has(item.chave))f.delete(item.chave);else f.add(item.chave);
    guarda(chaveFav(sec),[...f]);
    for(const b of el.canais.querySelectorAll('[data-chave]'))if(b.dataset.chave===item.chave)b.classList.toggle('fav',f.has(item.chave));
    if(sec===st.sec)contaPastas();
    window.lumeSom?.toca('aba');
    return f.has(item.chave);
  }
  function posicao(url){return posicoes().find(p=>p.u===url)||null}
  function salvaPosicao(url,t,d,fim){
    if(!url)return;
    const lista=posicoes().filter(p=>p.u!==url);
    lista.unshift(fim?{u:url,t:0,d:Math.round(d||0),fim:1}:{u:url,t:Math.round(t||0),d:Math.round(d||0)});
    guarda('lume-tv-posicoes',lista.slice(0,POSICOES_MAX));
  }
  const podeContinuar=p=>Boolean(p&&!p.fim&&p.t>=10&&(!p.d||p.t<p.d-30));

  // ---------------------------------------------------------------- listas
  async function carregaListas(){
    try{const r=await api.tvListas();st.listas=Array.isArray(r)?r:r.listas||[];st.conta=Boolean(r?.conta);st.pagina=r?.pagina||''}catch{st.listas=[]}
    for(const c of document.querySelectorAll('.tv-check'))c.hidden=!st.conta;              // guardar na conta Lume
    for(const w of document.querySelectorAll('.tv-web'))w.hidden=!st.pagina;
    if(!st.listas.some(l=>l.id===st.listaId))st.listaId=st.listas[0]?.id||'';
    el.lista.innerHTML=st.listas.map(l=>'<option value="'+esc(l.id)+'">'+esc(l.nome)+'</option>').join('');
    el.lista.value=st.listaId;el.lista.hidden=st.listas.length<2;
    el.listasBtn.hidden=!st.listas.length;
    renderDlg();
    if(st.listaId)await abreLista(st.listaId);
    else{st.resumo=null;st.temVod=false;para();vista('vazio')}
  }
  async function abreLista(id){
    st.listaId=id;guarda('lume-tv-lista',id);st.resumo=null;st.pedido++;para();st.atual=null;
    vista('carregando');
    el.inicio.innerHTML='<p class="tv-aviso"><span class="tv-roda" aria-hidden="true"></span> Abrindo a lista… listas grandes demoram um pouco na primeira vez.</p>';
    let resumo;
    try{resumo=await api.tvResumo(id)}
    catch(error){el.inicio.innerHTML='<p class="tv-aviso tv-erro">'+esc(erroTexto(error))+'</p>';return}
    if(id!==st.listaId)return;
    st.resumo=resumo;
    st.temVod=resumo.filmes.total>0||resumo.series.total>0;
    if(st.temVod)vista('inicio');else abreSecao('aoVivo');
  }
  const erroTexto=e=>String(e?.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,'');

  // ---------------------------------------------------------------- telas da aba
  // vista: vazio | carregando | inicio | aoVivo | filmes | series
  function vista(v){
    st.vista=v;
    const sec=v==='aoVivo'||v==='filmes'||v==='series';
    el.vazio.hidden=v!=='vazio';
    el.inicio.hidden=!(v==='inicio'||v==='carregando');
    el.grade.hidden=!sec;
    el.inicioBtn.hidden=!(st.temVod&&sec);
    el.busca.hidden=!sec;
    el.busca.placeholder=v==='filmes'?'Buscar filme':v==='series'?'Buscar série':'Buscar canal';
    el.busca.setAttribute('aria-label',el.busca.placeholder);
    if(v==='inicio')montaInicio();
  }
  function montaInicio(){
    const r=st.resumo;if(!r)return;
    const cartao=(sec,icone,detalhe,n)=>n?'<button type="button" class="tv-cartao focusable" data-secao="'+sec+'"><span class="tv-cartao-icone arte" aria-hidden="true">'+icone+'</span><strong>'+NOMES[sec]+'</strong><small>'+detalhe+'</small></button>':'';
    const pl=(n,um,varios)=>n.toLocaleString('pt-BR')+' '+(n===1?um:varios);
    el.inicio.innerHTML='<div class="tv-inicio-titulo"><h3>O que você quer assistir?</h3><p>'+esc(st.listas.find(l=>l.id===st.listaId)?.nome||'')+'</p></div><div class="tv-cartoes">'+
      cartao('aoVivo','<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M8 3l4 3 4-3"/></svg>',pl(r.aoVivo.total,'canal','canais'),r.aoVivo.total)+
      cartao('filmes','<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>',pl(r.filmes.total,'filme','filmes'),r.filmes.total)+
      cartao('series','<svg viewBox="0 0 24 24"><rect x="3" y="3" width="14" height="14" rx="2.5"/><path d="M7 21h14V7"/></svg>',pl(r.series.total,'série','séries')+' · '+pl(r.series.episodios,'episódio','episódios'),r.series.total)+
      '</div>';
    const primeiro=el.inicio.querySelector('.tv-cartao');
    if(primeiro&&st.visivel)window.lumePad?.focusEl?.(primeiro);
  }
  function abreSecao(sec){
    st.sec=sec;st.pasta=TODOS;st.busca='';el.busca.value='';st.atual=null;st.contas={};
    el.grade.dataset.secao=sec;
    vista(sec);
    el.canais.className=sec==='aoVivo'?'tv-canais':'tv-canais tv-capas';
    mostraInfo();contaPastas();recarrega();
    const primeiro=el.grupos.querySelector('.tv-grupo.ativo');if(primeiro&&st.visivel)window.lumePad?.focusEl?.(primeiro);
  }
  function voltaInicio(){
    if(!st.temVod)return false;
    clearTimeout(previa);para();st.atual=null;st.pedido++;
    estado('','');vista('inicio');
    return true;
  }

  // ---------------------------------------------------------------- pastas
  function contaPastas(){
    if(!st.resumo)return;
    const sec=st.sec,eu=st.pedidoPastas=(st.pedidoPastas||0)+1;
    desenhaPastas(sec);
    for(const [id,lista] of [[FAVS,[...st.fav[sec]]],[VISTOS,st.vistos[sec]]]){
      api.tvSecao({id:st.listaId,secao:sec,chaves:lista,de:0,ate:0}).then(x=>{
        if(eu!==st.pedidoPastas||sec!==st.sec)return;
        st.contas[id]=x.total;const b=el.grupos.querySelector('.tv-grupo[data-grupo="'+id+'"] small');if(b)b.textContent=x.total;
      }).catch(()=>{});
    }
  }
  function desenhaPastas(sec){
    const r=st.resumo[sec],ativa=st.pasta;
    const especiais=[[TODOS,TODOS_NOME[sec],r.total,'tudo'],[FAVS,'Favoritos',st.contas[FAVS]??'·','fav'],[VISTOS,'Vistos por último',st.contas[VISTOS]??'·','vistos']];
    el.grupos.innerHTML=especiais.map(([id,nome,n,ic])=>botaoPasta(id,nome,n,ic,ativa)).join('')+'<hr>'+r.pastas.map(g=>botaoPasta(g.nome,g.nome,g.total,'',ativa)).join('');
  }
  const botaoPasta=(id,nome,n,ic,ativa)=>'<button type="button" data-esquerda class="tv-grupo focusable'+(id===ativa?' ativo':'')+'" data-grupo="'+esc(id)+'"'+(ic?' data-ic="'+ic+'"':'')+'><span>'+esc(nome)+'</span><small>'+n+'</small></button>';

  // ---------------------------------------------------------------- itens da seção (carregados aos poucos)
  function pedidoAtual(){
    const q=st.busca.trim(),p={id:st.listaId,secao:st.sec};
    if(q){p.busca=q;if(st.pasta!==TODOS&&st.pasta!==FAVS&&st.pasta!==VISTOS)p.pasta=st.pasta}
    else if(st.pasta===FAVS)p.chaves=[...st.fav[st.sec]];
    else if(st.pasta===VISTOS)p.chaves=st.vistos[st.sec];
    else if(st.pasta!==TODOS)p.pasta=st.pasta;
    return p;
  }
  function titulo(){
    const q=st.busca.trim();
    el.titulo.textContent=q?'Busca: '+q:st.pasta===TODOS?TODOS_NOME[st.sec]:st.pasta===FAVS?'Favoritos':st.pasta===VISTOS?'Vistos por último':st.pasta;
    el.titulo.dataset.n=st.total.toLocaleString('pt-BR')+(st.total===1?SINGULAR[st.sec]:PLURAL[st.sec]);
  }
  async function recarrega(){
    const eu=++st.pedido;
    st.itens=[];st.total=0;st.carregando=false;st.focado=-1;
    el.canais.innerHTML='<p class="tv-aviso"><span class="tv-roda" aria-hidden="true"></span> Carregando…</p>';el.canais.scrollTop=0;
    titulo();
    await maisItens(eu,true);
  }
  async function maisItens(eu=st.pedido,primeira=false){
    if(st.carregando||(!primeira&&st.itens.length>=st.total))return;
    st.carregando=true;
    const de=st.itens.length;
    let r;
    try{r=await api.tvSecao({...pedidoAtual(),de,ate:de+LOTE})}
    catch(error){if(eu===st.pedido){st.carregando=false;el.canais.innerHTML='<p class="tv-aviso tv-erro">'+esc(erroTexto(error))+'</p>'}return}
    if(eu!==st.pedido)return;                                                  // a pessoa já pediu outra coisa
    st.carregando=false;
    st.total=r.total;st.itens.push(...r.itens);titulo();
    if(primeira){
      el.canais.innerHTML='';
      if(!r.total){el.canais.innerHTML='<p class="tv-aviso">'+vazioTexto()+'</p>';return}
    }
    desenha(de);
    if(el.canais.scrollHeight<=el.canais.clientHeight+200&&st.itens.length<st.total)maisItens(eu);   // ainda cabe: traz mais
  }
  function vazioTexto(){
    const q=st.busca.trim(),s=st.sec;
    if(q)return s==='aoVivo'?'Nenhum canal com esse nome.':s==='filmes'?'Nenhum filme com esse nome.':'Nenhuma série com esse nome.';
    if(st.pasta===FAVS)return 'Nenhum favorito ainda. '+(s==='aoVivo'?'No canal, aperte Triângulo (ou o botão Favoritar).':'Abra um item e use Favoritar (ou Triângulo no controle).');
    if(st.pasta===VISTOS)return 'O que você assistir aparece aqui.';
    return 'Nada nesta pasta.';
  }
  // Logo que não carrega: sem atributo onerror no HTML (a CSP do index.html não deixa). O erro de <img> só chega na captura.
  document.addEventListener('error',e=>{
    const i=e.target,falha=i?.dataset?.falha;
    if(falha==='tira')i.remove();else if(falha==='letra')i.replaceWith(Object.assign(document.createElement('b'),{textContent:i.dataset.l}));
  },true);
  const imagem=(logo,nome)=>logo?'<img src="'+esc(logo)+'" alt="" loading="lazy" referrerpolicy="no-referrer" data-falha="letra" data-l="'+esc(inicial(nome))+'">':'<b>'+esc(inicial(nome))+'</b>';
  const marcaFilme=c=>{const p=posicao(c.url);return p?.fim?'<small>Visto</small>':podeContinuar(p)?'<small>Continuar de '+tempo(p.t)+'</small>':''};
  function desenha(de){
    const html=[],sec=st.sec,favs=st.fav[sec];
    for(let k=de;k<st.itens.length;k++){
      const c=st.itens[k],fav=favs.has(c.chave);
      if(sec==='aoVivo'){
        html.push('<button type="button" class="tv-canal focusable'+(fav?' fav':'')+(st.atual?.url===c.url?' tocando':'')+'" data-k="'+k+'" data-chave="'+esc(c.chave)+'" style="--tom:'+tom(c.nome)+'"><span class="tv-num">'+(k+1)+'</span><span class="tv-logo">'+imagem(c.logo,c.nome)+'</span><span class="tv-nome">'+esc(c.nome)+'</span><span class="tv-ao-vivo" aria-hidden="true"></span></button>');
      }else{
        const sub=sec==='series'?'<small>'+c.temporadas+(c.temporadas===1?' temporada':' temporadas')+' · '+c.eps+(c.eps===1?' ep.':' eps.')+'</small>':marcaFilme(c);
        html.push('<button type="button" class="tv-capa focusable'+(fav?' fav':'')+'" data-k="'+k+'" data-chave="'+esc(c.chave)+'" style="--tom:'+tom(c.nome)+'" title="'+esc(c.nome)+'"><span class="tv-capa-img arte">'+imagem(c.logo,c.nome)+'</span><span class="tv-capa-nome">'+esc(c.nome)+'</span>'+sub+'</button>');
      }
    }
    el.canais.insertAdjacentHTML('beforeend',html.join(''));
  }
  function marcaAtual(){for(const b of el.canais.querySelectorAll('.tv-canal'))b.classList.toggle('tocando',Boolean(st.atual)&&st.atual.url===st.itens[Number(b.dataset.k)]?.url)}
  function mostraInfo(){
    const c=st.atual;
    if(st.sec!=='aoVivo'||!c){el.info.innerHTML='<p class="tv-dica">Escolha um canal para ver a prévia aqui.</p>';return}
    const fav=st.fav.aoVivo.has(c.chave);
    el.info.innerHTML='<div class="tv-info-topo"><span class="tv-logo grande" style="--tom:'+tom(c.nome)+'">'+(c.logo?'<img src="'+esc(c.logo)+'" alt="" referrerpolicy="no-referrer" data-falha="tira">':'<b>'+esc(inicial(c.nome))+'</b>')+'</span>'+
      '<div><h3>'+esc(c.nome)+'</h3><p>'+esc(c.grupo)+'</p></div></div>'+
      '<div class="tv-acoes"><button type="button" class="primary-button focusable" data-tv="cheia">Tela cheia</button><button type="button" class="ghost-button focusable" data-tv="fav">'+(fav?'Tirar dos favoritos':'Favoritar')+'</button></div>';
  }

  // ---------------------------------------------------------------- tela cheia da TV ao vivo
  function abreTela(){
    if(!st.atual)return;
    el.telaVideo.append(el.caixa);
    if(!el.tela.open)el.tela.showModal();
    api.tvTelaCheia?.(true);faixa();
    window.lumePad?.focusEl?.(el.zap)||el.zap.focus();
  }
  function fechaTela(){
    $('#tvPrevia').prepend(el.caixa);
    api.tvTelaCheia?.(false);
    const k=st.itens.findIndex(x=>x.url===st.atual?.url),b=k>=0&&el.canais.querySelector('.tv-canal[data-k="'+k+'"]');
    if(b){b.scrollIntoView({block:'nearest'});window.lumePad?.focusEl?.(b)||b.focus()}
  }
  let faixaTempo=0;
  function faixa(fixa){
    const c=st.atual;if(!c)return;
    const pos=st.itens.findIndex(x=>x.url===c.url);
    el.faixa.innerHTML='<span class="tv-logo grande" style="--tom:'+tom(c.nome)+'">'+(c.logo?'<img src="'+esc(c.logo)+'" alt="" referrerpolicy="no-referrer" data-falha="tira">':'<b>'+esc(inicial(c.nome))+'</b>')+'</span>'+
      '<div class="tv-faixa-texto"><small>'+(pos>=0?(pos+1)+' · ':'')+esc(c.grupo)+'</small><h3>'+esc(c.nome)+'</h3></div>'+
      '<p class="tv-faixa-dicas"><span>▲▼ Trocar canal</span><span>◀▶ Volume</span><span>Bola / Esc Voltar</span></p>';
    el.faixa.classList.add('on');clearTimeout(faixaTempo);
    if(!fixa)faixaTempo=setTimeout(()=>el.faixa.classList.remove('on'),4000);
  }
  let zapOcupado=false;
  async function zapeia(passo){
    if(zapOcupado||!st.total)return;
    zapOcupado=true;
    try{
      let pos=st.itens.findIndex(x=>x.url===st.atual?.url);if(pos<0)pos=0;
      pos+=passo;
      while(pos>=st.itens.length&&st.itens.length<st.total){const antes=st.itens.length;await maisItens();if(st.itens.length===antes)break}   // passou do que estava carregado
      if(pos<0){while(st.itens.length<st.total){const antes=st.itens.length;await maisItens();if(st.itens.length===antes)break}pos=st.itens.length-1}
      if(pos>=st.itens.length)pos=0;
      window.lumeSom?.toca('aba');toca(st.itens[pos]);faixa();
    }finally{zapOcupado=false}
  }
  let volTempo=0;
  function volume(passo,video=el.video,aviso=el.volume){
    video.muted=false;video.volume=Math.min(1,Math.max(0,Math.round((video.volume+passo*.1)*10)/10));
    guarda('lume-tv-volume',video.volume);
    aviso.textContent='Volume '+Math.round(video.volume*100)+'%';aviso.classList.add('on');
    clearTimeout(volTempo);volTempo=setTimeout(()=>aviso.classList.remove('on'),1400);
  }

  // ---------------------------------------------------------------- detalhes de filme e de série
  let det=null;                                        // {tipo:'filme'|'serie', item, serie, temporada, planos:[episódios em ordem]}
  const capaGrande=(nome,logo)=>'<div class="tv-det-capa" style="--tom:'+tom(nome)+'">'+imagem(logo,nome)+'</div>';
  const botaoFav=(sec,chave)=>'<button type="button" class="ghost-button focusable" data-tv="det-fav">'+(st.fav[sec].has(chave)?'Tirar dos favoritos':'Favoritar')+'</button>';
  const foca=seletor=>{const b=el.det.querySelector(seletor);if(b)window.lumePad?.focusEl?.(b)};

  function abreFilme(item){
    det={tipo:'filme',item};
    desenhaFilme();
    if(!el.det.open)el.det.showModal();
    foca('[data-tv="assistir"]');
  }
  function desenhaFilme(){
    const item=det.item,p=posicao(item.url),cont=podeContinuar(p);
    el.detCorpo.innerHTML=capaGrande(item.nome,item.logo)+'<div class="tv-det-info"><h2>'+esc(item.nome)+'</h2><p class="tv-det-pasta">'+esc(item.grupo)+(p?.fim?' · Visto':'')+'</p>'+
      '<div class="tv-acoes"><button type="button" class="primary-button focusable" data-tv="assistir">'+(cont?'Continuar de '+tempo(p.t):'Assistir')+'</button>'+
      (cont?'<button type="button" class="ghost-button focusable" data-tv="assistir-inicio">Do começo</button>':'')+botaoFav('filmes',item.chave)+'</div></div>';
  }
  async function abreSerie(item){
    const meu=det={tipo:'serie',item,serie:null,temporada:0,planos:[]};
    el.detCorpo.innerHTML='<p class="tv-aviso"><span class="tv-roda" aria-hidden="true"></span> Abrindo a série…</p>';
    if(!el.det.open)el.det.showModal();
    let s;
    try{s=await api.tvSerie(st.listaId,item.k)}catch(error){if(det===meu)el.detCorpo.innerHTML='<p class="tv-aviso tv-erro">'+esc(erroTexto(error))+'</p>';return}
    if(det!==meu)return;
    meu.serie=s;meu.planos=s.temporadas.flatMap(t=>t.eps.map(e=>({...e,t:t.n})));
    const alvo=proximoEpisodio();meu.temporada=alvo?alvo.t:s.temporadas[0]?.n;
    desenhaSerie();
    foca('[data-tv="assistir"]');
  }
  // O episódio que "Assistir" toca: o que está pela metade; senão o seguinte ao último visto; senão o primeiro.
  function proximoEpisodio(){
    const ps=det?.planos||[];if(!ps.length)return null;
    const meio=ps.find(e=>podeContinuar(posicao(e.url)));if(meio)return meio;
    let ultimo=-1;ps.forEach((e,i)=>{if(posicao(e.url)?.fim)ultimo=i});
    return ps[Math.min(ultimo+1,ps.length-1)];
  }
  const rotuloEp=e=>'S'+num2(e.t)+' E'+num2(e.e);
  function desenhaSerie(){
    const s=det.serie,item=det.item,alvo=proximoEpisodio(),pa=alvo&&posicao(alvo.url),cont=podeContinuar(pa);
    const temps=s.temporadas.map(t=>'<button type="button" class="tv-temp focusable'+(t.n===det.temporada?' ativo':'')+'" data-temp="'+t.n+'">Temporada '+t.n+'</button>').join('');
    const atual=s.temporadas.find(t=>t.n===det.temporada)||s.temporadas[0];
    const eps=(atual?.eps||[]).map(e=>{
      const idx=det.planos.findIndex(x=>x.i===e.i),p=posicao(e.url);
      const marca=p?.fim?'<em class="tv-visto">Visto</em>':podeContinuar(p)?'<em class="tv-visto parcial">'+tempo(p.t)+'</em>':'';
      return '<button type="button" class="tv-ep focusable" data-ep="'+idx+'"><b>'+rotuloEp({t:atual.n,e:e.e})+'</b><span>'+esc(e.nome)+'</span>'+marca+'</button>';
    }).join('');
    el.detCorpo.innerHTML='<div class="tv-det-lado">'+capaGrande(s.nome,s.logo)+'<div class="tv-det-info"><h2>'+esc(s.nome)+'</h2><p class="tv-det-pasta">'+esc(s.pasta)+' · '+det.planos.length+(det.planos.length===1?' episódio':' episódios')+'</p>'+
      '<div class="tv-acoes">'+(alvo?'<button type="button" class="primary-button focusable" data-tv="assistir">'+(cont?'Continuar ':'Assistir ')+rotuloEp(alvo)+(cont?' de '+tempo(pa.t):'')+'</button>':'')+botaoFav('series',item.chave)+'</div></div></div>'+
      '<div class="tv-det-eps"><div class="tv-temps" role="tablist">'+temps+'</div><div class="tv-eps">'+eps+'</div></div>';
  }

  // ---------------------------------------------------------------- filme / episódio em tela cheia
  // Posição guardada a cada poucos segundos; no fim do episódio a série passa para o próximo sozinha.
  let rep=null;                                        // {ep, planos, idx, sub}
  let barraTempo=0,salvoEm=0;
  const vid=el.filmeVid;
  function tocaFilme(ep,{retomar=true,planos=null,idx=-1,sub=''}={}){
    rep={ep,planos,idx,sub};
    estadoFilme('carregando','Abrindo…');
    el.filmeTitulo.textContent=ep.nome;el.filmeSub.textContent=sub;
    for(const b of el.filme.querySelectorAll('[data-filme="ant"]'))b.hidden=!planos||idx<=0;
    for(const b of el.filme.querySelectorAll('[data-filme="prox"]'))b.hidden=!planos||idx>=planos.length-1;
    const p=retomar?posicao(ep.url):null,inicio=podeContinuar(p)?p.t:0;
    lembraVisto(planos?'series':'filmes',planos?(det?.item?.chave||ep.chave):ep.url);
    vid.onloadedmetadata=()=>{if(inicio>0&&inicio<vid.duration-5)vid.currentTime=inicio;atualizaBarra()};
    vid.src=proxy(ep.url,ep);
    salvoEm=0;
    const r=vid.play();if(r?.catch)r.catch(()=>{});
    if(!el.filme.open){el.filme.showModal();api.tvTelaCheia?.(true);window.lumePad?.focusEl?.(el.filmeZap)||el.filmeZap.focus()}
    atualizaBarra();mostraBarra();
  }
  function estadoFilme(tipo,texto){
    el.filmeCaixa.dataset.estado=tipo;
    el.filmeEstado.innerHTML=tipo==='erro'?'<p>'+esc(texto)+'</p><button type="button" class="ghost-button focusable" data-tv="filme-tentar">Tentar de novo</button>':(texto?'<span class="tv-roda" aria-hidden="true"></span><p>'+esc(texto)+'</p>':'');
    el.filmeEstado.hidden=!tipo;
  }
  function guardaAgora(fim){
    if(!rep)return;
    const d=isFinite(vid.duration)?vid.duration:0;
    if(fim)salvaPosicao(rep.ep.url,0,d,true);
    else if(vid.currentTime>=1)salvaPosicao(rep.ep.url,vid.currentTime,d,false);
  }
  function atualizaBarra(){
    const d=isFinite(vid.duration)?vid.duration:0,t=vid.currentTime||0;
    el.filmeAgora.textContent=tempo(t);el.filmeTotal.textContent=d?tempo(d):'--:--';
    el.filmeCheia.style.width=(d?Math.min(100,t/d*100):0)+'%';
    el.filmeProg.setAttribute('aria-valuenow',d?String(Math.round(t/d*100)):'0');
    for(const b of el.filme.querySelectorAll('[data-filme="pausa"]'))b.textContent=vid.paused?'Continuar':'Pausar';
  }
  function mostraBarra(){
    el.filmeBarra.classList.add('on');clearTimeout(barraTempo);
    if(ctl.aberto){ctl.mexeu();return}                                      // botões na tela: quem esconde é o controle
    if(!vid.paused)barraTempo=setTimeout(()=>el.filmeBarra.classList.remove('on'),4000);
  }
  // 3.4.1: a Cruz mostra os botões; as setas não trocam de filme nem de episódio (tv-controles.js)
  const ctl=window.lumeTvControles.criaControles({
    mostra:on=>{clearTimeout(barraTempo);el.filmeBarra.classList.toggle('on',on);el.filmeBarra.classList.toggle('controles',on);if(!on)mostraBarra()},
    focaBotao:nome=>{const b=el.filme.querySelector('[data-filme="'+nome+'"]');if(b)window.lumePad?.focusEl?.(b)||b.focus()},
    focaZap:()=>{if(document.activeElement!==el.filmeZap)window.lumePad?.focusEl?.(el.filmeZap)||el.filmeZap.focus()},
    pausado:()=>vid.paused
  });
  function pula(segundos){
    if(!isFinite(vid.duration))return;
    vid.currentTime=Math.min(Math.max(0,vid.currentTime+segundos),Math.max(0,vid.duration-1));
    atualizaBarra();mostraBarra();
  }
  function pausa(){if(vid.paused){const r=vid.play();if(r?.catch)r.catch(()=>{})}else vid.pause();atualizaBarra();mostraBarra()}
  function episodio(passo){
    if(!rep?.planos)return false;
    const i=rep.idx+passo;if(i<0||i>=rep.planos.length)return false;
    guardaAgora(false);
    const e=rep.planos[i];window.lumeSom?.toca('aba');
    tocaFilme(e,{retomar:passo>0?false:true,planos:rep.planos,idx:i,sub:rotuloEp(e)+' · '+(det?.serie?.nome||'')});
    return true;
  }
  vid.addEventListener('timeupdate',()=>{
    atualizaBarra();
    const agora=Date.now();if(agora-salvoEm>5000&&!vid.paused){salvoEm=agora;guardaAgora(false)}
  });
  vid.addEventListener('playing',()=>{estadoFilme('','');atualizaBarra();mostraBarra()});
  vid.addEventListener('waiting',()=>{if(!vid.paused)estadoFilme('carregando','Carregando…')});
  vid.addEventListener('canplay',()=>estadoFilme('',''));
  vid.addEventListener('pause',()=>{if(!vid.ended)guardaAgora(false);atualizaBarra();mostraBarra()});
  vid.addEventListener('play',()=>{atualizaBarra();ctl.mexeu()});
  vid.addEventListener('error',()=>{if(rep)estadoFilme('erro','Este arquivo não abriu agora. Ele pode ter saído do ar ou estar num formato que o Lume não toca.')});
  vid.addEventListener('ended',()=>{
    guardaAgora(true);
    if(!episodio(1)){estadoFilme('','');atualizaBarra();mostraBarra()}                  // acabou o último episódio (ou era filme)
  });
  el.filme.addEventListener('close',()=>{
    guardaAgora(false);vid.pause();vid.removeAttribute('src');try{vid.load()}catch{}
    clearTimeout(barraTempo);ctl.fecha();rep=null;api.tvTelaCheia?.(false);
    if(det?.tipo==='filme'){desenhaFilme();foca('[data-tv="assistir"]')}
    else if(det?.serie){desenhaSerie();foca('[data-tv="assistir"]')}
    else if(st.vista==='filmes'){const b=el.canais.querySelector('.tv-capa:focus');if(b)atualizaCartao(b)}
    atualizaCartoes();
  });
  // as marcas "Visto / Continuar de" dos filmes na grade
  function atualizaCartao(b){
    const c=st.itens[Number(b.dataset.k)];if(!c)return;
    b.querySelector('small')?.remove();b.insertAdjacentHTML('beforeend',marcaFilme(c));
  }
  function atualizaCartoes(){if(st.sec==='filmes'&&st.vista==='filmes')for(const b of el.canais.querySelectorAll('.tv-capa'))atualizaCartao(b)}
  const seta=dir=>{const a=window.lumeTvControles.acaoSeta(dir);if(a?.volume)volume(a.volume,vid,el.filmeAviso);else if(a?.pula)pula(a.pula)};
  el.filmeZap.addEventListener('lume-zapper',e=>seta(e.detail<0?'up':'down'));
  el.filmeZap.addEventListener('lume-passo',e=>seta(e.detail<0?'left':'right'));
  el.filmeZap.addEventListener('click',()=>ctl.abre());                             // Cruz (ou clique) mostra os botões
  el.filmeZap.addEventListener('focus',()=>{if(ctl.aberto)ctl.fecha()});           // o foco saiu dos botões
  el.filmeBarra.addEventListener('focusin',()=>ctl.mexeu());
  // Bola com os botões abertos: só esconde os botões (o controle aperta o × por código; o clique do mouse no × sai)
  el.filme.addEventListener('click',e=>{
    if(!e.isTrusted&&ctl.aberto&&e.target.closest?.('[data-close]')){e.preventDefault();e.stopImmediatePropagation();ctl.fecha()}
  },true);
  el.filme.addEventListener('keydown',e=>{if(ctl.aberto)ctl.mexeu()});
  el.filme.addEventListener('mousemove',mostraBarra);
  el.filmeProg.addEventListener('click',e=>{
    const r=el.filmeProg.getBoundingClientRect();if(!isFinite(vid.duration)||!r.width)return;
    vid.currentTime=Math.min(1,Math.max(0,(e.clientX-r.left)/r.width))*vid.duration;atualizaBarra();mostraBarra();
  });
  el.filme.addEventListener('click',e=>{
    const b=e.target.closest('[data-filme]');if(!b)return;
    const a=b.dataset.filme;
    if(a==='-10')pula(-10);else if(a==='+30')pula(30);else if(a==='pausa')pausa();
    else if(a==='ant')episodio(-1);else if(a==='prox')episodio(1);
    ctl.mexeu();
  });

  // ---------------------------------------------------------------- janela das listas
  function renderDlg(){
    const quando=t=>t?new Date(t).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'nunca';
    el.dlgLista.innerHTML=st.listas.length?st.listas.map(l=>'<div class="tv-lista-linha" data-id="'+esc(l.id)+'"><div><b>'+esc(l.nome)+(l.contaId?' <span class="tv-selo">Na conta</span>':'')+'</b><small>'+l.total.toLocaleString('pt-BR')+' itens · atualizada '+quando(l.atualizada)+(l.erro?' · <em class="tv-erro">'+esc(l.erro)+'</em>':'')+'</small></div>'+
      '<button type="button" class="ghost-button focusable" data-tv="atualizar">Atualizar</button><button type="button" class="danger-button focusable" data-tv="remover">Remover</button></div>').join(''):'<p class="tv-dica">Nenhuma lista ainda.</p>';
  }
  async function adiciona(form,escolherArquivo){
    const nome=form.querySelector('[name=nome]').value,url=form.querySelector('[name=url]').value;
    const guardarNaConta=st.conta&&form.querySelector('[name=conta]')?.checked!==false;
    const aviso=form.querySelector('.tv-form-aviso'),botoes=[...form.querySelectorAll('button')];
    aviso.textContent=escolherArquivo?'':'Baixando a lista…';aviso.classList.remove('tv-erro');botoes.forEach(b=>b.disabled=true);
    try{
      const nova=await api.tvAdicionar(escolherArquivo?{nome,escolherArquivo:true}:{nome,url,guardarNaConta});
      if(!nova){aviso.textContent='';return}
      form.reset();aviso.textContent=nova.total.toLocaleString('pt-BR')+' itens adicionados.';
      st.listaId=nova.id;await carregaListas();
      if(el.dlg.open)el.dlg.close();
    }catch(error){aviso.textContent=erroTexto(error);aviso.classList.add('tv-erro')}
    finally{botoes.forEach(b=>b.disabled=false)}
  }

  // ---------------------------------------------------------------- eventos
  let previa=0;
  el.canais.addEventListener('focusin',e=>{
    const b=e.target.closest('.tv-canal,.tv-capa');if(!b)return;
    const k=Number(b.dataset.k);st.focado=k;
    if(k>=st.itens.length-24)maisItens();                                          // perto do fim: traz mais
    if(st.sec==='aoVivo'){const c=st.itens[k];clearTimeout(previa);if(c&&c.url!==st.atual?.url)previa=setTimeout(()=>{if(st.focado===k&&st.visivel&&st.itens[k]===c)toca(c)},ESPERA_PREVIA)}
  });
  el.canais.addEventListener('click',e=>{
    const b=e.target.closest('.tv-canal,.tv-capa');if(!b)return;
    const c=st.itens[Number(b.dataset.k)];if(!c)return;
    clearTimeout(previa);
    if(st.sec==='filmes')abreFilme(c);
    else if(st.sec==='series')abreSerie(c);
    else if(c.url===st.atual?.url)abreTela();else toca(c);
  });
  el.canais.addEventListener('dblclick',e=>{if(st.sec==='aoVivo'&&e.target.closest('.tv-canal'))abreTela()});
  el.canais.addEventListener('scroll',()=>{if(el.canais.scrollTop+el.canais.clientHeight>el.canais.scrollHeight-700)maisItens()},{passive:true});
  el.grupos.addEventListener('click',e=>{
    const b=e.target.closest('.tv-grupo');if(!b)return;
    st.pasta=b.dataset.grupo;if(st.busca){st.busca='';el.busca.value=''}
    for(const g of el.grupos.querySelectorAll('.tv-grupo'))g.classList.toggle('ativo',g===b);
    recarrega();
  });
  el.inicio.addEventListener('click',e=>{const b=e.target.closest('.tv-cartao');if(b){window.lumeSom?.toca('aba');abreSecao(b.dataset.secao)}});
  el.inicioBtn.addEventListener('click',()=>voltaInicio());
  let buscaTempo=0;
  el.busca.addEventListener('input',()=>{clearTimeout(buscaTempo);buscaTempo=setTimeout(()=>{st.busca=el.busca.value;recarrega()},220)});
  el.lista.addEventListener('change',()=>abreLista(el.lista.value));
  el.listasBtn.addEventListener('click',()=>{renderDlg();el.dlg.showModal()});
  $('#tvSairBtn').addEventListener('click',()=>{window.lumeSom?.toca('aba');window.lumeNav?.saiTv()});
  el.det.addEventListener('close',()=>{det=null});
  el.det.addEventListener('click',e=>{
    const temp=e.target.closest('.tv-temp');
    if(temp&&det?.serie){det.temporada=Number(temp.dataset.temp);desenhaSerie();foca('.tv-temp.ativo');return}
    const epb=e.target.closest('.tv-ep');
    if(epb&&det?.serie){
      const i=Number(epb.dataset.ep),e1=det.planos[i];
      if(e1)tocaFilme(e1,{retomar:true,planos:det.planos,idx:i,sub:rotuloEp(e1)+' · '+det.serie.nome});
    }
  });
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-tv]');if(!b||!b.closest('#tvPage,#tvTela,#tvListasDlg,#tvDetalhe,#tvFilme'))return;
    const acao=b.dataset.tv,id=b.closest('[data-id]')?.dataset.id;
    if(acao==='cheia')abreTela();
    else if(acao==='fav'){alternaFav('aoVivo',st.atual);mostraInfo()}
    else if(acao==='tentar')toca(st.atual);
    else if(acao==='assistir'||acao==='assistir-inicio'){
      if(det?.tipo==='filme')tocaFilme(det.item,{retomar:acao==='assistir'});
      else if(det?.serie){
        const e1=proximoEpisodio();if(!e1)return;
        tocaFilme(e1,{retomar:true,planos:det.planos,idx:det.planos.indexOf(e1),sub:rotuloEp(e1)+' · '+det.serie.nome});
      }
    }
    else if(acao==='det-fav'&&det){
      const sec=det.tipo==='filme'?'filmes':'series';alternaFav(sec,det.item);
      b.textContent=st.fav[sec].has(det.item.chave)?'Tirar dos favoritos':'Favoritar';
    }
    else if(acao==='filme-tentar'&&rep)tocaFilme(rep.ep,{retomar:true,planos:rep.planos,idx:rep.idx,sub:rep.sub});
    else if(acao==='adicionar'||acao==='arquivo')adiciona(b.closest('form'),acao==='arquivo');
    else if(acao==='atualizar'){b.disabled=true;b.textContent='Atualizando…';api.tvAtualizar(id).catch(()=>{}).finally(carregaListas)}
    else if(acao==='pagina')api.tvAbrirPagina?.();
    else if(acao==='remover'){
      const l=st.listas.find(x=>x.id===id),nome=l?.nome||'esta lista';
      window.lumeDialogo.confirmar('Remover a lista '+nome+'?\n'+(l?.contaId?'Ela sai da sua conta Lume, do Bartop e dos outros aparelhos da conta.':'Os favoritos dela somem da TV do Lume.'),{ok:'Remover',perigo:true})
        .then(ok=>{if(ok)api.tvRemover(id).then(carregaListas).catch(e=>window.lumeDialogo.confirmar(erroTexto(e),{ok:'OK'}))});
    }
  });
  for(const f of document.querySelectorAll('.tv-form'))f.addEventListener('submit',e=>{e.preventDefault();adiciona(f,false)});
  el.zap.addEventListener('lume-zapper',e=>zapeia(e.detail));
  el.zap.addEventListener('lume-passo',e=>volume(e.detail));
  el.zap.addEventListener('click',()=>faixa());
  el.tela.addEventListener('keydown',e=>{
    if(e.key==='PageUp'||e.key==='ChannelUp'){e.preventDefault();zapeia(-1)}
    else if(e.key==='PageDown'||e.key==='ChannelDown'){e.preventDefault();zapeia(1)}
  });
  el.tela.addEventListener('wheel',e=>{e.preventDefault();zapeia(e.deltaY>0?1:-1)},{passive:false});
  el.tela.addEventListener('mousemove',()=>faixa());
  el.tela.addEventListener('close',fechaTela);
  const volumeSalvo=Math.min(1,Math.max(0,Number(le('lume-tv-volume',1))));
  el.video.volume=volumeSalvo;vid.volume=volumeSalvo;

  window.lumeTv={
    visible(on){
      st.visivel=on;
      if(on&&!st.carregou){st.carregou=true;carregaListas()}
      if(!on){clearTimeout(previa);if(!el.tela.open){para();st.atual=null;marcaAtual();mostraInfo();estado('','')}}
    },
    // 3.4.0: L1/R1 no modo TV trocam entre TV ao vivo, Filmes e Séries (tv-modo.js). false = não tem para onde ir.
    troca(passo){
      const r=st.resumo;if(!r||st.vista==='carregando'||el.tela.open||el.filme.open)return false;
      const tem=window.lumeTvModo.SECOES.filter(s=>r[s]?.total>0);
      const atual=window.lumeTvModo.SECOES.includes(st.vista)?st.vista:'';
      const sec=window.lumeTvModo.proximaSecao(atual,tem,passo);
      if(!sec||sec===atual)return false;
      abreSecao(sec);return true;
    },
    // Bola/Esc: em TV ao vivo, Filmes ou Séries volta para a tela inicial da lista.
    back(){return st.vista!=='inicio'&&st.vista!=='carregando'&&voltaInicio()},
    // Triângulo/Y ou botão direito num item (opcoes.js)
    opcoes(alvo){
      const b=alvo?.closest?.('#tvPage .tv-canal,#tvPage .tv-capa');if(!b)return null;
      const c=st.itens[Number(b.dataset.k)];if(!c)return null;
      const fav=st.fav[st.sec].has(c.chave)?'Tirar dos favoritos':'Favoritar';
      if(st.sec==='filmes')return {titulo:c.nome,itens:[['Ver detalhes',()=>abreFilme(c)],[fav,()=>alternaFav('filmes',c)]]};
      if(st.sec==='series')return {titulo:c.nome,itens:[['Ver episódios',()=>abreSerie(c)],[fav,()=>alternaFav('series',c)]]};
      return {titulo:c.nome,itens:[['Assistir em tela cheia',()=>{toca(c);abreTela()}],[fav,()=>alternaFav('aoVivo',c)]]};
    },
    _st:st
  };
  mostraInfo();
})();
