// 3.4.0 — Modo TV: entrar na aba TV faz a TV ocupar o Lume inteiro, como o modo emulação.
// - Some a barra de abas e o rodapé (body.tv-mode, tv.css) e a janela vai para a tela cheia (tv-tela-cheia, quem 'modo').
// - Bola/Esc no início da lista, ou o botão "Sair da TV", volta para a aba de onde veio.
// - L1/R1 trocam entre TV ao vivo, Filmes e Séries (só as que a lista tem).
// Roda na tela (nav.js, tv.js, shell.js) e nos testes (desktop/test/test-tv-modo-340.js).
(function(raiz){
  const SECOES=['aoVivo','filmes','series'];

  // Próxima seção para L1 (passo -1) ou R1 (passo 1). atual: a seção aberta, ou '' na tela inicial da lista.
  // disponiveis: as seções que a lista tem. Devolve '' quando não há para onde ir.
  function proximaSecao(atual,disponiveis,passo){
    const lista=SECOES.filter(s=>disponiveis.includes(s));
    if(!lista.length)return '';
    const i=lista.indexOf(atual);
    if(i<0)return passo<0?lista[lista.length-1]:lista[0];
    if(lista.length<2)return '';
    return lista[(i+(passo<0?-1:1)+lista.length)%lista.length];
  }

  // body: o <body> (ou algo com classList). telaCheia: window.desktop.tvTelaCheia.
  function criaModoTv({body,telaCheia}){
    let ativo=false,volta='jogos';
    // nav.js chama a cada troca de tela.
    function muda(view,previous){
      if(view==='tv'){
        if(previous&&previous!=='tv')volta=previous;
        if(ativo)return;
        ativo=true;body.classList.add('tv-mode');
        try{telaCheia?.({quem:'modo',on:true})}catch{}
      }else if(ativo){
        ativo=false;body.classList.remove('tv-mode');
        try{telaCheia?.({quem:'modo',on:false})}catch{}
      }
    }
    return {muda,get ativo(){return ativo},get volta(){return volta}};
  }

  const api={SECOES,proximaSecao,criaModoTv};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else raiz.lumeTvModo=api;
})(typeof window!=='undefined'?window:globalThis);
