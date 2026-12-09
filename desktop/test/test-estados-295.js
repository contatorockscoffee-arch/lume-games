// 2.9.5 — vários espaços de "Salvar estado" nos núcleos do Lume, com dados inventados.
// 1) regras de app/retro/estados.js; 2) retro.js de verdade (IPC simulado, ROM inventada): espaço 1 é o arquivo
// de antes, os outros espaços e a miniatura ficam em arquivos próprios e a lista mostra data e miniatura;
// 3) player.js de verdade num navegador simulado: Salvar/Carregar estado abrem a lista de espaços.
// Uso: node test/test-estados-295.js
const fs=require('fs');const os=require('os');const path=require('path');const vm=require('vm');const assert=require('assert');
const APP=path.join(__dirname,'..','app');
const E=require(path.join(APP,'retro','estados.js'));
const tick=()=>new Promise(r=>setImmediate(r));

(async()=>{
  // ---------- 1) regras
  {
    const win={};vm.runInNewContext(fs.readFileSync(path.join(APP,'retro','estados.js'),'utf8'),{window:win});
    assert.ok(win.lumeEstados,'estados.js abre no navegador');
    assert.ok(E.SLOTS>=5,'pelo menos 5 espaços');
    assert.strictEqual(E.stateName('Jogo Teste (Brasil)',1),'Jogo Teste (Brasil).state','espaço 1 = arquivo de antes');
    assert.strictEqual(E.stateName('Jogo Teste (Brasil)',2),'Jogo Teste (Brasil).state2');
    assert.strictEqual(E.stateName('Jogo Teste',undefined),'Jogo Teste.state','sem espaço (chamada antiga) = espaço 1');
    for(const bad of [0,10,-1,'2/../x',1.5,'abc'])assert.strictEqual(E.stateName('J',bad),'J.state','espaço inválido cai no 1: '+bad);
    assert.strictEqual(E.stateName('J','3'),'J.state3');
    assert.strictEqual(E.thumbName('J',4),'J.state4.png');
    const names=new Set();for(let i=1;i<=E.SLOTS;i++)names.add(E.stateName('J',i));
    assert.strictEqual(names.size,E.SLOTS,'cada espaço tem arquivo próprio');
    assert.strictEqual(E.label(2,0),'Espaço 2 · vazio');
    assert.strictEqual(E.label(3,new Date(2026,6,5,9,4).getTime()),'Espaço 3 · 05/07/2026 09:04');
  }

  // ---------- 2) retro.js de verdade
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lume-estados-'));
  try{
    const roms=path.join(tmp,'roms');fs.mkdirSync(path.join(roms,'gbc'),{recursive:true});
    fs.writeFileSync(path.join(roms,'gbc','Jogo Teste (Brasil).gbc'),Buffer.alloc(32*1024,1));
    const handlers={};const anything=()=>new Proxy(function(){},{get:(t,k)=>k==='then'?undefined:anything(),apply:()=>anything()});
    let nextId=7;
    class FakeWindow{constructor(){this.webContents={id:nextId++,on(){},send(){},setWindowOpenHandler(){},isDestroyed:()=>false}}setMenuBarVisibility(){}on(){}loadURL(){return Promise.resolve()}isDestroyed(){return false}destroy(){}}
    const {createRetro}=require('../retro.js');
    createRetro({app:{getPath:()=>tmp,isPackaged:false},ipcMain:{handle:(n,f)=>{handlers[n]=f},on:(n,f)=>{handlers[n]=f}},BrowserWindow:FakeWindow,
      shell:{},dialog:{},session:anything(),net:{fetch:()=>Promise.reject(new Error('sem rede no teste'))},getWindow:()=>null,libraryRoot:()=>roms}).register();
    const lib=await handlers['retro-library']({});
    const game=(lib.games||[]).find(g=>g.console==='gbc');
    assert.ok(game,'ROM inventada encontrada');
    await handlers['retro-play']({},game.id);
    const ev={sender:{id:7}};
    const dir=path.join(tmp,'retro','states','gbc');
    // estado de antes desta versão (um só arquivo) aparece como espaço 1
    fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'Jogo Teste (Brasil).state'),Buffer.from('antigo'));
    let list=await handlers['retro-state-list'](ev);
    assert.strictEqual(list.length,E.SLOTS);
    assert.ok(list[0].time>0&&!list[0].thumb,'estado antigo = espaço 1, sem miniatura');
    assert.ok(list.slice(1).every(s=>s.time===0),'os outros começam vazios');
    assert.strictEqual(String(await handlers['retro-state-read'](ev)),'antigo','chamada sem espaço continua lendo o arquivo de antes');
    // salva no espaço 3 com miniatura
    const png=Buffer.from([0x89,0x50,0x4e,0x47,1,2,3]);
    await handlers['retro-state-write'](ev,Buffer.from('estado-3'),3,png);
    assert.strictEqual(fs.readFileSync(path.join(dir,'Jogo Teste (Brasil).state3'),'utf8'),'estado-3','espaço 3 em arquivo próprio');
    assert.strictEqual(fs.readFileSync(path.join(dir,'Jogo Teste (Brasil).state'),'utf8'),'antigo','espaço 1 não foi tocado');
    list=await handlers['retro-state-list'](ev);
    assert.ok(list[2].time>0&&list[2].thumb==='data:image/png;base64,'+png.toString('base64'),'lista mostra data e miniatura do espaço 3');
    assert.strictEqual(String(await handlers['retro-state-read'](ev,3)),'estado-3');
    assert.strictEqual(await handlers['retro-state-read'](ev,5),null,'espaço vazio não tem estado');
    // salvar de novo sem miniatura tira a miniatura velha
    await handlers['retro-state-write'](ev,Buffer.from('estado-3b'),3,null);
    assert.ok(!fs.existsSync(path.join(dir,'Jogo Teste (Brasil).state3.png')),'miniatura velha removida');
    // espaço estranho não escapa da pasta
    await handlers['retro-state-write'](ev,Buffer.from('x'),'../../fora',null);
    assert.strictEqual(fs.readFileSync(path.join(dir,'Jogo Teste (Brasil).state'),'utf8'),'x','espaço inválido vai para o espaço 1');
    assert.deepStrictEqual(fs.readdirSync(path.join(tmp,'retro','states')),['gbc'],'nada gravado fora da pasta do console');
  }finally{fs.rmSync(tmp,{recursive:true,force:true})}

  // ---------- 3) player.js de verdade
  {
    const html=fs.readFileSync(path.join(APP,'retro','player.html'),'utf8');
    assert.ok(html.indexOf('src="estados.js"')>=0&&html.indexOf('src="estados.js"')<html.indexOf('src="player.js"'),'player.html carrega estados.js antes do player.js');
    assert.ok(/data-page="slots"/.test(html)&&/id="slotsList"/.test(html),'menu tem a lista de espaços');
    const els=new Map();
    const el=key=>{if(els.has(key))return els.get(key);
      const e={key,dataset:{},style:{},hidden:false,innerHTML:'',textContent:'',classList:{add(){},remove(){},toggle(){}},focus(){doc.activeElement=e},addEventListener(){},append(){},querySelectorAll:()=>[],querySelector:()=>null,closest:()=>null};
      els.set(key,e);return e};
    const pages=['main','video','controls','slots','buttons'].map(p=>{const e=el('page:'+p);e.dataset.page=p;return e});
    el('#menu').querySelectorAll=sel=>sel==='.menu-page'?pages:[];
    const doc={activeElement:null,title:'',body:el('body'),querySelector:sel=>el(sel),querySelectorAll:()=>[],getElementById:id=>el('#'+id),createElement:()=>el('script:'+Math.random())};
    const writes=[],reads=[];let stored=[{slot:1,time:Date.now(),thumb:''},{slot:2,time:0,thumb:''},{slot:3,time:Date.now(),thumb:'data:image/png;base64,iVBORw0KGgo='}];
    for(let i=4;i<=E.SLOTS;i++)stored.push({slot:i,time:0,thumb:''});
    const win={document:doc,navigator:{getGamepads:()=>[],userAgent:'teste'},localStorage:{getItem:()=>null,setItem(){},removeItem(){},key:()=>null,length:0},
      addEventListener(){},requestAnimationFrame(){},setTimeout:(f,ms)=>setTimeout(f,Math.min(ms,5)),clearTimeout(){},setInterval:()=>0,innerWidth:1920,innerHeight:1080,devicePixelRatio:1,
      MutationObserver:function(){this.observe=()=>{};this.disconnect=()=>{}},console,JSON,Object,Array,Math,Number,String,Boolean,Map,Set,Uint8Array,Promise,Error,Date,parseInt,isNaN};
    win.window=win;
    win.lumeRetro={info:async()=>({id:'0000000bb',console:'gbc',consoleName:'Game Boy Color',core:'gambatte',title:'Jogo Teste',file:'Jogo Teste.gbc',romUrl:'x',biosUrl:'',gameNumber:2,video:{scale:0,intro:true},hasBios:false}),
      buttonsGet:async()=>null,buttonsSet:async d=>d,listStates:async()=>stored,
      readState:async slot=>{reads.push(slot);return slot===3?new Uint8Array([3,3]):null},writeState:async(data,slot,thumb)=>{writes.push({data,slot,thumb});return true},
      readSram:async()=>null,writeSram:async()=>true,exit:async()=>true,setFullscreen:async()=>true,setVideo:async()=>({}),onFlush(){}};
    win.getComputedStyle=()=>({getPropertyValue:()=>'#000'});   // cores vêm de tema.css
    vm.createContext(win);
    for(const f of ['botoes.js','estados.js','player.js'])vm.runInContext(fs.readFileSync(path.join(APP,'retro',f),'utf8'),win,{filename:f});
    for(let i=0;i<20&&!win.EJS_onGameStart;i++)await tick();
    const loaded=[];
    win.EJS_emulator={controls:{0:{},1:{},2:{},3:{}},checkGamepadInputs(){},pause(){},play(){},menuOptionChanged(){},config:{shaders:{}},elements:{},
      gameManager:{getVideoDimensions:()=>0,getCoreOptions:()=>'',getSaveFile:()=>null,getState:()=>new Uint8Array([9,9,9]),loadState:s=>loaded.push([...s]),screenshot:async()=>new Uint8Array([0x89,0x50])}};
    await win.EJS_onGameStart();
    const R=win.__lumeRetro;
    // Salvar estado -> lista de espaços -> espaço 4
    R.openMenu();await R.act('save');
    assert.strictEqual(R.page,'slots','Salvar estado abre a lista de espaços');
    const listHtml=el('#slotsList').innerHTML;
    assert.ok(listHtml.includes('data-action="slot-1"')&&listHtml.includes('data-action="slot-'+E.SLOTS+'"'),'todos os espaços na lista');
    assert.ok(listHtml.includes('Espaço 2 · vazio'),'espaço vazio indicado');
    assert.ok(listHtml.includes('<img src="data:image/png;base64,iVBORw0KGgo="'),'miniatura do espaço 3');
    assert.strictEqual(writes.length,0,'abrir a lista não salva nada');
    await R.act('slot-4');
    assert.strictEqual(writes.length,1);assert.strictEqual(writes[0].slot,4,'salvo no espaço escolhido');
    assert.deepStrictEqual([...writes[0].data],[9,9,9]);assert.ok(writes[0].thumb&&writes[0].thumb.length,'com miniatura');
    assert.strictEqual(R.menuOpen,false,'menu fecha depois de salvar');
    // Carregar: espaço vazio não carrega; espaço 3 carrega
    R.openMenu();await R.act('load');
    assert.strictEqual(R.page,'slots');
    await R.act('slot-2');
    assert.strictEqual(loaded.length,0,'espaço vazio não carrega');assert.strictEqual(R.menuOpen,true,'menu continua aberto');
    await R.act('slot-3');
    assert.deepStrictEqual(reads,[3],'lê o espaço escolhido');assert.deepStrictEqual(loaded,[[3,3]],'estado do espaço 3 carregado');
    assert.strictEqual(R.menuOpen,false);
    // Voltar da lista volta ao menu principal
    R.openMenu();await R.act('save');await R.act('back');
    assert.strictEqual(R.page,'main','Voltar sai da lista');
  }
  console.log('test-estados-295: ok');
})().catch(error=>{console.error(error);process.exit(1)});
