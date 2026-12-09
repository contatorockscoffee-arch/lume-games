// 3.1.1: listas feitas a partir de arquivos trazem o nome do arquivo como título ("Jogo.Teste.CUSA90001.v1.02.Update.pkg").
// A capa não aparecia: sem o campo do código o jogo de PS4 ficava sem chave, e a busca (automática e a de um jogo só) usava o
// nome inteiro do arquivo. Carrega o app/loja-extra.js DE VERDADE num ambiente simulado, com jogos inventados.
const assert=require('assert');
const fs=require('fs');
const path=require('path');
const vm=require('vm');
const K=require('../app/capas-chave.js');

// ---------------------------------------------------------------- o nome do jogo, sem o resto do nome do arquivo
assert.equal(typeof K.nomeDoJogo,'function','capas-chave.js precisa de nomeDoJogo');
const nomes={
  'Jogo.Teste.CUSA90001.v1.02.Update.pkg':'Jogo Teste',
  'Jogo Teste [CUSA90001][v1.09].pkg':'Jogo Teste',
  'Jogo_Teste_Dois_CUSA90002_A0100_V0100.pkg':'Jogo Teste Dois',
  'Jogo-Teste-PS4-FW9.00-Backport.pkg':'Jogo Teste',
  'JOGO TESTE 5 v1.00 CUSA90005 (EUR).pkg':'JOGO TESTE 5',
  'Jogo Teste Tres (USA) (Rev 1).chd':'Jogo Teste Tres',
  'Jogo Teste.part1.rar':'Jogo Teste',
  'Jogo Teste 6.7z.001':'Jogo Teste 6',
  'Jogo Teste SLUS-90003.bin':'Jogo Teste',
  // o que já era só o nome continua igual
  'Jogo Teste Super Bros.':'Jogo Teste Super Bros.',
  'Jogo-Teste com hífen':'Jogo-Teste com hífen',
  '1942':'1942',
};
for(const [de,para] of Object.entries(nomes))assert.equal(K.nomeDoJogo(de),para,de);
assert.equal(K.serialDoTexto('Jogo.Teste.CUSA90001.v1.02.pkg'),'CUSA90001');
assert.equal(K.serialDoTexto('x','Jogo_Teste_CUSA90002_A0100.pkg'),'CUSA90002');
assert.equal(K.serialDoTexto('Jogo Teste SLUS-90003.bin'),'SLUS90003');
assert.equal(K.serialDoTexto('Jogo Teste CUSA900012'),'','número maior não é código');
// a chave de uma ROM com nome normal não muda (o pacote já publicado continua servindo)
for(const n of ['Jogo Teste (USA)','Jogo Teste II (Europe) (Rev 1)','Jogo & Teste, The (Japan)'])assert.equal(K.rom('snes',K.nomeDoJogo(n+'.sfc')),K.rom('snes',n),n);

// ---------------------------------------------------------------- a Loja de verdade
const item=(id,title,arquivo)=>({id,title,type:'jogos',cover:'',files:[{name:arquivo||title,url:'https://example.com/'+id}]});
const itens=[
  item('1','Jogo.Teste.CUSA90001.v1.02.Update.pkg'),                 // PS4 sem o campo do código
  item('2','Jogo Teste Disco (USA).chd'),                            // imagem de disco: console não sai da extensão
  item('3','Jogo Teste Sem Capa (USA).chd'),
];
const pacote={[K.ps4('CUSA90001')]:'file:///pacote/ps4.jpg',[K.rom('ps2','Jogo Teste Disco')]:'file:///pacote/disco.jpg'};
const pedidos=[];
const no=()=>({addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],append(){},after(){},classList:{add(){},toggle(){}},dataset:{},open:false});
const desktop=new Proxy({
  capasPacoteEstado:async()=>({ativo:true,dono:true,total:2}),
  capasLookup:async keys=>Object.fromEntries(keys.filter(k=>pacote[k]).map(k=>[k,pacote[k]])),
  ownerAuto:async lista=>{pedidos.push(...lista);return {total:lista.length}},
  lojaInfoRead:async()=>({}),lojaInfoStats:async()=>({}),lojaInfoFill:async()=>({total:0}),catalogValidationState:async()=>({}),
},{get:(o,k)=>k in o?o[k]:/^on[A-Z]/.test(String(k))?()=>{}:async()=>null});
const catalogPlatforms={classify:i=>/\.chd$/.test(i.title)?{kind:'rom',platforms:['multi']}:{kind:'game',platforms:['unknown']}};
const ctx={console,setTimeout,clearTimeout,setInterval:()=>0,requestIdleCallback:f=>f(),
  state:{items:itens},platformOf:i=>catalogPlatforms.classify(i),render(){},openDetails(){},ensureCover(){},capaLocal:String,formatBytes:String,
  document:{getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[],createElement:no,addEventListener(){},body:no()}};
ctx.window=ctx;ctx.desktop=desktop;ctx.capasChave=K;ctx.lumeOwner={enabled:true};ctx.capaPropria=()=>false;ctx.capaDoItem=i=>i.cover;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','app','loja-extra.js'),'utf8'),ctx,{filename:'loja-extra.js'});

(async()=>{
  const d=ctx.lumeLoja.describe(itens[0]);
  assert.equal(d.name,'Jogo Teste','o nome mostrado e procurado é só o do jogo');
  assert.equal(d.specKey,'ps4/CUSA90001','o código escrito no nome vira a chave da capa');
  await ctx.lumeLoja.reloadPack();
  assert.deepStrictEqual(itens.map(i=>ctx.lumeLoja.temCapa(i)),[true,true,false],'PS4 pelo código e disco pelo nome em outro console');
  // a capa do pacote vai para a imagem do card
  const img={src:'',getAttribute(){return this.src},addEventListener(){},dataset:{}};
  ctx.ensureCover(img,itens[1]);assert.equal(img.src,'file:///pacote/disco.jpg');
  // a busca automática do dono procura pelo nome limpo
  await ctx.lumeLoja.fillCovers(false);
  for(const p of pedidos)assert.ok(!/\.(pkg|chd)$|CUSA|\(/.test(p.nome),'nome da busca: '+p.nome);
  console.log('nome da capa 3.1.1: ok');
})().catch(e=>{console.error(e);process.exit(1)});
