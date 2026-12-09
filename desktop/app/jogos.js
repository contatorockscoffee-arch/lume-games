// Jogos: a estante de capas (docs/visual/modelo.html). Reúne as ROMs e o que foi baixado da Loja, o mais jogado por último primeiro.
// A seleção fica no centro e a fileira desliza com uma mola (grade.js). Só as capas perto do centro existem na página.
(function(){
  const pagina=document.getElementById('jogosPage');if(!pagina||!window.lumeRetroUi)return;
  const q=s=>pagina.querySelector(s),ui=window.lumeRetroUi;
  const esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const CHAVE='lume-jogados-v1',LADO=6,ESTRELA='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.62 5.53 6.06.75-4.46 4.18 1.15 6.01L12 16.74l-5.37 2.93 1.15-6.01-4.46-4.18 6.06-.75z"/></svg>';
  const estante=q('#estante'),mira=q('.mira'),ficha=q('.ficha'),nome=q('#estanteNome'),info=q('#estanteInfo'),jogar=q('#estanteJogar'),fav=q('#estanteFavorito'),filtros=q('#estanteFiltros');
  const calmo=matchMedia('(prefers-reduced-motion:reduce)'),ordena=new Intl.Collator('pt-BR',{sensitivity:'base',numeric:true});
  let jogados={};try{jogados=JSON.parse(localStorage.getItem(CHAVE))||{}}catch{}
  let todos=[],lista=[],filtro='todos',sel=0,pos=0,vel=0,antes=0,andando=false,altura=0,esperaFicha=0;
  const capas=new Map(),livres=[];

  // ---------- lista
  const chave=x=>x.tipo==='rom'?'rom:'+x.g.id:'hb:'+x.id;
  function monta(){
    const antesSel=lista[sel]&&chave(lista[sel]);
    todos=[...ui.library.games.map(g=>({tipo:'rom',g,id:g.id,titulo:g.title,console:g.console,nomeConsole:g.consoleName||g.consoleLabel})),
      ...ui.downloaded.map(d=>({tipo:'hb',d,id:d.entry.id||d.entry.copy.path,titulo:d.entry.title,console:'baixados',nomeConsole:'Baixado da Loja'}))];
    for(const x of todos)x.em=Number(jogados[chave(x)])||0;
    todos.sort((a,b)=>b.em-a.em||ordena.compare(a.titulo,b.titulo));
    const conta=new Map();for(const x of todos)conta.set(x.console,(conta.get(x.console)||0)+1);
    const chips=[['todos','Todos',todos.length],...ui.library.consoles.filter(c=>conta.has(c.id)).map(c=>[c.id,c.name,conta.get(c.id)])];
    if(conta.has('baixados'))chips.push(['baixados','Baixados da Loja',conta.get('baixados')]);
    if(!chips.some(([id])=>id===filtro))filtro='todos';
    filtros.hidden=chips.length<3;
    const html=chips.map(([id,r,n])=>'<button type="button" class="filter-chip focusable" data-estante="'+esc(id)+'" aria-pressed="'+(id===filtro)+'">'+esc(r)+' <span>'+n+'</span></button>').join('');
    if(filtros.dataset.html!==html){const foco=filtros.contains(document.activeElement)&&document.activeElement.dataset.estante;filtros.dataset.html=html;filtros.innerHTML=html;if(foco)filtros.querySelector('[data-estante="'+CSS.escape(foco)+'"]')?.focus({preventScroll:true})}
    lista=filtro==='todos'?todos:todos.filter(x=>x.console===filtro);
    q('#estanteVazia').hidden=todos.length>0;q('.estante-corpo').hidden=!todos.length;
    const i=antesSel?lista.findIndex(x=>chave(x)===antesSel):-1;sel=i>=0?i:Math.min(todos.some(x=>x.em)?0:2,Math.max(0,lista.length-1));
    pos=sel;vel=0;solta();desenha();mostraFicha(0);
  }
  function solta(){for(const no of capas.values()){no.remove();livres.push(no)}capas.clear()}

  // ---------- desenho: cada capa é posta no lugar pela distância até a posição da mola
  function nova(i){
    const x=lista[i],no=livres.pop()||Object.assign(document.createElement('div'),{className:'capa',innerHTML:'<div class="chao"><img alt="" decoding="async"></div><div class="arte"><img alt="" decoding="async"><i></i></div><span class="estrela" hidden>'+ESTRELA+'</span>'});
    no.escuro=no.querySelector('.arte i');no.dataset.i=i;no.style.setProperty('--ordem',Math.abs(i-sel));
    const [chao,arte]=no.querySelectorAll('img'),url=x.tipo==='rom'?ui.capaDe(x.g):ui.capaBaixado(x.d);
    for(const img of [chao,arte]){if(x.tipo==='rom')img.dataset.coverFor=x.id;else delete img.dataset.coverFor;img.onerror=()=>{img.onerror=null;img.src=window.lumeTema.capa(x.titulo,x.nomeConsole)};img.src=url}
    if(x.tipo==='rom')ui.pedeCapa(x.id);
    no.querySelector('.estrela').hidden=!favorito(x);
    estante.append(no);capas.set(i,no);return no;
  }
  function desenha(){
    if(!lista.length||!altura)return;
    const k=altura/480,centro=Math.round(pos),a0=Math.max(0,centro-LADO),a1=Math.min(lista.length-1,centro+LADO);
    for(const [i,no] of capas)if(i<a0||i>a1){capas.delete(i);no.remove();livres.push(no)}
    for(let i=a0;i<=a1;i++){
      const no=capas.get(i)||nova(i),d=i-pos,a=Math.abs(d),s=Math.sign(d),t=Math.min(a,1);
      no.style.transform='translate3d('+(s*(t*340+Math.max(0,a-1)*286)*k).toFixed(2)+'px,'+(40*t*k).toFixed(2)+'px,0) scale('+(1-.26*t).toFixed(4)+')';
      const z=100-Math.round(a*10);if(no.z!==z){no.z=z;no.style.zIndex=z}
      no.escuro.style.opacity=Math.min(.75,t*.15+a*.15).toFixed(3);
    }
    const d=centro-pos,t=Math.abs(d);
    mira.style.transform='translate3d('+(d*340*k).toFixed(2)+'px,'+(40*t*k).toFixed(2)+'px,0) scale('+(1-.26*t).toFixed(4)+')';
    mira.style.opacity=Math.max(0,1-t*2.2).toFixed(3);
  }
  function quadro(agora){
    const e=window.lumeRolagem.mola({pos,vel},sel,(agora-antes)/1000);antes=agora;pos=e.pos;vel=e.vel;
    if(Math.abs(pos-sel)<.0008&&Math.abs(vel)<.01){pos=sel;vel=0;andando=false}
    desenha();if(andando)requestAnimationFrame(quadro);
  }
  function vai(i){
    i=Math.max(0,Math.min(lista.length-1,i));if(i===sel||!lista.length)return false;
    const lado=Math.sign(i-sel);
    // salto grande (letra, fim da lista): começa perto, para não desenhar centenas de capas no caminho
    if(Math.abs(i-pos)>LADO*2){pos=i-lado*LADO;vel=0}
    sel=i;window.lumeFundo?.anda(lado);
    if(calmo.matches){pos=sel;vel=0;desenha()}
    else if(!andando){andando=true;antes=performance.now();requestAnimationFrame(quadro)}
    mostraFicha(lado);return true;
  }

  // ---------- nome, console, última vez
  const dia=t=>{const d=new Date(t);return new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime()};
  function quando(t){
    if(!t)return 'Ainda não jogado';
    const n=Math.round((dia(Date.now())-dia(t))/864e5);
    return n<=0?'Jogado hoje':n===1?'Jogado ontem':n<30?'Jogado há '+n+' dias':'Jogado em '+new Date(t).toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
  }
  const registro=x=>x.tipo==='rom'?window.lumeFavorites?.retroRecord(x.g):window.lumeFavorites?.homebrewRecord(x.d);
  const favorito=x=>Boolean(window.lumeFavorites?.isFavorite((x.tipo==='rom'?'retro:':'homebrew:')+x.id));
  function reinicia(no,classe){no.classList.remove(classe);for(const a of no.getAnimations({subtree:true}))a.cancel();requestAnimationFrame(()=>no.classList.add(classe))}
  function mostraFicha(lado){
    const x=lista[sel];if(!x)return;
    nome.textContent=x.titulo;nome.title=x.titulo;info.textContent=x.nomeConsole+', '+(x.tipo==='hb'?'pronto no PC':quando(x.em).toLowerCase());
    jogar.textContent=x.tipo==='rom'?'Jogar':'Abrir';
    fav.textContent=favorito(x)?'Tirar dos favoritos':'Favoritar';
    estante.setAttribute('aria-label',x.titulo+', '+info.textContent+', '+(sel+1)+' de '+lista.length);
    if(lado){ficha.style.setProperty('--lado',lado*28+'px');reinicia(ficha,'troca');reinicia(mira,'brilha')}
    clearTimeout(esperaFicha);esperaFicha=setTimeout(()=>window.lumeFundo?.luz(window.lumeTema.tomDe(x.titulo)),lado?60:0);
  }

  // ---------- ações
  const atual=()=>lista[sel]||null;
  function joga(){const x=atual();if(!x)return;if(x.tipo==='rom')ui.play(x.g.id);else ui.openHomebrew(x.id)}
  function detalhes(){const x=atual();if(!x)return;if(x.tipo==='rom')ui.openDetails(x.g.id);else ui.openHomebrew(x.id)}
  function favorita(){const x=atual(),r=x&&registro(x);if(!r)return;window.lumeFavorites.toggle(r);pintaFavoritos()}
  function pintaFavoritos(){for(const [i,no] of capas)no.querySelector('.estrela').hidden=!favorito(lista[i]);const x=atual();if(x)fav.textContent=favorito(x)?'Tirar dos favoritos':'Favoritar'}
  jogar.addEventListener('click',joga);q('#estanteDetalhes').addEventListener('click',detalhes);fav.addEventListener('click',favorita);
  estante.addEventListener('click',e=>{const c=e.target.closest('.capa');estante.focus({preventScroll:true});if(!c)return;const i=Number(c.dataset.i);if(i===sel)detalhes();else{vai(i);window.lumeSom?.toca('mover')}});
  let roda=0;estante.addEventListener('wheel',e=>{if(e.ctrlKey)return;const d=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;e.preventDefault();const t=performance.now();if(t-roda<60)return;roda=t;vai(sel+Math.sign(d))},{passive:false});
  filtros.addEventListener('click',e=>{const b=e.target.closest('[data-estante]');if(!b)return;filtro=b.dataset.estante;sel=0;lista=[];monta();filtros.querySelector('[data-estante="'+CSS.escape(filtro)+'"]')?.focus({preventScroll:true})});
  filtros.addEventListener('wheel',e=>{if(!e.deltaY||filtros.scrollWidth<=filtros.clientWidth)return;e.preventDefault();filtros.scrollLeft+=e.deltaY},{passive:false});
  filtros.addEventListener('focusin',e=>e.target.scrollIntoView({block:'nearest',inline:'center',behavior:calmo.matches?'auto':'smooth'}));
  q('#estanteEscanear').addEventListener('click',()=>document.getElementById('retroScan').click());
  q('#estanteLoja').addEventListener('click',()=>window.lumeNav.show('loja'));
  new ResizeObserver(()=>{const c=mira.offsetHeight-18;if(c>0&&c!==altura){altura=c;desenha()}}).observe(estante);

  let pendente=false;
  window.lumeEmulacao.peca({solta(){solta();livres.length=0;andando=false;pendente=true}});
  function atualiza(){if(pagina.hidden){pendente=true;return}pendente=false;monta()}
  window.lumeJogos={atualiza,joga,detalhes,favorita,pintaFavoritos,vai,get atual(){return atual()},get sel(){return sel},get lista(){return lista},get parado(){return !andando},
    passo:d=>vai(sel+d),
    letra(d){                                              // L2/R2: pula para a próxima inicial
      if(!lista.length)return false;const L=window.lumeShell.letterOf,l=L(lista[sel].titulo);let i=sel;
      while(i+d>=0&&i+d<lista.length&&L(lista[i].titulo)===l)i+=d;
      if(d<0)while(i>0&&L(lista[i-1].titulo)===L(lista[i].titulo))i--;
      return vai(i);
    },
    jogou(id){jogados['rom:'+id]=Date.now();try{localStorage.setItem(CHAVE,JSON.stringify(jogados))}catch{}pendente=true},
    entra(){if(pendente||!todos.length)atualiza()}};
  // voltou do jogo: ele vai para a frente da estante
  window.addEventListener('focus',()=>{if(pendente&&!pagina.hidden)atualiza()});
  atualiza();
})();
