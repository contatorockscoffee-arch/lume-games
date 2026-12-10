// 3.2.1 — TV: listas guardadas na conta Lume (tv.js + cloud/tv-listas.js). Conta e listas inventadas, servidor local.
const assert=require('assert');
const http=require('http');
const os=require('os');
const fs=require('fs');
const path=require('path');
const {createTv}=require(path.join(__dirname,'..','tv.js'));

const lista='#EXTM3U\n#EXTINF:-1 group-title="Teste",Canal Teste 1\nhttps://example.com/live/1.m3u8\n';
const server=http.createServer((req,res)=>{res.end(req.url.endsWith('.m3u')?lista:'')});

(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  const pasta=fs.mkdtempSync(path.join(os.tmpdir(),'lume-tv-conta-'));
  // conta falsa, como o servidor responde
  let remotas=[],ligada=true,fora=false,seq=0;const chamadas=[];
  const conta={
    conectada:()=>ligada,
    listar:async()=>{chamadas.push('listar');if(fora)throw new TypeError('fetch failed');return remotas.map(r=>({...r}))},
    adicionar:async({nome,url})=>{chamadas.push('adicionar');const ja=remotas.find(r=>r.url===url);if(ja)return {lista:ja,jaExistia:true};const l={id:'r'+(++seq),nome,url};remotas.push(l);return {lista:l}},
    remover:async id=>{chamadas.push('remover:'+id);remotas=remotas.filter(r=>r.id!==id);return {ok:true}}
  };
  const tv=createTv({pasta:()=>pasta,fetch:(u,o)=>fetch(u,o),conta});

  // lista cadastrada em outro aparelho (ou na página /tv) aparece no PC
  remotas.push({id:'web1',nome:'Lista do Navegador',url:base+'/web.m3u'});
  let todas=await tv.sincroniza();
  assert.deepStrictEqual(todas.map(l=>[l.id,l.nome,l.contaId]),[['cweb1','Lista do Navegador','web1']]);
  assert.strictEqual((await tv.canais('cweb1')).canais.length,1,'baixa a lista da conta na primeira vez');

  // adicionar no PC com "guardar na conta" manda para a conta
  const nova=await tv.adiciona({nome:'Lista do PC',url:base+'/pc.m3u',guardarNaConta:true});
  assert.strictEqual(nova.id,'cr1');assert.strictEqual(nova.contaId,'r1');
  assert.ok(remotas.some(r=>r.url===base+'/pc.m3u'),'foi para a conta');
  // sem marcar, fica só no PC
  const local=await tv.adiciona({nome:'Só aqui',url:base+'/local.m3u',guardarNaConta:false});
  assert.strictEqual(local.contaId,undefined);assert.strictEqual(remotas.length,2);

  // lista com erro não vai para a conta
  await assert.rejects(tv.adiciona({url:base+'/vazia.txt',guardarNaConta:true}),/nenhum canal/);
  assert.strictEqual(remotas.length,2,'lista sem canal não foi para a conta');

  // removida em outro aparelho: some do PC; a lista só do PC fica
  remotas=remotas.filter(r=>r.id!=='web1');
  todas=await tv.sincroniza();
  assert.deepStrictEqual(todas.map(l=>l.nome).sort(),['Lista do PC','Só aqui']);

  // nome mudado em outro lugar acompanha
  remotas[0].nome='Lista do PC (sala)';
  assert.ok((await tv.sincroniza()).some(l=>l.nome==='Lista do PC (sala)'));

  // remover no PC tira da conta
  await tv.remove('cr1');
  assert.ok(chamadas.includes('remover:r1'));assert.strictEqual(remotas.length,0);

  // sem internet ou sem conta: fica o que está no PC, sem chamar a conta
  fora=true;assert.deepStrictEqual((await tv.sincroniza()).map(l=>l.nome),['Só aqui']);
  ligada=false;chamadas.length=0;
  assert.deepStrictEqual((await tv.sincroniza()).map(l=>l.nome),['Só aqui']);
  await tv.adiciona({url:base+'/outra.m3u',guardarNaConta:true});
  assert.deepStrictEqual(chamadas,[],'sem conta não chama o servidor');

  server.close();fs.rmSync(pasta,{recursive:true,force:true});
  console.log('test-tv-conta-321: ok');
})().catch(error=>{console.error(error);process.exit(1)});
