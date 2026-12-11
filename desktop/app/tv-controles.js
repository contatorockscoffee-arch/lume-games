// 3.4.1: controles do filme e da série em tela cheia.
// A Cruz mostra os botões na tela (Pausar, 10 s, 30 s e, na série, Anterior/Próximo); as setas nunca trocam de filme
// nem de episódio: para os lados voltam 10 s ou avançam 30 s, para cima e para baixo mudam o volume.
// Bola com os botões abertos só esconde os botões; a segunda Bola sai do filme.
(function(raiz,fab){const m=fab();if(typeof module==='object'&&module.exports)module.exports=m;else raiz.lumeTvControles=m})(typeof self!=='undefined'?self:this,function(){
  function acaoSeta(dir){
    if(dir==='up')return {volume:1};
    if(dir==='down')return {volume:-1};
    if(dir==='left')return {pula:-10};
    if(dir==='right')return {pula:30};
    return null;
  }
  function criaControles({mostra,focaBotao,focaZap,agenda=setTimeout,cancela=clearTimeout,pausado=()=>false,espera=5000}){
    let aberto=false,prazoId=0;
    function prazo(){
      cancela(prazoId);prazoId=0;
      if(aberto&&!pausado())prazoId=agenda(fecha,espera);            // pausado, os botões ficam na tela
    }
    function abre(){
      if(!aberto){aberto=true;mostra(true);focaBotao('pausa')}
      prazo();
    }
    function fecha(){
      cancela(prazoId);prazoId=0;
      if(!aberto)return false;
      aberto=false;mostra(false);focaZap();
      return true;
    }
    return {abre,fecha,mexeu:prazo,get aberto(){return aberto}};
  }
  return {acaoSeta,criaControles};
});
