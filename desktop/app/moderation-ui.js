// 2.6.0: moderação da Comunidade — regras (aceitar uma vez), denunciar (mensagem de sala, privado, perfil)
// e painel do moderador. Quem é moderador é decidido NO SERVIDOR (LUME_ADMIN_IDS); o app só mostra o botão.
(function(){
  if(!window.desktop?.cloudCommunity)return;
  const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)];
  const esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const clean=e=>String(e?.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
  const say=(t,err)=>typeof showToast==='function'?showToast(t,err):console.log(t);
  const api=(action,args)=>window.desktop.cloudCommunity(action,args);
  const when=iso=>iso?new Date(iso).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
  const REASONS=[['ofensa','Ofensa ou assédio'],['spam','Spam ou flood'],['improprio','Conteúdo impróprio'],['golpe','Golpe ou link suspeito'],['dados','Dados pessoais de alguém'],['outro','Outro motivo']];
  let account={},modTimer=0;
  const community=()=>window.lumeCommunity;

  // ---------------------------------------------------------------- regras e estado da conta
  function accountChanged(a){
    account=a||{};
    q('#communityMod').hidden=!account.admin;
    if(account.admin)refreshModCount();
    paintLimits();
  }
  function paintLimits(){
    const mu=account.mutedUntil&&Date.parse(account.mutedUntil)>Date.now();
    for(const id of ['#roomInput','#chatInput']){const t=q(id);if(!t)continue;
      if(mu){t.disabled=true;t.placeholder='Você está silenciado até '+when(account.mutedUntil)+(account.muteReason?' ('+account.muteReason+')':'')+'.'}
      else if(t.dataset.mutedPaint){t.disabled=false;t.placeholder=id==='#roomInput'?'Mensagem para a sala… (Enter envia, Shift+Enter pula linha)':'Escreva uma mensagem… (Enter envia, Shift+Enter pula linha)'}
      t.dataset.mutedPaint=mu?'1':'';
    }
  }
  function showLayout(on){const l=q('#communityPage .community-layout');if(l)l.hidden=!on}
  // true = pode entrar na Comunidade. Senão mostra as regras (para aceitar) ou o aviso de banimento.
  async function gate(){
    await window.lumeProfile?.refresh();account=window.lumeProfile?.account||account;
    const box=q('#communityRules');
    if(account.banned){
      showLayout(false);box.hidden=false;
      box.innerHTML='<span class="kicker">COMUNIDADE</span><h3>Sua conta foi banida da Comunidade</h3><p class="item-count">'+esc(account.bannedReason||'A moderação do Lume tirou o seu acesso às salas e às conversas.')+'</p><p class="item-count">O resto do Lume continua funcionando normalmente.</p>';
      return false;
    }
    if(!account.rulesAccepted){
      await renderRules();showLayout(false);box.hidden=false;
      setTimeout(()=>q('#rulesAccept')?.focus(),50);
      return false;
    }
    box.hidden=true;q('#communityRulesOpen').textContent='Regras';showLayout(true);paintLimits();return true;
  }
  async function renderRules(){
    const box=q('#communityRules');
    if(!q('#rulesList',box))box.innerHTML='<span class="kicker">ANTES DE ENTRAR</span><h3 id="rulesHeading">Regras da Comunidade</h3><ol id="rulesList"></ol><p class="item-count">A moderação do Lume pode apagar mensagens, silenciar ou banir quem não seguir as regras.</p><div class="dialog-button-row"><button type="button" id="rulesAccept" class="primary-button focusable">Li e aceito as regras</button></div>';
    try{const r=await api('rules');q('#rulesList').innerHTML=r.rules.map(t=>'<li>'+esc(t)+'</li>').join('');q('#rulesAccept').hidden=Boolean(r.accepted&&account.rulesAccepted)}
    catch(error){q('#rulesList').innerHTML='<li>'+esc(clean(error))+'</li>'}
  }
  q('#communityPage').addEventListener('click',async e=>{
    if(e.target.closest('#rulesAccept')){
      const b=e.target.closest('#rulesAccept');b.disabled=true;
      try{await api('rules-accept');account.rulesAccepted=true;say('Bem-vindo(a) à Comunidade!');q('#communityRules').hidden=true;showLayout(true);community()?.visible(true)}
      catch(error){say(clean(error),true)}finally{b.disabled=false}
      return;
    }
    const rr=e.target.closest('[data-report-room]');if(rr){const m=community()?.roomMessages.find(x=>x.id===rr.dataset.reportRoom);openReport({kind:'sala',room:community()?.room,id:rr.dataset.reportRoom},m?'Mensagem de '+m.author.nickname+': "'+m.text.slice(0,120)+'"':'');return}
    const rd=e.target.closest('[data-report-dm]');if(rd){const w=community()?.chatWith;const m=community()?.thread.find(x=>x.id===rd.dataset.reportDm);openReport({kind:'privado',user:w?.id,id:rd.dataset.reportDm},'Mensagem de '+(w?.nickname||'')+': "'+(m?.text||'').slice(0,120)+'"');return}
  },true);
  q('#communityRulesOpen').addEventListener('click',async e=>{
    const box=q('#communityRules');
    if(!box.hidden&&account.rulesAccepted){box.hidden=true;e.target.textContent='Regras';showLayout(true);return}
    await renderRules();box.hidden=false;if(account.rulesAccepted){e.target.textContent='Fechar regras';showLayout(true)}box.scrollIntoView({block:'nearest'});
  });
  q('#chatReport').addEventListener('click',()=>{const w=community()?.chatWith;if(w)openReport({kind:'perfil',user:w.id},'Perfil de '+w.nickname)});

  // ---------------------------------------------------------------- denunciar
  const rdlg=q('#reportDialog');let reportTarget=null;
  function openReport(target,what){
    reportTarget=target;
    q('#reportWhat').textContent=what||'';
    q('#reportReasons').innerHTML=REASONS.map(([id,label],i)=>'<label class="report-reason"><input type="radio" name="reportReason" value="'+id+'"'+(i===0?' checked':'')+'> '+esc(label)+'</label>').join('');
    q('#reportNote').value='';q('#reportStatus').textContent='';
    rdlg.showModal();
  }
  for(const b of qa('[data-close-report]'))b.addEventListener('click',()=>rdlg.close());
  q('#reportSend').addEventListener('click',async()=>{
    if(!reportTarget)return;const button=q('#reportSend');button.disabled=true;
    try{
      const r=await api('report',{...reportTarget,reason:q('#reportReasons input:checked')?.value||'outro',note:q('#reportNote').value.trim()});
      rdlg.close();say(r.duplicate?'Você já tinha denunciado isso. A moderação vai olhar.':'Denúncia enviada. Obrigado por ajudar a cuidar da Comunidade!');
      if(account.admin)refreshModCount();
    }catch(error){q('#reportStatus').textContent=clean(error)}
    finally{button.disabled=false}
  });

  // ---------------------------------------------------------------- painel do moderador
  const mdlg=q('#modDialog');let tab='reports';
  async function refreshModCount(){
    clearTimeout(modTimer);if(!account.admin||window.lumeEmulacao.ativo)return;
    try{const r=await api('mod-reports');const b=q('#modBadge');b.hidden=!r.open;b.textContent=String(r.open);q('#modOpenCount').textContent=r.open?'('+r.open+')':''}catch{}
    modTimer=setTimeout(refreshModCount,60000);
  }
  window.lumeEmulacao.peca({solta(){clearTimeout(modTimer)},volta(){refreshModCount()}});
  function statusTags(u){
    if(!u)return '';
    return [u.banned?'<span class="mod-state ban">banida</span>':'',u.muted?'<span class="mod-state mute">silenciada até '+esc(when(u.muted))+'</span>':'',u.hidden?'<span class="mod-state hide">fora da lista</span>':'',
      u.days!==undefined&&u.days<7?'<span class="mod-state new">conta nova ('+u.days+' d)</span>':'',u.reports?'<span class="mod-state">'+u.reports+' denúncia(s)</span>':''].join('');
  }
  function userActions(u){
    if(!u||u.admin)return '';
    return '<span class="mod-actions" data-user-actions="'+esc(u.id)+'">'+
      '<select class="focusable" data-mod-mute="'+esc(u.id)+'" aria-label="Silenciar"><option value="">Silenciar…</option><option value="10">10 minutos</option><option value="60">1 hora</option><option value="1440">24 horas</option><option value="10080">7 dias</option>'+(u.muted?'<option value="0">Tirar o silêncio</option>':'')+'</select>'+
      '<button type="button" class="ghost-button" data-mod-unlist="'+esc(u.id)+'" data-hidden="'+(u.hidden?'1':'')+'">'+(u.hidden?'Voltar para a lista':'Tirar da lista')+'</button>'+
      '<button type="button" class="danger-button" data-mod-ban="'+esc(u.id)+'" data-banned="'+(u.banned?'1':'')+'">'+(u.banned?'Desbanir':'Banir')+'</button></span>';
  }
  function who(u){return u?'<strong>'+esc(u.nickname)+'</strong>':'<em>conta apagada</em>'}
  async function loadReports(){
    q('#modReports').innerHTML='<p class="item-count">Carregando…</p>';
    try{
      const r=await api('mod-reports',{all:q('#modShowAll').checked});
      q('#modOpenCount').textContent=r.open?'('+r.open+')':'';const b=q('#modBadge');b.hidden=!r.open;b.textContent=String(r.open);
      q('#modReports').innerHTML=r.reports.length?r.reports.map(x=>'<article class="mod-card'+(x.status==='resolvida'?' done':'')+'" data-report="'+esc(x.id)+'">'+
        '<header><span class="mod-kind">'+(x.kind==='sala'?'Sala #'+esc(x.roomName):x.kind==='privado'?'Mensagem privada':'Perfil')+'</span><span class="mod-reason">'+esc(x.reasonText)+'</span><small>'+esc(when(x.at))+'</small>'+(x.status==='resolvida'?'<span class="mod-state">resolvida</span>':'')+'</header>'+
        '<blockquote>'+esc(x.text||'(sem texto)')+(x.messageDeleted?' <span class="mod-state">mensagem apagada</span>':'')+'</blockquote>'+
        (x.note?'<p class="mod-note">Detalhes: '+esc(x.note)+'</p>':'')+
        '<p class="mod-who">Denunciado: '+who(x.target)+' '+statusTags(x.target)+' · por '+who(x.by)+'</p>'+
        '<footer>'+(x.messageId&&!x.messageDeleted?'<button type="button" class="ghost-button" data-mod-del="'+esc(x.id)+'">Apagar mensagem</button>':'')+userActions(x.target)+
        '<button type="button" class="primary-button" data-mod-resolve="'+esc(x.id)+'" data-status="'+(x.status==='resolvida'?'aberta':'resolvida')+'">'+(x.status==='resolvida'?'Reabrir':'Resolvida')+'</button></footer></article>').join('')
        :'<div class="ftp-state"><span>Nenhuma denúncia '+(q('#modShowAll').checked?'':'aberta ')+'agora. 🎉</span></div>';
    }catch(error){q('#modReports').innerHTML='<p class="item-count">'+esc(clean(error))+'</p>'}
  }
  async function loadModUsers(){
    try{
      const r=await api('mod-users',{q:q('#modUserSearch').value.trim()});
      q('#modUsers').innerHTML=r.users.length?r.users.map(u=>'<article class="mod-card mod-user"><header>'+who(u)+(u.admin?' <span class="mod-tag">MOD</span>':'')+statusTags(u)+'</header><footer>'+userActions(u)+'</footer></article>').join(''):'<p class="item-count">Ninguém encontrado.</p>';
    }catch(error){q('#modUsers').innerHTML='<p class="item-count">'+esc(clean(error))+'</p>'}
  }
  const reload=()=>tab==='reports'?loadReports():loadModUsers();
  function setTab(t){
    tab=t;for(const b of qa('[data-mod-tab]'))b.setAttribute('aria-pressed',String(b.dataset.modTab===t));
    q('#modReports').hidden=t!=='reports';q('#modUsersBox').hidden=t!=='users';q('.mod-all').hidden=t!=='reports';reload();
  }
  async function openMod(){if(!account.admin)return;q('#modStatus').textContent='';mdlg.showModal();setTab(tab)}
  q('#communityMod').addEventListener('click',openMod);
  for(const b of qa('[data-close-mod]'))b.addEventListener('click',()=>mdlg.close());
  for(const b of qa('[data-mod-tab]'))b.addEventListener('click',()=>setTab(b.dataset.modTab));
  q('#modShowAll').addEventListener('change',loadReports);
  let searchTimer=0;q('#modUserSearch').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(loadModUsers,250)});
  q('#modUserSearch').addEventListener('keydown',e=>e.stopPropagation());
  async function act(fn,ok){
    try{await fn();q('#modStatus').textContent=ok;say(ok);await reload();community()?.loadRoom?.(true);community()?.loadUsers?.()}catch(error){q('#modStatus').textContent=clean(error);say(clean(error),true)}
  }
  mdlg.addEventListener('click',async e=>{
    const del=e.target.closest('[data-mod-del]');if(del){act(()=>api('mod-delete-message',{report:del.dataset.modDel}),'Mensagem apagada.');return}
    const res=e.target.closest('[data-mod-resolve]');if(res){act(()=>api('mod-report',{id:res.dataset.modResolve,status:res.dataset.status}),res.dataset.status==='resolvida'?'Denúncia resolvida.':'Denúncia reaberta.');return}
    const un=e.target.closest('[data-mod-unlist]');if(un){const hide=!un.dataset.hidden;act(()=>api('mod-unlist',{user:un.dataset.modUnlist,hidden:hide}),hide?'Perfil tirado da lista.':'Perfil de volta na lista.');return}
    const ban=e.target.closest('[data-mod-ban]');if(ban){
      const banning=!ban.dataset.banned;let reason='';
      if(banning){reason=await window.lumeDialogo.perguntar('Motivo do banimento\nA pessoa vai ver.',{valor:'Desrespeito às regras da Comunidade',ok:'Banir'});if(reason===null)return}
      act(()=>api('mod-ban',{user:ban.dataset.modBan,banned:banning,reason}),banning?'Conta banida da Comunidade.':'Conta desbanida.');return;
    }
  });
  mdlg.addEventListener('change',async e=>{
    const mu=e.target.closest('[data-mod-mute]');if(!mu||mu.value==='')return;
    const minutes=Number(mu.value);let reason='';
    if(minutes){reason=await window.lumeDialogo.perguntar('Motivo do silêncio\nA pessoa vai ver.',{valor:'Desrespeito às regras',ok:'Silenciar'});if(reason===null){mu.value='';return}}
    act(()=>api('mod-mute',{user:mu.dataset.modMute,minutes,reason}),minutes?'Pessoa silenciada.':'Silêncio retirado.');
  });
  q('#profileCopyId')?.addEventListener('click',()=>{const id=q('#profileAccountId').textContent;if(id&&id!=='—'){navigator.clipboard.writeText(id).then(()=>say('ID da conta copiado.'),()=>say('Não foi possível copiar.',true))}});
  window.lumeModeration={gate,accountChanged,openReport,openMod,refreshModCount,get account(){return account}};
  // a conta já pode ter sido lida antes deste arquivo carregar
  if(window.lumeProfile?.account)accountChanged(window.lumeProfile.account);
})();
