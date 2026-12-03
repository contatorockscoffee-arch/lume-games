// 2.9.4 — download pausado que ficava travado: botão "Pausando…" para sempre e Cancelar sem efeito, mesmo
// reabrindo o app. Causa: depois da pausa o item ficava com status 'paused' mas com pauseRequested=true salvo,
// e queueAction ignorava qualquer clique enquanto pauseRequested estivesse ligado.
// Este teste tira as funções de verdade de app/downloads.js e roda com dados inventados.
const assert=require('assert');const fs=require('fs');const path=require('path');const vm=require('vm');
const src=fs.readFileSync(path.join(__dirname,'..','app','downloads.js'),'utf8');
function fonte(nome){
  const i=src.indexOf((src.includes('async function '+nome+'(')?'async function ':'function ')+nome+'(');
  assert.ok(i>=0,'função '+nome+' não encontrada');
  let d=0,j=src.indexOf('{',i);
  for(;j<src.length;j++){if(src[j]==='{')d++;else if(src[j]==='}'&&--d===0)break}
  return src.slice(i,j+1);
}
const ctx={removidos:[],cancelados:[],console};
ctx.window={desktop:{cancelDownload:async id=>{ctx.cancelados.push(id)},pauseDownload:async()=>{},discardPartial:async o=>{ctx.removidos.push(o.name)}}};
vm.createContext(ctx);
vm.runInContext(`let desktopQueue=[];const saveDesktopQueue=()=>{},renderDesktopQueue=()=>{},pumpDesktopQueue=()=>{},
  fileUrl=(item,file)=>file.url,queueLibraryKind=()=>'pkg';
  ${src.includes('function limparJobSalvo(')?fonte('limparJobSalvo'):'function limparJobSalvo(job){return job.status==="active"?{...job,status:"queued"}:job}'}
  ${fonte('queueAction')}
  this.set=q=>{desktopQueue=q};this.get=()=>desktopQueue;this.limparJobSalvo=limparJobSalvo;this.queueAction=queueAction;`,ctx);

(async()=>{
  const travado=()=>({id:'job-1',status:'paused',pauseRequested:true,message:'Pausado. O arquivo parcial foi mantido.',
    item:{id:'teste'},file:{name:'Jogo Teste [CUSA90001].pkg',url:'https://example.com/jogo-teste.pkg'},directory:'C:\\Teste'});

  // 1) como estava salvo: ao reabrir o app, as marcas de pedido somem
  const limpo=ctx.limparJobSalvo(travado());
  assert.strictEqual(limpo.pauseRequested,false,'reabrir deve zerar pauseRequested');
  assert.strictEqual(limpo.cancelRequested,false);
  assert.strictEqual(limpo.status,'paused','continua pausado');
  assert.strictEqual(ctx.limparJobSalvo({...travado(),status:'active'}).status,'queued','ativo volta para a fila');

  // 2) mesmo sem reabrir: Cancelar num item pausado com pauseRequested ligado remove o card e o parcial
  ctx.set([travado()]);
  await ctx.queueAction('cancel','job-1');
  assert.strictEqual(ctx.get().length,0,'Cancelar tem que tirar o item da fila');
  assert.deepStrictEqual(ctx.removidos,['Jogo Teste [CUSA90001].pkg']);

  // 3) Continuar também funciona
  ctx.set([travado()]);
  await ctx.queueAction('resume','job-1');
  assert.strictEqual(ctx.get()[0].status,'queued','Continuar tem que voltar para a fila');

  // 4) download rodando com pausa pedida: Cancelar ainda é aceito
  ctx.set([{...travado(),status:'active'}]);
  await ctx.queueAction('cancel','job-1');
  assert.deepStrictEqual(ctx.cancelados,['job-1']);

  // 5) o fim do download sempre zera as marcas (finally em runDesktopJob)
  assert.ok(/finally\{job\.pauseRequested=false;job\.cancelRequested=false\}/.test(fonte('runDesktopJob')),'runDesktopJob precisa zerar as marcas');
  console.log('test-fila-travada-294: ok');
})().catch(e=>{console.error(e);process.exit(1)});
