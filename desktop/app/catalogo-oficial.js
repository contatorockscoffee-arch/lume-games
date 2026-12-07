// 2.9.6: catálogo oficial do Lume (servidor /catalog, editado só pela conta dona na janela de Administração).
// Enquanto o dono não publicar nada (versão 0), a Loja continua com as fontes de antes.
// Depois da primeira publicação, as fontes padrão/embutidas saem e a Loja mostra só o catálogo oficial
// (mais os catálogos que a própria pessoa adicionou). Sem internet, fica a última versão recebida.
// Carregado depois de catalog-sources.js; quem chama: o início de catalog-sources.js e admin-ui.js.
(function(){
  const A=window.lumeAdminCatalogo;
  const CHAVE='lume-catalogo-oficial-versao';
  const versaoGuardada=()=>Number(localStorage.getItem(CHAVE))||0;
  // 2.9.8: sobe quando o card oficial ganha campo novo (2 = lojaConsole, para o filtro Console da Loja;
  // 3 = compactado de PS4 sai de ROMs, 2.9.10):
  // os cards guardados com o formato antigo são refeitos na abertura, mesmo sem versão nova publicada.
  const FORMATO='3',CHAVE_FORMATO='lume-catalogo-oficial-formato';
  let ultimo=null;          // último catálogo lido do servidor {versao, itens}
  let base='';              // endereço do servidor (para capas enviadas: /catalog/capa/…)

  function capaCompleta(capa){return /^\/catalog\/capa\//.test(capa||'')&&base?base+capa:capa||''}
  // Troca os cards oficiais da Loja pelos desta versão e tira as fontes padrão/embutidas.
  function aplicar(catalogo){
    const cards=A.paraCards(catalogo).map(card=>({...card,cover:capaCompleta(card.cover)}));
    const padrao=new Set([...sources.values()].filter(source=>source.isDefault).map(source=>source.id));
    state.items=[...state.items.filter(item=>{const origem=sourceId(item);return origem!==A.ORIGEM&&!padrao.has(origem)}),...cards];
    for(const id of padrao)sources.delete(id);
    sources.set(A.ORIGEM,{id:A.ORIGEM,title:'Catálogo oficial do Lume',type:'jogos',kind:'oficial',syncedAt:Date.now()});
    localStorage.setItem(CHAVE,String(catalogo.versao||0));
    localStorage.setItem(CHAVE_FORMATO,FORMATO);
    try{saveItems()}catch{}
    try{saveSources()}catch{}
  }
  // true = o catálogo oficial está valendo (a Loja não registra as fontes padrão).
  async function carregar(){
    try{
      const st=await window.desktop.cloudStatus?.();
      base=String(st?.apiUrl||'').replace(/\/+$/,'');
    }catch{}
    try{
      ultimo=await window.desktop.cloudCatalog('ler');
    }catch{
      return versaoGuardada()>0;               // sem internet: continua com os cards oficiais guardados
    }
    if(!(ultimo&&ultimo.versao>0))return false;
    if(ultimo.versao!==versaoGuardada()||localStorage.getItem(CHAVE_FORMATO)!==FORMATO||!state.items.some(item=>sourceId(item)===A.ORIGEM))aplicar(ultimo);
    return true;
  }
  window.lumeCatalogoOficial={carregar,aplicar,capaCompleta,get ultimo(){return ultimo},get base(){return base},get versao(){return versaoGuardada()}};
})();
