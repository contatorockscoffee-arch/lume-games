// 2.9.10: a busca automática da conta dona não baixa capa que já vem no pacote do app. Antes ela pedia o catálogo inteiro a
// cada abertura. Carrega o app/loja-extra.js DE VERDADE num ambiente simulado, com jogos inventados.
const assert=require('assert');
const fs=require('fs');
const path=require('path');
const vm=require('vm');
const K=require('../app/capas-chave.js');

const item=(id,title)=>({id,title,type:'jogos',cover:'',files:[{name:title+'.sfc',url:'https://example.com/'+id}]});
const itens=[item('1','Zeta Inventado'),item('2','Beta Inventado'),item('3','Novo Inventado')];
const pacote={[K.rom('snes','Zeta Inventado')]:'file:///pacote/zeta.jpg',[K.rom('snes','Beta Inventado')]:'gerada'};
const pedidos=[];let falha=false;
const no=()=>({addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],append(){},after(){},classList:{add(){},toggle(){}},dataset:{},open:false});
const desktop=new Proxy({
  lojaCoversKnown:async()=>({}),
  capasPacoteEstado:async()=>({ativo:true,dono:true,total:2}),
  // o pacote demora: a busca tem que esperar por ele
  capasLookup:async keys=>{if(falha)throw new Error('teste');await new Promise(r=>setTimeout(r,120));return Object.fromEntries(keys.filter(k=>pacote[k]).map(k=>[k,pacote[k]]))},
  lojaCoversFill:async(lista,o)=>{pedidos.push({nomes:lista.map(x=>x.label).sort(),force:Boolean(o.force)});return {total:lista.length}},
  lojaInfoRead:async()=>({}),lojaInfoStats:async()=>({}),lojaInfoFill:async()=>({total:0}),catalogValidationState:async()=>({}),
},{get:(o,k)=>k in o?o[k]:/^on[A-Z]/.test(String(k))?()=>{}:async()=>null});
const ctx={console,setTimeout,clearTimeout,setInterval:()=>0,requestIdleCallback:f=>f(),
  state:{items:itens},platformOf:()=>({kind:'rom',platforms:['snes']}),render(){},openDetails(){},ensureCover(){},formatBytes:String,
  document:{getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[],createElement:no,addEventListener(){},body:no()}};
ctx.window=ctx;ctx.desktop=desktop;ctx.capasChave=K;ctx.lumeOwner={enabled:true};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','app','loja-extra.js'),'utf8'),ctx,{filename:'loja-extra.js'});

(async()=>{
  // logo ao abrir, antes de o pacote responder
  await ctx.lumeLoja.fillCovers(false);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(pedidos)),[{nomes:['Novo Inventado'],force:false}],'só o item que o pacote não conhece');
  // botão "Buscar capas da Loja agora": também tenta os que ficaram com capa desenhada
  pedidos.length=0;await ctx.lumeLoja.fillCovers(true);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(pedidos)),[{nomes:['Beta Inventado','Novo Inventado'],force:true}]);
  assert.deepStrictEqual(itens.map(i=>ctx.lumeLoja.temCapa(i)),[true,true,false]);
  // a lista chega (ou cresce) depois de o pacote ter sido lido: confere o pacote antes de buscar
  pedidos.length=0;itens.push(item('4','Tarde Inventado'),item('5','Outro Inventado'));pacote[K.rom('snes','Tarde Inventado')]='file:///pacote/tarde.jpg';
  await ctx.lumeLoja.fillCovers(false);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(pedidos)),[{nomes:['Novo Inventado','Outro Inventado'],force:false}],'item que chegou depois e está no pacote');
  // duas leituras ao mesmo tempo: vale a mais nova
  itens.push(item('6','Duplo Inventado'));pacote[K.rom('snes','Duplo Inventado')]='file:///pacote/duplo.jpg';
  const velha=ctx.lumeLoja.reloadPack();itens.push(item('7','Final Inventado'));pacote[K.rom('snes','Final Inventado')]='file:///pacote/final.jpg';
  await Promise.all([velha,ctx.lumeLoja.reloadPack()]);assert(ctx.lumeLoja.temCapa(itens[5])&&ctx.lumeLoja.temCapa(itens[6]));
  // o pacote não respondeu: não busca o que não conseguiu conferir
  pedidos.length=0;falha=true;itens.push(item('8','Erro Inventado'));await ctx.lumeLoja.fillCovers(false);
  assert(!pedidos.some(p=>p.nomes.includes('Erro Inventado')),'sem conferir no pacote não há busca');
  console.log('test-capas-dono-2910: ok');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
