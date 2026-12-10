// Opções de um jogo: triângulo no controle, botão direito do mouse ou a tecla de menu. Vale para a estante e todas as grades.
(function(){
  const fav=()=>window.lumeFavorites,sel=()=>window.lumeQueueSelection;
  function lista(alvo){
    const tv=window.lumeTv?.opcoes(alvo);if(tv)return tv;                 // 3.2.0: canal da aba TV
    if(alvo?.closest?.('#jogosPage')){
      const J=window.lumeJogos,x=J?.atual;if(!x||!alvo.closest('.estante,.ficha'))return null;
      const rom=x.tipo==='rom',marcado=fav().isFavorite((rom?'retro:':'homebrew:')+x.id);
      return {titulo:x.titulo,itens:[rom&&['Jogar',J.joga],['Ver detalhes',J.detalhes],[marcado?'Tirar dos favoritos':'Favoritar',J.favorita],rom&&['Abrir pasta',()=>window.desktop.retroShowGame(x.id)],rom?!x.g.source&&['Apagar do disco',()=>window.lumeRetroUi.apagarRom(x.id)]:['Apagar do disco',()=>window.lumeRetroUi.apagarBaixado(x.d.entry)]]};
    }
    const card=alvo?.closest?.('.media-card');if(!card)return null;
    const r=fav().recordOf(card);if(!r)return null;
    const itens=[];
    if(card.dataset.retroId)itens.push(['Jogar',()=>window.lumeRetroUi.play(card.dataset.retroId)],['Ver detalhes',()=>fav().abrir(r)]);
    else itens.push([card.dataset.hbId?'Abrir':'Ver detalhes',()=>fav().abrir(r)]);
    itens.push([fav().isFavorite(r.key)?'Tirar dos favoritos':'Favoritar',()=>fav().toggle(r)]);
    if(card.dataset.retroId)itens.push(['Abrir pasta',()=>window.desktop.retroShowGame(card.dataset.retroId)]);
    if(card.dataset.retroId&&!window.lumeRetroUi.library?.games?.find(g=>g.id===card.dataset.retroId)?.source)itens.push(['Apagar do disco',()=>window.lumeRetroUi.apagarRom(card.dataset.retroId)]);
    if(card.dataset.hbId){const d=window.lumeRetroUi.downloaded.find(x=>(x.entry.id||x.entry.copy.path)===card.dataset.hbId);if(d)itens.push(['Apagar do disco',()=>window.lumeRetroUi.apagarBaixado(d.entry)])}
    if(card.closest('#grid')){
      const marcado=sel().selected.has(card.dataset.id);
      itens.push([marcado?'Tirar da seleção':'Selecionar para baixar',()=>{if(!sel().ligada)sel().liga(true);sel().marca(card.dataset.id)}]);
      if(sel().ligada)itens.push(['Parar de selecionar',()=>sel().liga(false)]);
      itens.push(['Filtros da Loja',()=>window.lumeShell.filtros()]);
    }
    return {titulo:r.title,itens};
  }
  function abrir(alvo){
    const o=lista(alvo);if(!o)return false;
    const itens=o.itens.filter(Boolean);
    window.lumeDialogo.escolher(o.titulo,itens.map(([rotulo],i)=>({id:i+1,rotulo}))).then(i=>{if(i)itens[i-1][1]()});
    return true;
  }
  document.addEventListener('contextmenu',e=>{if(!document.querySelector('dialog[open]')&&abrir(e.target))e.preventDefault()});
  window.lumeOpcoes={abrir};
})();
