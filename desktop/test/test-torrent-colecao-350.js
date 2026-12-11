// 3.5.0 — Torrent de coleção: um torrent com muitos jogos vira um card por arquivo, e cada card baixa só o seu arquivo
// (magnet com so=, BEP 53). Torrents comuns continuam baixando inteiros. Só dados INVENTADOS (Jogo Teste, magnet 000…).
// Rodar: node test/test-torrent-colecao-350.js
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path');
const {EventEmitter}=require('events');
const Col=require('../app/torrent-colecao.js');
const A=require('../app/admin-catalogo.js');
const G=require('../app/agrupamento-codigo.js');
const {registerTorrentEngine}=require('../torrent-engine.js');

let falhas=0;
async function caso(nome,fn){try{await fn();console.log('  ok  '+nome)}catch(e){falhas++;console.log('  FALHOU  '+nome+'\n        '+(e.stack||e.message).split('\n').slice(0,3).join('\n        '))}}
const MAG='magnet:?xt=urn:btih:0000000000000000000000000000000000000000&dn=Colecao%20Teste&tr=udp%3A%2F%2Ftracker.example.com%3A80';
const ARQ=[
  {nome:'Colecao Teste/Arcade/jogoteste1.zip',tamanho:1000,indice:0},
  {nome:'Colecao Teste/Arcade/jogoteste2.zip',tamanho:2000,indice:1},
  {nome:'Colecao Teste/Nintendo - SNES/Jogo Teste (USA).zip',tamanho:3000,indice:2},
  {nome:'Colecao Teste/leia-me.txt',tamanho:10,indice:3},
  {nome:'Colecao Teste/capa.png',tamanho:10,indice:4},
];

