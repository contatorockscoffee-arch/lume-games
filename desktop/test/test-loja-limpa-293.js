// 2.9.3: Loja limpa — só aparece card com link de download, sem card repetido.
// Só dados INVENTADOS (Jogo Teste…, códigos falsos, links example.com e magnet 000…). Não lê catálogo nenhum.
// Rodar: node test/test-loja-limpa-293.js
//
// Parte 1: regras puras (app/agrupamento-codigo.js).
// Parte 2: carrega o app/catalog-sources.js DE VERDADE num ambiente simulado (sem Electron) e roda a abertura do
//          app e a sincronização. Isso pega erro de inicialização como o da 2.9.2 (ReferenceError ao abrir).
const assert=require('assert');
const fs=require('fs');
const path=require('path');
const vm=require('vm');
const ag=require(path.join(__dirname,'..','app','agrupamento-codigo.js'));
const platforms=require(path.join(__dirname,'..','app','catalog-platforms.js'));

let ok=0,falhas=0;
async function caso(nome,fn){try{await fn();ok++;console.log('  ok  '+nome)}catch(e){falhas++;console.log('  FALHOU  '+nome+'\n        '+(e.stack||e.message).split('\n').slice(0,3).join('\n        '))}}
const MAG='magnet:?xt=urn:btih:0000000000000000000000000000000000000000';
const MAG2='magnet:?xt=urn:btih:1111111111111111111111111111111111111111';
let seq=0;
const jogo=campos=>({id:'teste:'+(++seq),type:'jogos',title:'Jogo Teste',files:[],totalSize:0,...campos});

