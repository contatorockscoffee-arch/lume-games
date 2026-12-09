// 2.8.0: o pacote de capas (ou o banco do dono) vem primeiro; com pacote e sem modo dono não há busca de capa.
// 2.7.0 — Loja: capas que faltam (cache no PC, em segundo plano), ficha técnica no painel do jogo e
// descrição curta em português (Wikipédia, buscada pelo loja-info.js em segundo plano).
(function(){
  if(!window.desktop?.lojaCoversKnown)return;
  const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
  const items=()=>(typeof state!=='undefined'&&Array.isArray(state.items))?state.items:[];

  // ---------------------------------------------------------------- nomes
  const ROMAN={ii:'2',iii:'3',iv:'4',v:'5',vi:'6',vii:'7',viii:'8',ix:'9',x:'10'};
  const EXT=/\.(?:zip|7z|rar|pkg|iso|bin|cue|chd|cso|pbp|nes|fds|sfc|smc|z64|n64|v64|gb|gbc|gba|nds|3ds|cia|sms|gg|md|gen|smd|32x|pce|a26|a52|a78|lnx|ws|wsc|ngp|ngc|gdi|cdi|wbfs|rvz|gcm|xci|nsp|wud|wux)$/i;
  const stripTags=n=>String(n||'').replace(/\s*[([][^)\]]*[)\]]/g,'').trim();
  function cleanName(raw){
    let s=String(raw||'').replace(/(?:\.part\d+\.rar|\.(?:zip|7z)\.\d+)$/i,'').replace(EXT,'');
    s=stripTags(s).replace(/_/g,' ').replace(/\s+-\s*$/,'').replace(/\s{2,}/g,' ').trim();
    return s||String(raw||'').trim();
  }
  const loose=n=>{
    let s=stripTags(n).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/&/g,' and ');
    s=s.replace(/,\s*the\b/g,' ').replace(/^the\s+/,'');
    return s.split(/[^a-z0-9]+/).filter(Boolean).map(w=>ROMAN[w]||w).filter(w=>w!=='the').join('');
  };
  const platformInfo=item=>{try{return (typeof platformOf==='function'?platformOf(item):catalogPlatforms.classify(item))||{}}catch{return {}}};
  const primaryFile=item=>{const f=item.files||[];return f.find(x=>x.source==='original'&&x.size)||f[0]||null};
  const described=new WeakMap();
  function describe(item){
    const hit=described.get(item);
    if(hit&&hit.title===item.title&&hit.serial0===item.serial)return hit.value;
    const value=describeNow(item);
    described.set(item,{title:item.title,serial0:item.serial,value});
    return value;
  }
  function describeNow(item){
    const info=platformInfo(item),kind=info.kind||'game';
    const loja=kind==='rom'?'rom':['game','dlc','update','demo'].includes(kind)?'jogo':'';
    const platform=(info.platforms||[])[0]||'';
    const file=primaryFile(item);
    const name=cleanName(item.title);
    const serial=String(item.serial||'').toUpperCase();
    const coverKey=/^CUSA\d{5}$/.test(serial)?'ps4:'+serial:(platform&&platform!=='unknown'&&loose(name)?platform+':'+loose(name):'');
    const infoKey=loja&&platform&&platform!=='unknown'&&loose(name)?platform+':'+loose(name):'';
    // 2.8.0: chave do pacote de capas (a mesma do PS4; ver FORMATO-PACOTE-CAPAS.md)
    const K=window.capasChave;
    const tipoKey=kind==='rom'?'rom':(['homebrew','emulator','app','theme'].includes(kind)?'hb':(loja?'jogo':''));
    const consoleId=K?K.consoleOf(platform):'';
    const specKey=K&&tipoKey?K.keyFor({tipo:tipoKey,plataforma:platform,console:consoleId,nome:name,serial,id:item.title}):'';
    return {kind,loja,platform,name,serial,file,coverKey,infoKey,specKey,tipoKey,consoleId};
  }

  // ---------------------------------------------------------------- ficha técnica
  const REGIONS=[[/\bUSA\b|\bUS\b|\bNTSC-U\b/i,'EUA'],[/\bEurope\b|\bEUR?\b|\bPAL\b/i,'Europa'],[/\bJapan\b|\bJPN?\b|\bJAP\b|\bNTSC-J\b/i,'Japão'],
    [/\bBrazil\b|\bBRA?\b/i,'Brasil'],[/\bWorld\b/i,'Mundial'],[/\bAsia\b/i,'Ásia'],[/\bKorea\b|\bKOR\b/i,'Coreia'],[/\bChina\b|\bCHN\b/i,'China'],
    [/\bGermany\b/i,'Alemanha'],[/\bFrance\b/i,'França'],[/\bSpain\b/i,'Espanha'],[/\bItaly\b/i,'Itália'],[/\bAustralia\b/i,'Austrália']];
  // itens sem arquivos listados às vezes trazem "Size: 33.42 GB" na descrição do catálogo
  function sizeFromText(item){const m=String(item.description||'').match(/(?:^|\b)size\s*:\s*([\d.,]+)\s*(KB|MB|GB|TB)\b/i);return m?m[1].replace('.',',')+' '+m[2].toUpperCase():''}
  function ficha(item){
    const d=describe(item);
    const fileName=d.file?.name||'';
    const tags=[...String(item.title||'').matchAll(/[([]([^)\]]+)[)\]]/g),...fileName.matchAll(/[([]([^)\]]+)[)\]]/g)].map(m=>m[1]);
    const tagText=tags.join(' | ');
    let version='';
    if(item.version)version=/^v/i.test(item.version)?item.version:'v'+item.version;
    else{const rev=tagText.match(/\bRev\s*([\w.]+)/i);const v=tagText.match(/\bv\s?(\d+(?:\.\d+)+[a-z]?)\b/i)||String(item.title||'').match(/\bv(\d+(?:\.\d+)+)\b/i);
      version=rev?'Rev '+rev[1]:v?'v'+v[1]:''}
    let region='';
    const regionSource=[item.region,tagText].filter(Boolean).join(' | ');
    const found=[];for(const [re,label] of REGIONS)if(re.test(regionSource)&&!found.includes(label))found.push(label);
    region=found.slice(0,3).join(', ');
    const disc=tagText.match(/\bDis[ck]\s*(\d+)(?:\s*(?:of|de)\s*(\d+))?/i);
    const labels=(typeof catalogPlatforms!=='undefined'&&catalogPlatforms.labels)||{};
    const rows=[
      ['Console',d.platform&&d.platform!=='unknown'?labels[d.platform]||d.platform.toUpperCase():''],
      ['Versão',version],['Região',region],
      ['Disco',disc?'Disco '+disc[1]+(disc[2]?' de '+disc[2]:''):''],
      ['Tamanho',item.totalSize?formatBytes(item.totalSize):sizeFromText(item)],
      ['Firmware mínimo',item.minFirmware||''],['Lançamento',item.release||''],
      ['Código',d.serial]
    ].filter(r=>r[1]);
    return {...d,rows,fileName};
  }

  // ---------------------------------------------------------------- descrições (lidas do arquivo do script)
  let infoMap={},infoProgress={running:false},infoStats={prontas:0,traduzir:0};
  async function loadInfo(){try{infoMap=await window.desktop.lojaInfoRead()||{};infoStats=await window.desktop.lojaInfoStats()||infoStats}catch{infoMap={}}}

  // ---------------------------------------------------------------- pacote de capas / banco do dono
  let packMap=new Map(),packState={ativo:false,dono:false,total:0};
  const isOwner=()=>Boolean(window.lumeOwner?.enabled);
  const usePacote=()=>!isOwner();                                // 2.9.0: quem não é dono só usa o pacote: nada é buscado
  // 2.9.10: a busca automática do dono espera o pacote e só procura item novo, que o pacote ainda não conhece. Antes ela baixava de
  // novo, a cada abertura, capas que já vinham no app. Os itens "gerada" o workflow das capas já procurou nas mesmas fontes.
  let abriu,packPronto=new Promise(ok=>{abriu=ok});                // até a primeira leitura, quem espera fica esperando
  const reloadPack=()=>packPronto=lerPacote();
  // a lista de jogos pode chegar depois da leitura: "lidas" são as chaves já conferidas no pacote, e sem conferir não há busca
  let lidas=new Set(),leitura=0;
  const semLer=d=>Boolean(window.desktop.capasLookup&&d.specKey&&!lidas.has(d.specKey));
  async function pacoteEmDia(){
    await packPronto;
    for(let i=0;i<5&&items().some(x=>semLer(describe(x)));i++)await reloadPack();
  }
  async function lerPacote(){
    const vez=++leitura;
    try{packState=await window.desktop.capasPacoteEstado()||packState}catch{}
    if(!window.desktop.capasLookup)return;
    const keys=[...new Set(items().map(i=>describe(i).specKey).filter(Boolean))];
    const next=new Map(),ok=new Set();
    for(let i=0;i<keys.length;i+=2000){
      try{const part=await window.desktop.capasLookup(keys.slice(i,i+2000));for(const [k,v] of Object.entries(part||{}))next.set(k,v);for(const k of keys.slice(i,i+2000))ok.add(k)}catch{}
    }
    if(vez!==leitura)return packPronto;                            // começou outra leitura, mais nova: vale a dela
    packMap=next;lidas=ok;
    if(typeof render==='function')render();
    paintSettings();
  }

  // ---------------------------------------------------------------- capas
  let known=new Map();
  const isMissing=item=>!item.cover||String(item.cover).startsWith('data:')||item.coverBroken;
  const previous=typeof ensureCover==='function'?ensureCover:null;
  // a capa do cache local entra quando o item está sem capa ou com capa quebrada
  ensureCover=function(image,item){
    if(!image||!item)return;
    const pk=packMap.size?packMap.get(describe(item).specKey):'';
    if(pk&&pk!=='gerada'){
      image.addEventListener('error',()=>{packMap.delete(describe(item).specKey);previous?.(image,{...item,cover:''})},{once:true});
      if(image.getAttribute('src')!==pk)image.src=pk;
      image.dataset.lojaCover='1';
      return;
    }
    if(pk==='gerada'){previous?.(image,{...item,cover:''});return}                 // item gerado: o app desenha a capa
    const local=isMissing(item)?known.get(describe(item).coverKey):'';
    if(local){
      image.addEventListener('error',()=>{known.delete(describe(item).coverKey);previous?.(image,{...item,cover:''})},{once:true});
      if(image.getAttribute('src')!==local)image.src=local;
      image.dataset.lojaCover='1';
      return;
    }
    previous?.(image,item);
    // capa do catálogo que falhar depois: tenta o cache (se já existir) antes da capa provisória
    image.addEventListener('error',()=>{const url=known.get(describe(item).coverKey);if(url){image.src=url;image.dataset.lojaCover='1'}},{once:true});
  };
  function paintKey(key,url){
    const grid=document.getElementById('grid');if(!grid)return;
    const byId=new Map(items().map(i=>[i.id,i]));
    for(const card of $$('.media-card',grid)){
      const item=byId.get(card.dataset.id);if(!item||describe(item).coverKey!==key||!isMissing(item))continue;
      const img=$('.card-cover',card);if(img){img.src=url;img.dataset.lojaCover='1'}
    }
    const dlg=document.getElementById('detailsDialog');
    if(dlg?.open&&typeof state!=='undefined'){const item=items().find(i=>i.id===state.selected);if(item&&describe(item).coverKey===key&&isMissing(item)){const c=$('.details-cover',dlg);if(c)c.src=url}}
  }
  window.desktop.onLojaCoverFound?.(({key,url})=>{known.set(key,url);paintKey(key,url)});
  let progress={running:false};
  let validation={running:false,done:0,total:0,ok:0,fail:0,pending:0};
  window.desktop.onCatalogValidationProgress?.(p=>{validation=p;paintSettings()});
  window.desktop.onLojaCoversProgress?.(p=>{progress=p;paintSettings()});

  function missingList(force){
    const out=[],seen=new Set();
    for(const item of items()){
      if(!isMissing(item))continue;
      const d=describe(item);
      if(!d.loja||!d.coverKey||known.has(d.coverKey)||seen.has(d.coverKey))continue;
      if(semLer(d))continue;
      const pk=packMap.get(d.specKey);if(pk&&(pk!=='gerada'||!force))continue;
      seen.add(d.coverKey);
      const fileBase=d.file?.name?d.file.name.replace(/(?:\.part\d+\.rar|\.(?:zip|7z)\.\d+)$/i,'').replace(EXT,''):'';
      out.push({key:d.coverKey,serial:d.serial,platform:d.platform,kind:d.loja==='rom'?'rom':'game',names:[item.title,fileBase,d.name].filter(Boolean),label:d.name});
    }
    return out;
  }
  async function fillCovers(force=false){
    if(usePacote())return {total:0,pacote:true};
    await pacoteEmDia();
    const list=missingList(force);
    if(!list.length&&!force){paintSettings();return {total:0}}
    try{return await window.desktop.lojaCoversFill(list,{force})}catch{return {total:0}}
  }

  // itens da Loja (jogos e ROMs) que ainda não têm descrição: só o nome limpo e o console vão para a Wikipédia
  function infoList(){
    const map=new Map();
    const labels=(typeof catalogPlatforms!=='undefined'&&catalogPlatforms.labels)||{};
    for(const item of items()){
      const d=describe(item);if(!d.infoKey||infoMap[d.infoKey]?.descricao||map.has(d.infoKey))continue;
      map.set(d.infoKey,{chave:d.infoKey,nome:d.name,console:labels[d.platform]||d.platform.toUpperCase(),tipo:d.loja,serial:d.serial});
    }
    return [...map.values()];
  }
  async function fillInfo(force=false){
    if(!isOwner())return {total:0,bloqueado:true};
    const list=infoList();
    if(!list.length&&!force)return {total:0};
    try{return await window.desktop.lojaInfoFill(list,{force})}catch{return {total:0}}
  }
  window.desktop.onLojaInfoFound?.(({chave,descricao,url,fonte,idioma})=>{infoMap[chave]={descricao,url,fonte,idioma};infoStats.prontas++;paintSettings()});
  window.desktop.onLojaInfoProgress?.(p=>{
    infoProgress=p;
    const now=Date.now();
    if(!p.running||now-lastStatsAt>8000){lastStatsAt=now;window.desktop.lojaInfoStats?.().then(x=>{infoStats=x||infoStats;paintSettings()})}   // contagens reais (arquivos) a cada ~8 s
    else paintSettings();
  });
  let lastStatsAt=0;
  window.lumeEmulacao?.cada(15000,()=>{if(window.lumeNav?.current==='configuracoes')paintSettings()});          // o "volta em N min" anda sozinho

  // ---------------------------------------------------------------- painel do jogo
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const baseDetails=openDetails;
  openDetails=function(id){
    baseDetails(id);
    const item=items().find(i=>i.id===id);if(!item)return;
    const box=document.getElementById('detailsContent');if(!box)return;
    const f=ficha(item);
    if(!f.loja)return;
    const h2=$('.details-copy h2',box);
    if(h2&&f.name){h2.textContent=f.name;h2.title=item.title||''}
    const kicker=$('.details-copy .dialog-kicker',box);
    if(kicker)kicker.textContent=f.loja==='rom'?'ROM':({dlc:'DLC',update:'Atualização',demo:'Demo'}[f.kind]||'Jogo');
    $('.details-copy',box)?.classList.add('com-ficha');
    $('.loja-ficha',box)?.remove();
    const section=document.createElement('section');
    section.className='loja-ficha';
    section.innerHTML=(f.rows.length?'<dl>'+f.rows.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>':'')+
      (f.fileName?'<p class="loja-ficha-arquivo" title="'+esc(f.fileName)+'">Arquivo: '+esc(f.fileName)+'</p>':'');
    if(h2)h2.after(section);
    // a linha antiga de metadados repete o que agora está na ficha
    for(const meta of $$('.details-copy > .details-meta',box))meta.hidden=true;
    const found=infoMap[f.infoKey],text=found?.descricao;
    const p=$('.details-description',box);
    $('.loja-fonte',box)?.remove();
    if(p){
      if(text){
        p.textContent=text;p.classList.add('loja-ia');
        if(found.url){
          const src=document.createElement('p');src.className='loja-fonte';src.append('Fonte: ');
          const link=document.createElement('button');link.type='button';link.className='link-button focusable';link.textContent=found.fonte||'Wikipédia';
          link.title=(found.fonte==='PlayStation Store'?'Texto da PlayStation Store':'Texto da Wikipédia (licença CC BY-SA 4.0)')+(found.idioma==='en→pt'?', traduzido do inglês':'');
          link.onclick=()=>window.desktop.openExternal(found.url);
          src.append(link);if(found.idioma==='en→pt')src.append(' (traduzido do inglês)');
          p.after(src);
        }
      }
      else p.hidden=true;                       // sem descrição: some o resumo antigo (ele repetia o que a ficha já mostra)
    }
    if(isMissing(item)){const url=known.get(f.coverKey);if(url){const c=$('.details-cover',box);if(c)c.src=url;const bg=$('.details-backdrop',box);if(bg)bg.style.backgroundImage='url("'+url+'")'}}
  };

  // ---------------------------------------------------------------- Configurações › Capas
  function paintSettings(){
    const node=document.getElementById('lojaCoverStatus');if(!node)return;
    for(const id of ['lojaCoverRun','lojaCoverReport']){const b=document.getElementById(id);if(b)b.hidden=usePacote()}
    const ob=document.getElementById('lojaOwnerOpen');if(ob)ob.hidden=!isOwner();
    if(usePacote())node.textContent='Capas: vêm no pacote do Lume ('+packState.total.toLocaleString('pt-BR')+' itens). Não há busca de capa neste app.';
    else if(progress.running)node.textContent='Capas da Loja: conferindo '+progress.done+' de '+progress.total+' · '+progress.found+' novas';
    else if(progress.total!==undefined&&progress.done!==undefined)node.textContent='Capas da Loja: '+progress.found+' novas'+(progress.similar?' ('+progress.similar+' por semelhança)':'')+(progress.none?' · '+progress.none+' sem capa (veja o relatório)':'')+'.';
    else node.textContent='Capas da Loja no PC: '+known.size+'. As que faltam são buscadas sozinhas em segundo plano.';
    const run=document.getElementById('lojaCoverRun');if(run)run.disabled=Boolean(progress.running);
    const info=document.getElementById('lojaInfoStatus');
    if(info){
      // andamento real: prontas, aguardando tradução, sem fonte, feitas/total, ritmo e o tempo que falta da pausa
      const mins=ms=>{const m=Math.ceil(ms/60000);return m<=1?'menos de 1 min':m+' min'};
      const parts=['Descrições (Wikipédia e loja): '+infoStats.prontas+' prontas'];
      if(infoStats.traduzir)parts.push(infoStats.traduzir+' aguardando tradução (Claude Code)');
      if(infoStats.semFonte)parts.push(infoStats.semFonte+' sem fonte');
      if(infoProgress.running){parts.push('feitas '+infoProgress.done+' de '+infoProgress.total);if(infoProgress.ritmo)parts.push('~'+infoProgress.ritmo+' por min')}
      const resume=Math.max(Number(infoProgress.retomaEm)||0,Number(infoStats.retomaEm)||0);
      if(resume>Date.now())parts.push('pausado pelo limite da Wikipédia, volta em '+mins(resume-Date.now()));
      info.textContent=parts.join(' · ')+'.';
    }
    const ib=document.getElementById('lojaInfoRun');if(ib)ib.textContent=infoProgress.running?'Parar descrições':'Buscar descrições agora';
    const vb=document.getElementById('catalogValidationRun');if(vb)vb.textContent=validation.running?'Pausar validação':'Validar links e tamanhos';
    const vs=document.getElementById('catalogValidationStatus');if(vs){if(validation.running)vs.textContent='Validação: '+validation.done+' de '+validation.total+' · disponíveis '+validation.ok+' · pendentes '+validation.pending+' · falhas '+validation.fail;else vs.textContent='Validação do catálogo: '+(validation.done||0)+' itens processados. Magnets ficam pendentes até haver peers.';}
  }
  function mountSettings(){
    if(document.getElementById('lojaCoverBox'))return;
    const anchor=document.getElementById('coverStats')||document.getElementById('bulkMetadata');if(!anchor)return;
    const box=document.createElement('div');
    box.id='lojaCoverBox';box.className='loja-cover-box';
    box.innerHTML='<p id="lojaCoverStatus" class="item-count"></p><div class="loja-cover-actions"><button type="button" id="lojaCoverRun" class="ghost-button focusable">Buscar capas da Loja agora</button><button type="button" id="lojaCoverReport" class="ghost-button focusable">Abrir relatório de capas</button><button type="button" id="lojaOwnerOpen" class="ghost-button focusable" hidden>Capas do dono…</button></div><p id="lojaInfoStatus" class="item-count"></p><div class="loja-cover-actions"><button type="button" id="lojaInfoRun" class="ghost-button focusable">Buscar descrições agora</button><button type="button" id="lojaInfoFolder" class="ghost-button focusable">Abrir pasta das descrições</button></div><p id="catalogValidationStatus" class="item-count"></p><div class="loja-cover-actions"><button type="button" id="catalogValidationRun" class="ghost-button focusable">Validar links e tamanhos</button><button type="button" id="catalogValidationOpen" class="ghost-button focusable">Abrir relatório de validação</button></div>';
    (anchor.closest('.settings-section,section,fieldset')||anchor.parentElement).append(box);
    $('#lojaCoverRun',box).onclick=()=>fillCovers(true);
    $('#lojaOwnerOpen',box).onclick=()=>window.lumeOwner?.open();
    $('#lojaInfoRun',box).onclick=()=>{if(infoProgress.running)window.desktop.lojaInfoCancel();else fillInfo(true)};
    $('#lojaInfoFolder',box).onclick=()=>window.desktop.lojaInfoFolder();
    $('#catalogValidationRun',box).onclick=async()=>{if(validation.running){await window.desktop.catalogValidationPause();return}const all=items();validation={running:true,done:0,total:all.length,ok:0,fail:0,pending:0};paintSettings();await window.desktop.catalogValidationStart(all)};
    $('#catalogValidationOpen',box).onclick=()=>window.desktop.catalogValidationOpen();
    $('#lojaCoverReport',box).onclick=async()=>{const ok=await window.desktop.lojaOpen('relatorio').catch(()=>false);if(!ok&&typeof showToast==='function')showToast('Ainda não há relatório: ele é criado quando alguma capa da Loja não é encontrada.')};
    paintSettings();
  }

  // ---------------------------------------------------------------- partida (sem pesar a abertura do app)
  let timer=null;
  function schedule(delay=6000){clearTimeout(timer);timer=setTimeout(()=>{const go=async()=>{if(!isOwner())return;if(!progress.running)await fillCovers(false);if(!infoProgress.running)fillInfo(false)};window.requestIdleCallback?requestIdleCallback(go,{timeout:5000}):go()},delay)}
  (async()=>{
    try{const m=await window.desktop.lojaCoversKnown();known=new Map(Object.entries(m||{}))}catch{}
    try{const v=await window.desktop.catalogValidationState();validation=v.progress||{running:false,done:Object.keys(v.report?.items||{}).length,total:items().length,ok:0,fail:0,pending:0}}catch{}
    try{await reloadPack()}finally{abriu()}
    await loadInfo();
    mountSettings();
    if(typeof render==='function')render();
    schedule(6000);
    // quando a lista da Loja muda (catálogo carregado/atualizado), confere de novo
    let lastCount=items().length;
    window.lumeEmulacao?.cada(5000,()=>{const n=items().length;if(n!==lastCount){lastCount=n;reloadPack();schedule(4000)}});
  })();
  window.lumeNav?.onChange(view=>{if(view==='configuracoes'){mountSettings();paintSettings()}});
  window.lumeLoja={pronto:pacoteEmDia,temCapa:item=>{const d=describe(item);return packMap.has(d.specKey)||known.has(d.coverKey)||!isMissing(item)},ficha,describe,cleanName,fillCovers,reloadPack,ownerChanged(){reloadPack();loadInfo().then(paintSettings);schedule(2500)},get packState(){return packState},get packMap(){return packMap},get known(){return known},get info(){return infoMap},infoList,fillInfo,reloadInfo:async()=>{await loadInfo();paintSettings()}};
})();
