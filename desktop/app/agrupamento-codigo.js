// 2.8.5: agrupa a Loja pelo CÓDIGO do título (CUSA12345, SLUS20946…), não pelo nome.
// O mesmo jogo vindo de várias fontes (Archive, torrent, Pegasus, feed de DLC/patch) vira UM card com várias opções.
// Módulo puro (sem DOM): roda no app (globalThis.lumeAgrupamento) e no node (test/test-agrupamento-codigo.js).
(function(){
  // PS4 (e afins): CUSA12345, PLAS12345, PCJS12345 — também dentro do content-id "EP0001-CUSA12345_00-…"
  const RE_PS4=/(?:^|[^A-Z0-9])((?:CUSA|P[CL][A-Z]{2})\d{5})(?!\d)/i;
  // PS2/PS1: SLUS-20946, SLUS_209.46, SCES 50000, SLUS20946 → "SLUS20946"
  const RE_PSX=/(?:^|[^A-Z0-9])(S[CL][A-Z]{2})[-_ ]?(\d{3})\.?(\d{2})(?!\d)/i;
  const CAMPOS=['titleId','titleID','title_id','serial','contentId','content_id','cusa','codigo','code','id'];
  const IGNORAR=new Set(['unknown','multi','']);
  const ORDEM={base:0,patch:1,dlc:2,outro:3};

  // primeiro código que aparece no texto (o mais à esquerda entre os dois formatos)
  function codigoEm(texto){
    const s=String(texto??'');if(!s)return null;
    const a=RE_PS4.exec(s),b=RE_PSX.exec(s);
    if(a&&(!b||a.index<=b.index))return {codigo:a[1].toUpperCase(),familia:'ps4'};
    if(b)return {codigo:(b[1]+b[2]+b[3]).toUpperCase(),familia:'psx'};
    return null;
  }
  function nomeDoMagnet(url){try{return decodeURIComponent(String(url||'').match(/[&?]dn=([^&]+)/i)?.[1]||'').replace(/\+/g,' ')}catch{return ''}}
  function caminhoDaUrl(url){
    const s=String(url||'');if(!s||/^magnet:/i.test(s))return '';
    try{return decodeURIComponent(new URL(s).pathname)}catch{return ''}
  }
  // ordem: campo explícito (id/serial/titleId) → nome → nome dos arquivos (e dn do magnet) → caminho das URLs
  function extrairCodigo(item){
    if(!item||typeof item!=='object')return null;
    for(const campo of CAMPOS){const v=item[campo];if(v!=null&&v!==''){const r=codigoEm(v);if(r)return {...r,origem:campo}}}
    for(const campo of ['title','name']){const r=codigoEm(item[campo]);if(r)return {...r,origem:'nome'}}
    const files=Array.isArray(item.files)?item.files:[];
    for(const f of files){const r=codigoEm(f?.name)||codigoEm(nomeDoMagnet(f?.url));if(r)return {...r,origem:'arquivo'}}
    for(const url of [...files.map(f=>f?.url),item.url,item.detailsUrl]){const r=codigoEm(caminhoDaUrl(url));if(r)return {...r,origem:'url'}}
    return null;
  }
  // cache por objeto (a lista pode ter dezenas de milhares de itens; o render roda a cada tecla da busca)
  const cache=new WeakMap();
  function codigoDoItem(item){
    if(!item||typeof item!=='object')return null;
    if(item.type&&item.type!=='jogos')return null;           // filmes etc. ficam de fora
    const files=item.files||[];
    const assinatura=[item.serial,item.titleId,item.title_id,item.title,item.id,files.length,files[0]?.name,files[0]?.url].join('\u0001');
    const hit=cache.get(item);if(hit&&hit.assinatura===assinatura)return hit.valor;
    const valor=extrairCodigo(item);
    cache.set(item,{assinatura,valor});
    return valor;
  }

  // tipo da opção a partir do "kind" do catalogPlatforms (game/rom/update/dlc/demo/homebrew/…)
  function tipoPorKind(kind){
    const k=String(kind||'').toLowerCase();
    if(!k||k==='game'||k==='rom')return 'base';
    if(k==='update'||k==='patch')return 'patch';
    if(k==='dlc')return 'dlc';
    return 'outro';
  }
  function tipoPadrao(item){
    const k=String(item?.contentKind||'').toLowerCase();
    if(k.includes('dlc'))return 'dlc';
    if(k.includes('update')||k.includes('patch'))return 'patch';
    return tipoPorKind(k);
  }
  function plataformaChave(lista){return [...new Set((lista||[]).filter(p=>!IGNORAR.has(p)))].sort().join('+')}

  // União simples (union-find) para o comportamento antigo dos itens SEM código (série/nome)
  function uniao(n){
    const pai=Array.from({length:n},(_,i)=>i);
    const raiz=i=>{while(pai[i]!==i){pai[i]=pai[pai[i]];i=pai[i]}return i};
    return {raiz,unir(a,b){const x=raiz(a),y=raiz(b);if(x!==y)pai[x]=y}};
  }

  /**
   * agrupar(items, opcoes) → {grupos:[grupo], grupoDe:Map(id→grupo)}
   * grupo = {chave, codigo|null, plataforma, membros:[item]}
   * opcoes.plataformas(item) → ['ps4',…]   (padrão: platformHints)
   * opcoes.chavesNome(item)  → ['serial:x','title:y',…] só para itens sem código (regra antiga)
   */
  function agrupar(items,opcoes={}){
    const plataformas=opcoes.plataformas||(item=>[].concat(item.platformHints||[]).map(String).map(s=>s.toLowerCase()));
    const chavesNome=opcoes.chavesNome||(()=>[]);
    const lista=Array.isArray(items)?items:[];
    const grupos=new Map(),grupoDe=new Map();
    const novo=(chave,codigo,plataforma)=>{let g=grupos.get(chave);if(!g){g={chave,codigo,plataforma,membros:[]};grupos.set(chave,g)}return g};
    // 1) itens com código: chave = código + plataforma
    const comCodigo=[],semCodigo=[];
    const platsPorCodigo=new Map();
    for(const item of lista){
      const c=item?.type==='jogos'||!item?.type?codigoDoItem(item):null;
      if(c){
        const plat=plataformaChave(plataformas(item));
        comCodigo.push({item,codigo:c.codigo,plat});
        if(plat){if(!platsPorCodigo.has(c.codigo))platsPorCodigo.set(c.codigo,new Set());platsPorCodigo.get(c.codigo).add(plat)}
      }else semCodigo.push(item);
    }
    for(const {item,codigo,plat} of comCodigo){
      // plataforma não identificada: entra no grupo do código só se ele existir em UMA plataforma
      const conhecidas=platsPorCodigo.get(codigo);
      const destino=plat||(conhecidas&&conhecidas.size===1?[...conhecidas][0]:'?');
      novo('cod:'+codigo+'@'+destino,codigo,destino==='?'?'':destino).membros.push(item);
    }
    // índice nome → grupos com código (para o item sem código que hoje já se juntava pelo nome)
    const nomeParaGrupos=new Map();
    for(const g of grupos.values())for(const m of g.membros)for(const k of chavesNome(m)){
      if(!/^(title|preferred):/.test(k))continue;
      if(!nomeParaGrupos.has(k))nomeParaGrupos.set(k,new Set());
      nomeParaGrupos.get(k).add(g);
    }
    // 2) itens sem código: regra antiga (série/nome) só entre eles
    const jogos=semCodigo.filter(i=>i?.type==='jogos'),uf=uniao(jogos.length),visto=new Map();
    jogos.forEach((item,i)=>{for(const k of chavesNome(item)){if(!k)continue;if(visto.has(k))uf.unir(i,visto.get(k));else visto.set(k,i)}});
    const componentes=new Map();
    jogos.forEach((item,i)=>{const r=uf.raiz(i);if(!componentes.has(r))componentes.set(r,[]);componentes.get(r).push(item)});
    for(const membros of componentes.values()){
      // o grupo sem código só se junta a um grupo com código quando o nome aponta para UM grupo só (e mesma plataforma)
      const plats=new Set(membros.map(m=>plataformaChave(plataformas(m))).filter(Boolean));
      const alvos=new Set();
      for(const m of membros)for(const k of chavesNome(m))for(const g of nomeParaGrupos.get(k)||[])
        if(!g.plataforma||!plats.size||(plats.size===1&&plats.has(g.plataforma)))alvos.add(g);
      if(alvos.size===1){[...alvos][0].membros.push(...membros);continue}
      novo('nome:'+membros[0].id,null,[...plats][0]||'').membros.push(...membros);
    }
    for(const item of semCodigo)if(item?.type!=='jogos')novo('id:'+item?.id,null,'').membros.push(item);
    const saida=[...grupos.values()];
    for(const g of saida)for(const m of g.membros)grupoDe.set(m.id,g);
    return {grupos:saida,grupoDe};
  }

  function notaCapa(item){
    const c=String(item?.cover||'');
    if(item?.catalogCover&&c)return 3;
    if(item?.providerId&&c&&!c.startsWith('data:'))return 3;
    if(c&&!c.startsWith('data:')&&!item?.coverBroken)return 2;
    return c?1:0;
  }
  // representante do card: jogo base primeiro, depois quem tem a melhor capa (empate: o primeiro da lista)
  function representante(membros,tipo=tipoPadrao){
    let melhor=null,nota=-1;
    for(const m of membros||[]){
      const n=(tipo(m)==='base'?10:0)+notaCapa(m);
      if(n>nota){melhor=m;nota=n}
    }
    return melhor;
  }
  function compararVersao(a,b){
    const pa=String(a||'').replace(/^v/i,'').split(/[^0-9]+/).filter(Boolean).map(Number);
    const pb=String(b||'').replace(/^v/i,'').split(/[^0-9]+/).filter(Boolean).map(Number);
    for(let i=0;i<Math.max(pa.length,pb.length);i++){const d=(pa[i]||0)-(pb[i]||0);if(d)return d}
    return 0;
  }
  // jogo base → patches (mais novo primeiro) → DLCs → o resto; dentro de cada tipo, a ordem original
  function ordenarMembros(membros,tipo=tipoPadrao){
    return (membros||[]).map((m,i)=>({m,i,t:ORDEM[tipo(m)]??3})).sort((a,b)=>
      a.t-b.t||(a.t===1?compararVersao(b.m.version,a.m.version):0)||a.i-b.i).map(x=>x.m);
  }

  function formatarTamanho(n){
    n=Number(n)||0;if(!n)return '';
    const u=['B','KB','MB','GB','TB'];const i=Math.min(Math.floor(Math.log(n)/Math.log(1024)),4);
    return (n/1024**i).toFixed(i>1?1:0).replace('.',',')+' '+u[i];
  }
  const ehMagnet=file=>/^magnet:\?/i.test(String(file?.url||''));
  function arquivoPrincipal(item){const f=item?.files||[];return f.find(x=>x.source==='original'&&x.size)||f[0]||null}
  function rotuloTipo(item,t){
    if(t==='base')return 'Jogo base';
    if(t==='patch'){const v=String(item.version||'').replace(/^v/i,'');return v?'Patch '+v:'Patch'}
    if(t==='dlc')return 'DLC';
    return 'Extra';
  }
  /**
   * opcoes(membros, {tipo, fonte}) → lista do que dá para baixar, já na ordem certa.
   * Cada opção = um arquivo de um item: {item, file, fileIndex, tipo, torrent, rotulo, partes}
   * Magnets do mesmo item são alternativas (Torrent 1, Torrent 2); arquivos HTTP do mesmo item contam como UMA
   * opção (o arquivo principal: volumes .partN/.7z.00N são juntados pelo download que já existe).
   */
  function opcoes(membros,{tipo=tipoPadrao,fonte=()=>''}={}){
    const out=[];
    for(const item of ordenarMembros(membros,tipo)){
      const files=item.files||[],t=tipo(item);
      const magnets=files.map((file,fileIndex)=>({file,fileIndex})).filter(x=>ehMagnet(x.file));
      const escolhidos=magnets.length===files.length?magnets:(()=>{const p=arquivoPrincipal(item);return p?[{file:p,fileIndex:files.indexOf(p)}]:[]})();
      for(const [n,{file,fileIndex}] of escolhidos.entries()){
        const torrent=ehMagnet(file);
        const nomeFonte=(torrent?'Torrent':String(fonte(item,file)||'Catálogo'))+(escolhidos.length>1?' '+(n+1):'');
        const tamanho=formatarTamanho(Number(file.size)||(files.length===1?item.totalSize:0));
        const extra=t==='base'?'':String(item.title||'');
        const partes=[rotuloTipo(item,t),extra,nomeFonte,tamanho].filter(Boolean);
        out.push({item,file,fileIndex,tipo:t,torrent,partes,rotulo:partes.join(' · ')});
      }
    }
    return out;
  }
  // selo do card: "4 opções" + "Patch"/"DLC" quando houver
  function resumo(membros,cfg){
    const lista=opcoes(membros,cfg),tipo=cfg?.tipo||tipoPadrao;
    const tipos=new Set((membros||[]).map(tipo));
    return {total:lista.length,membros:(membros||[]).length,
      tags:[tipos.has('patch')?'Patch':'',tipos.has('dlc')?'DLC':''].filter(Boolean)};
  }

  /**
   * cards(filtrados, agrupamento, tipo) → um item por grupo, escolhido ENTRE OS QUE PASSARAM no filtro/busca.
   * Assim, se o filtro esconde o representante mas aceita outro membro, o card continua aparecendo.
   */
  function cards(filtrados,agrupamento,tipo=tipoPadrao){
    const porGrupo=new Map(),ordem=[];
    for(const item of filtrados||[]){
      const g=agrupamento?.grupoDe.get(item.id)||{chave:'solto:'+item.id};
      if(!porGrupo.has(g.chave)){porGrupo.set(g.chave,[]);ordem.push(g.chave)}
      porGrupo.get(g.chave).push(item);
    }
    return ordem.map(chave=>representante(porGrupo.get(chave),tipo));
  }

  // 2.9.3: só vira card o que tem pelo menos UM link de download que o app sabe usar:
  //   - magnet com btih (torrent);
  //   - URL http(s) no arquivo;
  //   - arquivo de um item do Internet Archive (sem URL: o app monta archive.org/download/<id>/<nome>).
  // Item sem nada disso (capa/metadados soltos, entrada antiga sem arquivo) não aparece na Loja.
  function arquivoTemLink(item,file){
    const url=String(file?.url||'').trim();
    if(/^magnet:\?/i.test(url))return /xt=urn:btih:[a-z0-9]{32,40}/i.test(url);
    if(/^https?:\/\/[^/\s]+\.[^/\s]+/i.test(url))return true;
    if(!url&&file?.name){
      if(item?.archiveId)return true;
      if(!item?.sourceId&&/^https:\/\/(?:www\.)?archive\.org\/details\//i.test(String(item?.detailsUrl||'')))return true;
    }
    return false;
  }
  function temLink(item){
    if(!item||typeof item!=='object')return false;
    return (Array.isArray(item.files)?item.files:[]).some(file=>arquivoTemLink(item,file));
  }
  // 2.9.3: mesma regra do PS4 (sameFastGroupTitle): marcador de região isolado entre ()/[] não separa o jogo.
  // "Jogo (EU)" e "Jogo [US]" viram a mesma chave de nome. Palavras do título (ex.: WORLD no meio) ficam.
  const REGIOES=new Set(['US','USA','EU','EUR','EUROPE','PAL','JP','JPN','JAPAN','ASIA','AS','CHN','CHINA','KOR','KOREA','UK','AUS','WORLD']);
  function semRegiao(titulo){
    return String(titulo??'').replace(/[([]([^)\]]{1,20})[)\]]/g,(trecho,dentro)=>
      REGIOES.has(dentro.toUpperCase().replace(/[^A-Z0-9]/g,''))?' ':trecho);
  }

  // 2.9.9: ROM sem código (NES, SNES, CPS1…) junta pelo NOME LIMPO + CONSOLE. Nome de ROM vem de várias fontes com
  // etiquetas diferentes: "(USA, Europe)", "(En,Fr,De)", "(Rev 1)", "[!]", ".zip" no fim, "Zelda, The". Tudo isso sai.
  // O console entra na chave: "Tetris" de NES e "Tetris" de Game Boy continuam cards separados.
  function nomeDeRom(titulo){
    let s=String(titulo??'').trim();
    s=s.replace(/\.(?:7z|[a-z][a-z0-9]{0,3})$/i,'');                     // extensão no fim (.zip, .sfc, .7z…)
    s=s.replace(/\s*[([][^)\]]*[)\]]/g,' ');                        // toda etiqueta entre () ou []
    s=s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
    s=s.replace(/,\s*the\b/g,' ').replace(/^the\s+/,'');             // "Legend of Zelda, The" = "The Legend of Zelda"
    return s.replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  }
  function chaveRom(titulo,console){const n=nomeDeRom(titulo);return n?'rom:'+String(console||'?').toLowerCase()+':'+n:''}

  const api={nomeDeRom,chaveRom,codigoEm,extrairCodigo,codigoDoItem,tipoPorKind,tipoPadrao,agrupar,representante,ordenarMembros,opcoes,resumo,cards,formatarTamanho,compararVersao,temLink,arquivoTemLink,semRegiao};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else globalThis.lumeAgrupamento=api;
})();
