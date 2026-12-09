// Sons do menu (docs/visual/README.md, "Sons do menu"). Serve a janela principal e o menu dentro do jogo.
// Só toca em resposta a uma ação da pessoa; sem saída de som, o menu funciona igual.
(function(){
  const CHAVE='lume-som-menu-v1',NOMES=['mover','aba','confirmar','voltar','limite','erro','abertura'];
  // A janela principal abre por file://, que não deixa ler arquivo por fetch: usa o endereço interno do Lume.
  const pasta=location.protocol==='file:'?'lume-retro://app/sons/':new URL('sons/',document.currentScript.src).href;
  let ajuste={volume:4,mudo:false},ac=null,ganho=null,ultimo=0,acao=-1e9,tocando=null;
  const sons={},limpa=v=>({volume:Number.isFinite(Number(v?.volume))?Math.max(0,Math.min(10,Math.round(Number(v.volume)))):4,mudo:Boolean(v?.mudo)});
  try{ajuste=limpa(JSON.parse(localStorage.getItem(CHAVE)))}catch{}
  function aplica(){if(ganho)ganho.gain.value=ajuste.mudo?0:(ajuste.volume/10)**1.6}
  function liga(){
    if(ac)return;
    try{
      ac=new AudioContext({latencyHint:'interactive'});ganho=ac.createGain();ganho.connect(ac.destination);aplica();
      for(const n of NOMES)fetch(pasta+n+'.wav').then(r=>r.arrayBuffer()).then(b=>ac.decodeAudioData(b)).then(b=>{sons[n]=b}).catch(()=>{});
    }catch{ac={}}                                        // sem som neste PC
  }
  function toca(nome){
    if(document.hidden||ajuste.mudo||!ajuste.volume)return false;
    const t=performance.now();if(nome==='mover'&&t-ultimo<70)return false;
    if(!sons[nome])return false;
    try{
      if(ac.state==='suspended')ac.resume();
      const f=ac.createBufferSource();f.buffer=sons[nome];f.connect(ganho);f.start();
      ultimo=t;tocando=f;window.lumeSom.ultimo=nome;return true;
    }catch{return false}
  }
  const agiu=()=>{acao=performance.now()};
  for(const tipo of ['pointerdown','keydown'])window.addEventListener(tipo,e=>{if(e.isTrusted)agiu()},true);
  window.lumeSom={toca,agiu,tem:nome=>Boolean(sons[nome]),ultimo:'',get ajuste(){return {...ajuste}},get pronto(){return Object.keys(sons).length===NOMES.length},
    recente:(ms=400)=>performance.now()-acao<ms,
    para(){try{tocando?.stop()}catch{}},
    muda(novo,guardar=true){ajuste=limpa({...ajuste,...novo});aplica();if(guardar){try{localStorage.setItem(CHAVE,JSON.stringify(ajuste))}catch{}}window.desktop?.somMenu?.(ajuste)}};
  liga();window.desktop?.somMenu?.(ajuste);
})();
