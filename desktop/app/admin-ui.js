// 2.9.6 — MODO DONO: "Administração do catálogo". 2.9.7: virou uma aba de tela cheia (cabeçalho: Administração),
// com "Juntar em um card" (vários links num card só, com o nome e a capa escolhidos) e sem limite de links.
// Tudo num lugar só: lista link a link (com miniatura da capa), importar planilha, exportar planilha (rascunho ou a
// Loja atual), varredura dos links, capas (procurar, imagem do PC, link, fontes de capa do dono) e publicar para todos.
// O rascunho são as diferenças para o catálogo publicado e fica na conta do dono: já vale nos aparelhos dele e aparece nos outros PCs
// dele. Publicar troca o catálogo geral, de todos os usuários (só a conta dona). Regras: docs/catalogo.md.
(function(){
  const A=window.lumeAdminCatalogo,O=window.lumeCatalogoOficial;
  if(!A||!O||!window.desktop?.cloudCatalog)return;
  const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const msgErro=e=>String(e&&e.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
  const LOTE=200;               // linhas desenhadas por vez; rolar até o fim mostra mais (sem limite de links)
  const LOJAS=[['','Todas'],['pkg','Loja PKG'],['compactados','Compactados'],['roms','ROMs']];
  const TIPOS=Object.entries(A.TIPO_TEXTO);
  const SITUACOES=[['','Todos'],['conferir','Conferir tipo'],['semcapa','Sem capa'],['nao','Não varridos'],['encontrado','Varridos ok'],['sem resposta','Sem resposta'],['erro','Com erro'],['juntados','Cards juntados']];

  // ---------------------------------------------------------------- IndexedDB: rascunho das versões até 2.9.14 (só leitura) e resultado das varreduras deste PC
  const idb=(()=>{
    let db=null;
    const abrir=()=>db||(db=new Promise((ok,falha)=>{const r=indexedDB.open('lume-admin',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>ok(r.result);r.onerror=()=>falha(r.error)}));
    const tx=async(modo,fn)=>{const d=await abrir();return new Promise((ok,falha)=>{const t=d.transaction('kv',modo);const r=fn(t.objectStore('kv'));t.oncomplete=()=>ok(r&&r.result);t.onerror=()=>falha(t.error)})};
    return {get:k=>tx('readonly',s=>s.get(k)),set:(k,v)=>tx('readwrite',s=>s.put(v,k)),del:k=>tx('readwrite',s=>s.delete(k))};
  })();
  let rascunho=null;            // {itens:[...]} = publicado + linhas da conta
  let publicado={versao:0,itens:[]},leuPublicado=false;
  let salvarT=null;
  const texto=it=>JSON.stringify(Object.entries(A.paraServidor(it)).filter(([,v])=>v).map(([k,v])=>k+'='+v).sort());
  // Só o que difere do publicado. Sem ter lido o publicado não dá para saber o que saiu: as saídas já anotadas continuam.
  function linhasDe(itens,{saidas=true}={}){
    const pub=new Map((publicado.itens||[]).map(it=>[it.id,it])),linhas={};
    if(!leuPublicado||!saidas)for(const [id,v] of Object.entries(lumeAcervo.conta.linhas))if(v.fora)linhas[id]=v;
    for(const it of itens){
      const p=pub.get(it.id);pub.delete(it.id);
      if(p&&texto(p)===texto(it)){delete linhas[it.id];continue}
      const {id,...v}=A.paraServidor(it);linhas[id]={...v,certeza:it.certeza||'',motivo:it.motivo||'',...(it.lojaDita?{lojaDita:true}:{})};
    }
    if(leuPublicado&&saidas)for(const id of pub.keys())linhas[id]={fora:1};
    return linhas;
  }
  async function guardar(linhas){
    if(lumeAcervo.principal)throw new Error('a lista é mudada na conta '+lumeAcervo.principal+'.');
    lumeAcervo.conta.linhas=linhas;
    const g=await window.desktop.contaCatalogo('rascunho',{linhas});
    if(leuPublicado&&publicado.versao>0){await O.aplicar(publicado);if(typeof render==='function')render()}
    return g;
  }
  async function salvarJa(){
    clearTimeout(salvarT);salvarT=null;if(!rascunho)return;
    idb.set('varreduras',Object.fromEntries(rascunho.itens.filter(it=>it.varredura).map(it=>[it.id,it.varredura]))).catch(()=>{});
    try{await guardar(linhasDe(rascunho.itens))}catch(e){aviso('O rascunho não foi guardado: '+msgErro(e))}
  }
  const marcar=()=>{clearTimeout(salvarT);salvarT=setTimeout(salvarJa,600)};

  // ---------------------------------------------------------------- fontes de capa do dono ({codigo} {nome} {console})
  const FONTES_KEY='lume-admin-fontes-capa';
  const fontesCapa=()=>{try{return JSON.parse(localStorage.getItem(FONTES_KEY))||[]}catch{return []}};
  const urlDaFonte=(modelo,it)=>String(modelo).replace(/\{codigo\}/g,encodeURIComponent(it.codigo||'')).replace(/\{nome\}/g,encodeURIComponent(it.nome||'')).replace(/\{console\}/g,encodeURIComponent(it.console||''));

  // ---------------------------------------------------------------- estado da janela
  let dlg=null,filtro={loja:'',console:'',tipo:'',situacao:'',q:'',grupo:''},selecionados=new Set(),mostrar=LOTE;
  const filtroVazio=()=>!filtro.loja&&!filtro.console&&!filtro.tipo&&!filtro.situacao&&!filtro.q.trim()&&!filtro.grupo;
  let porGrupo=new Map();       // grupo → itens (refeito a cada desenho)
  let varrendo=null;            // {parar:false, feitos, total}
  const capaDe=it=>O.capaCompleta(it.capa)||'';
  const situacaoDe=it=>it.varredura?.situacao||'nao';
  const passa=(it,f,q)=>{
      if(f.grupo&&it.grupo!==f.grupo)return false;
      if(f.situacao==='juntados'&&!it.grupo)return false;
      if(f.loja&&it.loja!==f.loja)return false;
      if(f.console&&it.console!==f.console)return false;
      if(f.tipo&&it.tipo!==f.tipo)return false;
      if(f.situacao==='conferir'&&it.certeza!=='baixa')return false;
      if(f.situacao==='semcapa'&&it.capa)return false;
      if(f.situacao&&!['conferir','semcapa','juntados'].includes(f.situacao)&&situacaoDe(it)!==f.situacao)return false;
      if(q&&!(String(it.nome).toLowerCase().includes(q)||String(it.grupoNome||'').toLowerCase().includes(q)||String(it.arquivo||'').toLowerCase().includes(q)||String(it.codigo||'').toLowerCase().includes(q)))return false;
      return true;
  };
  // 2.9.8: clicar no título da coluna ordena a lista por ela (de novo: inverte). Vazio fica sempre no fim.
  let ordem={col:'',dir:1};
  const ORDEM_COLUNAS=[['capa','Capa'],['nome','Nome / arquivo'],['console','Console'],['loja','Loja'],['tipo','Tipo'],['codigo','Código'],['tamanho','Tamanho'],['fonte','Fonte'],['situacao','Situação']];
  const comparador=new Intl.Collator('pt-BR',{sensitivity:'base',numeric:true});
  const valorDaColuna={
    capa:it=>it.capa?1:0,
    nome:it=>String(it.grupoNome||it.nome||it.arquivo||''),
    console:it=>String(it.console||''),loja:it=>String(it.loja||''),tipo:it=>String(it.tipo||''),
    codigo:it=>String(it.codigo||''),tamanho:it=>Number(it.tamanho)||0,fonte:it=>String(it.fonte||''),
    situacao:it=>(it.certeza==='baixa'?'0':'1')+situacaoDe(it)
  };
  function ordenar(itens,col,dir){
    const v=valorDaColuna[col];if(!v)return itens;
    const vazio=x=>x===''||x===0;
    return itens.map((it,i)=>[v(it),i,it]).sort((a,b)=>{
      if(col!=='capa'){const va=vazio(a[0]),vb=vazio(b[0]);if(va!==vb)return va?1:-1}
      const c=typeof a[0]==='number'?a[0]-b[0]:comparador.compare(a[0],b[0]);
      return c*dir||a[1]-b[1];
    }).map(x=>x[2]);
  }
  function visiveis(){const q=filtro.q.trim().toLowerCase();const l=rascunho.itens.filter(it=>passa(it,filtro,q));return ordem.col?ordenar(l,ordem.col,ordem.dir):l}
  function resumo(){
    const d=pendente();
    const por={pkg:0,compactados:0,roms:0};for(const it of rascunho.itens)por[it.loja]=(por[it.loja]||0)+1;
    const conferir=rascunho.itens.filter(it=>it.certeza==='baixa').length;
    const juntos=porGrupo.size;
    return 'Publicado: versão '+publicado.versao+' · Rascunho: '+rascunho.itens.length+' links (Loja PKG '+por.pkg+' · Compactados '+por.compactados+' · ROMs '+por.roms+')'
      +(conferir?' · '+conferir+' para conferir':'')+(juntos?' · '+juntos+' cards juntados':'')+(d.entram||d.saem||d.mudam?' · Não publicado: +'+d.entram+' −'+d.saem+' ~'+d.mudam:' · Igual ao publicado');
  }
  const pendente=()=>A.diferenca(publicado.itens,rascunho.itens.map(A.paraServidor));

  // ---------------------------------------------------------------- desenho
  function linhaHtml(it){
    const capa=capaDe(it);
    const sit=situacaoDe(it);
    const badge=it.certeza==='baixa'?'<span class="oc-badge adm-conferir" title="'+esc(it.motivo||'tipo incerto')+'">conferir</span>'
      :sit==='encontrado'?'<span class="oc-badge oc-com">ok</span>':sit==='sem resposta'?'<span class="oc-badge oc-sem">sem resposta</span>':sit==='erro'?'<span class="oc-badge oc-sem" title="'+esc(it.varredura?.erro||'')+'">erro</span>':'<span class="oc-badge adm-nao">não varrido</span>';
    return '<div class="adm-row'+(selecionados.has(it.id)?' adm-marcada':'')+'" data-id="'+esc(it.id)+'">'
      +'<input type="checkbox" class="adm-sel focusable"'+(selecionados.has(it.id)?' checked':'')+' aria-label="Selecionar">'
      +(capa?'<img class="oc-thumb" loading="lazy" src="'+esc(capaLocal(capa))+'" alt="" data-some>':'<div class="oc-thumb oc-thumb-vazio">sem capa</div>')
      +'<div class="oc-name"><b title="'+esc(it.nome)+'">'+esc(it.nome)+'</b><small title="'+esc(it.arquivo||it.link)+'">'+esc(it.arquivo||A.nomeDoLink(it.link)||it.link)+'</small>'
      +(it.grupo?'<button type="button" class="adm-card-tag focusable" data-a="grupo" title="Mostrar só os links deste card">Card: '+esc(it.grupoNome||it.nome)+' · '+((porGrupo.get(it.grupo)||[]).length||1)+' links</button>':'')+'</div>'
      +'<span class="adm-col">'+esc(String(it.console||'—').toUpperCase())+'</span>'
      +'<select class="adm-loja focusable" aria-label="Loja">'+LOJAS.slice(1).map(([v,l])=>'<option value="'+v+'"'+(v===it.loja?' selected':'')+'>'+l+'</option>').join('')+'</select>'
      +'<select class="adm-tipo focusable" aria-label="Tipo">'+TIPOS.map(([v,l])=>'<option value="'+v+'"'+(v===it.tipo?' selected':'')+'>'+l+'</option>').join('')+'</select>'
      +'<span class="adm-col" title="'+esc(it.versao?'versão '+it.versao:'')+'">'+esc(it.codigo||'—')+'</span>'
      +'<span class="adm-col">'+esc(A.mostrarTamanho(it.tamanho)||'—')+'</span>'
      +'<span class="adm-col">'+esc({torrent:'Torrent',archive:'Archive',link:'Link'}[it.fonte]||'')+'</span>'
      +badge
      +'<span class="adm-acoes"><button type="button" class="ghost-button focusable" data-a="capa">Capa</button><button type="button" class="ghost-button focusable" data-a="editar">Editar</button><button type="button" class="ghost-button focusable" data-a="varrer">Varrer</button>'
      +(it.grupo?'<button type="button" class="ghost-button focusable" data-a="separar" title="Tirar este link do card juntado">Separar</button>':'')+'<button type="button" class="danger-button focusable" data-a="remover">Remover</button></span>'
      +'</div>';
  }
  // Contagem de cada botão de filtro, já com os outros filtros aplicados (o número diz o que vai aparecer ao clicar).
  function contar(campo,valores){
    const q=filtro.q.trim().toLowerCase(),f={...filtro,[campo]:''},n=Object.fromEntries(valores.map(v=>[v,0]));
    for(const it of rascunho.itens){
      if(!passa(it,f,q))continue;
      n['']++;
      if(campo==='loja'){if(it.loja in n)n[it.loja]++}
      else for(const v of valores)if(v&&passa(it,{...f,situacao:v},''))n[v]++;
    }
    return n;
  }
  const fmt=n=>Number(n||0).toLocaleString('pt-BR');
  function pintar(){
    if(!dlg||!rascunho)return;
    porGrupo=new Map();for(const it of rascunho.itens)if(it.grupo){const g=porGrupo.get(it.grupo);if(g)g.push(it);else porGrupo.set(it.grupo,[it])}
    const lista=visiveis();
    $('#admGrupoBar',dlg).hidden=!filtro.grupo;
    for(const b of $$('#admCab [data-ord]',dlg)){const on=b.dataset.ord===ordem.col;b.classList.toggle('active',on);b.setAttribute('aria-sort',on?(ordem.dir>0?'ascending':'descending'):'none');b.querySelector('i').textContent=on?(ordem.dir>0?' ▲':' ▼'):''}
    if(filtro.grupo){const g=porGrupo.get(filtro.grupo)||[];$('#admGrupoNome',dlg).textContent='Mostrando só o card "'+(g[0]?.grupoNome||'')+'" ('+g.length+' links)'}
    $('#admResumo',dlg).textContent=resumo();
    const d=pendente(),mud=d.entram+d.saem+d.mudam;
    $('#admPublicar',dlg).textContent=mud?'Publicar para todos ('+fmt(mud)+(mud===1?' mudança)':' mudanças)'):'Publicado';
    $('#admPublicar',dlg).classList.toggle('adm-sem-mudanca',!mud);
    // botões de filtro com o número de cada um
    const nl=contar('loja',LOJAS.map(x=>x[0]));
    for(const b of $$('#admLojas [data-l]',dlg)){b.classList.toggle('active',b.dataset.l===filtro.loja);b.querySelector('em').textContent=fmt(nl[b.dataset.l])}
    const ns=contar('situacao',SITUACOES.map(x=>x[0]));
    for(const b of $$('#admSituacoes [data-s]',dlg)){b.classList.toggle('active',b.dataset.s===filtro.situacao);b.querySelector('em').textContent=fmt(ns[b.dataset.s]);b.hidden=Boolean(b.dataset.s)&&!ns[b.dataset.s]&&b.dataset.s!==filtro.situacao}
    const consoles=[...new Set(rascunho.itens.map(it=>it.console).filter(Boolean))].sort();
    const sc=$('#admConsole',dlg);
    sc.innerHTML='<option value="">Console: todos</option>'+consoles.map(c=>'<option value="'+esc(c)+'">'+esc(c.toUpperCase())+'</option>').join('');
    sc.value=consoles.includes(filtro.console)?filtro.console:'';
    $('#admTipo',dlg).value=filtro.tipo;
    $('#admLimpar',dlg).hidden=filtroVazio();
    // lista: as primeiras linhas; rolar até o fim (ou "Mostrar mais") desenha as próximas
    mostrar=Math.max(LOTE,Math.min(mostrar,lista.length));
    $('#admLista',dlg).innerHTML=lista.length?lista.slice(0,mostrar).map(linhaHtml).join('')
      :'<div class="adm-vazio">'+(rascunho.itens.length?'Nenhum link com esses filtros. <button type="button" class="ghost-button focusable" data-a="limpar">Limpar filtros</button>':'O rascunho está vazio. Use <b>Planilha › Importar</b> ou <b>Planilha › Trazer Loja atual</b>.')+'</div>';
    const vis=Math.min(mostrar,lista.length);
    $('#admPagina',dlg).textContent=lista.length?'Mostrando '+fmt(vis)+' de '+fmt(lista.length)+' links'+(filtroVazio()?'':' (filtrados de '+fmt(rascunho.itens.length)+')'):'';
    $('#admMais',dlg).hidden=vis>=lista.length;
    $('#admMais',dlg).textContent='Mostrar mais '+fmt(Math.min(LOTE*5,lista.length-vis));
    $('#admTodos',dlg).checked=lista.length>0&&lista.every(it=>selecionados.has(it.id));
    pintarSelecao(lista.length);
    $('#admVarrer',dlg).hidden=Boolean(varrendo);$('#admParar',dlg).hidden=!varrendo;
  }
  function pintarSelecao(total){
    const n=selecionados.size,bar=$('#admSelBar',dlg);
    bar.hidden=!n;
    $('#admSelN',dlg).textContent=fmt(n)+(n===1?' link selecionado':' links selecionados');
    $('#admSelTodos',dlg).hidden=!total||n>=total;
    $('#admSelTodos',dlg).textContent='Selecionar todos os '+fmt(total)+' da lista';
    $('#admJuntar',dlg).disabled=n<2&&!(n===1&&filtro.grupo);
  }
  const aviso=t=>{if(dlg)$('#admMsg',dlg).textContent=t};

  // ---------------------------------------------------------------- carregar
  async function lerPublicado(){
    try{publicado=await window.desktop.cloudCatalog('ler')||{versao:0,itens:[]};leuPublicado=true;return ''}
    catch(e){return 'Sem conexão com o servidor: '+msgErro(e)}
  }
  let varreduras=null;
  async function montarRascunho(){
    if(!varreduras)try{varreduras=await idb.get('varreduras')||{}}catch{varreduras={}}
    const mapa=new Map((publicado.itens||[]).map(it=>[it.id,{...A.corrigirPs4(it),certeza:'alta'}]));
    for(const [id,v] of Object.entries(lumeAcervo.conta.linhas))if(v.fora)mapa.delete(id);else mapa.set(id,{...A.corrigirPs4(v),id});
    for(const [id,v] of Object.entries(varreduras))if(mapa.has(id))mapa.get(id).varredura=v;
    rascunho={itens:[...mapa.values()]};
  }
  // Rascunho que ficou só neste PC até a 2.9.14: vira diferenças na conta, uma vez. O original continua no IndexedDB, sem apagar.
  // Se o publicado mudou desde aquele rascunho, não dá para saber o que o dono tinha tirado: o que falta nele não é tratado como remoção.
  let migrando=null;
  const migrar=()=>migrando||=(async()=>{
    if(lumeAcervo.principal||await idb.get('rascunho-na-conta'))return '';      // conta ligada: o rascunho antigo espera a lista própria voltar
    const velho=await idb.get('rascunho');
    if(velho?.alterado&&velho.itens?.length){
      if(!leuPublicado&&await lerPublicado())return migrando=null,'';
      const mesmo=velho.base===publicado.versao,linhas={...linhasDe(velho.itens.map(A.corrigirPs4),{saidas:mesmo}),...lumeAcervo.conta.linhas};
      await guardar(linhas);await idb.set('rascunho-na-conta',Date.now());
      if(rascunho){await montarRascunho();pintar()}
      return mesmo?'O rascunho deste PC agora fica na sua conta.':'O rascunho deste PC foi para a sua conta. O publicado tinha mudado desde então: o que faltava no rascunho não foi tirado. Confira antes de publicar.';
    }
    await idb.set('rascunho-na-conta',Date.now());return '';
  })().catch(e=>{migrando=null;throw e});
  async function carregar(descartar=false){
    aviso('Lendo o catálogo publicado…');
    const erro=await lerPublicado();let nota='';
    if(descartar&&!erro)await guardar({});
    else try{nota=await migrar()}catch(e){nota='O rascunho antigo deste PC continua guardado, mas não foi para a conta: '+msgErro(e)}
    await montarRascunho();
    aviso(erro||nota||(Object.keys(lumeAcervo.conta.linhas).length?'Há mudanças que ainda não foram publicadas para todos. Nos seus aparelhos elas já valem.':''));
    selecionados.clear();pintar();
  }
  // chegaram mudanças do rascunho feitas em outro PC
  async function atualizar(){if(!rascunho||salvarT)return;publicado=O.ultimo||publicado;await montarRascunho();pintar()}

  // ---------------------------------------------------------------- planilhas
  async function importarPlanilha(){
    let p;try{p=await window.desktop.adminPlanilhaAbrir()}catch(e){aviso(msgErro(e));return}
    if(!p||p.canceled)return;
    const destino=$('#admDestino',dlg).value;
    const r=A.importar(p,{destino});
    if(r.erro){aviso(r.erro);return}
    const substituir=$('#admModo',dlg).value==='substituir';
    if(substituir&&rascunho.itens.length&&!await window.lumeDialogo.confirmar('Trocar o rascunho inteiro?\nSaem os '+rascunho.itens.length+' links de agora e fica só o que veio da planilha.',{ok:'Trocar',perigo:true}))return;
    const porId=new Map((substituir?[]:rascunho.itens).map(it=>[it.id,it]));
    let novos=0,atualizados=0;
    for(const it of r.itens){const antes=porId.get(it.id);if(antes){porId.set(it.id,{...antes,...it,capa:it.capa||antes.capa,varredura:antes.varredura});atualizados++}else{porId.set(it.id,it);novos++}}
    rascunho.itens=[...porId.values()];marcar();selecionados.clear();
    const s=r.resumo;
    aviso(p.nome+': '+s.lidas+' linhas · '+novos+' novos · '+atualizados+' atualizados'+(s.indisponivel?' · '+s.indisponivel+' fora (status)':'')+(s.semLink?' · '+s.semLink+' sem link':'')
      +(s.invalidos?' · '+s.invalidos+' com link inválido':'')+(s.repetidos?' · '+s.repetidos+' repetidos':'')+(s.foraDoDestino?' · '+s.foraDoDestino+' de outra loja':'')+(s.conferir?' · '+s.conferir+' para conferir':''));
    pintar();
  }
  async function salvarPlanilha(linhas,nome){
    if(!linhas.length){aviso('Nada para exportar.');return}
    const colunas=[...A.COLUNAS,...(linhas.some(l=>'Origem' in l)?['Origem']:[])];
    try{const r=await window.desktop.adminPlanilhaSalvar({colunas,linhas,nome});if(r&&!r.canceled)aviso(r.linhas+' linhas salvas em '+r.path)}
    catch(e){aviso(msgErro(e))}
  }
  const exportarRascunho=()=>salvarPlanilha(rascunho.itens.map(it=>A.linhaDoItem(it)),'catalogo-lume-rascunho.xlsx');
  // Loja como está hoje (fontes antigas + catálogos adicionados), sem os cards do catálogo oficial.
  function linhasDaLoja(){
    const kindOf=item=>{try{return (typeof platformOf==='function'?platformOf(item):catalogPlatforms.classify(item)).kind||'game'}catch{return 'game'}};
    const consoleOf=item=>{try{const p=(typeof platformOf==='function'?platformOf(item):catalogPlatforms.classify(item)).platforms||[];return A.consoleDe(p[0]||'')}catch{return ''}};
    const cards=state.items.filter(item=>sourceId(item)!==A.ORIGEM);
    return A.exportarCards(cards,{kindOf,consoleOf,urlDe:(c,f)=>typeof fileUrl==='function'?fileUrl(c,f):f.url,ehCompactado:c=>window.lumeCompactados?.ehCompactado(c),
      origemDe:c=>{const s=sources.get(sourceId(c));return s?.title||sourceId(c)}});
  }
  const exportarLoja=()=>salvarPlanilha(linhasDaLoja(),'loja-atual-lume.xlsx');
  function trazerDaLoja(){
    const linhas=linhasDaLoja();
    if(!linhas.length){aviso('A Loja não tem cards de fontes antigas neste PC.');return}
    const r=A.importar({colunas:[...A.COLUNAS,'Origem'],linhas});
    const porId=new Map(rascunho.itens.map(it=>[it.id,it]));let novos=0;
    for(const it of r.itens)if(!porId.has(it.id)){porId.set(it.id,it);novos++}
    rascunho.itens=[...porId.values()];marcar();
    aviso(novos+' links da Loja atual entraram no rascunho ('+(r.itens.length-novos)+' já estavam).');pintar();
  }

  // 3.5.0: torrent de coleção (torrent-colecao.js). Lê só a lista de arquivos do magnet; cada arquivo vira um link de ROM
  // com so=<índice> e baixa sozinho. O console vem da pasta de cada arquivo; sem pasta reconhecida, vale o informado.
  async function importarColecao(){
    const magnet=String(await window.lumeDialogo.perguntar('Cole o magnet do torrent de coleção.\nCada jogo de dentro vira um card de ROM e baixa sozinho, sem os outros.',{ok:'Ler a lista'})||'').trim();
    if(!magnet)return;
    if(!/^magnet:\?/i.test(magnet)||!/[?&]xt=urn:btih:[a-z0-9]{32,40}/i.test(magnet)){aviso('Isso não é um magnet.');return}
    const cons=await window.lumeDialogo.perguntar('Console dos jogos que não estiverem numa pasta com o nome do console (ex.: arcade, snes, megadrive).',{valor:'',ok:'Continuar'});
    if(cons==null)return;
    aviso('Lendo a lista de arquivos do torrent (nenhum jogo é baixado)…');
    let r;try{r=await window.desktop.adminColecaoLer(magnet)}catch(e){aviso(msgErro(e));return}
    if(!r||r.erro){aviso('Não deu para ler a lista: '+(r?.erro||'sem resposta'));return}
    if(r.semResposta||!(r.arquivos||[]).length){aviso('Nenhum peer respondeu com a lista. Tente de novo mais tarde.');return}
    const consoleDaPasta=pasta=>{try{const p=catalogPlatforms.findPlatforms(pasta.split('/'));return p.length===1?window.lumeConsolesLoja.consoleDoItem({},{platforms:p}):''}catch{return ''}};
    const linhas=window.lumeColecao.linhasDaColecao(magnet,r.arquivos,{console:cons,consoleDaPasta});
    const imp=A.importar({colunas:A.COLUNAS,linhas},{destino:'roms'});
    const porId=new Map(rascunho.itens.map(it=>[it.id,it]));let novos=0;
    for(const it of imp.itens)if(!porId.has(it.id)){porId.set(it.id,it);novos++}
    rascunho.itens=[...porId.values()];marcar();
    aviso((r.titulo?r.titulo+': ':'')+r.arquivos.length+' arquivos no torrent · '+novos+' jogos novos no rascunho ('+(imp.itens.length-novos)+' já estavam). Repetidos de outras fontes viram um card só na Loja.');pintar();
  }

  // ---------------------------------------------------------------- varredura
  function aplicarVarredura(it,v){
    it.varredura={situacao:v.situacao,erro:v.erro||'',em:Date.now()};
    if(v.situacao!=='encontrado')return;
    if(!it.arquivo&&v.arquivo)it.arquivo=v.arquivo;
    if(v.arquivo&&/\.pkg$/i.test(v.arquivo)&&!/\.pkg$/i.test(it.arquivo||''))it.arquivo=v.arquivo;
    if(!it.tamanho&&v.tamanho)it.tamanho=v.tamanho;
    if(!it.formato&&v.formato)it.formato=v.formato;
    const codigo=v.codigo||A.codigoDe(it.arquivo+' '+(v.arquivos||[]).map(f=>f.nome).join(' '));
    if(!it.codigo&&codigo)it.codigo=codigo;
    if(!it.versao&&(v.versao||A.versaoPkg(it.arquivo)?.app))it.versao=v.versao||A.versaoPkg(it.arquivo).app;
    if(!it.console&&/^(?:CUSA|PCAS|PLAS|PCJS|PLJS|PLJM)/.test(it.codigo||''))it.console='ps4';
    if(!it.lojaDita)it.loja=A.lojaDe({console:it.console,formato:it.formato,arquivo:it.arquivo});
    if(it.certeza!=='alta'&&it.loja!=='roms'){
      const t=A.tipoDaLinha({arquivo:[it.arquivo,...(v.arquivos||[]).slice(0,20).map(f=>f.nome)].join(' '),nome:it.nome,categoria:v.categoria});
      if(t.certeza!=='baixa'||it.certeza!=='media'){it.tipo=t.tipo;it.certeza=t.certeza;it.motivo=t.motivo}
    }
  }
  async function varrerLista(lista){
    if(varrendo||!lista.length){if(!lista.length)aviso('Nada para varrer.');return}
    varrendo={parar:false,feitos:0,total:lista.length};pintar();
    const fila=[...lista];
    const trabalhador=async()=>{
      while(fila.length&&!varrendo.parar){
        const it=fila.shift();
        let v;try{v=await window.desktop.adminVarrer(it.link,{tempo:60000})}catch(e){v={situacao:'erro',erro:msgErro(e)}}
        aplicarVarredura(it,v);varrendo.feitos++;
        aviso('Varrendo… '+varrendo.feitos+' de '+varrendo.total+' (alguns magnets demoram: dependem de peers online)');
        if(varrendo.feitos%10===0){marcar();pintar()}
      }
    };
    await Promise.all(Array.from({length:4},trabalhador));
    A.ajustarPorCodigo(rascunho.itens);
    const parou=varrendo.parar,feitos=varrendo.feitos;varrendo=null;marcar();
    try{await window.desktop.adminVarrerParar()}catch{}
    const sem=lista.filter(it=>it.varredura?.situacao==='sem resposta').length,erro=lista.filter(it=>it.varredura?.situacao==='erro').length;
    aviso((parou?'Varredura parada: ':'Varredura concluída: ')+feitos+' links lidos'+(sem?' · '+sem+' sem resposta':'')+(erro?' · '+erro+' com erro':'')+'.');
    pintar();
  }
  function paraVarrer(){
    const escopo=$('#admEscopo',dlg).value;
    if(escopo==='selecionados')return rascunho.itens.filter(it=>selecionados.has(it.id));
    const base=escopo==='lista'?visiveis():rascunho.itens;
    return $('#admSoIncompletos',dlg).checked?base.filter(it=>!it.codigo||!it.tamanho||it.certeza==='baixa'||situacaoDe(it)==='nao'):base;
  }

  // ---------------------------------------------------------------- publicar e histórico
  async function publicar(){
    if(!lumeAcervo.podeMudar())return;
    const itens=rascunho.itens.map(A.paraServidor);
    const d=A.diferenca(publicado.itens,itens);
    if(!d.entram&&!d.saem&&!d.mudam){aviso('O rascunho é igual ao publicado.');return}
    const conferir=rascunho.itens.filter(it=>it.certeza==='baixa').length;
    if(!await window.lumeDialogo.confirmar('Publicar para todos os usuários do Lume?\n\nEntram: '+d.entram+'\nSaem: '+d.saem+'\nMudam: '+d.mudam+'\nTotal depois: '+d.total
      +(conferir?'\n\nAtenção: '+conferir+' links ainda estão com o tipo para conferir.':'')
      +(publicado.versao===0?'\n\nÉ a primeira publicação: as fontes antigas da Loja saem para todo mundo e fica só o catálogo oficial.':'')
      +'\n\nDá para desfazer depois em "Histórico".',{ok:'Publicar'}))return;
    aviso('Publicando…');
    try{
      clearTimeout(salvarT);salvarT=null;
      const r=await window.desktop.cloudCatalog('publicar',{base:publicado.versao,itens});
      publicado={versao:r.versao,itens};await guardar({});
      if(typeof renderSources==='function')renderSources();
      aviso('Publicado: versão '+r.versao+' com '+r.total+' links. Os aplicativos recebem na próxima abertura.');
    }catch(e){
      if(/409|mudou desde/.test(msgErro(e))){
        // outro PC publicou antes: as diferenças deste rascunho são refeitas em cima do que está publicado agora
        await guardar(linhasDe(rascunho.itens));const erro=await lerPublicado();await montarRascunho();
        aviso(erro||'O catálogo foi publicado em outro lugar enquanto você editava. Já juntei as suas mudanças com ele: confira e clique em Publicar de novo.');
      }else aviso('Não publicou: '+msgErro(e));
    }
    pintar();
  }
  // Zerar: publica um catálogo vazio. As fontes antigas saem de todos os apps e a Loja fica sem nada até a próxima publicação.
  async function zerar(){
    if(!lumeAcervo.podeMudar())return;
    if(!await window.lumeDialogo.confirmar('Zerar a Loja para TODOS os usuários do Lume?\n\nAs fontes antigas e tudo o que estiver publicado saem dos apps. A Loja fica vazia até você publicar de novo.\n\nJá salvou a Loja atual em Excel ("Exportar Loja atual…")? Depois de zerar, ela não aparece mais para exportar.',{ok:'Continuar',perigo:true}))return;
    if(!await window.lumeDialogo.confirmar('Confirma?\nIsso vale para todo mundo na próxima vez que abrirem o app. (Dá para voltar em "Histórico / desfazer" se já houver versão publicada antes.)',{ok:'Zerar para todos',perigo:true}))return;
    aviso('Zerando…');
    try{
      const r=await window.desktop.cloudCatalog('publicar',{base:publicado.versao,itens:[]});
      publicado={versao:r.versao,itens:[]};
      const mudancas=Object.keys(lumeAcervo.conta.linhas).length;
      if(!rascunho||!mudancas)rascunho={itens:[]};
      leuPublicado=true;await guardar(linhasDe(rascunho.itens));
      if(typeof render==='function')render();if(typeof renderSources==='function')renderSources();
      aviso('Loja zerada para todos (versão '+r.versao+'). '+(rascunho.itens.length?'Seu rascunho continua aqui e nos seus aparelhos, sem publicar.':'Importe a planilha quando quiser e publique.'));
    }catch(e){aviso(e&&/409|mudou desde/.test(msgErro(e))?'O catálogo publicado mudou em outro lugar. Clique em "Recarregar do servidor" e tente de novo.':'Não zerou: '+msgErro(e))}
    pintar();
  }
  async function historico(){
    let h;try{h=await window.desktop.cloudCatalog('historico')}catch(e){aviso(msgErro(e));return}
    const versoes=h?.versoes||[];
    if(!versoes.length){aviso('Ainda não há versões anteriores guardadas.');return}
    const n=Number(await window.lumeDialogo.escolher('Histórico do catálogo\nEscolha a versão para voltar a ela (vira a versão nova para todos).',
      versoes.map(v=>({id:v.versao,rotulo:'Versão '+v.versao,extra:v.total+' links · '+new Date(v.atualizado).toLocaleString('pt-BR')}))));
    if(!n)return;
    if(!await window.lumeDialogo.confirmar('Voltar o catálogo de todos para a versão '+n+'?',{ok:'Voltar a ela'}))return;
    try{const r=await window.desktop.cloudCatalog('desfazer',{versao:n});aviso('Catálogo voltou para o conteúdo da versão '+n+' (agora versão '+r.versao+').');await carregar(true);
      if(publicado.versao>0){await O.aplicar(publicado);if(typeof render==='function')render()}}
    catch(e){aviso(msgErro(e))}
  }

  // ---------------------------------------------------------------- editar um link
  let edDlg=null;
  function editar(it){
    if(!edDlg){
      edDlg=document.createElement('dialog');edDlg.className='dialog oc-dialog adm-ed';
      edDlg.innerHTML='<form method="dialog" class="oc-shell"><button type="button" class="dialog-close focusable" data-x aria-label="Fechar">×</button><h2>Editar link</h2>'
        +'<div class="adm-form">'
        +['nome:Nome','arquivo:Arquivo','link:Link (magnet ou https)','console:Console (ps4, ps2, snes…)','codigo:Código (CUSA…)','versao:Versão','tamanho:Tamanho (ex.: 1,2 GB)','capa:Capa (link https)']
          .map(x=>{const [k,l]=x.split(':');return '<label class="settings-field"><span>'+l+'</span><input class="focusable" data-k="'+k+'"></label>'}).join('')
        +'<label class="settings-field"><span>Loja</span><select class="focusable" data-k="loja">'+LOJAS.slice(1).map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')+'</select></label>'
        +'<label class="settings-field"><span>Tipo</span><select class="focusable" data-k="tipo">'+TIPOS.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')+'</select></label>'
        +'</div><p class="item-count" id="admEdMsg"></p><div class="oc-bar"><button type="submit" class="primary-button focusable" value="ok">Salvar no rascunho</button><button type="submit" class="ghost-button focusable" value="cancel">Cancelar</button></div></form>';
      document.body.append(edDlg);
      $('[data-x]',edDlg).onclick=()=>edDlg.close('cancel');
    }
    for(const el of $$('[data-k]',edDlg)){const k=el.dataset.k;el.value=k==='tamanho'?A.mostrarTamanho(it.tamanho):String(it[k]??'')}
    $('#admEdMsg',edDlg).textContent='';
    edDlg.onclose=()=>{
      if(edDlg.returnValue!=='ok')return;
      const v=Object.fromEntries($$('[data-k]',edDlg).map(el=>[el.dataset.k,el.value.trim()]));
      const magnet=/^magnet:\?/i.test(v.link);
      if(magnet?!/[?&]xt=urn:btih:[a-z0-9]{32,40}/i.test(v.link):!/^https:\/\/\S+$/i.test(v.link)){aviso('Link inválido: use magnet com btih ou https.');return}
      if(v.capa&&!/^https:\/\/\S+$/i.test(v.capa)&&!/^\/catalog\/capa\//.test(v.capa)){aviso('Capa precisa ser um link https.');return}
      Object.assign(it,{nome:v.nome||it.nome,arquivo:v.arquivo,link:v.link,fonte:A.fonteDo(v.link,''),console:A.consoleDe(v.console),codigo:v.codigo.toUpperCase().replace(/[^A-Z0-9_-]/g,''),
        versao:v.versao,tamanho:A.lerTamanho(v.tamanho),capa:v.capa,loja:v.loja,lojaDita:v.loja!==it.loja||it.lojaDita,tipo:v.tipo,certeza:'alta',motivo:'editado'});
      marcar();pintar();
    };
    edDlg.showModal();
  }

  // ---------------------------------------------------------------- capa
  let capaDlg=null,capaItem=null;
  const nomeBusca=n=>window.capasChave?.nomeDoJogo(n||'')||n||'';     // 3.1.1: procura pelo nome do jogo, sem o resto do nome do arquivo
  // 3.1.2: o código do jogo vem do campo ou do nome do arquivo ("Jogo [CUSA90001].pkg")
  const codigoDe=it=>String(window.capasChave?.serialDoTexto(it.codigo,it.nome,it.arquivo)||it.codigo||'').toUpperCase();
  // 3.1.2: a mesma busca do "Buscar capa e dados" da Loja (PlayStation Store pelo código, Wikipédia pelo nome), que acha
  // a capa sem nenhuma fonte cadastrada. Devolve {lista:[{url,rotulo,titulo}], espera} (espera = a Wikipédia limitou as consultas).
  async function buscaDaLoja(nome,codigo){
    if(!window.desktop.lookupGame||!nome&&!codigo)return {lista:[],espera:false};
    try{
      const chave=(typeof preferences!=='undefined'&&preferences&&preferences.gamesKey)||'';
      const r=await window.desktop.lookupGame(chave,nome,/^CUSA\d{5}$/.test(codigo),codigo);
      if(r&&r.retryAt)return {lista:[],espera:true};
      return {lista:(Array.isArray(r)?r:[]).filter(g=>/^https?:\/\//.test(g.cover||'')).map(g=>({url:g.cover,titulo:g.title||'',rotulo:[g.title,g.platform].filter(Boolean).join(' · ')})),espera:false};
    }catch{return {lista:[],espera:false}}
  }
  // Na busca automática só vale um resultado com o mesmo nome (ou o código), para não pôr a capa de outro jogo.
  const mesmoJogo=(a,b)=>{const N=window.capasChave?.normName||(s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,''));const x=N(a),y=N(b);return Boolean(x&&y)&&(x===y||x.startsWith(y)||y.startsWith(x))};
  function grade(achados){
    const g=$('#admCapaGrade',capaDlg);g._achados=achados;
    g.innerHTML=achados.length?achados.map((c,i)=>'<button type="button" class="oc-card focusable" data-i="'+i+'"><img loading="lazy" src="'+esc(capaLocal(c.url))+'" alt=""><span>'+esc(c.rotulo)+'</span></button>').join(''):'<p class="item-count">Nada encontrado. Tente outro nome, uma fonte de capa ou a imagem do PC.</p>';
  }
  async function procurarCapa(){
    const it=capaItem,q=$('#admCapaBusca',capaDlg).value.trim()||nomeBusca(it.nome);
    $('#admCapaMsg',capaDlg).textContent='Procurando…';
    const achados=[];
    for(const modelo of fontesCapa()){
      const url=urlDaFonte(modelo,{...it,nome:q});
      try{if((await window.desktop.adminCapaTestar(url))?.ok)achados.push({url,rotulo:'Fonte: '+new URL(url).hostname})}catch{}
    }
    const consoleRetro=it.console==='ps4'||it.console==='ps5'?'':it.console;
    if(consoleRetro&&window.desktop.ownerCandidates){
      try{for(const c of await window.desktop.ownerCandidates({console:consoleRetro,nome:q,query:q,pasta:'capa'})||[])if(/^https:\/\//.test(c.url||''))achados.push({url:c.url,rotulo:c.name})}catch{}
    }
    const daLoja=await buscaDaLoja(q,codigoDe(it));if(daLoja.espera)$('#admCapaMsg',capaDlg).textContent='A Wikipédia limitou as consultas; tente de novo daqui a pouco.';
    for(const c of daLoja.lista)if(!achados.some(a=>a.url===c.url))achados.push(c);
    grade(achados);
    $('#admCapaMsg',capaDlg).textContent=achados.length?achados.length+' opções. Clique para usar.':'';
  }
  const doCard=it=>it.grupo?rascunho.itens.filter(x=>x.grupo===it.grupo):[it];
  // A capa escolhida vale na hora em todos os aparelhos do dono (por cima do pacote de capas) e, depois de publicar, para todos.
  const cardDaLoja=it=>state.items.filter(c=>c.id===A.ORIGEM+'::'+(it.grupo?'g-'+it.grupo:it.id));
  // Capa trocada aqui é uma escolha do dono: a imagem vai para o servidor e passa a valer mais que a do pacote, para todos.
  async function enviarCapa(url){
    if(!/^https:/i.test(url)||url.includes('/catalog/capa/'))return url;
    try{return (await window.desktop.cloudCatalog('capa',{url})).url||url}catch{return url}
  }
  async function usarCapa(url){
    const it=capaItem,diz=t=>{if(capaItem===it)$('#admCapaMsg',capaDlg).textContent=t};
    diz('Guardando a capa…');url=await enviarCapa(url);
    for(const x of doCard(it))x.capa=url;marcar();pintar();$('#admCapaAtual',capaDlg).src=capaLocal(O.capaCompleta(url));
    diz('Capa escolhida. Vale nos seus aparelhos agora e para todos depois de publicar.');
    await salvarJa();
    try{const c=cardDaLoja(it);if(c.length){await lumeAcervo.escolherCapa(c,{url});if(typeof render==='function')render()}}
    catch(e){diz('A capa ficou no rascunho, mas a imagem não abriu: '+msgErro(e))}
  }
  function abrirCapa(it){
    capaItem=it;
    if(!capaDlg){
      capaDlg=document.createElement('dialog');capaDlg.className='dialog oc-dialog oc-pick';
      capaDlg.innerHTML='<div class="oc-shell"><button type="button" class="dialog-close focusable" data-x aria-label="Fechar">×</button><h2 id="admCapaTitulo"></h2>'
        +'<div class="oc-bar"><img id="admCapaAtual" class="oc-thumb" alt=""><input id="admCapaBusca" class="focusable" placeholder="Nome para procurar"><button type="button" class="pc-button focusable" id="admCapaProcurar">Procurar capa</button></div>'
        +'<div class="oc-grade" id="admCapaGrade"></div>'
        +'<div class="oc-bar"><button type="button" class="ghost-button focusable" id="admCapaPc">Imagem do PC…</button><input id="admCapaLink" class="focusable" placeholder="ou cole um link https:// de imagem"><button type="button" class="ghost-button focusable" id="admCapaUsarLink">Usar link</button><button type="button" class="danger-button focusable" id="admCapaTirar">Tirar capa</button></div>'
        +'<p id="admCapaMsg" class="item-count"></p></div>';
      document.body.append(capaDlg);
      $('[data-x]',capaDlg).onclick=()=>capaDlg.close();
      $('#admCapaProcurar',capaDlg).onclick=procurarCapa;
      $('#admCapaBusca',capaDlg).onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();procurarCapa()}};
      $('#admCapaGrade',capaDlg).onclick=e=>{const b=e.target.closest('.oc-card');if(!b)return;const c=$('#admCapaGrade',capaDlg)._achados[Number(b.dataset.i)];if(c)usarCapa(c.url)};
      $('#admCapaUsarLink',capaDlg).onclick=()=>{const u=$('#admCapaLink',capaDlg).value.trim();if(!/^https:\/\/\S+$/i.test(u)){$('#admCapaMsg',capaDlg).textContent='Use um link https://';return}usarCapa(u)};
      $('#admCapaTirar',capaDlg).onclick=()=>{for(const x of doCard(capaItem))x.capa='';marcar();pintar();lumeAcervo.porCapa(cardDaLoja(capaItem),'');$('#admCapaAtual',capaDlg).removeAttribute('src');$('#admCapaMsg',capaDlg).textContent='Sem capa.'};
      $('#admCapaPc',capaDlg).onclick=async()=>{
        try{
          const f=await window.desktop.adminCapaArquivo();if(!f||f.canceled)return;
          $('#admCapaMsg',capaDlg).textContent='Enviando a imagem para o servidor…';
          const r=await window.desktop.cloudCatalog('capa',{tipo:f.tipo,dados:f.dados});
          usarCapa(r.url);
        }catch(e){$('#admCapaMsg',capaDlg).textContent=msgErro(e)}
      };
    }
    $('#admCapaTitulo',capaDlg).textContent='Capa: '+(it.grupo?'card "'+(it.grupoNome||it.nome)+'" (vale para os '+doCard(it).length+' links)':it.nome);
    $('#admCapaBusca',capaDlg).value=nomeBusca(it.grupo?it.grupoNome||it.nome:it.nome);$('#admCapaLink',capaDlg).value='';$('#admCapaMsg',capaDlg).textContent='';
    const atual=capaDe(it);if(atual)$('#admCapaAtual',capaDlg).src=capaLocal(atual);else $('#admCapaAtual',capaDlg).removeAttribute('src');
    grade([]);capaDlg.showModal();procurarCapa();
  }
  async function editarFontesCapa(){
    const atual=fontesCapa().join('\n');
    const r=await window.lumeDialogo.perguntar('Fontes de capa\nUma por linha. Use {codigo}, {nome} e {console}.\nEx.: https://example.com/capas/{codigo}.jpg\nAs contas do IGDB, SteamGridDB e ScreenScraper ficam em Ajustes > Catálogo e capas.',{valor:atual,linhas:6,ok:'Guardar'});
    if(r===null)return;
    const lista=r.split(/\r?\n|\s*;\s*/).map(s=>s.trim()).filter(s=>/^https:\/\/\S+$/i.test(s));
    localStorage.setItem(FONTES_KEY,JSON.stringify(lista));
    aviso(lista.length+' fontes de capa guardadas neste PC.');
  }
  // Procura capa para todos os sem capa (só nas fontes do dono e na base libretro das ROMs).
  async function capasAutomaticas(){
    const sem=rascunho.itens.filter(it=>!it.capa);
    if(!sem.length){aviso('Todos os links já têm capa.');return}
    // 3.1.2: procura pelo nome do jogo (não o do arquivo) e pelo código; sem fonte cadastrada, usa a busca da Loja
    let achou=0,n=0,parou=false;const feitos=new Set();
    for(const it of sem){
      n++;if(n%5===0)aviso('Procurando capas… '+n+' de '+sem.length+' ('+achou+' achadas)');
      if(it.capa)continue;                                      // já ganhou a capa de outro do mesmo card
      const nome=nomeBusca(it.grupo?it.grupoNome||it.nome:it.nome),codigo=codigoDe(it),chave=it.grupo||nome+'|'+codigo;
      if(feitos.has(chave))continue;feitos.add(chave);
      let capa='';
      for(const modelo of fontesCapa()){const url=urlDaFonte(modelo,{...it,nome,codigo});try{if((await window.desktop.adminCapaTestar(url))?.ok){capa=url;break}}catch{}}
      if(!capa&&it.loja==='roms'&&window.desktop.ownerCandidates){
        try{const c=(await window.desktop.ownerCandidates({console:it.console,nome,query:nome,pasta:'capa'})||[])[0];if(c&&/^https:\/\//.test(c.url))capa=c.url}catch{}
      }
      if(!capa&&!parou&&it.loja!=='roms'){
        const r=await buscaDaLoja(nome,codigo);
        if(r.espera)parou=true;                                  // a Wikipédia limitou: o resto fica para a próxima vez
        else{const c=r.lista.find(c=>codigo||mesmoJogo(c.titulo,nome));if(c)capa=c.url}
      }
      if(capa){for(const x of doCard(it))if(!x.capa)x.capa=capa;achou++}
    }
    marcar();pintar();aviso('Capas automáticas: '+achou+' encontradas'+(parou?' (a Wikipédia limitou as consultas; rode de novo daqui a pouco para o resto)':'')+'.');
  }

  // ---------------------------------------------------------------- juntar cards
  // Os selecionados viram um card só na Loja (desktop e PS4): o dono escolhe o nome e a foto do card.
  const novoGrupo=itens=>{const ja=itens.find(it=>it.grupo);return ja?ja.grupo:'g'+A.idDoLink(itens.map(it=>it.id).sort().join('|')).replace(/^l/,'')};
  function juntar(itens,{nome,capa}){
    if(itens.length<1)return null;
    const grupo=novoGrupo(itens);
    // quem já estava em outro card juntado vem com o card inteiro
    const outros=new Set(itens.map(it=>it.grupo).filter(g=>g&&g!==grupo));
    const todos=rascunho.itens.filter(it=>itens.includes(it)||it.grupo===grupo||outros.has(it.grupo));
    for(const it of todos){it.grupo=grupo;it.grupoNome=String(nome||'').trim().slice(0,200)||it.grupoNome||it.nome;if(capa!==undefined)it.capa=capa}
    marcar();return grupo;
  }
  function separar(it){
    const g=it.grupo;if(!g)return;
    delete it.grupo;delete it.grupoNome;
    const resto=rascunho.itens.filter(x=>x.grupo===g);
    if(resto.length===1){delete resto[0].grupo;delete resto[0].grupoNome}
    if(filtro.grupo===g&&resto.length<2)filtro.grupo='';
    marcar();
  }
  let juntarDlg=null;
  function abrirJuntar(){
    let itens=rascunho.itens.filter(it=>selecionados.has(it.id));
    if(filtro.grupo)itens=[...new Set([...itens,...rascunho.itens.filter(it=>it.grupo===filtro.grupo)])];
    if(itens.length<2){aviso('Selecione pelo menos 2 links para juntar.');return}
    if(!juntarDlg){
      juntarDlg=document.createElement('dialog');juntarDlg.className='dialog oc-dialog oc-pick adm-juntar';
      juntarDlg.innerHTML='<form method="dialog" class="oc-shell"><button type="button" class="dialog-close focusable" data-x aria-label="Fechar">×</button><h2>Juntar em um card</h2>'
        +'<p class="item-count" id="admJuntarInfo"></p>'
        +'<label class="settings-field"><span>Nome do card</span><input class="focusable" id="admJuntarNome" list="admJuntarNomes"></label><datalist id="admJuntarNomes"></datalist>'
        +'<b>Foto do card</b><div class="oc-grade" id="admJuntarCapas"></div>'
        +'<div class="oc-bar"><input id="admJuntarLink" class="focusable" placeholder="ou cole um link https:// de imagem"></div>'
        +'<p class="item-count">Depois de juntar, o botão "Capa" de qualquer link do card procura outra foto ou usa uma imagem do PC (vale para o card inteiro).</p>'
        +'<div class="oc-bar"><button type="submit" class="primary-button focusable" value="ok">Juntar</button><button type="submit" class="ghost-button focusable" value="cancel">Cancelar</button></div></form>';
      document.body.append(juntarDlg);
      $('[data-x]',juntarDlg).onclick=()=>juntarDlg.close('cancel');
      $('#admJuntarCapas',juntarDlg).onclick=e=>{const b=e.target.closest('.oc-card');if(!b)return;$$('.oc-card',juntarDlg).forEach(x=>x.classList.toggle('adm-escolhida',x===b))};
    }
    const capas=[...new Set(itens.map(it=>it.capa).filter(Boolean))];
    const principal=[...itens].sort((a,b)=>(b.tipo==='jogo')-(a.tipo==='jogo')||(Number(b.tamanho)||0)-(Number(a.tamanho)||0))[0];
    $('#admJuntarInfo',juntarDlg).textContent=itens.length+' links viram um card só na Loja (desktop e PS4). Cada link continua baixando separado dentro do card.';
    $('#admJuntarNome',juntarDlg).value=itens.find(it=>it.grupoNome)?.grupoNome||principal.nome;
    $('#admJuntarNomes',juntarDlg).innerHTML=[...new Set(itens.map(it=>it.nome))].map(n=>'<option value="'+esc(n)+'">').join('');
    $('#admJuntarLink',juntarDlg).value='';
    $('#admJuntarCapas',juntarDlg).innerHTML=capas.map((c,i)=>'<button type="button" class="oc-card focusable'+(c===principal.capa||(!principal.capa&&!i)?' adm-escolhida':'')+'" data-c="'+esc(c)+'"><img loading="lazy" src="'+esc(capaLocal(O.capaCompleta(c)))+'" alt=""><span>'+esc(itens.find(it=>it.capa===c)?.nome||'')+'</span></button>').join('')
      +'<button type="button" class="oc-card focusable'+(capas.length?'':' adm-escolhida')+'" data-c="" data-sem-centro><div class="oc-thumb oc-thumb-vazio">sem capa</div><span>Sem foto</span></button>';
    juntarDlg.onclose=()=>{
      if(juntarDlg.returnValue!=='ok')return;
      const link=$('#admJuntarLink',juntarDlg).value.trim();
      if(link&&!/^https:\/\/\S+$/i.test(link)){aviso('A foto precisa ser um link https://');return}
      const escolhida=$('.oc-card.adm-escolhida',juntarDlg);
      const capa=link||(escolhida?escolhida.dataset.c:principal.capa||'');
      const g=juntar(itens,{nome:$('#admJuntarNome',juntarDlg).value,capa});
      selecionados.clear();if($('#admTodos',dlg))$('#admTodos',dlg).checked=false;
      filtro.grupo=g;mostrar=LOTE;
      aviso('Card "'+(itens[0].grupoNome)+'" com '+rascunho.itens.filter(it=>it.grupo===g).length+' links. Publique para valer para todos.');
      pintar();
    };
    juntarDlg.returnValue='';juntarDlg.showModal();
  }

  // ---------------------------------------------------------------- aba
  function montar(){
    dlg=$('#adminPage');
    if(!dlg){dlg=document.createElement('section');dlg.id='adminPage';dlg.className='library-section admin-page';dlg.hidden=true;($('footer')?.before?$('footer').before(dlg):document.body.append(dlg))}
    const menu=(rotulo,corpo)=>'<details class="adm-menu"><summary class="ghost-button focusable">'+rotulo+' <span aria-hidden="true">▾</span></summary><div class="adm-pop">'+corpo+'</div></details>';
    const op=(id,txt,cls='ghost-button',extra='')=>'<button type="button" class="'+cls+' focusable" id="'+id+'"'+extra+'>'+txt+'</button>';
    dlg.innerHTML='<div class="adm-shell">'
      +'<header class="adm-topo"><div class="adm-titulo"><span class="kicker">MODO DONO</span><h2 id="adminHeading">Administração do catálogo</h2><p id="admResumo" class="item-count"></p></div>'
      +'<div class="adm-topo-acoes">'
      +menu('Planilha','<label class="adm-campo"><span>Importar para</span><select id="admDestino" class="focusable"><option value="">Tudo da planilha</option><option value="loja">Só Loja (PKG e Compactados)</option><option value="roms">Só ROMs</option></select></label>'
        +'<label class="adm-campo"><span>Se já houver links</span><select id="admModo" class="focusable"><option value="juntar">Juntar ao rascunho</option><option value="substituir">Trocar o rascunho inteiro</option></select></label>'
        +op('admImportar','Escolher planilha e importar…','pc-button')+'<hr>'
        +op('admExportar','Exportar rascunho para Excel…')+op('admExportarLoja','Exportar Loja atual para Excel…')+op('admTrazerLoja','Trazer Loja atual para o rascunho')+'<hr>'+op('admColecao','Torrent de coleção (um card por jogo)…'))
      +menu('Varredura','<label class="adm-campo"><span>O que varrer</span><select id="admEscopo" class="focusable"><option value="tudo">Todo o rascunho</option><option value="lista">Só a lista filtrada</option><option value="selecionados">Só os selecionados</option></select></label>'
        +'<label class="settings-check"><input type="checkbox" id="admSoIncompletos" class="focusable" checked> só os incompletos (sem código, tamanho ou tipo certo)</label>'
        +op('admVarrer','Varrer links','pc-button'))
      +op('admParar','Parar varredura','danger-button',' hidden')
      +menu('Capas',op('admCapasAuto','Procurar capas que faltam')+op('admFontesCapa','Fontes de capa…'))
      +menu('Mais',op('admHistorico','Histórico / desfazer…')+op('admRecarregar','Recarregar do servidor')+'<hr>'+op('admZerar','Zerar a Loja para todos…','danger-button'))
      +op('admPublicar','Publicar para todos','primary-button')
      +'</div></header>'
      +'<p id="admMsg" class="adm-msg" aria-live="polite"></p>'
      +'<div class="adm-filtros">'
      +'<label class="adm-busca"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input id="admBusca" type="search" class="focusable" placeholder="Buscar por nome, arquivo ou código (CUSA…)"></label>'
      +'<select id="admConsole" class="focusable" aria-label="Console"></select>'
      +'<select id="admTipo" class="focusable" aria-label="Tipo"><option value="">Tipo: todos</option>'+TIPOS.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')+'</select>'
      +op('admLimpar','Limpar filtros','ghost-button',' hidden')+'</div>'
      +'<div class="adm-chips"><span class="adm-rot">Loja</span><div class="filter-chips" id="admLojas">'+LOJAS.map(([v,l])=>'<button type="button" class="chip focusable" data-l="'+v+'">'+l+' <em></em></button>').join('')+'</div></div>'
      +'<div class="adm-chips"><span class="adm-rot">Mostrar</span><div class="filter-chips" id="admSituacoes">'+SITUACOES.map(([v,l])=>'<button type="button" class="chip focusable" data-s="'+v+'">'+l+' <em></em></button>').join('')+'</div></div>'
      +'<div class="adm-grupo-bar" id="admGrupoBar" hidden><span id="admGrupoNome"></span>'+op('admGrupoSair','Ver todos os links')+'</div>'
      +'<div class="adm-selbar" id="admSelBar" hidden><b id="admSelN"></b>'+op('admSelTodos','Selecionar todos','link-button')
      +op('admJuntar','Juntar em um card…','pc-button',' title="Os links selecionados viram um card só na Loja"')
      +'<select id="admTipoSel" class="focusable" aria-label="Mudar tipo dos selecionados"><option value="">Mudar tipo para…</option>'+TIPOS.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')+'</select>'
      +op('admRemoverSel','Remover','danger-button')+op('admSelLimpar','Cancelar seleção','link-button')+'</div>'
      +'<div class="adm-row adm-cab" id="admCab"><input type="checkbox" id="admTodos" class="focusable" title="Selecionar toda a lista filtrada">'+ORDEM_COLUNAS.map(([c,l])=>'<button type="button" class="adm-ord focusable" data-ord="'+c+'" data-esquerda title="Ordenar por '+l.toLowerCase()+'">'+l+'<i></i></button>').join('')+'<span></span></div>'
      +'<div class="adm-lista" id="admLista"></div>'
      +'<div class="adm-rodape"><span id="admPagina" class="item-count"></span>'+op('admMais','Mostrar mais')+'</div>'
      +'<p class="item-count oc-aviso">O rascunho fica na sua conta e já vale nos seus aparelhos. "Publicar para todos" é o que muda o Lume das outras pessoas (desktop e PS4). Não há limite de links.</p></div>';
    // menus: abre um por vez e fecha ao escolher
    for(const d of $$('.adm-menu',dlg)){
      d.addEventListener('toggle',()=>{if(d.open)for(const o of $$('.adm-menu',dlg))if(o!==d)o.open=false});
      d.addEventListener('click',e=>{if(e.target.closest('.adm-pop button'))d.open=false});
    }
    // enquanto o rascunho não chegou, nenhum botão tem no que mexer
    if(!dlg.dataset.guarda){dlg.dataset.guarda='1';for(const tipo of ['click','change'])dlg.addEventListener(tipo,e=>{if(!rascunho&&e.target.closest('button,input,select')){e.preventDefault();e.stopPropagation();aviso('Ainda lendo o catálogo. Espere um pouco.')}},true)}
    const filtrou=()=>{mostrar=LOTE;pintar()};
    $('#admImportar',dlg).onclick=importarPlanilha;
    $('#admExportar',dlg).onclick=exportarRascunho;
    $('#admExportarLoja',dlg).onclick=exportarLoja;
    $('#admTrazerLoja',dlg).onclick=trazerDaLoja;
    $('#admColecao',dlg).onclick=importarColecao;
    $('#admVarrer',dlg).onclick=()=>varrerLista(paraVarrer());
    $('#admParar',dlg).onclick=()=>{if(varrendo){varrendo.parar=true;window.desktop.adminVarrerParar().catch(()=>{})}};
    $('#admCapasAuto',dlg).onclick=capasAutomaticas;
    $('#admFontesCapa',dlg).onclick=editarFontesCapa;
    $('#admPublicar',dlg).onclick=publicar;
    $('#admHistorico',dlg).onclick=historico;
    $('#admZerar',dlg).onclick=zerar;
    $('#admRecarregar',dlg).onclick=async()=>{if(salvarT)await salvarJa();if(!Object.keys(lumeAcervo.conta.linhas).length||await window.lumeDialogo.confirmar('Descartar o que ainda não foi publicado?\nVolta ao catálogo publicado, em todos os seus aparelhos.',{ok:'Descartar',perigo:true}))carregar(true)};
    $('#admLojas',dlg).onclick=e=>{const b=e.target.closest('[data-l]');if(!b)return;filtro.loja=b.dataset.l;filtrou()};
    $('#admSituacoes',dlg).onclick=e=>{const b=e.target.closest('[data-s]');if(!b)return;filtro.situacao=filtro.situacao===b.dataset.s?'':b.dataset.s;filtrou()};
    $('#admConsole',dlg).onchange=e=>{filtro.console=e.target.value;filtrou()};
    $('#admTipo',dlg).onchange=e=>{filtro.tipo=e.target.value;filtrou()};
    const limpar=()=>{filtro={loja:'',console:'',tipo:'',situacao:'',q:'',grupo:''};$('#admBusca',dlg).value='';filtrou()};
    $('#admLimpar',dlg).onclick=limpar;
    let t=null;$('#admBusca',dlg).oninput=e=>{clearTimeout(t);t=setTimeout(()=>{filtro.q=e.target.value;filtrou()},150)};
    $('#admJuntar',dlg).onclick=abrirJuntar;
    $('#admGrupoSair',dlg).onclick=()=>{filtro.grupo='';filtrou()};
    $('#admMais',dlg).onclick=()=>{mostrar+=LOTE*5;pintar()};
    // foto que não abre (link caiu) vira "sem capa" em vez de imagem quebrada
    $('#admLista',dlg).addEventListener('error',e=>{if(e.target.matches?.('img[data-some]')){const v=document.createElement('div');v.className='oc-thumb oc-thumb-vazio';v.textContent='sem capa';e.target.replaceWith(v)}},true);
    $('#admCab',dlg).onclick=e=>{const b=e.target.closest('[data-ord]');if(!b)return;const c=b.dataset.ord;ordem=ordem.col===c?{col:c,dir:-ordem.dir}:{col:c,dir:c==='tamanho'||c==='capa'?-1:1};filtrou()};
    // rolou até o fim da lista: desenha mais sozinho
    let rolando=0;window.addEventListener('scroll',()=>{if(rolando)return;rolando=setTimeout(()=>{rolando=0;const b=$('#admMais',dlg);if(dlg.hidden||b.hidden)return;if(b.getBoundingClientRect().top<innerHeight+600){mostrar+=LOTE;pintar()}},80)},{passive:true});
    const todosDaLista=marcar=>{for(const it of visiveis()){if(marcar)selecionados.add(it.id);else selecionados.delete(it.id)}pintar()};
    $('#admTodos',dlg).onchange=e=>todosDaLista(e.target.checked);
    $('#admSelTodos',dlg).onclick=()=>todosDaLista(true);
    $('#admSelLimpar',dlg).onclick=()=>{selecionados.clear();pintar()};
    $('#admRemoverSel',dlg).onclick=async()=>{
      if(!selecionados.size||!await window.lumeDialogo.confirmar('Tirar '+selecionados.size+' links do rascunho?\nSó sai para todos depois de publicar.',{ok:'Tirar',perigo:true}))return;
      rascunho.itens=rascunho.itens.filter(it=>!selecionados.has(it.id));selecionados.clear();marcar();pintar();
    };
    $('#admTipoSel',dlg).onchange=e=>{const v=e.target.value;e.target.value='';if(!v||!selecionados.size)return;
      for(const it of rascunho.itens)if(selecionados.has(it.id)){it.tipo=v;it.certeza='alta';it.motivo='editado'}marcar();pintar()};
    const lista=$('#admLista',dlg);
    lista.onchange=e=>{
      const row=e.target.closest('.adm-row');if(!row)return;const it=rascunho.itens.find(x=>x.id===row.dataset.id);if(!it)return;
      if(e.target.classList.contains('adm-sel')){if(e.target.checked)selecionados.add(it.id);else selecionados.delete(it.id);row.classList.toggle('adm-marcada',e.target.checked);pintarSelecao(visiveis().length);return}
      if(e.target.classList.contains('adm-tipo')){it.tipo=e.target.value;it.certeza='alta';it.motivo='editado';marcar();pintar()}
      if(e.target.classList.contains('adm-loja')){it.loja=e.target.value;it.lojaDita=true;marcar();pintar()}
    };
    lista.onclick=async e=>{
      const b=e.target.closest('[data-a]');if(!b)return;
      if(b.dataset.a==='limpar'){limpar();return}
      const it=rascunho.itens.find(x=>x.id===b.closest('.adm-row')?.dataset.id);if(!it)return;
      if(b.dataset.a==='remover'){rascunho.itens=rascunho.itens.filter(x=>x!==it);selecionados.delete(it.id);marcar();pintar()}
      else if(b.dataset.a==='editar')editar(it);
      else if(b.dataset.a==='capa')abrirCapa(it);
      else if(b.dataset.a==='varrer')varrerLista([it]);
      else if(b.dataset.a==='separar'){separar(it);pintar()}
      else if(b.dataset.a==='grupo'){filtro.grupo=it.grupo;filtrou()}
    };
  }
  // Abre a aba (cabeçalho: Administração). Fora do modo dono volta para a Loja.
  async function entrar(){
    if(!window.lumeOwner?.enabled){if(typeof showToast==='function')showToast('A Administração do catálogo é só do modo dono.');window.lumeNav?.show('loja');return}
    if(!dlg||!$('#admLista',dlg))montar();
    if(!rascunho)await carregar(false);else pintar();
  }
  function abrir(){if(window.lumeNav&&window.lumeNav.current!=='admin')window.lumeNav.show('admin');else entrar()}
  window.lumeNav?.onChange(view=>{if(view==='admin')entrar()});
  window.lumeAdminUi={abrir,carregar,migrar,atualizar,salvarJa,publicar,linhasDe,aplicarVarredura,zerar,juntar,separar,ordenar,capasAutomaticas,get ordem(){return ordem},get rascunho(){return rascunho},set rascunho(v){rascunho=v},get publicado(){return publicado}};
})();
