// Aparelhos, Administração, controle e Big Picture, modo emulação medido, fotos e reabrir.
const fs=require('fs'),path=require('path'),assert=require('assert');
exports.aparelhos=async t=>{
  const {js,ate,clica,tecla,T,G,vis,texto,escreve,aba,A,J,tem,aberto,igual,fora,pergunta,responde,linha,botaoDl,dorme}=t;
  const sel=(tab,n)=>`(()=>[...document.querySelectorAll('#${tab} .ftp-row[data-i]')].find(r=>r.querySelector('.name').textContent===${J(n)}))()`,temNo=(tab,n)=>ate(`Boolean(${sel(tab,n)})`,9000,n+' na lista'),ps4=(...x)=>path.join(A.ps4,...x);
  await G('2.12','Aparelhos, FTP do PS4',async()=>{
    await clica('#openAparelhos');await ate("lumeNav.current==='aparelhos'");await clica('#openFtp');await ate("lumeNav.current==='ftp'");
    await T('Conectar e listar o PS4',async()=>{await escreve('#ftpmHost','127.0.0.1');await escreve('#ftpmPort',String(A.ftp.port));await clica('#ftpmConnect');await ate("document.querySelector('#ftpmStatus').dataset.state==='ok'",12000);await js("lumeFtpPage.list('remote','/data/pkg').then(()=>1)");await temNo('ftpRemoteTable','ja no ps4.pkg')});
    await js(`lumeFtpPage.list('local',${J(A.pc)}).then(()=>1)`);await temNo('ftpLocalTable','um.pkg');
    await T('Enviar arquivo e pasta inteira, iguais',async()=>{await clica(sel('ftpLocalTable','um.pkg'));await clica('[data-do="upload"]');await tem(()=>igual(ps4('data','pkg','um.pkg'),fs.readFileSync(path.join(A.pc,'um.pkg'))),15000,'um.pkg');await dorme(600);await clica(sel('ftpLocalTable','pasta'));await clica('[data-do="upload"]');await tem(()=>fs.existsSync(ps4('data','pkg','pasta','dois.pkg')),15000,'pasta')});
    await T('Baixar do PS4',async()=>{await temNo('ftpRemoteTable','ja no ps4.pkg');await dorme(500);await clica(sel('ftpRemoteTable','ja no ps4.pkg'));await clica('[data-do="download"]');await tem(()=>igual(path.join(A.pc,'ja no ps4.pkg'),fs.readFileSync(ps4('data','pkg','ja no ps4.pkg'))),15000,'arquivo no PC');await dorme(600)});
    await T('No PS4: nova pasta',async()=>{await clica('[data-do="remote-mkdir"]');await responde('nova');await pergunta('Criar');await tem(()=>fs.existsSync(ps4('data','pkg','nova')),8000,'pasta');await temNo('ftpRemoteTable','nova')});
    await T('No PS4: renomear',async()=>{await temNo('ftpRemoteTable','um.pkg');await clica(sel('ftpRemoteTable','um.pkg'));await clica('[data-do="remote-rename"]');await responde('renomeado.pkg');await pergunta('Renomear');await temNo('ftpRemoteTable','renomeado.pkg')});
    await T('No PS4: Mover para outra pasta',async()=>{await clica(sel('ftpRemoteTable','renomeado.pkg'));await clica('[data-do="remote-move"]');await responde('/data/outra');await pergunta('Mover');await tem(()=>fs.existsSync(ps4('data','outra','renomeado.pkg'))&&!fs.existsSync(ps4('data','pkg','renomeado.pkg')),9000,'mover')});
    await T('No PS4: excluir com pergunta',async()=>{await temNo('ftpRemoteTable','nova');await dorme(400);await clica(sel('ftpRemoteTable','nova'));await clica('[data-do="remote-delete"]');await pergunta('Excluir');await tem(()=>!fs.existsSync(ps4('data','pkg','nova')),9000,'excluir')});
    await T('No PC: nova pasta, renomear e abrir no Windows',async()=>{await clica('[data-do="local-mkdir"]');await responde('feita');await pergunta('Criar');await temNo('ftpLocalTable','feita');await clica(sel('ftpLocalTable','feita'));await clica('[data-do="local-rename"]');await responde('feita2');await pergunta('Renomear');await temNo('ftpLocalTable','feita2');await clica(sel('ftpLocalTable','feita2'));await A.ctl('/abertos');await clica('[data-do="local-open"]');await aberto('mostra',/feita2/)});
    await T('Teclado na lista: Ctrl+A, letra, Enter entra, Backspace volta',async()=>{await js("document.querySelector('#ftpLocalTable').focus()");await tecla('Home');await tecla('a',2);assert.ok(await js('lumeFtpPage.sides.local.selected.size>2'));await js(`lumeFtpPage.list('local',${J(path.join(A.pc,'pasta'))}).then(()=>1)`);await js("document.querySelector('#ftpLocalTable').focus()");await tecla('Backspace');await ate("/pc$/.test(lumeFtpPage.sides.local.folder)");await js("document.querySelector('#ftpLocalTable').focus()");await tecla('Home');await tecla('p');await tecla('Enter');await ate("/pasta$/.test(lumeFtpPage.sides.local.folder)");await tecla('Backspace');await ate("/pc$/.test(lumeFtpPage.sides.local.folder)")});
    await T('Ordenar por tamanho',async()=>{await dorme(300);await clica('#ftpLocalTable [data-sort="size"]');await dorme(200);const n=await js("lumeFtpPage.sides.local.entries.filter(e=>e.type==='file').map(e=>e.size)");assert.deepEqual(n,[...n].sort((a,b)=>b-a))});
    await T('O envio aparece em Downloads',async()=>{await temNo('ftpLocalTable','enorme.pkg');await clica(sel('ftpLocalTable','enorme.pkg'));await clica('[data-do="upload"]');await clica('#ftpVerDownloads');await ate("lumeNav.current==='downloads'");await ate(`Boolean(${linha('enorme.pkg')})`,6000);if(await js(`Boolean(${botaoDl('enorme.pkg','cancela')})`))await clica(botaoDl('enorme.pkg','cancela'));await dorme(900)},'Downloads, Em andamento');
    await T('Endereço errado explica o problema',async()=>{await js("void lumeNav.show('ftp')");await escreve('#ftpmPort','9');await clica('#ftpmConnect');await ate("document.querySelector('#ftpmStatus').dataset.state==='erro'",15000);assert.ok((await texto('#ftpmStatus')).length>8);await escreve('#ftpmPort',String(A.ftp.port));await clica('#ftpmConnect');await ate("document.querySelector('#ftpmStatus').dataset.state==='ok'",12000)});
    await T('Enviar ao PS4 um arquivo já baixado',async()=>{await aba('downloads');await clica('[data-download-tab="library"]');await ate(`Boolean(${linha('AA Jogo Pequeno','#downloadLibrary')})`,8000,'arquivo baixado (depende do grupo Downloads)');await clica(botaoDl('AA Jogo Pequeno','envia','#downloadLibrary'));await tem(()=>fs.readdirSync(A.ps4,{recursive:true}).some(f=>/pequeno\.pkg$/.test(f)),15000,'chegar ao PS4')},'Downloads, Baixados');
    await T('‹ Aparelhos volta',async()=>{await js("void lumeNav.show('ftp')");await clica('#ftpPage [data-voltar-aparelhos]');await ate("lumeNav.current==='aparelhos'")});
    fora('Arrastar arquivos do Explorador do Windows','depende do arrastar do Windows; falta experimentar à mão');
  });
  await G('2.13','Aparelhos, Conectar PS4',async()=>{
    await T('Procurar sem PS4 na rede avisa, sem travar',async()=>{await clica('#openAparelhos');await clica('#openChiaki');await ate("lumeNav.current==='remoteplay'");await escreve('#rpHost','127.0.0.1');await clica('#rpSearch');await dorme(500);await ate("!document.querySelector('#rpSearch').disabled&&document.querySelector('#rpStatus').dataset.state!=='busy'",25000);assert.ok((await texto('#rpConsoles')).length>5)});
    fora('Imagem, som e controle do PS4','precisa de um PS4 de verdade');
  });
  await G('2.14','Aparelhos, Conectar Bartop',async()=>{
    const jpeg=Buffer.from(await js("(()=>{const c=document.createElement('canvas');c.width=640;c.height=480;const x=c.getContext('2d');x.fillStyle='rgb(40,160,90)';x.fillRect(0,0,640,480);return c.toDataURL('image/jpeg').split(',')[1]})()"),'base64');
    let B;try{B=await A.bartop(jpeg)}catch(e){fora('Conectar ao Bartop','a porta 8791 não abriu nesta máquina: '+e.message);return}
    try{
      await T('Procurar acha e Autorizar mostra o mesmo código dos dois lados',async()=>{await clica('#openAparelhos');await clica('#openBartop');await ate("lumeNav.current==='bartop'");await dorme(1600);await escreve('#btHost','127.0.0.1');await clica('#btProcurar');await ate("Boolean(document.querySelector('#btLista [data-bt]'))",9000);await dorme(300);await clica('#btLista [data-bt]');await ate(vis('#btCodigo'),9000);assert.equal((await texto('#btCodigo')).replace(/\s/g,''),B.codigo)});
      await T('A imagem aparece',async()=>{await ate(vis('#btTela'),12000);await dorme(600);const c=await js("(()=>{const x=document.querySelector('#btTela'),d=x.getContext('2d').getImageData(x.width/2,x.height/2,1,1).data;return [d[0],d[1],d[2]]})()");assert.ok(Math.abs(c[1]-160)<12,J(c))});
      await T('O teclado vira controle do Bartop',async()=>{B.recebidos.length=0;await js("document.querySelector('#btTela').focus()");await tecla('ArrowDown');await dorme(200);await tecla('F2');await dorme(400);assert.ok(new Set(B.recebidos.map(m=>m.toString('hex'))).size>=2,'nada chegou')});
      await T('Som liga e desliga',async()=>{const a=await texto('#btMudo');await clica('#btMudo');assert.notEqual(await texto('#btMudo'),a);await clica('#btMudo')});
      await T('Tela cheia e volta',async()=>{const cheia=async()=>(await A.ctl('/janelas')).find(w=>w.url.includes('index.html')).cheia;await clica('#btCheia');await ate("document.body.classList.contains('rp-full')");await t.tem(cheia,5000,'janela em tela cheia');await dorme(600);await js("document.querySelector('#btTela').focus()");await tecla('F11');await ate("!document.body.classList.contains('rp-full')",5000);await t.tem(async()=>!await cheia(),5000,'sair da tela cheia');await dorme(600)});
      await T('Entrar em Emuladores avisa que a imagem vai parar; Cancelar mantém',async()=>{await js("void lumeNav.show('emuladores')");await ate("Boolean(document.querySelector('dialog.pergunta[open]'))");assert.match(await js("document.querySelector('dialog.pergunta[open]').textContent"),/Bartop/);await pergunta('Cancelar');assert.ok(await js("document.body.classList.contains('bt-on')"))});
      await T('Encerrar a sessão',async()=>{await clica('#btParar');await ate("!document.body.classList.contains('bt-on')");await dorme(300);const n=B.quadros;await dorme(700);assert.ok(B.quadros-n<3)});
    }finally{B.fecha()}
  });
};

