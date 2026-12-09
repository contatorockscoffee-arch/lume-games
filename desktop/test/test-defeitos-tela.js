// Defeitos antigos da tela, conferidos operando a tela num navegador sem janela (test/tela), com dados inventados:
// "Extrair sozinho" e a chave do TheGamesDB não ficavam guardados, "Juntar" não aceitava link de foto colado, o PC podia dormir
// no meio do download, L3+R3 não abria o menu do jogo. E o modo emulação: pergunta, descarrega e volta como estava.
const assert=require('assert'),{cria}=require('./tela/servidor'),{abre,dorme}=require('./tela/navegador');
let falhas=0;const T=async(nome,f)=>{try{await f();console.log('ok   ',nome)}catch(e){falhas++;console.log('FALHA',nome,'->',e.message.split('\n')[0])}};
(async()=>{
  const s=await cria(),n=await abre();
  try{
    const p=await n.pagina(),vai=async(c,pronto="document.readyState==='complete'&&window.lumeNav&&state.items.length>0")=>{await p.chama('Page.navigate',{url:s.url+'/index.html?cenario='+c});await dorme(300);await p.ate(pronto,15000);await dorme(700);await p.js('window.lumeAbertura?.pular();0')};
    const marca=sel=>p.js(`(()=>{const e=document.querySelector('${sel}');e.click();return e.checked})()`);
    await p.tamanho(1440,900);await vai('dono');
    await T('"Extrair sozinho" continua marcado depois de reabrir',async()=>{const v=await marca('#autoExtract');await dorme(200);await vai('dono');assert.equal(await p.js("document.querySelector('#autoExtract').checked"),v);const w=await marca('#autoExtract');await dorme(200);await vai('dono');assert.equal(await p.js("document.querySelector('#autoExtract').checked"),w)});
    await T('a chave do TheGamesDB fica guardada',async()=>{await p.js("(()=>{const e=document.querySelector('#gamesKey');e.value='chave-inventada';for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}))})()");await dorme(200);await vai('dono');assert.equal(await p.js("document.querySelector('#gamesKey').value"),'chave-inventada')});
    await T('Juntar em um card aceita o link da foto colado',async()=>{
      await p.js("window.confirm=()=>true;void lumeAdminUi.abrir()");await p.ate("document.querySelector('#admTrazerLoja')&&lumeAdminUi.rascunho");await p.js("document.querySelector('#admTrazerLoja').click()");await dorme(900);await p.js("document.querySelector('dialog.pergunta[open] .primary-button')?.click()");await p.ate("document.querySelectorAll('#admLista .adm-sel').length>3");
      await p.js("for(const c of [...document.querySelectorAll('#admLista .adm-sel')].slice(0,2))c.click();document.querySelector('#admJuntar').click()");await dorme(300);
      await p.js("(()=>{const d=document.querySelector('.adm-juntar[open]');d.querySelector('input[placeholder*=\"https\"]').value='https://example.com/foto.png';[...d.querySelectorAll('button')].find(b=>b.textContent.trim()==='Juntar').click()})()");await dorme(500);
      assert.ok(await p.js("lumeAdminUi.rascunho.itens.some(i=>i.grupo&&i.capa==='https://example.com/foto.png')"));
    });
    await T('Administração: botão apertado antes de o catálogo chegar avisa em vez de dar erro',async()=>{
      const m=await s.mundo('dono'),antes=m.tratadores.get('cloud-catalog');let solta;m.tratadores.set('cloud-catalog',()=>new Promise(r=>{solta=()=>r({versao:0,itens:[]})}));
      await vai('dono');await p.js("window.__erros=[];addEventListener('error',e=>__erros.push(e.message));void lumeAdminUi.abrir()");await p.ate("document.querySelector('#admTrazerLoja')");await dorme(200);
      await p.js("document.querySelector('#admTrazerLoja').click()");const r=await p.js("[__erros.length,document.querySelector('#admMsg').textContent]");
      solta?.();antes?m.tratadores.set('cloud-catalog',antes):m.tratadores.delete('cloud-catalog');assert.deepEqual(r,[0,'Ainda lendo o catálogo. Espere um pouco.']);
      await p.ate('lumeAdminUi.rascunho');
    });
    await T('Comunidade: mensagem nova não tira o foco de onde a pessoa está',async()=>{
      await vai('dono');await p.js("void lumeNav.show('comunidade')");await p.ate("document.querySelectorAll('#roomMessages [data-react-open]').length>5");
      const foco=()=>p.js("document.activeElement.dataset.reactOpen||''");await p.js("document.querySelectorAll('#roomMessages [data-react-open]')[4].focus()");const antes=await foco();assert.ok(antes);
      await s.fala('Mensagem que chegou agora');await p.ate("document.querySelector('#roomMessages').textContent.includes('Mensagem que chegou agora')",9000);assert.equal(await foco(),antes);
      await p.js("window.__no=document.activeElement;0");await dorme(3600);assert.ok(await p.js('__no.isConnected&&document.activeElement===__no'),'refez a lista sem novidade');
    });
    await T('com download andando, o app pede para o PC não dormir',async()=>{await vai('comum');const m=await s.mundo('comum');await dorme(600); /* o cenário já tem um torrent andando */assert.ok(m.chamadas.some(([c,a])=>c==='queue-activity'&&a[0]===true))});
    await T('modo emulação: Cancelar fica, Entrar descarrega a Loja, Sair volta com a busca',async()=>{
      await vai('dono');await p.js("void lumeNav.show('loja')");await dorme(300);await p.js("(()=>{const i=document.querySelector('#searchInput');i.value='Vale';i.dispatchEvent(new Event('input',{bubbles:true}))})()");await dorme(300);
      const botao=r=>p.js(`(()=>{const b=[...document.querySelectorAll('dialog.pergunta[open] button')].find(b=>b.textContent==='${r}');if(!b)throw new Error('sem a pergunta');b.click()})()`);
      await p.js("void lumeNav.show('emuladores')");await dorme(300);await botao('Cancelar');await dorme(200);assert.equal(await p.js('lumeNav.current'),'loja');
      await p.js("void lumeNav.show('emuladores')");await dorme(300);await botao('Entrar');await p.ate('lumeEmulacao.ativo&&!lumeEmulacao.mudando');assert.equal(await p.js("document.querySelectorAll('#grid .media-card').length"),0);assert.equal(await p.js('lumeEmulacao.contagem.ligadas'),0);
      await p.js("document.querySelector('#emuExit').click()");await dorme(300);await botao('Sair');await p.ate('!lumeEmulacao.ativo&&!lumeEmulacao.mudando');assert.deepEqual(await p.js("[lumeNav.current,document.querySelector('#searchInput').value,document.querySelectorAll('#grid .media-card').length>0]"),['loja','Vale',true]);
    });
    await T('no FTP, Mover manda o arquivo para a outra pasta',async()=>{
      const m=await s.mundo('dono');m.tratadores.set('ftpm-remote-edit',()=>({ok:true}));await p.js("void lumeNav.show('ftp')");await p.js("document.querySelector('#ftpmHost').value='192.0.2.4';void lumeFtpPage.connect()");await p.ate('lumeFtpPage.sides.remote.entries.length>0');await dorme(300);
      await p.js("(()=>{const l=lumeFtpPage.sides.remote;l.selected=new Set([l.entries.findIndex(e=>e.name==='jogo-teste.pkg')]);document.querySelector('[data-do=\"remote-move\"]').click()})()");await dorme(300);await p.js("(()=>{const d=document.querySelector('dialog.pergunta[open]');d.querySelector('input').value='/data/outra';d.querySelector('.primary-button').click()})()");await dorme(400);
      const c=m.chamadas.filter(([c])=>c==='ftpm-remote-edit').pop()?.[1][0];assert.deepEqual([c?.action,c?.name,c?.destination],['move','jogo-teste.pkg','/data/outra']);
    });
    await T('a imagem do PS4 some enquanto há uma pergunta aberta e volta depois',async()=>{
      const m=await s.mundo('dono');m.tratadores.set('rp-start',()=>({ok:true}));await p.js("void lumeNav.show('remoteplay')");await dorme(300);await p.js("void lumeRemotePlay.start({mode:'stream',host:'192.0.2.4',id:'x',name:'PS4 Teste'})");await dorme(300);m.chamadas.length=0;
      const v=()=>m.chamadas.filter(([c])=>c==='rp-visible').map(([,a])=>a[0]);await p.js("void lumeDialogo.confirmar('Pergunta?')");await dorme(300);assert.deepEqual(v(),[false]);await p.js("document.querySelector('dialog.pergunta[open] .ghost-button').click()");await dorme(300);assert.deepEqual(v(),[false,true]);
    });
    await T('L3 e R3 segurados juntos abrem o menu do jogo; um só não',async()=>{
      await p.chama('Page.addScriptToEvaluateOnNewDocument',{source:"window.__pad={connected:true,index:0,id:'teste',mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};navigator.getGamepads=()=>[window.__pad]"});
      await p.chama('Page.navigate',{url:s.url+'/retro/player.html?cenario=comum'});await p.ate("document.readyState==='complete'");await dorme(500);
      await p.js("window.EJS_emulator={gameManager:{toggleMainLoop(){},getSaveFile:()=>null,FS:{}},on(){},pause(){},play(){},canvas:document.createElement('canvas')};try{(window.EJS_onGameStart||(()=>{}))()}catch{}0");await dorme(500);
      const segura=async(...b)=>{await p.js(`for(const i of ${JSON.stringify(b)})__pad.buttons[i]={pressed:true,value:1};0`);await dorme(450);await p.js(`for(const i of ${JSON.stringify(b)})__pad.buttons[i]={pressed:false,value:0};0`);await dorme(120);return p.js("document.querySelector('#menu').checkVisibility()")};
      assert.deepEqual([await segura(10),await segura(11),await segura(10,11)],[false,false,true]);
    });
  }finally{await n.fecha();await s.fecha()}
  console.log(falhas?falhas+' falhas':'test-defeitos-tela: ok');process.exit(falhas?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
