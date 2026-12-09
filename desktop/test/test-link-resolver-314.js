// 3.1.4: link-resolver.js (MediaFire, Drive, Pixeldrain, Sendspace, archive.org) + o downloader chamando o resolvedor
// antes de cada tentativa. Servidor http local imita as páginas; o host entra por injeção (hosts/apis), sem internet.
// A fila e o .part.json continuam com o link da LISTA; o link direto (que vence) vale só numa tentativa.
const http=require('http'),fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert');
const {createResolvedor}=require('../link-resolver');
const {createDownloader}=require(path.resolve(process.argv[2]||path.join(__dirname,'..','downloader.js')));   // argumento: downloader antigo, para ver o teste falhar

const conteudo=Buffer.alloc(300000,9);Buffer.from('7f434e54','hex').copy(conteudo);
let porta=0,emitidos=0;const vencidos=new Set(),pedidos=[],cabecalhos=[];
let cortou=false,modoMediafire='normal',blueDl=0,blue404=0;
const b64=s=>Buffer.from(s).toString('base64');
const srv=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://x'),base='http://127.0.0.1:'+porta;
  const html=(corpo,code=200)=>{res.writeHead(code,{'Content-Type':'text/html'});res.end(corpo)};
  if(u.pathname==='/mf/jogo-teste'){
    if(modoMediafire==='captcha')return html('<html>Just a moment... <div class="g-recaptcha"></div></html>');
    const t=++emitidos;
    if(modoMediafire==='vence-logo'&&t===1)vencidos.add(t);   // o 1º direto já nasce vencido (410)
    return html('<a id="downloadButton" class="input" data-scrambled-url="'+b64(base+'/direto/jogo-teste.pkg?t='+t)+'" href="javascript:void(0)">Download (1 MB)</a>');
  }
  if(u.pathname==='/direto/jogo-teste.pkg'){
    const t=Number(u.searchParams.get('t'));pedidos.push(t+':'+(req.headers.range||'-'));cabecalhos.push(req.headers.referer||'');
    if(vencidos.has(t)){res.writeHead(410);return res.end('vencido')}
    const m=/bytes=(\d+)-/.exec(req.headers.range||'');const ini=m?Number(m[1]):0;const corpo=conteudo.subarray(ini);
    res.writeHead(m?206:200,{'Content-Length':corpo.length,...(m?{'Content-Range':`bytes ${ini}-${conteudo.length-1}/${conteudo.length}`}:{})});
    if(modoMediafire==='cai'&&!cortou){cortou=true;vencidos.add(t);res.write(corpo.subarray(0,100000));return setTimeout(()=>res.destroy(),100)}
    return res.end(corpo);
  }
  if(u.pathname==='/ss/file/abc'){
    return html('<a id="download_button" href="'+base+'/direto/jogo-teste.pkg?t=ss">Download</a> <b>File Size:</b> 1 MB');
  }
  // BlueRoms de mentira: o 1º endereço da página não existe (404), o 2º ("__") tem o botão; a página /download traz
  // o link de OUTRA versão e o do mesmo arquivo, com validade nova
  if(u.pathname==='/br/game/ps1/jogo_teste__')return html('<a href="/download/gAAAA-teste" class="btn">Download Now</a>');
  if(u.pathname==='/br/download/gAAAA-teste'){blueDl++;return html('<a href="'+base+'/ps1/Jogo%20Teste%20%28Europe%29/Jogo%20Teste%20%28Europe%29.7z?expires=9999999999&amp;sig=e">x</a> <a href="'+base+'/ps1/Jogo%20Teste%20%28USA%29/Jogo%20Teste%20%28USA%29.7z?expires=9999999999&amp;sig=novo">Baixar</a>')}
  if(u.pathname.startsWith('/br/'))blue404++;
  if(u.pathname==='/ss/file/robo')return html('<html>Verify you are human <div class="cf-turnstile"></div></html>');
  if(u.pathname==='/drive/download'){
    if(u.searchParams.get('id')==='GRANDE'&&!u.searchParams.get('uuid'))
      return html('<form id="download-form" action="'+base+'/drive/download" method="get"><input type="hidden" name="id" value="GRANDE"><input type="hidden" name="uuid" value="u-1"><input type="hidden" name="confirm" value="t"></form>');
    res.writeHead(200,{'Content-Type':'application/octet-stream'});return res.end(conteudo.subarray(0,10));
  }
  if(u.pathname==='/ia/metadata/item-teste'){
    res.writeHead(200,{'Content-Type':'application/json'});
    return res.end(JSON.stringify({metadata:{title:'Item Teste'},files:[
      {name:'pequeno.zip',source:'original',size:'10'},{name:'pasta/grande arquivo.zip',source:'original',size:'9000'},
      {name:'derivado.zip',source:'derivative',size:'99999'},{name:'item-teste_meta.xml',source:'original',size:'99999'}]}));
  }
  res.writeHead(404);res.end();
});

