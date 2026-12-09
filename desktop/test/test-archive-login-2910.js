// 2.9.10 — arquivo do Internet Archive que pede login (HTTP 401). Antes o download só falhava, com a mensagem do servidor
// alternativo misturada, e Configurações dizia "sessão ativa" sem login nenhum.
// Offline: respostas e cookies inventados; as funções da fila saem de app/downloads.js de verdade.
const assert=require('assert');const fs=require('fs');const os=require('os');const path=require('path');const vm=require('vm');
const D=require('../downloader');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-archive-'));
const PKG=Buffer.concat([Buffer.from('7f434e54','hex'),Buffer.alloc(1000,7)]);
const resp=(status,url,corpo,tipo='application/octet-stream',extra={})=>({status,ok:status>=200&&status<300,url,headers:new Headers({'content-type':tipo,'content-length':String(corpo.length),...extra}),body:new Blob([corpo]).stream()});
const LINK='https://archive.org/download/item-teste/Jogo%20Teste.pkg';
async function baixa(nome,{conectado=false,archive,parcial}={}){
  const pedidos=[],eventos=[],alvo=path.join(dir,nome+'.pkg');
  if(parcial){fs.writeFileSync(alvo+'.part',PKG.subarray(0,parcial));fs.writeFileSync(alvo+'.part.json',JSON.stringify({url:LINK,total:PKG.length}))}
  const d=D.createDownloader({publicHttps:u=>u,send:(_c,e)=>eventos.push(e),archiveConectado:async()=>conectado,retryDelays:[5],
    fetchFor:()=>async url=>{pedidos.push(new URL(url).hostname);return new URL(url).hostname==='pkg-zone.com'?resp(200,url,Buffer.from('{"erro":1}'),'application/json'):archive(pedidos.length)}});
  let erro='';try{await d.download(LINK,alvo,'t','Jogo Teste.pkg','J',undefined,{titleId:'CUSA90001'})}catch(e){erro=e.message}
  return {erro,pedidos,ultimo:eventos.at(-1),parcial:fs.existsSync(alvo+'.part')?fs.statSync(alvo+'.part').size:0,pronto:fs.existsSync(alvo)};
}
const nega=()=>resp(401,LINK,Buffer.from('x'),'text/html');

(async()=>{
  // 1) sem conta: diz que falta o login, sem a conversa do pkg-zone, e o card volta a mostrar o Archive
  let r=await baixa('a',{archive:nega});
  assert.match(r.erro,/^O Internet Archive pede login/);assert.doesNotMatch(r.erro,/pkg-zone|JSON/);
  assert.strictEqual(r.ultimo.host,'archive.org');
  // 2) com conta e mesmo assim negado: não manda entrar de novo sem explicar, e não promete que vai baixar
  r=await baixa('b',{archive:nega,conectado:true});
  assert.match(r.erro,/não liberou este arquivo para a sua conta/);assert.doesNotMatch(r.erro,/pede login/);
  // 3) com parcial: o motivo aparece (antes: "não confirmou a retomada") e o parcial fica
  r=await baixa('c',{archive:nega,parcial:500});
  assert.match(r.erro,/^O Internet Archive pede login/);assert.strictEqual(r.parcial,500);assert.deepStrictEqual(r.pedidos,['archive.org']);
  // 4) com parcial e servidor ocupado (503): tenta de novo e termina
  r=await baixa('d',{parcial:500,archive:n=>n===1?resp(503,LINK,Buffer.from('x')):resp(206,LINK,PKG.subarray(500),'application/octet-stream',{'content-range':`bytes 500-${PKG.length-1}/${PKG.length}`})});
  assert.strictEqual(r.erro,'');assert.ok(r.pronto);

  // 5) sessão: só os dois cookies de login, valendo
  const c=(name,value='v',expirationDate)=>({name,value,expirationDate});
  assert.strictEqual(D.archiveLogado([c('abtest-identifier'),c('donation')]),false);
  assert.strictEqual(D.archiveLogado([c('logged-in-user')]),false);
  assert.strictEqual(D.archiveLogado([c('logged-in-user'),c('logged-in-sig','v',10)],20),false,'vencida');
  assert.strictEqual(D.archiveLogado([c('logged-in-user'),c('logged-in-sig','deleted')]),false);
  assert.strictEqual(D.archiveLogado([c('logged-in-user'),c('logged-in-sig','v',30)],20),true);
  assert.match(fs.readFileSync(path.join(__dirname,'..','main.js'),'utf8'),/authenticated:await archiveConectado\(\)/);

  // 6) fila: o item espera o login (não vira falha) e volta sozinho depois de entrar; pausado à mão continua pausado
  const src=fs.readFileSync(path.join(__dirname,'..','app','downloads.js'),'utf8').replace(/\r\n/g,'\n');
  const linha=ini=>{const i=src.indexOf(ini);assert.ok(i>=0,ini);return src.slice(i,src.indexOf('\n',i))};
  const funcao=ini=>{const i=src.indexOf(ini);assert.ok(i>=0,ini);return src.slice(i,src.indexOf('\n}\n',i)+2)};
  const ctx={avisos:[],logins:0};
  ctx.window={desktop:{download:async()=>{throw new Error("Error invoking remote method 'download-file': Error: "+D.ARCHIVE_PEDE_LOGIN+' Entre.')}}};
  vm.createContext(ctx);
  vm.runInContext(`let desktopQueue=[],downloadHistory=[];const nada=()=>{};const saveDesktopQueue=nada,renderDesktopQueue=nada,syncTransferCards=nada,saveDownloadHistory=nada,renderDownloadHistory=nada,pumpDesktopQueue=nada,
    fileUrl=(i,f)=>f.url,queueLibraryKind=()=>'pkg',showToast=t=>avisos.push(t),metadataError=e=>e.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
    const entrarNoArchive=async()=>{logins++;retomarDepoisDoLogin();return true};
    ${linha('const pedeLoginArchive=')}
    ${funcao('function retomarDepoisDoLogin(')}
    ${funcao('function renovaDoJob(')}
    ${funcao('async function runDesktopJob(')}
    ${funcao('async function queueAction(')}
    this.q=v=>v?desktopQueue=v:desktopQueue;this.h=()=>downloadHistory;this.run=runDesktopJob;this.acao=queueAction;`,ctx);
  const job=(id,extra)=>({id,status:'queued',item:{id},file:{name:id+'.pkg',url:LINK},...extra});
  ctx.q([job('a'),job('b',{status:'paused'})]);
  await ctx.run(ctx.q()[0]);
  assert.strictEqual(ctx.q()[0].status,'paused');assert.strictEqual(ctx.q()[0].archiveLogin,true);assert.match(ctx.q()[0].message,/^O Internet Archive pede login/);
  assert.strictEqual(ctx.h().length,0,'não entra no histórico como falha');assert.strictEqual(ctx.avisos.length,1);
  await ctx.acao('archive-login','a');
  assert.strictEqual(ctx.logins,1);assert.strictEqual(ctx.q()[0].status,'queued');assert.strictEqual(ctx.q()[1].status,'paused');

  fs.rmSync(dir,{recursive:true,force:true});
  console.log('ok: login do Internet Archive (2.9.10)');
})().catch(e=>{console.error(e);process.exit(1)});
