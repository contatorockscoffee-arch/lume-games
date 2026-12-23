// Segurança do processo principal: onde dá para gravar, o que dá para abrir e para onde a janela pode ir.
// Só dados INVENTADOS, em pasta temporária. Rodar: node test/test-seguranca-principal.js
// Carrega o main.js, o preload.js, o ftp-manager.js e o torrent-engine.js DE VERDADE com um Electron de mentira
// (sem rede, sem janela e sem dependências instaladas).
const assert=require('assert');
const fs=require('fs');
const os=require('os');
const path=require('path');
const Module=require('module');
const RAIZ=path.join(__dirname,'..');

const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'lume-seg-')));
const em=(...p)=>path.join(tmp,...p);
for(const d of ['dados','documentos','downloads','escolhida','antiga','fora'])fs.mkdirSync(em(d));
process.env.LUME_HOMEBREW_USER_DATA=em('dados');

// ---------------------------------------------------------------- Electron de mentira
const handles=new Map(),ons=new Map();
const abertos={externo:[],caminho:[],item:[]};
let respostaDialogo=0,perguntas=0,proximaPasta=null,janela=null;
const stub=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>'':k==='then'?undefined:stub(),set:()=>true,apply:()=>stub(),construct:()=>stub()});
class BrowserWindow{
  constructor(){
    const ouvintes={};janela=this;this.ouvintes=ouvintes;
    this.webContents={on:(n,f)=>{ouvintes[n]=f},once(){},send(){},getURL:()=>'file:///app/index.html',setZoomFactor(){},
      setWindowOpenHandler:f=>{this.abrir=f},executeJavaScript:async()=>''};
    return new Proxy(this,{get:(t,k)=>k in t?t[k]:stub()});
  }
  static getAllWindows(){return []}
}
const real={
  app:{setName(){},setPath(){},isPackaged:false,getPath:n=>n==='userData'?em('dados'):n==='documents'?em('documentos'):n==='downloads'?em('downloads'):em(n),
    whenReady:()=>Promise.resolve(),on(){},exit(){},quit(){}},
  BrowserWindow,
  ipcMain:{handle:(n,f)=>handles.set(n,f),on:(n,f)=>ons.set(n,f)},
  dialog:{showOpenDialog:async()=>proximaPasta?{canceled:false,filePaths:[proximaPasta]}:{canceled:true,filePaths:[]},
    showSaveDialog:async()=>({canceled:true}),showMessageBox:async()=>{perguntas++;return{response:respostaDialogo}},showErrorBox(){}},
  shell:{openExternal:async u=>abertos.externo.push(u),openPath:async p=>{abertos.caminho.push(p);return ''},showItemInFolder:p=>abertos.item.push(p)}
};
const electron=new Proxy(real,{get:(t,k)=>k in t?t[k]:stub()});

let torrent=null;
const basicFtp={Client:class{constructor(){this.ftp={}}async access(){}async list(){return []}trackProgress(){}async downloadTo(){}close(){}}};
const VERDADEIROS=new Set(['./seguranca','./ftp-manager','./apagar-disco','./app/catalog-json','./app/default-sources']);
const carregar=Module._load;
Module._load=function(nome,pai,...resto){
  if(nome==='electron')return electron;
  if(nome==='basic-ftp')return basicFtp;
  if(pai&&pai.filename===path.join(RAIZ,'main.js')&&nome.startsWith('./')&&!VERDADEIROS.has(nome)){
    if(nome==='./downloader')return {createDownloader:()=>({download:async(url,alvo)=>{fs.writeFileSync(alvo,'teste')}}),archiveLogado:()=>false};
    if(nome==='./torrent-engine')return {registerTorrentEngine:o=>{torrent=o},erroDeRedePassageiro:()=>false};
    return stub();
  }
  return carregar.call(this,nome,pai,...resto);
};