const dirTemp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'lume-res-314-'));
const resolvedorLocal=tipo=>createResolvedor({hosts:{'127.0.0.1':tipo},apis:{pixeldrain:'http://127.0.0.1:'+porta+'/px',drive:'http://127.0.0.1:'+porta+'/drive',archive:'http://127.0.0.1:'+porta+'/ia'}});

async function unidades(){
  const base='http://127.0.0.1:'+porta;
  // site desconhecido: fica como está; não reconhece
  const real=createResolvedor();
  assert.strictEqual(real.reconhece('https://example.com/a.pkg'),false);
  assert.deepStrictEqual(await real.resolver('https://example.com/a.pkg'),{url:'https://example.com/a.pkg'});
  assert.strictEqual(real.reconhece('magnet:?xt=urn:btih:'+'0'.repeat(40)),false);
  assert.strictEqual(real.reconhece('https://www.mediafire.com/file/abc123/jogo.zip/file'),true);
  assert.strictEqual(real.reconhece('https://www.mediafire.com/folder/abc123/pasta'),false);
  assert.strictEqual(real.reconhece('https://drive.google.com/file/d/ID123/view'),true);
  assert.strictEqual(real.reconhece('https://pixeldrain.com/u/abc'),true);
  assert.strictEqual(real.reconhece('https://archive.org/details/item-teste'),true);
  assert.strictEqual(real.reconhece('https://archive.org/download/item-teste/a.zip'),false);
  // mediafire: data-scrambled-url
  modoMediafire='normal';
  let r=await resolvedorLocal('mediafire').resolver(base+'/mf/jogo-teste');
  assert.ok(/^http:\/\/127\.0\.0\.1:\d+\/direto\/jogo-teste\.pkg\?t=\d+$/.test(r.url),'mediafire: '+r.url);
  // captcha vira erro claro em português
  modoMediafire='captcha';
  await assert.rejects(()=>resolvedorLocal('mediafire').resolver(base+'/mf/jogo-teste'),/verificação de robô.*navegador/);
  modoMediafire='normal';
  // sendspace: botão + Referer
  r=await resolvedorLocal('sendspace').resolver(base+'/ss/file/abc');
  assert.strictEqual(r.url,base+'/direto/jogo-teste.pkg?t=ss');assert.strictEqual(r.headers.Referer,base+'/ss/file/abc');
  await assert.rejects(()=>resolvedorLocal('sendspace').resolver(base+'/ss/file/robo'),/verificação de robô/);
  // pixeldrain: /api/file/<id>
  r=await createResolvedor({apis:{pixeldrain:base+'/px'}}).resolver('https://pixeldrain.com/u/AbC123');
  assert.strictEqual(r.url,base+'/px/api/file/AbC123');
  // drive: aviso de vírus (formulário) e arquivo direto
  r=await resolvedorLocal('drive').resolver('http://127.0.0.1:'+porta+'/x?id=GRANDE');
  assert.ok(/\/drive\/download\?/.test(r.url)&&/uuid=u-1/.test(r.url)&&/confirm=t/.test(r.url),'drive formulário: '+r.url);
  r=await resolvedorLocal('drive').resolver('http://127.0.0.1:'+porta+'/x?id=PEQUENO');
  assert.ok(/confirm=t/.test(r.url)&&/id=PEQUENO/.test(r.url),'drive direto: '+r.url);
  // archive.org/details: maior arquivo original
  r=await resolvedorLocal('archive').resolver('http://127.0.0.1:'+porta+'/details/item-teste');
  assert.strictEqual(r.url,base+'/ia/download/item-teste/'+'pasta/'+encodeURIComponent('grande arquivo.zip'));
  // BlueRoms: link assinado vencido -> página do jogo -> /download -> link novo do MESMO arquivo (nunca outra versão)
  const blue=createResolvedor({hosts:{'127.0.0.1':'blueroms'},apis:{blueroms:base+'/br'}});
  r=await blue.resolver(base+'/ps1/Jogo%20Teste%20(USA)/Jogo%20Teste%20(USA).7z?expires=1000&sig=velho');
  assert.strictEqual(r.url,base+'/ps1/Jogo%20Teste%20%28USA%29/Jogo%20Teste%20%28USA%29.7z?expires=9999999999&sig=novo','blueroms: '+r.url);
  assert.strictEqual(r.headers?.Referer,base+'/br/download/gAAAA-teste');
  assert.ok(blue404>=1,'blueroms: tentou primeiro o endereço sem "__"');
  const antes=blueDl;r=await blue.resolver(base+'/ps1/Jogo%20Teste%20(USA)/Jogo%20Teste%20(USA).7z?expires=9999999999&sig=x');
  assert.ok(/sig=x$/.test(r.url)&&blueDl===antes,'blueroms: link que ainda vale não abre página');
  await assert.rejects(blue.resolver(base+'/ps1/Sumiu%20Teste%20(USA)/Sumiu%20Teste%20(USA).7z?expires=1000&sig=1'),/Não achei este jogo no BlueRoms/);
  console.log('ok: resolvedor (MediaFire, Drive, Pixeldrain, Sendspace, archive.org, BlueRoms, captcha, site desconhecido)');
}

