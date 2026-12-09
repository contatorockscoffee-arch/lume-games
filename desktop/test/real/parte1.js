// Conta, cabeçalho, Ajustes, Loja, Downloads e Jogos.
const fs=require('fs'),path=require('path'),assert=require('assert');
exports.conta=async t=>{
  const {js,ate,clica,tecla,T,G,vis,escreve,aba,A,responde,simSePerguntar,dorme}=t;
  await G('2.1','Tela de entrada, ao abrir sem conta',async()=>{
    await T('Abertura: qualquer tecla pula, com a tela já pronta atrás',async()=>{await tecla('Enter');await ate("!document.querySelector('#abertura')?.checkVisibility({opacityProperty:true})",3500)});
    await T('Abre sozinha sem conta e trava o resto',async()=>{await ate(vis('#gateForm'),15000);assert.ok(await js("document.body.classList.contains('gate-on')&&document.querySelector('.topbar').inert"))});
    await T('Entrar com senha errada mostra o motivo',async()=>{await escreve('#gateEmail','dono@teste.invalid');await escreve('#gatePassword','senha-errada-1');await clica('#gateSubmit');await ate("document.querySelector('#gateMessage').textContent.length>5&&!document.querySelector('#gateSubmit').disabled")});
    await T('Criar conta: senhas diferentes são recusadas, iguais entram',async()=>{
      await clica('[data-gate-tab="register"]');await escreve('#gateEmail','nova@teste.invalid');await escreve('#gatePassword',A.SENHA);await escreve('#gatePassword2','outra-senha-9');await clica('#gateSubmit');await dorme(500);
      assert.ok(await js("document.body.classList.contains('gate-on')&&document.querySelector('#gateMessage').textContent.length>5"));
      await escreve('#gatePassword2',A.SENHA);await clica('#gateSubmit');await ate("!document.body.classList.contains('gate-on')",10000);
    });
    await T('Sair da conta volta para a entrada',async()=>{await dorme(800);await js("document.querySelector('#profileDialog').close()");await aba('configuracoes');await clica('[data-linha="conta"]');await clica('#accountLogout');await simSePerguntar();await ate("document.body.classList.contains('gate-on')",8000)},'Ajustes, Conta Lume');
    await T('Entrar com a conta certa abre o app',async()=>{await clica('[data-gate-tab="login"]');await escreve('#gateEmail','dono@teste.invalid');await escreve('#gatePassword',A.SENHA);await tecla('Enter');await ate("!document.body.classList.contains('gate-on')",10000)});
  });
  if(await js("document.body.classList.contains('gate-on')"))await js(`desktop.cloudLogin({email:'dono@teste.invalid',password:${t.J(A.SENHA)}})`);
  await ate("document.body.classList.contains('owner-on')",15000,'modo dono');await ate('state.items.length>1000',20000,'catálogo inventado');await t.limpa();
};

exports.cabecalho=async t=>{
  const {js,ate,clica,tecla,T,G,vis,aba,fora}=t;
  await G('2.2','Cabeçalho',async()=>{
    for(const v of ['jogos','loja','downloads','comunidade','configuracoes','admin'])await T('Aba '+v+' abre com o mouse',()=>aba(v));
    await T('A marca leva para Jogos',async()=>{await clica('.brand');await ate("lumeNav.current==='jogos'")});
    await T('Ctrl+Tab e Ctrl+Shift+Tab trocam de aba',async()=>{await tecla('Tab',2);await ate("lumeNav.current==='loja'");await tecla('Tab',10);await ate("lumeNav.current==='jogos'")});
    await T('Buscar (lupa e Ctrl+F) põe o cursor na busca',async()=>{await aba('loja');await clica('#searchToggle');await ate("document.activeElement.id==='searchInput'");await js('document.activeElement.blur()');await tecla('f',2);await ate("document.activeElement.id==='searchInput'")});
    await T('Aparelhos mostra FTP, Conectar PS4 e Conectar Bartop',async()=>{await clica('#openAparelhos');await ate("lumeNav.current==='aparelhos'");for(const s of ['#openFtp','#openChiaki','#openBartop'])assert.ok(await js(vis(s)),s)});
    await T('O avatar abre o perfil e Esc fecha',async()=>{await clica('#accountChip');await ate("document.querySelector('#profileDialog').open");await tecla('Escape');await ate("!document.querySelector('#profileDialog').open")});
    fora('Aviso de atualização pronta e Reiniciar e atualizar','precisa de um aviso assinado com a chave de publicação, que o teste não pode usar; o aspecto foi conferido nas telas simuladas');
  });
};

