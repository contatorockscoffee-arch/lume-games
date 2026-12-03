// 2.3.0: Configurações › Emuladores (jogar com, pasta das ROMs, emuladores de PC e núcleos) e contagem de capas.
// Usa as mesmas funções da aba Emuladores (retro.js); nada novo no processo principal.
(function(){
  const q=(s,r=document)=>r.querySelector(s);
  const esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const clean=e=>String(e?.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
  const say=(t,err)=>typeof showToast==='function'?showToast(t,err):console.log(t);
  const box=q('#emuSettings');if(!box||!window.desktop?.retroControls)return;
  const BIOS=new Set(['ps2','xbox']);
  let library=null,loading=null,videoPrefs={};
  // 2.4.0: Tamanho da imagem (0 original, 1 pixels inteiros, 2 esticar — iguais ao PS4) e Abertura do console.
  const SCALE_NAMES=['Proporção original','Pixels inteiros','Esticar na tela'];
  const INTRO_NOTE={bios:'com a BIOS do seu console',ipl:'com o IPL.bin do seu GameCube'};
  function videoControls(c){
    const v=videoPrefs[c.id];const sup=v?.support||c.video||{scales:[]};
    if(!sup.scales?.length)return '';
    const select='<label class="emu-set-video"><span>Imagem</span><select class="focusable" data-emuset-scale="'+esc(c.id)+'" aria-label="Tamanho da imagem: '+esc(c.name)+'">'+
      sup.scales.map(s=>'<option value="'+s+'"'+((v?.scale??0)===s?' selected':'')+'>'+SCALE_NAMES[s]+'</option>').join('')+'</select></label>';
    const intro=sup.intro?'<label class="emu-set-intro" title="Mostra a abertura original do console '+esc(INTRO_NOTE[sup.intro]||'')+' (o Lume não traz BIOS)"><input type="checkbox" class="focusable" data-emuset-intro="'+esc(c.id)+'"'+(v?.intro!==false?' checked':'')+'> Abertura</label>':'';
    return select+intro;
  }

  async function lib(force){
    if(!force&&library)return library;
    if(!force&&window.lumeRetroUi?.library?.consoles)return library=window.lumeRetroUi.library;
    if(!loading)loading=window.desktop.retroLibrary().then(r=>{library=r;return r}).finally(()=>{loading=null});
    return loading;
  }
  async function renderControls(){
    let s;try{s=await window.desktop.retroControls()}catch{return}
    const chip=(v,l)=>'<button type="button" class="filter-chip focusable" data-emuset-ctl="'+v+'" aria-pressed="'+(s.modo===v)+'">'+l+'</button>';
    q('#emuSetControls').innerHTML=chip('auto','Automático')+chip('controle','Controle')+chip('teclado','Teclado');
    q('#emuSetPad').textContent=(s.padName?'Controle reconhecido: '+s.padName+'. ':'Nenhum controle reconhecido ainda (aperte um botão do controle com o Lume aberto). ')+'Agora: '+(s.efetivo==='controle'?'controle':'teclado')+'.';
  }
  async function renderConsoles(force){
    let r;try{r=await lib(force)}catch(error){q('#emuSetExternalRows').innerHTML='<p class="item-count">'+esc(clean(error))+'</p>';return}
    try{videoPrefs=await window.desktop.retroVideoGet()}catch{videoPrefs={}}
    q('#emuSetRoot').textContent=r.romRoot||'—';
    const consoles=r.consoles||[];
    const ext=consoles.filter(c=>c.kind==='external'),web=consoles.filter(c=>c.kind==='web');
    q('#emuSetExternalCount').textContent=ext.length;q('#emuSetCoresCount').textContent=web.length;
    q('#emuSetExternalRows').innerHTML=ext.map(c=>{
      const name=c.emulator?.name||'—';
      const actions=(c.emulator?.name?'<button type="button" class="ghost-button focusable" data-emuset="open-emu" data-id="'+esc(c.id)+'">Configurar</button>':'<span class="item-count">sem emulador incluído</span>')+
        (BIOS.has(c.id)?'<button type="button" class="ghost-button focusable" data-emuset="bios" data-id="'+esc(c.id)+'">Pasta da BIOS</button>':'');
      return '<div class="emu-set-row"><span class="emu-set-tag" style="--c:'+esc(c.color||'#63e6ff')+'">'+esc(c.short)+'</span><span class="emu-set-name"><b>'+esc(c.name)+'</b><small>'+esc(name)+'</small></span><span class="emu-set-actions">'+videoControls(c)+actions+'</span></div>';
    }).join('');
    q('#emuSetCoresRows').innerHTML=web.map(c=>'<div class="emu-set-row"><span class="emu-set-tag" style="--c:'+esc(c.color||'#63e6ff')+'">'+esc(c.short)+'</span><span class="emu-set-name"><b>'+esc(c.name)+'</b><small>núcleo '+esc(c.core||'—')+'</small></span><span class="emu-set-actions">'+videoControls(c)+'</span></div>').join('');
  }
  box.addEventListener('change',async event=>{
    const scale=event.target.closest('[data-emuset-scale]'),intro=event.target.closest('[data-emuset-intro]');
    try{
      if(scale){const r=await window.desktop.retroVideoSet(scale.dataset.emusetScale,{scale:Number(scale.value)});videoPrefs[scale.dataset.emusetScale]=r;say('Imagem: '+SCALE_NAMES[r.scale]+'.')}
      if(intro){const r=await window.desktop.retroVideoSet(intro.dataset.emusetIntro,{intro:intro.checked});videoPrefs[intro.dataset.emusetIntro]=r;say(r.intro?'A abertura do console aparece quando houver a sua BIOS.':'A abertura do console será pulada.')}
    }catch(error){say(clean(error),true)}
  });
  box.addEventListener('click',async event=>{
    const ctl=event.target.closest('[data-emuset-ctl]');
    if(ctl){await window.desktop.retroControlsSet(ctl.dataset.emusetCtl);return renderControls()}
    const b=event.target.closest('[data-emuset]');if(!b)return;
    try{
      if(b.dataset.emuset==='open-root')await window.desktop.retroOpenFolder('');
      if(b.dataset.emuset==='pick-root'){const r=await window.desktop.retroPickRoot();if(r?.ok){await renderConsoles(true);window.lumeRetroUi?.refresh?.(true)}}
      if(b.dataset.emuset==='bios')await window.desktop.retroOpenBiosFolder(b.dataset.id);
      if(b.dataset.emuset==='open-emu'){b.disabled=true;await window.desktop.retroOpenEmulator(b.dataset.id);say('Abrindo o emulador para configurar…');setTimeout(()=>{b.disabled=false},2500)}
    }catch(error){b.disabled=false;say(clean(error),true)}
  });
  function enter(){renderControls();renderConsoles(false);window.lumeCovers?.stats()}
  window.lumeNav?.onChange(view=>{if(view==='configuracoes')enter()});
  window.lumeSettingsExtra={enter};
  // 2.3.0: pré-carrega a biblioteca de Games/Emuladores com o app parado (como o PS4 faz), para a 1ª visita à aba abrir na hora.
  const idle=window.requestIdleCallback||(fn=>setTimeout(fn,1));
  setTimeout(()=>idle(()=>{if(!window.lumeRetroUi?.library)window.lumeRetroUi?.refresh?.(false)},{timeout:4000}),3500);
})();
