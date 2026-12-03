// 2.7.0: Loja — capas que faltam (cache no PC + relatório), ficha técnica e descrição curta (Wikipédia).
// Tudo INVENTADO: catálogo (LUME_CATALOGO_TESTE) e um servidor local no lugar da PlayStation Store, do libretro-thumbnails
// e da Wikipédia (LUME_LOJA_CAPAS_TESTE).
// Uso: node test/test-loja-270.js [pasta-de-saida]     LUME_APP_EXE=<exe> testa o app empacotado
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const http=require('http');
const zlib=require('zlib');
const root=path.join(__dirname,'..');
const out=path.resolve(process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-270-loja-')));
const PORT=9373;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let failures=0;const report=[];
const step=(name,ok,detail)=>{if(!ok)failures++;report.push({name,ok,detail});console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail):'')};
async function cdp(wsUrl){
  const ws=new WebSocket(wsUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();const errors=[];
  ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails?.exception?.description||msg.params.exceptionDetails?.text);if(msg.id&&pending.has(msg.id)){pending.get(msg.id)(msg);pending.delete(msg.id)}};
  const call=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.result?.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,300));return r.result?.result?.value};
  const shot=async file=>{const r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(file,Buffer.from(r.result.data,'base64'))};
  return {evaluate,call,shot,errors};
}
async function list(){try{return await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json()}catch{return []}}
async function waitFor(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){const v=await fn().catch(()=>null);if(v)return v;await sleep(300)}throw new Error('Tempo esgotado: '+label)}

// PNG inventado (gradiente + faixa), para a capa aparecer de verdade na tela
function png(w,h,[r1,g1,b1],[r2,g2,b2]){
  const raw=Buffer.alloc((w*3+1)*h);
  for(let y=0;y<h;y++){raw[y*(w*3+1)]=0;for(let x=0;x<w;x++){const t=y/h,band=Math.abs(y-h*0.62)<h*0.06,o=y*(w*3+1)+1+x*3;raw[o]=band?255:r1+(r2-r1)*t;raw[o+1]=band?255:g1+(g2-g1)*t;raw[o+2]=band?255:b1+(b2-b1)*t}}
  const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
  const crc=b=>{let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0};
  const chunk=(type,data)=>{const t=Buffer.from(type),len=Buffer.alloc(4),c=Buffer.alloc(4);len.writeUInt32BE(data.length);c.writeUInt32BE(crc(Buffer.concat([t,data])));return Buffer.concat([len,t,data,c])};
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w,0);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const INDEX={'Nintendo_-_Nintendo_Entertainment_System':['Aventura Inventada do Robo (USA)','Corrida Ficticia 2 (Europe) (Disc 1)','Aventura Inventada do Robo 2 (USA)'],
  'Nintendo_-_Super_Nintendo_Entertainment_System':['Outro Jogo Ficticio (Japan)']};