(async()=>{
  console.log('Magnet de um arquivo só (so=)');
  await caso('so= lido: lista, intervalo e sem so=',()=>{
    assert.deepStrictEqual(Col.escolhidos(MAG+'&so=0,2,4-6'),[0,2,4,5,6]);
    assert.deepStrictEqual(Col.escolhidos(MAG+'&so=3'),[3]);
    assert.deepStrictEqual(Col.escolhidos(MAG),[]);
  });
  await caso('magnet do arquivo: mesmo btih, nome do arquivo e so= do índice',()=>{
    const m=Col.magnetDoArquivo(MAG,2,'Colecao Teste/Nintendo - SNES/Jogo Teste (USA).zip');
    assert.ok(m.startsWith('magnet:?xt=urn:btih:0000000000000000000000000000000000000000&'),m);
    assert.ok(/&dn=Jogo%20Teste%20\(USA\)\.zip/.test(m),m);
    assert.ok(/&tr=udp/.test(m)&&/&so=2$/.test(m),m);
    assert.deepStrictEqual(Col.escolhidos(m),[2]);
  });

  console.log('\nUm card por jogo, de qualquer sistema');
  const pasta=p=>/snes/i.test(p)?'snes':/arcade/i.test(p)?'arcade':'';
  const linhas=Col.linhasDaColecao(MAG,ARQ,{console:'megadrive',consoleDaPasta:pasta});
  await caso('texto e imagem não viram card',()=>{
    assert.strictEqual(linhas.length,3);
    assert.ok(!linhas.some(l=>/leia-me|capa/.test(l.Arquivo)));
  });
  await caso('console pela pasta de cada arquivo (arcade, snes)',()=>{
    assert.deepStrictEqual(linhas.map(l=>l.Console),['arcade','arcade','snes']);
    const sem=Col.linhasDaColecao(MAG,[{nome:'jogosolto.zip',tamanho:5,indice:0}],{console:'megadrive',consoleDaPasta:pasta});
    assert.strictEqual(sem[0].Console,'megadrive','sem pasta reconhecida vale o console informado');
  });
  await caso('a Administração importa como ROM, um item por arquivo, cada um com o seu so=',()=>{
    const r=A.importar({colunas:A.COLUNAS,linhas},{destino:'roms'});
    assert.strictEqual(r.itens.length,3);
    assert.ok(r.itens.every(it=>it.loja==='roms'&&it.fonte==='torrent'));
    assert.deepStrictEqual(r.itens.map(it=>Col.escolhidos(it.link)),[[0],[1],[2]]);
    assert.strictEqual(new Set(r.itens.map(it=>it.id)).size,3,'id diferente para cada arquivo');
    assert.deepStrictEqual(r.itens.map(it=>it.tamanho),[1000,2000,3000]);
    assert.strictEqual(r.itens[2].console,'snes');
  });
  await caso('o mesmo jogo de outra fonte cai no mesmo card (mesmo nome e console)',()=>{
    assert.strictEqual(G.chaveRom('Jogo Teste (USA)','snes'),G.chaveRom('Jogo Teste (Europe)','snes'));
    assert.notStrictEqual(G.chaveRom('Jogo Teste (USA)','snes'),G.chaveRom('Jogo Teste (USA)','megadrive'));
  });

  console.log('\nMotor de torrent (cliente simulado)');
  const raiz=fs.mkdtempSync(path.join(os.tmpdir(),'lume-colecao-'));
  function motor(){
    const handlers={},eventos=[],extraidos=[],adds=[];let ultimo=null;
    const arquivo=(p,length)=>{const f={path:p,name:p.split('/').pop(),length,downloaded:0,sel:null};f.select=()=>{f.sel=true};f.deselect=()=>{f.sel=false};return f};
    registerTorrentEngine({
      ipcMain:{handle:(n,fn)=>{handlers[n]=fn}},app:{getPath:()=>raiz},
      getWindow:()=>({isDestroyed:()=>false,webContents:{send:(_c,p)=>eventos.push(p)}}),
      extractTool:()=>'7z-de-teste.exe',extractArchive:async(_t,a)=>{extraidos.push(path.basename(a))},openPath:()=>{},
      createClient:()=>({add:(m,o)=>{adds.push(o);ultimo=Object.assign(new EventEmitter(),{name:'Colecao Teste',files:[],done:false,progress:0,length:0,downloaded:0,pieces:new Array(10),deselects:[]});
        ultimo.deselect=(a,b)=>ultimo.deselects.push([a,b]);ultimo.criar=()=>{ultimo.files=[arquivo('Colecao Teste/a.7z',1000),arquivo('Colecao Teste/b.7z',2000),arquivo('Colecao Teste/c.7z',3000)];ultimo.length=6000};return ultimo}})
    });
    return {handlers,eventos,extraidos,adds,get t(){return ultimo}};
  }
  const espera=()=>new Promise(r=>setTimeout(r,30));
  const estado=(m,id)=>[...m.eventos].reverse().find(e=>e.id===id);
  await caso('magnet com so=1: tira a seleção do torrent inteiro e escolhe só o arquivo 1',async()=>{
    const m=motor();const {id}=await m.handlers['torrent-add'](null,{magnet:MAG+'&so=1',directory:path.join(raiz,'a')});
    assert.strictEqual(m.adds[0].deselect,true);
    m.t.criar();m.t.emit('metadata');
    assert.deepStrictEqual(m.t.deselects[0],[0,9]);
    assert.deepStrictEqual(m.t.files.map(f=>f.sel),[false,true,false]);
    const e=estado(m,id);assert.strictEqual(e.name,'b.7z');assert.strictEqual(e.total,2000,'o total é só o do arquivo escolhido');
  });
  await caso('termina quando o arquivo escolhido chega inteiro e extrai só ele',async()=>{
    const m=motor();const {id}=await m.handlers['torrent-add'](null,{magnet:MAG+'&so=1',directory:path.join(raiz,'b'),extract:true});
    m.t.criar();m.t.emit('metadata');
    m.t.files[1].downloaded=1000;m.t.emit('download');await espera();
    assert.strictEqual(estado(m,id).done,false);assert.strictEqual(Math.round(estado(m,id).progress*100),50);
    m.t.files[1].downloaded=2000;m.t.emit('download');await espera();
    assert.strictEqual(estado(m,id).done,true);
    assert.deepStrictEqual(m.extraidos,['b.7z'],'extrai só o arquivo escolhido');
  });
  await caso('torrent comum (sem so=) continua igual: baixa inteiro, nada é desmarcado',async()=>{
    const m=motor();const {id}=await m.handlers['torrent-add'](null,{magnet:MAG,directory:path.join(raiz,'c')});
    assert.strictEqual(m.adds[0].deselect,undefined);
    m.t.criar();m.t.emit('metadata');
    assert.deepStrictEqual(m.t.deselects,[]);assert.deepStrictEqual(m.t.files.map(f=>f.sel),[null,null,null]);
    m.t.progress=0.25;m.t.downloaded=1500;m.t.emit('download');await espera();
    const e=estado(m,id);assert.strictEqual(e.name,'Colecao Teste');assert.strictEqual(e.total,6000);assert.strictEqual(e.progress,0.25);
  });

  console.log('\nTelas e servidor');
  await caso('Administração tem "Torrent de coleção" e a página carrega torrent-colecao.js',()=>{
    const ui=fs.readFileSync(path.join(__dirname,'..','app','admin-ui.js'),'utf8'),html=fs.readFileSync(path.join(__dirname,'..','app','index.html'),'utf8');
    assert.ok(/id="admColecao"|'admColecao'/.test(ui)&&/importarColecao/.test(ui));
    assert.ok(html.indexOf('src="torrent-colecao.js"')>0&&html.indexOf('src="torrent-colecao.js"')<html.indexOf('src="admin-ui.js"'));
    assert.ok(/adminColecaoLer/.test(fs.readFileSync(path.join(__dirname,'..','preload.js'),'utf8')));
  });
  await caso('a varredura de magnet devolve o índice de cada arquivo',()=>{
    assert.ok(/indice \}\)\)/.test(fs.readFileSync(path.join(__dirname,'..','varredura.js'),'utf8')));
  });
  if(falhas){console.log(falhas+' falha(s)');process.exit(1)}console.log('test-torrent-colecao-350: ok');
})();
