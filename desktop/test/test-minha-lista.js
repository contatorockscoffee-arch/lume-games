// A tela de verdade (Chrome/Edge sem janela) em dois "PCs", com o cloud/server.js de verdade. Cada caso é um defeito que existia até a
// 2.9.14: LUME_CODIGO=<desktop antigo> node test/test-minha-lista.js mostra que falha lá. Tudo inventado.
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert');
const {nuvem}=require('./servidor-nuvem'),{abrir,dorme,PNG}=require('./tela-real');
const T=fs.mkdtempSync(path.join(os.tmpdir(),'lume-tela-'));
let ok=0,falhas=0;const caso=async(nome,fn)=>{try{await fn();ok++;console.log('  ok  '+nome)}catch(e){falhas++;console.log('  FALHOU  '+nome+'\n        '+String(e.message).split('\n').slice(0,4).join(' '))}};
const item=(i,ed,o={})=>({id:'t'+i,nome:'Jogo Teste '+i+' ed'+ed,arquivo:'Jogo Teste '+i+'.pkg',loja:'pkg',tipo:'jogo',fonte:'link',link:'https://example.com/pkg/'+i+'/'+'x'.repeat(60)+'.pkg',console:'ps4',codigo:'CUSA'+String(90000+i%9999),versao:'1.00',formato:'pkg',tamanho:1000+i,capa:'https://example.com/capa/'+i+'.png',...o});
const lista=(n,ed,o)=>Array.from({length:n},(_,i)=>item(i,ed,typeof o==='function'?o(i):o));
const edicao=async p=>p.js('return [...new Set(state.items.map(i=>(i.title.match(/ed(\\d+)$/)||[])[1]).filter(Boolean))].join()+"/"+state.items.length');
const chega=(p,v)=>p.ate('(state.items.filter(i=>/ed'+v.split('/')[0]+'$/.test(i.title)).length===state.items.length&&state.items.length==='+v.split('/')[1]+')').catch(()=>{});
const FONTE='https://raw.githubusercontent.com/teste/lista/main/jogos.json';
const feed=n=>({DATA:Object.fromEntries(Array.from({length:n},(_,i)=>['https://example.com/meu/'+i+'.pkg',{name:'Meu Jogo Teste '+i,title_id:'CUSA'+(80000+i),size:5,version:'1.00'}]))});

