// 2.9.7 — Loja PKG × Loja de compactados, e "Extrair ao terminar o download" (download direto e torrent).
// Só dados INVENTADOS (Jogo Teste, example.com, magnet 000…). Não lê catálogo nenhum.
// Rodar: node test/test-compactados-297.js
const assert=require('assert');
const fs=require('fs');
const os=require('os');
const path=require('path');
const vm=require('vm');
const {EventEmitter}=require('events');
const C=require(path.join(__dirname,'..','app','compactados.js'));
const {registerTorrentEngine}=require(path.join(__dirname,'..','torrent-engine.js'));

let ok=0,falhas=0;
async function caso(nome,fn){try{await fn();ok++;console.log('  ok  '+nome)}catch(e){falhas++;console.log('  FALHOU  '+nome+'\n        '+(e.stack||e.message).split('\n').slice(0,3).join('\n        '))}}
const MAG='magnet:?xt=urn:btih:0000000000000000000000000000000000000000';
let seq=0;
const item=(...files)=>({id:'teste:'+(++seq),type:'jogos',title:'Jogo Teste',files});
const f=(name,url)=>url?{name,url}:{name};

(async()=>{
  console.log('O que é compactado');
  await caso('.7z, .zip, .rar e .tar são compactados',()=>{
    for(const n of ['Jogo Teste.7z','Jogo Teste.zip','Jogo Teste.rar','Jogo Teste.tar'])assert.ok(C.ehCompactado(item(f(n))),n);
  });
  await caso('volumes divididos são compactados',()=>{
    for(const n of ['Jogo Teste.part1.rar','Jogo Teste.r00','Jogo Teste.7z.001','Jogo Teste.zip.002','Jogo Teste.z01'])assert.ok(C.ehCompactado(item(f(n))),n);
  });
  await caso('.pkg fica na Loja PKG, mesmo junto de um .rar',()=>{
    assert.ok(!C.ehCompactado(item(f('Jogo Teste [CUSA90001].pkg'))));
    assert.ok(!C.ehCompactado(item(f('Jogo Teste.pkg'),f('Extras.rar'))));
  });
  await caso('ISO/BIN soltos não são compactados',()=>{
    assert.ok(!C.ehCompactado(item(f('Jogo Teste.iso'))));
    assert.ok(!C.ehCompactado(item(f('Jogo Teste.bin'),f('Jogo Teste.cue'))));
  });
  await caso('magnet: vale o nome (dn); sem dn fica na Loja PKG',()=>{
    assert.ok(C.ehCompactado(item(f('Jogo Teste.torrent',MAG+'&dn=Jogo%20Teste.7z'))));
    assert.ok(C.ehCompactado(item(f('',MAG+'&dn=Jogo+Teste.part1.rar'))));
    assert.ok(!C.ehCompactado(item(f('Jogo Teste.torrent',MAG))));
    assert.ok(!C.ehCompactado(item(f('',MAG+'&dn=Jogo%20Teste%20%5BCUSA90001%5D.pkg'))));
  });
  await caso('URL https que termina em .zip conta',()=>{
    assert.ok(C.ehCompactado(item(f('','https://example.com/arquivos/Jogo%20Teste.zip'))));
    assert.ok(!C.ehCompactado(item(f('','https://example.com/arquivos/Jogo%20Teste.pkg'))));
  });
  await caso('item sem arquivo não é compactado',()=>assert.ok(!C.ehCompactado(item())));

  console.log('\nSeções da Loja');
  const zipJogo=item(f('Jogo Teste.7z')),pkgJogo=item(f('Jogo Teste [CUSA90001].pkg')),zipHb=item(f('App Teste.zip')),romZip=item(f('Rom Teste.zip'));
  await caso('jogo compactado só aparece em Compactados › Jogos',()=>{
    assert.deepStrictEqual(C.SECOES.filter(s=>C.naSecao(zipJogo,'game',s)),['compactados:jogos']);
  });
  await caso('jogo PKG só aparece em Loja PKG › Jogos',()=>{
    assert.deepStrictEqual(C.SECOES.filter(s=>C.naSecao(pkgJogo,'game',s)),['pkg:jogos']);
  });
  await caso('DLC e atualização seguem a categoria Jogos',()=>{
    assert.ok(C.naSecao(zipJogo,'dlc','compactados:jogos'));
    assert.ok(C.naSecao(pkgJogo,'update','pkg:jogos'));
  });
  await caso('homebrew compactado vai para Compactados › Homebrew e emuladores',()=>{
    assert.deepStrictEqual(C.SECOES.filter(s=>C.naSecao(zipHb,'homebrew',s)),['compactados:hbemu']);
    assert.deepStrictEqual(C.SECOES.filter(s=>C.naSecao(zipHb,'emulator',s)),['compactados:hbemu']);
  });
  await caso('ROM (mesmo .zip) fica só em ROMs, à parte',()=>{
    assert.deepStrictEqual(C.SECOES.filter(s=>C.naSecao(romZip,'rom',s)),['roms']);
  });
  await caso('filme não aparece em nenhuma',()=>{
    assert.deepStrictEqual(C.SECOES.filter(s=>C.naSecao(zipJogo,'filme',s)),[]);
  });
  await caso('seção gravada pela versão antiga vira a nova',()=>{
    assert.strictEqual(C.secaoValida('jogos'),'pkg:jogos');
    assert.strictEqual(C.secaoValida('hbemu'),'pkg:hbemu');
    assert.strictEqual(C.secaoValida('roms'),'roms');
    assert.strictEqual(C.secaoValida('compactados:hbemu'),'compactados:hbemu');
    assert.strictEqual(C.secaoValida(''),'pkg:jogos');
    assert.strictEqual(C.secaoValida('inventada'),'pkg:jogos');
  });

  console.log('\nQual arquivo o 7-Zip abre');
  await caso('.part1.rar abre o conjunto',()=>{
    assert.deepStrictEqual(C.volumesParaExtrair(['J/Jogo.part2.rar','J/Jogo.part1.rar','J/Jogo.part3.rar','J/leia.txt']),['J/Jogo.part1.rar']);
    assert.deepStrictEqual(C.volumesParaExtrair(['Jogo.part02.rar','Jogo.part01.rar']),['Jogo.part01.rar']);
  });
  await caso('.rar + .r00/.r01: abre o .rar',()=>{
    assert.deepStrictEqual(C.volumesParaExtrair(['Jogo.r01','Jogo.r00','Jogo.rar']),['Jogo.rar']);
  });
  await caso('.7z.001/.002: abre o .001',()=>{
    assert.deepStrictEqual(C.volumesParaExtrair(['Jogo.7z.002','Jogo.7z.001']),['Jogo.7z.001']);
  });
  await caso('.zip + .z01: abre o .zip',()=>{
    assert.deepStrictEqual(C.volumesParaExtrair(['Jogo.z01','Jogo.z02','Jogo.zip']),['Jogo.zip']);
  });
  await caso('dois compactados diferentes: extrai os dois',()=>{
    assert.deepStrictEqual(C.volumesParaExtrair(['T/Disco 1.7z','T/Disco 2.7z']),['T/Disco 1.7z','T/Disco 2.7z']);
    assert.deepStrictEqual(C.volumesParaExtrair(['A/Jogo.zip','B/Jogo.zip']),['A/Jogo.zip','B/Jogo.zip']);
  });
  await caso('sem compactado: nada',()=>assert.deepStrictEqual(C.volumesParaExtrair(['T/Jogo.iso','T/leia.txt']),[]));

  console.log('\nTorrent: extrair ao terminar (motor de torrent de verdade, cliente simulado)');
  const raiz=fs.mkdtempSync(path.join(os.tmpdir(),'lume-compactados-'));
  function motor({extrair=async()=>{}}={}){
    const handlers={},eventos=[],chamadas=[];let ultimo=null;
    registerTorrentEngine({
      ipcMain:{handle:(nome,fn)=>{handlers[nome]=fn}},app:{getPath:()=>raiz},
      getWindow:()=>({isDestroyed:()=>false,webContents:{send:(_c,p)=>eventos.push(p)}}),
      extractTool:()=>'7z-de-teste.exe',
      extractArchive:async(tool,arquivo,destino)=>{chamadas.push({tool,arquivo,destino});await extrair(arquivo,destino)},
      openPath:()=>{},
      createClient:()=>({add:()=>{ultimo=Object.assign(new EventEmitter(),{name:'Jogo Teste',files:[],done:false});return ultimo}})
    });
    return {handlers,eventos,chamadas,get torrent(){return ultimo}};
  }
  const pasta=nome=>{const p=path.join(raiz,nome);fs.mkdirSync(p,{recursive:true});return p};
  const espera=()=>new Promise(r=>setTimeout(r,30));
  const ultimoEstado=(m,id)=>[...m.eventos].reverse().find(e=>e.id===id);

  await caso('compactado com extract: extrai o .part1.rar para "<nome> - Extraído"',async()=>{
    const dir=pasta('t1');
    const m=motor({extrair:async(_a,destino)=>fs.writeFileSync(path.join(destino,'jogo.iso'),'x')});
    const {id}=await m.handlers['torrent-add'](null,{magnet:MAG,directory:dir,extract:true});
    m.torrent.files=[{path:'Jogo Teste/Jogo.part1.rar'},{path:'Jogo Teste/Jogo.part2.rar'},{path:'Jogo Teste/leia.txt'}];
    m.torrent.done=true;m.torrent.emit('done');await espera();
    assert.strictEqual(m.chamadas.length,1);
    assert.strictEqual(m.chamadas[0].arquivo,path.join(dir,'Jogo Teste/Jogo.part1.rar'));
    const fim=ultimoEstado(m,id);
    assert.strictEqual(fim.extractState,'extraido');
    assert.strictEqual(fim.extractPath,path.join(dir,'Jogo Teste - Extraído'));
    assert.ok(fs.existsSync(path.join(dir,'Jogo Teste - Extraído','jogo.iso')));
    assert.ok(!fs.existsSync(path.join(dir,'Jogo Teste - Extraído (extraindo)')),'a pasta temporária some');
    m.torrent.emit('done');await espera();
    assert.strictEqual(m.chamadas.length,1,'"done" repetido não extrai de novo');
  });
  await caso('pasta "- Extraído" já existe: usa outra, não mistura',async()=>{
    const dir=pasta('t2');fs.mkdirSync(path.join(dir,'Jogo Teste - Extraído'));
    const m=motor();
    const {id}=await m.handlers['torrent-add'](null,{magnet:MAG,directory:dir,extract:true});
    m.torrent.name='Jogo Teste.7z';m.torrent.files=[{path:'Jogo Teste.7z'}];m.torrent.emit('done');await espera();
    assert.strictEqual(ultimoEstado(m,id).extractPath,path.join(dir,'Jogo Teste - Extraído (1)'));
  });
  await caso('sem "extract": não extrai',async()=>{
    const m=motor();
    await m.handlers['torrent-add'](null,{magnet:MAG,directory:pasta('t3')});
    m.torrent.files=[{path:'Jogo.7z'}];m.torrent.emit('done');await espera();
    assert.strictEqual(m.chamadas.length,0);
  });
  await caso('torrent sem compactado: avisa "nada para extrair"',async()=>{
    const m=motor();
    const {id}=await m.handlers['torrent-add'](null,{magnet:MAG,directory:pasta('t4'),extract:true});
    m.torrent.files=[{path:'Jogo Teste/Jogo.iso'}];m.torrent.emit('done');await espera();
    assert.strictEqual(m.chamadas.length,0);assert.strictEqual(ultimoEstado(m,id).extractState,'nada');
  });
  await caso('falha na extração: mostra o erro e não apaga o que foi baixado',async()=>{
    const dir=pasta('t5');fs.writeFileSync(path.join(dir,'Jogo.7z'),'baixado');
    const m=motor({extrair:async()=>{throw new Error('O arquivo exige senha.')}});
    const {id}=await m.handlers['torrent-add'](null,{magnet:MAG,directory:dir,extract:true});
    m.torrent.files=[{path:'Jogo.7z'}];m.torrent.emit('done');await espera();
    const fim=ultimoEstado(m,id);
    assert.strictEqual(fim.extractState,'erro');assert.match(fim.extractError,/senha/);
    assert.strictEqual(fs.readFileSync(path.join(dir,'Jogo.7z'),'utf8'),'baixado');
  });

  console.log('\nPainel do jogo: caixa "Extrair ao terminar o download" (compactados-ui.js de verdade)');
  function painel({autoExtract}={}){
    const el=tag=>{const n={tag,children:[],listeners:{},className:'',textContent:'',checked:false,
      append(...c){n.children.push(...c)},after(x){n.depois=x},addEventListener(t,fn){n.listeners[t]=fn},querySelector:()=>null};return n};
    const acoes=el('div'),box=el('section');box.querySelector=s=>s==='.details-actions'?acoes:null;
    const dialog=el('dialog');
    const timers=[];
    const ctx={window:{lumeCompactados:C},state:{items:[]},preferences:autoExtract===undefined?{}:{autoExtract},
      openDetails:()=>{},catalogPlatforms:{classify:i=>({kind:i.kind||'game'})},setTimeout:fn=>timers.push(fn),
      document:{querySelector:s=>s==='#detailsContent'?box:null,getElementById:id=>id==='detailsDialog'?dialog:null,createElement:el}};
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..','app','compactados-ui.js'),'utf8'),ctx);
    return {ctx,acoes,dialog,fechar(){dialog.listeners.close();timers.splice(0).forEach(fn=>fn())},caixa:()=>acoes.depois&&acoes.depois.children[0]};
  }
  await caso('compactado: a caixa aparece marcada (preferência ligada) e desmarcar vale para o download',()=>{
    const p=painel(),it={...item(f('Jogo Teste.7z','https://example.com/Jogo.7z'))};p.ctx.state.items=[it];
    p.ctx.openDetails(it.id);
    assert.ok(p.caixa(),'a caixa existe');assert.strictEqual(p.caixa().checked,true);
    assert.strictEqual(p.ctx.window.lumeDeveExtrair(it,it.files[0]),true);
    p.caixa().checked=false;p.caixa().listeners.change();
    assert.strictEqual(p.ctx.window.lumeDeveExtrair(it,it.files[0]),false);
    p.fechar();
    assert.strictEqual(p.ctx.window.lumeDeveExtrair(it,it.files[0]),true,'depois de fechar, volta a valer a preferência');
  });
  await caso('preferência desligada: a caixa começa desmarcada',()=>{
    const p=painel({autoExtract:false}),it=item(f('Jogo Teste.rar'));p.ctx.state.items=[it];
    p.ctx.openDetails(it.id);assert.strictEqual(p.caixa().checked,false);
    assert.strictEqual(p.ctx.window.lumeDeveExtrair(it,it.files[0]),false);
  });
  await caso('PKG e ROM não ganham a caixa',()=>{
    const p=painel(),pkg=item(f('Jogo Teste.pkg')),rom={...item(f('Rom Teste.zip')),kind:'rom'};p.ctx.state.items=[pkg,rom];
    p.ctx.openDetails(pkg.id);assert.ok(!p.caixa());
    p.ctx.openDetails(rom.id);assert.ok(!p.caixa());
  });
  await caso('torrent: só extrai item da Loja de compactados',()=>{
    const p=painel();
    const zip=item(f('',MAG+'&dn=Jogo%20Teste.7z')),pkg=item(f('',MAG+'&dn=Jogo%20Teste.pkg')),rom={...item(f('',MAG+'&dn=Rom.zip')),kind:'rom'};
    assert.strictEqual(p.ctx.window.lumeDeveExtrair(zip,zip.files[0]),true);
    assert.strictEqual(p.ctx.window.lumeDeveExtrair(pkg,pkg.files[0]),false);
    assert.strictEqual(p.ctx.window.lumeDeveExtrair(rom,rom.files[0]),false);
  });
  await caso('download direto: ROM e Loja PKG nunca extraem, nem com a preferência ligada',()=>{
    const p=painel({autoExtract:true});
    const rom={...item(f('Rom Teste.zip','https://example.com/Rom%20Teste.zip')),kind:'rom'};
    const rom7z={...item(f('Rom Teste.7z','https://example.com/Rom%20Teste.7z')),kind:'rom'};
    const pkg=item(f('Jogo Teste.pkg','https://example.com/Jogo%20Teste.pkg'));
    const zip=item(f('Jogo Teste.zip','https://example.com/Jogo%20Teste.zip'));
    p.ctx.state.items=[rom,rom7z,pkg,zip];
    for(const it of [rom,rom7z,pkg]){
      p.ctx.openDetails(it.id);
      assert.strictEqual(p.ctx.window.lumeDeveExtrair(it,it.files[0]),false,it.files[0].name);
      p.fechar();
    }
    assert.strictEqual(p.ctx.window.lumeDeveExtrair(zip,zip.files[0]),true,'compactado da loja extrai');
  });
  await caso('sem o compactados-ui.js o download direto não extrai nada',()=>{
    const corpo=fs.readFileSync(path.join(__dirname,'..','app','catalog-tools.js'),'utf8');
    assert.ok(/lumeDeveExtrair\(item,file\):false;/.test(corpo),'o padrão sem a regra é não extrair');
  });

  console.log('\nLigações no app');
  const app=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
  await caso('index.html carrega compactados.js antes do shell.js e compactados-ui.js por último',()=>{
    const html=app('app/index.html'),a=html.indexOf('src="compactados.js"'),s=html.indexOf('src="shell.js"'),u=html.indexOf('src="compactados-ui.js"'),o=html.indexOf('src="owner-capas.js"');
    assert.ok(a>0&&a<s,'compactados.js antes do shell.js');assert.ok(u>o,'compactados-ui.js depois do último openDetails');
  });
  await caso('shell.js separa as lojas pelas regras de compactados.js',()=>{
    const s=app('app/shell.js');
    assert.ok(/C\.naSecao\(item,kindOf\(item\),id\)/.test(s));assert.ok(/C\.secaoValida\(/.test(s));assert.ok(/data-loja-store/.test(s));
  });
  await caso('download direto lê a caixa antes de qualquer await; torrent recebe extract',()=>{
    const t=app('app/catalog-tools.js'),i=t.indexOf('downloadDesktop=async function'),corpo=t.slice(i,t.indexOf('};',i)).split(/\r?\n/).filter(l=>!l.trim().startsWith('//')).join('\n');
    assert.ok(corpo.indexOf('lumeDeveExtrair')>0&&corpo.indexOf('lumeDeveExtrair')<corpo.indexOf('await'));
    assert.ok(/downloadOne\(item,file,\{extrair\}\)/.test(corpo));
    assert.ok(/torrentAdd\(\{magnet:file\.url,directory,extract[,}]/.test(app('app/app.js')));
    assert.ok(/extractArchive,openPath/.test(app('main.js')));
  });

  fs.rmSync(raiz,{recursive:true,force:true});
  console.log('\n'+ok+' ok, '+falhas+' falha(s)');
  if(falhas){console.log('test-compactados-297: FALHOU');process.exit(1)}
  console.log('test-compactados-297: ok');
})();