async function baixar(modo,previo){
  modoMediafire=modo;cortou=false;emitidos=0;vencidos.clear();pedidos.length=0;
  const dir=dirTemp(),alvo=path.join(dir,'jogo-teste.pkg'),lista=`http://127.0.0.1:${porta}/mf/jogo-teste`;
  if(previo){fs.writeFileSync(alvo+'.part',conteudo.subarray(0,100000));fs.writeFileSync(alvo+'.part.json',JSON.stringify({url:lista,total:conteudo.length}))}
  const infos=[];
  const d=createDownloader({fetchFor:()=>fetch,publicHttps:u=>u,retryDelays:[10],resolvedor:resolvedorLocal('mediafire')});
  try{
    await d.download(lista,alvo,'pc','jogo-teste.pkg','j',undefined,{});
    return {ok:true,final:fs.readFileSync(alvo),pedidos:[...pedidos],emitidos};
  }catch(e){return {ok:false,erro:e.message,partInfo:fs.existsSync(alvo+'.part.json')?JSON.parse(fs.readFileSync(alvo+'.part.json','utf8')):null,infos}}
  finally{fs.rmSync(dir,{recursive:true,force:true})}
}

async function integracao(){
  // a conexão cai no meio; o direto da 1ª tentativa venceu; a retomada pede link direto novo e usa Range
  let r=await baixar('cai',false);
  assert.ok(r.ok,'download devia terminar: '+r.erro);assert.ok(r.final.equals(conteudo));
  assert.ok(r.emitidos>=2,'devia pedir link direto novo na retomada (emitidos: '+r.emitidos+')');
  assert.ok(r.pedidos.some(p=>/^2:bytes=\d+-$/.test(p)),'retomada com Range no direto novo: '+r.pedidos.join(' '));
  console.log('ok: cada tentativa (inclusive a retomada) pede um link direto novo ('+r.pedidos.join(', ')+')');
  // o direto já vem vencido (410): a nova tentativa resolve de novo a partir do link da lista e termina, com parcial
  r=await baixar('vence-logo',true);
  assert.ok(r.ok,'depois do 410 devia resolver de novo: '+r.erro);assert.ok(r.final.equals(conteudo));
  assert.ok(r.pedidos[0].startsWith('1:')&&r.pedidos.some(p=>p==='2:bytes=100000-'),'pedidos: '+r.pedidos.join(' '));
  console.log('ok: direto com 410 é pedido de novo a partir do link da lista, retomando do parcial');
  // captcha: erro claro, parcial e link da lista preservados no .part.json
  r=await baixar('captcha',true);
  assert.ok(!r.ok&&/verificação de robô/.test(r.erro),'erro claro: '+r.erro);
  assert.strictEqual(r.partInfo.url,`http://127.0.0.1:${porta}/mf/jogo-teste`,'o .part.json guarda o link da lista, nunca o direto');
  console.log('ok: captcha vira erro claro em português e o .part.json segue com o link da lista');
}

srv.listen(0,'127.0.0.1',async()=>{
  porta=srv.address().port;
  try{await unidades();await integracao()}
  catch(e){console.error('FALHOU:',e.stack||e.message);process.exitCode=1}
  finally{srv.close()}
});
