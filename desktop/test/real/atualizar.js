// Atualização por cima: o Lume antigo (ANTIGO=pasta desktop de uma versão anterior) usa um perfil de teste de verdade, fecha,
// e o Lume novo abre no mesmo perfil. Conta, ajustes, favoritos, downloads, jogos e saves têm que continuar.
// Uso: ANTIGO=C:/antigo/desktop node test/real/atualizar.js [pasta de saída]
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert'),crypto=require('crypto');
const {monta,dorme}=require('./ambiente'),desktop=path.join(__dirname,'..','..'),antigo=path.resolve(process.env.ANTIGO||''),saida=path.resolve(process.argv[2]||path.join(os.tmpdir(),'lume-atualizar'));
if(!process.env.ANTIGO||!fs.existsSync(path.join(antigo,'main.js')))throw new Error('Informe ANTIGO com a pasta desktop da versão anterior.');
if(!fs.existsSync(path.join(antigo,'node_modules')))fs.symlinkSync(path.join(desktop,'node_modules'),path.join(antigo,'node_modules'),'junction');
let falhas=0,p;const T=async(nome,f)=>{try{await f();console.log('ok   ',nome)}catch(e){falhas++;console.log('FALHA',nome,'->',String(e.message).split('\n').slice(0,4).join(' '));try{await p.foto(path.join(saida,'falha-'+falhas+'.png'))}catch{}}};
const espera=async(f,ms,nome)=>{for(const fim=Date.now()+ms;Date.now()<fim;await dorme(200)){const v=await f();if(v)return v}throw new Error('Não aconteceu: '+nome)};
const CHAVES="Object.fromEntries(Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).map(k=>[k,localStorage.getItem(k)]))";
(async()=>{
  fs.rmSync(saida,{recursive:true,force:true});fs.mkdirSync(saida,{recursive:true});const A=await monta(path.join(saida,'mundo'));
  const pronto=()=>p.ate("document.readyState==='complete'&&Boolean(window.lumeNav&&window.lumeFavorites&&window.lumeRetroUi)&&state.items.length>1000",60000,'o app carregar');
  const salvos=()=>Object.fromEntries(fs.readdirSync(path.join(A.perfil,'retro'),{recursive:true}).map(String).filter(f=>/\.(srm|state\d*|png)$/i.test(f)).map(f=>[f,crypto.createHash('sha1').update(fs.readFileSync(path.join(A.perfil,'retro',f))).digest('hex')]));
  try{
    // ---------- no Lume antigo
    p=await A.abre(antigo);await p.ate("document.readyState==='complete'&&Boolean(window.lumeNav)&&document.body.classList.contains('gate-on')",60000,'a tela de entrada antiga');await dorme(1500);
    await p.js(`(()=>{document.querySelector('[data-gate-tab="login"]')?.click();for(const [s,v] of [['#gateEmail','dono@teste.invalid'],['#gatePassword',${JSON.stringify(A.SENHA)}]]){const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}document.querySelector('#gateSubmit').click()})()`);
    await p.ate("!document.body.classList.contains('gate-on')",15000,'entrar na conta no antigo');await pronto();
    await A.ctl('/caixa',A.baixados);await p.js("document.querySelector('#chooseDownloadFolder').click()");await p.ate('Boolean(preferences.downloadDirectory)',8000,'escolher a pasta no antigo');
    await p.js("(()=>{const i=state.items.filter(i=>/^AA Jogo/.test(i.title)).slice(0,3);document.querySelector('#searchInput').value='AA Jogo';document.querySelector('#searchInput').dispatchEvent(new Event('input',{bubbles:true}));return i.length})()");await dorme(900);
    await p.js("for(const b of [...document.querySelectorAll('#grid .favorite-toggle')].slice(0,3))b.click();0");await dorme(400);
    await p.js("void (()=>{const i=state.items.find(i=>i.id==='real::pequeno');downloadDesktop(i,i.files[0])})()");
    await espera(()=>fs.readdirSync(A.baixados,{recursive:true}).some(f=>/pequeno\.pkg$/.test(String(f))),30000,'baixar no antigo');await dorme(1500);
    await p.js("Promise.resolve(lumeRetroUi.refresh(true)).then(()=>1)");await p.ate("lumeRetroUi.library.games.length>1",20000,"a biblioteca do antigo");
    await p.js("lumeRetroUi.play(lumeRetroUi.library.games.find(g=>/Vale das Mares/i.test(g.title+g.file)).id)");
    const j=await A.janela('player.html',30000);await j.ate('window.__lumeRetroStarted',60000,'o jogo abrir no antigo');await dorme(1200);
    await j.js("(async()=>{__lumeRetro.openMenu();await __lumeRetro.act('save');await __lumeRetro.act('slot-3')})()");await dorme(2500);await j.js("(async()=>{__lumeRetro.openMenu();await __lumeRetro.act('exit')})()").catch(()=>{});
    await espera(async()=>!(await A.alvos()).some(x=>x.url.includes('player.html')),9000,'fechar o jogo antigo');await dorme(800);
    const antes={chaves:await p.js(CHAVES),favoritos:await p.js('lumeFavorites.records.size'),jogos:await p.js('lumeRetroUi.library.games.length'),itens:await p.js('state.items.length'),salvos:salvos(),config:fs.readFileSync(path.join(A.perfil,'retro','config.json'),'utf8')};
    console.log('antigo: '+Object.keys(antes.chaves).length+' ajustes, '+antes.favoritos+' favoritos, '+antes.jogos+' jogos, '+Object.keys(antes.salvos).length+' arquivos de save');
    assert.ok(antes.favoritos>=1&&antes.jogos>=2&&Object.keys(antes.salvos).length>=2,'o antigo não deixou dados para comparar');
    await p.foto(path.join(saida,'antigo.png'));await dorme(1500);await A.fechaApp();

    // ---------- o novo por cima
    p=await A.abre();
    await T('o Lume novo abre no perfil antigo, sem pedir a conta de novo',async()=>{await pronto();await p.js('lumeAbertura.pular()');await dorme(1500);assert.ok(!await p.js("document.body.classList.contains('gate-on')"))});
    await p.foto(path.join(saida,'novo.png')).catch(()=>{});
    await T('nenhum ajuste guardado some',async()=>{const d=await p.js(CHAVES),sumiu=Object.keys(antes.chaves).filter(k=>!(k in d));assert.deepEqual(sumiu,[])});
    await T('favoritos, itens da Loja e jogos são os mesmos',async()=>{await p.ate(`lumeRetroUi.library.games.length===${antes.jogos}`,15000,'a biblioteca');assert.deepEqual([await p.js('lumeFavorites.records.size'),await p.js('state.items.length')],[antes.favoritos,antes.itens])});
    await T('pasta dos downloads e arquivo baixado continuam',async()=>{const v=k=>{try{return JSON.parse(antes.chaves[k])}catch{return null}},k=Object.keys(antes.chaves).find(k=>v(k)?.downloadDirectory);if(k)assert.equal(await p.js('preferences.downloadDirectory'),v(k).downloadDirectory);
      await p.js("void lumeNav.show('downloads')");await dorme(500);await p.js("document.querySelector('[data-download-tab=\"library\"]').click()");await p.ate("document.querySelector('#downloadLibrary').textContent.includes('AA Jogo Pequeno')",9000,'o baixado na lista')});
    await T('saves e configuração dos emuladores intactos',async()=>{const d=salvos();for(const [f,h] of Object.entries(antes.salvos))assert.equal(d[f],h,f);assert.deepEqual(JSON.parse(fs.readFileSync(path.join(A.perfil,'retro','config.json'),'utf8')).emulators,JSON.parse(antes.config).emulators)});
    await T('o estado salvo no antigo carrega no novo',async()=>{
      await p.js("void lumeRetroUi.play(lumeRetroUi.library.games.find(g=>/Vale das Mares/i.test(g.title+g.file)).id)");const j=await A.janela('player.html',30000);await j.ate('window.__lumeRetroStarted',60000,'o jogo abrir no novo');await dorme(6000);
      const conta=()=>j.js('(()=>{const m=EJS_emulator.gameManager.getSaveFile();return m[0]+m[1]*256})()'),a=await conta();await j.js("(async()=>{__lumeRetro.openMenu();await __lumeRetro.act('load');await __lumeRetro.act('slot-3')})()");await dorme(250);const d=await conta();
      await j.js("(async()=>{__lumeRetro.openMenu();await __lumeRetro.act('exit')})()").catch(()=>{});assert.ok(d<a,`não voltou no tempo: ${a} -> ${d}`);
    });
    await T('nenhum erro de script ao abrir por cima',async()=>{const e=[...new Set(p.erros)].filter(x=>!/ERR_BLOCKED|ERR_FAILED|Failed to load resource/.test(x));assert.equal(e.length,0,e.slice(0,3).join(' / '))});
  }finally{await A.fecha();try{fs.copyFileSync(path.join(saida,'mundo','app.log'),path.join(saida,'app.log'));fs.rmSync(path.join(saida,'mundo'),{recursive:true,force:true})}catch{}}
  console.log(falhas?falhas+' falhas':'atualizar: ok');process.exit(falhas?1:0);
})().catch(async e=>{console.error(e);try{await p.foto(path.join(saida,'parou.png'))}catch{}process.exit(1)});
