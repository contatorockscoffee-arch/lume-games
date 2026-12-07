// 1.9.0: controle e teclado, igual ao PS4.
//   Direcional/analógico ou setas ... anda entre os itens da tela (nunca entra no cabeçalho)
//   Cruz/A ou Enter ................. abre / confirma (num campo de texto, abre o teclado na tela)
//   Bola/B ou Esc ................... volta (fecha janela, teclado, sai do console no modo emulação)
//   Quadrado/X ou Ctrl+F ............ busca da aba
//   Triângulo/Y ..................... em listas de opção, volta o valor; no teclado na tela, espaço
//   L1/R1 ou Ctrl+Shift+Tab/Ctrl+Tab  troca de aba
//   L2/R2 ou Page Up/Page Down ...... pula de letra (A–Z)
//   Options/Start ou F11 ............ entra/sai do modo Big Picture
// O teclado na tela (como o do PS4) não some depois da primeira letra: fica aberto até OK ou Bola.
(function(){
  const FOCUSABLE='button,a[href],input:not([type=hidden]),select,textarea,[tabindex]:not([tabindex="-1"])';
  const TEXT_TYPES=new Set(['text','search','email','password','url','tel','number','']);
  const isText=el=>el&&((el.tagName==='INPUT'&&TEXT_TYPES.has((el.getAttribute('type')||'').toLowerCase()))||el.tagName==='TEXTAREA');
  const visible=el=>{if(!el.getClientRects().length)return false;const s=getComputedStyle(el);return s.visibility!=='hidden'&&s.display!=='none'};

  // ---------------------------------------------------------------- área ativa e navegação espacial
  function scope(){
    if(osk.open)return oskEl;
    const dialogs=[...document.querySelectorAll('dialog[open]')];
    if(dialogs.length)return dialogs[dialogs.length-1];
    const gate=document.getElementById('loginGate');
    if(gate&&document.body.classList.contains('gate-on'))return gate;
    return document.body;
  }
  function candidates(root){
    return [...root.querySelectorAll(FOCUSABLE)].filter(el=>!el.disabled&&!el.closest('.topbar,#letterRail,[hidden],dialog:not([open])')&&
      (root===oskEl||!el.closest('#osk'))&&(root!==document.body||!el.closest('#loginGate'))&&visible(el));
  }
  function focusEl(el){
    if(!el)return;
    el.focus({preventScroll:true});
    el.scrollIntoView({block:'nearest',inline:'nearest'});
    document.dispatchEvent(new CustomEvent('lume-focus',{detail:el}));
  }
  function firstIn(root){
    const list=candidates(root);if(!list.length)return null;
    const prefer=list.find(el=>el.matches('.media-card,.console-card,.retro-card,.osk-key'));
    if(prefer&&root===document.body)return prefer;
    return list.sort((a,b)=>{const ra=a.getBoundingClientRect(),rb=b.getBoundingClientRect();return (ra.top-rb.top)||(ra.left-rb.left)})[0];
  }
  function move(dir){
    const root=scope(),list=candidates(root),cur=document.activeElement;
    if(!cur||cur===document.body||!list.includes(cur)){focusEl(firstIn(root));return true}
    const a=cur.getBoundingClientRect(),ax=a.left+a.width/2,ay=a.top+a.height/2;
    let best=null,bestScore=Infinity;
    for(const el of list){
      if(el===cur)continue;
      const b=el.getBoundingClientRect(),bx=b.left+b.width/2,by=b.top+b.height/2;
      let primary,ortho;
      if(dir==='right'||dir==='left'){
        primary=dir==='right'?bx-ax:ax-bx;if(primary<=2)continue;
        if(dir==='right'&&b.left<a.left+2)continue;if(dir==='left'&&b.right>a.right-2)continue;
        ortho=Math.max(0,Math.max(a.top,b.top)-Math.min(a.bottom,b.bottom));
        if(ortho===0)ortho=Math.abs(by-ay)*.15;
      }else{
        primary=dir==='down'?by-ay:ay-by;if(primary<=2)continue;
        if(dir==='down'&&b.top<a.top+2)continue;if(dir==='up'&&b.bottom>a.bottom-2)continue;
        ortho=Math.max(0,Math.max(a.left,b.left)-Math.min(a.right,b.right));
        if(ortho===0)ortho=Math.abs(bx-ax)*.15;
      }
      const score=primary+ortho*3;
      if(score<bestScore){bestScore=score;best=el}
    }
    if(best){focusEl(best);return true}
    return false;
  }

  // ---------------------------------------------------------------- teclado na tela
  const ROWS=[['1','2','3','4','5','6','7','8','9','0'],['q','w','e','r','t','y','u','i','o','p'],['a','s','d','f','g','h','j','k','l','ç'],['z','x','c','v','b','n','m','@','.','-']];
  const oskEl=document.createElement('div');
  oskEl.id='osk';oskEl.className='osk';oskEl.hidden=true;oskEl.setAttribute('role','dialog');oskEl.setAttribute('aria-label','Teclado na tela');
  oskEl.innerHTML='<div class="osk-head"><span class="osk-label"></span><div class="osk-preview"><span class="osk-text"></span><i class="osk-caret"></i></div></div>'+
    ROWS.map(r=>'<div class="osk-row">'+r.map(k=>'<button type="button" class="osk-key" data-key="'+k+'">'+k+'</button>').join('')+'</div>').join('')+
    '<div class="osk-row"><button type="button" class="osk-key wide" data-act="shift">Maiúsc.</button><button type="button" class="osk-key" data-key="_">_</button><button type="button" class="osk-key space" data-act="space">Espaço</button><button type="button" class="osk-key wide" data-act="back">Apagar</button><button type="button" class="osk-key wide" data-act="clear">Limpar</button><button type="button" class="osk-key ok" data-act="ok">OK</button></div>'+
    '<p class="osk-help">Cruz/A digita · Quadrado/X apaga · Triângulo/Y espaço · Bola/B ou OK fecha</p>';
  document.body.append(oskEl);
  const osk={open:false,input:null,shift:false};
  function oskRefresh(){
    const v=osk.input?.value||'';
    oskEl.querySelector('.osk-text').textContent=osk.input?.type==='password'?'•'.repeat(v.length):v;
    oskEl.classList.toggle('shift',osk.shift);
    for(const key of oskEl.querySelectorAll('[data-key]')){const k=key.dataset.key;key.textContent=osk.shift?k.toUpperCase():k}
  }
  function oskSet(value){
    const input=osk.input;if(!input)return;
    input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));oskRefresh();
  }
  function openKeyboard(input){
    if(!input)return;
    osk.input=input;osk.open=true;osk.shift=false;
    const label=input.getAttribute('aria-label')||input.closest('label')?.querySelector('span')?.textContent||input.placeholder||'Digite';
    oskEl.querySelector('.osk-label').textContent=label;
    oskEl.hidden=false;document.body.classList.add('osk-on');oskRefresh();
    input.scrollIntoView({block:'center'});
    focusEl(oskEl.querySelector('[data-key="a"]'));
  }
  function closeKeyboard(){
    if(!osk.open)return;
    osk.open=false;oskEl.hidden=true;document.body.classList.remove('osk-on');
    const input=osk.input;osk.input=null;
    if(input){input.dispatchEvent(new Event('change',{bubbles:true}));focusEl(input)}
  }
  function oskPress(el){
    if(!el)return;
    const act=el.dataset.act,v=osk.input?.value||'';
    if(el.dataset.key){const k=el.dataset.key;oskSet(v+(osk.shift?k.toUpperCase():k));if(osk.shift){osk.shift=false;oskRefresh()}}
    else if(act==='space')oskSet(v+' ');
    else if(act==='back')oskSet(v.slice(0,-1));
    else if(act==='clear')oskSet('');
    else if(act==='shift'){osk.shift=!osk.shift;oskRefresh()}
    else if(act==='ok'){
      const input=osk.input,form=input?.form;closeKeyboard();
      // Na tela de entrada, OK na última senha já envia (Entrar / Criar conta).
      const last=input&&input.closest('#loginGate')&&(input.id==='gatePassword2'||(input.id==='gatePassword'&&document.getElementById('gateConfirmField').hidden));
      if(last&&form)form.requestSubmit();
    }
  }
  oskEl.addEventListener('click',event=>{const key=event.target.closest('.osk-key');if(key)oskPress(key)});
  oskEl.addEventListener('mousedown',event=>event.preventDefault());

  // ---------------------------------------------------------------- ações comuns (controle e teclado)
  const shell=()=>window.lumeShell||{};
  function back(){
    if(osk.open){closeKeyboard();return true}
    const dialogs=[...document.querySelectorAll('dialog[open]')];
    if(dialogs.length){
      const d=dialogs[dialogs.length-1];
      const close=d.querySelector('.dialog-close,[data-close],[data-close-details]');
      if(close){close.click();return true}
      const cancel=new Event('cancel',{cancelable:true});d.dispatchEvent(cancel);if(!cancel.defaultPrevented)d.close();
      return true;
    }
    return Boolean(shell().back?.());
  }
  function accept(){
    const el=document.activeElement;
    if(osk.open){if(el?.closest('#osk'))oskPress(el);return}
    if(!el||el===document.body){move('down');return}
    if(isText(el)){openKeyboard(el);return}
    if(el.tagName==='SELECT'){cycle(el,1);return}
    if(el.tagName==='INPUT'&&el.type==='range'){nudge(el,1);return}
    el.click();
  }
  function alternate(){
    const el=document.activeElement;
    if(osk.open){oskSet((osk.input?.value||'')+' ');return}
    if(el?.tagName==='SELECT')cycle(el,-1);
    else if(el?.tagName==='INPUT'&&el.type==='range')nudge(el,-1);
  }
  function cycle(select,dir){
    const n=select.options.length;if(!n)return;
    let i=select.selectedIndex;for(let k=0;k<n;k++){i=(i+dir+n)%n;if(!select.options[i].disabled)break}
    select.selectedIndex=i;select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function nudge(range,dir){
    const step=Number(range.step)||1;range.value=String(Number(range.value)+dir*step);
    range.dispatchEvent(new Event('input',{bubbles:true}));range.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function square(){
    if(osk.open){oskSet((osk.input?.value||'').slice(0,-1));return}
    const input=shell().search?.();
    if(input&&padActive)openKeyboard(input);
  }

  // ---------------------------------------------------------------- teclado físico
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented)return;
    const el=document.activeElement,typing=isText(el);
    if(event.key==='Tab'&&event.ctrlKey){event.preventDefault();if(!document.body.classList.contains('gate-on'))window.lumeNav?.step(event.shiftKey?-1:1);return}
    if(event.key==='F11'){event.preventDefault();shell().toggleBigPicture?.();return}
    if((event.key==='f'||event.key==='F')&&event.ctrlKey){event.preventDefault();shell().search?.();return}
    if(osk.open){
      if(event.key==='Escape'){event.preventDefault();closeKeyboard();return}
    }
    if((event.key==='PageUp'||event.key==='PageDown')&&!typing&&el?.tagName!=='SELECT'){
      if(shell().jumpLetter?.(event.key==='PageDown'?1:-1))event.preventDefault();
      return;
    }
    if(event.key==='Escape'&&!document.querySelector('dialog[open]')){if(shell().back?.())event.preventDefault();return}
    const dirs={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'};
    const dir=dirs[event.key];
    if(!dir||event.altKey||event.ctrlKey||event.metaKey)return;
    if(el?.tagName==='SELECT'||(el?.tagName==='INPUT'&&el.type==='range'))return;
    if(typing&&(dir==='left'||dir==='right'))return;
    if(el?.closest?.('.ftp-table,.explorer-entries,[role=tree]'))return;
    if(move(dir))event.preventDefault();
  });

  // ---------------------------------------------------------------- controle (Gamepad API)
  // Botões no layout padrão: 0 Cruz/A, 1 Bola/B, 2 Quadrado/X, 3 Triângulo/Y, 4 L1, 5 R1, 6 L2, 7 R2,
  // 8 Share/Back, 9 Options/Start, 12–15 direcional.
  let padActive=false;
  const held=new Map();
  const REPEAT={dir:[360,95],trigger:[360,160]};
  function action(name){
    padActive=true;document.body.classList.add('pad-mode');
    const gate=document.body.classList.contains('gate-on');
    switch(name){
      case 'up':case 'down':case 'left':case 'right':move(name);break;
      case 'a':accept();break;
      case 'b':back();break;
      case 'x':square();break;
      case 'y':alternate();break;
      case 'l1':if(!gate&&!osk.open&&!document.querySelector('dialog[open]'))window.lumeNav?.step(-1);break;
      case 'r1':if(!gate&&!osk.open&&!document.querySelector('dialog[open]'))window.lumeNav?.step(1);break;
      case 'l2':if(!osk.open)shell().jumpLetter?.(-1);break;
      case 'r2':if(!osk.open)shell().jumpLetter?.(1);break;
      case 'start':if(osk.open)closeKeyboard();else if(!document.querySelector('dialog[open]'))shell().toggleBigPicture?.();break;
    }
  }
  function readPad(pad){
    const b=i=>{const x=pad.buttons[i];return Boolean(x&&(x.pressed||x.value>.5))};
    const ax=pad.axes[0]||0,ay=pad.axes[1]||0;
    return {up:b(12)||ay<-.6,down:b(13)||ay>.6,left:b(14)||ax<-.6,right:b(15)||ax>.6,
      a:b(0),b:b(1),x:b(2),y:b(3),l1:b(4),r1:b(5),l2:b(6),r2:b(7),start:b(9)};
  }
  function poll(now){
    requestAnimationFrame(poll);
    if(!document.hasFocus()||window.lumeBartop?.controla)return;   // conectado ao Bartop: o controle é dele
    const pads=navigator.getGamepads?.()||[];
    const pressed={};
    for(const pad of pads){if(!pad||!pad.connected)continue;const s=readPad(pad);for(const k in s)if(s[k])pressed[k]=true}
    for(const name of ['up','down','left','right','a','b','x','y','l1','r1','l2','r2','start']){
      const on=Boolean(pressed[name]),h=held.get(name);
      if(on&&!h){held.set(name,{since:now,next:now+(['up','down','left','right'].includes(name)?REPEAT.dir[0]:REPEAT.trigger[0])});action(name)}
      else if(on&&h){
        const rep=['up','down','left','right'].includes(name)?REPEAT.dir:(name==='l2'||name==='r2')?REPEAT.trigger:null;
        if(rep&&now>=h.next){h.next=now+rep[1];action(name)}
      }else if(!on&&h)held.delete(name);
    }
  }
  requestAnimationFrame(poll);
  window.addEventListener('mousemove',()=>{if(padActive){padActive=false;document.body.classList.remove('pad-mode')}},{passive:true});
  window.addEventListener('blur',()=>held.clear());

  window.lumePad={move,focusEl,firstIn:()=>firstIn(scope()),openKeyboard,closeKeyboard,back,get keyboardOpen(){return osk.open},get active(){return padActive},_action:action};
})();