exports.administracao=async t=>{
  const {js,ate,clica,T,G,escreve,aba,A,tem,fora,pergunta,dorme,saida}=t,linhas=n=>ate(`document.querySelectorAll('#admLista .adm-row').length===${n}`,8000,n+' linhas');
  await G('2.16','Administração',async()=>{
    await aba('admin');await ate("Boolean(document.querySelector('#admBusca'))&&Boolean(lumeAdminUi.rascunho)",12000);
    const menu=async n=>{await js("for(const d of document.querySelectorAll('.adm-menu'))d.open=false");await js('scrollTo(0,0)');await clica(`(()=>document.querySelectorAll('.adm-menu summary')[${n}])()`);await dorme(200)};
    const csv=path.join(saida,'mundo','lista.csv');fs.writeFileSync(csv,'﻿nome;arquivo;link;console;codigo;versao;tamanho;tipo\n'+[1,2,3].map(i=>`Jogo Planilha ${i};planilha${i}.pkg;https://example.com/planilha${i}.pkg;ps4;CUSA9700${i};1.0${i};10 MB;jogo`).join('\n')+'\n');
    await T('Importar planilha CSV',async()=>{await menu(0);await A.ctl('/caixa',csv);await clica('#admImportar');await ate('lumeAdminUi.rascunho.itens.filter(i=>/Jogo Planilha/.test(JSON.stringify(i))).length===3',12000)},'Administração, Planilha');
    await T('Exportar o rascunho para planilha',async()=>{const d=path.join(saida,'mundo','exporta');fs.mkdirSync(d,{recursive:true});await menu(0);await A.ctl('/caixa',path.join(d,'rascunho.xlsx'));await clica('#admExportar');await tem(()=>fs.readdirSync(d).some(n=>fs.statSync(path.join(d,n)).size>200),9000,'planilha')},'Administração, Planilha');
    await T('Buscar, ordenar e limpar filtros',async()=>{await escreve('#admBusca','Planilha');await linhas(3);await clica('#admCab [data-ord="nome"]');await dorme(250);await clica('#admCab [data-ord="nome"]');await dorme(250);await clica('#admLimpar');await dorme(250)});
    await T('Editar um link',async()=>{await escreve('#admBusca','Planilha 1');await linhas(1);await clica('#admLista [data-a="editar"]');await ate("Boolean(document.querySelector('.adm-ed[open]'))");await js("(()=>{const i=document.querySelector('.adm-ed[open] input');i.focus();i.select()})()");await t.p.digita('Jogo Planilha Mudado');await clica('.adm-ed[open] .primary-button');await ate("lumeAdminUi.rascunho.itens.some(i=>/Planilha Mudado/.test(JSON.stringify(i)))");await escreve('#admBusca','')},'Administração, Editar');
    await T('Juntar em um card com link de foto colado (defeito antigo)',async()=>{await escreve('#admBusca','Planilha');await linhas(3);for(const i of [0,1])await clica(`(()=>document.querySelectorAll('#admLista .adm-sel')[${i}])()`);await clica('#admJuntar');await ate("Boolean(document.querySelector('.adm-juntar[open]'))");await clica('.adm-juntar input[placeholder*="https"]');await t.p.digita('https://example.com/foto.png');await clica("(()=>[...document.querySelectorAll('.adm-juntar[open] button')].find(b=>b.textContent.trim()==='Juntar'))()");await ate("lumeAdminUi.rascunho.itens.filter(i=>i.grupo&&i.capa==='https://example.com/foto.png').length>=1",8000)},'Administração, Juntar em um card');
    await T('Publicar pergunta, grava no servidor e entra no histórico',async()=>{await clica('#admPublicar');await ate("Boolean(document.querySelector('dialog.pergunta[open]'))");await js("document.querySelector('dialog.pergunta[open] .primary-button').click()");await ate('lumeAdminUi.publicado.versao>=1&&!lumeAdminUi.rascunho.alterado',15000);await menu(3);await clica('#admHistorico');await ate("Boolean(document.querySelector('dialog.pergunta[open]'))||/vers/i.test(document.querySelector('#admMsg').textContent)",9000);await js("document.querySelector('dialog.pergunta[open]')?.close()")},'Administração, Publicar para todos (servidor local)');
    await T('Remover selecionados com pergunta',async()=>{if(await js(t.vis('#admGrupoSair')))await clica('#admGrupoSair');await escreve('#admBusca','Planilha');await linhas(3);if(!await js("document.querySelector('#admTodos').checked"))await clica('#admTodos');await clica('#admRemoverSel');await pergunta('Tirar');await ate('!lumeAdminUi.rascunho.itens.some(i=>/Planilha/.test(JSON.stringify(i)))')});
    await T('Recarregar do servidor traz o publicado de volta',async()=>{await menu(3);await clica('#admRecarregar');await pergunta('Descartar');await ate('lumeAdminUi.rascunho.itens.length>=3',9000)},'Administração, Mais');
    await T('Zerar a Loja: Cancelar não mexe em nada',async()=>{await menu(3);await clica('#admZerar');const v=await js('lumeAdminUi.publicado.versao');await pergunta('Cancelar');assert.equal(await js('lumeAdminUi.publicado.versao'),v)},'Administração, Mais');
    fora('Varrer links e procurar capas na internet','consultam sites de verdade; a lógica tem testes próprios (test-admin-catalogo, test-capas-dono)','Administração, Varredura e Capas');
  });
  await G('2.17','Capas do dono',async()=>{
    await T('Abre, filtra por origem e fecha',async()=>{await js("void lumeAjustes.abrir('capas')");await dorme(300);await clica('#bulkMetadata');await ate("document.querySelector('#ownerCapasDialog')?.open&&document.querySelectorAll('#ocLista .oc-row').length>0",12000);await clica("(()=>document.querySelectorAll('#ocOrigens button')[1])()");await dorme(300);await clica('#ownerCapasDialog .dialog-close')},'Ajustes, Catálogo e capas, Abrir Capas');
  });
};

