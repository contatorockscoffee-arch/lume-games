// Controle e teclado.
//   Direcional/analógico ou setas ... anda entre os itens da tela (nunca entra no cabeçalho)
//   Cruz/A ou Enter ................. abre / confirma (num campo de texto, abre o teclado na tela)
//   Bola/B ou Esc ................... volta (fecha janela, teclado, sai do console)
//   Quadrado/X ou Ctrl+F ............ busca da tela
//   Triângulo/Y ..................... opções do jogo (no mouse, botão direito); em listas de opção, volta o valor
//   L1/R1 ou Ctrl+Shift+Tab/Ctrl+Tab  troca de aba
//   L2/R2 ou Page Up/Page Down ...... pula de letra (A–Z)
//   Share/Back ...................... Aparelhos (FTP, PS4, Bartop); também no alto da tela, com "para cima"
//   Options/Start ou F11 ............ entra/sai do modo Big Picture
//   Analógico direito ............... rola a página ou a janela
// O teclado na tela fica aberto até OK ou Bola, também por cima de uma janela.
(function(){
  const FOCUSABLE='button,summary,a[href],input:not([type=hidden]),select,textarea,[tabindex]:not([tabindex="-1"])';
  const TEXT_TYPES=new Set(['text','search','email','password','url','tel','number','']);
  const isText=el=>el&&((el.tagName==='INPUT'&&TEXT_TYPES.has((el.getAttribute('type')||'').toLowerCase()))||el.tagName==='TEXTAREA');
  const visible=el=>el.checkVisibility({visibilityProperty:true});
  const som=nome=>window.lumeSom?.toca(nome);

  // ---------------------------------------------------------------- área ativa e navegação espacial
  function scope(){
    if(osk.open)return oskEl;
    const dialogs=[...document.querySelectorAll('dialog[open]')];
    if(dialogs.length)return dialogs[dialogs.length-1];
    if(window.lumeSala?.aberta)return document.getElementById('salaPage');
    const gate=document.getElementById('loginGate');
    if(gate&&document.body.classList.contains('gate-on'))return gate;
    return document.body;
  }
  function candidates(root){
    return [...root.querySelectorAll(FOCUSABLE)].filter(el=>!el.disabled&&!el.closest('.topbar,#letterRail,.favorite-toggle,.queue-select,[hidden],[inert],dialog:not([open])')&&
      (root===oskEl||!el.closest('#osk'))&&(root!==document.body||!el.closest('#loginGate'))&&visible(el));
  }
  function focusEl(el){
    if(!el)return;
    el.focus({preventScroll:true});
    window.lumeRolagem.mostra(el);
    document.dispatchEvent(new CustomEvent('lume-focus',{detail:el}));
  }
  function firstIn(root){
    const list=candidates(root);if(!list.length)return null;
    if(root===document.body){const prefer=list.find(el=>el.matches('.estante'))||list.find(el=>el.matches('.media-card,.console-card,.linha'));if(prefer)return prefer}
    else if(root.tagName==='DIALOG'){const dentro=list.filter(el=>!el.matches('.dialog-close'));if(dentro.length)return dentro[0]}
    return list.sort((a,b)=>{const ra=a.getBoundingClientRect(),rb=b.getBoundingClientRect();return (ra.top-rb.top)||(ra.left-rb.left)})[0];
  }
  // O que o próprio item faz com a direção antes de o foco sair dele. undefined = nada, segue a navegação normal.
  function dentro(cur,dir){
    const lado=dir==='left'?-1:dir==='right'?1:0;
    if(cur.matches('.estante')&&lado)return window.lumeJogos.passo(lado);
    if(cur.dataset?.passo!==undefined&&lado){cur.dispatchEvent(new CustomEvent('lume-passo',{bubbles:true,detail:lado}));return true}
    if(cur.dataset?.zapper!==undefined&&!lado){cur.dispatchEvent(new CustomEvent('lume-zapper',{bubbles:true,detail:dir==='up'?-1:1}));return true}   // 3.2.0: TV em tela cheia troca de canal
    if(cur.tagName==='INPUT'&&cur.type==='range'&&lado){nudge(cur,lado);return true}
    if(cur.matches('.ftp-table')&&!lado){                    // lista de arquivos: o direcional anda nela; no começo e no fim, sai
      const s=window.lumeFtpPage?.sides[cur.id==='ftpLocalTable'?'local':'remote'],n=s?.entries.length||0;
      if(n&&(dir==='down'?s.cursor<n-1:s.cursor>0)){tecla(cur,dir==='down'?'ArrowDown':'ArrowUp');return true}
    }
    const perto=window.lumeGrade.vizinho(cur,dir);
    if(perto){focusEl(perto);return true}
  }
  const tecla=(el,key)=>el.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
  // Botões do alto à direita (Buscar, Aparelhos, Big Picture, perfil): chega com "para cima" no alto da tela.
  let antesDoTopo=null;
  const doTopo=()=>[...document.querySelectorAll('.top-actions button')].filter(el=>!el.disabled&&visible(el));
  function noTopo(cur,dir){
    const lista=doTopo(),i=lista.indexOf(cur);
    if(dir==='left'||dir==='right'){const el=lista[i+(dir==='left'?-1:1)];if(el)focusEl(el);return Boolean(el)}
    if(dir==='up')return false;
    focusEl(antesDoTopo?.isConnected&&visible(antesDoTopo)?antesDoTopo:firstIn(document.body));return true;
  }
  function move(dir){
    const root=scope(),cur=document.activeElement;
    if(cur&&cur!==document.body&&root.contains(cur)&&(root===document.body||!cur.closest('.topbar'))){const r=dentro(cur,dir);if(r!==undefined)return r}
    if(root===document.body&&cur?.closest('.top-actions'))return noTopo(cur,dir);
    const list=candidates(root);
    if(!cur||cur===document.body||!list.includes(cur)){focusEl(firstIn(root));return true}
    const a=cur.getBoundingClientRect(),ax=a.left+a.width/2,ay=a.top+a.height/2;
    let best=null,bestScore=Infinity;
    // item rolado para fora da caixa dele (uma mensagem antiga, por exemplo) não é vizinho de quem está fora dessa caixa
    const caixas=new Map(),caixa=el=>{
      const pai=el.parentElement;if(!pai||pai===document.body||pai===root)return null;
      if(!caixas.has(pai))caixas.set(pai,/auto|scroll/.test(getComputedStyle(pai).overflowY)&&pai.scrollHeight>pai.clientHeight+1?pai:caixa(pai));
      return caixas.get(pai);
    };
    const minha=caixa(cur);
    for(const el of list){
      if(el===cur)continue;
      const b=el.getBoundingClientRect(),c=caixa(el);
      if(c&&!c.contains(cur)){const r=c.getBoundingClientRect();if(b.bottom<=r.top+4||b.top>=r.bottom-4)continue}
      const bx=b.left+b.width/2,by=b.top+b.height/2;
      let primary,ortho,longe=0;                           // longe: só serve se não houver nenhum melhor colocado
      if(dir==='right'||dir==='left'){
        primary=dir==='right'?bx-ax:ax-bx;if(primary<=2)continue;
        if(dir==='right'&&b.left<a.left+2)continue;if(dir==='left'&&b.right>a.right-2)continue;
        ortho=Math.max(0,Math.max(a.top,b.top)-Math.min(a.bottom,b.bottom));
        if(ortho===0)ortho=Math.abs(by-ay)*.15;else longe=1e5;         // para os lados, primeiro quem está na mesma linha
      }else{
        primary=dir==='down'?by-ay:ay-by;if(primary<=2)continue;
        if(dir==='down'&&b.top<a.top+2)continue;if(dir==='up'&&b.bottom>a.bottom-2)continue;
        ortho=Math.max(0,Math.max(a.left,b.left)-Math.min(a.right,b.right));
        if(minha&&(c!==minha||ortho))longe=1e5;                          // dentro de uma lista que rola, primeiro anda nela
        if(ortho===0)ortho=Math.abs(bx-ax)*.15;
      }
      const score=primary+ortho*3+longe;
      if(score<bestScore){bestScore=score;best=el}
    }
    if(best){focusEl(best);return true}
    if(dir==='up'&&root===document.body){const el=document.getElementById('openAparelhos');if(el&&visible(el)){antesDoTopo=cur;focusEl(el);return true}}
    return false;
  }

  // ---------------------------------------------------------------- teclado na tela
  const ROWS=[['1','2','3','4','5','6','7','8','9','0'],['q','w','e','r','t','y','u','i','o','p'],['a','s','d','f','g','h','j','k','l','ç'],['z','x','c','v','b','n','m','@','.','-']];
  const oskEl=document.createElement('div');
  oskEl.id='osk';oskEl.className='osk';oskEl.hidden=true;oskEl.setAttribute('role','dialog');oskEl.setAttribute('aria-label','Teclado na tela');
  oskEl.innerHTML='<div class="osk-head"><span class="osk-label"></span><div class="osk-preview"><span class="osk-text"></span><i class="osk-caret"></i></div></div>'+
    ROWS.map(r=>'<div class="osk-row">'+r.map(k=>'<button type="button" class="osk-key" data-key="'+k+'">'+k+'</button>').join('')+'</div>').join('')+
    '<div class="osk-row"><button type="button" class="osk-key wide" data-act="shift">Maiúsc.</button><button type="button" class="osk-key" data-key="_">_</button><button type="button" class="osk-key space" data-act="space">Espaço</button><button type="button" class="osk-key wide" data-act="back">Apagar</button><button type="button" class="osk-key wide" data-act="clear">Limpar</button><button type="button" class="osk-key ok" data-act="ok">OK</button></div>'+
    '<p class="osk-help"><span><b class="pb cross"><svg viewBox="0 0 24 24"><path d="M5 5 19 19M19 5 5 19"/></svg></b> Digitar</span><span><b class="pb square"><svg viewBox="0 0 24 24"><path d="M5 5H19V19H5Z"/></svg></b> Apagar</span><span><b class="pb triangle"><svg viewBox="0 0 24 24"><path d="M12 4.500 21 19.500H3Z"/></svg></b> Espaço</span><span><b class="pb circle"><svg viewBox="0 0 24 24"><path d="M12 4a8 8 0 1 0 .01 0Z"/></svg></b> Fechar</span></p>';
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
    oskEl.hidden=false;document.body.classList.add('osk-on');oskRefresh();window.lumeDialogo.porCima(oskEl);
    // o campo sobe para a parte da tela que o teclado não cobre
    const campo=input.getBoundingClientRect(),teclado=oskEl.getBoundingClientRect();
    if(campo.bottom>teclado.top-12)input.scrollIntoView({block:'start'});
    focusEl(oskEl.querySelector('[data-key="a"]'));
  }
  function closeKeyboard(){
    if(!osk.open)return;
    osk.open=false;window.lumeDialogo.guarda(oskEl);oskEl.hidden=true;document.body.classList.remove('osk-on');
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
    if(window.lumeSala?.aberta)return false;
    if(document.activeElement?.closest('.top-actions'))return noTopo(document.activeElement,'down');
    if(shell().back?.())return true;
    return Boolean(window.lumeSala?.ativo&&window.lumeSala.inicio());      // no Modo TV, "voltar" no começo leva à tela inicial
  }
  function accept(){
    const el=document.activeElement;
    if(osk.open){if(el?.closest('#osk'))oskPress(el);return}
    if(!el||el===document.body){move('down');return}
    if(isText(el)){openKeyboard(el);return}
    if(el.tagName==='SELECT'){cycle(el,1);return}
    if(el.tagName==='INPUT'&&el.type==='range'){nudge(el,1);return}
    if(el.matches('.estante')){window.lumeJogos.joga();return}
    if(el.matches('.ftp-table')){tecla(el,'Enter');return}
    el.click();
  }
  function alternate(){
    const el=document.activeElement;
    if(osk.open){oskSet((osk.input?.value||'')+' ');return}
    if(el?.tagName==='SELECT')cycle(el,-1);
    else if(el?.tagName==='INPUT'&&el.type==='range')nudge(el,-1);
    else if(el?.dataset?.passo!==undefined)el.dispatchEvent(new CustomEvent('lume-passo',{bubbles:true,detail:-1}));
    else if(!document.querySelector('dialog[open]'))window.lumeOpcoes?.abrir(el);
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
  const bloqueia=()=>document.body.classList.contains('gate-on')||document.querySelector('dialog[open]');
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented)return;
    const el=document.activeElement,typing=isText(el);
    if(window.lumeSala?.ativo&&!bloqueia()&&(event.key==='BrowserHome'||(event.key==='Home'&&!typing)||(event.ctrlKey&&event.altKey&&event.key.toLowerCase()==='h'))){event.preventDefault();window.lumeSala.inicio();return}
    if(event.key==='BrowserBack'){event.preventDefault();som(back()?'voltar':'limite');return}
    if(window.lumeSala?.aberta&&(event.key==='Escape'||event.key==='PageUp'||event.key==='PageDown'||(event.ctrlKey&&(event.key==='Tab'||event.key.toLowerCase()==='f')))){event.preventDefault();return}
    if(event.key==='Tab'&&event.ctrlKey){event.preventDefault();if(!bloqueia()){window.lumeNav?.step(event.shiftKey?-1:1)}return}
    if(event.key==='F11'){event.preventDefault();shell().toggleBigPicture?.();return}
    if((event.key==='f'||event.key==='F')&&event.ctrlKey){event.preventDefault();shell().search?.();return}
    if(osk.open){
      if(event.key==='Escape'){event.preventDefault();closeKeyboard();return}
    }
    if((event.key==='PageUp'||event.key==='PageDown')&&!typing&&el?.tagName!=='SELECT'&&!bloqueia()){
      if(shell().jumpLetter?.(event.key==='PageDown'?1:-1)){event.preventDefault();som('mover')}
      return;
    }
    if(event.key==='Escape'&&!document.querySelector('dialog[open]')){if(shell().back?.()||(window.lumeSala?.ativo&&window.lumeSala.inicio())){event.preventDefault();som('voltar')}return}
    if(event.key==='ContextMenu'||(event.key==='F10'&&event.shiftKey)){if(!bloqueia()&&window.lumeOpcoes?.abrir(el))event.preventDefault();return}
    if(event.key==='Enter'&&el?.matches?.('.estante')){event.preventDefault();window.lumeJogos.joga();return}
    const dirs={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'};
    const dir=dirs[event.key];
    if(!dir||event.altKey||event.ctrlKey||event.metaKey)return;
    if(el?.tagName==='SELECT'||(el?.tagName==='INPUT'&&el.type==='range'))return;
    if(typing&&(dir==='left'||dir==='right'))return;
    if(typing&&el.tagName==='TEXTAREA'&&el.value)return;
    if(el?.closest?.('.ftp-table'))return;
    const andou=move(dir);if(andou)event.preventDefault();
    som(andou?'mover':'limite');
  });

  // ---------------------------------------------------------------- controle (Gamepad API)
  // Botões no layout padrão: 0 Cruz/A, 1 Bola/B, 2 Quadrado/X, 3 Triângulo/Y, 4 L1, 5 R1, 6 L2, 7 R2,
  // 8 Share/Back, 9 Options/Start, 12–15 direcional.
  let padActive=false;
  const held=new Map();
  const REPEAT={dir:[360,95],trigger:[360,160]};
  let repetindo=false;
  function action(name){
    window.lumeSom?.agiu();
    if(window.lumeAbertura?.pular())return;
    padActive=true;document.body.classList.add('pad-mode');
    const gate=document.body.classList.contains('gate-on');
    if(window.lumeSala?.aberta&&!['up','down','left','right','a','b'].includes(name))return;
    switch(name){
      case 'up':case 'down':case 'left':case 'right':{const andou=move(name);if(andou||!repetindo)som(andou?'mover':'limite');break}
      case 'a':if(document.activeElement&&document.activeElement!==document.body)som('confirmar');accept();break;
      case 'b':som(back()?'voltar':'limite');break;
      case 'x':square();break;
      case 'y':alternate();break;
      case 'l1':if(!gate&&!osk.open&&!document.querySelector('dialog[open]'))window.lumeNav?.step(-1);break;
      case 'r1':if(!gate&&!osk.open&&!document.querySelector('dialog[open]'))window.lumeNav?.step(1);break;
      case 'l2':if(!osk.open&&!bloqueia())som(shell().jumpLetter?.(-1)?'mover':'limite');break;
      case 'r2':if(!osk.open&&!bloqueia())som(shell().jumpLetter?.(1)?'mover':'limite');break;
      case 'share':if(!osk.open&&!bloqueia()){som('confirmar');window.lumeSala?.ativo?window.lumeSala.inicio():shell().aparelhos?.()}break;
      case 'start':if(osk.open)closeKeyboard();else if(!document.querySelector('dialog[open]'))shell().toggleBigPicture?.();break;
    }
  }
  function readPad(pad){
    const b=i=>{const x=pad.buttons[i];return Boolean(x&&(x.pressed||x.value>.5))};
    const ax=pad.axes[0]||0,ay=pad.axes[1]||0;
    return {up:b(12)||ay<-.6,down:b(13)||ay>.6,left:b(14)||ax<-.6,right:b(15)||ax>.6,
      a:b(0),b:b(1),x:b(2),y:b(3),l1:b(4),r1:b(5),l2:b(6),r2:b(7),share:b(8),start:b(9)};
  }
  let ultimoQuadro=0;
  function rolaDireito(y,ms){
    const raiz=scope();let no=raiz===document.body?null:raiz;
    for(let p=document.activeElement;p&&p!==document.body;p=p.parentElement)if(p.scrollHeight>p.clientHeight+1&&/auto|scroll/.test(getComputedStyle(p).overflowY)){no=p;break}
    no=no||[...document.querySelectorAll('.chat-messages')].find(visible)||document.scrollingElement;
    window.lumeRolagem.para();no.scrollTop+=y*ms*1.4;
  }
  function poll(now){
    requestAnimationFrame(poll);
    if(!document.hasFocus()||window.lumeBartop?.controla)return;   // conectado ao Bartop: o controle é dele
    const pads=navigator.getGamepads?.()||[];
    const pressed={};let rola=0;
    for(const pad of pads){if(!pad||!pad.connected)continue;const s=readPad(pad);for(const k in s)if(s[k])pressed[k]=true;const y=pad.axes[3]||0;if(Math.abs(y)>.25)rola=y}
    if(rola)rolaDireito(rola,Math.min(50,now-ultimoQuadro));
    ultimoQuadro=now;
    for(const name of ['up','down','left','right','a','b','x','y','l1','r1','l2','r2','share','start']){
      const on=Boolean(pressed[name]),h=held.get(name);
      if(on&&!h){held.set(name,{since:now,next:now+(['up','down','left','right'].includes(name)?REPEAT.dir[0]:REPEAT.trigger[0])});repetindo=false;action(name)}
      else if(on&&h){
        const rep=['up','down','left','right'].includes(name)?REPEAT.dir:(name==='l2'||name==='r2')?REPEAT.trigger:null;
        if(rep&&now>=h.next){h.next=now+rep[1];repetindo=true;action(name)}
      }else if(!on&&h)held.delete(name);
    }
  }
  requestAnimationFrame(poll);
  window.addEventListener('mousemove',()=>{if(padActive){padActive=false;document.body.classList.remove('pad-mode')}},{passive:true});
  window.addEventListener('blur',()=>held.clear());

  window.lumePad={move,focusEl,firstIn:raiz=>firstIn(raiz||scope()),openKeyboard,closeKeyboard,back,get keyboardOpen(){return osk.open},get active(){return padActive},_action:action};
})();
