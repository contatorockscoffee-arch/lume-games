// Todas as telas e janelas do Lume, e como chegar em cada uma. [nome, abrir, {so:cenários}]
// Antes de cada uma, FECHA tira janelas, teclado e modo emulação do caminho.
const FECHA=`(async()=>{if(lumePad.keyboardOpen)lumePad.closeKeyboard();for(const d of document.querySelectorAll('dialog[open]'))d.close();for(const d of document.querySelectorAll('details[open]'))d.open=false;
  if(lumeEmulacao.ativo)await lumeEmulacao.sair({perguntar:false});const p=document.querySelector('#emojiPicker');if(p)p.hidden=true;if(lumeQueueSelection.ligada)lumeQueueSelection.liga(false);return true})()`;
const ir=v=>`lumeNav.show('${v}')`,clique=s=>`document.querySelector(${JSON.stringify(s)}).click()`;
const DEPOIS=(a,b,ms=250)=>`(async()=>{await (${a});await new Promise(r=>setTimeout(r,${ms}));await (${b});return true})()`;
const EMU="lumeEmulacao.entrar({perguntar:false})";
const ADMIN=`(async()=>{await lumeNav.show('admin');await new Promise(r=>setTimeout(r,500));if(!document.querySelector('#admLista .adm-row')){document.querySelector('#admTrazerLoja').click();await new Promise(r=>setTimeout(r,900));document.querySelector('dialog.pergunta .primary-button')?.click();await new Promise(r=>setTimeout(r,600))}return true})()`;
const ajustes=['bigpicture','som','conta','atualizacoes','downloads','capas','emuladores','controles','archive'];
const TELAS=[
  ['estante',ir('jogos')],['todos',ir('tudo')],['games',ir('games')],['roms',ir('roms')],['favoritos',DEPOIS(`(()=>{if(!lumeFavorites.records.size)for(const c of lumeRetroUi.library.games.slice(0,9))lumeFavorites.toggle(lumeFavorites.retroRecord(c))})()`,ir('favoritos'))],
  ['loja',ir('loja')],['loja-fim',DEPOIS(ir('loja'),'scrollTo(0,1e6)')],['loja-roms',DEPOIS(ir('loja'),"lumeShell.setSection('roms')")],['loja-compactados',DEPOIS(ir('loja'),"lumeShell.setSection('compactados:jogos')")],
  ['loja-filtros',DEPOIS(ir('loja'),'lumeShell.filtros()',300)],['loja-selecionando',DEPOIS(ir('loja'),"(()=>{lumeShell.setSection('pkg:jogos');lumeQueueSelection.liga(true);for(const c of [...document.querySelectorAll('#grid .media-card')].slice(0,3))lumeQueueSelection.marca(c.dataset.id)})()")],
  ['loja-detalhes',DEPOIS(ir('loja'),"openDetails(state.items[0]?.id)")],['loja-detalhes-longo',DEPOIS(ir('loja'),"openDetails('teste::3')")],['loja-detalhes-opcoes',DEPOIS(ir('loja'),"openDetails('teste::4')")],['loja-detalhes-zip',DEPOIS(ir('loja'),"openDetails('teste::5')")],
  ['opcoes-do-jogo',DEPOIS(ir('tudo'),"lumeOpcoes.abrir(document.querySelector('#contentGrid .media-card'))")],['rom-detalhes',DEPOIS(ir('jogos'),'lumeJogos.detalhes()')],
  ['downloads',DEPOIS(ir('downloads'),"setDownloadTab('progress')")],['downloads-baixados',DEPOIS(ir('downloads'),"setDownloadTab('library')")],['downloads-historico',DEPOIS(ir('downloads'),"setDownloadTab('history')")],
  ['comunidade',DEPOIS(ir('comunidade'),'0',700)],['comunidade-privado',DEPOIS(ir('comunidade'),"lumeCommunity.openChat(lumeCommunity.users.find(u=>/Pessoa 2/.test(u.nickname))?.id)",900)],['comunidade-emojis',DEPOIS(ir('comunidade'),clique('#roomForm .emoji-open'),800)],['comunidade-criar-sala',DEPOIS(ir('comunidade'),clique('#roomCreateOpen'),700)],
  ['comunidade-regras',DEPOIS(ir('comunidade'),clique('#communityRulesOpen'),700)],['perfil','lumeProfile.open()'],['denuncia',DEPOIS(ir('comunidade'),"lumeModeration.openReport({kind:'sala',room:'geral',id:lumeCommunity.roomMessages[0].id},'Pessoa 1')",800)],
  ['moderacao','lumeModeration.openMod()',{so:['dono']}],['moderacao-pessoas',DEPOIS('lumeModeration.openMod()',clique('[data-mod-tab="users"]'),500),{so:['dono']}],
  ['ajustes',ir('configuracoes')],...ajustes.map(a=>['ajustes-'+a,DEPOIS(ir('configuracoes'),`lumeAjustes.abrir('${a}')`)]),['ajustes-emuladores-fim',DEPOIS("lumeAjustes.abrir('emuladores')",'scrollTo(0,1e6)',500)],
  ['aparelhos',ir('aparelhos')],['ftp',ir('ftp')],['ftp-conectado',DEPOIS(ir('ftp'),"(()=>{document.querySelector('#ftpmHost').value='192.0.2.4';document.querySelector('#ftpConnectForm button[type=submit]').click()})()",400)],['conectar-ps4',ir('remoteplay')],['conectar-bartop',ir('bartop')],
  ['admin',ADMIN,{so:['dono']}],['admin-selecao',DEPOIS(ADMIN,"(()=>{for(const c of [...document.querySelectorAll('#admLista .adm-sel')].slice(0,3))c.click()})()"),{so:['dono']}],['admin-menu',DEPOIS(ADMIN,"document.querySelector('.adm-menu').open=true"),{so:['dono']}],
  ['admin-editar',DEPOIS(ADMIN,clique('#admLista [data-a=editar]')),{so:['dono']}],['admin-capa',DEPOIS(ADMIN,clique('#admLista [data-a=capa]')),{so:['dono']}],['admin-juntar',DEPOIS(ADMIN,"(()=>{const s=[...document.querySelectorAll('#admLista .adm-sel')];for(const c of s.slice(0,3))if(!c.checked)c.click();document.querySelector('#admJuntar').click()})()"),{so:['dono']}],
  ['capas-dono','lumeOwner.open()',{so:['dono']}],
  ['procurar-jogos',DEPOIS(EMU,clique('#retroSources'),400)],['creditos',DEPOIS(EMU,clique('#retroCredits'),400)],
  ['emuladores',EMU],['emuladores-console',DEPOIS(EMU,"lumeRetroUi.openConsole('snes')",400)],['emuladores-falta-bios',DEPOIS(EMU,"lumeRetroUi.openConsole('ps2')",400)],['emuladores-firmware',DEPOIS(EMU,"lumeRetroUi.openConsole('ps3')",400)],['emuladores-vazio',DEPOIS(EMU,"lumeRetroUi.openConsole('nds')",400)],['emuladores-jogo',DEPOIS(EMU,"(()=>{lumeRetroUi.openConsole('snes');lumeRetroUi.openDetails(lumeRetroUi.library.games.find(g=>g.console==='snes')?.id)})()",400)],
  ['pergunta-emulacao',"void lumeNav.show('emuladores')"],['pergunta-texto',"void lumeDialogo.perguntar('Nome da nova pasta')"],['aviso',"showToast('Adicionado à fila.')"],['aviso-erro-na-janela',DEPOIS('lumeProfile.open()',"showToast('Não foi possível salvar o perfil. Confira a internet e tente de novo.',true)",300)],
  ['teclado',DEPOIS(ir('loja'),"lumePad.openKeyboard(document.querySelector('#searchInput'))")],['teclado-na-janela',DEPOIS('lumeProfile.open()',"lumePad.openKeyboard(document.querySelector('#profileNickname'))",300)]
];
module.exports={TELAS,FECHA};
