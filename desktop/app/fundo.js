// Fundo: luz do jogo escolhido, símbolos do controle flutuando e a animação de abertura (docs/visual/README.md).
(function(){
  const CHAVE='lume-fundo-animado-v1',b=document.body;
  const calmo=matchMedia('(prefers-reduced-motion:reduce)');
  const fundo=document.createElement('div');fundo.className='fundo';fundo.setAttribute('aria-hidden','true');
  fundo.innerHTML='<div class="ambiente on"></div><div class="ambiente"></div><div class="flutua"></div><div class="flutua"></div>';
  const [luzA,luzB,longe,perto]=fundo.children;
  // símbolo, posição em % da tela, tamanho e camada (0 longe, 1 perto): os mesmos do modelo
  const FORMAS={x:['M5 5 19 19M19 5 5 19','bx'],t:['M12 4 21 19H3Z','bt'],q:['M5 5H19V19H5Z','bq'],o:['M12 4a8 8 0 1 0 .01 0Z','bo']};
  [['t',3,20,120,1],['x',13,74,150,1],['o',27,11,84,0],['q',30,90,64,0],['x',47,15,58,0],['t',64,82,92,0],['q',70,12,124,1],['o',79,73,170,1],['x',90,24,96,0],['t',94,60,66,0],['q',4,50,60,0],['o',44,93,50,0]]
    .forEach(([f,x,y,t,c],i)=>{
      const e=document.createElement('span'),[d,cor]=FORMAS[f],lado='calc('+t+'vw/19.2)';
      e.style.cssText='left:'+x+'%;top:'+y+'%;width:'+lado+';height:'+lado+';color:var(--'+cor+');--o:'+(c?.2:.12)+';--g:'+(c?1.5:2)+';--t:'+(11+i%5*2.3)+'s;--d:-'+i*3.7+'s;--x:'+(i%2?34:-34)+'px;--r1:'+(i%2?-14:10)+'deg;--r2:'+(i%2?16:-18)+'deg';
      e.innerHTML='<svg viewBox="0 0 24 24"><path d="'+d+'"/></svg>';(c?perto:longe).append(e);
    });
  b.prepend(fundo);

  let ligado=localStorage.getItem(CHAVE)!=='nao',jogando=false;
  // Para com a janela escondida, com jogo aberto (a janela do jogo fica na frente), vendo a tela do PS4/Bartop ou por escolha.
  function confere(){
    const v=b.dataset.view;
    longe.hidden=perto.hidden=!ligado;
    b.classList.toggle('fundo-parado',!ligado||calmo.matches||document.hidden||!document.hasFocus()||jogando||v==='remoteplay'||v==='bartop');
  }
  document.addEventListener('visibilitychange',confere);
  window.addEventListener('focus',()=>{jogando=false;confere()});window.addEventListener('blur',confere);calmo.addEventListener('change',confere);
  let passo=0;
  function anda(delta){                                   // o foco mudou: os símbolos andam um pouco para o lado
    if(b.classList.contains('fundo-parado'))return;
    passo=Math.max(-6,Math.min(6,passo+delta));
    longe.style.transform='translateX('+(-passo*10)+'px)';perto.style.transform='translateX('+(-passo*24)+'px)';
  }
  let atual='',vez=0,esperaLuz=0;
  function luz(cor){                                      // troca a cor do fundo cruzando duas camadas
    if(!cor||cor===atual)return;
    clearTimeout(esperaLuz);
    esperaLuz=setTimeout(()=>{atual=cor;vez^=1;const [entra,sai]=vez?[luzB,luzA]:[luzA,luzB];entra.style.setProperty('--tom',cor);entra.classList.add('on');sai.classList.remove('on')},90);
  }
  window.lumeEmulacao.peca({solta(){fundo.remove()},volta(){b.prepend(fundo);confere()}});
  window.lumeFundo={anda,luz,confere,jogoAbriu(){jogando=true;confere()},get ligado(){return ligado},
    liga(sim){ligado=Boolean(sim);if(ligado)localStorage.removeItem(CHAVE);else localStorage.setItem(CHAVE,'nao');confere()}};
  confere();

  // ---------- abertura: uns 2 s, some com qualquer tecla, clique ou botão (e corta o som). O app carrega por baixo, sem esperar.
  const tela=document.getElementById('abertura');
  let aberta=Boolean(tela)&&!calmo.matches&&!document.hidden,relogio=0;
  function acaba(){aberta=false;clearInterval(relogio);setTimeout(()=>b.classList.remove('abrindo'),700)}   // as capas ainda estão subindo
  function pular(){
    if(!aberta)return false;
    aberta=false;clearInterval(relogio);b.classList.remove('abrindo');tela.classList.add('sai');setTimeout(()=>tela.remove(),130);window.lumeSom?.para();return true;
  }
  function comeca(){
    clearInterval(relogio);if(!aberta)return;
    b.classList.add('abrindo');window.lumeSom?.toca('abertura');
    setTimeout(()=>{if(aberta){tela.remove();acaba()}},2110);
  }
  if(aberta){
    // imagem e som saem juntos: espera o som abrir da memória, no máximo 0,3 s
    const inicio=performance.now();relogio=setInterval(()=>{if(window.lumeSom?.tem('abertura')||performance.now()-inicio>300)comeca()},16);
    for(const tipo of ['keydown','pointerdown'])window.addEventListener(tipo,e=>{if(pular()){e.preventDefault();e.stopImmediatePropagation()}},true);
  }else tela?.remove();
  window.lumeAbertura={pular,get aberta(){return aberta}};
})();
