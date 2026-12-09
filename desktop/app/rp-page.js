// 2.2.0: aba "Conectar PS4" — Remote Play dentro do Lume.
// O Lume procura o PS4 na rede, acorda, registra e abre a imagem; a janela do motor (chiaki-ng) fica
// dentro da área #rpStage (o processo principal recebe a posição em pixels físicos e a mantém no lugar).
(function(){
  if(!window.desktop?.rpConsoles)return;
  const q=(s,r=document)=>r.querySelector(s);
  const esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const clean=e=>String(e?.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
  const notify=(t,err)=>typeof showToast==='function'?showToast(t,err):console.log(t);
  const KEY='lume-rp-v1';
  const stage=q('#rpStage'),sessionBox=q('#rpSession'),list=q('#rpConsoles');
  let started=false,onPage=false,active=null,consoles=[],searching=false,full=false;

  const saved=()=>{try{return JSON.parse(localStorage.getItem(KEY))||{}}catch{return{}}};
  const save=data=>localStorage.setItem(KEY,JSON.stringify({...saved(),...data}));
  function setStatus(state,text){const s=q('#rpStatus');s.dataset.state=state;q('em',s).textContent=text}
  const firmware=v=>/^\d{8}$/.test(v||'')?Number(v.slice(0,2))+'.'+v.slice(2,4):'';
  const STATE={ligado:'Ligado',repouso:'Em repouso',fora:'Não encontrado na rede',desconhecido:'Respondeu'};

  async function search(){
    if(searching)return;searching=true;
    const host=q('#rpHost').value.trim();
    if(host)save({host});
    setStatus('busy','Procurando PS4 na rede…');q('#rpSearch').disabled=true;
    try{
      consoles=await window.desktop.rpConsoles(host?[host]:[]);
      const found=consoles.filter(c=>c.host);
      setStatus(found.length?'ok':'erro',found.length?found.length+' PS4 encontrado(s).':'Nenhum PS4 respondeu. Ligue o PS4 (ou deixe em repouso com "Permitir ligar pela rede"), confira o IP e tente de novo.');
      if(found.length&&!host){q('#rpHost').value=found[0].host;save({host:found[0].host})}
    }catch(error){setStatus('erro',clean(error));consoles=[]}
    finally{searching=false;q('#rpSearch').disabled=false;renderConsoles()}
  }
  function renderConsoles(){
    if(!consoles.length){list.innerHTML='<div class="ftp-state"><span>Nenhum PS4 na lista ainda.</span><small>O Lume procura o PS4 na rede local (porta 987). Se não aparecer, digite o IP que o PS4 mostra em Configurações › Rede › Ver status da conexão.</small></div>';return}
    list.innerHTML=consoles.map((c,i)=>{
      const actions=[];
      if(c.host&&c.registered&&c.state==='ligado')actions.push('<button type="button" class="primary-button" data-rp="stream" data-i="'+i+'">▶ Jogar</button>');
      if(c.host&&c.registered&&c.state==='repouso'){actions.push('<button type="button" class="primary-button" data-rp="wake" data-i="'+i+'">Acordar PS4</button>');actions.push('<button type="button" class="ghost-button" data-rp="stream" data-i="'+i+'">Jogar</button>')}
      if(c.host&&!c.registered)actions.push('<button type="button" class="primary-button" data-rp="setup" data-i="'+i+'">Registrar este PS4</button>');
      const note=!c.host?'Registrado neste PC, mas não respondeu agora. Ligue o PS4 e procure de novo.'
        :!c.registered?'Primeira vez: registre este PS4 com o código de 8 dígitos que aparece no PS4 (Configurações › Configurações de conexão do Remote Play › Adicionar dispositivo).'
        :c.state==='repouso'?'Em repouso. "Acordar PS4" liga o console pela rede.':'Pronto para jogar.';
      return '<article class="rp-card'+(c.host?'':' off')+'"><div class="rp-card-icon">PS4</div><div class="rp-card-body"><strong>'+esc(c.name)+'</strong>'+
        '<span class="rp-meta"><i class="rp-dot '+esc(c.state)+'"></i>'+esc(STATE[c.state]||c.state)+(c.host?' · '+esc(c.host):'')+(firmware(c.firmware)?' · firmware '+esc(firmware(c.firmware)):'')+(c.registered?' · <b>registrado</b>':'')+'</span>'+
        (c.runningApp?'<span class="rp-meta">Rodando: '+esc(c.runningApp)+'</span>':'')+'<small>'+esc(note)+'</small></div><div class="rp-card-actions">'+actions.join('')+'</div></article>';
    }).join('')+'<p class="rp-help">Outro PS4 ou já registrou antes? <button type="button" class="link-button" data-rp="setup-any">Abrir a tela de registro do Remote Play</button></p>';
  }
  list.addEventListener('click',async e=>{
    const b=e.target.closest('[data-rp]');if(!b)return;
    const c=consoles[Number(b.dataset.i)];
    try{
      if(b.dataset.rp==='wake'){b.disabled=true;await window.desktop.rpWake({host:c.host,id:c.id});setStatus('busy','Acordando '+c.name+'… (leva uns 20 s)');setTimeout(search,12000);setTimeout(search,25000);return}
      if(b.dataset.rp==='stream')return start({mode:'stream',host:c.host,id:c.id,name:c.name});
      if(b.dataset.rp==='setup'||b.dataset.rp==='setup-any')return start({mode:'setup',host:c?.host||'',id:c?.id||'',name:'Registrar PS4'});
    }catch(error){notify(clean(error),true);b.disabled=false}
  });

  // ---------- sessão
  function rect(){
    const r=stage.getBoundingClientRect(),k=window.devicePixelRatio||1;
    return {x:r.left*k,y:r.top*k,width:r.width*k,height:r.height*k};
  }
  let raf=0;
  function sync(){if(!active||!onPage)return;cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{fitStage();window.desktop.rpRect(rect())})}
  function fitStage(){
    const top=stage.getBoundingClientRect().top+window.scrollY;
    stage.style.height=Math.max(240,(full?window.innerHeight:window.innerHeight+window.scrollY)-top-(full?0:24))+'px';
  }
  async function start(options){
    showSession(options.name,options.mode==='setup'?'Abrindo o registro…':'Conectando ao '+options.name+'…');
    try{await window.desktop.rpStart({...options,rect:rect()})}
    catch(error){hideSession();notify(clean(error),true)}
  }
  function showSession(title,text){
    active={title};sessionBox.hidden=false;list.hidden=true;q('#rpBar').hidden=true;
    q('#rpSessionTitle').textContent=title;q('#rpSessionState').textContent='';q('#rpStageText').textContent=text;
    q('#openChiaki')?.classList.add('configured');
    window.scrollTo({top:0});fitStage();sync();
  }
  function hideSession(){
    active=null;sessionBox.hidden=true;list.hidden=false;q('#rpBar').hidden=false;
    q('#openChiaki')?.classList.remove('configured');
    if(full)setFull(false);
  }
  async function setFull(on){
    full=on;document.body.classList.toggle('rp-full',on);q('#rpFull').textContent=on?'Sair da tela cheia':'Tela cheia';
    await window.desktop.rpFullscreen(on);setTimeout(sync,250);setTimeout(sync,700);
  }
  window.desktop.onRpState(s=>{
    if(s.state==='abrindo'){if(!active)showSession(s.name,'Abrindo…');q('#rpSessionState').textContent='abrindo'}
    if(s.state==='na-tela'){if(!active)showSession(s.name,'');q('#rpSessionState').textContent=s.mode==='setup'?'registro do Remote Play':'conectado · '+s.host;sync()}
    if(s.state==='encerrado'){hideSession();if(s.reason&&s.reason!=='nova sessão')notify('Remote Play encerrado: '+s.reason,true);if(onPage)search()}
  });
  q('#rpStop').addEventListener('click',()=>window.desktop.rpStop());
  q('#rpFull').addEventListener('click',()=>setFull(!full));
  q('#rpFocus').addEventListener('click',()=>window.desktop.rpFocus());
  q('#rpLicense').addEventListener('click',()=>window.desktop.rpLicense());
  q('#rpBar').addEventListener('submit',e=>{e.preventDefault();search()});
  new ResizeObserver(sync).observe(stage);
  window.addEventListener('resize',sync);window.addEventListener('scroll',sync,{passive:true});
  document.addEventListener('keydown',e=>{if(full&&e.key==='Escape'&&active){e.preventDefault();setFull(false)}},true);

  // Aba visível/escondida: a janela do PS4 some quando você vai para outra aba (a sessão continua).
  function visible(on){
    onPage=on;
    if(active){window.desktop.rpVisible(on);if(on)sync()}
    if(on&&!started){
      started=true;
      const ftpHost=(()=>{try{return JSON.parse(localStorage.getItem('meu-acervo-ftp-v1'))?.host||''}catch{return ''}})();
      q('#rpHost').value=saved().host||ftpHost||'';
      renderConsoles();
      window.desktop.rpSession().then(s=>{if(s.active)showSession(s.name,'');else search()});
    }
  }
  // A imagem do PS4 é uma janela do Windows e cobriria as perguntas do Lume: some enquanto houver uma aberta.
  document.addEventListener('lume-janela',()=>{if(active&&onPage){const livre=!document.querySelector('dialog[open]');window.desktop.rpVisible(livre);if(livre)sync()}});
  window.lumeRemotePlay={visible,search,start,get consoles(){return consoles},get active(){return active},get full(){return full}};
})();