exports.controle=async t=>{
  const {js,ate,clica,tecla,T,G,vis,A,J,aperta,temPergunta,dorme}=t;
  await G('controle','Controle e Big Picture',async()=>{
    await js(t.CONTROLE);await A.ctl('/frente');await js("void lumeNav.show('jogos')");await dorme(400);
    await T('Options entra no Big Picture: tela cheia e tudo maior',async()=>{await aperta('start');await ate('lumeShell.bigPicture');await dorme(1200);const w=(await A.ctl('/janelas')).find(w=>w.url.includes('index.html'));assert.ok(w.cheia&&w.zoom>=1.09,J(w));await t.p.foto(path.join(t.saida,'telas','big-picture.png'))},'Big Picture no alto, Ajustes, Options ou F11');
    await T('R1 percorre as abas; a TV prende L1/R1 e Bola sai dela; em Emuladores pergunta e, com não, segue adiante',async()=>{await js("void lumeNav.show('loja')");await dorme(450);await aperta('r1');await dorme(450);assert.strictEqual(await js('lumeNav.current'),'tv','R1 na Loja entra na TV');assert.ok(await js("document.body.classList.contains('tv-mode')"),'a TV ocupa a tela inteira');await aperta('r1');await dorme(450);assert.strictEqual(await js('lumeNav.current'),'tv','dentro da TV o R1 não sai (troca de seção)');await js("document.activeElement?.blur()");await aperta('b');await dorme(450);assert.strictEqual(await js('lumeNav.current'),'loja','Bola volta para a Loja');assert.ok(!(await js("document.body.classList.contains('tv-mode')")),'a barra de abas volta');await js("void lumeNav.show('downloads')");await dorme(450);await aperta('l1');await dorme(450);assert.ok(await temPergunta(),'L1 em Downloads pergunta do modo emulação');await aperta('b');await dorme(350);const v=[];for(let i=0;i<5;i++){await aperta('r1');await dorme(450);if(await temPergunta()){v.push('pergunta');await aperta('b');await dorme(350)}else v.push(await js('lumeNav.current'))}for(const x of ['comunidade','configuracoes','jogos','loja'])assert.ok(v.includes(x),v.join(' '))},'L1 e R1');
    await T('Share abre Aparelhos, Cruz entra, Bola volta',async()=>{await aperta('share');await ate("lumeNav.current==='aparelhos'");await js("document.querySelector('#openFtp').focus()");await aperta('a');await ate("lumeNav.current==='ftp'");await aperta('b');await ate("lumeNav.current==='aparelhos'")},'Share');
    await T('Quadrado abre o teclado na tela: digitar, apagar e fechar',async()=>{await js("void lumeNav.show('loja')");await dorme(400);await aperta('x');await ate('lumePad.keyboardOpen');await js("(()=>{const i=document.querySelector('#searchInput');i.value='';document.querySelector('.osk-key[data-key=\"a\"]').focus()})()");await aperta('a');await aperta('a');await ate("document.querySelector('#searchInput').value.endsWith('aa')");await aperta('x');await ate("!document.querySelector('#searchInput').value.endsWith('aa')");await aperta('b');await ate('!lumePad.keyboardOpen');await js("(()=>{const i=document.querySelector('#searchInput');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}))})()")},'Quadrado');
    await T('Triângulo abre as opções do jogo e Cruz escolhe',async()=>{await js("void lumeNav.show('tudo')");await ate("Boolean(document.querySelector('#contentGrid .media-card'))");await dorme(300);await js("document.querySelector('#contentGrid .media-card').focus()");const n=await js('lumeFavorites.records.size');await aperta('y');await ate("Boolean(document.querySelector('dialog.pergunta[open]'))");await js("[...document.querySelectorAll('dialog.pergunta[open] button')].find(b=>/avorit/.test(b.textContent)).focus()");await aperta('a');await ate(`lumeFavorites.records.size!==${n}`)},'Triângulo');
    await T('Sair do Big Picture pelo botão visível',async()=>{assert.ok(await js(vis('#bpSair')));await js("document.querySelector('#bpSair').click()");await ate('!lumeShell.bigPicture');await dorme(1000);assert.ok(!(await A.ctl('/janelas')).find(w=>w.url.includes('index.html')).cheia)},'Barra de baixo do Big Picture');
    await T('F11 entra e sai',async()=>{await tecla('F11');await ate('lumeShell.bigPicture');await dorme(1000);await tecla('F11');await ate('!lumeShell.bigPicture');await dorme(800)},'F11');
    if(await js('lumeShell.bigPicture'))await js('lumeShell.setBigPicture(false)');
  });
};

