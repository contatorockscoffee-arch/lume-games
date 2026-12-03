// 2.9.4 — Games › Baixados: "Enviar ao PS4" manda o arquivo que já está no PC (fila do FTP), sem baixar de novo,
// e aparece mesmo que o item não esteja mais na Loja. Funções tiradas de app/retro-ui.js; dados inventados.
const assert=require('assert');const fs=require('fs');const path=require('path');const vm=require('vm');
const src=fs.readFileSync(path.join(__dirname,'..','app','retro-ui.js'),'utf8');
function fonte(nome){
  const i=src.indexOf('async function '+nome+'(');assert.ok(i>=0,'função '+nome+' não encontrada em retro-ui.js');
  let d=0,j=src.indexOf('{',i);for(;j<src.length;j++){if(src[j]==='{')d++;else if(src[j]==='}'&&--d===0)break}
  return src.slice(i,j+1);
}
(async()=>{
  const ctx={enviados:[],avisos:[],abas:[],ftp:{host:'192.0.2.10',port:2121,remotePath:'/data/pkg'}};
  ctx.window={desktop:{ftpmEnqueue:async job=>{ctx.enviados.push(job);return {ok:true,added:1}}},lumeNav:{show:a=>ctx.abas.push(a)}};
  vm.createContext(ctx);
  vm.runInContext(`const loadFtp=()=>ftp;const toast=t=>avisos.push(t);${fonte('sendLocalCopy')};this.enviar=sendLocalCopy;`,ctx);
  const entry={title:'Jogo Teste',copy:{path:'C:\\Teste\\Jogo Teste [CUSA90001].pkg',size:123}};

  await ctx.enviar(entry);
  assert.strictEqual(ctx.enviados.length,1,'tem que pôr na fila do FTP');
  const job=ctx.enviados[0];
  assert.strictEqual(job.direction,'up');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(job.items)),[{path:'C:\\Teste\\Jogo Teste [CUSA90001].pkg'}],'envia o arquivo local');
  assert.strictEqual(job.remoteFolder,'/data/pkg');
  assert.strictEqual(job.config.host,'192.0.2.10');

  // sem IP configurado: leva para a aba FTP e não envia
  ctx.ftp={};ctx.enviados.length=0;
  await ctx.enviar(entry);
  assert.strictEqual(ctx.enviados.length,0);assert.deepStrictEqual(ctx.abas,['ftp']);

  // o botão não depende mais do item estar na Loja
  assert.ok(src.includes('\'<button class="primary-button focusable" data-send>Enviar ao PS4</button>\''),'botão Enviar ao PS4 sempre presente');
  assert.ok(!/\(file\?'<button class="primary-button focusable" data-send>/.test(src),'botão não pode depender do item da Loja');
  console.log('test-enviar-baixado-294: ok');
})().catch(e=>{console.error(e);process.exit(1)});
