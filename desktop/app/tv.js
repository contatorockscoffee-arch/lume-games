// 3.2.0 — Aba TV: listas M3U (IPTV) com grupos, canais, prévia e tela cheia.
//   Grupos à esquerda (Todos, Favoritos, Vistos por último e os da lista), canais no meio, prévia à direita.
//   Parar num canal toca a prévia depois de um instante; Cruz/A (ou clique) no canal que já está na prévia abre a tela cheia.
//   Na tela cheia: cima/baixo troca de canal, esquerda/direita muda o volume, Cruz mostra a faixa, Bola volta.
//   Os pedaços do vídeo passam pelo lume-tv:// (tv.js): o PC busca direto no endereço do canal.
(function(){
  const $=s=>document.querySelector(s);
  const api=window.desktop||{};
  const {tipoDoCanal}=window.lumeTvM3u;
  const LOTE=160,ESPERA_PREVIA=650,DESISTE=15000;
  const TODOS='\u0000todos',FAVS='\u0000favoritos',VISTOS='\u0000vistos';
  const guarda=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
  const le=(k,p)=>{try{return JSON.parse(localStorage.getItem(k))??p}catch{return p}};
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const inicial=nome=>(String(nome||'?').replace(/^[^\p{L}\p{N}]+/u,'')[0]||'?').toUpperCase();
  const tom=nome=>{let h=0;for(const c of String(nome))h=(h*31+c.charCodeAt(0))>>>0;return h%360};

  const el={
    pagina:$('#tvPage'),vazio:$('#tvVazio'),grade:$('#tvGrade'),grupos:$('#tvGrupos'),canais:$('#tvCanais'),
    titulo:$('#tvGrupoTitulo'),busca:$('#tvBusca'),lista:$('#tvLista'),listasBtn:$('#tvListasBtn'),
    caixa:$('#tvVideoBox'),video:$('#tvVideo'),estado:$('#tvEstado'),info:$('#tvInfo'),
    tela:$('#tvTela'),telaVideo:$('#tvTelaVideo'),faixa:$('#tvFaixa'),zap:$('#tvZap'),volume:$('#tvVolume'),
    dlg:$('#tvListasDlg'),dlgLista:$('#tvListasLinhas')
  };
  const st={listas:[],listaId:le('lume-tv-lista',''),dados:null,grupo:TODOS,busca:'',filtrados:[],mostrados:0,
    atual:-1,focado:-1,fav:new Set(le('lume-tv-fav',[])),vistos:le('lume-tv-vistos',[]),carregou:false,visivel:false};

  // ---------------------------------------------------------------- tocador
  const proxy=(url,canal)=>'lume-tv://canal/?u='+encodeURIComponent(url)+(canal.ua?'&ua='+encodeURIComponent(canal.ua):'')+(canal.referer?'&r='+encodeURIComponent(canal.referer):'');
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
  function toca(i){
    const canal=st.dados?.canais[i];if(!canal)return;
    para();const minha=geracao,v=el.video,ordem=tentativas(canal);
    st.atual=i;marcaAtual();mostraInfo();estado('carregando','Abrindo '+canal.nome+'…');
    lembraVisto(canal.url);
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

  // ---------------------------------------------------------------- favoritos e vistos
  function lembraVisto(url){st.vistos=[url,...st.vistos.filter(u=>u!==url)].slice(0,40);guarda('lume-tv-vistos',st.vistos);if(!el.grupos.contains(document.activeElement))contaGrupos()}
  function alternaFav(i){
    const c=st.dados?.canais[i];if(!c)return;
    if(st.fav.has(c.url))st.fav.delete(c.url);else st.fav.add(c.url);
    guarda('lume-tv-fav',[...st.fav]);
    for(const b of el.canais.querySelectorAll('.tv-canal[data-i="'+i+'"]'))b.classList.toggle('fav',st.fav.has(c.url));
    contaGrupos();mostraInfo();window.lumeSom?.toca('aba');
  }

  // ---------------------------------------------------------------- listas
  async function carregaListas(){
    try{const r=await api.tvListas();st.listas=Array.isArray(r)?r:r.listas||[];st.conta=Boolean(r?.conta);st.pagina=r?.pagina||''}catch{st.listas=[]}
    for(const c of document.querySelectorAll('.tv-check'))c.hidden=!st.conta;              // 3.2.1: guardar na conta Lume
    for(const w of document.querySelectorAll('.tv-web'))w.hidden=!st.pagina;
    if(!st.listas.some(l=>l.id===st.listaId))st.listaId=st.listas[0]?.id||'';
    el.lista.innerHTML=st.listas.map(l=>'<option value="'+esc(l.id)+'">'+esc(l.nome)+'</option>').join('');
    el.lista.value=st.listaId;el.lista.hidden=st.listas.length<2;
    el.vazio.hidden=st.listas.length>0;el.grade.hidden=!st.listas.length;el.listasBtn.hidden=!st.listas.length;el.busca.hidden=!st.listas.length;
    renderDlg();
    if(st.listaId)await abreLista(st.listaId);else{st.dados=null;para()}
  }
  async function abreLista(id){
    st.listaId=id;guarda('lume-tv-lista',id);
    el.canais.innerHTML='<p class="tv-aviso"><span class="tv-roda" aria-hidden="true"></span> Abrindo a lista…</p>';
    try{st.dados=await api.tvCanais(id)}
    catch(error){st.dados={canais:[],grupos:[]};el.canais.innerHTML='<p class="tv-aviso">'+esc(erroTexto(error))+'</p>';return}
    st.grupo=TODOS;contaGrupos();filtra();
  }
  const erroTexto=e=>String(e?.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,'');

  // ---------------------------------------------------------------- grupos e canais
  function contaGrupos(){
    const d=st.dados;if(!d)return;
    const urls=new Set(d.canais.map(c=>c.url));
    const especiais=[[TODOS,'Todos os canais',d.canais.length,'tudo'],[FAVS,'Favoritos',[...st.fav].filter(u=>urls.has(u)).length,'fav'],[VISTOS,'Vistos por último',st.vistos.filter(u=>urls.has(u)).length,'vistos']];
    el.grupos.innerHTML=especiais.map(([id,nome,n,ic])=>botaoGrupo(id,nome,n,ic)).join('')+'<hr>'+d.grupos.map(g=>botaoGrupo(g.nome,g.nome,g.total,'')).join('');
  }
  const botaoGrupo=(id,nome,n,ic)=>'<button type="button" class="tv-grupo focusable'+(id===st.grupo?' ativo':'')+'" data-grupo="'+esc(id)+'"'+(ic?' data-ic="'+ic+'"':'')+'><span>'+esc(nome)+'</span><small>'+n+'</small></button>';

  function filtra(){
    const d=st.dados;if(!d)return;
    const q=st.busca.trim().toLowerCase();
    let idx;
    if(q)idx=d.canais.map((_c,i)=>i).filter(i=>d.canais[i].nome.toLowerCase().includes(q));
    else if(st.grupo===TODOS)idx=d.canais.map((_c,i)=>i);
    else if(st.grupo===FAVS)idx=d.canais.map((_c,i)=>i).filter(i=>st.fav.has(d.canais[i].url));
    else if(st.grupo===VISTOS){const pos=new Map(d.canais.map((c,i)=>[c.url,i]));idx=st.vistos.map(u=>pos.get(u)).filter(i=>i!==undefined)}
    else idx=d.canais.map((_c,i)=>i).filter(i=>d.canais[i].grupo===st.grupo);
    st.filtrados=idx;st.mostrados=0;
    el.titulo.textContent=q?'Busca: '+st.busca.trim():st.grupo===TODOS?'Todos os canais':st.grupo===FAVS?'Favoritos':st.grupo===VISTOS?'Vistos por último':st.grupo;
    el.titulo.dataset.n=idx.length+(idx.length===1?' canal':' canais');
    el.canais.innerHTML='';el.canais.scrollTop=0;
    if(!idx.length){el.canais.innerHTML='<p class="tv-aviso">'+(q?'Nenhum canal com esse nome.':st.grupo===FAVS?'Nenhum favorito ainda. No canal, aperte Triângulo (ou o botão Favoritar).':st.grupo===VISTOS?'Os canais que você assistir aparecem aqui.':'Nenhum canal neste grupo.')+'</p>';return}
    maisCanais();
  }
  function maisCanais(){
    const d=st.dados,de=st.mostrados,ate=Math.min(st.filtrados.length,de+LOTE);if(de>=ate)return;
    const html=[];
    for(let k=de;k<ate;k++){
      const i=st.filtrados[k],c=d.canais[i];
      const logo=c.logo?'<img src="'+esc(c.logo)+'" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement(\'b\'),{textContent:this.dataset.l}))" data-l="'+esc(inicial(c.nome))+'">':'<b>'+esc(inicial(c.nome))+'</b>';
      html.push('<button type="button" class="tv-canal focusable'+(st.fav.has(c.url)?' fav':'')+(i===st.atual?' tocando':'')+'" data-i="'+i+'" style="--tom:'+tom(c.nome)+'"><span class="tv-num">'+(k+1)+'</span><span class="tv-logo">'+logo+'</span><span class="tv-nome">'+esc(c.nome)+'</span><span class="tv-ao-vivo" aria-hidden="true"></span></button>');
    }
    el.canais.insertAdjacentHTML('beforeend',html.join(''));st.mostrados=ate;
  }
  function marcaAtual(){for(const b of el.canais.querySelectorAll('.tv-canal'))b.classList.toggle('tocando',Number(b.dataset.i)===st.atual)}
  function mostraInfo(){
    const c=st.dados?.canais[st.atual];
    if(!c){el.info.innerHTML='<p class="tv-dica">Escolha um canal para ver a prévia aqui.</p>';return}
    const fav=st.fav.has(c.url);
    el.info.innerHTML='<div class="tv-info-topo"><span class="tv-logo grande" style="--tom:'+tom(c.nome)+'">'+(c.logo?'<img src="'+esc(c.logo)+'" alt="" referrerpolicy="no-referrer" onerror="this.remove()">':'<b>'+esc(inicial(c.nome))+'</b>')+'</span>'+
      '<div><h3>'+esc(c.nome)+'</h3><p>'+esc(c.grupo)+'</p></div></div>'+
      '<div class="tv-acoes"><button type="button" class="primary-button focusable" data-tv="cheia">Tela cheia</button><button type="button" class="ghost-button focusable" data-tv="fav">'+(fav?'Tirar dos favoritos':'Favoritar')+'</button></div>';
  }

  // ---------------------------------------------------------------- tela cheia
  function abreTela(){
    const c=st.dados?.canais[st.atual];if(!c)return;
    el.telaVideo.append(el.caixa);
    if(!el.tela.open)el.tela.showModal();
    api.tvTelaCheia?.(true);faixa();
    window.lumePad?.focusEl?.(el.zap)||el.zap.focus();
  }
  function fechaTela(){
    $('#tvPrevia').prepend(el.caixa);
    api.tvTelaCheia?.(false);
    const b=el.canais.querySelector('.tv-canal[data-i="'+st.atual+'"]');
    if(b){b.scrollIntoView({block:'nearest'});window.lumePad?.focusEl?.(b)||b.focus()}
  }
  let faixaTempo=0;
  function faixa(fixa){
    const c=st.dados?.canais[st.atual];if(!c)return;
    const pos=st.filtrados.indexOf(st.atual);
    el.faixa.innerHTML='<span class="tv-logo grande" style="--tom:'+tom(c.nome)+'">'+(c.logo?'<img src="'+esc(c.logo)+'" alt="" referrerpolicy="no-referrer" onerror="this.remove()">':'<b>'+esc(inicial(c.nome))+'</b>')+'</span>'+
      '<div class="tv-faixa-texto"><small>'+(pos>=0?(pos+1)+' · ':'')+esc(c.grupo)+'</small><h3>'+esc(c.nome)+'</h3></div>'+
      '<p class="tv-faixa-dicas"><span>▲▼ Trocar canal</span><span>◀▶ Volume</span><span>Bola / Esc Voltar</span></p>';
    el.faixa.classList.add('on');clearTimeout(faixaTempo);
    if(!fixa)faixaTempo=setTimeout(()=>el.faixa.classList.remove('on'),4000);
  }
  function zapeia(passo){
    if(!st.filtrados.length)return;
    let pos=st.filtrados.indexOf(st.atual);if(pos<0)pos=0;
    pos=(pos+passo+st.filtrados.length)%st.filtrados.length;
    while(st.mostrados<=pos)maisCanais();
    window.lumeSom?.toca('aba');toca(st.filtrados[pos]);faixa();
  }
  let volTempo=0;
  function volume(passo){
    const v=el.video;v.muted=false;v.volume=Math.min(1,Math.max(0,Math.round((v.volume+passo*.1)*10)/10));
    guarda('lume-tv-volume',v.volume);
    el.volume.textContent='Volume '+Math.round(v.volume*100)+'%';el.volume.classList.add('on');
    clearTimeout(volTempo);volTempo=setTimeout(()=>el.volume.classList.remove('on'),1400);
  }

  // ---------------------------------------------------------------- janela das listas
  function renderDlg(){
    const quando=t=>t?new Date(t).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'nunca';
    el.dlgLista.innerHTML=st.listas.length?st.listas.map(l=>'<div class="tv-lista-linha" data-id="'+esc(l.id)+'"><div><b>'+esc(l.nome)+(l.contaId?' <span class="tv-selo">Na conta</span>':'')+'</b><small>'+l.total+' canais · atualizada '+quando(l.atualizada)+(l.erro?' · <em class="tv-erro">'+esc(l.erro)+'</em>':'')+'</small></div>'+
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
      form.reset();aviso.textContent=nova.total+' canais adicionados.';
      st.listaId=nova.id;await carregaListas();
      if(el.dlg.open)el.dlg.close();
    }catch(error){aviso.textContent=erroTexto(error);aviso.classList.add('tv-erro')}
    finally{botoes.forEach(b=>b.disabled=false)}
  }

  // ---------------------------------------------------------------- eventos
  let previa=0;
  el.canais.addEventListener('focusin',e=>{
    const b=e.target.closest('.tv-canal');if(!b)return;
    const i=Number(b.dataset.i);st.focado=i;
    if(!b.nextElementSibling||[...el.canais.children].indexOf(b)>=st.mostrados-24)maisCanais();   // perto do fim: traz mais
    clearTimeout(previa);if(i!==st.atual)previa=setTimeout(()=>{if(st.focado===i&&st.visivel)toca(i)},ESPERA_PREVIA);
  });
  el.canais.addEventListener('click',e=>{
    const b=e.target.closest('.tv-canal');if(!b)return;
    const i=Number(b.dataset.i);clearTimeout(previa);
    if(i===st.atual)abreTela();else toca(i);
  });
  el.canais.addEventListener('dblclick',e=>{if(e.target.closest('.tv-canal'))abreTela()});
  el.canais.addEventListener('scroll',()=>{if(el.canais.scrollTop+el.canais.clientHeight>el.canais.scrollHeight-600)maisCanais()},{passive:true});
  el.grupos.addEventListener('click',e=>{
    const b=e.target.closest('.tv-grupo');if(!b)return;
    st.grupo=b.dataset.grupo;if(st.busca){st.busca='';el.busca.value=''}
    for(const g of el.grupos.querySelectorAll('.tv-grupo'))g.classList.toggle('ativo',g===b);
    filtra();
  });
  let buscaTempo=0;
  el.busca.addEventListener('input',()=>{clearTimeout(buscaTempo);buscaTempo=setTimeout(()=>{st.busca=el.busca.value;filtra()},180)});
  el.lista.addEventListener('change',()=>abreLista(el.lista.value));
  el.listasBtn.addEventListener('click',()=>{renderDlg();el.dlg.showModal()});
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-tv]');if(!b||!b.closest('#tvPage,#tvTela,#tvListasDlg'))return;
    const acao=b.dataset.tv,id=b.closest('[data-id]')?.dataset.id;
    if(acao==='cheia')abreTela();
    else if(acao==='fav')alternaFav(st.atual);
    else if(acao==='tentar')toca(st.atual);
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
  el.video.volume=Math.min(1,Math.max(0,Number(le('lume-tv-volume',1))));

  window.lumeTv={
    visible(on){
      st.visivel=on;
      if(on&&!st.carregou){st.carregou=true;carregaListas()}
      if(!on){clearTimeout(previa);if(!el.tela.open){para();st.atual=-1;marcaAtual();mostraInfo();estado('','')}}
    },
    // Triângulo/Y ou botão direito num canal (opcoes.js)
    opcoes(alvo){
      const b=alvo?.closest?.('#tvPage .tv-canal');if(!b)return null;
      const i=Number(b.dataset.i),c=st.dados?.canais[i];if(!c)return null;
      return {titulo:c.nome,itens:[['Assistir em tela cheia',()=>{toca(i);abreTela()}],[st.fav.has(c.url)?'Tirar dos favoritos':'Favoritar',()=>alternaFav(i)]]};
    },
    _st:st
  };
  mostraInfo();
})();
