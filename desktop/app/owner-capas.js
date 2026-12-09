// 2.8.0 — MODO DONO: tela "Capas". Só existe com o arquivo owner.json na pasta de dados (userData).
// Lista tudo (biblioteca local, Loja › Jogos, PS4, Loja › ROMs, homebrew), mostra o estado de cada capa e permite
// buscar automático (em camadas), escolher à mão (grade da base, imagem do PC ou link) e gerar o pacote (desktop e PS4).
(function(){
  if(!window.desktop?.ownerStatus||!window.capasChave)return;
  const K=window.capasChave;
  const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const toast=m=>{if(typeof showToast==='function')showToast(m)};
  const PAGE=100;
  const ORIGENS=[['todos','Todos'],['biblioteca','Biblioteca'],['loja-jogos','Loja › Jogos'],['ps4','PS4'],['loja-roms','Loja › ROMs'],['hb','Homebrew']];
  const ESTADOS=[['todos','Todos os estados'],['sem','Sem capa'],['com','Com capa'],['manual','Manual'],['gerada','Gerada']];
  let owner=false,all=[],byKey=new Map(),states={},filtro={origem:'todos',estado:'todos',q:'',page:0},dlg=null,pickDlg=null,progress={running:false};

  const estadoOf=k=>{const e=states[k];if(!e)return 'sem';if(e.estado==='gerada')return 'gerada';if(e.manual)return 'manual';return 'com'};
  const labelEstado={sem:'sem capa',com:'com capa',manual:'manual',gerada:'gerada'};

  // ---------------------------------------------------------------- junta os itens
  async function gather(){
    const map=new Map();
    const add=it=>{if(!it.chave)return;const cur=map.get(it.chave);if(cur){cur.origens.add(it.origem);for(const n of it.names||[])if(!cur.names.includes(n))cur.names.push(n);return}it.origens=new Set([it.origem]);map.set(it.chave,it)};
    const catalog=(typeof state!=='undefined'&&Array.isArray(state.items))?state.items:[];
    for(const item of catalog){
      const d=window.lumeLoja?.describe(item);if(!d||!d.specKey)continue;
      const fileBase=d.file?.name?d.file.name.replace(/\.[A-Za-z0-9]{1,5}$/,''):'';
      const origem=d.tipoKey==='rom'?'loja-roms':d.tipoKey==='hb'?'hb':(/^CUSA\d{5}$/.test(d.serial)?'ps4':'loja-jogos');
      add({chave:d.specKey,nome:d.name,console:d.consoleId,tipo:d.tipoKey,serial:d.serial,names:[item.title,fileBase].filter(Boolean),origem});
    }
    try{
      const lib=await window.desktop.retroLibrary();
      for(const g of (lib?.games||[])){
        const nome=g.console==='arcade'?(g.fullTitle||g.base):g.base;const chave=K.rom(g.console,nome);if(!chave)continue;
        add({chave,nome,console:g.console,tipo:'rom',serial:'',names:[g.base,g.fullTitle].filter(Boolean),origem:'biblioteca'});
      }
    }catch{}
    all=[...map.values()].sort((a,b)=>String(a.nome).localeCompare(String(b.nome),'pt-BR',{sensitivity:'base',numeric:true}));
    byKey=map;
  }
  async function loadStates(){
    states={};const keys=all.map(i=>i.chave);
    for(let i=0;i<keys.length;i+=4000){try{Object.assign(states,await window.desktop.ownerState(keys.slice(i,i+4000))||{})}catch{}}
  }
  // 2.9.10: endereço da capa de cada item do catálogo, com a chave do item quando a Loja tem o card dele
  function capasDoCatalogo(){
    const out=[],O=window.lumeCatalogoOficial;
    for(const item of state.items){
      const d=window.lumeLoja?.describe(item);if(!/^https:/i.test(item.cover||''))continue;
      out.push({url:item.cover,chave:d?.specKey||'',nome:d?.name,console:d?.consoleId,tipo:d?.tipoKey});
    }
    // versões juntadas num card só: o PS4 e o Bartop recebem cada uma com a própria capa
    for(const it of O?.ultimo?.itens||[]){const url=O.capaCompleta(it.capa);if(/^https:/i.test(url))out.push({url})}
    return out;
  }
  const payload=it=>({chave:it.chave,nome:it.nome,console:it.console,tipo:it.tipo==='hb'?'hb':it.tipo,serial:it.serial,names:it.names});

  // ---------------------------------------------------------------- lista
  function visible(){
    const q=K.normName(filtro.q)||filtro.q.trim().toLowerCase();
    return all.filter(it=>{
      if(filtro.origem!=='todos'&&!it.origens.has(filtro.origem))return false;
      if(filtro.estado!=='todos'&&estadoOf(it.chave)!==filtro.estado)return false;
      if(q&&!(K.normName(it.nome).includes(q)||String(it.nome).toLowerCase().includes(q)||it.chave.toLowerCase().includes(q)))return false;
      return true;
    });
  }
  function counts(){
    const c={sem:0,com:0,manual:0,gerada:0};for(const it of all)c[estadoOf(it.chave)]++;return c;
  }
  function paint(){
    if(!dlg)return;
    const list=visible(),pages=Math.max(1,Math.ceil(list.length/PAGE));filtro.page=Math.min(filtro.page,pages-1);
    const slice=list.slice(filtro.page*PAGE,filtro.page*PAGE+PAGE),c=counts();
    $('#ocResumo',dlg).textContent=all.length.toLocaleString('pt-BR')+' itens · com capa '+c.com+' · manual '+c.manual+' · geradas '+c.gerada+' · sem capa '+c.sem+(progress.running?' · buscando '+progress.done+' de '+progress.total+'…':'');
    $('#ocPagina',dlg).textContent='Página '+(filtro.page+1)+' de '+pages+' · '+list.length.toLocaleString('pt-BR')+' itens';
    $('#ocPrev',dlg).disabled=filtro.page<=0;$('#ocNext',dlg).disabled=filtro.page>=pages-1;
    $('#ocAutoAll',dlg).hidden=progress.running;$('#ocStop',dlg).hidden=!progress.running;
    $('#ocLista',dlg).innerHTML=slice.map(it=>{
      const e=states[it.chave],st=estadoOf(it.chave);
      return '<div class="oc-row" data-k="'+esc(it.chave)+'">'
        +(e?.url?'<img class="oc-thumb" loading="lazy" decoding="async" alt="" src="'+esc(e.url)+'">':'<span class="oc-thumb oc-thumb-vazio">'+(st==='gerada'?'gerada':'—')+'</span>')
        +'<div class="oc-name"><b>'+esc(it.nome)+'</b><small>'+esc([it.console||'sem console',it.tipo==='hb'?'homebrew':it.tipo,[...it.origens].join(', ')].join(' · '))+' · '+esc(it.chave)+(e?.origem?' · '+esc(e.origem):'')+'</small></div>'
        +'<span class="oc-badge oc-'+st+'">'+labelEstado[st]+'</span>'
        +'<button type="button" class="ghost-button focusable" data-a="auto"'+(e?.manual?' disabled title="Escolha manual: a busca automática não sobrescreve"':'')+'>Buscar</button>'
        +'<button type="button" class="ghost-button focusable" data-a="pick">Escolher…</button></div>';
    }).join('')||'<p class="item-count">Nenhum item neste filtro.</p>';
  }
  function setEntry(entry){if(entry){states[entry.chave]=entry}}

  // ---------------------------------------------------------------- ações
  async function autoOne(it){
    await window.desktop.ownerAuto([payload(it)],{force:true});
    Object.assign(states,await window.desktop.ownerState([it.chave])||{});
    window.lumeLoja?.reloadPack();paint();
  }
  async function autoAll(){
    const list=all.filter(it=>estadoOf(it.chave)==='sem').map(payload);
    if(!list.length){toast('Nenhum item sem capa.');return}
    progress={running:true,done:0,total:list.length};paint();
    await window.desktop.ownerAuto(list,{});
    await window.desktop.ownerCapasCatalogo(capasDoCatalogo());
    progress={running:false};await loadStates();window.lumeLoja?.reloadPack();paint();
  }
  async function exportar(alvo){
    const btn=$('#ocExp'+(alvo==='ps4'?'Ps4':'Desktop'),dlg);btn.disabled=true;
    try{
      const r=await window.desktop.ownerExport(alvo);
      $('#ocMsg',dlg).textContent=(alvo==='ps4'?'Pacote do PS4':'Pacote do desktop')+' gerado: '+r.capas+' capas, '+r.imagens+' imagens, '+r.gerados+' geradas'+(r.colisoes?' · '+r.colisoes+' colisões de hash':'')+' → '+r.saida;
      toast('Pacote gerado.');
    }catch(error){$('#ocMsg',dlg).textContent='Erro: '+String(error.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'')}
    finally{btn.disabled=false}
  }

  // ---------------------------------------------------------------- escolher à mão
  let pickItem=null,pickPasta='capa';
  async function pickSearch(){
    const grid=$('#ocGrade',pickDlg);grid.innerHTML='<p class="item-count">Buscando…</p>';
    let found=[];try{found=await window.desktop.ownerCandidates({console:pickItem.console,nome:pickItem.nome,query:$('#ocQuery',pickDlg).value,pasta:pickPasta})||[]}catch{}
    grid.innerHTML=found.length?found.map((c,i)=>'<button type="button" class="oc-card focusable" data-i="'+i+'"><img loading="lazy" alt="" src="'+esc(capaLocal(c.url))+'"><span>'+esc(c.name)+'</span></button>').join(''):'<p class="item-count">Nada parecido nesta base'+(pickItem.console?'':' (este item não tem console de base de capas)')+'. Use uma imagem do PC ou um link.</p>';
    grid._found=found;
  }
  // A escolha vale para os cards desse item em todos os aparelhos da conta (antes ficava só no banco deste PC).
  const cardsDa=chave=>state.items.filter(item=>window.lumeLoja?.describe(item).specKey===chave);
  async function naConta(chave,origem){
    const cards=cardsDa(chave);if(!cards.length)return;
    if(origem)await lumeAcervo.escolherCapa(cards,origem);else await lumeAcervo.porCapa(cards,'');
    if(typeof render==='function')render();
  }
  // capa desenhada pelo app → imagem, para o PS4 e o Bartop mostrarem a mesma
  async function desenhada(item){
    const i=new Image();i.src=retroCover(item.nome,item.serial||'',0);await i.decode();
    const c=document.createElement('canvas');c.width=480;c.height=640;c.getContext('2d').drawImage(i,0,0,480,640);
    return new Uint8Array(await (await new Promise(ok=>c.toBlob(ok,'image/jpeg',.9))).arrayBuffer());
  }
  // escolhas feitas à mão antes de a conta guardar capas: vão uma vez
  const LEVADAS='lume-capas-dono-na-conta';
  async function levarEscolhas(){
    if(localStorage.getItem(LEVADAS)==='1'||!window.lumeLoja||!state.items.length)return;
    const porChave=new Map();for(const item of state.items){const k=window.lumeLoja.describe(item).specKey;if(k&&!lumeAcervo.conta.capas.has(item.id)){if(!porChave.has(k))porChave.set(k,[]);porChave.get(k).push(item)}}
    const keys=[...porChave.keys()];let falhou=false;
    for(let i=0;i<keys.length;i+=4000)for(const [k,e] of Object.entries(await window.desktop.ownerState(keys.slice(i,i+4000))||{}))
      if(e.manual&&e.id)try{if(!await lumeAcervo.escolherCapa(porChave.get(k),{chave:k}))falhou=true}catch{falhou=true}
    if(!falhou)localStorage.setItem(LEVADAS,'1');
    if(typeof render==='function')render();
  }
  async function afterPick(entry,origem={chave:entry.chave}){
    setEntry(entry);await naConta(entry.chave,origem);window.lumeLoja?.reloadPack();paint();pickDlg.close();
  }
  function openPick(it){
    pickItem=it;pickPasta='capa';
    if(!pickDlg){
      pickDlg=document.createElement('dialog');pickDlg.className='dialog oc-dialog oc-pick';pickDlg.id='ownerPickDialog';
      pickDlg.innerHTML='<div class="oc-shell"><button type="button" class="dialog-close focusable" data-x aria-label="Fechar">×</button><h2 id="ocPickTitulo"></h2>'
        +'<div class="oc-bar"><input id="ocQuery" class="focusable" placeholder="Buscar na base de capas"><button type="button" class="ghost-button focusable" id="ocBuscar">Buscar</button>'
        +'<div class="filter-chips" id="ocTipos"><button type="button" class="chip active" data-p="capa">Capa</button><button type="button" class="chip" data-p="titulo">Título</button><button type="button" class="chip" data-p="tela">Tela</button></div></div>'
        +'<div class="oc-grade" id="ocGrade"></div>'
        +'<div class="oc-bar"><button type="button" class="ghost-button focusable" id="ocPc">Imagem do PC…</button><input id="ocLink" class="focusable" placeholder="ou cole um link https:// de imagem"><button type="button" class="ghost-button focusable" id="ocUsarLink">Usar link</button></div>'
        +'<div class="oc-bar"><button type="button" class="ghost-button focusable" id="ocGerar">Usar capa gerada</button><button type="button" class="danger-button focusable" id="ocRemover">Remover escolha</button><span id="ocPickMsg" class="item-count"></span></div></div>';
      document.body.append(pickDlg);
      $('[data-x]',pickDlg).onclick=()=>pickDlg.close();
      $('#ocBuscar',pickDlg).onclick=pickSearch;
      $('#ocQuery',pickDlg).onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();pickSearch()}};
      $('#ocTipos',pickDlg).onclick=e=>{const b=e.target.closest('[data-p]');if(!b)return;pickPasta=b.dataset.p;$$('#ocTipos .chip',pickDlg).forEach(x=>x.classList.toggle('active',x===b));pickSearch()};
      $('#ocGrade',pickDlg).onclick=async e=>{
        const b=e.target.closest('.oc-card');if(!b)return;const c=$('#ocGrade',pickDlg)._found[Number(b.dataset.i)];if(!c)return;
        $('#ocPickMsg',pickDlg).textContent='Baixando…';
        try{await afterPick(await window.desktop.ownerPick(pickItem.chave,payload(pickItem),{tipo:'libretro',repo:c.repo,pasta:c.pasta,name:c.name}))}
        catch(error){$('#ocPickMsg',pickDlg).textContent=String(error.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'')}
      };
      $('#ocPc',pickDlg).onclick=async()=>{
        const p=await window.desktop.ownerPickFile().catch(()=>'');if(!p)return;
        try{await afterPick(await window.desktop.ownerPick(pickItem.chave,payload(pickItem),{tipo:'arquivo',path:p}))}
        catch(error){$('#ocPickMsg',pickDlg).textContent=String(error.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'')}
      };
      $('#ocUsarLink',pickDlg).onclick=async()=>{
        try{await afterPick(await window.desktop.ownerPick(pickItem.chave,payload(pickItem),{tipo:'url',url:$('#ocLink',pickDlg).value}))}
        catch(error){$('#ocPickMsg',pickDlg).textContent=String(error.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'')}
      };
      $('#ocGerar',pickDlg).onclick=async()=>{const it=pickItem;await afterPick(await window.desktop.ownerGenerate(it.chave,payload(it)),{dados:await desenhada(it)})};
      $('#ocRemover',pickDlg).onclick=async()=>{await window.desktop.ownerClear(pickItem.chave);delete states[pickItem.chave];await naConta(pickItem.chave,null);window.lumeLoja?.reloadPack();paint();pickDlg.close()};
    }
    $('#ocPickTitulo',pickDlg).textContent='Escolher capa: '+it.nome;
    $('#ocQuery',pickDlg).value=it.nome;$('#ocLink',pickDlg).value='';$('#ocPickMsg',pickDlg).textContent=states[it.chave]?.manual?'Escolha manual atual: '+(states[it.chave].fonte||''):'';
    $$('#ocTipos .chip',pickDlg).forEach(x=>x.classList.toggle('active',x.dataset.p==='capa'));
    pickDlg.showModal();pickSearch();
  }

  // ---------------------------------------------------------------- tela principal
  function build(){
    dlg=document.createElement('dialog');dlg.className='dialog oc-dialog';dlg.id='ownerCapasDialog';
    dlg.innerHTML='<div class="oc-shell"><button type="button" class="dialog-close focusable" data-x aria-label="Fechar">×</button>'
      +'<h2>Capas (modo dono)</h2><p id="ocResumo" class="item-count"></p>'
      +'<div class="oc-bar"><div class="filter-chips" id="ocOrigens">'+ORIGENS.map(([v,l],i)=>'<button type="button" class="chip'+(i?'':' active')+'" data-o="'+v+'">'+l+'</button>').join('')+'</div>'
      +'<select id="ocEstado" class="focusable">'+ESTADOS.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('')+'</select>'
      +'<input id="ocBusca" class="focusable" placeholder="Filtrar por nome ou chave"></div>'
      +'<div class="oc-bar"><button type="button" class="pc-button focusable" id="ocAutoAll">Buscar automático (todos sem capa)</button><button type="button" class="danger-button focusable" id="ocStop" hidden>Parar</button>'
      +'<button type="button" class="ps4-button focusable" id="ocExpDesktop">Gerar pacote do desktop</button><button type="button" class="ps4-button focusable" id="ocExpPs4">Gerar pacote do PS4</button>'
      +'<button type="button" class="ghost-button focusable" id="ocPasta">Abrir pasta do banco</button></div>'
      +'<p id="ocMsg" class="item-count"></p>'
      +'<div class="oc-lista" id="ocLista"></div>'
      +'<div class="oc-bar oc-pag"><button type="button" class="ghost-button focusable" id="ocPrev">‹ Anterior</button><span id="ocPagina" class="item-count"></span><button type="button" class="ghost-button focusable" id="ocNext">Próxima ›</button></div>'
      +'<p class="item-count oc-aviso">As capas pertencem aos donos dos jogos. O pacote inclui CREDITOS.txt com as origens. A escolha manual nunca é sobrescrita pela busca automática.</p></div>';
    document.body.append(dlg);
    $('[data-x]',dlg).onclick=()=>dlg.close();
    $('#ocOrigens',dlg).onclick=e=>{const b=e.target.closest('[data-o]');if(!b)return;filtro.origem=b.dataset.o;filtro.page=0;$$('#ocOrigens .chip',dlg).forEach(x=>x.classList.toggle('active',x===b));paint()};
    $('#ocEstado',dlg).onchange=e=>{filtro.estado=e.target.value;filtro.page=0;paint()};
    let t=null;$('#ocBusca',dlg).oninput=e=>{clearTimeout(t);t=setTimeout(()=>{filtro.q=e.target.value;filtro.page=0;paint()},150)};
    $('#ocPrev',dlg).onclick=()=>{filtro.page--;paint()};$('#ocNext',dlg).onclick=()=>{filtro.page++;paint()};
    $('#ocAutoAll',dlg).onclick=autoAll;$('#ocStop',dlg).onclick=()=>window.desktop.ownerAutoCancel();
    $('#ocExpDesktop',dlg).onclick=()=>exportar('desktop');$('#ocExpPs4',dlg).onclick=()=>exportar('ps4');
    $('#ocPasta',dlg).onclick=()=>window.desktop.ownerOpenFolder();
    $('#ocLista',dlg).onclick=async e=>{
      const b=e.target.closest('[data-a]');if(!b||b.disabled)return;const it=byKey.get(b.closest('.oc-row').dataset.k);if(!it)return;
      if(b.dataset.a==='pick')openPick(it);
      else{b.disabled=true;b.textContent='…';try{await autoOne(it)}catch{}}
    };
  }
  window.desktop.onOwnerProgress?.(p=>{progress=p.running?p:{running:false};paint()});
  window.desktop.onOwnerFound?.(e=>{setEntry(e);if(dlg?.open)paintSoon()});
  let soon=null;const paintSoon=()=>{clearTimeout(soon);soon=setTimeout(paint,250)};

  window.lumeOwner={
    get enabled(){return owner},
    async open(estado){
      if(!owner)return;
      if(!dlg)build();
      if(estado){filtro.estado=estado;filtro.page=0;$('#ocEstado',dlg).value=estado}
      dlg.showModal();$('#ocResumo',dlg).textContent='Lendo a biblioteca e a Loja…';
      await gather();await loadStates();paint();
    },
    gather,loadStates,get items(){return all},get states(){return states}
  };
  // 2.9.0: o dono é a conta administradora (lembrada neste PC); sem ela os controles de busca somem
  async function refresh(){
    let on=false;try{on=Boolean((await window.desktop.ownerStatus())?.owner)}catch{}
    const changed=on!==owner;owner=on;
    document.body.classList.toggle('owner-on',owner);
    window.lumeCapasTexto?.(owner);
    if(changed){window.lumeLoja?.ownerChanged?.();if(owner){setTimeout(()=>levarEscolhas().catch(()=>{}),9000);window.lumeAdminUi?.migrar?.().catch(()=>{})}}
    else if(!owner)window.lumeLoja?.reloadPack?.();
  }
  window.lumeOwner.refresh=refresh;

  // 2.9.4: workflow "Capas - atualizar pacote" (main.js --gerar-capas-ci). Espera as fontes padrão sincronizarem,
  // junta os itens com as MESMAS chaves da Loja (describe → specKey) e busca o que falta no banco do dono.
  window.lumeCapasCi=async function({refazerGeradas=false}={}){
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const inicio=Date.now(),LIMITE=20*60*1000;
    // espera: nenhuma sincronização rodando e nenhuma fonte padrão ainda não consultada (as que falharem não travam:
    // depois de 2 min sem sincronização rodando, segue com o que tiver)
    // conta por relógio (janela escondida pode atrasar timers)
    let livreDesde=0;
    while(Date.now()-inicio<LIMITE){
      const e=typeof window.lumeFontesEstado==='function'?window.lumeFontesEstado():{ocupado:false,pendentes:0};
      // as fontes são registradas depois que a página carrega: só considera pronto com fontes registradas
      if(e.registradas>0&&!e.ocupado&&e.pendentes===0)break;
      if(e.ocupado)livreDesde=0;else if(!livreDesde)livreDesde=Date.now();
      if(livreDesde&&Date.now()-livreDesde>2*60*1000)break;
      await sleep(1000);
    }
    await gather();
    const lista=all.map(payload);
    if(!lista.length)return {ok:false,erro:'nenhum item da Loja (as fontes não carregaram)'};
    const r=await window.desktop.ownerAuto(lista,{force:Boolean(refazerGeradas)});
    const catalogo=r.canceled?null:await window.desktop.ownerCapasCatalogo(capasDoCatalogo());
    return {ok:true,itens:lista.length,...r,catalogo};
  };
  (function markOwnerOnly(){
    const intro=$$('#settingsDialog p.dialog-intro').find(p=>/^As capas vêm da/.test(p.textContent.trim()));
    for(const node of [$('#gamesKey')?.closest('label'),intro,$('#coverStats'),$('#bulkMetadata'),$('#settingsStatus')])node?.classList.add('owner-only');
  })();
  refresh();
})();
