// 2.5.0: avatar no cabeçalho, perfil (salvo na conta Lume) e Comunidade em salas de bate-papo (estilo mIRC).
// Servidor: lume-api /profile, /users, /rooms*, /messages*, /block (pelo processo principal, cloud-sync.js).
// Salas: só texto, emoji e reações (sem imagens). Clique em alguém para conversar no privado.
// O e-mail nunca aparece aqui; a idade só aparece no próprio perfil.
(function(){
  if(!window.desktop?.cloudCommunity||!window.lumeAvatars)return;
  const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)];
  const esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const clean=e=>String(e?.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
  const say=(t,err)=>typeof showToast==='function'?showToast(t,err):console.log(t);
  const api=(action,args)=>window.desktop.cloudCommunity(action,args);
  const CACHE='lume-perfil-v1',ROOM_KEY='lume-sala-v1';
  const COLORS=['#63e6ff','#a35cff','#ff6fd0','#50fa7b','#ffbe44','#ff7b8f','#32a8ff','#e9f2ff'];
  const CONSOLES=['','PS4','PS5','PS3','PS2','PS1','PSP','PS Vita','Nintendo Switch','Wii U','Wii','GameCube','Nintendo 64','SNES','NES','Game Boy','GBA','Nintendo DS','3DS','Mega Drive','Master System','Dreamcast','Saturn','Xbox','Xbox 360','Xbox Series','PC','Arcade','Celular'];
  const EMOJIS='😀 😂 🤣 😊 😍 😎 🤔 😮 😢 😡 👍 👎 👏 🙌 🙏 💪 🔥 ✨ ❤️ 💜 💙 💚 🎮 🕹️ 👾 🏆 🎉 🚀 ⭐ ⚡ 💡 ✅ ❌ 😴 🤯 🥳 👀 💬 🍕 ☕'.split(' ');
  let profile=(()=>{try{return JSON.parse(localStorage.getItem(CACHE))||{}}catch{return{}}})();
  let connected=false,account={};   // account: id, admin, rulesAccepted, mutedUntil, banned (2.6.0)
  const avatar=(id,size)=>window.lumeAvatars.svg(window.lumeAvatars.has(id)?id:'lume-controle',size);
  const when=iso=>{if(!iso)return '';const d=new Date(iso),now=new Date();const same=d.toDateString()===now.toDateString();return same?d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})+' '+d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})};
  const seen=u=>u.online?'online agora':u.activeAt?'visto '+when(u.activeAt):'';

  // ---------------------------------------------------------------- cabeçalho
  function renderHeader(){
    const box=q('#accountAvatar');if(!box)return;
    box.innerHTML=connected?avatar(profile.avatar,34):'<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="9" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    const chip=q('#accountChip');
    chip.title=connected?(profile.nickname?'Seu perfil: '+profile.nickname:'Seu perfil'):'Entrar na conta Lume';
    chip.style.setProperty('--ring',profile.color||'var(--luz)');
  }
  async function refreshProfile(){
    if(!connected)return;
    try{const r=await api('profile-get');profile=r.profile||{};account=r.account||{};localStorage.setItem(CACHE,JSON.stringify(profile));renderHeader();window.lumeModeration?.accountChanged(account);window.lumeOwner?.refresh?.()}catch{}
  }
  function setConnected(on){
    const was=connected;connected=Boolean(on);renderHeader();
    if(connected&&!was){refreshProfile();pollBadge()}
    if(!connected){profile={};localStorage.removeItem(CACHE);renderHeader();setBadge(0)}
  }

  // ---------------------------------------------------------------- painel de perfil
  const dlg=q('#profileDialog');
  let draft={};
  function paintDraft(){
    q('#profilePreview').innerHTML=avatar(draft.avatar,92);
    q('#profilePreview').style.setProperty('--ring',draft.color||'var(--luz)');
    for(const b of qa('#avatarGallery [data-avatar]')){const on=b.dataset.avatar===(draft.avatar||'lume-controle');b.classList.toggle('on',on);b.setAttribute('aria-checked',String(on))}
    for(const b of qa('#profileColors [data-color]')){const on=b.dataset.color===(draft.color||COLORS[0]);b.classList.toggle('on',on);b.setAttribute('aria-checked',String(on))}
    q('#profileBioCount').textContent=(q('#profileBio').value.length)+'/160';
  }
  async function openProfile(){
    if(!connected)return;
    q('#avatarGallery').innerHTML=window.lumeAvatars.list.map(a=>'<button type="button" class="avatar-pick focusable" role="radio" data-avatar="'+a.id+'" title="'+esc(a.name)+'" aria-label="'+esc(a.name)+'">'+avatar(a.id,54)+'</button>').join('');
    q('#profileColors').innerHTML=COLORS.map(c=>'<button type="button" class="color-pick focusable" role="radio" data-color="'+c+'" style="--c:'+c+'" aria-label="Cor '+c+'"></button>').join('');
    q('#profileFavorite').innerHTML=CONSOLES.map(c=>'<option value="'+esc(c)+'">'+(c||'—')+'</option>').join('');
    // Os campos ficam travados até o perfil chegar da conta (senão o que a pessoa digitou seria apagado).
    const fields=qa('#profileForm input,#profileForm textarea,#profileForm select,#profileSave,#avatarGallery button,#profileColors button');
    for(const f of fields)f.disabled=true;
    dlg.dataset.loading='1';q('#profileStatus').textContent='Carregando seu perfil…';
    if(!dlg.open)dlg.showModal();
    await refreshProfile();
    for(const f of fields)f.disabled=false;delete dlg.dataset.loading;
    q('#profileAccountId').textContent=account.id||'—';
    // 2.9.0: a conta administradora é a dona (modo dono) e a moderadora; o servidor define o admin pelo ID, nunca pelo e-mail
    const adminNote=q('#profileAdminNote');
    if(adminNote){
      adminNote.hidden=false;
      adminNote.textContent=account.admin
        ?'Esta conta é a administradora: o modo dono (capas e descrições) e a moderação da Comunidade estão ligados.'
        :'Conta comum. Para ser a administradora (dona e moderadora), este ID precisa estar na variável LUME_ADMIN_IDS do servidor: mande-o a quem cuida do servidor.';
    }
    draft={...profile};
    q('#profileWho').textContent=profile.nickname?'Você aparece como "'+profile.nickname+'".':'Escolha um apelido e um avatar para aparecer na Comunidade.';
    q('#profileNickname').value=profile.nickname||'';q('#profileAge').value=profile.age??'';q('#profileFavorite').value=profile.favorite||'';
    q('#profileCity').value=profile.city||'';q('#profileBio').value=profile.bio||'';q('#profileListed').checked=profile.listed!==false;
    q('#profileStatus').textContent='';paintDraft();
    setTimeout(()=>(q('#avatarGallery .on')||q('#profileNickname')).focus(),40);
  }
  q('#avatarGallery').addEventListener('click',e=>{const b=e.target.closest('[data-avatar]');if(b){draft.avatar=b.dataset.avatar;paintDraft()}});
  q('#profileColors').addEventListener('click',e=>{const b=e.target.closest('[data-color]');if(b){draft.color=b.dataset.color;paintDraft()}});
  q('#profileBio').addEventListener('input',paintDraft);
  for(const b of qa('[data-close-profile]'))b.addEventListener('click',()=>dlg.close());
  q('#profileSave').addEventListener('click',async()=>{
    const nick=q('#profileNickname').value.trim();
    if(nick&&nick.length<2){q('#profileStatus').textContent='O apelido precisa ter pelo menos 2 letras.';q('#profileNickname').focus();return}
    const ageRaw=q('#profileAge').value.trim();
    const body={nickname:nick,avatar:draft.avatar||'lume-controle',age:ageRaw===''?null:Number(ageRaw),favorite:q('#profileFavorite').value,city:q('#profileCity').value.trim(),bio:q('#profileBio').value.trim(),color:draft.color||COLORS[0],listed:q('#profileListed').checked};
    const button=q('#profileSave');button.disabled=true;q('#profileStatus').textContent='Salvando na sua conta…';
    try{const r=await api('profile-put',{profile:body});profile=r.profile||body;localStorage.setItem(CACHE,JSON.stringify(profile));renderHeader();dlg.close();say('Perfil salvo!');if(onPage){loadUsers();notice('')}}
    catch(error){q('#profileStatus').textContent=clean(error)}
    finally{button.disabled=false}
  });

  // ---------------------------------------------------------------- Comunidade: salas, pessoas e privado
  let onPage=false,rooms=[],reactions=['👍','❤️','😂','😮','😢','🔥','🎮','👏'],room=localStorage.getItem(ROOM_KEY)||'geral',roomMsgs=[],roomHere=[];
  let users=[],convs=[],chatWith=null,thread=[],pollTimer=0,badgeTimer=0,roomsTimer=0;
  // As listas são lidas de novo a cada poucos segundos: só mexe na tela se algo mudou, e o foco continua no mesmo item.
  const desenhado=new WeakMap();
  function poe(box,html){
    const igual=html.replace(/(id="|url\(#)g[\w-]+/g,'$1');          // o avatar sorteia o nome das cores a cada desenho
    if(desenhado.get(box)===igual&&box.childElementCount)return;
    const foco=document.activeElement,dentro=foco!==box&&box.contains(foco);
    const chave=dentro&&foco.tagName+Object.entries(foco.dataset).map(([k,v])=>'[data-'+k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+'="'+CSS.escape(v)+'"]').join('');
    const i=dentro?[...box.querySelectorAll('button')].indexOf(foco):-1;
    desenhado.set(box,igual);box.innerHTML=html;
    if(dentro){const todos=box.querySelectorAll('button');(box.querySelector(chave)||todos[Math.min(i,todos.length-1)])?.focus({preventScroll:true})}
  }
  function setBadge(n){for(const id of ['#communityBadge','#communityUnread']){const b=q(id);if(b){b.hidden=!n;b.textContent=n>99?'99+':String(n)}}}
  async function pollBadge(){
    clearTimeout(badgeTimer);if(!connected||window.lumeEmulacao.ativo)return;
    try{const r=await api('conversations');convs=r.conversations||[];setBadge(r.unread||0);if(onPage)renderConvs()}catch{}
    badgeTimer=setTimeout(pollBadge,onPage?8000:60000);
  }
  function notice(text){const n=q('#communityNotice');n.hidden=!text;n.innerHTML=text||''}
  function offline(m){return /HTTP 404|ainda não tem essa função/.test(m)?'O servidor do Lume ainda não foi atualizado com a Comunidade.':m}
  // ----- salas
  async function loadRooms(){
    try{
      const r=await api('rooms');rooms=r.rooms||[];if(r.reactions?.length)reactions=r.reactions;
      if(!rooms.some(x=>x.id===room))room='geral';
      renderRooms();
    }catch(error){poe(q('#roomsOfficial'),'<p class="item-count">'+esc(offline(clean(error)))+'</p>')}
  }
  function roomItem(r){return '<button type="button" class="room-item focusable'+(r.id===room&&!chatWith?' on':'')+'" data-room="'+esc(r.id)+'" title="'+esc(r.topic||r.name)+'"><span class="room-hash">#</span><span class="room-name">'+esc(r.name)+'</span>'+(r.here?'<small class="room-here">'+esc(r.here)+'</small>':'')+'</button>'}
  function renderRooms(){
    const off=rooms.filter(r=>r.official),mine=rooms.filter(r=>!r.official);
    poe(q('#roomsOfficial'),off.map(roomItem).join(''));
    poe(q('#roomsUser'),mine.length?mine.map(roomItem).join(''):'<p class="item-count">Nenhuma sala criada ainda.</p>');
  }
  function msgHtml(m,prev){
    const grouped=prev&&prev.author.id===m.author.id&&Date.parse(m.at)-Date.parse(prev.at)<5*60*1000;
    const reacts=m.reactions.map(r=>'<button type="button" class="react-chip'+(r.mine?' mine':'')+'" data-react="'+esc(r.emoji)+'" data-msg="'+esc(m.id)+'">'+esc(r.emoji)+' <b>'+esc(r.count)+'</b></button>').join('');
    return '<div class="room-msg'+(grouped?' grouped':'')+(m.mine?' mine':'')+'" data-id="'+esc(m.id)+'">'+
      (grouped?'<span class="room-msg-gap"></span>':'<span class="avatar-round" data-user="'+esc(m.author.id)+'" title="Conversar no privado">'+avatar(m.author.avatar,36)+'</span>')+
      '<div class="room-msg-body">'+(grouped?'':'<div class="room-msg-head"><strong class="nome-cor" style="--cor:'+esc(m.author.color||'var(--luz)')+'" data-user="'+esc(m.author.id)+'">'+esc(m.author.nickname)+'</strong>'+(m.author.admin?'<span class="mod-tag" title="Moderação do Lume">MOD</span>':'')+'<small>'+when(m.at)+'</small></div>')+
      '<p>'+esc(m.text).replace(/\n/g,'<br>')+'</p>'+(reacts?'<div class="react-row">'+reacts+'</div>':'')+'</div>'+
      '<div class="room-msg-tools"><button type="button" class="ghost-button" data-react-open="'+esc(m.id)+'" title="Reagir">☺+</button>'+(m.mine?'':'<button type="button" class="ghost-button" data-report-room="'+esc(m.id)+'" title="Denunciar">⚑</button>')+(m.mine||rooms.find(r=>r.id===room)?.mine||account.admin?'<button type="button" class="ghost-button" data-del="'+esc(m.id)+'" title="Apagar">🗑</button>':'')+'</div></div>';
  }
  function renderRoom(){
    const r=rooms.find(x=>x.id===room)||{name:room,topic:''};
    q('#roomName').textContent=r.name;q('#roomTopic').textContent=r.topic||'';q('#roomDelete').hidden=!r.mine;
    const box=q('#roomMessages');const atBottom=box.scrollHeight-box.scrollTop-box.clientHeight<60;
    poe(box,roomMsgs.length?roomMsgs.map((m,i)=>msgHtml(m,roomMsgs[i-1])).join(''):'<p class="chat-empty">Ninguém falou nada ainda em #'+esc(r.name)+'. Comece a conversa!</p>');
    if(atBottom||box.dataset.first!=='0'){box.scrollTop=box.scrollHeight;box.dataset.first='0'}
    q('#roomHereCount').textContent=roomHere.length?'('+roomHere.length+')':'';
    poe(q('#roomHere'),roomHere.length?roomHere.map(personRow).join(''):'<p class="item-count">Só você por aqui agora.</p>');
  }
  function personRow(u){return '<button type="button" class="person focusable" data-bloco data-esquerda data-user="'+esc(u.id)+'" title="'+esc((u.bio||'')+(u.bio?' · ':'')+'Conversar no privado')+'"><span class="avatar-round">'+avatar(u.avatar,32)+(u.online?'<i class="online-dot"></i>':'')+'</span><span class="person-text"><strong class="nome-cor" style="--cor:'+esc(u.color||'var(--texto)')+'">'+esc(u.nickname)+(u.admin?' <span class="mod-tag">MOD</span>':'')+'</strong><small>'+esc(u.favorite||seen(u))+'</small></span></button>'}
  async function loadRoom(full){
    const id=room;
    try{
      const after=!full&&roomMsgs.length?roomMsgs.reduce((t,m)=>m.at>t?m.at:t,''):'';
      const r=await api('room-messages',{room:id,after});if(id!==room)return;
      if(full)roomMsgs=r.messages;
      else for(const m of r.messages){const i=roomMsgs.findIndex(x=>x.id===m.id);if(i>=0)roomMsgs[i]=m;else roomMsgs.push(m)}
      roomHere=r.here||[];if(r.reactions?.length)reactions=r.reactions;
      renderRoom();
    }catch(error){if(full)poe(q('#roomMessages'),'<div class="ftp-state erro"><strong>Não abriu a sala.</strong><span>'+esc(offline(clean(error)))+'</span></div>')}
  }
  function openRoom(id){
    room=id;localStorage.setItem(ROOM_KEY,id);roomMsgs=[];roomHere=[];q('#roomMessages').dataset.first='1';
    if(chatWith)closeChat(true);
    renderRooms();renderRoom();loadRoom(true);q('#roomInput').focus({preventScroll:true});
  }
  async function sendRoom(){
    const input=q('#roomInput');const text=input.value.trim();if(!text)return;input.value='';
    try{const r=await api('room-send',{room,text});if(!roomMsgs.some(m=>m.id===r.message.id))roomMsgs.push(r.message);renderRoom();q('#roomMessages').scrollTop=1e9;input.focus({preventScroll:true})}
    catch(error){input.value=text;say(clean(error),true)}
  }
  async function react(id,emoji){
    try{const r=await api('room-react',{room,id,emoji});const i=roomMsgs.findIndex(m=>m.id===id);if(i>=0)roomMsgs[i]=r.message;renderRoom()}catch(error){say(clean(error),true)}
  }
  // ----- pessoas
  async function loadUsers(){
    try{
      const r=await api('users');users=r.users||[];meId=r.me?.id||meId;
      if(!profile.nickname)notice('<span>Você ainda não tem apelido: aparece como "Jogador Lume".</span><button type="button" class="primary-button focusable" data-open-profile>Criar meu perfil</button>');
      q('#usersCount').textContent='('+users.length+')';
      poe(q('#communityUsers'),users.length?users.map(personRow).join(''):'<p class="item-count">Ainda não há outras pessoas.</p>');
    }catch(error){poe(q('#communityUsers'),'<p class="item-count">'+esc(offline(clean(error)))+'</p>')}
  }
  // ----- privado
  function renderConvs(){
    poe(q('#communityConvList'),convs.length?convs.map(c=>'<button type="button" class="conv-item focusable'+(chatWith?.id===c.user.id?' on':'')+'" data-bloco data-esquerda data-user="'+esc(c.user.id)+'"><span class="avatar-round">'+avatar(c.user.avatar,36)+(c.user.online?'<i class="online-dot"></i>':'')+'</span>'+
      '<span class="conv-text"><strong>'+esc(c.user.nickname)+'</strong><small>'+(c.mine?'Você: ':'')+esc(c.lastText)+'</small></span><span class="conv-side"><small>'+when(c.lastAt)+'</small>'+(c.unread?'<b class="nav-badge">'+esc(c.unread)+'</b>':'')+'</span></button>').join('')
      :'<p class="item-count">Nenhuma conversa privada ainda.</p>');
  }
  function renderThread(){
    const box=q('#chatMessages');const atBottom=box.scrollHeight-box.scrollTop-box.clientHeight<40;
    poe(box,thread.length?thread.map(m=>'<div class="msg'+(m.mine?' mine':'')+'"><p>'+esc(m.text).replace(/\n/g,'<br>')+'</p><small>'+when(m.at)+(m.mine||String(m.id).startsWith('tmp')?'':' · <button type="button" class="msg-report" data-report-dm="'+esc(m.id)+'" title="Denunciar esta mensagem">Denunciar</button>')+'</small></div>').join(''):'<p class="chat-empty">Diga oi para '+esc(chatWith?.nickname||'')+'!</p>');
    if(atBottom||box.dataset.first!=='0'){box.scrollTop=box.scrollHeight;box.dataset.first='0'}
  }
  async function openChat(userId){
    if(userId===profileSelfId())return;
    const u=users.find(x=>x.id===userId)||roomHere.find(x=>x.id===userId)||convs.find(c=>c.user.id===userId)?.user||roomMsgs.find(m=>m.author.id===userId)?.author;if(!u)return;
    chatWith=u;thread=[];q('#chatMessages').dataset.first='1';
    q('#chatPanel').hidden=false;q('#roomPanel').hidden=true;
    q('#chatAvatar').innerHTML=avatar(u.avatar,44);q('#chatAvatar').style.setProperty('--ring',u.color||'var(--luz)');
    q('#chatName').textContent=u.nickname;q('#chatMeta').textContent=[u.favorite,seen(u)].filter(Boolean).join(' · ')||'conversa privada';
    renderThread();renderConvs();renderRooms();
    await loadThread(true);q('#chatInput').focus({preventScroll:true});
  }
  let meId='';
const profileSelfId=()=>meId;
  async function loadThread(full){
    if(!chatWith)return;const who=chatWith.id;
    try{
      const after=!full&&thread.length?thread[thread.length-1].at:'';
      const r=await api('thread',{user:who,after});if(chatWith?.id!==who)return;
      thread=full?r.messages:[...thread,...r.messages.filter(m=>!thread.some(t=>t.id===m.id))];
      chatWith={...chatWith,...r.user};
      q('#chatBlock').textContent=r.blocked?'Desbloquear':'Bloquear';q('#chatBlock').dataset.blocked=r.blocked?'1':'';
      q('#chatInput').disabled=Boolean(r.blocked||r.blockedMe);
      q('#chatInput').placeholder=r.blocked?'Você bloqueou essa pessoa.':r.blockedMe?'Essa pessoa não está recebendo mensagens.':'Escreva uma mensagem… (Enter envia, Shift+Enter pula linha)';
      renderThread();
      if(full)pollBadge();
    }catch(error){if(full)say(clean(error),true)}
  }
  function closeChat(silent){chatWith=null;q('#chatPanel').hidden=true;q('#roomPanel').hidden=false;renderConvs();renderRooms();if(!silent)loadRoom(true)}
  async function sendChat(){
    const input=q('#chatInput');const text=input.value.trim();if(!text||!chatWith||input.disabled)return;
    input.value='';
    const temp={id:'tmp'+Date.now(),mine:true,text,at:new Date().toISOString()};thread=[...thread,temp];renderThread();
    try{const r=await api('send',{to:chatWith.id,text});thread=thread.map(m=>m===temp?r.message:m);renderThread();q('#chatMessages').scrollTop=1e9;input.focus({preventScroll:true});pollBadge()}
    catch(error){thread=thread.filter(m=>m!==temp);renderThread();input.value=text;say(clean(error),true)}
  }
  // ----- emojis (inserir no texto) e reações
  const picker=q('#emojiPicker');let pickerFor=null;
  function openPicker(anchor,mode){
    pickerFor=mode;
    const list=mode.react?reactions:EMOJIS;
    picker.innerHTML=list.map(e=>'<button type="button" data-emoji="'+esc(e)+'">'+esc(e)+'</button>').join('');
    picker.hidden=false;picker.classList.toggle('react',Boolean(mode.react));
    const a=anchor.getBoundingClientRect(),p=picker.offsetParent?.getBoundingClientRect()||{left:0,top:0};
    picker.style.left=Math.max(8,a.left-p.left-8)+'px';picker.style.top=(a.top-p.top-picker.offsetHeight-8)+'px';
  }
  picker.addEventListener('click',e=>{
    const b=e.target.closest('[data-emoji]');if(!b||!pickerFor)return;
    if(pickerFor.react)react(pickerFor.react,b.dataset.emoji);
    else{const t=q('#'+pickerFor.input);const s=t.selectionStart??t.value.length;t.value=t.value.slice(0,s)+b.dataset.emoji+t.value.slice(t.selectionEnd??s);t.focus();t.selectionStart=t.selectionEnd=s+b.dataset.emoji.length}
    picker.hidden=true;pickerFor=null;
  });
  document.addEventListener('click',e=>{if(!picker.hidden&&!e.target.closest('#emojiPicker,[data-emoji-for],[data-react-open]')){picker.hidden=true;pickerFor=null}});
  // ----- eventos
  q('#roomForm').addEventListener('submit',e=>{e.preventDefault();sendRoom()});
  q('#chatForm').addEventListener('submit',e=>{e.preventDefault();sendChat()});
  for(const [id,fn] of [['#roomInput',sendRoom],['#chatInput',sendChat]])q(id).addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();fn()}e.stopPropagation()});
  q('#chatBack').addEventListener('click',()=>closeChat());
  q('#chatBlock').addEventListener('click',async()=>{
    if(!chatWith)return;const blocking=!q('#chatBlock').dataset.blocked;
    if(blocking&&!await window.lumeDialogo.confirmar('Bloquear '+chatWith.nickname+'?\nVocês não vão mais trocar mensagens e as mensagens dele(a) somem das salas para você.',{ok:'Bloquear',perigo:true}))return;
    try{await api('block',{id:chatWith.id,blocked:blocking});say(blocking?'Pessoa bloqueada.':'Pessoa desbloqueada.');await loadThread(true);loadUsers()}catch(error){say(clean(error),true)}
  });
  q('#roomDelete').addEventListener('click',async()=>{
    const r=rooms.find(x=>x.id===room);if(!r?.mine||!await window.lumeDialogo.confirmar('Apagar a sala #'+r.name+'?\nTodas as mensagens dela somem.',{ok:'Apagar',perigo:true}))return;
    try{await api('room-delete',{room});say('Sala apagada.');room='geral';await loadRooms();openRoom('geral')}catch(error){say(clean(error),true)}
  });
  q('#roomCreateOpen').addEventListener('click',()=>{q('#roomCreateForm').hidden=false;q('#roomCreateName').focus()});
  q('#roomCreateCancel').addEventListener('click',()=>{q('#roomCreateForm').hidden=true});
  q('#roomCreateForm').addEventListener('submit',async e=>{
    e.preventDefault();const name=q('#roomCreateName').value.trim(),topic=q('#roomCreateTopic').value.trim();
    try{const r=await api('room-create',{name,topic});q('#roomCreateForm').hidden=true;q('#roomCreateName').value='';q('#roomCreateTopic').value='';await loadRooms();openRoom(r.room.id);say('Sala #'+r.room.name+' criada!')}
    catch(error){say(clean(error),true)}
  });
  for(const id of ['#roomCreateName','#roomCreateTopic'])q(id).addEventListener('keydown',e=>e.stopPropagation());
  q('#communityPage').addEventListener('click',async e=>{
    const emo=e.target.closest('[data-emoji-for]');if(emo){openPicker(emo,{input:emo.dataset.emojiFor});return}
    const ro=e.target.closest('[data-react-open]');if(ro){openPicker(ro,{react:ro.dataset.reactOpen});return}
    const rc=e.target.closest('[data-react]');if(rc){react(rc.dataset.msg,rc.dataset.react);return}
    const del=e.target.closest('[data-del]');if(del){if(await window.lumeDialogo.confirmar('Apagar esta mensagem?',{ok:'Apagar',perigo:true}))api('room-delete-message',{room,id:del.dataset.del}).then(()=>{roomMsgs=roomMsgs.filter(m=>m.id!==del.dataset.del);renderRoom()}).catch(error=>say(clean(error),true));return}
    const rm=e.target.closest('[data-room]');if(rm){openRoom(rm.dataset.room);return}
    const u=e.target.closest('[data-user]');if(u){openChat(u.dataset.user);return}
    if(e.target.closest('[data-open-profile]'))openProfile();
  });
  q('#communityProfile').addEventListener('click',openProfile);
  function tick(){clearTimeout(pollTimer);if(!onPage)return;if(chatWith)loadThread(false);else loadRoom(false);pollTimer=setTimeout(tick,3000)}
  function roomsTick(){clearTimeout(roomsTimer);if(!onPage)return;loadRooms();loadUsers();roomsTimer=setTimeout(roomsTick,30000)}
  async function visible(on){
    onPage=on;
    if(on){
      const antes=chatWith;
      if(!connected){poe(q('#roomMessages'),'<div class="ftp-state"><span>Entre na sua conta Lume para ver a Comunidade.</span></div>');return}
      if(window.lumeModeration&&!(await window.lumeModeration.gate()))return;   // regras ainda não aceitas ou conta banida
      await loadRooms();
      if(chatWith===antes)openRoom(room);                                      // já escolheu uma pessoa enquanto carregava: fica nela
      roomsTick();pollBadge();tick();
    }else{clearTimeout(pollTimer);clearTimeout(roomsTimer);picker.hidden=true}
  }
  // Modo emulação: a Comunidade sai da memória e, na volta, abre na mesma sala ou conversa.
  let voltarPara='',abrindo=Promise.resolve();
  window.lumeEmulacao.peca({
    solta(){voltarPara=chatWith?.id||'';clearTimeout(badgeTimer);chatWith=null;roomMsgs=[];roomHere=[];users=[];thread=[];for(const id of ['#roomMessages','#chatMessages','#roomHere'])q(id)?.replaceChildren()},
    volta(){pollBadge()}
  });
  function back(){if(!picker.hidden){picker.hidden=true;return true}if(chatWith){closeChat();return true}return false}

  // ---------------------------------------------------------------- ligações
  q('#accountChip').addEventListener('click',e=>{e.stopImmediatePropagation();openProfile()},true);
  if(window.desktop.cloudStatus){
    window.desktop.cloudStatus().then(s=>setConnected(s?.connected)).catch(()=>setConnected(false));
    window.desktop.onCloudStatus?.(s=>{if(s&&typeof s.connected==='boolean')setConnected(s.connected)});
  }
  // 2.6.0: em Big Picture a Comunidade termina acima da legenda dos botões (altura medida de verdade).
  const hints=q('#bpHints');if(hints&&window.ResizeObserver)new ResizeObserver(()=>document.body.style.setProperty('--bp-hints-h',(hints.offsetHeight||0)+'px')).observe(hints);
  renderHeader();
  window.lumeProfile={open:openProfile,refresh:refreshProfile,get profile(){return profile},get account(){return account},get connected(){return connected}};
  window.lumeCommunity={visible:on=>abrindo=visible(on),async pronta(){await abrindo;if(voltarPara){await loadUsers();await openChat(voltarPara)}voltarPara=''},back,openChat,closeChat,openRoom,loadUsers,loadRooms,pollBadge,loadThread,loadRoom,get rooms(){return rooms},get room(){return room},get roomMessages(){return roomMsgs},get here(){return roomHere},
    get users(){return users},get conversations(){return convs},get thread(){return thread},get chatWith(){return chatWith}};
})();