const hits=[],wikiHeaders=[],apiHeaders=[],wikiHits=[];let limitedServed=0;
const WIKI={
  pt:{'aventura inventada do robo':[
    {pageid:1,index:1,title:'Aventura Inventada do Robo (desambiguação)',extract:'Aventura Inventada do Robo pode referir-se a:',pageprops:{disambiguation:''}},
    {pageid:2,index:2,title:'Aventura Inventada do Robo 2 (filme)',extract:'Aventura Inventada do Robo 2 é um filme fictício de 1999.'},
    {pageid:3,index:3,title:'Aventura Inventada do Robo (jogo eletrônico)',extract:'Aventura Inventada do Robo (em inglês: Inventada Robot Adventure) é um jogo eletrônico de plataforma desenvolvido pelo Estúdio Fictício (EF) e lançado em 1990 para o NES[1]. O jogador controla um robô que atravessa fases cheias de engrenagens. Foi bem recebido pela crítica inventada.'}],
    'jogo inventado estelar':[{pageid:4,index:1,title:'Jogo Inventado Estelar 2',extract:'Jogo Inventado Estelar 2 é um jogo eletrônico de tiro espacial.'}]},
  en:{}
};
const mock=http.createServer((q,r)=>{
  const u=decodeURIComponent(q.url);hits.push(u);
  const json=o=>{r.setHeader('content-type','application/json');r.end(JSON.stringify(o))};
  if(u.startsWith('/store-info/')){
    wikiHeaders.push(q.headers['user-agent']||'');
    r.setHeader('content-type','application/json');
    return r.end(JSON.stringify({long_desc:'<p>Pilote uma nave inventada por galáxias coloridas e enfrente chefes gigantes.<br>Jogue sozinho ou com amigos.</p><p>Recursos online exigem uma conta inventada.</p>'}));
  }
  if(u.startsWith('/wiki/')){
    wikiHeaders.push(q.headers['user-agent']||'');apiHeaders.push(q.headers['api-user-agent']||'');wikiHits.push(u);
    if(!limitedServed){limitedServed++;r.statusCode=429;r.setHeader('retry-after','0');return r.end('');}      // 1º pedido: "espere"
    const lang=u.slice(6,8),params=new URLSearchParams(u.slice(u.indexOf('?')+1));
    const fold=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    if(params.get('titles')){                                                    // consulta por título em lote
      const pages=[],redirects=[];
      for(const t of params.get('titles').split('|')){
        const k=fold(t);
        if(lang==='pt'&&k==='aventura direta inventada (jogo eletronico)')pages.push({pageid:9,title:'Aventura Direta Inventada (jogo eletrônico)',extract:'Aventura Direta Inventada (em inglês: Direct Adventure) é um jogo eletrônico de corrida inventado.'});
        else if(lang==='en'&&k==='corrida ficticia ii'){redirects.push({from:t,to:'Corrida Ficticia 2'});if(!pages.some(p=>p.title==='Corrida Ficticia 2'))pages.push({pageid:5,title:'Corrida Ficticia 2',extract:'Corrida Ficticia 2 is a 1991 racing video game developed by Invented Studio for the NES. Players race fictional cars across invented tracks. It was never released outside the invented world.'})}
        else pages.push({title:t,missing:true});
      }
      return json({batchcomplete:true,query:{redirects,pages}});
    }
    const term=fold((params.get('gsrsearch')||'').replace(/ (jogo eletr[^ ]*|video game)$/,''));
    return json({query:{pages:(lang==='pt'?WIKI.pt[term]:null)||[]}});
  }
  if(u.startsWith('/indice/')){r.setHeader('content-type','application/json');return r.end(JSON.stringify(INDEX[u.slice(8)]||[]))}
  if(u==='/store/CUSA99001')return r.end('{}');
  if(u.startsWith('/img/')){r.setHeader('content-type','image/png');const k=u.length;return r.end(png(240,300,[30+k%120,40,140],[10,180-k%90,200]))}
  r.statusCode=404;r.end('');
});

const ITEMS=[
  {key:'ps4',title:'Jogo Inventado Estelar',serial:'CUSA99001',hints:'PS4',file:'Jogo Inventado Estelar [CUSA99001] [1.05].pkg',version:'1.05',region:'USA'},
  {key:'robo',title:'Aventura Inventada do Robo (USA) (Rev 1)',hints:'NES',file:'Aventura Inventada do Robo (USA) (Rev 1).nes'},
  {key:'corrida',title:'Corrida Fictícia II (Europe) (Disc 1)',hints:'NES',file:'Corrida Ficticia II (Europe) (Disc 1).nes'},
  {key:'direta',title:'Aventura Direta Inventada (USA)',hints:'NES',file:'Aventura Direta Inventada (USA).nes'},
  {key:'robo3',title:'Aventura Inventada do Robo 3 (USA)',hints:'NES',file:'Aventura Inventada do Robo 3 (USA).nes'},
  {key:'nada',title:'Jogo Que Nao Existe (Japan)',hints:'SNES',file:'Jogo Que Nao Existe (Japan).sfc'},
  {key:'hb',title:'Ferramenta Homebrew Inventada',hints:'PS4',file:'ferramenta-inventada.pkg',kind:'homebrew'}
].map((x,i)=>({id:'teste::'+x.key,sourceId:'teste-inventado.json',title:x.title,creator:x.serial||'',serial:x.serial||'',version:x.version||'',region:x.region||'',
  type:'jogos',contentKind:x.kind||'',platformHints:x.hints,cover:'',description:'',files:[{name:x.file,size:1048576*(i+3)*7,url:'https://example.invalid/'+i,source:'original'}],
  formats:[x.file.split('.').pop().toUpperCase()],totalSize:1048576*(i+3)*7,addedAt:Date.now()-i*1000}));
