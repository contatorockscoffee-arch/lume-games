// 2.9.5 — botões do controle configuráveis nos núcleos do Lume (EmulatorJS), com dados inventados.
// 1) regras de app/retro/botoes.js; 2) o player.js de verdade (janela do jogo) num navegador simulado:
//    aplica o mapa nos controles do EmulatorJS, troca pelo menu, Inverter Cruz e Bola, Restaurar padrão;
// 3) o retro.js de verdade com IPC simulado: a escolha fica em config.json e volta ao abrir de novo.
// Uso: node test/test-botoes-295.js
const fs=require('fs');const os=require('os');const path=require('path');const vm=require('vm');const assert=require('assert');
const APP=path.join(__dirname,'..','app');
const B=require(path.join(APP,'retro','botoes.js'));

(async()=>{
  // ---------- 1) regras
  {
    // abre como <script> comum do navegador e publica window.lumeBotoes
    const win={};vm.runInNewContext(fs.readFileSync(path.join(APP,'retro','botoes.js'),'utf8'),{window:win});
    assert.ok(win.lumeBotoes&&typeof win.lumeBotoes.effective==='function','botoes.js abre no navegador');

    let d=B.sanitize(null);
    assert.deepStrictEqual(B.effective(d,'snes'),{...B.DEFAULT},'sem escolha: padrão de sempre');
    assert.strictEqual(B.custom(d,'snes'),false);
    // o pedido do usuário: inverter Cruz e Bola para todos os consoles
    d=B.swap(d,null);
    assert.strictEqual(B.effective(d,'snes').B,'BUTTON_1','invertido: Cruz faz o B');
    assert.strictEqual(B.effective(d,'snes').A,'BUTTON_2','invertido: Bola faz o A');
    assert.strictEqual(B.effective(d,'gba').A,'BUTTON_2','geral vale para os outros consoles');
    assert.strictEqual(B.effective(d,'snes').Y,B.DEFAULT.Y,'o resto não muda');
    // só neste console, função a função
    d=B.set(d,'nes','START','SELECT');
    assert.strictEqual(B.effective(d,'nes').START,'SELECT');
    assert.strictEqual(B.effective(d,'nes').B,'BUTTON_1','camada do console parte da geral');
    assert.strictEqual(B.effective(d,'snes').START,'START','outro console não muda');
    assert.strictEqual(B.conflict(B.effective(d,'nes'),'START'),'SELECT','aviso de dois no mesmo botão');
    // troca pelo menu (direita/esquerda) dá a volta, passando por Nenhum
    let c=B.sanitize(null);
    c=B.cycle(c,null,'SELECT',1);assert.strictEqual(B.effective(c,null).SELECT,'','depois de Share/Select vem Nenhum');
    c=B.cycle(c,null,'SELECT',1);assert.strictEqual(B.effective(c,null).SELECT,'BUTTON_1','e volta para Cruz');
    c=B.cycle(c,null,'SELECT',-1);assert.strictEqual(B.effective(c,null).SELECT,'','esquerda volta');
    // restaurar
    d=B.reset(d,'nes');assert.strictEqual(B.effective(d,'nes').START,'START','console volta à geral');
    assert.strictEqual(B.effective(d,'nes').B,'BUTTON_1');
    d=B.reset(d,null);assert.deepStrictEqual(B.effective(d,'nes'),{...B.DEFAULT},'geral volta ao padrão');
    // dados estranhos do disco são limpos
    const sujo=B.sanitize({geral:{B:'BUTTON_1',ZZ:'BUTTON_2',A:'voador'},consoles:{'S N/E S':{L:'START'},vazio:{},x:'lixo'},outra:1});
    assert.deepStrictEqual(Object.keys(sujo.consoles),['snes'],'só consoles com escolhas válidas');
    assert.strictEqual(sujo.geral.B,'BUTTON_1');assert.strictEqual(sujo.geral.A,B.DEFAULT.A,'botão inválido ignorado');
    assert.ok(!('ZZ' in sujo.geral),'função inválida ignorada');
    // não muda o objeto recebido
    const antes=JSON.stringify(sujo);B.swap(sujo,null);B.set(sujo,'snes','A','');B.reset(sujo,null);
    assert.strictEqual(JSON.stringify(sujo),antes,'funções devolvem objeto novo');
    // no formato do EmulatorJS: teclado fica, controle muda, jogadores 1 a 4
    const controls={0:{0:{value:'x',value2:'BUTTON_2'},8:{value:'z',value2:'BUTTON_1'},4:{value:'up arrow',value2:'DPAD_UP'}},1:{},2:{},3:{}};
    B.applyToControls(controls,B.effective(B.swap(null,null),'snes'));
    assert.strictEqual(controls[0][0].value,'x','tecla do teclado preservada');
    assert.strictEqual(controls[0][0].value2,'BUTTON_1');assert.strictEqual(controls[0][8].value2,'BUTTON_2');
    assert.strictEqual(controls[0][4].value2,'DPAD_UP','direcional não muda');
    assert.strictEqual(controls[3][0].value2,'BUTTON_1','jogador 4 também');
    // o EmulatorJS dispara a função cujo value2 é o nome do botão apertado (src/emulator.js gamepadEvent)
    const disparadas=label=>Object.entries(controls[0]).filter(([,v])=>v.value2===label).map(([k])=>Number(k));
    assert.deepStrictEqual(disparadas('BUTTON_1'),[0],'apertar Cruz manda B (índice 0)');
    assert.deepStrictEqual(disparadas('BUTTON_2'),[8],'apertar Bola manda A (índice 8)');
  }

  // ---------- 2) player.js de verdade num navegador simulado
  {
    const html=fs.readFileSync(path.join(APP,'retro','player.html'),'utf8');
    assert.ok(html.indexOf('src="botoes.js"')>=0&&html.indexOf('src="botoes.js"')<html.indexOf('src="player.js"'),'player.html carrega botoes.js antes do player.js');
    assert.ok(/data-action="buttons"/.test(html)&&/id="buttonsList"/.test(html),'menu tem a página Botões do controle');
    const idx=fs.readFileSync(path.join(APP,'index.html'),'utf8');
    assert.ok(idx.indexOf('src="retro/botoes.js"')>=0&&idx.indexOf('src="retro/botoes.js"')<idx.indexOf('src="settings-extra.js"'),'index.html carrega botoes.js antes das Configurações');
    assert.ok(/id="emuSetButtons"/.test(idx),'Configurações › Emuladores tem o bloco dos botões');

    const els=new Map();
    const el=(key)=>{
      if(els.has(key))return els.get(key);
      const e={key,dataset:{},style:{},hidden:false,innerHTML:'',textContent:'',classList:{add(){},remove(){},toggle(){}},
        focus(){doc.activeElement=e},addEventListener(){},append(){},querySelectorAll:()=>[],querySelector:()=>null,closest:()=>null};
      els.set(key,e);return e;
    };
    // botões criados pelo innerHTML da lista: devolvidos por querySelector para conferir o foco
    const listButtons=sel=>{const m=/data-(btn|action)="([^"]+)"/.exec(sel);if(!m)return null;
      const list=el('#buttonsList').innerHTML;if(!list.includes('data-'+m[1]+'="'+m[2]+'"'))return null;
      const b=el('btn:'+m[1]+':'+m[2]);b.dataset[m[1]==='btn'?'btn':'action']=m[2];return b};
    const pages=['main','video','controls','buttons'].map(p=>{const e=el('page:'+p);e.dataset.page=p;return e});
    const menu=el('#menu');menu.querySelectorAll=sel=>sel==='.menu-page'?pages:[];
    const doc={activeElement:null,title:'',body:el('body'),
      querySelector:sel=>sel.startsWith('#buttonsList [')?listButtons(sel):el(sel),
      querySelectorAll:()=>[],getElementById:id=>el('#'+id),createElement:()=>el('script:'+Math.random())};
    let saved=null,setCalls=0;
    const store=new Map();
    const win={document:doc,navigator:{getGamepads:()=>[],userAgent:'teste'},localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k),key:()=>null,length:0},
      addEventListener(){},requestAnimationFrame(){},setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,innerWidth:1920,innerHeight:1080,devicePixelRatio:1,
      MutationObserver:function(){this.observe=()=>{};this.disconnect=()=>{}},console,JSON,Object,Array,Math,Number,String,Boolean,Map,Set,Uint8Array,Promise,Error,parseInt,isNaN};
    win.window=win;
    win.lumeRetro={
      info:async()=>({id:'0000000aa',console:'snes',consoleName:'Super Nintendo',core:'snes9x',title:'Jogo Teste',file:'Jogo Teste.sfc',romUrl:'lume-retro://rom/x',biosUrl:'',gameNumber:1,video:{scale:0,intro:true},hasBios:false}),
      buttonsGet:async()=>saved,buttonsSet:async data=>{setCalls++;saved=JSON.parse(JSON.stringify(data));return saved},
      readSram:async()=>null,writeSram:async()=>true,readState:async()=>null,writeState:async()=>true,exit:async()=>true,setFullscreen:async()=>true,setVideo:async()=>({}),onFlush(){}
    };
    win.lumeEstados=require('../app/retro/estados.js');win.getComputedStyle=()=>({getPropertyValue:()=>'#000'});   // espaços de estado; cores vêm de tema.css
    vm.createContext(win);
    vm.runInContext(fs.readFileSync(path.join(APP,'retro','botoes.js'),'utf8'),win,{filename:'botoes.js'});
    vm.runInContext(fs.readFileSync(path.join(APP,'retro','player.js'),'utf8'),win,{filename:'player.js'});
    for(let i=0;i<20&&!win.EJS_onGameStart;i++)await new Promise(r=>setImmediate(r));
    assert.strictEqual(typeof win.EJS_onGameStart,'function','player.js chegou a configurar o EmulatorJS');
    // EmulatorJS simulado, com controles que ele guardou antes (Bola no B)
    let checked=0;
    win.EJS_emulator={controls:{0:{0:{value:'x',value2:'BUTTON_2'},8:{value:'z',value2:'BUTTON_1'}},1:{},2:{},3:{}},
      checkGamepadInputs(){checked++},pause(){},play(){},menuOptionChanged(){},config:{shaders:{}},elements:{},
      gameManager:{getVideoDimensions:()=>0,getCoreOptions:()=>'',getSaveFile:()=>null}};
    await win.EJS_onGameStart();
    const C=()=>win.EJS_emulator.controls[0];
    assert.strictEqual(C()[0].value2,'BUTTON_2','sem escolha: padrão de sempre');
    const R=win.__lumeRetro;
    R.openMenu();await R.act('buttons');
    assert.strictEqual(R.page,'buttons','menu abre a página Botões do controle');
    assert.ok(el('#buttonsList').innerHTML.includes('Valer para')&&el('#buttonsList').innerHTML.includes('Restaurar padrão'),'página mostra escopo e Restaurar padrão');
    // Inverter Cruz e Bola (todos os consoles)
    await R.act('btn-swap');
    assert.strictEqual(C()[0].value2,'BUTTON_1','depois de inverter, Cruz faz o B na hora');
    assert.strictEqual(C()[8].value2,'BUTTON_2','e Bola faz o A');
    assert.strictEqual(C()[0].value,'x','teclado não muda');
    assert.ok(saved&&saved.geral&&saved.geral.B==='BUTTON_1','escolha enviada para salvar (todos os consoles)');
    assert.ok(checked>0,'EmulatorJS avisado da troca');
    // só neste console: troca o Start
    await R.changeButton('scope',1);
    await R.changeButton('START',1);
    assert.ok(saved.consoles.snes&&saved.consoles.snes.START!=='START','Start trocado só no Super Nintendo');
    assert.ok(!saved.geral.START||saved.geral.START==='START','geral não mudou');
    // Restaurar padrão neste console -> volta à geral (Cruz/Bola invertidos continuam)
    await R.act('btn-reset');
    assert.ok(!saved.consoles.snes,'console voltou a usar a geral');
    assert.strictEqual(C()[3].value2,'START');assert.strictEqual(C()[0].value2,'BUTTON_1');
    // Restaurar padrão de todos
    await R.changeButton('scope',1);await R.act('btn-reset');
    assert.strictEqual(saved.geral,null,'geral apagada');
    assert.strictEqual(C()[0].value2,'BUTTON_2','tudo no padrão');
    assert.ok(setCalls>=4);

    // reabrir o jogo com a escolha salva: vale mais que o que o EmulatorJS guardou
    saved=B.swap(null,null);
    const win2={...win};vm.createContext(win2);win2.window=win2;delete win2.EJS_onGameStart;
    vm.runInContext(fs.readFileSync(path.join(APP,'retro','botoes.js'),'utf8'),win2);
    vm.runInContext(fs.readFileSync(path.join(APP,'retro','player.js'),'utf8'),win2);
    for(let i=0;i<20&&!win2.EJS_onGameStart;i++)await new Promise(r=>setImmediate(r));
    win2.EJS_emulator={...win.EJS_emulator,controls:{0:{0:{value:'x',value2:'BUTTON_2'}},1:{},2:{},3:{}}};
    await win2.EJS_onGameStart();
    assert.strictEqual(win2.EJS_emulator.controls[0][0].value2,'BUTTON_1','ao abrir de novo, a escolha salva vale');
  }

  // ---------- 3) retro.js de verdade: salvo em config.json e lido de novo
  {
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lume-botoes-'));
    const handlers={};
    const fake=()=>({app:{getPath:()=>tmp},ipcMain:{handle:(n,f)=>{handlers[n]=f},on:(n,f)=>{handlers[n]=f}},BrowserWindow:{fromWebContents:()=>null},
      shell:{},dialog:{},session:{defaultSession:{protocol:{handle(){}}}},net:{},getWindow:()=>null,libraryRoot:()=>path.join(tmp,'roms')});
    const {createRetro}=require('../retro.js');
    createRetro(fake()).register();
    assert.strictEqual(typeof handlers['retro-buttons-get'],'function','retro.js responde retro-buttons-get');
    assert.deepStrictEqual(await handlers['retro-buttons-get']({}),{geral:null,consoles:{}},'começa sem escolha');
    await handlers['retro-buttons-set']({},B.set(B.swap(null,null),'snes','L','RIGHT_TOP_SHOULDER'));
    const cfg=JSON.parse(fs.readFileSync(path.join(tmp,'retro','config.json'),'utf8'));
    assert.strictEqual(cfg.botoes.geral.B,'BUTTON_1','gravado em config.json');
    // "abrir o Lume de novo": outro createRetro lê o arquivo
    for(const k of Object.keys(handlers))delete handlers[k];
    createRetro(fake()).register();
    const back=await handlers['retro-buttons-get']({});
    assert.strictEqual(back.geral.A,'BUTTON_2');assert.strictEqual(back.consoles.snes.L,'RIGHT_TOP_SHOULDER','console salvo volta');
    await handlers['retro-buttons-set']({},{geral:{B:'<script>'},consoles:{'../x':{A:'BUTTON_3'}}});
    const limpo=await handlers['retro-buttons-get']({});
    assert.strictEqual(limpo.geral,null,'valor estranho não é gravado');
    assert.deepStrictEqual(Object.keys(limpo.consoles),['x']);
    fs.rmSync(tmp,{recursive:true,force:true});
  }
  console.log('test-botoes-295: ok');
})().catch(error=>{console.error(error);process.exit(1)});
