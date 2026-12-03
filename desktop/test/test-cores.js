// Confere que o núcleo de CADA console embutido carrega no player (arquivo do núcleo presente, íntegro e servido).
// Uso: node test/test-cores.js [pasta-de-saida]
// Usa arquivos falsos (zeros) com o nome certo: o núcleo precisa iniciar (WebAssembly carregado); o "jogo" em si
// não é válido, então o EmulatorJS pode recusar o arquivo logo depois — isso é esperado e não conta como falha.
// O teste NÃO baixa ROMs nem BIOS. Para BIOS obrigatória, cria um arquivo falso só para passar da checagem do Lume.
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const {CONSOLES}=require('../retro-consoles');

const root=path.join(__dirname,'..');
const out=path.resolve(process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-cores-test-')));
const profile=path.join(out,'perfil'),roms=path.join(out,'roms');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const results=[];
const PORT=9362;

async function cdp(wsUrl){
  const ws=new WebSocket(wsUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();
  ws.onclose=()=>{for(const resolve of pending.values())resolve({});pending.clear()};
  ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.id&&pending.has(msg.id)){pending.get(msg.id)(msg);pending.delete(msg.id)}};
  const call=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});return r.result?.result?.value};
  return {call,evaluate,close:()=>ws.close()};
}
async function list(){try{return await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json()}catch{return []}}
async function waitFor(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){const v=await fn().catch(()=>null);if(v)return v;await sleep(400)}throw new Error('Tempo esgotado: '+label)}

(async()=>{
  const web=CONSOLES.filter(c=>c.kind==='web');
  fs.mkdirSync(path.join(profile,'retro'),{recursive:true});
  fs.writeFileSync(path.join(profile,'retro','config.json'),JSON.stringify({romRoot:roms}));
  for(const c of web){
    fs.mkdirSync(path.join(roms,c.id),{recursive:true});
    fs.writeFileSync(path.join(roms,c.id,'teste-do-nucleo.'+(c.ext[0]||'zip')),Buffer.alloc(65536));
    if(c.bios?.required)fs.writeFileSync(path.join(roms,c.id,c.bios.files[0]),Buffer.alloc(16384));
  }
  const exe=process.env.LUME_APP_EXE;
  const electron=exe||require(path.join(root,'node_modules','electron'));
  const child=spawn(electron,exe?['--remote-debugging-port='+PORT]:['.','--remote-debugging-port='+PORT],{cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:profile},stdio:'ignore'});
  try{
    const mainTarget=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),30000,'janela principal');
    const main=await cdp(mainTarget.webSocketDebuggerUrl);
    const lib=await waitFor(()=>main.evaluate('window.lumeRetroUi&&window.lumeRetroUi.library.games.length?window.lumeRetroUi.library:null'),30000,'biblioteca');
    for(const c of web){
      const game=lib.games.find(g=>g.console===c.id);
      if(!game){results.push({console:c.id,core:c.core,ok:false,motivo:'arquivo não listado'});console.log('FALHA',c.id,'arquivo não listado');continue}
      const before=new Set((await list()).map(t=>t.id));
      const started=await main.evaluate('window.desktop.retroPlay('+JSON.stringify(game.id)+').then(()=>"ok",e=>e.message)');
      if(started!=='ok'){results.push({console:c.id,core:c.core,ok:false,motivo:started});console.log('FALHA',c.id,started);continue}
      let row={console:c.id,core:c.core,ok:false};
      try{
        const target=await waitFor(async()=>(await list()).find(t=>!before.has(t.id)&&t.url.startsWith('lume-retro://app/player.html')),20000,'janela');
        const player=await cdp(target.webSocketDebuggerUrl);
        const state=await waitFor(()=>player.evaluate('(()=>{const e=window.EJS_emulator;if(!e)return null;if(e.Module||e.failedToStart)return {module:Boolean(e.Module),failed:Boolean(e.failedToStart),text:(e.textElem&&e.textElem.innerText)||"",isolated:window.crossOriginIsolated};return null})()'),90000,'núcleo');
        row={...row,ok:state.module,nucleoCarregado:state.module,isolado:state.isolated,mensagem:state.text.slice(0,80)};
        if(c.threads&&!state.isolated)row.ok=false;
        player.close();
        await main.evaluate("true");
        const t=(await list()).find(x=>x.id===target.id);
        if(t)await fetch('http://127.0.0.1:'+PORT+'/json/close/'+t.id).catch(()=>{});
      }catch(error){row.motivo=error.message}
      results.push(row);
      console.log(row.ok?'OK   ':'FALHA',c.id.padEnd(16),c.core.padEnd(18),row.nucleoCarregado?'núcleo carregado':'',c.threads?('isolado='+row.isolado):'',row.motivo||'');
      await sleep(1500);
    }
  }finally{
    fs.writeFileSync(path.join(out,'resultado-teste-nucleos.json'),JSON.stringify(results,null,2));
    child.kill();
  }
  const bad=results.filter(r=>!r.ok);
  console.log(bad.length?bad.length+' núcleo(s) falharam: '+bad.map(r=>r.console).join(', '):'TESTE DOS NÚCLEOS OK ('+results.length+')');
  process.exit(bad.length?1:0);
})().catch(error=>{console.error(error);process.exit(1)});
