// Modo emulação: Emuladores ocupa o Lume inteiro e o resto do app sai da memória (docs/visual/README.md, "Entrar e sair do modo emulação").
// Cada tela registra a sua parte:  lumeEmulacao.peca({solta(),volta()})  e as consultas repetidas usam  lumeEmulacao.cada(ms,fn).
// Downloads, envios e o save na nuvem não são peças: continuam por trás.
(function(){
  const q=s=>document.querySelector(s),pecas=[],repetidas=[],CAMPOS=['#searchInput','#contentSearch','#roomInput','#chatInput','#ftpmHost','#rpHost','#btHost'];
  let ativo=false,mudando=false,antes=null;
  const ligaRepetida=r=>{r.id=setInterval(r.fn,r.ms)};
  function cada(ms,fn){const r={ms,fn,id:0};repetidas.push(r);if(!ativo)ligaRepetida(r);return r}
  const roda=async nome=>{for(const p of pecas)try{await p[nome]?.()}catch(e){console.error('modo emulação',nome,e)}};
  const doisQuadros=()=>new Promise(r=>{const t=setTimeout(r,120);requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(t);r()}))});

  function andamento(){                                   // o que continua por trás, em palavras
    const n=window.lumeDownloads?.ativos()||{baixando:0,enviando:0};
    return [n.baixando?n.baixando+(n.baixando===1?' download':' downloads'):'',n.enviando?n.enviando+(n.enviando===1?' envio':' envios'):''].filter(Boolean).join(' e ');
  }
  function pintaAndamento(){const t=ativo?andamento():'',no=q('#emuAndamento');no.hidden=!t;no.textContent=t?t+' em andamento':''}

  function guarda(){
    const foco=document.activeElement,campos={};
    for(const s of CAMPOS){const c=q(s);if(c)campos[s]=c.value}
    antes={view:window.lumeNav.current,rolagem:scrollY,campos,ajuste:window.lumeAjustes?.aberto||'',foco:foco&&foco!==document.body?{id:foco.id,k:foco.dataset.k||'',item:foco.dataset.id||''}:null};
  }
  async function entrar({perguntar=true}={}){
    if(ativo||mudando)return false;mudando=true;
    try{
      const aoVivo=window.lumeRemotePlay?.active?'do PS4':window.lumeBartop?.ativo?'do Bartop':'',fica=andamento();
      if(perguntar&&!await window.lumeDialogo.confirmar('Entrar no modo emulação?\nO resto do Lume fecha para sobrar memória para os jogos.'+(fica?'\nContinua por trás: '+fica+'.':'')+(aoVivo?'\nA imagem ao vivo '+aoVivo+' vai ser encerrada.':''),{ok:'Entrar'}))return false;
      guarda();
      if(window.lumeRemotePlay?.active)await window.desktop.rpStop();
      ativo=true;document.body.classList.add('emu-mode');
      for(const r of repetidas){clearInterval(r.id);r.id=0}
      window.lumeNav.show('emuladores',{emulacao:true});
      await roda('solta');
      pintaAndamento();window.lumeFundo?.confere();
      await window.desktop.soltaMemoria?.();              // imagens já abertas que ninguém mais usa
      return true;
    }finally{mudando=false}
  }
  // Espera as capas que vão aparecer ficarem prontas (no máximo 2,5 s)
  async function imagensProntas(){
    const visiveis=[...document.images].filter(i=>i.src&&!i.complete&&i.getClientRects().length&&i.getBoundingClientRect().top<innerHeight);
    await Promise.race([Promise.all(visiveis.map(i=>i.decode().catch(()=>{}))),new Promise(r=>setTimeout(r,2500))]);
  }
  async function sair({perguntar=true,para=''}={}){
    if(!ativo||mudando)return false;mudando=true;
    const tela=q('#carregando');
    try{
      if(perguntar&&!await window.lumeDialogo.confirmar('Sair do modo emulação?\nO Lume abre de novo como estava.',{ok:'Sair'}))return false;
      const t0=performance.now();
      tela.hidden=false;void tela.offsetWidth;tela.classList.add('on');await doisQuadros();
      const a=antes||{view:'jogos',rolagem:0,campos:{}},destino=para||a.view;
      ativo=false;document.body.classList.remove('emu-mode');
      for(const r of repetidas)ligaRepetida(r);
      await roda('volta');
      window.lumeNav.show(destino,{emulacao:true});
      for(const [s,valor] of Object.entries(a.campos)){const c=q(s);if(c&&c.value!==valor){c.value=valor;if(c.type==='search')c.dispatchEvent(new Event('input',{bubbles:true}))}}
      if(a.ajuste&&destino==='configuracoes')window.lumeAjustes.abrir(a.ajuste);
      if(destino==='comunidade')await window.lumeCommunity?.pronta?.();
      await new Promise(r=>setTimeout(r,120));             // a busca espera 90 ms antes de filtrar
      if(destino===a.view){
        window.lumeRolagem?.para();window.scrollTo(0,a.rolagem);await doisQuadros();
        const f=a.foco,no=f&&(f.id?document.getElementById(f.id):f.k?q('section:not([hidden]) [data-k="'+CSS.escape(f.k)+'"]'):f.item?q('section:not([hidden]) [data-id="'+CSS.escape(f.item)+'"]'):null);
        if(no?.getClientRects().length)no.focus({preventScroll:true});
      }
      await imagensProntas();await doisQuadros();
      window.lumeEmulacao.tempoDeSaida=Math.round(performance.now()-t0);
      antes=null;pintaAndamento();return true;
    }finally{
      mudando=false;
      if(!tela.hidden){tela.classList.remove('on');setTimeout(()=>{if(!tela.classList.contains('on'))tela.hidden=true},220)}
    }
  }
  q('#emuExit').addEventListener('click',()=>sair());
  window.lumeEmulacao={entrar,sair,cada,pintaAndamento,peca:p=>pecas.push(p),tempoDeSaida:0,get ativo(){return ativo},get mudando(){return mudando},get contagem(){return {pecas:pecas.length,repetidas:repetidas.length,ligadas:repetidas.filter(r=>r.id).length}}};
})();