(async()=>{
  let nv=await nuvem(),versao=0;const token=await nv.conta('dona'),dono=JSON.parse(Buffer.from(token.split('.')[0],'base64url')).sub;await nv.conta('outra');
  await nv.ligar({LUME_ADMIN_IDS:dono});
  const publicar=async itens=>{const r=await nv.pede('PUT','/admin/catalog',{token,body:{base:versao,itens}});assert.strictEqual(r.status,200,JSON.stringify(r).slice(0,200));versao=r.versao};
  const capa=s=>u=>/example\.com\/(capa|achada)/.test(u)?(s===200?new Response(PNG):new Response('',{status:s})):new Response('{}',{status:404});

  await publicar(lista(300,1));
  const B={base:path.join(T,'PC-B'),api:nv.url,conta:'outra'};
  await caso('lista maior que o limite do navegador fica gravada: reabrir sem internet mostra a versão nova inteira',async()=>{
    let p=await abrir(B);await chega(p,'1/300');await dorme(2500);await p.fechar();
    await publicar(lista(14000,2));
    p=await abrir(B);await chega(p,'2/14000');await dorme(3000);await p.fechar();
    await nv.desligar();
    p=await abrir(B);await dorme(2500);const v=await edicao(p);await p.fechar();await nv.ligar();
    assert.strictEqual(v,'2/14000');
  });
  await caso('não conseguiu gravar: avisa na tela, e a versão não fica marcada como recebida',async()=>{
    await publicar(lista(14000,3));abrir.discoCheio=true;
    let p=await abrir(B);await chega(p,'3/14000');
    const aviso=await p.ate('document.getElementById("acervoErro")?.textContent',8000).catch(()=>'');
    await p.js('lumeAcervo.parar()').catch(()=>{});await p.fechar();abrir.discoCheio=false;
    const l=JSON.parse(fs.readFileSync(path.join(p.ud,'acervo','lista.json'),'utf8'));
    assert.match(aviso,/não foi gravada.*disco está cheio/);assert.strictEqual(l.itens.length,14000);assert.ok(l.itens.every(i=>/ed2$/.test(i.title)));assert.strictEqual(l.oficial.versao,versao-1,'a versão gravada é a dos cards gravados');
    p=await abrir(B);await chega(p,'3/14000');await dorme(2500);const depois=await edicao(p);await p.fechar();assert.strictEqual(depois,'3/14000','com disco livre, recebe a versão que faltava');
  });
  await caso('capa achada e "já procurei" continuam quando chega versão nova do catálogo',async()=>{
    await publicar(lista(50,4,{capa:''}));const C={base:path.join(T,'PC-C'),api:nv.url,conta:'outra'};
    let p=await abrir(C);await chega(p,'4/50');
    await p.js('Object.assign(state.items[3],{cover:"https://example.com/achada/3.png",providerId:"x:3"});state.items[4].coverCheckedUntil=9e15;saveItems()');await dorme(2500);await p.fechar();
    await publicar(lista(60,5,{capa:''}));
    p=await abrir(C);await chega(p,'5/60');const r=await p.js('const a=state.items.find(i=>/Teste 3 /.test(i.title)),b=state.items.find(i=>/Teste 4 /.test(i.title));return [a.cover,a.providerId,b.coverCheckedUntil]');await p.fechar();
    assert.deepStrictEqual(r,['https://example.com/achada/3.png','x:3',9e15]);
  });
  for(const s of [200,403,429,500,404])await caso('capa com resposta '+s+': reabrir o app não repete nenhum pedido',async()=>{
    await publicar(lista(40,6));const c={base:path.join(T,'capa-'+s),api:nv.url,conta:'outra',rede:capa(s)};
    let p=await abrir(c);await chega(p,'6/40');await p.js('window.lumeNav.show("loja")');await dorme(3500);const a=p.rede.filter(u=>/capa\//.test(u));await p.fechar();
    p=await abrir(c);await chega(p,'6/40');await p.js('window.lumeNav.show("loja")');await dorme(3500);const b=p.rede.filter(u=>/capa\//.test(u));await p.fechar();
    assert.ok(a.length>0,'a primeira abertura pediu');assert.strictEqual(new Set(a).size,a.length);
    if(s===429)assert.ok(a.length<=8,'o site pediu para esperar e '+a.length+' capas foram pedidas');assert.deepStrictEqual(b,[]);
  });

  // ---------------------------------------------------------------- dois PCs da mesma conta
  await publicar(lista(30,7));
  const feeds={[FONTE]:feed(25)},U={api:nv.url,conta:'dona',dono:true,feeds},PA={...U,base:path.join(T,'Sala')},PB={...U,base:path.join(T,'Escritorio')};
  let a=await abrir(PA),b=null;
  await caso('"Remover" vale para sempre: a fonte lida de novo não traz o card de volta',async()=>{
    await chega(a,'7/30');
    await a.js('await synchronizeSource('+JSON.stringify(FONTE)+',"auto")');
    const id=await a.js('const i=state.items.find(x=>x.title==="Meu Jogo Teste 7");openDetails(i.id);document.querySelector("#detailsContent [data-remove]").click();return i.id');
    await a.js('await synchronizeSource('+JSON.stringify(FONTE)+',"auto")');
    assert.strictEqual(await a.js('return state.items.some(i=>i.id==='+JSON.stringify(id)+')'),false);
  });
  await caso('item que a fonte deixou de trazer continua na lista',async()=>{
    feeds[FONTE]=feed(20);await a.js('await synchronizeSource('+JSON.stringify(FONTE)+',"auto")');
    assert.strictEqual(await a.js('return state.items.filter(i=>/^Meu Jogo Teste/.test(i.title)).length'),24);feeds[FONTE]=feed(25);
  });
  await caso('o segundo PC da conta recebe cards, fonte, removido, favorito, capa escolhida e card juntado, sem pedir nada',async()=>{
    await a.js('const i=state.items.find(x=>x.title==="Meu Jogo Teste 3");lumeFavorites.toggle({key:"catalog:"+i.id,kind:"catalog",id:i.id,title:i.title,cover:"",subtitle:"",group:"PS4"});await lumeAcervo.escolherCapa([i],{url:"https://example.com/escolhida.png"})');
    await a.js('lumeNav.show("admin");await lumeAdminUi.carregar();const [x,y]=lumeAdminUi.rascunho.itens;lumeAdminUi.juntar([x,y],{nome:"Card Teste Junto"});await lumeAdminUi.salvarJa()');
    await a.js('await lumeAcervo.gravar()');await dorme(400);const r=await a.js('await lumeMinhaLista.enviar();return lumeMinhaLista.aviso');
    assert.match(r,/Lista guardada na conta.*Nenhum outro aparelho/);
    b=await abrir({...PB,feeds:{}});
    await b.ate('state.items.filter(i=>/^Meu Jogo Teste/.test(i.title)).length===24');
    const v=await b.js('const c=state.items.find(i=>i.title==="Meu Jogo Teste 3");const r=await fetch(capaLocal(c.cover));return {fonte:sources.has('+JSON.stringify(FONTE)+'),sete:state.items.some(i=>i.title==="Meu Jogo Teste 7"),fav:lumeFavorites.isFavorite("catalog:"+c.id),capa:c.cover.slice(0,12),abre:r.status,junto:state.items.filter(i=>i.title==="Card Teste Junto").map(i=>i.files.length)}');
    assert.deepStrictEqual(v,{fonte:true,sete:false,fav:true,capa:'/conta/capa/',abre:200,junto:[2]});
  });
  await caso('mudanças nos dois PCs se juntam; a lista mostra cada aparelho com o estado dele',async()=>{
    await b.js('const i=state.items.find(x=>x.title==="Meu Jogo Teste 5");await lumeAcervo.remover([i])');
    await a.js('const i=state.items.find(x=>x.title==="Meu Jogo Teste 6");await lumeAcervo.remover([i])');
    await b.js('await lumeMinhaLista.enviar()');await a.js('await lumeMinhaLista.enviar()');await b.js('await lumeMinhaLista.enviar()');
    const nomes=p=>p.js('return state.items.filter(i=>/^Meu/.test(i.title)).map(i=>i.title).sort()');
    const x=await nomes(a),y=await nomes(b);assert.deepStrictEqual(x,y);assert.strictEqual(x.length,22);
    const tok=await nv.aparelho(token,'PS4 de casa');assert.ok(tok);
    const t=await b.js('await lumeMinhaLista.enviar();return document.getElementById("minhaLista").textContent');
    assert.match(t,/Conta neste PC: dona@teste\.invalid/);assert.match(t,/PS4 de casaRecebe quando ligar/);assert.match(t,/Escritorio \(este PC\)Em dia/);assert.match(t,/ainda vai buscar/);assert.doesNotMatch(t,/enviado ao PS4/i);
    assert.match(t,/Ele deve estar em outra conta/);
  });
  await caso('"Mostrar de novo" devolve o card aos dois PCs',async()=>{
    await a.js('const id=[...lumeAcervo.conta.removidos].find(([,v])=>v.nome==="Meu Jogo Teste 6")[0];await lumeAcervo.mudar([{k:"x:"+id,v:null}]);await lumeMinhaLista.usar([{k:"x:"+id,v:null}]);await lumeMinhaLista.enviar()');
    await b.js('await lumeMinhaLista.enviar()');
    for(const p of [a,b])assert.strictEqual(await p.js('return state.items.filter(i=>i.title==="Meu Jogo Teste 6").length'),1);
  });
  await caso('rascunho publicado por cima de outro PC: junta e deixa publicar de novo, sem planilha',async()=>{
    await a.js('await lumeAdminUi.carregar();lumeAdminUi.rascunho.itens.find(i=>i.id==="t9").nome="Mudado no PC A";await lumeAdminUi.salvarJa()');
    await publicar(lista(31,8));
    await a.js('lumeNav.show("admin");await lumeAdminUi.publicar()');
    const m=await a.js('return [document.getElementById("admMsg").textContent,lumeAdminUi.rascunho.itens.length,lumeAdminUi.rascunho.itens.find(i=>i.id==="t9").nome]');
    assert.match(m[0],/Já juntei/);assert.deepStrictEqual(m.slice(1),[31,'Mudado no PC A']);
    await a.js('await lumeAdminUi.publicar()');const g=await nv.pede('GET','/catalog');versao=g.versao;
    assert.strictEqual(g.itens.length,31);assert.strictEqual(g.itens.find(i=>i.id==='t9').nome,'Mudado no PC A');
    assert.deepStrictEqual(await a.js('return Object.keys(lumeAcervo.conta.linhas)'),[],'publicado: não sobra rascunho');
  });
  await caso('janelas "Histórico" e "Fontes de capa" abrem (o Electron não tem prompt) e o link da foto do card é aceito',async()=>{
    await a.js('window.prompt=()=>{throw new Error("prompt() is not supported.")};document.getElementById("admFontesCapa").click()');
    assert.strictEqual(await a.js('const d=[...document.querySelectorAll("dialog[open]")].at(-1);const t=d?.querySelector("textarea");if(!t)return 0;t.value="https://example.com/c/{codigo}.jpg";d.querySelector(".primary-button").click();await new Promise(r=>setTimeout(r,100));return JSON.parse(localStorage.getItem("lume-admin-fontes-capa")).length'),1);
    await a.js('document.getElementById("admHistorico").click()');assert.ok(await a.ate('[...document.querySelectorAll("dialog[open] .lista-escolha button")].some(b=>/^Versão \\d+/.test(b.textContent))',5000));
  });
  await caso('nenhum erro de programa nas duas telas',async()=>{for(const p of [a,b])assert.strictEqual((await p.js('return __err')).join(' | '),'')});
  await a.fechar();await b?.fechar();

  // ---------------------------------------------------------------- migração
  await caso('lista do lugar antigo é copiada e conferida; a cópia antiga continua lá',async()=>{
    const m={base:path.join(T,'antigo'),api:nv.url,conta:'outra',antes:'if(!localStorage.getItem("meu-acervo-items-v1")){localStorage.setItem("meu-acervo-items-v1",JSON.stringify(Array.from({length:2000},(_,i)=>({id:"velha::"+i,sourceId:"minha-fonte",type:"jogos",title:"Antigo Teste "+i,files:[{name:i+".pkg",url:"https://example.com/v/"+i+".pkg",size:1}],formats:[],totalSize:1,addedAt:1}))));localStorage.setItem("meu-acervo-sources-v1",JSON.stringify([{id:"minha-fonte",title:"Minha Fonte",type:"auto"}]))}'};
    const p=await abrir(m);await dorme(3000);const l=JSON.parse(fs.readFileSync(path.join(p.ud,'acervo','lista.json'),'utf8')),ant=await p.js('return JSON.parse(localStorage.getItem("meu-acervo-items-v1")).length');
    const s=await p.js('await lumeMinhaLista.enviar();return lumeMinhaLista.estado');await p.fechar();
    assert.strictEqual(l.itens.filter(i=>/^Antigo/.test(i.title)).length,2000);assert.ok(l.fontes.some(f=>f.id==='minha-fonte'));assert.strictEqual(ant,2000);assert.strictEqual(s.cards,2000);
  });
  await caso('PC novo e vazio na conta recebe a lista cheia, não apaga a dos outros',async()=>{
    const p=await abrir({base:path.join(T,'novo'),api:nv.url,conta:'outra'});await p.ate('state.items.filter(i=>/^Antigo/.test(i.title)).length===2000');await p.fechar();
  });
  await caso('outra conta no mesmo PC: pergunta, guarda a lista da conta anterior e ela volta quando a conta volta',async()=>{
    const N={base:path.join(T,'novo'),api:nv.url};let p=await abrir(N);const conta=()=>p.js('return state.items.filter(i=>/^Antigo/.test(i.title)).length');
    await p.ate('state.items.filter(i=>/^Antigo/.test(i.title)).length===2000');await nv.conta('nova');
    const entrar=async e=>{await p.cloud.logout();await p.cloud.login(e+'@teste.invalid','senha-de-teste-123');await p.ate('document.getElementById("minhaListaFaixa")');await p.js('[...document.querySelectorAll("#minhaListaFaixa button")].find(b=>/só a lista desta/.test(b.textContent)).click()');await dorme(3500);await p.ate('typeof state==="object"&&document.readyState==="complete"')};
    await entrar('nova');assert.strictEqual(await conta(),0);
    await entrar('outra');assert.strictEqual(await conta(),2000);await p.fechar();
  });
  await caso('Minhas contas, pela tela: código, lista da principal só para ler, aparelhos por conta, desligar traz a própria de volta',async()=>{
    await nv.conta('ligada');const P=await abrir({base:path.join(T,'novo'),api:nv.url,conta:'outra'}),Q=await abrir({base:path.join(T,'ligada'),api:nv.url,conta:'ligada'});
    const abre=p=>p.js('const d=document.querySelector(".minhas-contas");d.hidden=false;d.open=true').then(()=>p.ate('document.querySelector(".minhas-contas button")'));
    const clica=(p,t)=>p.js('[...document.querySelectorAll(".minhas-contas button")].find(b=>b.textContent==='+JSON.stringify(t)+').click()');
    const antigos='state.items.filter(i=>/^Antigo/.test(i.title)).length';
    await P.ate(antigos+'===2000');await Q.ate('lumeMinhaLista.estado.versao!==undefined');assert.strictEqual(await Q.js('return '+antigos),0);
    await abre(P);await clica(P,'Criar código');const codigo=await P.ate('document.querySelector(".minhas-contas-codigo").textContent');assert.match(codigo,/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    await abre(Q);await Q.js('document.querySelector(".minhas-contas input").value='+JSON.stringify(codigo));await clica(Q,'Usar código');
    await Q.ate('typeof state==="object"&&lumeAcervo.principal==="outra@teste.invalid"&&'+antigos+'===2000');
    await Q.js('const i=state.items.find(i=>/^Antigo/.test(i.title));await lumeAcervo.remover([i])');assert.strictEqual(await Q.js('return '+antigos),2000,'quem só recebe não remove');
    assert.match(await Q.js('return document.getElementById("minhaLista").textContent'),/A lista é da conta outra@teste.invalid: só ela muda/);
    const t=await P.js('await lumeMinhaLista.enviar();return document.getElementById("minhaLista").textContent');assert.match(t,/Conta outra@teste.invalid.*Conta ligada@teste.invalid.*ligadaEm dia/);
    await abre(Q);await clica(Q,'Desligar e voltar à minha lista');await Q.ate('typeof state==="object"&&!lumeAcervo.principal&&'+antigos+'===0');
    assert.strictEqual(await P.js('return '+antigos),2000);assert.deepStrictEqual([await P.js('return __err'),await Q.js('return __err')],[[],[]]);
    await P.fechar();await Q.fechar();
  });
  await nv.fim();fs.rmSync(T,{recursive:true,force:true,maxRetries:5,retryDelay:300});
  console.log('\n'+ok+' ok, '+falhas+' falha(s)');process.exit(falhas?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
