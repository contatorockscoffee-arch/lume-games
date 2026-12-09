// O que faltava do inventário: Loja vazia, Substituir e Lixeira no FTP, extraídos ao PS4, capa de uma linha na Administração.
// "fim" roda por último porque troca de conta e zera o catálogo publicado (do servidor local do teste).
const assert=require('assert'),fs=require('fs'),path=require('path');
exports.mais=async t=>{
  const {js,ate,clica,T,G,vis,texto,escreve,aba,A,J,tem,pergunta,simSePerguntar,igual,dorme}=t;
  const noPc=n=>`(()=>[...document.querySelectorAll('#ftpLocalTable .ftp-row[data-i]')].find(r=>r.querySelector('.name').textContent===${J(n)}))()`;
  await G('2.3','Loja',async()=>{
    await T('Busca sem resultado explica e volta ao limpar',async()=>{await t.buscaLoja('zzqq nada');await ate("/Nada encontrado/.test(document.querySelector('#grid').parentElement.innerText)");await t.buscaLoja('');await ate("document.querySelectorAll('#grid .media-card').length>10")});
  });
  await G('2.12','Aparelhos, FTP do PS4',async()=>{
    await js("void lumeNav.show('ftp')");await dorme(500);
    if(await js("document.querySelector('#ftpmStatus').dataset.state!=='ok'")){await escreve('#ftpmHost','127.0.0.1');await escreve('#ftpmPort',String(A.ftp.port));await clica('#ftpmConnect');await ate("document.querySelector('#ftpmStatus').dataset.state==='ok'",12000)}
    await T('Substituir se já existir: desmarcado pula, marcado troca',async()=>{
      const c=path.join(A.pc,'troca.pkg'),d=path.join(A.ps4,'data','pkg','troca.pkg'),novo=Buffer.alloc(90000,7);fs.writeFileSync(c,novo);fs.writeFileSync(d,Buffer.alloc(90000,1));
      await js(`Promise.all([lumeFtpPage.list('local',${J(A.pc)}),lumeFtpPage.list('remote','/data/pkg')]).then(()=>1)`);
      if(await js("document.querySelector('#ftpOverwrite').checked"))await clica('#ftpOverwrite');
      await clica(noPc('troca.pkg'));await clica('[data-do="upload"]');await dorme(2500);assert.ok(!igual(d,novo),'trocou sem pedir');
      await clica('#ftpOverwrite');await clica(noPc('troca.pkg'));await clica('[data-do="upload"]');await tem(()=>igual(d,novo),12000,'trocar o arquivo');await clica('#ftpOverwrite');
    });
    await T('Excluir no PC pergunta e manda para a Lixeira',async()=>{
      const c=path.join(A.pc,'para-apagar.pkg');fs.writeFileSync(c,Buffer.alloc(2000,3));await js(`lumeFtpPage.list('local',${J(A.pc)}).then(()=>1)`);await clica(noPc('para-apagar.pkg'));await clica('[data-do="local-trash"]');
      await ate("Boolean(document.querySelector('dialog.pergunta[open]'))");await pergunta('Cancelar');assert.ok(fs.existsSync(c),'apagou com Cancelar');
      await clica(noPc('para-apagar.pkg'));await clica('[data-do="local-trash"]');await simSePerguntar();await tem(()=>!fs.existsSync(c),9000,'sair da pasta');
    });
  });
  await G('2.16','Administração',async()=>{
    await T('Capa de uma linha: link recusado sem https, aceito com https, e tirar',async()=>{
      await aba('admin');await ate('Boolean(lumeAdminUi.rascunho)',12000);if(await js(vis('#admLimpar')))await clica('#admLimpar');
      if(!await js("Boolean(document.querySelector('#admLista [data-a=capa]'))")){await js("document.querySelector('#admTrazerLoja').click()");await simSePerguntar();await ate("Boolean(document.querySelector('#admLista [data-a=capa]'))",9000)}
      await clica('#admLista [data-a="capa"]');await ate(vis('#admCapaLink'));const com=u=>js(`lumeAdminUi.rascunho.itens.filter(i=>i.capa===${J(u)}).length`),u='https://example.com/capa-da-linha.png';
      await escreve('#admCapaLink','http://example.com/x.png');await clica('#admCapaUsarLink');assert.match(await texto('#admCapaMsg'),/https/);
      await escreve('#admCapaLink',u);await clica('#admCapaUsarLink');await tem(async()=>await com(u)>0,9000,'gravar a capa');
      if(!await js(vis('#admCapaTirar')))await clica('#admLista [data-a="capa"]');await clica('#admCapaTirar');await tem(async()=>await com(u)===0,5000,'tirar a capa');await js("document.querySelector('dialog.oc-pick[open]')?.close()");
    },'Administração, Capa');
  });
};
// antes de qualquer teste que recarrega a janela: o botão vale para o que foi extraído nesta abertura
exports.extraidos=async t=>{
  const {ate,clica,T,G,aba,A,tem,simSePerguntar}=t;
  await G('2.7','Downloads, Em andamento',async()=>{
    await T('Enviar os extraídos ao PS4',async()=>{
      await aba('downloads');await clica('[data-download-tab="progress"]');const b="(()=>[...document.querySelectorAll('#downloadsAndamento .dl')].find(l=>l.querySelector('.dl-nome').textContent==='AA Pacote Compactado')?.querySelector('[data-lugar=\"envia\"]'))()";
      await ate(`Boolean(${b})`,8000,'linha do compactado pronta (depende do grupo Downloads)');const bin=fs.readdirSync(A.baixados,{recursive:true}).map(f=>path.join(A.baixados,String(f))).find(f=>/jogo.bin$/.test(f));assert.ok(bin,'sem o arquivo extraído');await A.ctl('/caixa',bin);await clica(b);await simSePerguntar();await tem(()=>fs.readdirSync(A.ps4,{recursive:true}).some(f=>/jogo\.bin$/.test(f)),20000,'chegar ao PS4');
    });
  });
};
exports.fim=async t=>{
  const {js,ate,clica,T,G,vis,texto,escreve,aba,A,tem,pergunta,simSePerguntar,dorme}=t;
  const sai=async()=>{await js("void lumeAjustes.abrir('conta')");await dorme(400);await clica('#accountLogout');await simSePerguntar();await ate("document.body.classList.contains('gate-on')",9000)};
  const entra=async email=>{await clica('[data-gate-tab="login"]');await escreve('#gateEmail',email);await escreve('#gatePassword',A.SENHA);await t.tecla('Enter');await ate("!document.body.classList.contains('gate-on')",12000);await dorme(900)};
  await G('2.16','Administração',async()=>{
    await T('Zerar a Loja pergunta duas vezes e publica vazio (servidor local)',async()=>{
      await aba('admin');await ate('Boolean(lumeAdminUi.rascunho)',12000);const v=await js('lumeAdminUi.publicado.versao');await js("document.querySelectorAll('.adm-menu')[3].open=true");await clica('#admZerar');
      await ate("Boolean(document.querySelector('dialog.pergunta[open]'))");await dorme(200);await js("document.querySelector('dialog.pergunta[open] :is(.primary-button,.danger-button)').click()");await dorme(400);await pergunta('Zerar para todos');
      await ate(`lumeAdminUi.publicado.versao>${v}&&lumeAdminUi.publicado.itens.length===0`,12000);
    },'Administração, Mais');
  });
  await G('2.10','Comunidade',async()=>{
    fs.rmSync(path.join(A.perfil,'owner.json'),{force:true}); // daqui em diante só a conta diz quem é o dono, como no Lume instalado
    const novo=await A.api('POST','/auth/register','',{email:'novo@teste.invalid',password:A.SENHA}),eu=(await A.api('GET','/me',novo.token)).user;
    await T('Conta nova vê as regras antes; aceitar abre as salas',async()=>{await sai();await entra('novo@teste.invalid');await aba('comunidade');await ate(vis('#rulesAccept'),9000);assert.ok(!await js("document.querySelector('#roomInput').checkVisibility()"),'a conversa já estava aberta');await clica('#rulesAccept');await ate(vis('#roomInput'),9000)});
    await T('Conta comum não vê Administração nem Moderação',async()=>{await ate('!'+vis('.topbar [data-view="admin"]'),8000,'sumir a Administração');assert.ok(!await js("[...document.querySelectorAll('button')].some(b=>b.textContent.trim().startsWith('Moderação')&&b.checkVisibility())"))},'Alto da tela');
    await T('Conta banida vê o aviso e o motivo',async()=>{await A.api('POST','/mod/ban',A.dono.token,{user:eu.id,banned:true,reason:'Motivo inventado'});await sai();await entra('novo@teste.invalid');await aba('comunidade');await ate("/banida/.test(document.querySelector('#communityPage,main')?.ownerDocument.body.innerText)",9000);assert.match(await js('document.body.innerText'),/Motivo inventado/);assert.ok(!await js("document.querySelector('#roomInput').checkVisibility()"))});
    await T('Entrar com outra conta de volta',async()=>{await sai();await entra('dono@teste.invalid');await ate(vis('.topbar [data-view="admin"]'),9000,'voltar a Administração')},'Tela de entrada');
  });
};