const DESCRICAO='Aventura Inventada do Robo é um jogo eletrônico de plataforma desenvolvido pelo Estúdio Fictício e lançado em 1990 para o NES. O jogador controla um robô que atravessa fases cheias de engrenagens.';
const ESTELAR='Pilote uma nave inventada por galáxias coloridas e enfrente chefes gigantes. Jogue sozinho ou com amigos.';
const DIRETA='Aventura Direta Inventada é um jogo eletrônico de corrida inventado.';
const TRADUCAO='Jogo de corrida de 1991 para o NES, no qual o jogador disputa carros fictícios em pistas inventadas.';

(async()=>{
  await new Promise(r=>mock.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+mock.address().port;
  fs.mkdirSync(out,{recursive:true});
  const catFile=path.join(out,'catalogo-inventado.json');fs.writeFileSync(catFile,JSON.stringify(ITEMS));
  const profile=path.join(out,'perfil');fs.rmSync(profile,{recursive:true,force:true});
  fs.mkdirSync(path.join(profile,'cache','loja-info'),{recursive:true});
  fs.writeFileSync(path.join(profile,'owner.json'),'{}');      // 2.9.0: só o dono busca capa/descrição (aqui pelo arquivo de teste)
  const exe=process.env.LUME_APP_EXE;let child,logs='';
  try{
    child=spawn(exe||require(path.join(root,'node_modules','electron')),exe?['--remote-debugging-port='+PORT]:['.','--remote-debugging-port='+PORT],{cwd:root,
      env:{...process.env,LUME_HOMEBREW_USER_DATA:profile,LUME_CONVITE_CONTA:'0',LUME_CATALOGO_TESTE:catFile,LUME_LOJA_CAPAS_TESTE:base,LUME_API_URL:'http://127.0.0.1:9'},stdio:['ignore','pipe','pipe']});
    child.stdout.on('data',d=>logs+=d);child.stderr.on('data',d=>logs+=d);
    const target=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),30000,'janela');
    const m=await cdp(target.webSocketDebuggerUrl);await m.call('Runtime.enable');
    await waitFor(()=>m.evaluate("Boolean(window.lumeNav&&window.lumeLoja&&document.body.dataset.catalogoTeste)"),30000,'tela');
    await m.evaluate("document.body.classList.remove('gate-on'),document.querySelectorAll('.gate,#loginGate,#accountGate').forEach(e=>e.hidden=true),true");
    await m.call('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});

    // 1) capas em segundo plano (começa ~6 s depois de abrir)
    await waitFor(()=>m.evaluate("window.lumeLoja.known.size>=3"),40000,'capas');
    await waitFor(()=>m.evaluate("Boolean(window.lumeLoja.info['nes:aventurainventadadorobo']?.descricao)"),30000,'descrição pt');
    await sleep(1200);
    const keys=await m.evaluate("[...window.lumeLoja.known.keys()].sort()");
    step('Capas que faltavam foram buscadas sozinhas: PS4 pelo código CUSA e ROMs pelo nome (sem tags e tolerante)',JSON.stringify(keys)===JSON.stringify(['nes:aventurainventadadorobo','nes:corridaficticia2','ps4:CUSA99001']),keys);
    step('Sem chutes: "Robo 3" não pegou a capa do "Robo 2", e o homebrew ficou de fora',!keys.includes('nes:aventurainventadadorobo3')&&!hits.some(h=>/homebrew|ferramenta/i.test(h)));
    const cacheDir=path.join(profile,'cache','loja-capas');
    const files=fs.existsSync(cacheDir)?fs.readdirSync(cacheDir).filter(f=>/\.(png|jpg|webp)$/.test(f)):[];
    step('As capas ficam guardadas no PC (cache) e indexadas',files.length===3&&fs.existsSync(path.join(cacheDir,'capas.json')),files.length);
    const rel=path.join(profile,'relatorios','Relatório de capas da Loja.html');
    const relHtml=fs.existsSync(rel)?fs.readFileSync(rel,'utf8'):'';
    step('Relatório com os que não acharam capa e os 3 nomes mais parecidos',/Aventura Inventada do Robo 3/.test(relHtml)&&/Jogo Que Nao Existe/.test(relHtml)&&/Aventura Inventada do Robo 2 \(USA\)/.test(relHtml)&&fs.existsSync(rel.replace('.html','.csv')));
    const logLine=(logs.match(/\[loja-capas\][^\n]*/)||[''])[0];
    step('No log só aparecem contagens (nenhum nome)',/\d+ conferidas/.test(logLine)&&!/Robo|Corrida|Estelar|Existe/i.test(logs),logLine);
    // 2) cartões da Loja mostram a capa do cache
    await m.evaluate("window.lumeNav.show('loja'),true");await sleep(500);
    await m.evaluate("(()=>{const b=[...document.querySelectorAll('#lojaSections button')].find(x=>/ROMs/.test(x.textContent));b&&b.click();return true})()");await sleep(800);
    const cards=await m.evaluate("[...document.querySelectorAll('#grid .media-card')].map(c=>{const i=c.querySelector('.card-cover');return {id:c.dataset.id,local:i.dataset.lojaCover==='1'&&i.src.startsWith('file:'),ok:i.complete&&i.naturalWidth>0}})");
    const roboCard=cards.find(c=>c.id==='teste::robo'),nadaCard=cards.find(c=>c.id==='teste::nada');
    step('Loja › ROMs: cartão usa a capa guardada no PC; o sem capa segue com a capa provisória',roboCard?.local&&roboCard?.ok&&nadaCard&&!nadaCard.local,cards);
    await m.shot(path.join(out,'loja-roms-1920.png'));
    // 3) painel do jogo: ficha técnica + descrição curta
    await m.evaluate("openDetails('teste::robo'),true");await sleep(700);
    const ficha=await m.evaluate("(()=>{const b=document.getElementById('detailsContent');const rows=Object.fromEntries([...b.querySelectorAll('.loja-ficha dl>div')].map(d=>[d.querySelector('dt').textContent,d.querySelector('dd').textContent]));return {h2:b.querySelector('.details-copy h2').textContent,rows,arquivo:b.querySelector('.loja-ficha-arquivo')?.textContent||'',desc:b.querySelector('.details-description')?.textContent||'',ia:b.querySelector('.details-description')?.classList.contains('loja-ia'),capa:b.querySelector('.details-cover').src.startsWith('file:')}})()");
    step('Ficha técnica: nome limpo no título, console, versão (Rev), região e tamanho; nome completo do arquivo pequeno embaixo',
      ficha.h2==='Aventura Inventada do Robo'&&ficha.rows.Console==='NES / Famicom'&&ficha.rows['Versão']==='Rev 1'&&ficha.rows['Região']==='EUA'&&/MB$/.test(ficha.rows.Tamanho||'')&&ficha.arquivo.includes('Aventura Inventada do Robo (USA) (Rev 1).nes'),ficha);
    step('Descrição em português vinda da Wikipédia (sem parênteses nem notas) aparece no painel, com a capa do cache',ficha.desc===DESCRICAO&&ficha.ia&&ficha.capa&&ficha.desc.length<=200,ficha.desc);
    const fonte=await m.evaluate("(()=>{const b=document.getElementById('detailsContent');const l=b.querySelector('.loja-fonte');return {texto:l?.textContent||'',botao:l?.querySelector('button')?.textContent||''}})()");
    step('Aparece "Fonte: Wikipédia" com o link do artigo',/^Fonte: Wikipédia/.test(fonte.texto)&&fonte.botao==='Wikipédia',fonte);
    await m.shot(path.join(out,'painel-rom-1920.png'));
    await m.evaluate("document.getElementById('detailsDialog').close(),true");
    await m.evaluate("openDetails('teste::corrida'),true");await sleep(500);
    const f2=await m.evaluate("(()=>{const b=document.getElementById('detailsContent');return {h2:b.querySelector('.details-copy h2').textContent,rows:Object.fromEntries([...b.querySelectorAll('.loja-ficha dl>div')].map(d=>[d.querySelector('dt').textContent,d.querySelector('dd').textContent])),descOculta:b.querySelector('.details-description')?.hidden}})()");
    step('Ficha de jogo com disco e região Europa; sem descrição a frase vazia some',f2.h2==='Corrida Fictícia II'&&f2.rows.Disco==='Disco 1'&&f2.rows['Região']==='Europa'&&f2.descOculta===true,f2);
    await m.evaluate("document.getElementById('detailsDialog').close(),true");
    await m.evaluate("openDetails('teste::ps4'),true");await sleep(500);
    const f3=await m.evaluate("(()=>{const b=document.getElementById('detailsContent');return Object.fromEntries([...b.querySelectorAll('.loja-ficha dl>div')].map(d=>[d.querySelector('dt').textContent,d.querySelector('dd').textContent]))})()");
    step('Ficha do jogo de PS4: versão do catálogo, código CUSA e console',f3['Versão']==='v1.05'&&f3['Código']==='CUSA99001'&&f3.Console==='PS4',f3);
    const f5=await m.evaluate("(()=>{const b=document.getElementById('detailsContent');return {desc:b.querySelector('.details-description')?.textContent||'',fonte:b.querySelector('.loja-fonte')?.textContent||''}})()");
    step('Painel do PS4: descrição da loja e "Fonte: PlayStation Store"',f5.desc===ESTELAR&&/^Fonte: PlayStation Store/.test(f5.fonte),f5);
    await m.call('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});await sleep(500);
    await m.shot(path.join(out,'painel-ps4-1280.png'));
    await m.evaluate("document.getElementById('detailsDialog').close(),true");
    // 4) descrições: Wikipédia (pt), inglês para traduzir, sem fonte em branco
    const infoDir=path.join(profile,'cache','loja-info');
    const readInfo=n=>{try{return JSON.parse(fs.readFileSync(path.join(infoDir,n),'utf8'))}catch{return null}};
    await waitFor(async()=>Object.keys(readInfo('semdescricao.json')||{}).filter(k=>k!=='_v').length>=2&&(readInfo('traduzir.json')?.itens||[]).length>=1,20000,'descrições');
    const desc=readInfo('descricoes.json').itens,tr=readInfo('traduzir.json').itens,miss=readInfo('semdescricao.json');
    const robo=desc['nes:aventurainventadadorobo'];
    step('Em português: só o artigo certo entrou (desambiguação e filme foram ignorados), com fonte, URL e idioma',robo?.descricao===DESCRICAO&&robo.fonte==='Wikipédia'&&/^https:\/\/pt\.wikipedia\.org\/wiki\/Aventura_Inventada_do_Robo/.test(robo.url)&&robo.idioma==='pt',robo);
    step('Só em inglês: o texto fica em traduzir.json para o Claude Code traduzir (com a URL do artigo)',tr.length===1&&tr[0].chave==='nes:corridaficticia2'&&/^https:\/\/en\.wikipedia\.org\//.test(tr[0].url)&&/racing video game/.test(tr[0].en)&&!desc['nes:corridaficticia2'],tr);
    step('Jogo de PS4 (CUSA): descrição em português da PlayStation Store, sem o texto jurídico, com fonte e URL',desc['ps4:jogoinventadoestelar']?.descricao===ESTELAR&&desc['ps4:jogoinventadoestelar'].fonte==='PlayStation Store'&&/store\.playstation\.com/.test(desc['ps4:jogoinventadoestelar'].url),desc['ps4:jogoinventadoestelar']);
    const direta=desc['nes:aventuradiretainventada'];
    step('Título direto em lote: "Nome (jogo eletrônico)" achado sem busca por texto, com fonte e URL do artigo',direta?.descricao===DIRETA&&direta.fonte==='Wikipédia'&&/pt\.wikipedia\.org\/wiki\/Aventura_Direta_Inventada/.test(direta.url),direta);
    step('Número diferente ("Robo 3" x "Robo 2") e sem artigo: ficam em branco, sem chute',!desc['nes:aventurainventadadorobo3']&&!desc['snes:jogoquenaoexiste']&&Object.keys(miss).filter(k=>k!=='_v').sort().join()==='nes:aventurainventadadorobo3,snes:jogoquenaoexiste',Object.keys(miss));
    step('User-Agent no padrão da Wikimedia (versão + URL pública do projeto, sem e-mail) e o mesmo em Api-User-Agent; o homebrew não é consultado',wikiHeaders.length>0&&wikiHeaders.every(h=>/^LumeHomebrew\/\d+\.\d+\.\d+ \(https:\/\/github\.com\/contatorockscoffee-arch\/lume-games; catalogo de jogos\) fetch$/.test(h)&&!/@/.test(h))&&apiHeaders.every((h,i)=>h===wikiHeaders[i])&&!hits.some(h=>/ferramenta/i.test(h)),wikiHeaders[0]);
    const titulos=wikiHits.filter(h=>/titles=/.test(h)).length,buscas=wikiHits.filter(h=>/gsrsearch=/.test(h)).length;
    step('Poucos pedidos: o título vai em lote (vários jogos por pedido) e a busca por texto só roda no fim, 1 por jogo, só em português',titulos>=3&&titulos<=4&&buscas===3&&wikiHits.length<=8,{lotes:titulos,buscas,total:wikiHits.length});
    const est=readInfo('estado.json');
    step('O 429 foi respeitado (esperou e repetiu o mesmo pedido) e a pausa fica gravada em estado.json',limitedServed===1&&est?.wiki&&typeof est.wiki.until==='number'&&est.wiki.until>0,est);
    const logInfo=(logs.match(/\[loja-info\][^\n]*/)||[''])[0];
    step('No log só aparecem contagens (nenhum nome)',/\d+ na fila/.test(logInfo)&&!/Robo|Corrida|Estelar|Existe/i.test(logs),logInfo);
    step('A Wikipédia pediu para esperar (429) no meio: o app esperou e CONTINUOU, sem encerrar a rodada nem pular itens',limitedServed===1&&/6 na fila · 6 feitas/.test(logInfo)&&!/parado/.test(logInfo)&&Object.keys(miss).includes('snes:jogoquenaoexiste'),{limitedServed,logInfo});
    const before=wikiHeaders.length;await m.evaluate("window.lumeLoja.fillInfo(false).then(()=>true)");await sleep(500);
    step('Retomável: uma nova rodada não busca de novo o que já foi resolvido',wikiHeaders.length===before,[before,wikiHeaders.length]);
    // tradução feita pelo Claude Code: o app incorpora traduzidas.json sozinho
    fs.writeFileSync(path.join(infoDir,'traduzidas.json'),JSON.stringify({'nes:corridaficticia2':TRADUCAO,'nes:chavequenaoexiste':'Texto de uma chave desconhecida que deve ser ignorado.'}));
    await m.evaluate("window.lumeLoja.reloadInfo().then(()=>true)");await sleep(600);
    await m.evaluate("openDetails('teste::corrida'),true");await sleep(500);
    const f4=await m.evaluate("(()=>{const b=document.getElementById('detailsContent');return {desc:b.querySelector('.details-description')?.textContent,fonte:b.querySelector('.loja-fonte')?.textContent||''}})()");
    const descAfter=readInfo('descricoes.json').itens['nes:corridaficticia2'];
    step('Tradução incorporada: aparece no painel com "traduzido do inglês"; o item sai de traduzir.json; chave desconhecida é ignorada',
      f4.desc===TRADUCAO&&/traduzido do inglês/.test(f4.fonte)&&descAfter?.idioma==='en→pt'&&(readInfo('traduzir.json').itens||[]).length===0&&!readInfo('descricoes.json').itens['nes:chavequenaoexiste']&&fs.readdirSync(infoDir).some(f=>/^traduzidas-incorporadas-/.test(f)),{f4,descAfter});
    await m.evaluate("document.getElementById('detailsDialog').close(),true");
    // 5) Configurações › Capas: status e botões
    const conf=await m.evaluate("(()=>{document.getElementById('settingsDialog').showModal();document.getElementById('lojaCoverRun')?.focus();const s=document.getElementById('lojaCoverStatus')?.textContent||'';const ok=Boolean(document.getElementById('lojaCoverReport'));document.getElementById('settingsDialog').close();return {s,ok}})()");
    step('Configurações mostram o resumo das capas da Loja e o botão do relatório',conf.ok&&/Capas da Loja/.test(conf.s),conf);
    const conf2=await m.evaluate("(()=>{document.getElementById('settingsDialog').showModal();const t=document.getElementById('lojaInfoStatus')?.textContent||'';const ok=Boolean(document.getElementById('lojaInfoRun')&&document.getElementById('lojaInfoFolder'));document.getElementById('settingsDialog').close();return {t,ok}})()");
    step('Configurações mostram as descrições prontas e os botões Buscar/Abrir pasta',conf2.ok&&/Descrições \(Wikipédia e loja\): 4 prontas/.test(conf2.t)&&/2 sem fonte/.test(conf2.t),conf2);
    step('Sem erros de JavaScript',m.errors.length===0,m.errors.slice(0,3));
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{fs.writeFileSync(path.join(out,'resultado-loja-270.json'),JSON.stringify(report,null,2));try{child?.kill()}catch{};mock.close()}
  console.log(failures?failures+' falha(s).':'LOJA 2.7.0 OK');
  process.exit(failures?1:0);
})();