exports.ajustes=async t=>{
  const {js,ate,clica,tecla,T,G,vis,texto,escreve,escolhe,aba,A,J,tem,aberto,fora,dorme,saida}=t;
  const lista=async()=>{await aba('configuracoes');if(await js(vis('#settingsVoltar')))await clica('#settingsVoltar');await dorme(80)},abre=async l=>{await lista();await clica(`[data-linha="${l}"]`);await dorme(150)};
  await G('2.15','Ajustes',async()=>{
    await T('Tema troca entre Escuro, Claro e Automático',async()=>{
      await lista();const v=new Set();for(let i=0;i<3;i++){await clica('[data-linha="tema"]');v.add(await texto('[data-linha="tema"] span'))}assert.equal(v.size,3,[...v].join());
      const ate_=async re=>{for(let i=0;i<4&&!re.test(await texto('[data-linha="tema"] span'));i++)await clica('[data-linha="tema"]')};
      await ate_(/Claro/);assert.ok(await js("document.documentElement.classList.contains('claro')"));await ate_(/Escuro/);assert.ok(!await js("document.documentElement.classList.contains('claro')"));
    },'Ajustes, Tema');
    await T('Som do menu: volume, Mudo, e os sons carregam no app',async()=>{await abre('som');const v=await js('lumeSom.ajuste.volume');await clica('#somMudo');assert.ok(await js('lumeSom.ajuste.mudo'));await clica('#somMudo');assert.ok(!await js('lumeSom.ajuste.mudo'));await js("document.querySelector('#somVolume').focus()");await tecla('ArrowRight');assert.equal(await js('lumeSom.ajuste.volume'),v+1);await ate('lumeSom.pronto',6000,'sons carregados')},'Ajustes, Som do menu');
    await T('Fundo animado liga e desliga',async()=>{await lista();const a=await js('lumeFundo.ligado');await clica('[data-linha="fundo"]');assert.notEqual(await js('lumeFundo.ligado'),a);await clica('[data-linha="fundo"]');assert.equal(await js('lumeFundo.ligado'),a)},'Ajustes, Fundo animado');
    const naPasta=n=>`document.querySelector('#downloadFolderPath').textContent.endsWith(${J(n)})`;
    await T('Pasta dos downloads: escolher e voltar ao padrão',async()=>{await abre('downloads');await A.ctl('/caixa',A.pc);await clica('#chooseDownloadFolder');await ate(naPasta('pc'));await clica('#clearDownloadFolder');await ate('!'+naPasta('pc'));await A.ctl('/caixa',A.baixados);await clica('#chooseDownloadFolder');await ate(naPasta('baixados'))},'Ajustes, Downloads');
    await T('Extrair sozinho: a escolha continua depois de recarregar (defeito antigo)',async()=>{
      await abre('downloads');const a=await js("document.querySelector('#autoExtract').checked");await clica('#autoExtract');await dorme(300);await js('void setTimeout(()=>location.reload(),50)');await dorme(1500);
      await ate("Boolean(window.lumeAdminUi)&&!document.body.classList.contains('gate-on')&&state.items.length>1000",30000);await js('lumeAbertura.pular()');await dorme(600);assert.equal(await js("document.querySelector('#autoExtract').checked"),!a);await abre('downloads');if(!await js("document.querySelector('#autoExtract').checked"))await clica('#autoExtract');
    },'Ajustes, Downloads');
    await T('Chave do TheGamesDB é guardada (defeito antigo)',async()=>{await ate("document.body.classList.contains('owner-on')",9000);await abre('capas');await escreve('#gamesKey','chave-inventada');await tecla('Tab');await dorme(300);assert.ok((await js('JSON.stringify(Object.values(localStorage))')).includes('chave-inventada'))},'Ajustes, Catálogo e capas');
    await T('Exportar catálogo grava o arquivo',async()=>{await abre('capas');const f=path.join(saida,'mundo','exportado.json');await A.ctl('/caixa',f);await clica('#exportCatalog');await tem(()=>fs.existsSync(f)&&fs.statSync(f).size>1000,8000,'arquivo exportado');JSON.parse(fs.readFileSync(f))},'Ajustes, Catálogo e capas');
    await T('Conta: e-mail e aparelhos conectados',async()=>{await abre('conta');assert.equal(await texto('#accountEmail'),'dono@teste.invalid');await clica('#accountRefreshDevices');await ate("document.querySelectorAll('#accountDevices li').length>0")},'Ajustes, Conta Lume');
    await T('Ligar um aparelho por código e desconectar',async()=>{
      const c=await A.api('POST','/device/start','',{name:'PS4 inventado'}),cod=c.code;assert.ok(cod,'o servidor não deu código');
      await abre('conta');await escreve('#cloudCode',String(cod));await clica('#cloudApproveForm button');const id=c.pollId;
      await tem(async()=>(await A.api('GET','/device/poll?id='+encodeURIComponent(id),'')).token,9000,'o aparelho receber a conta');await clica('#accountRefreshDevices');await ate("/PS4 inventado/.test(document.querySelector('#accountDevices').textContent)",8000);
      await clica("(()=>[...document.querySelectorAll('#accountDevices li')].find(l=>/PS4 inventado/.test(l.textContent)).querySelector('[data-revoke]'))()");await t.simSePerguntar();await ate("!/PS4 inventado/.test(document.querySelector('#accountDevices').textContent)",8000);
    },'Ajustes, Conta Lume');
    await T('Procurar atualizações agora responde',async()=>{await abre('atualizacoes');await clica('#updateCheckNow');await ate("!document.querySelector('#updateCheckNow').disabled&&!/sozinho ao abrir/.test(document.querySelector('#updateStatus').textContent)",12000);assert.match(await texto('#updateCurrent'),/\d+\.\d+/)},'Ajustes, Atualizações');
    await T('Emuladores: jogar com, botões, imagem e pasta',async()=>{
      await abre('emuladores');await clica('[data-emuset-ctl="teclado"]');await ate("document.querySelector('[data-emuset-ctl=\"teclado\"]').getAttribute('aria-pressed')==='true'");await clica('[data-emuset-ctl="auto"]');
      const le=()=>js('desktop.retroButtonsGet().then(JSON.stringify)'),a=await le();await clica('[data-btn-act="swap"]');await dorme(400);const b=await le();assert.notEqual(b,a);await clica('[data-btn-act="reset"]');await dorme(400);assert.notEqual(await le(),b);
      await clica('#emuSetCores summary');await dorme(150);await escolhe('[data-emuset-scale="nes"]','2');await tem(async()=>(await js('desktop.retroVideoGet()')).nes.scale===2,4000,'imagem guardada');await escolhe('[data-emuset-scale="nes"]','0');await dorme(300);
      await A.ctl('/abertos');await clica('[data-emuset="open-root"]');await aberto('pasta',/roms/);
    },'Ajustes, Emuladores');
    await T('Internet Archive mostra a situação e Sair funciona',async()=>{await abre('archive');await ate("document.querySelector('#archiveAuthStatus').textContent.length>3");await clica('#archiveLogout');await dorme(500);assert.ok((await texto('#archiveAuthStatus')).length>3)},'Ajustes, Internet Archive');
    fora('Login no Internet Archive','abre o site deles e pede uma conta de verdade','Ajustes, Internet Archive');
    await T('Esc volta do quadro para a lista',async()=>{await abre('controles');await tecla('Escape');await ate(vis('#settingsLinhas'))});
  });
};

