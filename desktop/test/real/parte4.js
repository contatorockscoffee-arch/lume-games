// O resto do inventário: opções de download do mesmo jogo, emulador de PC, fila do FTP, ações em massa, capas escolhidas e Big Picture sozinho.
const fs=require('fs'),path=require('path'),assert=require('assert');
exports.resto=async t=>{
  const {js,ate,clica,tecla,T,G,vis,texto,escolhe,escreve,aba,A,J,tem,igual,fora,pergunta,abreItem,linha,botaoDl,dorme,saida,simSePerguntar}=t;
  const fechaDetalhes=()=>js("document.querySelector('#detailsDialog').close()");
  await G('2.4','Loja, detalhes do jogo',async()=>{
    await js("(()=>{lumeShell.setSection('pkg:jogos')})()");
    await T('Mesmo jogo em um card só, com as opções de download separadas',async()=>{await abreItem('AB Jogo Duplo');assert.equal(await js("document.querySelectorAll('#grid .media-card').length"),1);assert.equal(await js("document.querySelectorAll('#detailsContent .grupo-opcao').length"),2)});
    await T('Baixar só a atualização pela opção dela',async()=>{await clica("(()=>[...document.querySelectorAll('#detailsContent .grupo-opcao')].find(r=>r.dataset.tipo==='patch').querySelector('.download-mini'))()");await simSePerguntar();await tem(()=>igual(path.join(A.baixados,'duplo-patch.pkg'),A.ARQ['duplo-patch.pkg']),15000,'atualização no PC');assert.ok(!fs.existsSync(path.join(A.baixados,'duplo.pkg')),'baixou o jogo também')});
    await T('Baixar pela lista de arquivos',async()=>{await js("document.querySelector('#detailsDialog').open&&document.querySelector('#detailsDialog').close()");await abreItem('AB Jogo Duplo');await clica('#detailsContent .files-list .download-mini');await simSePerguntar();await tem(()=>igual(path.join(A.baixados,'duplo.pkg'),A.ARQ['duplo.pkg']),15000,'jogo no PC')});
    await T('"Enviar ao PS4" continua fora do painel, como antes',async()=>{await abreItem('AB Jogo Duplo');assert.ok(!await js("[...document.querySelectorAll('#detailsContent :is(.send-mini,[data-primary-send])')].some(b=>b.checkVisibility())"));await fechaDetalhes()});
    await T('Remover um item tira da Loja',async()=>{await abreItem('AB Jogo Duplo');const n=await js('state.items.length');await clica('#detailsContent [data-remove]');await pergunta('Remover');await ate(`state.items.length<${n}`)});
    await t.buscaLoja('');
  });
  await G('2.8','Emuladores, console',async()=>{
    await js('lumeEmulacao.entrar({perguntar:false})');
    await T('Emulador de PC: Jogar abre o programa escolhido com o jogo',async()=>{const f=path.join(A.roms,'ps2','Torre Sem Fim.iso.aberto');fs.rmSync(f,{force:true});await clica('.console-card[data-console="ps2"]');await ate("document.querySelectorAll('#retroGrid .retro-card').length===1");await clica('#retroGrid .retro-card');await ate("document.querySelector('#retroDialog').open");await clica('#retroDetails [data-play]');await tem(()=>fs.existsSync(f),15000,'o programa receber o jogo')});
    await js("document.querySelector('#retroDialog').close()");
    await T('Escolher outro programa e voltar ao padrão',async()=>{await A.ctl('/caixa',path.join(A.pasta,'outro-emulador.exe'));await clica('#emuConsoleNote [data-emu-pick]');await ate("lumeRetroUi.library.consoles.find(c=>c.id==='ps2').emulator.exe.endsWith('outro-emulador.exe')",8000);await clica('#emuConsoleNote [data-emu-clear]');await simSePerguntar();await ate("!lumeRetroUi.library.consoles.find(c=>c.id==='ps2').emulator.exe.endsWith('outro-emulador.exe')",8000)});
    await js('lumeEmulacao.sair({perguntar:false})');
  });
  await G('2.10','Comunidade',async()=>{
    const apelido=`[...document.querySelectorAll('#communityUsers [data-user]')]`;
    await T('Clicar numa pessoa da lista abre a conversa privada',async()=>{await aba('comunidade');await ate(apelido+'.length>=2',12000);await clica(`(()=>${apelido}.find(b=>/Ana/.test(b.textContent)))()`);await ate(vis('#chatPanel'));assert.match(await js("document.querySelector('#chatPanel').textContent"),/Ana/);await clica('#chatBack')});
    await T('Tocar na reação de novo tira a reação',async()=>{if(!await js("Boolean(document.querySelector('#roomMessages .react-chip'))"))throw new Error('sem reação (depende do grupo Comunidade)');const n=await js("document.querySelectorAll('#roomMessages .react-chip').length");await clica('#roomMessages .react-chip');await ate(`document.querySelectorAll('#roomMessages .react-chip').length<${n}`,8000)});
    await T('Copiar o ID da conta, no perfil',async()=>{await clica('#communityProfile');await ate("document.querySelector('#profileAccountId').textContent.length>4");await A.ctl('/frente');await clica('#profileCopyId');await ate("/copiado/i.test(document.querySelector('#toast').textContent)",5000);await js("document.querySelector('#profileDialog').close()")},'Avatar, no alto à direita');
  });
  await G('2.12','Downloads, Em andamento',async()=>{
    await T('Cancelar tudo do FTP para os envios',async()=>{
      await js("void lumeNav.show('ftp')");if(await js("document.querySelector('#ftpmStatus').dataset.state!=='ok'")){await escreve('#ftpmHost','127.0.0.1');await escreve('#ftpmPort',String(A.ftp.port));await clica('#ftpmConnect');await ate("document.querySelector('#ftpmStatus').dataset.state==='ok'",12000)}
      fs.writeFileSync(path.join(A.pc,'gigante.pkg'),Buffer.alloc(400*1048576));await js(`lumeFtpPage.list('local',${J(A.pc)}).then(()=>1)`);await clica("(()=>[...document.querySelectorAll('#ftpLocalTable .ftp-row[data-i]')].find(r=>r.querySelector('.name').textContent==='gigante.pkg'))()");await clica('[data-do="upload"]');
      await aba('downloads');await clica('[data-download-tab="progress"]');await ate(vis('#downloadsCancelarFtp'),6000,'botão Cancelar tudo');await clica('#downloadsCancelarFtp');await simSePerguntar();await ate("!document.querySelector('#downloadsCancelarFtp').checkVisibility()",9000);
      const c=path.join(A.ps4,'data','pkg','gigante.pkg');assert.ok(!fs.existsSync(c)||fs.statSync(c).size<400*1048576,'enviou inteiro');
    });
  });
  await G('2.16','Administração',async()=>{
    await aba('admin');await ate("Boolean(document.querySelector('#admBusca'))&&Boolean(lumeAdminUi.rascunho)",12000);
    const menu=async(n,b)=>{await js("for(const d of document.querySelectorAll('.adm-menu'))d.open=false");await js('scrollTo(0,0)');await clica(`(()=>document.querySelectorAll('.adm-menu summary')[${n}])()`);await dorme(200);await clica(b)},linhas=()=>js("document.querySelectorAll('#admLista .adm-row').length");
    await T('Trazer a Loja atual para o rascunho',async()=>{const n=await js('lumeAdminUi.rascunho.itens.length');await menu(0,'#admTrazerLoja');await simSePerguntar();await ate(`lumeAdminUi.rascunho.itens.length>${n}+1000`,20000)},'Administração, Planilha');
    await T('Mudar o tipo de vários de uma vez',async()=>{if(await js(vis('#admGrupoSair')))await clica('#admGrupoSair');await escreve('#admBusca','AA Jogo');await ate("document.querySelectorAll('#admLista .adm-row').length===5",8000);await clica('#admTodos');await escolhe('#admTipoSel','dlc');await ate("lumeAdminUi.rascunho.itens.filter(i=>/^AA Jogo/.test(i.nome)&&i.tipo==='dlc').length===5",6000)},'Administração, seleção');
    await T('Mudar a Loja e o tipo numa linha',async()=>{await escolhe('#admLista .adm-loja','compactados');await ate("lumeAdminUi.rascunho.itens.some(i=>/^AA Jogo/.test(i.nome)&&i.loja==='compactados')")});
    await T('Juntar dois e Separar',async()=>{await js("document.querySelector('#admSelLimpar')?.checkVisibility()&&document.querySelector('#admSelLimpar').click()");await dorme(200);for(const i of [0,1])await clica(`(()=>document.querySelectorAll('#admLista .adm-sel')[${i}])()`);await clica('#admJuntar');await ate("Boolean(document.querySelector('.adm-juntar[open]'))");await clica("(()=>[...document.querySelectorAll('.adm-juntar[open] button')].find(b=>b.textContent.trim()==='Juntar'))()");await ate("lumeAdminUi.rascunho.itens.filter(i=>i.grupo&&/^AA Jogo/.test(i.nome)).length===2");await clica('#admLista [data-a="separar"]');await ate("lumeAdminUi.rascunho.itens.filter(i=>i.grupo&&/^AA Jogo/.test(i.nome)).length<2")},'Administração, seleção');
    await T('Filtros de loja, situação e console',async()=>{if(await js(vis('#admGrupoSair')))await clica('#admGrupoSair');await clica('#admLimpar').catch(()=>{});await dorme(300);const a=await texto('#admPagina');await clica('#admLojas [data-l="roms"]');await dorme(300);const b=await texto('#admPagina');assert.notEqual(b,a);await clica('#admLimpar');await dorme(300);assert.ok(await linhas()>5)});
    await T('Fontes de capa ficam guardadas',async()=>{await menu(2,'#admFontesCapa');await ate("Boolean(document.querySelector('dialog.pergunta[open] :is(input,textarea)'))");await js("(()=>{const i=document.querySelector('dialog.pergunta[open] :is(input,textarea)');i.focus();i.select()})()");await t.p.digita('https://example.com/{codigo}.png');await js("document.querySelector('dialog.pergunta[open] .primary-button').click()");await ate("JSON.stringify(Object.values(localStorage)).includes('example.com/{codigo}.png')",5000)},'Administração, Capas');
  });
  await G('2.17','Ajustes, Catálogo e capas, Abrir Capas',async()=>{
    await T('Escolher uma imagem do PC como capa e remover a escolha',async()=>{
      const img=path.join(A.pasta,'capa.png');fs.writeFileSync(img,Buffer.from(await js("(()=>{const c=document.createElement('canvas');c.width=300;c.height=400;const x=c.getContext('2d');x.fillStyle='rgb(200,60,30)';x.fillRect(0,0,300,400);return c.toDataURL('image/png').split(',')[1]})()"),'base64'));
      await js("void lumeAjustes.abrir('capas')");await dorme(300);await clica('#bulkMetadata');await ate("document.querySelector('#ownerCapasDialog')?.open&&document.querySelectorAll('#ocLista .oc-row').length>0",12000);
      await clica('#ocLista [data-a="pick"]');await ate("document.querySelector('#ownerPickDialog')?.open");await dorme(600);await A.ctl('/caixa',img);await clica('#ocPc');await ate("!document.querySelector('#ownerPickDialog').open&&Boolean(document.querySelector('#ocLista .oc-row img'))",12000);
      await clica('#ocLista [data-a="pick"]');await dorme(600);await clica('#ocRemover');await simSePerguntar();await ate("!document.querySelector('#ownerPickDialog').open&&!document.querySelector('#ocLista .oc-row img')",8000);await clica('#ownerCapasDialog .dialog-close');
    });
  });
  await G('bp','Ajustes, Big Picture',async()=>{
    await T('Entrar sozinho quando um controle é ligado',async()=>{await js("void lumeAjustes.abrir('bigpicture')");await dorme(300);if(!await js("document.querySelector('#bpOnPad').checked"))await clica('#bpOnPad');await js("window.dispatchEvent(new Event('gamepadconnected'))");await ate('lumeShell.bigPicture',6000);await js('lumeShell.setBigPicture(false)');await dorme(800);await js("void lumeAjustes.abrir('bigpicture')");await dorme(300);await clica('#bpOnPad')});
    await T('Sempre abrir em Big Picture',async()=>{await clica('#bpAlways');await js('void setTimeout(()=>location.reload(),50)');await dorme(1500);await ate("Boolean(window.lumeAdminUi)&&!document.body.classList.contains('gate-on')&&lumeShell.bigPicture",30000);await js('lumeAbertura.pular()');await js('lumeShell.setBigPicture(false)');await dorme(800);await js("void lumeAjustes.abrir('bigpicture')");await dorme(300);await clica('#bpAlways');assert.ok(!await js("document.querySelector('#bpAlways').checked"));await ate('state.items.length>1000',20000)});
  });
};
