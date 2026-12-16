// Modo TV na tela de verdade: tudo só com o controle (as ações do videogame e as teclas do controle de TV).
const assert=require('assert');
const {cria}=require('./tela/servidor'),{abre,dorme}=require('./tela/navegador');
(async()=>{
  const s=await cria(),n=await abre();
  try{
    const p=await n.pagina();await p.tamanho(1920,1080);
    await p.chama('Page.navigate',{url:s.url+'/index.html?cenario=comum'});
    await p.ate("document.readyState==='complete'&&window.lumeSala&&window.lumeNav&&!document.body.classList.contains('gate-on')",15000);
    await p.js('lumeAbertura.pular();0');await dorme(400);
    const pad=async a=>{await p.js(`lumePad._action('${a}');0`);await dorme(250)};
    const tecla=async(k,m)=>{await p.tecla(k,m);await dorme(250)};
    const foco=()=>p.js("document.activeElement?.dataset?.sala||document.activeElement?.id||''");
    const inicio=()=>p.js("lumeSala.aberta&&!document.querySelector('#salaPage').hidden");
    const ok=async(nome,f)=>{await f();console.log('ok    '+nome)};

    assert.strictEqual(await p.js('lumeSala.ativo'),false,'quem não pediu não vê o Modo TV');
    await ok('o botão do alto liga o Modo TV em Big Picture, com o foco no primeiro bloco',async()=>{
      await p.clica('#salaBtn');await dorme(500);
      assert.ok(await inicio());assert.strictEqual(await foco(),'netflix');assert.ok(await p.js('lumeShell.bigPicture'));
    });
    await ok('setas andam pelos blocos; L1/R1, Options e Quadrado não mexem no que está atrás',async()=>{
      await pad('right');assert.strictEqual(await foco(),'prime');
      await pad('down');assert.strictEqual(await foco(),'filmes');
      await pad('right');assert.strictEqual(await foco(),'jogos');
      const antes=await p.js('lumeNav.current');
      for(const a of ['r1','l1','x','y','start','r2'])await pad(a);
      await tecla('Escape');await tecla('F11');await tecla('Tab',2);
      assert.ok(await inicio());assert.strictEqual(await p.js('lumeNav.current'),antes);assert.strictEqual(await foco(),'jogos');
    });
    await ok('Jogos abre o Lume; voltar no começo, Share e Start levam à tela inicial',async()=>{
      await pad('a');assert.ok(!await inicio());assert.strictEqual(await p.js('lumeNav.current'),'jogos');
      await pad('b');assert.ok(await inicio());assert.strictEqual(await foco(),'jogos','volta no bloco de onde saiu');
      await pad('a');await pad('r1');assert.strictEqual(await p.js('lumeNav.current'),'loja','as abas continuam iguais');
      await pad('b');assert.strictEqual(await p.js('lumeNav.current'),'jogos','voltar primeiro volta a tela');
      await pad('share');assert.ok(await inicio());
      await pad('a');await pad('start');assert.ok(await inicio());
    });
    await ok('voltar ao início saindo da aba TV não deixa nada tocando atrás',async()=>{
      await pad('a');await p.js("lumeNav.show('tv')");await dorme(600);
      await pad('share');assert.ok(await inicio());assert.notStrictEqual(await p.js('lumeNav.current'),'tv');
    });
    await ok('no controle de TV, Esc e a tecla de página inicial voltam',async()=>{
      await pad('a');await tecla('Escape');assert.ok(await inicio());
      await pad('a');await p.js("document.dispatchEvent(new KeyboardEvent('keydown',{key:'BrowserHome',bubbles:true,cancelable:true}));0");assert.ok(await inicio());
    });
    await ok('Aparelhos continua alcançável pelo alto da tela',async()=>{
      await pad('a');await p.clica('#openAparelhos');await dorme(300);assert.strictEqual(await p.js('lumeNav.current'),'aparelhos');
      await p.clica('#salaBtn');await dorme(200);assert.ok(await inicio());
    });
    await ok('desligar pergunta antes; sair do Modo TV volta o Lume de sempre',async()=>{
      await p.clica('[data-sala=desligar]');await dorme(300);
      assert.ok(await p.js("Boolean(document.querySelector('dialog[open]'))"));await pad('b');await dorme(200);assert.ok(await inicio());
      await p.clica('[data-sala=sair]');await dorme(500);
      assert.ok(!await inicio());assert.strictEqual(await p.js('lumeSala.ativo'),false);assert.strictEqual(await p.js('lumeShell.bigPicture'),false);
    });
    assert.deepStrictEqual(p.erros,[],'sem erro na página');
    const q=await n.pagina();await q.tamanho(1280,800);
    await q.chama('Page.navigate',{url:s.url+'/index.html?cenario=saiu'});
    await q.ate("document.readyState==='complete'&&window.lumeSala&&document.body.classList.contains('gate-on')&&!document.querySelector('#gateLoading:not([hidden])')",15000);
    await q.js('lumeAbertura.pular();lumeSala.liga()');await dorme(500);
    await ok('sem entrar na conta, a tela inicial aparece; Jogos leva à entrada',async()=>{
      const visivel=sel=>q.js(`document.querySelector('${sel}').checkVisibility({visibilityProperty:true})`);
      assert.ok(await visivel('[data-sala=netflix]'));
      await q.clica('[data-sala=jogos]');await dorme(400);
      assert.ok(await visivel('#loginGate'));assert.ok(await q.js("Boolean(document.activeElement?.closest('#loginGate'))"));
    });
    console.log('test-sala-tela: ok');
  }finally{await n.fecha();await s.fecha()}
})().catch(e=>{console.error(e);process.exit(1)});