exports.loja=async t=>{
  const {js,ate,clica,tecla,T,G,vis,texto,escreve,buscaLoja,abreItem,pergunta,A,aberto,dorme,p}=t,n=()=>js("document.querySelectorAll('#grid .media-card').length"),primeiro=()=>js("document.querySelector('#grid .media-card').dataset.id");
  await G('2.3','Loja',async()=>{
    await T('Busca acha pelo nome e limpa',async()=>{await buscaLoja('AA Jogo');assert.equal(await n(),5);await buscaLoja('');assert.ok(await n()>5)});
    await T('Loja PKG, Compactados e ROMs separam os itens',async()=>{const v=[];for(const s of ['pkg','compactados','roms']){await clica(`[data-loja-store="${s}"]`);await dorme(300);v.push(await texto('#itemCount'))}assert.equal(new Set(v).size,3,v.join(' / '))});
    await T('Filtro por console',async()=>{const a=await texto('#itemCount');await clica("(()=>document.querySelectorAll('#lojaConsoles [data-loja-console]')[2])()");await dorme(300);assert.notEqual(await texto('#itemCount'),a);await clica("(()=>document.querySelectorAll('#lojaConsoles [data-loja-console]')[0])()");await dorme(200)});
    await T('Páginas: Próxima e Anterior',async()=>{await js('scrollTo(0,0)');await dorme(200);const a=await primeiro(),rot=await texto('#catalogPageLabel');await js('scrollTo(0,1e7)');await dorme(500);await clica('#catalogNext');await dorme(500);assert.notEqual(await texto('#catalogPageLabel'),rot);await js('scrollTo(0,1e7)');await dorme(500);await clica('#catalogPrevious');await dorme(500);await js('scrollTo(0,0)');await dorme(400);assert.equal(await primeiro(),a)});
    await T('Letras: o clique pula para a letra e Page Down também',async()=>{const a=await js("[scrollY,document.querySelector('#catalogPageLabel').textContent].join()");await clica("(()=>[...document.querySelectorAll('#letterRail button.on')].pop())()");await dorme(900);assert.notEqual(await js("[scrollY,document.querySelector('#catalogPageLabel').textContent].join()"),a);await buscaLoja('');await js('document.activeElement.blur()');const b=await js('scrollY');await tecla('PageDown');await dorme(900);assert.notEqual(await js('scrollY'),b)});
    await T('Filtros: ordem, só favoritos, tamanho das capas, limpar',async()=>{
      await js('scrollTo(0,0)');await dorme(300);await clica('[data-loja-store="pkg"]');await dorme(200);await clica('#lojaFiltros');await ate("document.querySelector('#filtrosDialog').open");await dorme(400);assert.equal(await js("document.querySelectorAll('#lojaOrdem button').length"),5);const a=await primeiro();await clica("(()=>document.querySelectorAll('#lojaOrdem button')[1])()");await dorme(300);assert.notEqual(await primeiro(),a);
      await js("document.querySelector('#cardSize').focus()");const w=await js("document.querySelector('#cardSize').value");await tecla('ArrowRight');assert.notEqual(await js("document.querySelector('#cardSize').value"),w);await tecla('ArrowLeft');
      await clica('#lojaSoFavoritos');await dorme(300);assert.equal(await n(),0);await clica('#lojaLimparFiltros');await dorme(300);assert.ok(await n()>0);await clica('#lojaVerJogos');await ate("!document.querySelector('#filtrosDialog').open");
    },'Loja, Filtros');
    await T('Favoritar pela estrela da capa',async()=>{await buscaLoja('AA Jogo Pequeno');const a=await js('lumeFavorites.records.size'),c=await js("(()=>{const r=document.querySelector('#grid .media-card').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");await p.chama('Input.dispatchMouseEvent',{type:'mouseMoved',...c});await dorme(250);await clica('#grid .favorite-toggle');await ate(`lumeFavorites.records.size===${a+1}`)},'Loja, estrela na capa');
    await T('Botão direito abre as opções do jogo',async()=>{const c=await js("(()=>{const r=document.querySelector('#grid .media-card').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");for(const type of ['mousePressed','mouseReleased'])await p.chama('Input.dispatchMouseEvent',{type,...c,button:'right',clickCount:1});await pergunta('Cancelar')},'Loja, botão direito ou Triângulo');
    await T('Detalhes: ficha; Remover pergunta e Cancelar não tira',async()=>{await abreItem('AA Jogo Pequeno');assert.match(await texto('#detailsContent'),/CUSA98002/);await clica('#detailsContent [data-remove]');await pergunta('Cancelar');assert.ok(await js("state.items.some(i=>i.id==='real::pequeno')"));await js("document.querySelector('#detailsDialog').close()")},'Loja, detalhes do jogo');
    await T('Visualizar original abre o navegador',async()=>{await abreItem('AA Jogo Pequeno');assert.ok(await js(vis('#detailsContent [data-original]')),'sem o botão');await A.ctl('/abertos');await clica('#detailsContent [data-original]');await aberto('site',/https/);await js("document.querySelector('#detailsDialog').close()")},'Loja, detalhes do jogo');
  });
};

