// Opera o Lume de verdade (Electron) pela tela, com mouse, teclado e controle simulado, e confere o efeito de cada função.
// Tudo em volta é inventado e local (ambiente.js). Uma falha não para as outras: no fim saem resultado.json e resultado.md.
// Uso: node test/real/funcoes.js [pasta de saída]      SO=2.7,emulacao roda só esses grupos (a conta sempre roda)
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert');
const {monta}=require('./ambiente'),base=require('./base');
const saida=path.resolve(process.argv[2]||path.join(os.tmpdir(),'lume-real')),t=base({saida,so:process.env.SO?.split(',')});
const partes={...require('./parte1'),...require('./parte2'),...require('./parte3'),...require('./parte4'),...require('./parte5')};
(async()=>{
  fs.rmSync(saida,{recursive:true,force:true});t.A=await monta(path.join(saida,'mundo'));t.p=await t.A.abre();
  await t.ate("document.readyState==='complete'&&Boolean(window.lumeNav&&window.lumeAdminUi)",45000,'o app carregar');
  for(const n of ['conta','cabecalho','ajustes','loja','downloads','jogos','emuladores','jogo','comunidade','aparelhos','administracao','extraidos','resto','mais','controle','emulacao','fotos','reabrir','fim']){
    if(n==='reabrir')await t.T('Nenhum erro de script na janela principal',async()=>{const e=[...new Set(t.p.erros)].filter(x=>!/ERR_BLOCKED|ERR_FAILED|Failed to load resource/.test(x));assert.equal(e.length,0,e.slice(0,4).join(' / '))},'Todas as telas');
    await partes[n](t);await t.limpa().catch(()=>{});
  }
  console.log('\nEndereços de fora que o app tentou e o teste cortou:',await t.A.ctl('/cortados').catch(()=>[]));
})().catch(e=>{console.error(e);t.anota('(o teste parou)','falhou',e)}).finally(async()=>{
  try{await t.A?.fecha()}catch{}
  const R=t.resultado,n=r=>R.filter(x=>x.r===r).length;
  fs.mkdirSync(saida,{recursive:true});fs.writeFileSync(path.join(saida,'resultado.json'),JSON.stringify({resultado:R,medidas:t.medidas},null,1));
  fs.writeFileSync(path.join(saida,'resultado.md'),['| Item | Função | Onde fica agora | Resultado |','|---|---|---|---|',...R.map(x=>'| '+[x.grupo,x.nome,x.onde,x.r+(x.por?': '+x.por:'')].map(v=>v.replace(/\|/g,'/')).join(' | ')+' |')].join('\n')+'\n');
  try{fs.copyFileSync(path.join(saida,'mundo','app.log'),path.join(saida,'app.log'));fs.rmSync(path.join(saida,'mundo'),{recursive:true,force:true})}catch{}
  console.log(`\n${n('passou')} passaram, ${n('falhou')} falharam, ${n('não deu para testar aqui')} não dão para testar aqui`);process.exit(n('falhou')?1:0);
});