exports.emulacao=async t=>{
  const {js,ate,clica,T,G,vis,texto,escreve,aba,buscaLoja,A,tem,igual,pergunta,dorme,p}=t,copia=path.join(A.baixados,'grande.pkg'),dentro='lumeEmulacao.ativo&&!lumeEmulacao.mudando',de_fora='!lumeEmulacao.ativo&&!lumeEmulacao.mudando';
  await G('emulacao','Modo emulação, entrar e sair várias vezes',async()=>{
    await p.chama('Performance.enable');
    const mede=async()=>{
      for(let i=0;i<2;i++){await p.chama('HeapProfiler.collectGarbage');await dorme(1500)}
      const m=Object.fromEntries((await p.chama('Performance.getMetrics')).metrics.map(x=>[x.name,x.value])),a=await A.ctl('/medidas');await dorme(4000);const b=await A.ctl('/medidas'),seg=x=>x.reduce((s,y)=>s+(y.segundos||0),0),mb=tipo=>b.filter(y=>!tipo||y.tipo===tipo).reduce((s,y)=>s+y.mb,0);
      return {memoria_js_mb:+(m.JSHeapUsedSize/1048576).toFixed(1),nos:m.Nodes,ouvintes:m.JSEventListeners,janela_mb:mb('Tab'),placa_mb:mb('GPU'),total_mb:mb(),cpu_pct:+((seg(b)-seg(a))/4*100).toFixed(1),consultas_ligadas:await js('lumeEmulacao.contagem.ligadas')};
    };
    await js('lumeFundo.liga(true)');await buscaLoja('');for(let i=0;i<10;i++){await js('scrollBy(0,900)');await dorme(150)}await js('scrollTo(0,700)');await dorme(500);
    const M=t.medidas.emulacao={antes:await mede(),dentro:[],depois:[],saidas_ms:[]};
    await T('Um download continua durante a entrada e a saída, e a pergunta fala dele',async()=>{
      fs.rmSync(copia,{force:true});await js("void (()=>{const i=state.items.find(i=>i.id==='real::grande');downloadDesktop(i,i.files[0])})()");await tem(()=>fs.existsSync(copia+'.part'),9000,'começar');await aba('loja');
      await clica('#openRetro');await ate("Boolean(document.querySelector('dialog.pergunta[open]'))");assert.match(await js("document.querySelector('dialog.pergunta[open]').textContent"),/1 download/);const tam=()=>fs.existsSync(copia)?1e9:fs.statSync(copia+'.part').size,a=tam();await pergunta('Entrar');await ate(dentro);await dorme(1500);assert.ok(tam()>a,'parou dentro do modo');assert.match(await texto('#emuAndamento'),/1 download/);
      await clica('#emuExit');await pergunta('Sair');await ate(de_fora);await tem(()=>igual(copia,A.ARQ['grande.pkg']),40000,'terminar igual');
    });
    await T('Dentro, a Loja sai da memória; na volta, mesma busca e rolagem',async()=>{await js("(()=>{lumeShell.setSection('roms')})()");await buscaLoja('a');await js('scrollTo(0,600)');await dorme(500);const y=await js('scrollY');await js('void lumeEmulacao.entrar({perguntar:false})');await ate(dentro);assert.equal(await js("document.querySelectorAll('#grid .media-card').length"),0);await js('void lumeEmulacao.sair({perguntar:false})');await ate(de_fora);assert.equal(await js("document.querySelector('#searchInput').value"),'a');assert.ok(y>0&&Math.abs(await js('scrollY')-y)<4,'rolagem '+y+' -> '+await js('scrollY'));await buscaLoja('')});
    await T('Dez entradas e saídas sem crescer ouvintes, consultas nem memória',async()=>{
      for(let i=0;i<10;i++){await js('void lumeEmulacao.entrar({perguntar:false})');await ate(dentro);if(i===0||i===9)M.dentro.push(await mede());await js('void lumeEmulacao.sair({perguntar:false})');await ate(de_fora);M.saidas_ms.push(await js('lumeEmulacao.tempoDeSaida'));if(i===0||i===9)M.depois.push(await mede())}
      const [a,b]=M.depois;assert.ok(b.ouvintes<=a.ouvintes*1.05+10,'ouvintes '+a.ouvintes+' -> '+b.ouvintes);assert.ok(b.nos<=a.nos*1.1+200,'nós '+a.nos+' -> '+b.nos);assert.ok(b.memoria_js_mb<=a.memoria_js_mb*1.15+3,'memória '+a.memoria_js_mb+' -> '+b.memoria_js_mb);assert.equal(b.consultas_ligadas,a.consultas_ligadas);assert.equal(M.dentro[1].consultas_ligadas,0);
    });
    console.log(JSON.stringify(M,null,1));
  });
};