exports.downloads=async t=>{
  const {js,ate,clica,T,G,aba,A,J,tem,aberto,fora,igual,linha,botaoDl,pct,buscaLoja,abreItem,texto,dorme,simSePerguntar}=t,copia=n=>path.join(A.baixados,n);
  const acha=re=>fs.readdirSync(A.baixados,{recursive:true}).map(String).filter(f=>re.test(f)).map(f=>path.join(A.baixados,f));
  const secao=s=>js(`(()=>{lumeShell.setSection('${s}');return true})()`);
  const baixa=async(n,s='pkg:jogos')=>{await aba('loja');await secao(s);await abreItem(n);await clica('#detailsContent [data-primary-download]');await dorme(350);await js("document.querySelector('#detailsDialog').close()")};
  const parte=async q=>{await aba('downloads');await clica(`[data-download-tab="${q}"]`);await dorme(150)};
  await G('2.7','Downloads',async()=>{
    if(!/baixados/.test(await js("preferences.downloadDirectory||''"))){await aba('configuracoes');await clica('[data-linha="downloads"]');await A.ctl('/caixa',A.baixados);await clica('#chooseDownloadFolder');await dorme(400)}
    await T('Baixar no PC por link: o arquivo chega igual',async()=>{await baixa('AA Jogo Pequeno');await tem(()=>igual(copia('pequeno.pkg'),A.ARQ['pequeno.pkg']),15000,'arquivo no PC')},'Loja, detalhes, Baixar no PC');
    await T('Baixados: abre a pasta e Ver na Loja',async()=>{await parte('library');await ate(`Boolean(${linha('AA Jogo Pequeno','#downloadLibrary')})`);await A.ctl('/abertos');await clica(botaoDl('AA Jogo Pequeno','abre','#downloadLibrary'));await aberto('mostra',/pequeno\.pkg/);await clica(botaoDl('AA Jogo Pequeno','loja','#downloadLibrary'));await ate("document.querySelector('#detailsDialog').open");await js("document.querySelector('#detailsDialog').close()")},'Downloads, Baixados');
    await T('Histórico mostra o que terminou',async()=>{await parte('history');await ate(`Boolean(${linha('AA Jogo Pequeno','#downloadHistory')})`)},'Downloads, Histórico');
    await T('Andamento: a barra anda, com velocidade, sem refazer a linha',async()=>{await baixa('AA Jogo Grande');await parte('progress');await ate(`Boolean(${linha('AA Jogo Grande')})`);await js(`window.__li=${linha('AA Jogo Grande')};0`);const a=await pct('AA Jogo Grande');await tem(async()=>await pct('AA Jogo Grande')>a+5,12000,'a barra andar');assert.ok(await js(`window.__li===${linha('AA Jogo Grande')}`),'a linha foi refeita');assert.match(await js('window.__li.textContent'),/\/s/)},'Downloads, Em andamento');
    await T('Pausar para de baixar, guarda o pedaço e o foco fica no botão',async()=>{await clica(botaoDl('AA Jogo Grande','alterna'));await ate(`/Continuar/.test(${botaoDl('AA Jogo Grande','alterna')}.textContent)`);await dorme(300);const n=fs.statSync(copia('grande.pkg.part')).size;await dorme(900);assert.equal(fs.statSync(copia('grande.pkg.part')).size,n);assert.ok(await js(`document.activeElement===${botaoDl('AA Jogo Grande','alterna')}`),'o foco saiu')},'Downloads, Em andamento');
    await T('Continuar retoma do ponto e termina igual',async()=>{await clica(botaoDl('AA Jogo Grande','alterna'));await tem(()=>igual(copia('grande.pkg'),A.ARQ['grande.pkg']),45000,'arquivo inteiro');assert.ok(A.pedidos.some(([n,r])=>n==='grande.pkg'&&/bytes=[1-9]/.test(r)),'começou do zero')},'Downloads, Em andamento');
    await T('Cancelar tira da lista e apaga o pedaço',async()=>{fs.rmSync(copia('grande.pkg'),{force:true});await baixa('AA Jogo Grande');await parte('progress');await tem(async()=>await pct('AA Jogo Grande')>4,15000,'começar');await clica(botaoDl('AA Jogo Grande','cancela'));await simSePerguntar();await tem(()=>!acha(/grande.*\.part$/).length,8000,'apagar o pedaço');await ate(`!${linha('AA Jogo Grande')}`)},'Downloads, Em andamento');
    await T('Link que sumiu: diz o que houve e o que fazer',async()=>{await baixa('AA Jogo Sumido');await parte('progress');await ate(`${linha('AA Jogo Sumido')}?.dataset.estado==='erro'`,30000);assert.match(await js(`${linha('AA Jogo Sumido')}.querySelector('.dl-texto').textContent`),/Loja/);await clica(botaoDl('AA Jogo Sumido','cancela'));await ate(`!${linha('AA Jogo Sumido')}`)},'Downloads, Em andamento');
    await T('Selecionar vários e baixar de uma vez',async()=>{
      for(const f of ['pequeno.pkg','pequeno2.pkg'])fs.rmSync(copia(f),{force:true});await aba('loja');await secao('pkg:jogos');await buscaLoja('AA Jogo');await clica('#lojaFiltros');await dorme(400);await clica('#selecionarVarios');await clica('#lojaVerJogos');await dorme(400);
      for(const id of ['real::pequeno','real::pequeno2'])await clica(`#grid .media-card[data-id="${id}"]`);assert.match(await texto('#queueSelected'),/2/);await clica('#queueSelected');await simSePerguntar();await tem(()=>igual(copia('pequeno2.pkg'),A.ARQ['pequeno2.pkg'])&&igual(copia('pequeno.pkg'),A.ARQ['pequeno.pkg']),20000,'os dois arquivos');
    },'Loja, Filtros, Selecionar vários');
    await js('lumeQueueSelection.ligada&&lumeQueueSelection.liga(false)');
    await T('Compactado: baixa e extrai sozinho',async()=>{await A.ctl('/caixa',A.baixados);await baixa('AA Pacote','compactados:jogos');await tem(()=>acha(/jogo\.bin$/).length,25000,'arquivo extraído')},'Loja, Compactados');
    await T('ROM baixada vai para o PC',async()=>{await baixa('AA Rom Baixada','roms');await tem(()=>acha(/jogo-baixado\.nes$/).some(f=>igual(f,A.ARQ['jogo-baixado.nes'])),15000,'a ROM')},'Loja, ROMs');
    if(A.magnet)await T('Torrent: baixa de um computador ao lado e termina igual',async()=>{await baixa('AA Jogo Torrent');await parte('progress');await tem(()=>acha(/torrent-teste\.pkg$/).some(f=>igual(f,A.conteudo)),60000,'torrent inteiro');await ate(`[...document.querySelectorAll('#downloadsAndamento .dl')].some(l=>/orrent/.test(l.textContent)&&/Tirar da lista/.test(l.textContent))`,15000);await clica("(()=>[...document.querySelectorAll('#downloadsAndamento .dl')].find(l=>/orrent/.test(l.textContent)).querySelector('[data-lugar=\"cancela\"]'))()");await simSePerguntar();await ate("![...document.querySelectorAll('#downloadsAndamento .dl')].some(l=>/orrent/.test(l.textContent))",9000)},'Downloads, Em andamento');
    else fora('Torrent de ponta a ponta','o torrent local não subiu');
    await T('Arquivo apagado do PC aparece como faltando e baixa de novo',async()=>{fs.rmSync(copia('pequeno2.pkg'),{force:true});await aba('jogos');await parte('library');await ate(`${linha('AA Jogo Segundo','#downloadLibrary')}?.dataset.estado==='erro'`,9000);await clica(botaoDl('AA Jogo Segundo','refaz','#downloadLibrary'));await tem(()=>igual(copia('pequeno2.pkg'),A.ARQ['pequeno2.pkg']),15000,'baixar de novo')},'Downloads, Baixados');
    await T('Histórico: limpar',async()=>{await parte('history');await clica('#downloadHistoryClear');await simSePerguntar();await ate("document.querySelectorAll('#downloadHistory .dl').length===0")},'Downloads, Histórico');
  });
};

