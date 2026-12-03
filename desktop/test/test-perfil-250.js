// 2.5.0: avatar no cabeçalho (sem e-mail e sem "+ Adicionar"), perfil salvo na conta, Comunidade com mensagens
// e Loja com 3 botões + filtros de console. Tudo com dados INVENTADOS:
// - servidor lume-api LOCAL (cloud/server.js da branch comunidade-perfil), contas *@teste.invalid;
// - catálogo inventado (LUME_CATALOGO_TESTE): o app não lê as fontes nem o catálogo de verdade.
// Uso: node test/test-perfil-250.js [pasta-de-saida]
//   LUME_API_SERVER=<caminho do server.js> (padrão: ../lume-api-repo/cloud/server.js)   LUME_APP_EXE=<exe> testa o empacotado
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const root=path.join(__dirname,'..');
const out=path.resolve(process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-250-')));
const serverJs=path.resolve(process.env.LUME_API_SERVER||path.join(root,'..','lume-api-repo','cloud','server.js'));
const PORT=9370,API_PORT=21000+Math.floor(Math.random()*9000),API='http://127.0.0.1:'+API_PORT;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let failures=0;const report=[];
const step=(name,ok,detail)=>{if(!ok)failures++;report.push({name,ok,detail});console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail):'')};
async function cdp(wsUrl){
  const ws=new WebSocket(wsUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();const errors=[];
  ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails?.exception?.description||msg.params.exceptionDetails?.text);if(msg.id&&pending.has(msg.id)){pending.get(msg.id)(msg);pending.delete(msg.id)}};
  const call=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.result?.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,300));return r.result?.result?.value};
  const shot=async file=>{const r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(file,Buffer.from(r.result.data,'base64'))};
  return {evaluate,call,shot,errors};
}
async function list(){try{return await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json()}catch{return []}}
async function waitFor(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){const v=await fn().catch(()=>null);if(v)return v;await sleep(300)}throw new Error('Tempo esgotado: '+label)}
async function api(method,route,{token,body}={}){const r=await fetch(API+route,{method,headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json().catch(()=>({}))}}

// Catálogo inventado: nomes e códigos fictícios (nenhum jogo de verdade).
function inventedCatalog(){
  const items=[];const add=(i,kind,hints,ext)=>items.push({id:'teste:'+kind+':'+i,title:(kind==='rom'?'ROM Inventada ':kind==='homebrew'?'Homebrew Inventado ':'Jogo Inventado ')+String(i).padStart(2,'0'),
    creator:'TEST'+String({game:10000,homebrew:20000,rom:30000}[kind]+i),serial:'TEST'+String({game:10000,homebrew:20000,rom:30000}[kind]+i),type:'jogos',contentKind:kind,platformHints:hints,cover:'',files:[{name:'arquivo-'+i+'.'+ext,size:1048576*(i+1),url:'https://example.invalid/'+i}],formats:[ext],totalSize:1048576*(i+1),addedAt:Date.now()-i*1000});
  for(let i=1;i<=14;i++)add(i,'game',['ps4'],'pkg');
  for(let i=1;i<=6;i++)add(i,'homebrew',['ps4'],'pkg');
  for(let i=1;i<=10;i++)add(i,'rom',['nes'],'nes');
  return items;
}

(async()=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-250-api-'));
  const server=spawn(process.execPath,[serverJs],{env:{...process.env,PORT:String(API_PORT),LUME_DB:path.join(dataDir,'db.json'),LUME_SESSION_SECRET:'teste-250-'+Date.now()},stdio:'ignore'});
  let child;
  try{
    for(let i=0;i<50;i++){try{if((await fetch(API+'/health')).ok)break}catch{}await sleep(100)}
    // contas inventadas
    const reg=async(email,profile)=>{const a=(await api('POST','/auth/register',{body:{email,password:'senha-de-teste-123'}})).data;if(profile){await api('PUT','/profile',{token:a.token,body:profile});await api('POST','/community/rules',{token:a.token})}return a};
    const bia=await reg('bia@teste.invalid',{nickname:'Bia Retrô',avatar:'lume-gato',bio:'Coleciono jogos de corrida.',favorite:'PS2',color:'#ff6fd0'});
    await reg('caio@teste.invalid',{nickname:'Caio',avatar:'lume-robo',bio:'Speedrun nas horas vagas.',favorite:'SNES',color:'#50fa7b'});
    await reg('duda@teste.invalid',{nickname:'Duda',avatar:'lume-foguete',favorite:'PS4',color:'#ffbe44'});
    await reg('eli@teste.invalid',{nickname:'Eli Escondido',listed:false});
    await reg('eu@teste.invalid',null);
    const meId=(await api('GET','/users',{token:bia.token})).data.users.find(u=>u.nickname==='Jogador Lume').id;
    await api('POST','/messages/send',{token:bia.token,body:{to:meId,text:'Oi! Vi que você também joga no Lume. Bora trocar dicas?'}});
    // app
    const catFile=path.join(out,'catalogo-inventado.json');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(catFile,JSON.stringify(inventedCatalog()));
    const profile=path.join(out,'perfil');fs.mkdirSync(profile,{recursive:true});
    const exe=process.env.LUME_APP_EXE;
    const electron=exe||require(path.join(root,'node_modules','electron'));
    child=spawn(electron,exe?['--remote-debugging-port='+PORT]:['.','--remote-debugging-port='+PORT],{cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:profile,LUME_CONVITE_CONTA:'0',LUME_API_URL:API,LUME_CATALOGO_TESTE:catFile},stdio:'ignore'});
    const target=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),30000,'janela');
    const m=await cdp(target.webSocketDebuggerUrl);await m.call('Runtime.enable');
    await m.call('Emulation.setDeviceMetricsOverride',{width:1600,height:950,deviceScaleFactor:1,mobile:false});
    await waitFor(()=>m.evaluate('Boolean(window.lumeNav&&window.lumeProfile&&window.desktop)'),30000,'tela');
    await m.evaluate("window.desktop.cloudLogin('eu@teste.invalid','senha-de-teste-123').then(()=>true)");
    await waitFor(()=>m.evaluate("!document.body.classList.contains('gate-on')&&window.lumeProfile.connected"),20000,'login');
    await m.evaluate("window.lumeNav.show('loja'),true");await sleep(1200);
    // ---------- cabeçalho
    const head=await m.evaluate(`(()=>{const bar=document.querySelector('.topbar');return {texto:bar.innerText,avatarSvg:Boolean(document.querySelector('#accountChip svg circle')),adicionar:Boolean(document.getElementById('openImport')),comunidade:Boolean(document.getElementById('openCommunity'))}})()`);
    step('Cabeçalho: avatar redondo, sem e-mail e sem "+ Adicionar"',head.avatarSvg&&!/@/.test(head.texto)&&!head.adicionar&&!/Adicionar/.test(head.texto),{texto:head.texto.replace(/\s+/g,' ')});
    step('Cabeçalho: aba Comunidade',head.comunidade);
    const imports=await m.evaluate("[...document.querySelectorAll('[data-open-import],#heroAdd,#openImport')].filter(b=>b.getClientRects().length).length");
    step('Nenhum botão de "adicionar/importar" à mostra',imports===0,imports);
    // ---------- Loja
    const loja=await m.evaluate(`(()=>{const sec=[...document.querySelectorAll('#lojaSections [data-loja-section]')].map(b=>b.textContent.replace(/\\s*\\d+$/,'').trim()+(b.getAttribute('aria-pressed')==='true'?'*':''));
      const chips=[...document.querySelectorAll('#lojaConsoles [data-loja-console]')].map(b=>b.textContent);const vis=e=>e&&e.getClientRects().length>0;
      return {sec,chips,consolesVisiveis:vis(document.getElementById('lojaConsoles')),maisFiltros:vis(document.getElementById('toggleFilters')),cards:document.querySelectorAll('#grid .media-card').length}})()`);
    step('Loja: só Jogos, Homebrew e emuladores e ROMs; abre em Jogos',loja.sec.join('|')==='Jogos*|Homebrew e emuladores|ROMs',loja.sec);
    step('Jogos: filtros de console à mostra, sem "Mais filtros"',loja.consolesVisiveis&&loja.chips.length>=4&&!loja.maisFiltros,loja.chips);
    step('Jogos mostra os jogos inventados',loja.cards===14,loja.cards);
    await m.shot(path.join(out,'250-1-loja-jogos.png'));
    await m.evaluate("document.querySelector('#lojaConsoles [data-loja-console]:nth-of-type(2)').click(),true");
    const chipSel=await m.evaluate("[...document.querySelectorAll('#lojaConsoles [aria-pressed=\"true\"]')].map(b=>b.textContent)");
    step('Escolher um console marca o chip',chipSel.length===1&&chipSel[0]!=='Todos',chipSel);
    await m.evaluate("document.querySelector('[data-loja-section=\"hbemu\"]').click(),true");await sleep(500);
    const hb=await m.evaluate("({consoles:document.getElementById('lojaConsoles').hidden,cards:document.querySelectorAll('#grid .media-card').length})");
    step('Homebrew e emuladores: sem filtros',hb.consoles&&hb.cards===6,hb);
    await m.shot(path.join(out,'250-2-loja-homebrew.png'));
    await m.evaluate("document.querySelector('[data-loja-section=\"roms\"]').click(),true");await sleep(500);
    const roms=await m.evaluate("({consoles:!document.getElementById('lojaConsoles').hidden,chips:document.querySelectorAll('#lojaConsoles [data-loja-console]').length,cards:document.querySelectorAll('#grid .media-card').length})");
    step('ROMs: filtros de console à mostra',roms.consoles&&roms.chips>=4&&roms.cards===10,roms);
    await m.shot(path.join(out,'250-3-loja-roms.png'));
    // ---------- perfil
    await m.evaluate("document.getElementById('accountChip').click(),true");
    await waitFor(()=>m.evaluate("document.getElementById('profileDialog').open&&!document.getElementById('profileDialog').dataset.loading&&document.querySelectorAll('#avatarGallery [data-avatar]').length"),10000,'perfil');
    const nAv=await m.evaluate("document.querySelectorAll('#avatarGallery [data-avatar]').length");
    step('Clicar no avatar abre o perfil com a galeria',nAv>=16,nAv);
    await m.evaluate(`(()=>{document.querySelector('#avatarGallery [data-avatar="lume-panda"]').click();document.getElementById('profileNickname').value='Jogador Teste';document.getElementById('profileAge').value='21';
      document.getElementById('profileBio').value='Fã de jogos antigos e de homebrew.';document.getElementById('profileFavorite').value='PS2';document.querySelector('#profileColors [data-color="#a35cff"]').click();return true})()`);
    await m.shot(path.join(out,'250-4-perfil.png'));
    await m.evaluate("document.getElementById('profileSave').click(),true");
    await waitFor(()=>m.evaluate("!document.getElementById('profileDialog').open"),10000,'salvar perfil');
    const me=(await api('GET','/users',{token:bia.token})).data.users.find(u=>u.id===meId);
    step('Perfil salvo NA CONTA (servidor): apelido, avatar, cor; idade não aparece para os outros',me?.nickname==='Jogador Teste'&&me.avatar==='lume-panda'&&me.color==='#a35cff'&&!('age' in me),me);
    const headAv=await m.evaluate("window.lumeProfile.profile.avatar");
    step('Avatar do cabeçalho muda na hora',headAv==='lume-panda',headAv);
    // ---------- Comunidade em salas (estilo mIRC)
    const caio=(await api('POST','/auth/login',{body:{email:'caio@teste.invalid',password:'senha-de-teste-123'}})).data;
    const m1=(await api('POST','/rooms/send',{token:bia.token,body:{room:'geral',text:'Boa noite, pessoal! Alguém jogando hoje? 🎮'}})).data.message;
    await api('POST','/rooms/send',{token:caio.token,body:{room:'geral',text:'Eu! Testando o emulador de PS2 novo.'}});
    await api('POST','/rooms/send',{token:caio.token,body:{room:'geral',text:'Ficou bem melhor com pixels inteiros 👌'}});
    await api('POST','/rooms/react',{token:caio.token,body:{room:'geral',id:m1.id,emoji:'👍'}});
    await api('POST','/rooms',{token:bia.token,body:{name:'Corrida retrô',topic:'Jogos de corrida antigos'}});
    await m.evaluate("window.lumeNav.show('comunidade'),true");
    // 2.6.0: primeira vez na Comunidade = tela de regras (aceitar uma vez); quem não é moderador não vê o botão Moderação
    await waitFor(()=>m.evaluate("!document.getElementById('communityRules').hidden&&document.querySelectorAll('#rulesList li').length>=6"),15000,'regras');
    const regras=await m.evaluate("({layout:document.querySelector('#communityPage .community-layout').hidden,mod:document.getElementById('communityMod').hidden})");
    step('Primeira vez: regras da Comunidade antes de entrar; sem botão de moderação',regras.layout===true&&regras.mod===true,regras);
    await m.shot(path.join(out,'250-0-regras.png'));
    await m.evaluate("document.getElementById('rulesAccept').click(),true");
    await waitFor(()=>m.evaluate("document.querySelectorAll('#roomMessages .room-msg').length>=3&&document.querySelectorAll('#communityUsers .person').length>=3"),15000,'sala Geral');
    const com=await m.evaluate(`({sala:document.getElementById('roomName').textContent,oficiais:[...document.querySelectorAll('#roomsOfficial .room-name')].map(e=>e.textContent),galera:[...document.querySelectorAll('#roomsUser .room-name')].map(e=>e.textContent),
      autores:[...document.querySelectorAll('#roomMessages .room-msg-head strong')].map(e=>e.textContent),aqui:[...document.querySelectorAll('#roomHere .person strong')].map(e=>e.textContent),
      todos:[...document.querySelectorAll('#communityUsers .person strong')].map(e=>e.textContent),reacao:[...document.querySelectorAll('#roomMessages .react-chip')].map(e=>e.textContent.trim()),
      texto:document.getElementById('communityPage').innerText,conversas:[...document.querySelectorAll('#communityConvList .conv-item strong')].map(e=>e.textContent),badge:document.getElementById('communityBadge').textContent})`);
    step('Comunidade abre na sala #Geral, com as 6 salas oficiais e as da galera',com.sala==='Geral'&&com.oficiais.join('|')==='Geral|Ajuda|Jogos antigos|PS4|Emuladores|Homebrew'&&com.galera.includes('Corrida retrô'),{oficiais:com.oficiais,galera:com.galera});
    step('Sala mostra as mensagens com apelido e a reação',com.autores.includes('Bia Retrô')&&com.autores.includes('Caio')&&com.reacao.includes('👍 1'),{autores:com.autores,reacao:com.reacao});
    step('"Na sala agora" e "Todo mundo" (sem quem saiu da lista)',com.aqui.includes('Bia Retrô')&&com.aqui.includes('Caio')&&['Bia Retrô','Caio','Duda'].every(n=>com.todos.includes(n))&&!com.todos.includes('Eli Escondido'),{aqui:com.aqui,todos:com.todos});
    step('Nenhum e-mail na Comunidade',!/@/.test(com.texto));
    step('Conversa privada da Bia aparece com não lida (aviso no cabeçalho)',com.conversas.includes('Bia Retrô')&&com.badge==='1',{conversas:com.conversas,aviso:com.badge});
    // mandar na sala com Enter (com emoji pelo seletor)
    await m.evaluate("document.querySelector('#roomForm [data-emoji-for]').click(),true");
    await m.evaluate("document.querySelector('#emojiPicker [data-emoji=\"🔥\"]').click(),true");
    await m.evaluate("(()=>{const t=document.getElementById('roomInput');t.focus();t.value='Oi galera, cheguei! '+t.value;return true})()");
    await m.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});await m.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    await sleep(1200);
    const geral=(await api('GET','/rooms/messages?r=geral',{token:bia.token})).data.messages;
    step('Mensagem na sala (com emoji) chega para os outros',geral.at(-1).text==='Oi galera, cheguei! 🔥'&&geral.at(-1).author.nickname==='Jogador Teste',geral.at(-1));
    // reagir pelo app
    await m.evaluate(`(()=>{const msg=[...document.querySelectorAll('#roomMessages .room-msg')].find(e=>e.textContent.includes('pixels inteiros'));msg.querySelector('[data-react-open]').click();return true})()`);
    await m.evaluate("document.querySelector('#emojiPicker [data-emoji=\"❤️\"]').click(),true");await sleep(900);
    const rx=(await api('GET','/rooms/messages?r=geral',{token:caio.token})).data.messages.find(x=>x.text.includes('pixels inteiros')).reactions;
    step('Reagir pelo app (❤️) aparece para os outros',rx.some(r=>r.emoji==='❤️'&&r.count===1),rx);
    await m.shot(path.join(out,'250-5-sala-geral.png'));
    // criar sala pelo app
    await m.evaluate("document.getElementById('roomCreateOpen').click();document.getElementById('roomCreateName').value='Jogos de luta';document.getElementById('roomCreateTopic').value='Combos e campeonatos';document.querySelector('#roomCreateForm button[type=submit]').click(),true");
    await waitFor(()=>m.evaluate("document.getElementById('roomName').textContent==='Jogos de luta'"),10000,'sala criada');
    const nova=(await api('GET','/rooms',{token:bia.token})).data.rooms.find(r=>r.name==='Jogos de luta');
    step('Criar sala pelo app (a sala abre e aparece para todos)',Boolean(nova)&&nova.topic==='Combos e campeonatos',nova);
    await m.evaluate("window.lumeCommunity.openRoom('geral'),true");await sleep(800);
    // privado: clicar na Bia
    await m.evaluate("document.querySelector('#communityConvList .conv-item').click(),true");
    await waitFor(()=>m.evaluate("document.querySelectorAll('#chatMessages .msg').length>=1"),10000,'conversa');
    await m.evaluate("(()=>{const t=document.getElementById('chatInput');t.focus();t.value='Bora! Gosto de homebrew também.';return true})()");
    await m.call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});await m.call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    await sleep(1500);
    const th=(await api('GET','/messages/with?u='+meId,{token:bia.token})).data.messages.map(x=>(x.mine?'Bia: ':'Eu: ')+x.text);
    step('Responder com Enter chega na outra conta',th.at(-1)==='Eu: Bora! Gosto de homebrew também.',th);
    await sleep(1200);
    const badge2=await m.evaluate("document.getElementById('communityBadge').hidden");
    step('Depois de ler, o aviso de não lida some',badge2===true);
    await api('POST','/messages/send',{token:bia.token,body:{to:meId,text:'Mensagem nova enquanto a conversa está aberta'}});
    await waitFor(()=>m.evaluate("[...document.querySelectorAll('#chatMessages .msg p')].some(p=>p.textContent.includes('Mensagem nova'))"),12000,'mensagem nova');
    step('Mensagem nova aparece sozinha com a conversa aberta',true);
    await m.shot(path.join(out,'250-6-conversa.png'));
    await m.evaluate("window.confirm=()=>true;document.getElementById('chatBlock').click(),true");await sleep(1200);
    const blocked=await api('POST','/messages/send',{token:bia.token,body:{to:meId,text:'oi?'}});
    step('Bloquear pelo app impede novas mensagens',blocked.status===403,blocked.data);
    step('Sem erros de JavaScript',m.errors.length===0,m.errors.slice(0,3));
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{fs.writeFileSync(path.join(out,'resultado-250.json'),JSON.stringify(report,null,2));try{child?.kill()}catch{};server.kill();fs.rmSync(dataDir,{recursive:true,force:true})}
  console.log(failures?failures+' falha(s).':'TESTE 2.5.0 OK');
  process.exit(failures?1:0);
})();
