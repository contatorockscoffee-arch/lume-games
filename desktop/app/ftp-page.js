// Aba "FTP do PS4" (estilo FileZilla): Este PC | PS4 + fila de transferências.
// 2.2.0: colunas ordenáveis (Nome/Tamanho/Modificado, seta de direção, 2º clique inverte, pastas sempre antes),
// seleção sem redesenhar a lista (o duplo clique voltou a funcionar), duplo clique em arquivo envia/baixa,
// teclado completo (setas, Shift+setas, Home/End, Enter, Backspace, Delete, F2, F5, Ctrl+A),
// estados "Carregando…" e de erro dentro do painel, arrastar do Explorer do Windows para o PS4.
(function(){
  if(!window.desktop?.ftpmLocalList)return;
  const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)];
  const esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const clean=e=>String(e?.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'').replace(/^FTPError: (\d{3}) /,'$1 · ');
  const UNITS=['B','KB','MB','GB','TB'];
  const size=n=>{n=Number(n)||0;if(n<1024)return n+' B';const i=Math.min(Math.floor(Math.log(n)/Math.log(1024)),4);return (n/1024**i).toLocaleString('pt-BR',{maximumFractionDigits:i>1?2:0,minimumFractionDigits:i>1?1:0})+' '+UNITS[i]};
  const when=iso=>iso?new Date(iso).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'';
  const notify=(t,err)=>typeof showToast==='function'?showToast(t,err):console.log(t);
  const FTP_KEY='meu-acervo-ftp-v1',SORT_KEY='lume-ftp-ordem-v1';
  const REMOTE_PLACES=[['/data/pkg','/data/pkg'],['/data','/data'],['/user/data','/user/data'],['/mnt/usb0','USB 0'],['/','Raiz']];
  const COLS=[['name','Nome'],['size','Tamanho'],['date','Modificado']];
  const savedSort=(()=>{try{return JSON.parse(localStorage.getItem(SORT_KEY))||{}}catch{return{}}})();
  const mkSide=(id,folder,parent)=>({folder,parent,entries:[],selected:new Set(),anchor:-1,cursor:-1,loading:false,error:'',token:0,
    sort:savedSort[id]||{key:'name',dir:1},table:q(id==='local'?'#ftpLocalTable':'#ftpRemoteTable'),input:q(id==='local'?'#ftpLocalPath':'#ftpRemotePath'),info:q(id==='local'?'#ftpLocalInfo':'#ftpRemoteInfo')});
  const sides={local:mkSide('local','',null),remote:mkSide('remote','/data/pkg','/data')};
  let connected=false,connecting=false,started=false;

  // ---------- conexão (mesmos dados salvos do FTP de antes)
  const loadConfig=()=>{try{return JSON.parse(localStorage.getItem(FTP_KEY))||{}}catch{return{}}};
  function formConfig(){return {host:q('#ftpmHost').value.trim(),port:Number(q('#ftpmPort').value)||2121,user:q('#ftpmUser').value.trim()||'anonymous',password:q('#ftpmPassword').value,remotePath:sides.remote.folder}}
  function fillForm(){const c=loadConfig();q('#ftpmHost').value=c.host||'';q('#ftpmPort').value=c.port||2121;q('#ftpmUser').value=c.user||'anonymous';q('#ftpmPassword').value=c.password||'';if(c.remotePath)sides.remote.folder=c.remotePath}
  function setStatus(state,text){const s=q('#ftpmStatus');s.dataset.state=state;q('em',s).textContent=text;q('#openFtp')?.classList.toggle('configured',state==='ok')}
  async function connect(){
    const config=formConfig();
    if(!config.host){setStatus('erro','Informe o IP do PS4.');q('#ftpmHost').focus();return}
    connecting=true;connected=false;q('#ftpmConnect').disabled=true;
    setStatus('busy','Conectando a '+config.host+'…');render('remote');
    try{
      await window.desktop.testFtp(config);
      localStorage.setItem(FTP_KEY,JSON.stringify({...loadConfig(),...config}));
      connected=true;setStatus('ok','Conectado a '+config.host+':'+config.port);
      await list('remote',sides.remote.folder);
    }catch(error){connected=false;sides.remote.error=clean(error);setStatus('erro','Não conectou: '+clean(error));render('remote')}
    finally{connecting=false;q('#ftpmConnect').disabled=false}
  }

  // ---------- ordenação: pastas (e unidades) sempre antes dos arquivos; depois pela coluna escolhida
  const rank=e=>e.type==='file'?1:0;
  const byName=(a,b)=>a.name.localeCompare(b.name,'pt-BR',{numeric:true,sensitivity:'base'});
  function sortEntries(side){
    const s=sides[side],{key,dir}=s.sort;
    const val=e=>key==='size'?(e.type==='file'?e.size||0:-1):key==='date'?(e.modifiedAt?Date.parse(e.modifiedAt):0):0;
    s.entries.sort((a,b)=>rank(a)-rank(b)||(key==='name'?byName(a,b)*dir:((val(a)-val(b))*dir||byName(a,b))));
  }
  function setSort(side,key){
    const s=sides[side];
    s.sort=s.sort.key===key?{key,dir:-s.sort.dir}:{key,dir:key==='name'?1:-1};   // tamanho/data começam do maior/mais novo
    savedSort[side]=s.sort;localStorage.setItem(SORT_KEY,JSON.stringify(savedSort));
    const names=new Set([...s.selected].map(i=>s.entries[i]?.name)),cursorName=s.entries[s.cursor]?.name;
    sortEntries(side);
    s.selected=new Set(s.entries.map((e,i)=>names.has(e.name)?i:-1).filter(i=>i>=0));
    s.cursor=s.entries.findIndex(e=>e.name===cursorName);s.anchor=s.cursor;
    render(side);
  }

  // ---------- listas
  async function list(side,folder,{keepSelection}={}){
    const s=sides[side],token=++s.token;
    const prevNames=keepSelection?new Set([...s.selected].map(i=>s.entries[i]?.name)):null;
    s.loading=true;s.error='';paintState(side);
    try{
      const r=side==='local'?await window.desktop.ftpmLocalList(folder):await window.desktop.ftpmRemoteList(formConfig(),folder);
      if(token!==s.token)return false;
      const sameFolder=r.folder===s.folder;
      s.folder=r.folder;s.parent=r.parent;s.entries=r.entries;s.loading=false;sortEntries(side);
      s.selected=new Set(prevNames&&sameFolder?s.entries.map((e,i)=>prevNames.has(e.name)?i:-1).filter(i=>i>=0):[]);
      s.anchor=-1;s.cursor=s.selected.size?[...s.selected][0]:-1;
      render(side);return true;
    }catch(error){
      if(token!==s.token)return false;
      s.loading=false;s.error=clean(error);s.failed=folder;
      if(side==='remote'&&/conex|connect|ECONN|ETIMEDOUT|socket|não respondeu|closed/i.test(s.error)){connected=false;setStatus('erro',s.error)}
      render(side);return false;
    }
  }
  const icon=e=>e.type==='drive'?'💽':e.type==='folder'?'📁':/\.pkg$/i.test(e.name)?'📦':'📄';
  function render(side){
    const s=sides[side];
    if(document.activeElement!==s.input)s.input.value=s.folder||(side==='local'?'Este PC':'/');
    if(side==='remote'&&!connected){
      s.table.innerHTML=connecting?'<div class="ftp-state busy"><span class="ftp-spinner"></span>Conectando ao PS4…</div>'
        :s.error?'<div class="ftp-state erro"><strong>Não foi possível conectar.</strong><span>'+esc(s.error)+'</span><button type="button" class="ghost-button" data-retry="connect">Tentar de novo</button></div>'
        :'<div class="ftp-state"><span>Conecte ao PS4 para ver as pastas.</span><small>Informe o IP mostrado no PS4 (GoldHEN › FTP) e clique em Conectar.</small></div>';
      s.info.textContent='';return;
    }
    const head='<div class="ftp-row head" role="row"><span></span>'+COLS.map(([key,label])=>{
      const on=s.sort.key===key;
      return '<button type="button" class="ftp-sort'+(on?' on':'')+'" data-sort="'+key+'" data-esquerda aria-sort="'+(on?(s.sort.dir>0?'ascending':'descending'):'none')+'" title="Ordenar por '+label.toLowerCase()+'">'+label+'<i>'+(on?(s.sort.dir>0?'▲':'▼'):'')+'</i></button>';
    }).join('')+'</div>';
    const rows=[];
    if(s.parent!==null&&s.parent!==undefined)rows.push('<div class="ftp-row up" data-up-row="1" role="row" title="Pasta acima (duplo clique ou Backspace)"><span class="ico">↩</span><span class="name">..</span><span></span><span></span></div>');
    s.entries.forEach((e,i)=>rows.push('<div class="ftp-row'+(s.selected.has(i)?' sel':'')+(s.cursor===i?' cur':'')+'" data-i="'+i+'" role="row" draggable="'+(e.type!=='drive')+'"><span class="ico">'+icon(e)+'</span><span class="name" title="'+esc(e.name)+'">'+esc(e.name)+'</span><span class="size">'+(e.type==='file'?size(e.size):'')+'</span><span class="date">'+(e.modifiedAt?when(e.modifiedAt):esc(e.raw||''))+'</span></div>'));
    const body=s.error?'<div class="ftp-state erro"><strong>Não abriu '+(s.failed?'“'+esc(s.failed)+'”':'essa pasta')+'.</strong><span>'+esc(s.error)+'</span><button type="button" class="ghost-button" data-retry="list">Tentar de novo</button></div>'
      :(s.entries.length?'':'<p class="ftp-empty">Pasta vazia.</p>');
    s.table.innerHTML=head+rows.join('')+body+'<div class="ftp-loading"><span class="ftp-spinner"></span>Carregando…</div>';
    paintState(side);info(side);
  }
  function paintState(side){const s=sides[side];s.table.classList.toggle('loading',s.loading);s.table.setAttribute('aria-busy',String(s.loading))}
  function info(side){
    const s=sides[side],files=s.entries.filter(e=>e.type==='file'),folders=s.entries.length-files.length;
    if(s.selected.size){const sel=[...s.selected].map(i=>s.entries[i]).filter(Boolean),bytes=sel.filter(e=>e.type==='file').reduce((t,e)=>t+e.size,0);s.info.textContent=s.selected.size+' selecionado(s)'+(bytes?' · '+size(bytes):'');return}
    s.info.textContent=(folders?folders+' pasta(s) · ':'')+files.length+' arquivo(s) · '+size(files.reduce((t,e)=>t+e.size,0));
  }
  // Seleção sem redesenhar a lista: só troca classes. Redesenhar no 1º clique fazia o 2º clique cair
  // num elemento novo e o navegador não reconhecia o duplo clique (era o bug "não entra na pasta").
  function paintSelection(side){
    const s=sides[side];
    for(const row of qa('.ftp-row[data-i]',s.table)){const i=Number(row.dataset.i);row.classList.toggle('sel',s.selected.has(i));row.classList.toggle('cur',s.cursor===i)}
    info(side);
  }
  const childPath=(side,name)=>side==='local'?(sides.local.folder?sides.local.folder.replace(/\\$/,'')+'\\'+name:name):(sides.remote.folder==='/'?'/'+name:sides.remote.folder+'/'+name);
  function goUp(side){const s=sides[side];if(s.parent!==null&&s.parent!==undefined&&!s.loading)list(side,s.parent)}
  // Abrir: pasta/unidade entra; arquivo vai para o outro lado (PC → PS4 envia, PS4 → PC baixa).
  function open(side,i){
    const s=sides[side],e=s.entries[i];if(!e)return;
    if(e.type!=='file'){list(side,e.type==='drive'?e.name:childPath(side,e.name));return}
    s.selected=new Set([i]);s.cursor=i;paintSelection(side);
    transfer(side==='local'?'up':'down');
  }
  function select(side,i,event){
    const s=sides[side];
    if(event.shiftKey&&s.anchor>=0){const keep=event.ctrlKey||event.metaKey?new Set(s.selected):new Set();const [a,b]=[Math.min(s.anchor,i),Math.max(s.anchor,i)];for(let k=a;k<=b;k++)keep.add(k);s.selected=keep}
    else if(event.ctrlKey||event.metaKey){s.selected.has(i)?s.selected.delete(i):s.selected.add(i);s.anchor=i}
    else{s.selected=new Set([i]);s.anchor=i}
    s.cursor=i;paintSelection(side);
  }
  function moveCursor(side,to,event){
    const s=sides[side],n=s.entries.length;if(!n)return;
    to=Math.max(0,Math.min(n-1,to));
    if(event.shiftKey){if(s.anchor<0)s.anchor=Math.max(0,s.cursor);s.selected=new Set();const [a,b]=[Math.min(s.anchor,to),Math.max(s.anchor,to)];for(let k=a;k<=b;k++)s.selected.add(k)}
    else if(!(event.ctrlKey||event.metaKey)){s.selected=new Set([to]);s.anchor=to}
    s.cursor=to;paintSelection(side);
    q('.ftp-row[data-i="'+to+'"]',s.table)?.scrollIntoView({block:'nearest'});
  }
  const chosen=side=>[...sides[side].selected].sort((a,b)=>a-b).map(i=>sides[side].entries[i]).filter(e=>e&&e.type!=='drive');
  const pageRows=s=>Math.max(1,Math.floor(s.table.clientHeight/30)-1);

  for(const side of ['local','remote']){
    const s=sides[side];
    s.table.addEventListener('mousedown',e=>{if(!e.target.closest('button'))s.table.focus({preventScroll:true})});
    s.table.addEventListener('click',e=>{
      const sort=e.target.closest('[data-sort]');if(sort){setSort(side,sort.dataset.sort);return}
      const retry=e.target.closest('[data-retry]');if(retry){retry.dataset.retry==='connect'?connect():list(side,s.failed??s.folder);return}
      const row=e.target.closest('.ftp-row[data-i]');
      if(row)select(side,Number(row.dataset.i),e);
      else if(!e.target.closest('.ftp-row')&&!(e.ctrlKey||e.shiftKey)){s.selected.clear();s.cursor=-1;paintSelection(side)}
    });
    s.table.addEventListener('dblclick',e=>{
      if(e.target.closest('.head'))return;
      const row=e.target.closest('.ftp-row[data-i]');
      if(row)open(side,Number(row.dataset.i));else if(e.target.closest('[data-up-row]'))goUp(side);
    });
    s.table.addEventListener('keydown',e=>{
      if(e.target!==s.table)return;
      const k=e.key,n=s.entries.length,cur=s.cursor;
      const handled=()=>{e.preventDefault();e.stopPropagation()};
      if(k==='ArrowDown'){handled();moveCursor(side,cur<0?0:cur+1,e)}
      else if(k==='ArrowUp'){handled();moveCursor(side,cur<0?0:cur-1,e)}
      else if(k==='Home'){handled();moveCursor(side,0,e)}
      else if(k==='End'){handled();moveCursor(side,n-1,e)}
      else if(k==='PageDown'){handled();moveCursor(side,(cur<0?0:cur)+pageRows(s),e)}
      else if(k==='PageUp'){handled();moveCursor(side,(cur<0?0:cur)-pageRows(s),e)}
      else if(k==='Enter'){handled();if(s.selected.size>1)transfer(side==='local'?'up':'down');else if(cur>=0)open(side,cur);else if(s.selected.size===1)open(side,[...s.selected][0])}
      else if(k==='Backspace'){handled();goUp(side)}
      else if(k==='Delete'){handled();doAction(side==='local'?'local-trash':'remote-delete')}
      else if(k==='F2'){handled();doAction(side==='local'?'local-rename':'remote-rename')}
      else if(k==='F5'){handled();list(side,s.folder,{keepSelection:true})}
      else if((k==='a'||k==='A')&&(e.ctrlKey||e.metaKey)){handled();s.selected=new Set(s.entries.map((_,i)=>i));paintSelection(side)}
      else if(k.length===1&&!e.ctrlKey&&!e.altKey&&!e.metaKey){   // pular para o item que começa com a letra
        const start=cur+1,letter=k.toLowerCase();
        for(let o=0;o<n;o++){const i=(start+o)%n;if(s.entries[i].name.toLowerCase().startsWith(letter)){handled();moveCursor(side,i,{});break}}
      }
    });
    // Arrastar e soltar entre os lados (como no FileZilla) e do Explorer do Windows para o PS4.
    s.table.addEventListener('dragstart',e=>{const row=e.target.closest('.ftp-row[data-i]');if(!row)return;const i=Number(row.dataset.i);if(!s.selected.has(i)){s.selected=new Set([i]);s.anchor=s.cursor=i;paintSelection(side)}e.dataTransfer.setData('text/lume-ftp',side);e.dataTransfer.effectAllowed='copy'});
    const accepts=e=>e.dataTransfer.types.includes('text/lume-ftp')||(side==='remote'&&e.dataTransfer.types.includes('Files'));
    s.table.addEventListener('dragover',e=>{if(accepts(e)){e.preventDefault();e.dataTransfer.dropEffect='copy';s.table.classList.add('drop')}});
    s.table.addEventListener('dragleave',e=>{if(!s.table.contains(e.relatedTarget))s.table.classList.remove('drop')});
    s.table.addEventListener('drop',e=>{
      s.table.classList.remove('drop');
      const from=e.dataTransfer.getData('text/lume-ftp');
      if(from){if(from!==side){e.preventDefault();transfer(from==='local'?'up':'down')}return}
      if(side==='remote'&&e.dataTransfer.files.length){e.preventDefault();uploadPaths([...e.dataTransfer.files].map(f=>window.desktop.pathForFile?.(f)).filter(Boolean))}
    });
    s.input.addEventListener('keydown',e=>{if(e.key==='Escape'){s.input.value=s.folder||(side==='local'?'Este PC':'/');s.table.focus()}});
    s.input.addEventListener('focus',()=>s.input.select());
  }
  for(const b of qa('[data-up]'))b.addEventListener('click',()=>goUp(b.dataset.up));
  for(const b of qa('[data-refresh]'))b.addEventListener('click',()=>{const side=b.dataset.refresh;if(side==='remote'&&!connected)connect();else list(side,sides[side].folder,{keepSelection:true})});
  for(const f of qa('[data-path-form]'))f.addEventListener('submit',async e=>{
    e.preventDefault();const side=f.dataset.pathForm,s=sides[side];let v=s.input.value.trim().replace(/^["']|["']$/g,'');
    if(side==='remote'&&!connected){notify('Conecte ao PS4 primeiro.');return}
    if(side==='remote'&&v&&!v.startsWith('/'))v='/'+v;
    if(side==='local'&&/^[a-z]:$/i.test(v))v+='\\';
    if(await list(side,side==='local'&&/^(este pc)?$/i.test(v)?'':v))s.table.focus();
  });
  q('#ftpConnectForm').addEventListener('submit',e=>{e.preventDefault();connect()});

  // ---------- ações
  async function enqueue(job){
    try{const r=await window.desktop.ftpmEnqueue({config:formConfig(),overwrite:q('#ftpOverwrite').checked,...job});notify(r.added+' arquivo(s) na fila.')}
    catch(error){notify(clean(error),true)}
  }
  async function transfer(direction){
    const side=direction==='up'?'local':'remote',items=chosen(side);
    if(!items.length){notify('Selecione arquivos ou pastas '+(direction==='up'?'do PC':'do PS4')+'.');return}
    if(!connected){notify('Conecte ao PS4 primeiro.');return}
    if(direction==='down'&&!sides.local.folder){notify('Abra uma pasta do PC para receber os arquivos.');return}
    await enqueue({direction,localFolder:sides.local.folder,remoteFolder:sides.remote.folder,items:items.map(e=>({path:childPath(side,e.name),type:e.type,size:e.size}))});
  }
  async function uploadPaths(paths){
    if(!paths.length)return;
    if(!connected){notify('Conecte ao PS4 primeiro.');return}
    await enqueue({direction:'up',localFolder:sides.local.folder,remoteFolder:sides.remote.folder,items:paths.map(p=>({path:p,type:'file'}))});
  }
  async function doAction(what){
    const local=what.startsWith('local'),side=local?'local':'remote',s=sides[side],items=chosen(side);
    try{
      if(what==='upload')return transfer('up');
      if(what==='download')return transfer('down');
      if(!local&&!connected){notify('Conecte ao PS4 primeiro.');return}
      if(local&&!s.folder){notify('Abra uma pasta do PC primeiro.');return}
      if(what.endsWith('mkdir')){
        const name=await window.lumeDialogo.perguntar('Nova pasta',{dica:'Nome da pasta',ok:'Criar'});if(!name)return;
        local?await window.desktop.ftpmLocalEdit({folder:s.folder,action:'mkdir',name}):await window.desktop.ftpmRemoteEdit(formConfig(),{folder:s.folder,action:'mkdir',name});
      }else if(what==='remote-move'){
        if(!items.length){notify('Escolha o que você quer mover.');return}
        const destino=await window.lumeDialogo.perguntar('Mover para qual pasta?\nDigite o caminho no PS4, começando com /.',{valor:s.folder,ok:'Mover'});
        if(!destino||destino.trim()===s.folder)return;
        for(const e of items)await window.desktop.ftpmRemoteEdit(formConfig(),{folder:s.folder,action:'move',name:e.name,destination:destino.trim()});
        notify(items.length===1?'"'+items[0].name+'" foi movido.':items.length+' itens movidos.');
      }else if(what.endsWith('rename')){
        if(items.length!==1){notify('Selecione um item para renomear.');return}
        const next=await window.lumeDialogo.perguntar('Novo nome',{valor:items[0].name,ok:'Renomear'});if(!next||next===items[0].name)return;
        local?await window.desktop.ftpmLocalEdit({folder:s.folder,action:'rename',name:items[0].name,nextName:next}):await window.desktop.ftpmRemoteEdit(formConfig(),{folder:s.folder,action:'rename',name:items[0].name,nextName:next});
      }else if(what==='local-trash'){
        if(!items.length)return;
        if(!await window.lumeDialogo.confirmar('Mandar '+items.length+' item(ns) para a Lixeira do Windows?',{ok:'Mandar para a Lixeira',perigo:true}))return;
        for(const e of items)await window.desktop.ftpmLocalEdit({folder:s.folder,action:'trash',name:e.name});
      }else if(what==='local-open'){
        if(!items.length){notify('Selecione um item.');return}
        await window.desktop.ftpmLocalEdit({folder:s.folder,action:'open',name:items[0].name});return;
      }else if(what==='remote-delete'){
        if(!items.length)return;
        const folders=items.filter(e=>e.type==='folder').length;
        if(!await window.lumeDialogo.confirmar('Excluir do PS4 '+items.length+' item(ns)?\n'+(folders?'As pastas saem com tudo o que tem dentro. ':'')+'Isso não tem como desfazer.',{ok:'Excluir',perigo:true}))return;
        for(const e of items)await window.desktop.ftpmRemoteEdit(formConfig(),{folder:s.folder,action:e.type==='folder'?'delete-folder':'delete-file',name:e.name});
      }
      await list(side,s.folder);
    }catch(error){notify(clean(error),true)}
  }
  for(const b of qa('#ftpPage [data-do]'))b.addEventListener('click',()=>doAction(b.dataset.do));

  // ---------- fila
  // Cada transferência aparece em Downloads (uma área só de andamento); aqui fica o resumo.
  let lastQueue=[];
  function renderQueue(items){
    lastQueue=items;
    const files=items.filter(i=>!/\(pasta\)$/.test(i.name)),conta=(...st)=>files.filter(i=>st.includes(i.status)).length;
    const faltam=conta('fila','transferindo'),ok=conta('ok'),pulados=conta('pulado'),erros=items.filter(i=>i.status==='erro').length;
    q('#ftpQueueSummary').textContent=[faltam&&(faltam===1?'Falta 1 arquivo':'Faltam '+faltam+' arquivos'),ok&&ok+(ok===1?' pronto':' prontos'),pulados&&pulados+' já existiam',erros&&erros+(erros===1?' com erro':' com erros')].filter(Boolean).join(', ')||'Nada sendo transferido.';
  }
  window.desktop.onFtpmQueue(items=>{
    const before=lastQueue.filter(i=>i.status==='transferindo').length;
    renderQueue(items);
    if(before&&!items.some(i=>i.status==='transferindo'||i.status==='fila')){if(connected)list('remote',sides.remote.folder,{keepSelection:true});if(sides.local.folder)list('local',sides.local.folder,{keepSelection:true})}
  });
  q('#ftpVerDownloads').addEventListener('click',()=>{window.lumeNav.show('downloads');setDownloadTab('progress')});

  // ---------- atalhos
  async function places(){
    const local=await window.desktop.ftpmLocalPlaces();
    q('#ftpLocalPlaces').innerHTML=local.map(p=>'<button type="button" class="chip" data-local-place="'+esc(p.path)+'">'+esc(p.name)+'</button>').join('');
    q('#ftpRemotePlaces').innerHTML=REMOTE_PLACES.map(([p,n])=>'<button type="button" class="chip" data-remote-place="'+esc(p)+'">'+esc(n)+'</button>').join('');
  }
  q('#ftpLocalPlaces').addEventListener('click',e=>{const b=e.target.closest('[data-local-place]');if(b)list('local',b.dataset.localPlace)});
  q('#ftpRemotePlaces').addEventListener('click',e=>{const b=e.target.closest('[data-remote-place]');if(!b)return;if(connected)list('remote',b.dataset.remotePlace);else{sides.remote.folder=b.dataset.remotePlace;notify('Conecte ao PS4 primeiro.')}});

  // Abre a aba: na primeira vez, preenche a conexão salva, mostra Downloads no PC e conecta se já houver IP.
  async function enter(){
    if(!started){
      started=true;fillForm();await places();
      let downloads='';try{downloads=(await window.desktop.ftpmLocalPlaces()).find(p=>p.name==='Downloads')?.path||''}catch{}
      await list('local',downloads);render('remote');
      if(loadConfig().host)connect();
    }
  }
  window.lumeEmulacao.peca({solta(){for(const s of Object.values(sides))s.table.replaceChildren()},volta(){if(sides.local.folder||connected)for(const s of Object.keys(sides))render(s)}});
  window.lumeFtpPage={enter,connect,list,transfer,doAction,open,setSort,sides,get connected(){return connected},get queue(){return lastQueue}};
})();
