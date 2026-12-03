// Escanear pasta ou disco no app de verdade, com um "HD externo" simulado.
// Uso: node test/test-scan-app.js <pasta-com-roms-de-teste> [pasta-de-saida]
// A pasta de ROMs precisa dos homebrews livres do test-retro.js (240pee.nes, gb240p.gb, 240pee_mb.gba, ucity.gbc, gridlee.zip).
// O "HD" mistura pastas com nome de console, pastas sem nome e um .zip; depois é "desligado" (renomeado) e "ligado" de novo.
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const zlib=require('zlib');

const root=path.join(__dirname,'..');
const source=path.resolve(process.argv[2]||'');
const out=path.resolve(process.argv[3]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-scan-app-')));
const profile=path.join(out,'perfil'),roms=path.join(out,'roms'),hd=path.join(out,'HD externo'),unplugged=hd+' (desligado)';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const report={passos:[]};let failures=0;
const step=(name,ok,detail)=>{if(!ok)failures++;report.passos.push({name,ok,detail});console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail):'')};
const PORT=9363;

async function cdp(wsUrl){
  const ws=new WebSocket(wsUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();
  ws.onclose=()=>{for(const resolve of pending.values())resolve({});pending.clear()};
  ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.id&&pending.has(msg.id)){pending.get(msg.id)(msg);pending.delete(msg.id)}};
  const call=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.result?.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,300));return r.result?.result?.value};
  const shot=async file=>{const r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(file,Buffer.from(r.result.data,'base64'));return file};
  return {call,evaluate,shot,close:()=>ws.close()};
}
async function list(){try{return await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json()}catch{return []}}
async function waitFor(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){const v=await fn().catch(()=>null);if(v)return v;await sleep(400)}throw new Error('Tempo esgotado: '+label)}
function zipOne(name,content){
  const crc=zlib.crc32(content),n=Buffer.from(name);
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt32LE(crc,14);local.writeUInt32LE(content.length,18);local.writeUInt32LE(content.length,22);local.writeUInt16LE(n.length,26);
  const cd=Buffer.alloc(46);cd.writeUInt32LE(0x02014b50,0);cd.writeUInt16LE(20,4);cd.writeUInt16LE(20,6);cd.writeUInt32LE(crc,16);cd.writeUInt32LE(content.length,20);cd.writeUInt32LE(content.length,24);cd.writeUInt16LE(n.length,28);
  const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(46+n.length,12);end.writeUInt32LE(30+n.length+content.length,16);
  return Buffer.concat([local,n,content,cd,n,end]);
}
const put=(rel,data)=>{const f=path.join(hd,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,data);return f};