exports.fotos=async t=>{
  const {js,G,dorme,p,saida}=t;
  await G('telas','Fotos das telas',async()=>{
    for(const tema of ['escuro','claro']){
      await js(`lumeTema.muda('${tema}')`);
      for(const v of ['jogos','tudo','loja','downloads','comunidade','configuracoes','aparelhos','ftp','remoteplay','bartop','admin']){await js(`void lumeNav.show('${v}')`);await dorme(800);await p.foto(path.join(saida,'telas',tema+'-'+v+'.png'))}
      await js('lumeEmulacao.entrar({perguntar:false})');await dorme(900);await p.foto(path.join(saida,'telas',tema+'-emuladores.png'));await js('lumeEmulacao.sair({perguntar:false})');
    }
  });
};

exports.reabrir=async t=>{
  const {js,ate,clica,T,G,A,tem,igual,aba,botaoDl,dorme}=t,copia=path.join(A.baixados,'grande.pkg'),pronto=()=>ate("document.readyState==='complete'&&Boolean(window.lumeAdminUi)&&!document.body.classList.contains('gate-on')&&state.items.length>1000",45000,'abrir de novo');
  await G('reabrir','Fechar e abrir o Lume',async()=>{
    await T('Conta, tema, favoritos e pasta dos downloads continuam',async()=>{await js("lumeTema.muda('claro')");const f=await js('lumeFavorites.records.size'),d=await js("preferences.downloadDirectory||''");await dorme(1500);await A.fechaApp();t.p=await A.abre();await pronto();assert.ok(await js("document.documentElement.classList.contains('claro')"),'tema');assert.equal(await js('lumeFavorites.records.size'),f);assert.equal(await js("preferences.downloadDirectory||''"),d);await js("lumeTema.muda('escuro')")},'Ajustes');
    await T('Download interrompido ao fechar continua de onde parou',async()=>{
      fs.rmSync(copia,{force:true});await js('lumeAbertura.pular()');await js("void (()=>{const i=state.items.find(i=>i.id==='real::grande');downloadDesktop(i,i.files[0])})()");await tem(()=>fs.existsSync(copia+'.part')&&fs.statSync(copia+'.part').size>2e6,20000,'começar');A.pedidos.length=0;await A.fechaApp();t.p=await A.abre();await pronto();await js('lumeAbertura.pular()');await aba('downloads');await dorme(1500);
      if(/Continuar|Tentar/.test(await js(`${botaoDl('AA Jogo Grande','alterna')}?.textContent||''`)))await clica(botaoDl('AA Jogo Grande','alterna'));await tem(()=>igual(copia,A.ARQ['grande.pkg']),40000,'terminar');assert.ok(A.pedidos.some(([,r])=>/bytes=[1-9]/.test(r)),'começou do zero');
    },'Downloads, Em andamento');
  });
};
