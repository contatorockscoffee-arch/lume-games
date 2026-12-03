// Conta Lume e saves na nuvem. A rede fica no processo principal (cloud-sync.js).
// 1.8.0: convite "Salve suas coisas na nuvem" (igual ao PS4 1.8.0, com e-mail e senha porque o PC tem teclado),
// e Configurações › Conta Lume com o e-mail, Sair e os aparelhos conectados (GET /devices, POST /devices/revoke).
(function(){
  if(!window.desktop?.cloudStatus)return;
  const q=s=>document.querySelector(s);
  const dialog=q('#cloudDialog'),message=q('#cloudMessage');
  const invite=q('#accountInvite'),inviteMessage=q('#inviteMessage');
  const NEVER_KEY='lume-convite-conta-v1';            // "nunca": a pessoa marcou "Não perguntar de novo"
  const INVITE_DELAY=2500;                           // igual ao PS4: o convite aparece ~2,5 s depois de abrir
  let current={connected:false},known=false,inviteMode='login';
  const clean=error=>String(error?.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
  const say=(text,ok)=>{message.textContent=text||'';message.classList.toggle('ok',Boolean(ok))};
  const sayInvite=(text,ok)=>{inviteMessage.textContent=text||'';inviteMessage.classList.toggle('ok',Boolean(ok))};
  const when=at=>at?new Date(at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'';
  const toast=text=>{if(typeof showToast==='function')showToast(text)};

  function render(status){
    current=status||current;known=true;
    const s=current,last=s.last||{};
    const dot=q('#cloudDot');
    dot.className='cloud-dot'+(s.syncing?' busy':s.connected?(last.failed?' error':' on'):'');
    q('#cloudSyncNow').hidden=false;                 // sem conta, o botão abre o convite
    q('#cloudSyncNow').disabled=Boolean(s.syncing);
    q('#cloudSyncDialog').disabled=Boolean(s.syncing);
    q('#cloudOpen').textContent=s.connected?'Conta Lume':'Entrar ou criar conta';
    let text;
    if(!s.connected)text=last.message||'Entre ou crie sua conta Lume (grátis, a mesma do PS4) para guardar seus saves na nuvem.';
    else if(s.syncing)text='Sincronizando…';
    else if(last.at)text=last.message+' Última sincronização às '+when(last.at)+'.';
    else text='Conectado. A sincronização roda ao abrir o app, ao fechar um jogo e no botão.';
    q('#cloudTitle').textContent=s.connected?'Saves na nuvem · '+s.email:'Saves na nuvem';
    q('#cloudStatusText').textContent=text;
    q('#cloudLoginForm').hidden=s.connected;
    q('#cloudConnected').hidden=!s.connected;
    q('#cloudWho').textContent=s.email||'';
    if(s.connected&&!q('#cloudEmail').value)q('#cloudEmail').value=s.email||'';
    renderSettings();
    if(s.connected&&invite.open){invite.close()}
  }
  async function refresh(){try{render(await window.desktop.cloudStatus())}catch{}}
  window.desktop.onCloudStatus(render);

  async function busy(button,label,fn){
    const old=button.textContent;button.disabled=true;button.textContent=label;
    try{return await fn()}finally{button.disabled=false;button.textContent=old}
  }

  // ---------- convite (Entrar / Criar conta)
  function setInviteMode(mode){
    inviteMode=mode==='register'?'register':'login';
    for(const tab of invite.querySelectorAll('[data-invite-tab]')){
      const on=tab.dataset.inviteTab===inviteMode;tab.classList.toggle('active',on);tab.setAttribute('aria-selected',String(on));
    }
    q('#inviteConfirmField').hidden=inviteMode!=='register';
    q('#invitePassword').autocomplete=inviteMode==='register'?'new-password':'current-password';
    q('#inviteSubmit').textContent=inviteMode==='register'?'Criar conta':'Entrar';
    sayInvite('');
  }
  function openInvite(mode='login',reason=''){
    if(current.connected){dialog.showModal();return}
    setInviteMode(mode);
    q('#inviteNever').checked=localStorage.getItem(NEVER_KEY)==='nunca';
    sayInvite(reason);
    if(!invite.open)invite.showModal();
    (q('#inviteEmail').value?q('#invitePassword'):q('#inviteEmail')).focus();
  }
  function closeInvite(){
    // "Não perguntar de novo" só vale para o convite automático; o botão e Configurações continuam abrindo.
    if(q('#inviteNever').checked)localStorage.setItem(NEVER_KEY,'nunca');else localStorage.removeItem(NEVER_KEY);
    invite.close();
  }
  async function submitInvite(){
    const email=q('#inviteEmail').value.trim(),password=q('#invitePassword').value;
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){sayInvite('Informe um e-mail válido.');q('#inviteEmail').focus();return}
    if(password.length<8){sayInvite('A senha precisa ter 8 caracteres ou mais.');q('#invitePassword').focus();return}
    if(inviteMode==='register'&&password!==q('#invitePassword2').value){sayInvite('As duas senhas não são iguais.');q('#invitePassword2').focus();return}
    const register=inviteMode==='register';
    sayInvite(register?'Criando sua conta…':'Entrando…',true);
    try{
      const status=await busy(q('#inviteSubmit'),register?'Criando…':'Entrando…',()=>register?window.desktop.cloudRegister(email,password):window.desktop.cloudLogin(email,password));
      q('#invitePassword').value='';q('#invitePassword2').value='';
      invite.close();
      render(status);
      toast((register?'Conta criada! ':'')+'Conectado como '+status.email+'. Sincronizando seus saves…');
    }catch(error){sayInvite(clean(error))}
  }
  for(const tab of invite.querySelectorAll('[data-invite-tab]'))tab.addEventListener('click',()=>setInviteMode(tab.dataset.inviteTab));
  q('#inviteForm').addEventListener('submit',event=>{event.preventDefault();submitInvite()});
  q('#inviteLater').addEventListener('click',closeInvite);
  q('[data-invite-close]').addEventListener('click',closeInvite);
  invite.addEventListener('cancel',event=>{event.preventDefault();closeInvite()});   // tecla Esc

  // Ao abrir o app sem conta: mostra o convite depois de ~2,5 s, se nenhuma outra janela estiver aberta.
  function autoInvite(tries=0){
    if(!window.desktop.accountInviteAuto||localStorage.getItem(NEVER_KEY)==='nunca')return;
    if(!known){if(tries<20)setTimeout(()=>autoInvite(tries+1),500);return}
    if(current.connected||invite.open)return;
    if(document.querySelector('dialog[open]')){if(tries<40)setTimeout(()=>autoInvite(tries+1),1500);return}
    openInvite('login');
  }
  // 1.9.0: o login é obrigatório na abertura (tela de entrada em shell.js); o convite automático saiu.
  void autoInvite;void INVITE_DELAY;

  // ---------- janela da nuvem (aba Jogos) e sincronização
  async function auth(register){
    const email=q('#cloudEmail').value.trim(),password=q('#cloudPassword').value;
    if(!email||password.length<8){say('Informe o e-mail e uma senha de 8 caracteres ou mais.');return}
    const button=register?q('#cloudRegister'):q('#cloudLogin');
    say(register?'Criando conta…':'Entrando…');
    try{
      const status=await busy(button,register?'Criando…':'Entrando…',()=>register?window.desktop.cloudRegister(email,password):window.desktop.cloudLogin(email,password));
      q('#cloudPassword').value='';render(status);
      try{await window.desktop.archiveSyncSession?.()}catch{}
      say((register?'Conta criada. ':'')+'Conectado como '+status.email+'. Sincronizando os saves…',true);
    }catch(error){say(clean(error))}
  }
  document.addEventListener('lume-archive-login',()=>{window.desktop.archiveSyncSession?.().catch(()=>{})});
  async function syncNow(button){
    if(!current.connected){                          // igual ao PS4: sem conta, sincronizar abre o convite
      if(dialog.open)dialog.close();
      openInvite('login','Para sincronizar, entre ou crie sua conta Lume.');
      return;
    }
    say('Sincronizando…',true);
    try{
      const result=await busy(button,'Sincronizando…',()=>window.desktop.cloudSync());
      if(result?.error)say(result.error);else say(result?.message||'Pronto.',true);
      if(result&&(result.down||result.conflicts))window.lumeRetroUi?.refresh(false);
    }catch(error){say(clean(error))}
    refresh();
  }
  q('#cloudLoginForm').addEventListener('submit',event=>{event.preventDefault();auth(false)});
  q('#cloudRegister').addEventListener('click',()=>auth(true));
  q('#cloudLogout').addEventListener('click',async()=>{render(await window.desktop.cloudLogout());say('Você saiu da conta neste PC. Os saves continuam no PC e na nuvem.',true)});
  q('#cloudSyncDialog').addEventListener('click',event=>syncNow(event.currentTarget));
  q('#cloudSyncNow').addEventListener('click',event=>syncNow(event.currentTarget));
  q('#cloudApproveForm').addEventListener('submit',async event=>{
    event.preventDefault();
    const input=q('#cloudCode'),button=event.currentTarget.querySelector('button');
    say('Conectando o aparelho…',true);
    try{
      const result=await busy(button,'Conectando…',()=>window.desktop.cloudApprove(input.value));
      input.value='';say('Pronto! O aparelho "'+result.device+'" está conectado à conta '+current.email+'. Pode voltar para o PS4.',true);
      loadDevices();
    }catch(error){say(clean(error))}
  });
  q('#cloudCode').addEventListener('input',event=>{event.target.value=event.target.value.toUpperCase().replace(/[^A-Z0-9 -]/g,'')});
  q('#cloudOpen').addEventListener('click',()=>{
    if(!current.connected){openInvite('login');return}
    say('');refresh();dialog.showModal();q('#cloudCode').focus();
  });
  q('[data-cloud-close]').addEventListener('click',()=>dialog.close());

  // ---------- Configurações › Conta Lume
  const settingsStatus=(text,ok)=>{const p=q('#accountStatus');p.textContent=text||'';p.classList.toggle('ok',Boolean(ok))};
  const dateText=value=>{const d=value?new Date(value):null;return d&&!isNaN(d)?d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric'}):''};
  function renderSettings(){
    q('#accountSignedOut').hidden=Boolean(current.connected);
    q('#accountSignedIn').hidden=!current.connected;
    q('#accountEmail').textContent=current.email||'';
  }
  function renderDevices(list){
    const ul=q('#accountDevices');ul.replaceChildren();
    if(!list.length){const li=document.createElement('li');li.className='account-device empty';li.textContent='Nenhum aparelho conectado por código ainda.';ul.append(li);return}
    for(const device of list){
      const li=document.createElement('li');li.className='account-device';li.dataset.deviceId=device.id;
      const info=document.createElement('div');
      const name=document.createElement('strong');name.textContent=device.name||'Aparelho';
      const meta=document.createElement('small');
      meta.textContent=['conectado em '+(dateText(device.createdAt)||'—'),device.lastSeen?'visto por último em '+dateText(device.lastSeen):'ainda não usou a nuvem'].join(' · ');
      info.append(name,meta);
      const button=document.createElement('button');button.type='button';button.className='danger-button focusable';button.textContent='Desconectar';
      button.dataset.revoke=device.id;
      button.addEventListener('click',()=>revokeDevice(device,button));
      li.append(info,button);ul.append(li);
    }
  }
  async function loadDevices(){
    if(!current.connected)return;
    settingsStatus('Buscando aparelhos…');
    try{const r=await window.desktop.cloudDevices();renderDevices(r.devices);settingsStatus('')}
    catch(error){settingsStatus(clean(error));refresh()}
  }
  async function revokeDevice(device,button){
    if(!confirm('Desconectar "'+(device.name||'Aparelho')+'" da conta Lume?\n\nEle para de sincronizar na hora. Para usar a nuvem nele de novo, é só conectar com um novo código.'))return;
    try{
      const r=await busy(button,'Desconectando…',()=>window.desktop.cloudRevoke(device.id));
      renderDevices(r.devices);settingsStatus('"'+(device.name||'Aparelho')+'" foi desconectado da sua conta.',true);
    }catch(error){settingsStatus(clean(error));refresh()}
  }
  q('#accountOpenInvite').addEventListener('click',()=>{q('#settingsDialog').close();openInvite('login')});
  q('#accountLogout').addEventListener('click',async()=>{
    render(await window.desktop.cloudLogout());
    q('#accountDevices').replaceChildren();
    settingsStatus('Você saiu da conta neste PC. Os saves continuam no PC e na nuvem.',true);
  });
  q('#accountRefreshDevices').addEventListener('click',loadDevices);
  q('#openSettings').addEventListener('click',async()=>{settingsStatus('');await refresh();loadDevices()});

  refresh();
  window.lumeCloudUi={refresh,render,openInvite,loadDevices,get status(){return current},get inviteMode(){return inviteMode}};
})();
