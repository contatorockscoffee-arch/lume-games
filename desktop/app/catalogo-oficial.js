// 2.9.6: catálogo oficial do Lume (servidor /catalog, editado só pela conta dona na janela de Administração).
// Enquanto o dono não publicar nada (versão 0), a Loja continua com as fontes de antes.
// Depois da primeira publicação, as fontes padrão/embutidas saem e a Loja mostra só o catálogo oficial
// (mais os catálogos que a própria pessoa adicionou). Sem internet, fica a última versão recebida.
// Carregado depois de catalog-sources.js; quem chama: o início de catalog-sources.js e admin-ui.js.
(function(){
  const A=window.lumeAdminCatalogo;
  const versaoGuardada=()=>lumeAcervo.oficial.versao;       // gravada no mesmo arquivo dos cards: uma não fica sem os outros
  // 2.9.8: sobe quando o card oficial ganha campo novo (2 = lojaConsole, para o filtro Console da Loja;
  // 3 = compactado de PS4 sai de ROMs, 2.9.10):
  // os cards guardados com o formato antigo são refeitos na abertura, mesmo sem versão nova publicada.
  const FORMATO='4';      // 4 = primeira abertura com a lista em arquivo
  let ultimo=null;          // último catálogo lido do servidor {versao, itens}
  let base='';              // endereço do servidor (para capas enviadas: /catalog/capa/…)

  function capaCompleta(capa){return /^\/catalog\/capa\//.test(capa||'')&&base?base+capa:capa||''}
  // Troca os cards oficiais da Loja pelos desta versão e tira as fontes padrão/embutidas.
  // O rascunho do dono (o que ele ainda não publicou para todos) já vale nos aparelhos da conta dele.
  function comRascunho(itens){
    const linhas=lumeAcervo.conta.linhas,mapa=new Map((itens||[]).map(it=>[it.id,it]));
    for(const [id,v] of Object.entries(linhas))if(v.fora)mapa.delete(id);else mapa.set(id,{...v,id});
    return [...mapa.values()];
  }
  // O que já foi achado para o card continua numa versão nova: capa, nome da loja oficial, descrição e "já procurei".
  const ACHADOS=['providerId','providerTitle','providerSource','coverCheckedUntil','description','date'];
  function comAchados(card,antes){
    if(!antes)return card;
    antes=lumeAcervo.despir(antes);const novo={...card};
    for(const c of ACHADOS)if(antes[c]&&!novo[c])novo[c]=antes[c];
    if(!novo.cover&&antes.cover&&!antes.catalogCover)novo.cover=antes.cover;
    return novo;
  }
  function aplicar(catalogo){
    const velhos=new Map();
    for(const item of state.items)if(sourceId(item)===A.ORIGEM){velhos.set(item.id,item);for(const f of item.files||[])if(!velhos.has('link:'+f.url))velhos.set('link:'+f.url,item)}
    const cards=lumeAcervo.arrumar(A.paraCards({...catalogo,itens:comRascunho(catalogo.itens)})
      .map(card=>comAchados({...card,cover:capaCompleta(card.cover)},velhos.get(card.id)||velhos.get('link:'+card.files[0]?.url))));
    const padrao=new Set([...sources.values()].filter(source=>source.isDefault).map(source=>source.id));
    const sairam=state.items.filter(item=>padrao.has(sourceId(item))).map(item=>item.id);
    state.items=[...state.items.filter(item=>{const origem=sourceId(item);return origem!==A.ORIGEM&&!padrao.has(origem)}),...cards];
    for(const id of padrao)sources.delete(id);
    sources.set(A.ORIGEM,{id:A.ORIGEM,title:'Catálogo oficial do Lume',type:'jogos',kind:'oficial',syncedAt:Date.now()});
    lumeAcervo.marcarOficial(catalogo.versao,FORMATO);
    return lumeAcervo.retirar(sairam,'oficial');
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
    if(ultimo.versao!==versaoGuardada()||lumeAcervo.oficial.formato!==FORMATO||!state.items.some(item=>sourceId(item)===A.ORIGEM))aplicar(ultimo);
    return true;
  }
  // rascunho ou removidos mudaram: refaz os cards com o último catálogo lido
  const refazer=()=>ultimo&&ultimo.versao>0?aplicar(ultimo):lumeAcervo.marcarOficial(versaoGuardada(),'');
  window.lumeCatalogoOficial={carregar,aplicar:c=>{ultimo=c;return aplicar(c)},refazer,capaCompleta,get ultimo(){return ultimo},get base(){return base},get versao(){return versaoGuardada()}};
})();
