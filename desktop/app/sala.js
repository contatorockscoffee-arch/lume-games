// Modo TV: a tela inicial para o projetor (streamings, filmes do servidor e jogos), só com o controle.
// Liga com "electron . --modo-tv" (é o que o Windows usa ao ligar) ou pelo botão "Modo TV" no alto.
// Dentro dele o Lume inteiro continua igual, em Big Picture; o botão de cima vira "Início" e volta para cá.
(function(){
  const q=(s,r=document)=>r.querySelector(s),d=window.desktop;
  const pagina=q('#salaPage'),botao=q('#salaBtn');
  let ativo=false,aberta=false,estado={},ultimo='netflix';
  const bloco=id=>q('[data-sala="'+id+'"]',pagina);
  const foca=el=>{if(el)window.lumePad?window.lumePad.focusEl(el):el.focus()};
  const toast=(texto,erro)=>window.showToast?.(texto,erro);

  function pinta(){
    botao.querySelector('em').textContent=ativo?'Início':'Modo TV';
    const w=bloco('comWindows');
    w.hidden=!estado.podeComWindows;w.textContent='Abrir ao ligar o PC: '+(estado.comWindows?'Sim':'Não');
    w.setAttribute('aria-pressed',String(Boolean(estado.comWindows)));
    q('small',bloco('filmes')).textContent=estado.temKodi===false?'Falta instalar o Kodi':'Do servidor de casa';
  }
  const relogio=()=>{q('#salaRelogio').textContent=new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})};
  setInterval(relogio,15000);relogio();

  function inicio(){
    if(!ativo)return false;
    if(aberta&&pagina.contains(document.activeElement))return true;
    window.lumePad?.closeKeyboard?.();
    if(window.lumeNav?.current==='tv')window.lumeNav.saiTv();      // nada fica tocando atrás da tela inicial
    aberta=true;pagina.hidden=false;document.body.classList.add('sala-aberta');relogio();
    foca(bloco(ultimo));
    d?.salaEstado?.().then(e=>{estado=e||{};pinta()}).catch(()=>{});
    return true;
  }
  function fecha(){aberta=false;pagina.hidden=true;document.body.classList.remove('sala-aberta')}
  async function liga(){
    ativo=true;document.body.classList.add('sala-modo');
    try{estado=await d?.salaModo?.(true)||{}}catch{}
    await window.lumeShell.setBigPicture(true);
    pinta();inicio();
  }
  async function sai(){
    ativo=false;fecha();document.body.classList.remove('sala-modo');
    try{estado=await d?.salaModo?.(false)||{}}catch{}
    await window.lumeShell.setBigPicture(false);
    pinta();window.lumeNav.show('jogos');
  }

  async function abre(id){
    ultimo=id;
    if(id==='jogos'){fecha();await window.lumeNav.show('jogos');window.lumePad?.focusEl(window.lumePad.firstIn());return}
    let r;try{r=await d?.salaAbrir?.(id)}catch(error){r={ok:false,erro:String(error?.message||error)}}
    if(r?.falta==='kodi'){
      const sim=await window.lumeDialogo.confirmar('Para ver os filmes do servidor, instale o Kodi neste PC.\nAbrir a página de download agora?',{ok:'Abrir a página'});
      if(sim)await d.salaAbrir('baixar-kodi');
      else foca(bloco(id));
    }else if(r&&r.ok===false)toast('Não consegui abrir. '+(r.erro||''),true);
  }
  async function energia(acao){
    const nome=acao==='desligar'?'Desligar':'Reiniciar';
    if(await window.lumeDialogo.confirmar(nome+' o PC agora?',{ok:nome}))await d?.salaEnergia?.(acao);
    foca(bloco(acao));
  }

  pagina.addEventListener('click',async event=>{
    const el=event.target.closest('[data-sala]');if(!el)return;
    const id=el.dataset.sala;
    if(id==='sair')return sai();
    if(id==='desligar'||id==='reiniciar')return energia(id);
    if(id==='comWindows'){try{estado=await d.salaComWindows(!estado.comWindows)}catch{}pinta();return}
    window.lumeSom?.toca('confirmar');abre(id);
  });
  botao.addEventListener('click',()=>{ativo?inicio():liga()});
  q('#bpInicio').addEventListener('click',inicio);
  d?.onSalaVoltou?.(()=>{if(ativo)inicio()});
  d?.salaEstado?.().then(e=>{estado=e||{};pinta();if(estado.ativo)liga()}).catch(()=>{});

  window.lumeSala={liga,sai,inicio,get ativo(){return ativo},get aberta(){return aberta}};
})();
