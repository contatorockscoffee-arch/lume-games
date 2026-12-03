// 2.6.0: moderação da Comunidade no app. Servidor lume-api LOCAL com LUME_ADMIN_IDS = id da conta moderadora (inventada).
// Contas *@teste.invalid; catálogo inventado. Uso: node test/test-moderacao-260.js [pasta-de-saida]
//   LUME_API_SERVER=<server.js> (padrão ../lume-api-repo/cloud/server.js)   LUME_APP_EXE=<exe> testa o empacotado
const {spawn}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const root=path.join(__dirname,'..');
const out=path.resolve(process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-260-')));
const serverJs=path.resolve(process.env.LUME_API_SERVER||path.join(root,'..','lume-api-repo','cloud','server.js'));
const PORT=9371,API_PORT=31000+Math.floor(Math.random()*9000),API='http://127.0.0.1:'+API_PORT;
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

(async()=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'lume-260-api-'));
  const SECRET='teste-260-'+Date.now();let server=null,child;
  async function startServer(extra={}){if(server){server.kill();await sleep(300)}server=spawn(process.execPath,[serverJs],{env:{...process.env,PORT:String(API_PORT),LUME_DB:path.join(dataDir,'db.json'),LUME_SESSION_SECRET:SECRET,...extra},stdio:'ignore'});for(let i=0;i<50;i++){try{if((await fetch(API+'/health')).ok)return}catch{}await sleep(100)}}
  try{
    await startServer();
    const reg=async(email,profile)=>{const a=(await api('POST','/auth/register',{body:{email,password:'senha-de-teste-123'}})).data;if(profile){await api('PUT','/profile',{token:a.token,body:profile});await api('POST','/community/rules',{token:a.token})}return a};
    const mod=await reg('moderador@teste.invalid',null);
    const modId=(await api('GET','/profile',{token:mod.token})).data.account.id;
    await startServer({LUME_ADMIN_IDS:modId});   // moderador = id da conta, nunca e-mail
    await api('PUT','/profile',{token:mod.token,body:{nickname:'Moderação Lume',avatar:'lume-coroa',color:'#ffbe44'}});
    const bia=await reg('bia@teste.invalid',{nickname:'Bia Retrô',avatar:'lume-gato',color:'#ff6fd0'});
    const caio=await reg('caio@teste.invalid',{nickname:'Caio',avatar:'lume-robo',color:'#50fa7b'});
    const biaId=(await api('GET','/users',{token:caio.token})).data.users.find(u=>u.nickname==='Bia Retrô').id;
    // Bia ofende na Geral (o filtro troca o palavrão por asteriscos); Caio denuncia
    const ofensa=(await api('POST','/rooms/send',{token:bia.token,body:{room:'geral',text:'Que jogo porra nenhuma, vocês são uns otários'}})).data.message;
    await api('POST','/rooms/send',{token:caio.token,body:{room:'geral',text:'Calma aí, Bia. Aqui todo mundo se respeita.'}});
    await api('POST','/reports',{token:caio.token,body:{kind:'sala',room:'geral',id:ofensa.id,reason:'ofensa',note:'Ofendeu todo mundo na Geral'}});
    await api('POST','/reports',{token:caio.token,body:{kind:'perfil',user:biaId,reason:'improprio'}});
    // app (logado como a conta moderadora)
    const catFile=path.join(out,'catalogo-inventado.json');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(catFile,'[]');
    const profile=path.join(out,'perfil');fs.mkdirSync(profile,{recursive:true});
    const exe=process.env.LUME_APP_EXE;
    child=spawn(exe||require(path.join(root,'node_modules','electron')),exe?['--remote-debugging-port='+PORT]:['.','--remote-debugging-port='+PORT],{cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:profile,LUME_CONVITE_CONTA:'0',LUME_API_URL:API,LUME_CATALOGO_TESTE:catFile},stdio:'ignore'});
    const target=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),30000,'janela');
    const m=await cdp(target.webSocketDebuggerUrl);await m.call('Runtime.enable');
    await m.call('Emulation.setDeviceMetricsOverride',{width:1600,height:950,deviceScaleFactor:1,mobile:false});
    await waitFor(()=>m.evaluate('Boolean(window.lumeNav&&window.lumeModeration&&window.desktop)'),30000,'tela');
    await m.evaluate("window.desktop.cloudLogin('moderador@teste.invalid','senha-de-teste-123').then(()=>true)");
    await waitFor(()=>m.evaluate("!document.body.classList.contains('gate-on')&&window.lumeProfile.connected"),20000,'login');
    await m.evaluate("window.lumeNav.show('comunidade'),true");
    await waitFor(()=>m.evaluate("!document.getElementById('communityRules').hidden&&document.querySelectorAll('#rulesList li').length>=6"),15000,'regras');
    await m.shot(path.join(out,'260-1-regras.png'));
    const rulesText=await m.evaluate("[...document.querySelectorAll('#rulesList li')].map(l=>l.textContent)");
    step('Tela de regras antes de entrar (6 regras)',rulesText.length===6&&/Respeite/.test(rulesText[0]),rulesText[0]);
    await m.evaluate("document.getElementById('rulesAccept').click(),true");
    await waitFor(()=>m.evaluate("document.querySelectorAll('#roomMessages .room-msg').length>=2"),15000,'sala depois de aceitar');
    step('Aceitar as regras abre a Comunidade (e fica salvo na conta)',(await api('GET','/community/rules',{token:mod.token})).data.accepted===true);
    const sala=await m.evaluate("({texto:[...document.querySelectorAll('#roomMessages .room-msg-body p')].map(p=>p.textContent),mod:!document.getElementById('communityMod').hidden,badge:document.getElementById('modBadge').textContent})");
    step('Palavrão aparece com asteriscos na sala',sala.texto.includes('Que jogo p**** nenhuma, vocês são uns o******'),sala.texto);
    step('Conta moderadora vê o botão Moderação com 2 denúncias',sala.mod&&sala.badge==='2',sala);
    // denunciar pelo app (a mensagem do Caio)
    await m.evaluate("(()=>{const msg=[...document.querySelectorAll('#roomMessages .room-msg')].find(e=>e.textContent.includes('Calma aí'));msg.querySelector('[data-report-room]').click();return true})()");
    await waitFor(()=>m.evaluate("document.getElementById('reportDialog').open"),5000,'janela de denúncia');
    await m.evaluate("document.querySelector('#reportReasons input[value=\"spam\"]').checked=true;document.getElementById('reportNote').value='Teste de denúncia pelo app';true");
    await m.shot(path.join(out,'260-2-denunciar.png'));
    await m.evaluate("document.getElementById('reportSend').click(),true");
    await waitFor(()=>m.evaluate("!document.getElementById('reportDialog').open"),8000,'enviar denúncia');
    const reps=(await api('GET','/mod/reports',{token:mod.token})).data;
    step('Denunciar pelo app chega na moderação (motivo e detalhes)',reps.open===3&&reps.reports.some(r=>r.reason==='spam'&&r.note==='Teste de denúncia pelo app'),{abertas:reps.open});
    // painel
    await m.evaluate("document.getElementById('communityMod').click(),true");
    await waitFor(()=>m.evaluate("document.getElementById('modDialog').open&&document.querySelectorAll('#modReports .mod-card').length>=3"),10000,'painel');
    const painel=await m.evaluate("({cards:document.querySelectorAll('#modReports .mod-card').length,texto:document.getElementById('modReports').innerText})");
    step('Painel mostra as denúncias com o texto denunciado e quem foi denunciado',painel.cards===3&&painel.texto.includes('vocês são uns o******')&&painel.texto.includes('Bia Retrô')&&!/@/.test(painel.texto),{cards:painel.cards});
    await m.shot(path.join(out,'260-3-painel.png'));
    await m.evaluate("window.prompt=()=>'Ofensas na Geral';true");
    const cardSel=`[...document.querySelectorAll('#modReports .mod-card')].find(c=>c.textContent.includes('vocês são uns'))`;
    await m.evaluate(`${cardSel}.querySelector('[data-mod-del]').click(),true`);await sleep(900);
    step('Apagar mensagem pelo painel',!(await api('GET','/rooms/messages?r=geral',{token:caio.token})).data.messages.some(x=>x.id===ofensa.id));
    await m.evaluate(`(()=>{const s=${cardSel}.querySelector('[data-mod-mute]');s.value='60';s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);await sleep(900);
    const mutedTry=await api('POST','/rooms/send',{token:bia.token,body:{room:'geral',text:'oi'}});
    step('Silenciar por 1 hora pelo painel',mutedTry.status===403&&/silenciad/.test(mutedTry.data.error),mutedTry.data);
    await m.evaluate(`${cardSel}.querySelector('[data-mod-ban]').click(),true`);await sleep(900);
    const bannedTry=await api('GET','/rooms',{token:bia.token});
    step('Banir pelo painel',bannedTry.status===403&&bannedTry.data.banned===true,bannedTry.data);
    await m.evaluate(`${cardSel}.querySelector('[data-mod-resolve]').click(),true`);await sleep(900);
    const after=(await api('GET','/mod/reports',{token:mod.token})).data;
    step('Marcar como resolvida',after.open===2,after.open);
    await m.evaluate("document.querySelector('[data-mod-tab=\"users\"]').click(),true");
    await waitFor(()=>m.evaluate("document.querySelectorAll('#modUsers .mod-card').length>=3"),8000,'pessoas');
    const pessoas=await m.evaluate("document.getElementById('modUsers').innerText");
    step('Aba Pessoas mostra o estado (banida, silenciada, denúncias)',/Bia Retrô/.test(pessoas)&&/banida/.test(pessoas)&&/silenciada/.test(pessoas)&&/denúncia/.test(pessoas));
    await m.shot(path.join(out,'260-4-pessoas.png'));
    await m.evaluate("(()=>{const card=[...document.querySelectorAll('#modUsers .mod-card')].find(c=>c.textContent.includes('Caio'));card.querySelector('[data-mod-unlist]').click();return true})()");await sleep(900);
    step('Tirar perfil da lista pelo painel',!(await api('GET','/users',{token:bia.token}).catch(()=>({data:{users:[]}}))).data?.users?.some?.(u=>u.nickname==='Caio')&&(await api('GET','/mod/users?q=caio',{token:mod.token})).data.users[0].hidden===true);
    await m.evaluate("document.querySelector('[data-close-mod]').click(),true");
    // perfil mostra o ID da conta (para configurar LUME_ADMIN_IDS)
    await m.evaluate("document.getElementById('accountChip').click(),true");
    await waitFor(()=>m.evaluate("document.getElementById('profileDialog').open&&!document.getElementById('profileDialog').dataset.loading"),10000,'perfil');
    step('Perfil mostra o ID da conta',await m.evaluate("document.getElementById('profileAccountId').textContent")===modId);
    await m.evaluate("document.querySelector('[data-close-profile]').click(),true");
    // o que a pessoa banida vê no app (entra com a conta da Bia, banida acima)
    await m.evaluate("window.lumeNav.show('loja'),window.desktop.cloudLogout().then(()=>true)");await sleep(800);
    await m.evaluate("window.desktop.cloudLogin('bia@teste.invalid','senha-de-teste-123').then(()=>true)");
    await waitFor(()=>m.evaluate("!document.body.classList.contains('gate-on')&&window.lumeProfile.connected"),20000,'login da Bia');
    await sleep(800);await m.evaluate("window.lumeNav.show('comunidade'),true");
    await waitFor(()=>m.evaluate("!document.getElementById('communityRules').hidden&&/banida/.test(document.getElementById('communityRules').innerText)"),15000,'aviso de banida');
    const ban=await m.evaluate("({texto:document.getElementById('communityRules').innerText,layout:document.querySelector('#communityPage .community-layout').hidden,mod:document.getElementById('communityMod').hidden})");
    step('Conta banida vê o aviso (com o motivo) e não vê as salas nem a moderação',/Ofensas na Geral/.test(ban.texto)&&ban.layout&&ban.mod,ban);
    await m.shot(path.join(out,'260-5-banida.png'));
    step('Sem erros de JavaScript',m.errors.length===0,m.errors.slice(0,3));
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{fs.writeFileSync(path.join(out,'resultado-260.json'),JSON.stringify(report,null,2));try{child?.kill()}catch{};server?.kill();fs.rmSync(dataDir,{recursive:true,force:true})}
  console.log(failures?failures+' falha(s).':'TESTE 2.6.0 OK');
  process.exit(failures?1:0);
})();
