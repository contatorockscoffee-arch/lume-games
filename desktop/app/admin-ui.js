// 2.9.6 — MODO DONO: janela "Administração do catálogo".
// Tudo num lugar só: lista link a link (com miniatura da capa), importar planilha, exportar planilha (rascunho ou a
// Loja atual), varredura dos links, capas (procurar, imagem do PC, link, fontes de capa do dono) e publicar para todos.
// O rascunho fica neste PC (IndexedDB) até publicar. Publicar troca o catálogo oficial no servidor (só a conta dona).
(function(){
  const A=window.lumeAdminCatalogo,O=window.lumeCatalogoOficial;
  if(!A||!O||!window.desktop?.cloudCatalog)return;
  const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const msgErro=e=>String(e&&e.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
  const PAGINA=100;
  const LOJAS=[['','Todas'],['pkg','Loja PKG'],['compactados','Compactados'],['roms','ROMs']];
  const TIPOS=Object.entries(A.TIPO_TEXTO);
  const SITUACOES=[['','Todas as situações'],['conferir','Conferir tipo'],['nao','Não varrido'],['encontrado','Encontrado'],['sem resposta','Sem resposta'],['erro','Erro'],['semcapa','Sem capa']];

  // ---------------------------------------------------------------- rascunho (IndexedDB: cabe catálogo grande)
  const idb=(()=>{
    let db=null;
    const abrir=()=>db||(db=new Promise((ok,falha)=>{const r=indexedDB.open('lume-admin',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>ok(r.result);r.onerror=()=>falha(r.error)}));
    const tx=async(modo,fn)=>{const d=await abrir();return new Promise((ok,falha)=>{const t=d.transaction('kv',modo);const r=fn(t.objectStore('kv'));t.oncomplete=()=>ok(r&&r.result);t.onerror=()=>falha(t.error)})};
    return {get:k=>tx('readonly',s=>s.get(k)),set:(k,v)=>tx('readwrite',s=>s.put(v,k)),del:k=>tx('readwrite',s=>s.delete(k))};
  })();
  let rascunho=null;            // {base, itens:[...], alterado}
  let publicado={versao:0,itens:[]};
  let salvarT=null;
  const salvar=()=>{clearTimeout(salvarT);salvarT=setTimeout(()=>idb.set('rascunho',rascunho).catch(()=>{}),400)};
  const marcar=()=>{rascunho.alterado=true;salvar()};

  // ---------------------------------------------------------------- fontes de capa do dono ({codigo} {nome} {console})
  const FONTES_KEY='lume-admin-fontes-capa';
  const fontesCapa=()=>{try{return JSON.parse(localStorage.getItem(FONTES_KEY))||[]}catch{return []}};
  const urlDaFonte=(modelo,it)=>String(modelo).replace(/\{codigo\}/g,encodeURIComponent(it.codigo||'')).replace(/\{nome\}/g,encodeURIComponent(it.nome||'')).replace(/\{console\}/g,encodeURIComponent(it.console||''));

  // ---------------------------------------------------------------- estado da janela
  let dlg=null,filtro={loja:'',console:'',tipo:'',situacao:'',q:'',pagina:0},selecionados=new Set();
  let varrendo=null;            // {parar:false, feitos, total}
  const capaDe=it=>O.capaCompleta(it.capa)||'';
  const situacaoDe=it=>it.varredura?.situacao||'nao';
  function visiveis(){
    const q=filtro.q.trim().toLowerCase();
    return rascunho.itens.filter(it=>{
      if(filtro.loja&&it.loja!==filtro.loja)return false;
      if(filtro.console&&it.console!==filtro.console)return false;
      if(filtro.tipo&&it.tipo!==filtro.tipo)return false;
      if(filtro.situacao==='conferir'&&it.certeza!=='baixa')return false;
      if(filtro.situacao==='semcapa'&&it.capa)return false;
      if(filtro.situacao&&!['conferir','semcapa'].includes(filtro.situacao)&&situacaoDe(it)!==filtro.situacao)return false;
      if(q&&!(String(it.nome).toLowerCase().includes(q)||String(it.arquivo||'').toLowerCase().includes(q)||String(it.codigo||'').toLowerCase().includes(q)))return false;
      return true;
    });
  }
  function resumo(){
    const d=A.diferenca(publicado.itens,rascunho.itens.map(A.paraServidor));
    const por={pkg:0,compactados:0,roms:0};for(const it of rascunho.itens)por[it.loja]=(por[it.loja]||0)+1;
    const conferir=rascunho.itens.filter(it=>it.certeza==='baixa').length;
    return 'Publicado: versão '+publicado.versao+' · Rascunho: '+rascunho.itens.length+' links (Loja PKG '+por.pkg+' · Compactados '+por.compactados+' · ROMs '+por.roms+')'
      +(conferir?' · '+conferir+' para conferir':'')+(d.entram||d.saem||d.mudam?' · Não publicado: +'+d.entram+' −'+d.saem+' ~'+d.mudam:' · Igual ao publicado');
  }

  // ---------------------------------------------------------------- desenho
  function linhaHtml(it){
    const capa=capaDe(it);
    const sit=situacaoDe(it);
    const badge=it.certeza==='baixa'?'<span class="oc-badge adm-conferir" title="'+esc(it.motivo||'tipo incerto')+'">conferir</span>'
      :sit==='encontrado'?'<span class="oc-badge oc-com">ok</span>':sit==='sem resposta'?'<span class="oc-badge oc-sem">sem resposta</span>':sit==='erro'?'<span class="oc-badge oc-sem" title="'+esc(it.varredura?.erro||'')+'">erro</span>':'<span class="oc-badge"></span>';
    return '<div class="adm-row" data-id="'+esc(it.id)+'">'
      +'<input type="checkbox" class="adm-sel focusable"'+(selecionados.has(it.id)?' checked':'')+' aria-label="Selecionar">'
      +(capa?'<img class="oc-thumb" loading="lazy" src="'+esc(capa)+'" alt="">':'<div class="oc-thumb oc-thumb-vazio">sem capa</div>')
      +'<div class="oc-name"><b title="'+esc(it.nome)+'">'+esc(it.nome)+'</b><small title="'+esc(it.arquivo||it.link)+'">'+esc(it.arquivo||A.nomeDoLink(it.link)||it.link)+'</small></div>'
      +'<span class="adm-col">'+esc(String(it.console||'—').toUpperCase())+'</span>'
      +'<select class="adm-loja focusable" aria-label="Loja">'+LOJAS.slice(1).map(([v,l])=>'<option value="'+v+'"'+(v===it.loja?' selected':'')+'>'+l+'</option>').join('')+'</select>'
      +'<select class="adm-tipo focusable" aria-label="Tipo">'+TIPOS.map(([v,l])=>'<option value="'+v+'"'+(v===it.tipo?' selected':'')+'>'+l+'</option>').join('')+'</select>'
      +'<span class="adm-col" title="'+esc(it.versao?'versão '+it.versao:'')+'">'+esc(it.codigo||'—')+'</span>'
      +'<span class="adm-col">'+esc(A.mostrarTamanho(it.tamanho)||'—')+'</span>'
      +'<span class="adm-col">'+esc({torrent:'Torrent',archive:'Archive',link:'Link'}[it.fonte]||'')+'</span>'
      +badge
      +'<span class="adm-acoes"><button type="button" class="ghost-button focusable" data-a="capa">Capa</button><button type="button" class="ghost-button focusable" data-a="editar">Editar</button><button type="button" class="ghost-button focusable" data-a="varrer">Varrer</button><button type="button" class="danger-button focusable" data-a="remover">Remover</button></span>'
      +'</div>';
  }
  function pintar(){
    if(!dlg||!rascunho)return;
    const lista=visiveis(),paginas=Math.max(1,Math.ceil(lista.length/PAGINA));
    filtro.pagina=Math.min(filtro.pagina,paginas-1);
    $('#admResumo',dlg).textContent=resumo();
    const consoles=[...new Set(rascunho.itens.map(it=>it.console).filter(Boolean))].sort();
    const sc=$('#admConsole',dlg);const atual=sc.value;
    sc.innerHTML='<option value="">Todos os consoles</option>'+consoles.map(c=>'<option value="'+esc(c)+'">'+esc(c.toUpperCase())+'</option>').join('');
    sc.value=consoles.includes(atual)?atual:'';
    $('#admLista',dlg).innerHTML=lista.length?lista.slice(filtro.pagina*PAGINA,(filtro.pagina+1)*PAGINA).map(linhaHtml).join('')
      :'<p class="item-count">'+(rascunho.itens.length?'Nada com esses filtros.':'O rascunho está vazio. Importe uma planilha ou traga o catálogo atual da Loja.')+'</p>';
    $('#admPagina',dlg).textContent=lista.length+' na lista · página '+(filtro.pagina+1)+' de '+paginas+(selecionados.size?' · '+selecionados.size+' selecionados':'');
    $('#admPrev',dlg).disabled=filtro.pagina<=0;$('#admNext',dlg).disabled=filtro.pagina>=paginas-1;
    $('#admRemoverSel',dlg).disabled=!selecionados.size;
    $('#admVarrer',dlg).hidden=Boolean(varrendo);$('#admParar',dlg).hidden=!varrendo;
  }
  const aviso=t=>{if(dlg)$('#admMsg',dlg).textContent=t};

  // ---------------------------------------------------------------- carregar
  async function carregar(forcarServidor=false){
    aviso('Lendo o catálogo publicado…');
    try{publicado=await window.desktop.cloudCatalog('ler')||{versao:0,itens:[]}}
    catch(e){aviso('Sem conexão com o servidor: '+msgErro(e));publicado=publicado||{versao:0,itens:[]}}
    let guardado=null;try{guardado=await idb.get('rascunho')}catch{}
    if(forcarServidor||!guardado||!guardado.alterado){
      rascunho={base:publicado.versao,alterado:false,itens:(publicado.itens||[]).map(it=>({...it,certeza:'alta'}))};
      salvar();
    }else rascunho=guardado;
    aviso(guardado&&guardado.alterado&&!forcarServidor?(guardado.base!==publicado.versao?'Rascunho guardado neste PC (o publicado mudou desde então: publicar vai pedir para recarregar).':'Rascunho guardado neste PC, ainda não publicado.'):'');
    selecionados.clear();pintar();
  }

  // ---------------------------------------------------------------- planilhas
  async function importarPlanilha(){
    let p;try{p=await window.desktop.adminPlanilhaAbrir()}catch(e){aviso(msgErro(e));return}
    if(!p||p.canceled)return;
    const destino=$('#admDestino',dlg).value;
    const r=A.importar(p,{destino});
    if(r.erro){aviso(r.erro);return}
    const substituir=$('#admModo',dlg).value==='substituir';
    if(substituir&&rascunho.itens.length&&!confirm('Trocar o rascunho inteiro ('+rascunho.itens.length+' links) pelo que veio da planilha?'))return;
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
    const itens=rascunho.itens.map(A.paraServidor);
    const d=A.diferenca(publicado.itens,itens);
    if(!d.entram&&!d.saem&&!d.mudam){aviso('O rascunho é igual ao publicado.');return}
    const conferir=rascunho.itens.filter(it=>it.certeza==='baixa').length;
    if(!confirm('Publicar para todos os usuários do Lume?\n\nEntram: '+d.entram+'\nSaem: '+d.saem+'\nMudam: '+d.mudam+'\nTotal depois: '+d.total
      +(conferir?'\n\nAtenção: '+conferir+' links ainda estão com o tipo para conferir.':'')
      +(publicado.versao===0?'\n\nÉ a primeira publicação: as fontes antigas da Loja saem para todo mundo e fica só o catálogo oficial.':'')
      +'\n\nDá para desfazer depois em "Histórico".'))return;
    aviso('Publicando…');
    try{
      const r=await window.desktop.cloudCatalog('publicar',{base:rascunho.base,itens});
      publicado={versao:r.versao,itens};
      rascunho.base=r.versao;rascunho.alterado=false;salvar();
      O.aplicar({versao:r.versao,itens});if(typeof render==='function')render();if(typeof renderSources==='function')renderSources();
      aviso('Publicado: versão '+r.versao+' com '+r.total+' links. Os apps recebem na próxima abertura.');
    }catch(e){
      aviso(e&&/409|mudou desde/.test(msgErro(e))?'O catálogo publicado mudou em outro lugar. Exporte o rascunho para planilha, clique em "Recarregar do servidor" e importe de novo.':'Não publicou: '+msgErro(e));
    }
    pintar();
  }
  // Zerar: publica um catálogo vazio. As fontes antigas saem de todos os apps e a Loja fica sem nada até a próxima publicação.
  async function zerar(){
    if(!confirm('Zerar a Loja para TODOS os usuários do Lume?\n\nAs fontes antigas e tudo o que estiver publicado saem dos apps. A Loja fica vazia até você publicar de novo.\n\nJá salvou a Loja atual em Excel ("Exportar Loja atual…")? Depois de zerar, ela não aparece mais para exportar.'))return;
    if(!confirm('Confirma? Isso vale para todo mundo na próxima vez que abrirem o app. (Dá para voltar em "Histórico / desfazer" se já houver versão publicada antes.)'))return;
    aviso('Zerando…');
    try{
      const r=await window.desktop.cloudCatalog('publicar',{base:publicado.versao,itens:[]});
      publicado={versao:r.versao,itens:[]};
      if(!rascunho||!rascunho.alterado){rascunho={base:r.versao,alterado:false,itens:[]};salvar()}else{rascunho.base=r.versao;salvar()}
      O.aplicar({versao:r.versao,itens:[]});if(typeof render==='function')render();if(typeof renderSources==='function')renderSources();
      aviso('Loja zerada (versão '+r.versao+'). '+(rascunho.itens.length?'Seu rascunho continua aqui, sem publicar.':'Importe a planilha quando quiser e publique.'));
    }catch(e){aviso(e&&/409|mudou desde/.test(msgErro(e))?'O catálogo publicado mudou em outro lugar. Clique em "Recarregar do servidor" e tente de novo.':'Não zerou: '+msgErro(e))}
    pintar();
  }
  async function historico(){
    let h;try{h=await window.desktop.cloudCatalog('historico')}catch(e){aviso(msgErro(e));return}
    const versoes=h?.versoes||[];
    if(!versoes.length){aviso('Ainda não há versões anteriores guardadas.');return}
    const lista=versoes.map(v=>'versão '+v.versao+' · '+v.total+' links · '+new Date(v.atualizado).toLocaleString('pt-BR')).join('\n');
    const escolha=prompt('Versões guardadas (as 10 últimas):\n\n'+lista+'\n\nDigite o número da versão para voltar a ela (vira a versão nova para todos):');
    const n=Number(String(escolha||'').trim());
    if(!n)return;
    if(!versoes.some(v=>v.versao===n)){aviso('Versão '+n+' não está na lista.');return}
    if(!confirm('Voltar o catálogo de todos para a versão '+n+'?'))return;
    try{const r=await window.desktop.cloudCatalog('desfazer',{versao:n});aviso('Catálogo voltou para o conteúdo da versão '+n+' (agora versão '+r.versao+').');await carregar(true);
      if(publicado.versao>0){O.aplicar(publicado);if(typeof render==='function')render()}}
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
  function grade(achados){
    const g=$('#admCapaGrade',capaDlg);g._achados=achados;
    g.innerHTML=achados.length?achados.map((c,i)=>'<button type="button" class="oc-card focusable" data-i="'+i+'"><img loading="lazy" src="'+esc(c.url)+'" alt=""><span>'+esc(c.rotulo)+'</span></button>').join(''):'<p class="item-count">Nada encontrado. Tente outro nome, uma fonte de capa ou a imagem do PC.</p>';
  }
  async function procurarCapa(){
    const it=capaItem,q=$('#admCapaBusca',capaDlg).value.trim()||it.nome;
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
    grade(achados);
    $('#admCapaMsg',capaDlg).textContent=achados.length?achados.length+' opções. Clique para usar.':'';
  }
  function usarCapa(url){capaItem.capa=url;marcar();pintar();$('#admCapaAtual',capaDlg).src=O.capaCompleta(url);$('#admCapaMsg',capaDlg).textContent='Capa escolhida (vale para todos depois de publicar).'}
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
      $('#admCapaTirar',capaDlg).onclick=()=>{capaItem.capa='';marcar();pintar();$('#admCapaAtual',capaDlg).removeAttribute('src');$('#admCapaMsg',capaDlg).textContent='Sem capa.'};
      $('#admCapaPc',capaDlg).onclick=async()=>{
        try{
          const f=await window.desktop.adminCapaArquivo();if(!f||f.canceled)return;
          $('#admCapaMsg',capaDlg).textContent='Enviando a imagem para o servidor…';
          const r=await window.desktop.cloudCatalog('capa',{tipo:f.tipo,dados:f.dados});
          usarCapa(r.url);
        }catch(e){$('#admCapaMsg',capaDlg).textContent=msgErro(e)}
      };
    }
    $('#admCapaTitulo',capaDlg).textContent='Capa: '+it.nome;
    $('#admCapaBusca',capaDlg).value=it.nome;$('#admCapaLink',capaDlg).value='';$('#admCapaMsg',capaDlg).textContent='';
    const atual=capaDe(it);if(atual)$('#admCapaAtual',capaDlg).src=atual;else $('#admCapaAtual',capaDlg).removeAttribute('src');
    grade([]);capaDlg.showModal();procurarCapa();
  }
  function editarFontesCapa(){
    const atual=fontesCapa().join('\n');
    const r=prompt('Fontes de capa (uma por linha). Use {codigo}, {nome} e {console}.\nEx.: https://example.com/capas/{codigo}.jpg',atual);
    if(r===null)return;
    const lista=r.split(/\r?\n|\s*;\s*/).map(s=>s.trim()).filter(s=>/^https:\/\/\S+$/i.test(s));
    localStorage.setItem(FONTES_KEY,JSON.stringify(lista));
    aviso(lista.length+' fontes de capa guardadas neste PC.');
  }
  // Procura capa para todos os sem capa (só nas fontes do dono e na base libretro das ROMs).
  async function capasAutomaticas(){
    const sem=rascunho.itens.filter(it=>!it.capa);
    if(!sem.length){aviso('Todos os links já têm capa.');return}
    if(!fontesCapa().length&&!sem.some(it=>it.loja==='roms')){aviso('Cadastre uma fonte de capa primeiro (botão "Fontes de capa").');return}
    let achou=0,n=0;
    for(const it of sem){
      n++;if(n%5===0)aviso('Procurando capas… '+n+' de '+sem.length+' ('+achou+' achadas)');
      for(const modelo of fontesCapa()){const url=urlDaFonte(modelo,it);try{if((await window.desktop.adminCapaTestar(url))?.ok){it.capa=url;achou++;break}}catch{}}
      if(!it.capa&&it.loja==='roms'&&window.desktop.ownerCandidates){
        try{const c=(await window.desktop.ownerCandidates({console:it.console,nome:it.nome,query:it.nome,pasta:'capa'})||[])[0];if(c&&/^https:\/\//.test(c.url)){it.capa=c.url;achou++}}catch{}
      }
    }
    marcar();pintar();aviso('Capas automáticas: '+achou+' de '+sem.length+' encontradas.');
  }

  // ---------------------------------------------------------------- janela
  function montar(){
    dlg=document.createElement('dialog');dlg.className='dialog oc-dialog adm-dialog';dlg.id='adminCatalogoDialog';
    dlg.innerHTML='<div class="oc-shell"><button type="button" class="dialog-close focusable" data-x aria-label="Fechar">×</button>'
      +'<h2>Administração do catálogo</h2><p id="admResumo" class="item-count"></p>'
      +'<div class="oc-bar adm-grupo"><b>Planilha</b><button type="button" class="pc-button focusable" id="admImportar">Importar planilha…</button>'
      +'<select id="admDestino" class="focusable" aria-label="Destino"><option value="">Tudo da planilha</option><option value="loja">Só Loja (PKG e Compactados)</option><option value="roms">Só ROMs</option></select>'
      +'<select id="admModo" class="focusable" aria-label="Como juntar"><option value="juntar">Juntar ao rascunho</option><option value="substituir">Trocar o rascunho</option></select>'
      +'<button type="button" class="ghost-button focusable" id="admExportar">Exportar rascunho…</button>'
      +'<button type="button" class="ghost-button focusable" id="admExportarLoja">Exportar Loja atual…</button>'
      +'<button type="button" class="ghost-button focusable" id="admTrazerLoja">Trazer Loja atual para o rascunho</button></div>'
      +'<div class="oc-bar adm-grupo"><b>Varredura</b><select id="admEscopo" class="focusable" aria-label="O que varrer"><option value="tudo">Todo o rascunho</option><option value="lista">Só a lista filtrada</option><option value="selecionados">Só os selecionados</option></select>'
      +'<label class="settings-check"><input type="checkbox" id="admSoIncompletos" class="focusable" checked> só os incompletos</label>'
      +'<button type="button" class="pc-button focusable" id="admVarrer">Varrer links</button><button type="button" class="danger-button focusable" id="admParar" hidden>Parar</button>'
      +'<b>Capas</b><button type="button" class="ghost-button focusable" id="admCapasAuto">Procurar capas que faltam</button><button type="button" class="ghost-button focusable" id="admFontesCapa">Fontes de capa…</button></div>'
      +'<div class="oc-bar adm-grupo"><b>Publicar</b><button type="button" class="primary-button focusable" id="admPublicar">Publicar para todos…</button>'
      +'<button type="button" class="ghost-button focusable" id="admHistorico">Histórico / desfazer…</button><button type="button" class="danger-button focusable" id="admZerar">Zerar a Loja para todos…</button><button type="button" class="ghost-button focusable" id="admRecarregar">Recarregar do servidor</button></div>'
      +'<div class="oc-bar"><div class="filter-chips" id="admLojas">'+LOJAS.map(([v,l],i)=>'<button type="button" class="chip'+(i?'':' active')+'" data-l="'+v+'">'+l+'</button>').join('')+'</div>'
      +'<select id="admConsole" class="focusable" aria-label="Console"></select>'
      +'<select id="admTipo" class="focusable" aria-label="Tipo"><option value="">Todos os tipos</option>'+TIPOS.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')+'</select>'
      +'<select id="admSituacao" class="focusable" aria-label="Situação">'+SITUACOES.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')+'</select>'
      +'<input id="admBusca" class="focusable" placeholder="Buscar por nome, arquivo ou código"></div>'
      +'<div class="oc-bar"><label class="settings-check"><input type="checkbox" id="admTodos" class="focusable"> selecionar a página</label>'
      +'<button type="button" class="danger-button focusable" id="admRemoverSel" disabled>Remover selecionados</button>'
      +'<select id="admTipoSel" class="focusable" aria-label="Mudar tipo dos selecionados"><option value="">Mudar tipo dos selecionados…</option>'+TIPOS.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')+'</select>'
      +'<span id="admPagina" class="item-count"></span></div>'
      +'<p id="admMsg" class="item-count" aria-live="polite"></p>'
      +'<div class="oc-lista adm-lista" id="admLista"></div>'
      +'<div class="oc-bar oc-pag"><button type="button" class="ghost-button focusable" id="admPrev">‹ Anterior</button><button type="button" class="ghost-button focusable" id="admNext">Próxima ›</button></div>'
      +'<p class="item-count oc-aviso">O rascunho fica só neste PC até você publicar. Publicar vale para todos os usuários do Lume (desktop agora; PS4 numa próxima versão).</p></div>';
    document.body.append(dlg);
    $('[data-x]',dlg).onclick=()=>dlg.close();
    $('#admImportar',dlg).onclick=importarPlanilha;
    $('#admExportar',dlg).onclick=exportarRascunho;
    $('#admExportarLoja',dlg).onclick=exportarLoja;
    $('#admTrazerLoja',dlg).onclick=trazerDaLoja;
    $('#admVarrer',dlg).onclick=()=>varrerLista(paraVarrer());
    $('#admParar',dlg).onclick=()=>{if(varrendo){varrendo.parar=true;window.desktop.adminVarrerParar().catch(()=>{})}};
    $('#admCapasAuto',dlg).onclick=capasAutomaticas;
    $('#admFontesCapa',dlg).onclick=editarFontesCapa;
    $('#admPublicar',dlg).onclick=publicar;
    $('#admHistorico',dlg).onclick=historico;
    $('#admZerar',dlg).onclick=zerar;
    $('#admRecarregar',dlg).onclick=()=>{if(!rascunho.alterado||confirm('Descartar o rascunho deste PC e carregar o que está publicado?'))carregar(true)};
    $('#admLojas',dlg).onclick=e=>{const b=e.target.closest('[data-l]');if(!b)return;filtro.loja=b.dataset.l;filtro.pagina=0;$$('#admLojas .chip',dlg).forEach(x=>x.classList.toggle('active',x===b));pintar()};
    $('#admConsole',dlg).onchange=e=>{filtro.console=e.target.value;filtro.pagina=0;pintar()};
    $('#admTipo',dlg).onchange=e=>{filtro.tipo=e.target.value;filtro.pagina=0;pintar()};
    $('#admSituacao',dlg).onchange=e=>{filtro.situacao=e.target.value;filtro.pagina=0;pintar()};
    let t=null;$('#admBusca',dlg).oninput=e=>{clearTimeout(t);t=setTimeout(()=>{filtro.q=e.target.value;filtro.pagina=0;pintar()},150)};
    $('#admPrev',dlg).onclick=()=>{filtro.pagina--;pintar()};$('#admNext',dlg).onclick=()=>{filtro.pagina++;pintar()};
    $('#admTodos',dlg).onchange=e=>{for(const row of $$('.adm-row',dlg)){if(e.target.checked)selecionados.add(row.dataset.id);else selecionados.delete(row.dataset.id)}pintar()};
    $('#admRemoverSel',dlg).onclick=()=>{
      if(!selecionados.size||!confirm('Tirar '+selecionados.size+' links do rascunho? (Só sai para todos depois de publicar.)'))return;
      rascunho.itens=rascunho.itens.filter(it=>!selecionados.has(it.id));selecionados.clear();$('#admTodos',dlg).checked=false;marcar();pintar();
    };
    $('#admTipoSel',dlg).onchange=e=>{const v=e.target.value;e.target.value='';if(!v||!selecionados.size)return;
      for(const it of rascunho.itens)if(selecionados.has(it.id)){it.tipo=v;it.certeza='alta';it.motivo='editado'}marcar();pintar()};
    const lista=$('#admLista',dlg);
    lista.onchange=e=>{
      const row=e.target.closest('.adm-row');if(!row)return;const it=rascunho.itens.find(x=>x.id===row.dataset.id);if(!it)return;
      if(e.target.classList.contains('adm-sel')){if(e.target.checked)selecionados.add(it.id);else selecionados.delete(it.id);$('#admPagina',dlg).textContent=$('#admPagina',dlg).textContent.replace(/ · \d+ selecionados$/,'')+(selecionados.size?' · '+selecionados.size+' selecionados':'');$('#admRemoverSel',dlg).disabled=!selecionados.size;return}
      if(e.target.classList.contains('adm-tipo')){it.tipo=e.target.value;it.certeza='alta';it.motivo='editado';marcar();pintar()}
      if(e.target.classList.contains('adm-loja')){it.loja=e.target.value;it.lojaDita=true;marcar();pintar()}
    };
    lista.onclick=async e=>{
      const b=e.target.closest('[data-a]');if(!b)return;const it=rascunho.itens.find(x=>x.id===b.closest('.adm-row').dataset.id);if(!it)return;
      if(b.dataset.a==='remover'){rascunho.itens=rascunho.itens.filter(x=>x!==it);selecionados.delete(it.id);marcar();pintar()}
      else if(b.dataset.a==='editar')editar(it);
      else if(b.dataset.a==='capa')abrirCapa(it);
      else if(b.dataset.a==='varrer')varrerLista([it]);
    };
  }
  async function abrir(){
    if(!window.lumeOwner?.enabled){if(typeof showToast==='function')showToast('A Administração do catálogo é só do modo dono.');return}
    if(!dlg)montar();
    dlg.showModal();
    if(!rascunho)await carregar(false);else pintar();
  }
  // Botão na barra da Loja (só aparece com o modo dono: classe owner-only).
  (function botao(){
    const barra=$('#lojaToolbar');if(!barra||$('#adminCatalogoAbrir'))return;
    const b=document.createElement('button');b.type='button';b.id='adminCatalogoAbrir';b.className='ghost-button focusable owner-only';b.textContent='Administração';
    b.onclick=abrir;barra.append(b);
  })();
  window.lumeAdminUi={abrir,carregar,aplicarVarredura,zerar,get rascunho(){return rascunho},get publicado(){return publicado}};
})();
