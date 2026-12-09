// Janela do jogo com o emulador de verdade (NES, jogo escrito para o teste), no Edge: controle que já estava ligado vale no jogo,
// estado salvo leva a foto da tela e não demora, e "teclas padrão" não desfaz os botões escolhidos para o controle.
const assert=require('assert'),fs=require('fs'),path=require('path'),http=require('http');
const {abre,dorme}=require('./tela/navegador'),{romNes}=require('./real/ambiente');
const RAIZ=path.join(__dirname,'..','app','retro'),TIPO={'.js':'text/javascript','.html':'text/html','.css':'text/css','.wasm':'application/wasm','.json':'application/json'};
const PONTE=`window.__estados={};window.lumeRetro={info:async()=>({id:'1',console:'nes',consoleName:'NES',core:'fceumm',title:'Jogo Teste',file:'jogo.nes',romUrl:'/jogo.nes',gameNumber:1,video:{scale:0,intro:true},videoSupport:{scales:[0,1,2]}}),
  cover:async()=>'',readSram:async()=>null,writeSram:async()=>{},readState:async n=>__estados[n]?.dados,writeState:async(dados,n,foto)=>{__estados[n]={dados,foto}},listStates:async()=>[],exit:async()=>{},setVideo:async()=>{},buttonsGet:async()=>null,buttonsSet:async d=>d,onFlush(){}};
  window.__pad={connected:true,index:0,id:'Controle de teste',mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};navigator.getGamepads=()=>[window.__pad,null,null,null];`;
(async()=>{
  const s=http.createServer((q,r)=>{
    const u=decodeURIComponent(q.url.split('?')[0]),f=path.join(RAIZ,u);if(u==='/jogo.nes')return r.end(romNes());
    if(!/^\/(player|tema|sons|botoes|estados|emulatorjs|fontes)/.test(u)||!f.startsWith(RAIZ+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){r.statusCode=404;return r.end()}
    r.setHeader('content-type',TIPO[path.extname(f)]||'application/octet-stream');let b=fs.readFileSync(f);
    if(/player\.(js|html)$/.test(f))b=b.toString().replaceAll('lume-retro://app/','/').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/i,'');r.end(b);
  }).listen(0,'127.0.0.1');await new Promise(r=>s.on('listening',r));
  let falhas=0;const T=async(nome,f)=>{try{await f();console.log('ok   ',nome)}catch(e){falhas++;console.log('FALHA',nome,'->',e.message.split('\n').slice(0,3).join(' '))}};
  const n=await abre();
  try{
    const p=await n.pagina();await p.chama('Page.addScriptToEvaluateOnNewDocument',{source:PONTE});await p.tamanho(1024,768);
    await p.chama('Page.navigate',{url:'http://127.0.0.1:'+s.address().port+'/player.html'});await p.ate('window.__lumeRetroStarted',60000);await dorme(600);
    const aperta=async i=>{for(const v of [true,false]){await p.js(`__pad.buttons[${i}]={pressed:${v},value:${+v}};0`);await dorme(250)}},apertou=()=>p.js('EJS_emulator.gameManager.getSaveFile()[2]'),menu=a=>p.js(`(async()=>{__lumeRetro.openMenu();${a.map(x=>`await __lumeRetro.act('${x}');`).join('')}})()`);
    await T('controle ligado antes de o jogo abrir vale no jogo',async()=>{assert.equal(await apertou(),0);await aperta(0);assert.equal(await apertou(),1)});
    await T('estado salvo leva a foto do jogo, sem espera',async()=>{await p.js('__lumeRetro.openMenu()');await dorme(500);const t=Date.now();await menu(['save','slot-2']);const ms=Date.now()-t;assert.ok(await p.js('__estados[2].foto?.length>100'),'sem foto');assert.ok(ms<1200,ms+' ms')});
    await T('teclas padrão não desfazem os botões do controle',async()=>{const A=()=>p.js('EJS_emulator.controls[0][8].value2');await menu(['btn-swap']);const trocado=await A();assert.equal(trocado,'BUTTON_2');await menu(['keys-reset']);assert.equal(await A(),trocado)});
  }finally{await n.fecha();s.close()}
  console.log(falhas?falhas+' falhas':'test-jogo-controle: ok');process.exit(falhas?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
