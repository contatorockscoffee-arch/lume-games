// Conta Lume e saves na nuvem. A rede fica no processo principal (cloud-sync.js).
// Entrar e criar conta: só na tela de entrada (shell.js). Ajustes › Conta Lume tem o e-mail, sincronizar, sair, conectar por
// código e os aparelhos conectados (GET /devices, POST /devices/revoke).
(function(){
  if(!window.desktop?.cloudStatus)return;
  const q=s=>document.querySelector(s);
  const message=q('#cloudMessage');
  let current={connected:false};
  const clean=error=>String(error?.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
  const say=(text,ok)=>{message.textContent=text||'';message.classList.toggle('ok',Boolean(ok))};
  const when=at=>at?new Date(at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):'';

  function render(status){
    current=status||current;
    const s=current,last=s.last||{};
    const dot=q('#cloudDot');
    dot.className='cloud-dot'+(s.syncing?' busy':s.connected?(last.failed?' error':' on'):'');
    q('#cloudSyncNow').disabled=Boolean(s.syncing);
    q('#cloudSyncDialog').disabled=Boolean(s.syncing);
    let text;
    if(!s.connected)text=last.message||'Entre na conta Lume para guardar seus saves.';
    else if(s.syncing)text='Sincronizando…';
    else if(last.at)text=last.message+' Última sincronização às '+when(last.at)+'.';
    else text='Sincroniza ao abrir o Lume e ao fechar um jogo.';
    q('#cloudTitle').textContent='Saves na nuvem';
    q('#cloudStatusText').textContent=text;
    renderSettings();
  }
  async function refresh(){try{render(await window.desktop.cloudStatus())}catch{}}
  window.desktop.onCloudStatus(render);

  async function busy(button,label,fn){
    const old=button.textContent;button.disabled=true;button.textContent=label;
    try{return await fn()}finally{button.disabled=false;button.textContent=old}
  }

  // ---------- sincronizar e conectar por código
  document.addEventListener('lume-archive-login',()=>{window.desktop.archiveSyncSession?.().catch(()=>{})});
  async function syncNow(button){
    if(!current.connected)return;
    say('Sincronizando…',true);
    try{
      const result=await busy(button,'Sincronizando…',()=>window.desktop.cloudSync());
      if(result?.error)say(result.error);else say(result?.message||'Pronto.',true);
      if(result&&(result.down||result.conflicts))window.lumeRetroUi?.refresh(false);
    }catch(error){say(clean(error))}
    refresh();
  }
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
  q('#cloudOpen').addEventListener('click',()=>window.lumeAjustes.abrir('conta'));

  // ---------- Ajustes › Conta Lume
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
    if(!await window.lumeDialogo.confirmar('Desconectar "'+(device.name||'Aparelho')+'" da conta Lume?\n\nEle para de sincronizar na hora. Para usar a nuvem nele de novo, é só conectar com um novo código.',{ok:'Desconectar',perigo:true}))return;
    try{
      const r=await busy(button,'Desconectando…',()=>window.desktop.cloudRevoke(device.id));
      renderDevices(r.devices);settingsStatus('"'+(device.name||'Aparelho')+'" foi desconectado da sua conta.',true);
    }catch(error){settingsStatus(clean(error));refresh()}
  }
  q('#accountLogout').addEventListener('click',async()=>{
    render(await window.desktop.cloudLogout());
    q('#accountDevices').replaceChildren();
    settingsStatus('Você saiu da conta neste PC. Os saves continuam no PC e na nuvem.',true);
  });
  q('#accountRefreshDevices').addEventListener('click',loadDevices);

  refresh();
  window.lumeCloudUi={refresh,render,loadDevices,get status(){return current}};
})();