(async()=>{
  fs.mkdirSync(path.join(profile,'retro'),{recursive:true});
  fs.writeFileSync(path.join(profile,'retro','config.json'),JSON.stringify({romRoot:roms}));
  put('Coleção/Nintendo/NES/240pee.nes',fs.readFileSync(path.join(source,'240pee.nes')));            // pasta com nome do console
  put('backup antigo/coisas/gb240p.gb',fs.readFileSync(path.join(source,'gb240p.gb')));             // sem pasta: pela extensão
  put('backup antigo/zips/uCity (World) (v1.3).zip',zipOne('uCity (World) (v1.3).gbc',fs.readFileSync(path.join(source,'ucity.gbc')))); // .zip com um jogo
  put('Coleção/Arcade/gridlee.zip',fs.readFileSync(path.join(source,'gridlee.zip')));               // fliperama pela pasta
  put('Coleção/Game Boy Advance/240pee_mb.gba',fs.readFileSync(path.join(source,'240pee_mb.gba')));
  put('backup antigo/sem nome.bin',Buffer.alloc(40000));                                             // não identificado
  put('fotos/ferias.jpg',Buffer.alloc(20000));

  const exe=process.env.LUME_APP_EXE;
  const electron=exe||require(path.join(root,'node_modules','electron'));
  const child=spawn(electron,exe?['--remote-debugging-port='+PORT]:['.','--remote-debugging-port='+PORT],{cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:profile},stdio:'ignore'});
  try{
    const mainTarget=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),30000,'janela principal');
    const main=await cdp(mainTarget.webSocketDebuggerUrl);
    await main.call('Page.enable');
    await waitFor(()=>main.evaluate('Boolean(window.lumeRetroUi&&window.lumeNav)'),30000,'tela');
    await sleep(1500);
    step('Biblioteca começa vazia',await main.evaluate('window.lumeRetroUi.library.games.length')===0);
    await main.evaluate("document.getElementById('openRetro').click(),true");await sleep(400);
    const buttons=await main.evaluate("[...document.querySelectorAll('.retro-options button')].map(b=>b.textContent)");
    step('Botões "Escanear pasta ou disco" e "Pastas escaneadas"',buttons.includes('Escanear pasta ou disco')&&buttons.some(b=>/^Pastas escaneadas/.test(b)),buttons);
    // A janela de escolher pasta é do Windows; o teste chama o mesmo caminho com a pasta já escolhida.
    await main.evaluate("document.getElementById('retroSources').click(),true");await sleep(300);
    await main.evaluate('window.lumeRetroUi.startScan('+JSON.stringify(hd)+')');
    const scan=await main.evaluate('window.lumeRetroUi.lastScan');
    step('Escaneou o HD e achou 5 jogos',scan?.found===5,scan&&{porConsole:scan.byConsole,naoIdentificados:scan.unknownCount});
    step('Cada jogo no console certo',JSON.stringify(scan?.byConsole)===JSON.stringify({nes:1,gb:1,gbc:1,arcade:1,gba:1})||['nes','gb','gbc','arcade','gba'].every(k=>scan?.byConsole?.[k]===1),scan?.byConsole);
    step('Arquivo sem assinatura aparece como não identificado',scan?.unknownCount===1,scan?.unknownExamples);
    await sleep(500);
    report.printResultado=await main.shot(path.join(out,'scan-1-resultado.png'));
    const lib=await main.evaluate('window.lumeRetroUi.library');
    step('Jogos do HD entram na biblioteca',lib.games.length===5,lib.games.map(g=>g.console+': '+g.title));
    const srcInfo=lib.sources?.[0];
    step('HD aparece em "Já escaneados" como conectado',srcInfo?.online&&srcInfo.count===5,srcInfo);
    step('Nada foi criado no HD',(()=>{let n=0;(function w(d){for(const e of fs.readdirSync(d,{withFileTypes:true}))e.isDirectory()?w(path.join(d,e.name)):n++})(hd);return n===7})());
    await main.evaluate("document.getElementById('scanDialog').close(),true");
    await main.evaluate("document.querySelector('#emuFilters [data-console-filter=\"games\"]')?.click(),true");await sleep(800);
    report.printConsoles=await main.shot(path.join(out,'scan-2-consoles.png'));
    // Detalhes mostram onde o jogo está e ele roda direto do HD
    const gb=lib.games.find(g=>g.console==='gb');
    await main.evaluate('window.lumeRetroUi.openDetails('+JSON.stringify(gb.id)+'),true');await sleep(500);
    const local=await main.evaluate("[...document.querySelectorAll('#retroDetails dt')].map(d=>d.textContent+': '+d.nextElementSibling.textContent).find(t=>t.startsWith('Local'))");
    step('Detalhes mostram o local no HD',local&&local.includes('HD externo'),local);
    report.printDetalhes=await main.shot(path.join(out,'scan-3-detalhes.png'));
    await main.evaluate("document.getElementById('retroDialog').close(),true");
    for(const game of [gb,lib.games.find(g=>g.console==='gbc')]){
      const before=new Set((await list()).map(t=>t.id));
      await main.evaluate('window.lumeRetroUi.play('+JSON.stringify(game.id)+'),true');
      const target=await waitFor(async()=>(await list()).find(t=>!before.has(t.id)&&t.url.startsWith('lume-retro://app/player.html')),20000,'janela do jogo');
      const player=await cdp(target.webSocketDebuggerUrl);
      let started=false;try{started=await waitFor(()=>player.evaluate('window.__lumeRetro&&window.__lumeRetro.started'),40000,'jogo iniciar')}catch{}
      await sleep(2000);
      const core=await player.evaluate('window.EJS_emulator&&window.EJS_emulator.getCore()').catch(()=>null);
      step('Jogo do HD roda: '+game.file,Boolean(started),{nucleo:core});
      await player.evaluate('window.__lumeRetro.act("exit"),true').catch(()=>{});
      await waitFor(async()=>!(await list()).some(t=>t.id===target.id),10000,'fechar').catch(()=>{});
      player.close();
    }
    // "Desliga" o HD (renomeia a pasta) e atualiza: os jogos somem, a fonte fica desconectada
    fs.renameSync(hd,unplugged);
    await main.evaluate('window.lumeRetroUi.refresh(false)');
    const off=await main.evaluate('[window.lumeRetroUi.library.games.length,window.lumeRetroUi.library.sources[0].online]');
    step('HD desligado: jogos somem e a pasta fica "Desconectado"',off[0]===0&&off[1]===false,off);
    await main.evaluate("document.getElementById('retroSources').click(),true");await sleep(400);
    const offText=await main.evaluate("document.querySelector('#scanSourceList li').textContent");
    step('Lista explica que é só ligar o HD',/Desconectado/.test(offText),offText.slice(0,120));
    report.printDesligado=await main.shot(path.join(out,'scan-4-hd-desligado.png'));
    await main.evaluate("document.getElementById('scanDialog').close(),true");
    fs.renameSync(unplugged,hd);
    await main.evaluate('window.lumeRetroUi.refresh(false)');
    step('HD ligado de novo: jogos voltam sem escanear outra vez',await main.evaluate('window.lumeRetroUi.library.games.length')===5);
    // Tirar da lista não apaga nada
    const id=await main.evaluate('window.lumeRetroUi.library.sources[0].id');
    await main.evaluate("document.getElementById('retroSources').click(),true");await sleep(300);
    await main.evaluate("document.querySelector('[data-source-remove]').click(),true");await sleep(1500);
    const after=await main.evaluate('[window.lumeRetroUi.library.games.length,window.lumeRetroUi.library.sources.length]');
    step('Tirar da lista: jogos saem da biblioteca e os arquivos continuam no HD',after[0]===0&&after[1]===0&&fs.existsSync(path.join(hd,'backup antigo','coisas','gb240p.gb')),{biblioteca:after,fonte:id});
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{
    fs.writeFileSync(path.join(out,'resultado-teste-escanear.json'),JSON.stringify(report,null,2));
    child.kill();
  }
  console.log(failures?failures+' falha(s).':'TESTE DO ESCANEAR NO APP OK');
  process.exit(failures?1:0);
})();