let ok=0,falhas=0;
async function caso(nome,fn){try{await fn();ok++;console.log('  ok  '+nome)}catch(e){falhas++;console.log('  FALHOU  '+nome+'\n        '+String(e.message).split('\n').slice(0,4).join('\n        '))}}
const chama=(canal,dados,...mais)=>{const f=handles.get(canal);assert.ok(f,'sem '+canal);return f({},dados,...mais)};
const baixar=(pasta,nome='jogo-teste.pkg')=>chama('download-file',{url:'https://example.com/a.pkg',name:nome,jobId:'j1',directory:pasta});

(async()=>{
  require(path.join(RAIZ,'main.js'));
  await new Promise(r=>setTimeout(r,50));
  const biblioteca=(await chama('library-info')).root;

  console.log('Gravar arquivos');
  await caso('sem pasta escolhida: vai para a biblioteca',async()=>assert.ok((await baixar(undefined)).path.startsWith(biblioteca)));
  await caso('subpasta da biblioteca vale',async()=>assert.ok((await baixar(path.join(biblioteca,'roms','snes'))).ok));
  await caso('pasta que a pessoa nunca escolheu é recusada, e nada é criado',async()=>{
    await assert.rejects(baixar(em('fora','nova')));
    assert.ok(!fs.existsSync(em('fora','nova')));
    await assert.rejects(baixar(path.join(biblioteca,'..','..','fora')),'com .. também');
  });
  await caso('pasta antiga dos Ajustes continua valendo (preload, uma vez só)',async()=>{
    assert.ok(ons.get('pastas-migrar'),'sem a migração');
    const evento={};ons.get('pastas-migrar')(evento,[em('antiga')]);
    assert.ok((await baixar(em('antiga'))).ok);
    ons.get('pastas-migrar')(evento,[em('fora')]);                       // segunda vez: ignorada
    assert.strictEqual(evento.returnValue,false);
    await assert.rejects(baixar(em('fora')));
  });
  await caso('pasta escolhida no diálogo vale e fica guardada',async()=>{
    proximaPasta=em('escolhida');assert.strictEqual(await chama('pick-download-folder'),em('escolhida'));proximaPasta=null;
    assert.ok((await baixar(em('escolhida'))).ok);
    await assert.rejects(baixar(em('fora')));
    assert.ok(JSON.parse(fs.readFileSync(em('dados','pastas-escolhidas.json'),'utf8')).includes(em('escolhida')));
  });
  await caso('apagar parcial também só nas pastas permitidas',async()=>{
    fs.writeFileSync(em('fora','x.pkg.part'),'meu');
    await assert.rejects(chama('discard-partial',{name:'x.pkg',directory:em('fora')}));
    assert.ok(fs.existsSync(em('fora','x.pkg.part')));
  });
  await caso('torrent recebe a mesma trava',async()=>{
    assert.strictEqual(typeof torrent.confereDestino,'function','main.js não passa a trava ao torrent');
    assert.throws(()=>torrent.confereDestino(em('fora')));
    torrent.confereDestino(path.join(em('downloads'),'Lume'));torrent.confereDestino(em('escolhida'));
    const motor=new Map();let adicionou=0;
    carregar(path.join(RAIZ,'torrent-engine.js'),module).registerTorrentEngine({ipcMain:{handle:(n,f)=>motor.set(n,f)},app:real.app,getWindow:()=>null,
      createClient:async()=>({add(){adicionou++;return {on(){},files:[]}}}),confereDestino:torrent.confereDestino});
    await assert.rejects(motor.get('torrent-add')({},{magnet:'magnet:?xt=urn:btih:'+'0'.repeat(40),directory:em('fora','t')}));
    assert.strictEqual(adicionou,0);assert.ok(!fs.existsSync(em('fora','t')));
  });
  await caso('receber do PS4 numa pasta nova: o sistema pergunta',async()=>{
    fs.mkdirSync(em('fora','ftp'));
    const pedido={config:{host:'192.0.2.1'},direction:'down',localFolder:em('fora','ftp'),items:[{path:'/data/a.bin',type:'file',size:1}]};
    respostaDialogo=0;perguntas=0;
    assert.strictEqual((await chama('ftpm-enqueue',pedido)).added,0,'"Cancelar" não baixa nada');
    assert.strictEqual(perguntas,1);
    respostaDialogo=1;assert.strictEqual((await chama('ftpm-enqueue',pedido)).added,1);
    await chama('ftpm-enqueue',pedido);assert.strictEqual(perguntas,2,'depois de aceita não pergunta de novo');
    await new Promise(r=>setTimeout(r,50));
  });

  console.log('\n"Abrir pasta" nunca executa arquivo');
  fs.writeFileSync(em('fora','programa.exe'),'MZ-teste');
  await caso('cópia "com arquivos" apontando para um .exe é recusada',async()=>{
    abertos.caminho.length=0;
    assert.strictEqual(await chama('show-local-copy',{path:em('fora','programa.exe'),files:[{relative:'.',size:8}]}),false);
    assert.deepStrictEqual(abertos.caminho,[]);
  });
  await caso('pasta extraída abre como pasta',async()=>{
    abertos.caminho.length=0;
    assert.strictEqual(await chama('show-local-copy',{path:em('fora'),files:[{relative:'programa.exe',size:8}]}),true);
    assert.deepStrictEqual(abertos.caminho,[em('fora')+path.sep]);
  });
  await caso('arquivo sozinho só é mostrado',async()=>{
    abertos.caminho.length=0;
    assert.strictEqual(await chama('show-local-copy',{path:em('fora','programa.exe'),size:8}),true);
    assert.deepStrictEqual([abertos.caminho,abertos.item.at(-1)],[[],em('fora','programa.exe')]);
  });

  console.log('\nJanela principal');
  await caso('link novo só http/https vai para o navegador',async()=>{
    abertos.externo.length=0;
    for(const url of ['file:///C:/Windows/System32/calc.exe','smb://example.com/x','ms-msdt:teste','javascript:alert(1)','lixo'])
      assert.strictEqual(janela.abrir({url}).action,'deny');
    assert.deepStrictEqual(abertos.externo,[]);
    janela.abrir({url:'https://example.com/pagina'});janela.abrir({url:'http://example.com/'});
    assert.deepStrictEqual(abertos.externo,['https://example.com/pagina','http://example.com/']);
  });
  await caso('não navega para fora; recarregar a própria página pode',async()=>{
    const nav=janela.ouvintes['will-navigate'];assert.ok(nav,'sem will-navigate');
    const tenta=url=>{let barrou=false;nav({url,preventDefault:()=>{barrou=true}},url);return barrou};
    assert.ok(tenta('https://example.com/'));assert.ok(tenta('file:///tmp/outra.html'));
    assert.ok(!tenta('file:///app/index.html'));
  });

  console.log('\npreload.js');
  await caso('manda as pastas salvas antes de a tela existir',async()=>{
    const enviados=[];
    const guardado={'meu-acervo-settings':JSON.stringify({downloadDirectory:' '+em('antiga')+' '}),'lume-desktop-download-queue-v1':JSON.stringify([{directory:em('fora')},{}])};
    global.window={localStorage:{getItem:k=>guardado[k]??null}};
    real.contextBridge={exposeInMainWorld(){}};real.ipcRenderer={sendSync:(c,v)=>{enviados.push([c,v])},invoke(){},send(){},on(){}};
    require(path.join(RAIZ,'preload.js'));
    assert.deepStrictEqual(enviados,[['pastas-migrar',[em('antiga'),em('fora')]]]);
  });

  console.log('\nO pacote leva o arquivo novo');
  await caso('seguranca.js está em build.files',()=>assert.ok(require(path.join(RAIZ,'package.json')).build.files.includes('seguranca.js')));

  fs.rmSync(tmp,{recursive:true,force:true});
  console.log('\n'+ok+' ok, '+falhas+' falha(s)');
  process.exit(falhas?1:0);
})();
