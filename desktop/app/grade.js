// Rolagem com mola e grade que só desenha o que está na tela (20.000 jogos custam o mesmo que 50).
(function(){
  const semMovimento=matchMedia('(prefers-reduced-motion:reduce)');
  // Mola sem balanço (rigidez 190, amortecimento crítico), pelo tempo real: a mesma da estante e do modelo.
  function mola(estado,alvo,dt){
    const k=190,c=2*Math.sqrt(k);dt=Math.min(.05,dt||.016);
    for(let n=4,h=dt/n;n--;){estado.vel+=(-k*(estado.pos-alvo)-c*estado.vel)*h;estado.pos+=estado.vel*h}
    return estado;
  }
  const raiz=()=>document.scrollingElement;
  const rolando=new Map();
  function rola(no,alvo){
    alvo=Math.max(0,Math.min(no.scrollHeight-no.clientHeight,alvo));
    if(semMovimento.matches){no.scrollTop=alvo;return}
    let r=rolando.get(no);
    if(r){r.alvo=alvo;return}
    if(Math.abs(no.scrollTop-alvo)<1)return;
    r={pos:no.scrollTop,vel:0,alvo,antes:performance.now()};rolando.set(no,r);
    const quadro=agora=>{
      if(rolando.get(no)!==r)return;
      mola(r,r.alvo,(agora-r.antes)/1000);r.antes=agora;
      if(Math.abs(r.pos-r.alvo)<.5&&Math.abs(r.vel)<8){no.scrollTop=r.alvo;rolando.delete(no);return}
      no.scrollTop=r.pos;requestAnimationFrame(quadro);
    };
    requestAnimationFrame(quadro);
  }
  const para=()=>rolando.clear();
  for(const tipo of ['wheel','pointerdown','touchstart'])window.addEventListener(tipo,para,{passive:true,capture:true});
  function rolaveis(el){
    const lista=[];
    for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement)if(p.scrollHeight>p.clientHeight+1&&/auto|scroll/.test(getComputedStyle(p).overflowY))lista.push(p);
    if(!el.closest('dialog,.login-gate,[popover]'))lista.push(raiz());
    return lista;
  }
  let alturaTopo=0;
  function mostra(el){
    let peca=el;
    if(!alturaTopo)alturaTopo=document.querySelector('.topbar')?.offsetHeight||72;
    for(const no of rolaveis(el)){
      const pagina=no===raiz(),a=peca.getBoundingClientRect(),b=pagina?{top:0,bottom:innerHeight}:no.getBoundingClientRect();
      const cima=b.top+(pagina?alturaTopo+18:14),baixo=b.bottom-(pagina?(document.body.classList.contains('big-picture')?74:26):14);
      if(a.top<cima)rola(no,no.scrollTop+a.top-cima);
      else if(a.bottom>baixo)rola(no,no.scrollTop+Math.min(a.bottom-baixo,a.top-cima));
      else if(rolando.has(no))rolando.get(no).alvo=Math.max(0,no.scrollTop);
      if(!pagina&&a.height<b.bottom-b.top)peca=no;
    }
  }

  // ---------------------------------------------------------------- grade
  const VAO_X=20,VAO_Y=24,NOME=54,grades=new Map();
  const minimo=()=>parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--card-min'))||180;
  function criar(no,{html,chave,aoDesenhar}){
    let lista=[],colunas=1,largura=0,passo=1,alvo=-1,pedido=0;
    const cartoes=new Map(),molde=document.createElement('template');
    no.classList.add('grade-virtual');
    function mede(){
      const w=no.clientWidth;if(!w)return false;
      colunas=Math.max(1,Math.floor((w+VAO_X)/(minimo()+VAO_X)));largura=(w-(colunas-1)*VAO_X)/colunas;
      passo=Math.ceil(largura*4/3+NOME)+VAO_Y;no.style.height=(lista.length?Math.ceil(lista.length/colunas)*passo:0)+'px';return w;
    }
    const lugar=(el,i)=>{el.style.width=largura+'px';el.style.left=(i%colunas)*(largura+VAO_X)+'px';el.style.top=Math.floor(i/colunas)*passo+'px'};
    function desenha(){
      pedido=0;if(!lista.length||!no.clientWidth)return;
      const topo=no.getBoundingClientRect().top;
      const r0=Math.max(0,Math.floor(-topo/passo)-2),r1=Math.ceil((innerHeight-topo)/passo)+2;
      const quer=i=>{const r=Math.floor(i/colunas);return (r>=r0&&r<r1)||(alvo>=0&&Math.abs(r-Math.floor(alvo/colunas))<=1)};
      for(const [i,el] of cartoes)if(!quer(i)){cartoes.delete(i);el.remove()}
      const novos=[],faixas=[[r0*colunas,Math.min(lista.length,r1*colunas)]];
      if(alvo>=0){const r=Math.floor(alvo/colunas);faixas.push([Math.max(0,(r-1)*colunas),Math.min(lista.length,(r+2)*colunas)])}
      for(const [a,z] of faixas)for(let i=a;i<z;i++)if(!cartoes.has(i)){cartoes.set(i,null);novos.push(i)}
      if(!novos.length)return;
      novos.sort((a,b)=>a-b);
      molde.innerHTML=novos.map(i=>html(lista[i],i)).join('');
      const feitos=[...molde.content.children];
      feitos.forEach((el,n)=>{el.dataset.i=novos[n];lugar(el,novos[n]);cartoes.set(novos[n],el)});
      // a ordem no documento é a da tela (Tab e leitor de tela): entra antes do primeiro cartão de número maior
      const atuais=[...no.children];let k=0;
      for(const el of feitos){const i=Number(el.dataset.i);while(k<atuais.length&&Number(atuais[k].dataset.i)<i)k++;no.insertBefore(el,atuais[k]||null)}
      aoDesenhar?.(feitos);
    }
    const pede=()=>{if(!pedido)pedido=requestAnimationFrame(desenha)};
    function refaz(){
      const foco=no.contains(document.activeElement)?document.activeElement.closest('[data-i]'):null,k=foco&&foco.dataset.k;
      no.replaceChildren();cartoes.clear();
      if(mede()){desenha();if(k!=null){const i=lista.findIndex(x=>String(chave(x))===k);if(i>=0)g.focar(i)?.focus({preventScroll:true})}}
    }
    const g={no,get lista(){return lista},get colunas(){return colunas},get desenhados(){return cartoes.size},refaz,pede,
      mostra(nova){lista=nova;alvo=-1;refaz()},
      indice:el=>{const c=el?.closest?.('[data-i]');return c&&no.contains(c)?Number(c.dataset.i):-1},
      // devolve o cartão pronto para receber o foco, mesmo que ele ainda não estivesse desenhado
      focar(i){if(i<0||i>=lista.length)return null;alvo=i;desenha();return cartoes.get(i)||null}};
    no.addEventListener('focusin',e=>{const i=g.indice(e.target);if(i>=0)alvo=i});
    no.addEventListener('focusout',()=>{setTimeout(()=>{if(!no.contains(document.activeElement)){alvo=-1}},0)});
    let ultima=0;new ResizeObserver(()=>{const w=no.clientWidth;if(w&&w!==ultima){ultima=w;refaz()}}).observe(no);
    grades.set(no,g);return g;
  }
  window.addEventListener('scroll',()=>{for(const g of grades.values())if(g.no.clientWidth)g.pede()},{passive:true});
  window.addEventListener('resize',()=>{alturaTopo=0;for(const g of grades.values())g.pede()});

  // Vizinho direto num cartão de grade (sem medir a página toda): usado pelo direcional e pelas setas.
  function vizinho(el,dir){
    const cartao=el.closest('.media-card'),no=cartao?.parentElement;if(!cartao||el!==cartao)return undefined;
    const g=grades.get(no);
    if(g){
      const i=g.indice(cartao),c=g.colunas,n=g.lista.length;
      if(dir==='left')return i%c?g.focar(i-1):undefined;
      if(dir==='right')return i%c<c-1&&i+1<n?g.focar(i+1):undefined;
      if(dir==='up')return i>=c?g.focar(i-c):undefined;
      return i+c<n?g.focar(i+c):Math.floor(i/c)<Math.floor((n-1)/c)?g.focar(n-1):undefined;
    }
    if(!no.classList.contains('media-grid'))return undefined;
    const todos=no.children,c=Math.max(1,getComputedStyle(no).gridTemplateColumns.split(' ').length),i=Array.prototype.indexOf.call(todos,cartao),n=todos.length;
    const alvo=dir==='left'?(i%c?i-1:-1):dir==='right'?(i%c<c-1?i+1:-1):dir==='up'?i-c:i+c<n?i+c:Math.floor(i/c)<Math.floor((n-1)/c)?n-1:-1;
    return todos[alvo]?.matches('.media-card')?todos[alvo]:undefined;
  }
  window.lumeGrade={criar,vizinho,de:no=>grades.get(no),refaz(){for(const g of grades.values())g.refaz()}};
  window.lumeRolagem={mostra,rola,para,mola};
})();
