// Janelas de pergunta do Lume, no lugar das caixas do Windows: funcionam com controle, teclado e mouse.
//   await lumeDialogo.confirmar('Apagar a sala?\nAs mensagens somem.',{ok:'Apagar',perigo:true})  → true/false
//   await lumeDialogo.perguntar('Nome da nova pasta',{valor:'',linhas:1})                          → texto ou null
//   await lumeDialogo.escolher('Voltar para qual versão?',[{id,rotulo,extra}])                    → id ou null
// A primeira linha é o título; o resto vira a explicação.
(function(){
  function monta(mensagem,meio,botoes,aoAbrir){
    return new Promise(resolve=>{
      const quem=document.activeElement,d=document.createElement('dialog'),form=document.createElement('form');
      d.className='dialog pergunta';form.className='dialog-shell';form.method='dialog';
      const [titulo,...resto]=String(mensagem).split('\n'),h=document.createElement('h2');h.textContent=titulo;form.append(h);
      d.setAttribute('aria-label',titulo);
      const texto=resto.join('\n').trim();if(texto){const p=document.createElement('p');p.textContent=texto;form.append(p)}
      if(meio)form.append(meio);
      const linha=document.createElement('div');linha.className='dialog-button-row';linha.append(...botoes);form.append(linha);
      d.append(form);document.body.append(d);
      let valor=null;
      d.responde=v=>{valor=v;d.close()};
      d.addEventListener('close',()=>{d.remove();if(quem?.isConnected)quem.focus({preventScroll:true});resolve(valor)},{once:true});
      d.showModal();aoAbrir?.(d,form);
    });
  }
  function botao(rotulo,classe,acao,fecha){
    const b=document.createElement('button');b.type='button';b.className=classe+' focusable';b.textContent=rotulo;
    if(fecha)b.dataset.close='';b.onclick=()=>acao(b.closest('dialog'));return b;
  }
  const confirmar=async(mensagem,{ok='Confirmar',cancelar='Cancelar',perigo=false}={})=>{
    const sim=botao(ok,perigo?'primary-button perigo':'primary-button',d=>d.responde(true)),nao=botao(cancelar,'ghost-button',d=>d.responde(null),true);
    return Boolean(await monta(mensagem,null,[sim,nao],()=>(perigo?nao:sim).focus()));
  };
  const perguntar=(mensagem,{valor='',ok='OK',linhas=1,dica=''}={})=>{
    const campo=document.createElement(linhas>1?'textarea':'input');campo.className='focusable';campo.value=valor;campo.placeholder=dica;campo.setAttribute('aria-label',String(mensagem).split('\n')[0]);
    if(linhas>1)campo.rows=linhas;
    return monta(mensagem,campo,[botao(ok,'primary-button',d=>d.responde(campo.value)),botao('Cancelar','ghost-button',d=>d.responde(null),true)],(d,form)=>{
      form.addEventListener('submit',e=>{e.preventDefault();d.responde(campo.value)});
      if(linhas===1)campo.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();d.responde(campo.value)}});
      campo.focus();campo.select?.();
    });
  };
  const escolher=(mensagem,opcoes)=>{
    const lista=document.createElement('div');lista.className='lista-escolha';
    for(const o of opcoes){const b=botao(o.rotulo,'menu-item',d=>d.responde(o.id));if(o.extra){const e=document.createElement('em');e.textContent=o.extra;b.append(e)}b.dataset.esquerda='';lista.append(b)}
    return monta(mensagem,lista,[botao('Cancelar','ghost-button',d=>d.responde(null),true)],()=>lista.querySelector('button')?.focus());
  };

  // Aviso e teclado na tela: uma janela aberta deixa o resto da página parado e por baixo. Por isso eles entram na
  // janela de cima e sobem para a camada mais alta (popover).
  const deCima=()=>[...document.querySelectorAll('dialog[open]')].pop()||document.body;
  function porCima(no,noFluxo=deCima()){
    if(!no.hasAttribute('popover'))no.setAttribute('popover','manual');
    try{if(no.matches(':popover-open'))no.hidePopover()}catch{}
    if(no.parentNode!==noFluxo)noFluxo.append(no);
    try{no.showPopover()}catch{}
  }
  function guarda(no){try{if(no.matches(':popover-open'))no.hidePopover()}catch{}if(no.parentNode!==document.body)document.body.append(no)}
  // A janela fechou com o aviso dentro: o aviso continua na tela.
  document.addEventListener('close',e=>{
    document.dispatchEvent(new Event('lume-janela'));
    const aviso=document.getElementById('toast');
    if(aviso&&e.target.contains?.(aviso)){if(aviso.classList.contains('show'))porCima(aviso);else guarda(aviso)}
  },true);
  // Ao abrir, o foco vai para a primeira ação da janela, não para o X.
  const abre=HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal=function(){
    abre.call(this);document.dispatchEvent(new Event('lume-janela'));
    if(document.activeElement?.matches('.dialog-close')||document.activeElement===this)window.lumePad?.firstIn(this)?.focus({preventScroll:true});
  };
  window.lumeDialogo={confirmar,perguntar,escolher,porCima,guarda};
})();