(async()=>{
  console.log('Tem link?');
  await caso('magnet com btih conta',()=>assert.ok(ag.temLink(jogo({files:[{name:'a.torrent',url:MAG}]}))));
  await caso('magnet sem btih não conta',()=>assert.ok(!ag.temLink(jogo({files:[{name:'a.torrent',url:'magnet:?dn=nada'}]}))));
  await caso('URL https conta',()=>assert.ok(ag.temLink(jogo({files:[{name:'a.pkg',url:'https://example.com/a.pkg'}]}))));
  await caso('item sem arquivos não conta',()=>assert.ok(!ag.temLink(jogo({files:[]}))));
  await caso('item só com capa/página não conta',()=>assert.ok(!ag.temLink(jogo({cover:'https://example.com/capa.jpg',detailsUrl:'https://example.com/x',files:[]}))));
  await caso('arquivo sem URL de fonte JSON não conta',()=>assert.ok(!ag.temLink(jogo({sourceId:'https://raw.githubusercontent.com/x/y/main/z.json',files:[{name:'a.pkg'}]}))));
  await caso('arquivo do Internet Archive (sem URL) conta',()=>{
    assert.ok(ag.temLink(jogo({archiveId:'item-teste',files:[{name:'a.iso'}]})));
    assert.ok(ag.temLink(jogo({detailsUrl:'https://archive.org/details/item-teste',files:[{name:'a.iso'}]})));
  });

  console.log('\nRegião no nome não separa o jogo (igual ao PS4)');
  await caso('semRegiao tira (EU) [US] (Europe), mantém o resto',()=>{
    assert.strictEqual(ag.semRegiao('Jogo Teste (EU)').trim(),'Jogo Teste');
    assert.strictEqual(ag.semRegiao('Jogo Teste [US]').trim(),'Jogo Teste');
    assert.strictEqual(ag.semRegiao('Jogo Teste (Europe)').trim(),'Jogo Teste');
    assert.strictEqual(ag.semRegiao('Jogo Teste (Remastered)'),'Jogo Teste (Remastered)');
    assert.strictEqual(ag.semRegiao('Jogo World Teste'),'Jogo World Teste');
  });
  const norm=v=>String(v||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const regras={
    plataformas:item=>platforms.classify(item).platforms,
    chavesNome:item=>['title:'+norm(ag.semRegiao(item.title))].filter(k=>!/:$/.test(k)),
    tipo:item=>ag.tipoPorKind(platforms.classify(item).kind)
  };
  await caso('"Jogo Teste M (EU)" e "Jogo Teste M (US)" sem código = 1 card',()=>{
    const a=jogo({title:'Jogo Teste M (EU)',platformHints:'PS4',files:[{name:'a.pkg',url:'https://example.com/a.pkg'}]});
    const b=jogo({title:'Jogo Teste M (US)',platformHints:'PS4',files:[{name:'b.torrent',url:MAG}]});
    const r=ag.agrupar([a,b],regras);
    assert.strictEqual(ag.cards([a,b],r,regras.tipo).length,1);
  });

  console.log('\nROMs de várias fontes (2.9.9)');
  await caso('nome de ROM sem extensão, sem etiquetas e sem ", The"',()=>{
    const n=ag.nomeDeRom;
    assert.strictEqual(n('Rom Teste (USA, Europe) (Rev 1) [!].zip'),'rom teste');
    assert.strictEqual(n('Rom Teste (En,Fr,De).7z'),'rom teste');
    assert.strictEqual(n('Rom Teste.sfc'),'rom teste');
    assert.strictEqual(n('Lenda Teste, The - Parte 2 (Japan)'),'lenda teste parte 2');
    assert.strictEqual(n('The Lenda Teste - Parte 2'),'lenda teste parte 2');
    assert.strictEqual(n('Rom Teste Bros. 3'),'rom teste bros 3','número depois de ponto não é extensão');
    assert.strictEqual(ag.chaveRom('Rom Teste (USA).zip','snes'),'rom:snes:rom teste');
    assert.strictEqual(ag.chaveRom('','snes'),'');
  });

  console.log('\ncatalog-sources.js carregado de verdade');
  const app=carregarApp();
  await caso('abre sem erro (registra as fontes padrão)',()=>app.abrir());
  await caso('ao abrir, some da lista o item sem link e o da fonte removida (Acervo legado)',async()=>{
    const ids=app.ctx.state.items.map(i=>i.id);
    assert.strictEqual(JSON.stringify(ids.sort()),JSON.stringify(['bom-1','lume-v2:torrent-verificado:0']));
    assert.ok(!app.ctx.sources.has('lume-v2-legacy'),'a fonte Acervo legado continua registrada');
    await app.ctx.lumeAcervo.gravar();assert.strictEqual(JSON.parse(app.gravado.texto).itens.length,2,'a lista limpa não foi gravada');
    assert.strictEqual(JSON.parse(app.storage.get('meu-acervo-items-v1')).length,4,'a cópia do lugar antigo continua inteira');
  });
  await caso('regra nova força uma nova consulta das fontes padrão (uma vez)',()=>{
    assert.strictEqual(app.storage.get('meu-acervo-catalog-sync-version'),'2.9.3');
    assert.ok(!app.ctx.sources.get('lume-v2-torrent-verificado').syncedAt);
  });
  await caso('sincronizar troca os itens velhos da fonte e descarta entrada sem link',async()=>{
    app.catalogo.splice(0,app.catalogo.length,
      {title:'Jogo Teste N',identity:'CUSA90001',platform:'PS4',kind:'game',magnets:[MAG2]},
      {title:'Jogo Teste O (só capa)',identity:'CUSA90002',platform:'PS4',kind:'game',cover:'https://example.com/o.jpg',magnets:[]},
      {title:'Jogo Teste P',identity:'CUSA90003',platform:'PS4',kind:'game',urls:['https://example.com/p.pkg']});
    await app.ctx.synchronizeSource('lume-v2-torrent-verificado','auto',{deferRender:true});
    const daFonte=app.ctx.state.items.filter(i=>i.sourceId==='lume-v2-torrent-verificado');
    assert.strictEqual(JSON.stringify(daFonte.map(i=>i.title).sort()),JSON.stringify(['Jogo Teste N','Jogo Teste P']));
    assert.ok(daFonte.every(i=>ag.temLink(i)));
    assert.ok(app.ctx.state.items.some(i=>i.id==='bom-1'),'item de outra fonte não pode sumir');
  });
  await caso('Loja: item sem link nunca vira card nem conta na seção',()=>{
    app.ctx.state.items.push({id:'sem-link-2',sourceId:'https://raw.githubusercontent.com/x/y/main/z.json',type:'jogos',title:'Jogo Teste Q',files:[]});
    assert.ok(app.ctx.gitCatalog.isLegacyPlaceholder(app.ctx.state.items.at(-1)));
    const cards=app.ctx.filteredItems();
    assert.ok(!cards.some(i=>i.id==='sem-link-2'));
    assert.ok(cards.length>0);
  });

  await caso('mesma ROM de 3 fontes (Archive, link, magnet) = 1 card com 3 opções',()=>{
    const rom=(id,title,file,url,extra={})=>({id,sourceId:'fonte-'+id,type:'jogos',title,contentKind:'rom',files:[{name:file,url}],...extra});
    app.ctx.state.items=[
      rom('r1','Rom Teste (USA, Europe) (Rev 1)','Rom Teste (USA, Europe) (Rev 1).sfc','https://example.com/r1.sfc'),
      rom('r2','Rom Teste (En,Fr,De) [!]','Rom Teste (En,Fr,De) [!].zip','https://example.com/r2.zip',{lojaConsole:'snes'}),
      rom('r3','Rom Teste.sfc','Rom Teste.sfc',MAG+'&dn=Rom%20Teste.sfc'),
    ];
    const g=app.ctx.agrupamentoAtual();
    assert.strictEqual(g.grupoDe.get('r1'),g.grupoDe.get('r2'));
    assert.strictEqual(g.grupoDe.get('r1'),g.grupoDe.get('r3'));
    assert.strictEqual(app.ctx.filteredItems().length,1,'um card só');
  });
  await caso('mesmo nome em consoles diferentes continua separado (NES × Game Boy × CPS1)',()=>{
    const rom=(id,file,extra={})=>({id,sourceId:'fonte-'+id,type:'jogos',title:'Rom Teste Blocos',contentKind:'rom',files:[{name:file,url:'https://example.com/'+id}],...extra});
    app.ctx.state.items=[rom('n1','Rom Teste Blocos.nes'),rom('n2','Rom Teste Blocos (USA).nes'),rom('g1','Rom Teste Blocos.gb'),rom('c1','Rom Teste Blocos.zip',{lojaConsole:'cps1'})];
    const g=app.ctx.agrupamentoAtual();
    assert.strictEqual(g.grupoDe.get('n1'),g.grupoDe.get('n2'),'as duas de NES juntam');
    assert.notStrictEqual(g.grupoDe.get('n1'),g.grupoDe.get('g1'),'NES e Game Boy separados');
    assert.notStrictEqual(g.grupoDe.get('n1'),g.grupoDe.get('c1'),'NES e CPS1 separados');
    assert.strictEqual(app.ctx.filteredItems().length,3);
  });
  await caso('jogo de PS4 não muda: continua juntando pelo nome com região',()=>{
    app.ctx.state.items=[
      {id:'p1',sourceId:'a',type:'jogos',title:'Jogo Teste Z (EU)',platformHints:'PS4',files:[{name:'z.pkg',url:'https://example.com/z.pkg'}]},
      {id:'p2',sourceId:'b',type:'jogos',title:'Jogo Teste Z (US)',platformHints:'PS4',files:[{name:'z2.pkg',url:'https://example.com/z2.pkg'}]},
    ];
    assert.strictEqual(app.ctx.filteredItems().length,1);
  });

  console.log('\n'+ok+' ok, '+falhas+' falha(s)');
  process.exit(falhas?1:0);
})();

// ---------------------------------------------------------------- ambiente simulado do app (sem Electron)
function carregarApp(){
  const storage=new Map(),gravado={};
  const itens=[
    {id:'bom-1',sourceId:'https://raw.githubusercontent.com/x/y/main/z.json',type:'jogos',title:'Jogo Teste A',files:[{name:'a.pkg',url:'https://example.com/a.pkg'}]},
    {id:'sem-link-1',sourceId:'https://raw.githubusercontent.com/x/y/main/z.json',type:'jogos',title:'Jogo Teste B',cover:'https://example.com/b.jpg',files:[]},
    {id:'lume-v2:legacy:0',sourceId:'lume-v2-legacy',type:'jogos',title:'Jogo Teste C',files:[{name:'c.torrent',url:MAG}]},
    {id:'lume-v2:torrent-verificado:0',sourceId:'lume-v2-torrent-verificado',type:'jogos',title:'Jogo Teste D',files:[{name:'d.torrent',url:MAG}]}
  ];
  storage.set('meu-acervo-items-v1',JSON.stringify(itens));
  const catalogo=[];
  // qualquer elemento do DOM: aceita qualquer propriedade/chamada
  const stub=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>'':k==='value'?'all':k==='hidden'?false:stub(),set:()=>true,apply:()=>stub()});
  const ctx={
    console,URL,Intl,JSON,Map,Set,WeakMap,Promise,setTimeout,clearTimeout,Date,Number,String,Boolean,Array,Object,RegExp,Math,Error,
    localStorage:{getItem:k=>storage.has(k)?storage.get(k):null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)},
    document:stub(),Option:function(){},
    $:()=>stub(),$$:()=>[],el:stub(),settingsDialog:stub(),
    render(){},openDetails(){},saveItems(){ctx.lumeAcervo.mudou()},showToast(){},syncTransferCards(){},
    escapeHtml:v=>String(v),metadataError:e=>String(e),parseIdentifier:v=>v,fetchArchiveItem:async()=>{throw new Error('rede')},
    downloadDesktop(){},sendDesktop(){},
    window:{desktop:{acervoLer:()=>({texto:'',existe:false}),acervoGravar:async t=>{gravado.texto=t},contaCatalogo:async()=>0,readTestCatalog:async()=>null,readLumeV2Catalog:async()=>({items:catalogo})}}
  };
  ctx.globalThis=ctx;
  vm.createContext(ctx);
  const rodar=arquivo=>vm.runInContext(fs.readFileSync(path.join(__dirname,'..','app',arquivo),'utf8'),ctx,{filename:arquivo});
  // mesmos módulos e na mesma ordem do index.html (os que a Loja usa)
  vm.runInContext('var module=undefined;',ctx);
  rodar('acervo-tela.js');ctx.lumeAcervo=ctx.window.lumeAcervo;
  for(const arquivo of ['agrupamento-codigo.js','catalog-json.js','catalog-platforms.js','default-sources.js','consoles-loja.js'])rodar(arquivo);
  vm.runInContext(`
    var state={items:lumeAcervo.itens(),filter:'loja',query:'',selected:null};
    function matchTitle(v){return String(v||'').normalize('NFD').replace(/\\p{M}/gu,'').toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu,' ').trim()}
    function filteredItems(){return state.items.filter(i=>i.type!=='filmes')}
  `,ctx);
  delete ctx.window.desktop.readGithubCatalog;   // não consulta a internet
  return {ctx,storage,gravado,catalogo,async abrir(){
    let erro=null;
    const onRej=e=>{erro=e};process.on('unhandledRejection',onRej);
    rodar('catalog-sources.js');
    vm.runInContext('globalThis.sources=sources',ctx);
    await new Promise(r=>setTimeout(r,20));
    process.off('unhandledRejection',onRej);
    if(erro)throw erro;
    if(!ctx.sources.has('lume-v2-torrent-verificado'))throw new Error('as fontes padrão não foram registradas');
  }};
}
