// De ponta a ponta: cloud/server.js de verdade, dois PCs (acervo.js + conta-catalogo.js) e os consoles com o código do app
// (ps4/tests/console_conta.cpp). Aparelho desligado, dois consoles, contas ligadas, troca de conta, queda de rede. Dados inventados.
const fs=require('fs'),os=require('os'),path=require('path');
const {nuvem}=require('./servidor-nuvem');
const {fabrica,card,MAG,JPG}=require('./pc-de-teste');
const C=require('./console-de-teste');
let falhas=0;const ok=(n,c,d)=>{if(!c)falhas++;console.log(c?'OK   ':'FALHA',n,c||d===undefined?'':JSON.stringify(d)?.slice(0,700))};

(async()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lume-ponta-')),n=await nuvem(),url=`http://${C.host()}:${n.porta}`;
  const ps4=C.compila(tmp,false),bartop=C.compila(tmp,true),abertos=[];
  await n.ligar({LUME_PUBLIC_URL:url});
  const dir=x=>path.join(tmp,'console-'+x),sessao=(x,token,email)=>{fs.mkdirSync(dir(x),{recursive:true});fs.writeFileSync(path.join(dir(x),'nuvem.txt'),`servidor=${url}\ntoken=${token}\nemail=${email}\n`)};
  const abre=async(x,bin=ps4)=>{const c=await C.liga(bin,dir(x));abertos.push(c);return c};
  const aparelhos=async t=>n.pede('GET','/conta/catalogo/aparelhos',{token:t});
  try{
    const [ana,sala,fora]=[await n.conta('ana'),await n.conta('sala'),await n.conta('fora')],pc=fabrica(tmp,n);
    sessao('trab',await n.aparelho(ana,'PS4 trabalho'),'ana@teste.invalid');sessao('casa',await n.aparelho(ana,'PS4 casa'),'ana@teste.invalid');
    sessao('bar',await n.aparelho(ana,'Bartop'),'ana@teste.invalid');sessao('sala',await n.aparelho(sala,'PS4 sala'),'sala@teste.invalid');sessao('fora',await n.aparelho(fora,'PS4 de fora'),'fora@teste.invalid');

    // os PCs montam a lista com todos os consoles desligados
    const A=pc('pc-a',ana),B=pc('pc-b',ana);
    const rom=(i,con,m={})=>card(i,{title:'ROM Teste '+i,serial:'',files:[{name:'rom'+i+'.sfc',url:'https://example.com/rom'+i+'.sfc',size:9}],_p:'roms|jogo|'+con,...m});
    A.grava([...Array.from({length:12100},(_,i)=>card(i+1)),rom(90001,'snes'),rom(90002,'Super Nintendo Entertainment System'),rom(90003,'saturn'),rom(90004,'console inventado')]);await A.sinc();await B.sinc();
    A.edita(5,{title:'Editado no A'});A.c.mudar([{k:'x:t::8',v:{nome:'Jogo Teste 8'}},{k:'f:catalog:t::9',v:{title:'Favorito'}},{k:'k:t::9',v:{capa:await A.c.guardarCapa(JPG)}}]);
    A.c.rascunho({'item-1':{nome:'Junto Um',grupo:'g1',grupoNome:'Card Junto',link:'https://example.com/j1.pkg',loja:'pkg',tipo:'jogo'},'item-2':{nome:'Junto Dois',grupo:'g1',grupoNome:'Card Junto',link:'https://example.com/j2.pkg',loja:'pkg',tipo:'jogo'}});
    B.edita(6,{title:'Editado no B'});await Promise.all([A.c.sincronizar(),B.c.sincronizar()]);await A.sinc();await B.sinc();await A.sinc();
    let r=await aparelhos(ana);
    ok('consoles desligados: ninguém está "em dia"',r.aparelhos.filter(a=>a.tipo!=='pc').every(a=>!a.emDia&&!a.recebeu),r.aparelhos);
    ok('PC de fora não recebe nada',Object.keys((await n.pede('GET','/conta/catalogo',{token:fora})).registros).length===0);

    // 1. liga o console: a lista entra na mesma abertura, com a capa escolhida
    let T=await abre('trab');ok('primeira abertura sem nada guardado',T.aberto.itens===0&&T.aberto.fonte===0,T.aberto);
    let v=await T.volta();
    ok('a lista aparece na mesma abertura (mais de 12 mil itens)',v.busca===1&&v.trocou===1&&v.fonte===2&&v.itens>12000,v);
    const titulo=async(c,t)=>(await c.pede('acha '+t));
    ok('edições dos dois PCs, remoção e card juntado chegam',(await titulo(T,'Editado no A')).i>=0&&(await titulo(T,'Editado no B')).i>=0&&(await titulo(T,'Jogo Teste 8')).i<0&&(await titulo(T,'Jogo Teste 7')).i>=0,[await titulo(T,'Jogo Teste 8')]);
    let g=await titulo(T,'Jogo Teste 9');
    ok('a capa escolhida vem marcada, e só baixa com a sessão da conta',g.propria===1&&/\/conta\/capa\//.test(g.capa)&&(await T.pede('capa '+g.capa.slice(g.capa.indexOf('/conta/')))).bytes===JPG.length,g);
    ok('o que o aparelho não mostra é contado com o motivo',v.pulados[1]===1&&v.pulados[0]===1&&/1 sem emulador, 1 de console desconhecido/.test(v.texto),[v.pulados,v.texto]);
    ok('Ajustes > Conta Lume diz como está a lista, sem mostrar o e-mail',/^Lista em dia: \d+ ite/.test(v.texto)&&!v.texto.includes('@')&&v.curto==='Lista em dia',v.texto);
    r=(await aparelhos(ana)).aparelhos;
    ok('o servidor sabe que só este recebeu',r.find(a=>a.nome==='PS4 trabalho').emDia&&!r.find(a=>a.nome==='PS4 casa').emDia&&r.find(a=>a.nome==='PS4 trabalho').recebeu.pulados.length===2,r);
    v=await T.volta(false);ok('lista igual custa um pedido pequeno e não mexe na tela',v.busca===0&&!v.trocou&&v.pedidos===1&&v.bytes<1000,v);

    // 2. o do trabalho recebe sem reiniciar; o de casa, desligado, pula para a última. Os PCs já estão desligados
    for(let i=1;i<=3;i++){A.edita(10,{title:'Versão nova '+i});await A.sinc();v=await T.volta(false);ok('menu aberto: versão '+i+' entra sem reiniciar',v.trocou===1&&(await titulo(T,'Versão nova '+i)).i>=0,v)}
    A.c.parar();B.c.parar();
    let H=await abre('casa');v=await H.volta();
    ok('console desligado por várias versões: só baixa a última, uma vez',v.trocou===1&&(await titulo(H,'Versão nova 3')).i>=0&&(await titulo(H,'Versão nova 1')).i<0&&v.marca===(await T.pede('avisa')).marca,v);
    ok('agora os dois estão em dia',(await aparelhos(ana)).aparelhos.filter(a=>a.nome.startsWith('PS4')).every(a=>a.emDia));
    // download na fila, o item sai da lista
    const u=(await titulo(T,'Jogo Teste 20')).url;await T.pede('baixa '+u);
    A.c.mudar([{k:'x:t::20',v:{nome:'Jogo Teste 20'}}]);await A.sinc();v=await T.volta(false);
    ok('item removido sai da lista, mas o download continua na fila',v.trocou===1&&(await T.pede('fila')).fila[0]?.join()===['Jogo Teste 20',u].join(),await T.pede('fila'));
    await H.desliga();H=await abre('casa');
    ok('reabriu: a lista guardada aparece na hora, sem rede',H.aberto.fonte===2&&H.aberto.itens>12000&&H.aberto.pedidos===0,H.aberto);

    // Bartop: só ROMs
    const R=await abre('bar',bartop);v=await R.volta();
    ok('o Bartop recebe só as ROMs e diz isso',v.trocou===1&&v.itens===2&&/recebe só as ROMs/.test(v.texto),v);
    r=await n.pede('GET','/conta/catalogo/resumo',{token:ana});
    ok('o resumo do que não vai para o Bartop tem o motivo',r.bartop.motivos.find(m=>m.codigo==='bartop')?.total>12000,r.bartop?.motivos?.map(m=>[m.codigo,m.total]));

    // 5. download interrompido, sem internet, aparelho desligado no meio, servidor reiniciado
    await H.volta();const antes=(await H.pede('avisa')).marca;
    A.edita(11,{title:'Depois da queda'});await A.sinc();
    await H.pede('corta 300000');v=await H.volta(false);
    ok('download cortado: continua a lista anterior inteira',v.busca===-1&&!v.trocou&&v.marca===antes&&v.itens>12000,v);
    await H.pede('corta -1');await H.pede('rede 0');v=await H.volta(false);
    ok('sem internet: continua a lista guardada e avisa',v.busca===-1&&v.marca===antes&&/Sem internet, lista guardada/.test(v.curto),v);
    await H.pede('rede 1');await n.ligar();
    await H.pede('corta 900000');const meio=H.pede('busca 0').catch(()=>0);await new Promise(f=>setTimeout(f,30));await H.matar();await meio;
    H=await abre('casa');ok('desligado no meio do download: abre com a lista inteira',H.aberto.fonte===2&&H.aberto.itens>12000,H.aberto);
    v=await H.volta();ok('servidor reiniciado e rede de volta: recebe a nova',(await titulo(H,'Depois da queda')).i>=0,v);

    // 3. contas ligadas: a da sala recebe a lista da Ana; a de fora, nada
    const S0=pc('pc-sala',sala);S0.grava([card(70001,{title:'Só da sala'})]);await S0.sinc();
    let S=await abre('sala');v=await S.volta();ok('antes de ligar, a sala vê a lista dela',v.itens===1&&(await titulo(S,'Só da sala')).i>=0,v);await S.desliga();
    const {codigo}=await n.pede('POST','/conta/contas/codigo',{token:ana});await n.pede('POST','/conta/contas/ligar',{token:sala,body:{codigo}});
    r=await aparelhos(ana);ok('ligada com o console da sala desligado: aparece na conta dela, esperando',r.contas[0]?.conta==='sala@teste.invalid'&&r.contas[0].aparelhos.find(a=>a.nome==='PS4 sala').emDia===false,r.contas);
    S=await abre('sala');v=await S.volta();g=await titulo(S,'Jogo Teste 9');
    ok('a sala liga e recebe a lista da Ana nesta abertura, com a capa escolhida',v.trocou===1&&v.itens>12000&&(await titulo(S,'Só da sala')).i<0&&(await S.pede('capa '+g.capa.slice(g.capa.indexOf('/conta/')))).r===200,v);
    ok('a tela diz qual conta muda a lista',v.de==='ana@teste.invalid'&&/Quem muda a lista é a sua conta principal/.test(v.texto)&&!v.texto.includes('@'),v.texto);
    ok('e o PC da Ana vê o console da sala em dia',(await aparelhos(ana)).contas[0].aparelhos.find(a=>a.nome==='PS4 sala').emDia);
    const F=await abre('fora');v=await F.volta();
    ok('conta que não foi ligada não recebe nada, nem a capa',v.itens===0&&v.fonte===0&&(await F.pede('capa '+g.capa.slice(g.capa.indexOf('/conta/')))).r===404,v);
    await n.pede('POST','/conta/contas/desligar',{token:sala,body:{}});v=await S.volta(false);
    ok('desligou as contas: a lista da Ana sai e a da sala volta',v.trocou===1&&v.itens===1&&(await titulo(S,'Só da sala')).i>=0&&v.de==='',v);
    await S.desliga();S=await abre('sala');
    ok('nada da lista da Ana fica no console da sala depois de reabrir',!fs.readdirSync(path.join(dir('sala'),'listas')).some(p=>fs.readdirSync(path.join(dir('sala'),'listas',p)).some(f=>/^\d+-/.test(f)&&fs.readFileSync(path.join(dir('sala'),'listas',p,f),'utf8').includes('Jogo Teste 7"'))));

    // 4. troca de conta no mesmo console, e volta, até sem internet
    const linha=t=>'sessao servidor='+url+'|token='+t+'|email=';const tSala=await n.aparelho(sala,'PS4 casa'),tAna=/token=(.*)/.exec(fs.readFileSync(path.join(dir('casa'),'nuvem.txt'),'utf8'))[1];
    fs.mkdirSync(path.join(dir('casa'),'roms'));fs.writeFileSync(path.join(dir('casa'),'roms','jogo.sfc'),'ROM inventada');
    await H.pede(linha(tSala)+'sala@teste.invalid');await H.pede('busca 0');v=await H.pede('troca');
    ok('trocou de conta: aparece a lista da outra e some a anterior',v.itens===1&&(await titulo(H,'Jogo Teste 7')).i<0&&(await titulo(H,'Só da sala')).i>=0,v);
    ok('trocar de conta não apaga ROMs nem outros arquivos',fs.readFileSync(path.join(dir('casa'),'roms','jogo.sfc'),'utf8')==='ROM inventada');
    await H.pede('rede 0');await H.pede(linha(tAna)+'ana@teste.invalid');await H.pede('busca 0');v=await H.pede('troca');
    ok('voltou para a primeira conta sem internet: a lista guardada dela aparece',v.itens>12000&&v.fonte===2,v);
    await H.pede('rede 1');

    // aparelho retirado da conta
    const d=(await n.pede('GET','/devices',{token:ana})).devices.find(x=>x.nome==='PS4 casa'||x.name==='PS4 casa');
    await n.pede('POST','/devices/revoke',{token:ana,body:{id:d.id}});v=await H.volta(false);
    ok('aparelho retirado da conta: a lista particular não aparece mais',v.busca===-2&&v.itens===0&&/Entre de novo/.test(v.curto),v);
    await H.desliga();H=await abre('casa');ok('nem ao reabrir',H.aberto.itens===0,H.aberto);

    // servidor antigo, sem lista por conta: 404 não quebra nada
    const http=require('http'),velho=http.createServer((q,s)=>{const geral={'/catalog/ps4/estado.json':{versao:3},'/catalog/ps4/jogos.json':{versao:3,DATA:{'https://example.com/g.pkg':{name:'Jogo Geral'}}}}[q.url]||(/^\/catalog\/ps4\//.test(q.url)?{versao:3,DATA:{}}:null);s.writeHead(geral?200:404,{'content-type':'application/json'});s.end(JSON.stringify(geral||{error:'x'}))});
    await new Promise(f=>velho.listen(0,'0.0.0.0',f));
    sessao('velho',tAna,'ana@teste.invalid');fs.writeFileSync(path.join(dir('velho'),'nuvem.txt'),`servidor=http://${C.host()}:${velho.address().port}\ntoken=${tAna}\nemail=x\n`);
    const V=await abre('velho');v=await V.volta();velho.close();
    ok('app novo com servidor antigo: usa a lista geral',v.fonte===1&&v.itens===1&&(await titulo(V,'Jogo Geral')).i>=0,v);
  }catch(e){falhas++;console.log('FALHA',e.stack)}
  finally{for(const c of abertos)await Promise.race([c.desliga().catch(()=>{}),new Promise(f=>setTimeout(f,1500))]);await n.fim();fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:300})}
  console.log(falhas?falhas+' falha(s)':'test-conta-ponta-a-ponta: ok');process.exit(falhas?1:0);
})();
