// Segurança da tela: texto de terceiros não vira código. Só dados INVENTADOS; não lê catálogo nenhum.
// Rodar: node test/test-seguranca-tela.js
// Carrega o app/app.js e o app/tv.js DE VERDADE num ambiente simulado (sem Electron).
const assert=require('assert');
const fs=require('fs');
const path=require('path');
const vm=require('vm');
const APP=path.join(__dirname,'..','app');
const ler=f=>fs.readFileSync(path.join(APP,f),'utf8');

let ok=0,falhas=0;
function caso(nome,fn){try{fn();ok++;console.log('  ok  '+nome)}catch(e){falhas++;console.log('  FALHOU  '+nome+'\n        '+String(e.message).split('\n').slice(0,4).join('\n        '))}}

// qualquer elemento do DOM: aceita qualquer propriedade/chamada
function stub(){return new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>'':k===Symbol.iterator?function*(){}:k==='then'?undefined:stub(),set:()=>true,apply:()=>stub(),construct:()=>stub()})}
function ambiente(extra){
  const ctx={console,URL,JSON,Map,Set,WeakMap,Promise,Date,Math,Number,String,Boolean,Array,Object,RegExp,Error,Intl,
    encodeURIComponent,decodeURIComponent,setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,clearInterval(){},requestAnimationFrame:()=>0,
    localStorage:{getItem:()=>null,setItem(){},removeItem(){}},window:stub(),navigator:stub(),Option:function(){},ResizeObserver:function(){return stub()},
    IntersectionObserver:function(){return stub()},MutationObserver:function(){return stub()},addEventListener(){},matchMedia:()=>stub(),...extra};
  ctx.globalThis=ctx;vm.createContext(ctx);return ctx;
}

console.log('Descrição de terceiros (stripHtml do app.js)');
caso('tira as marcas sem passar o texto por innerHTML de um elemento vivo',()=>{
  const vivos=[];let usouParser=false;
  const vivo=()=>{let html='';return {set innerHTML(v){html=String(v);vivos.push(html)},get textContent(){return html.replace(/<[^>]*>/g,'')}}};
  const documento=new Proxy({createElement:vivo},{get:(t,k)=>k in t?t[k]:stub()});
  class DOMParser{parseFromString(v,tipo){assert.strictEqual(tipo,'text/html');usouParser=true;return {body:{textContent:String(v).replace(/<[^>]*>/g,'')}}}}
  const ctx=ambiente({document:documento,DOMParser,lumeAcervo:{itens:()=>[],mudou(){}}});
  try{vm.runInContext(ler('app.js'),ctx,{filename:'app.js'})}catch{/* o resto da tela não importa aqui: as funções já existem */}
  vivos.length=0;
  const ataque='Jogo <b>Teste</b><img src=x onerror="window.desktop.download()">';
  assert.strictEqual(ctx.stripHtml(ataque),'Jogo Teste');
  assert.deepStrictEqual(vivos,[],'o texto de terceiros foi para innerHTML: <img onerror> rodaria');
  assert.ok(usouParser,'deve usar DOMParser (documento parado)');
  assert.strictEqual(ctx.stripHtml(),'');
  assert.strictEqual(ctx.stripHtml(null),'');
});

console.log('\nCSP do index.html');
const index=ler('index.html');
const meta=index.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/);
const csp=Object.fromEntries((meta?meta[1]:'').split(';').map(p=>p.trim().split(/\s+/)).filter(p=>p[0]).map(([d,...v])=>[d,v]));
caso('existe e vem antes de qualquer script',()=>{assert.ok(meta,'sem CSP');assert.ok(index.indexOf(meta[0])<index.indexOf('<script'))});
caso('script só do próprio app (sem unsafe-inline nem unsafe-eval)',()=>assert.deepStrictEqual(csp['script-src'],["'self'"]));
caso('nada de objeto, quadro ou <base>',()=>{for(const d of ['object-src','frame-src','base-uri'])assert.deepStrictEqual(csp[d],["'none'"],d)});
caso('o que o app usa continua liberado (capas, TV, hls.js, estilo das telas)',()=>{
  const tem=(d,v)=>assert.ok(csp[d]?.includes(v),d+' sem '+v);
  for(const v of ["'self'",'https:','http:','data:','blob:','file:','lume-capa:','lume-retro:'])tem('img-src',v);
  tem('media-src','blob:');tem('media-src','lume-tv:');tem('connect-src','https:');tem('connect-src','lume-tv:');tem('connect-src','lume-retro:');   // sons do menu
  tem('worker-src','blob:');tem('style-src',"'unsafe-inline'");
});
const arquivos=fs.readdirSync(APP).filter(f=>f.endsWith('.js'));
caso('nenhum <script> escrito na página',()=>assert.deepStrictEqual([...index.matchAll(/<script(?![^>]*\ssrc=)[^>]*>/g)].map(m=>m[0]),[]));
caso('nenhum on...="" no HTML que as telas montam (a CSP bloquearia)',()=>{
  const achados=['index.html',...arquivos].filter(f=>/\son(?:error|load|click|dblclick|input|change|submit|focus|blur|key[a-z]+|mouse[a-z]+|pointer[a-z]+)=\\?["']/.test(ler(f)));
  assert.deepStrictEqual(achados,[]);
});

console.log('\nLogo da TV que não carrega (tv.js, sem onerror no HTML)');
caso('troca pela letra, ou tira a imagem',()=>{
  const ouvintes=[];
  const documento=new Proxy({addEventListener:(tipo,fn,captura)=>ouvintes.push({tipo,fn,captura}),createElement:t=>({tag:t})},{get:(t,k)=>k in t?t[k]:stub()});
  const ctx=ambiente({document:documento});
  ctx.window={desktop:stub(),lumeTvM3u:stub(),lumeTvSecoes:stub(),lumeTvModo:stub(),lumeTvControles:stub()};
  try{vm.runInContext(ler('tv.js'),ctx,{filename:'tv.js'})}catch{/* o ouvinte é registrado no começo */}
  const erro=ouvintes.filter(o=>o.tipo==='error'&&o.captura===true);
  assert.strictEqual(erro.length,1,'sem ouvinte de erro de imagem');
  let trocou=null,tirou=false;
  erro[0].fn({target:{dataset:{falha:'letra',l:'J'},replaceWith:n=>{trocou=n}}});
  assert.strictEqual(trocou.textContent,'J');
  erro[0].fn({target:{dataset:{falha:'tira'},remove:()=>{tirou=true}}});
  assert.ok(tirou);
  erro[0].fn({target:{dataset:{},remove(){throw new Error('não era logo')}}});
});

console.log('\n'+ok+' ok, '+falhas+' falha(s)');
process.exit(falhas?1:0);