exports.jogos=async t=>{
  const {js,ate,clica,tecla,T,G,vis,texto,escreve,escolhe,aba,A,J,aberto,dorme}=t;
  await G('2.5','Jogos',async()=>{
    await aba('jogos');await ate('Boolean(lumeJogos.atual)',15000,'jogos na estante');
    await T('Estante: setas andam, Favoritar e Detalhes',async()=>{await js("document.querySelector('#estante').focus()");const a=await texto('#estanteNome');await tecla('ArrowRight');await dorme(500);if(await texto('#estanteNome')===a)await tecla('ArrowLeft');await ate(`document.querySelector('#estanteNome').textContent!==${J(a)}`);const n=await js('lumeFavorites.records.size');await clica('#estanteFavorito');await ate(`lumeFavorites.records.size!==${n}`);await clica('#estanteDetalhes');await ate("Boolean(document.querySelector('dialog[open]'))");await tecla('Escape')},'Jogos, Estante');
    for(const v of ['tudo','roms'])await T((v==='tudo'?'Todos':'ROMs')+': mostra, busca e ordena',async()=>{await clica(`#jogosNav [data-view="${v}"]`);await ate(`lumeNav.current===${J(v)}&&document.querySelectorAll('#contentGrid .media-card').length>1`);await dorme(200);const a=await js("document.querySelector('#contentGrid .media-card').textContent");await escolhe('#contentSort','za');await dorme(250);assert.notEqual(await js("document.querySelector('#contentGrid .media-card').textContent"),a);await escreve('#contentSearch','zzzz');await dorme(300);assert.ok(await js(vis('#contentNada')));await escreve('#contentSearch','');await escolhe('#contentSort','az')},'Jogos, '+(v==='tudo'?'Todos':'ROMs'));
    await T('Games: mostra o que foi baixado; Abrir pasta',async()=>{await clica('#jogosNav [data-view="games"]');await ate("document.querySelectorAll('#contentGrid .hb-card').length>0",8000,'itens baixados (depende do grupo Downloads)');await clica('#contentGrid .hb-card');await ate("document.querySelector('#retroDialog').open");await A.ctl('/abertos');await clica('#retroDetails [data-folder]');await aberto('mostra',/baixados/);await tecla('Escape')},'Jogos, Games');
    await T('ROM: ficha e Abrir pasta',async()=>{await clica('#jogosNav [data-view="roms"]');await ate("document.querySelectorAll('#contentGrid .retro-card').length>1");await clica('#contentGrid .retro-card');await ate("document.querySelector('#retroDialog').open");await A.ctl('/abertos');await clica('#retroDetails [data-folder]');await aberto('mostra',/roms/);await tecla('Escape')},'Jogos, ROMs');
    await T('Favoritos: total e tirar pela estrela',async()=>{await js("(()=>{for(const g of lumeRetroUi.library.games.slice(0,2)){const r=lumeFavorites.retroRecord(g);if(!lumeFavorites.isFavorite(r.key))lumeFavorites.toggle(r)}})()");await clica('#openFavorites');await ate("document.querySelectorAll('#favoritesGroups .favorite-toggle').length>=2");const n=await js('lumeFavorites.records.size');await clica('#favoritesGroups .favorite-toggle');await ate(`lumeFavorites.records.size===${n-1}`)},'Jogos, Favoritos');
  });
};
