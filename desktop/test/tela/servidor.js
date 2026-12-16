// Abre desktop/app num navegador comum, sem Electron: o preload.js de verdade, com um ipcMain de mentira atrás.
// Conta, Comunidade e catálogo do dono usam o cloud/server.js de verdade, local, com pessoas inventadas. O resto responde com dados.js.
// Nunca entrega arquivo de catálogo. Uso: node test/tela/servidor.js   e abrir /index.html?cenario=dono
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process');
const dados=require('./dados'),{createCloudSync}=require('../../cloud-sync'),{createAcervo}=require('../../acervo'),{createContaCatalogo}=require('../../conta-catalogo');
const desktop=path.join(__dirname,'..','..'),app=path.join(desktop,'app');
const TIPOS={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',webp:'image/webp',woff2:'font/woff2',ttf:'font/ttf',wav:'audio/wav',json:'application/json',wasm:'application/wasm'};
// só estes tipos e nunca as pastas de catálogo, capas ou banco
const proibido=rel=>/(^|\/)(lume-catalogs|catalogs|db|capas)(\/|$)/i.test(rel)||(/\.json$/i.test(rel)&&rel!=='retro/consoles/creditos.json')||!TIPOS[path.extname(rel).slice(1).toLowerCase()];
const CENARIOS={
  dono:{conta:'dono@teste.invalid',dono:true,itens:60,jogos:40,guardado:true},
  comum:{conta:'eu@teste.invalid',itens:60,jogos:40,guardado:true},
  saiu:{itens:60,jogos:40},
  vazio:{conta:'novo@teste.invalid',itens:0,jogos:0},
  muitos:{conta:'eu@teste.invalid',itens:20000,jogos:20000,guardado:true},
  erros:{conta:'eu@teste.invalid',itens:60,jogos:40,guardado:true,erros:true}
};
const SENHA='senha-de-teste-123',dorme=ms=>new Promise(r=>setTimeout(r,ms));
async function cria({porta=0}={}){
  const pasta=fs.mkdtempSync(path.join(os.tmpdir(),'lume-tela-'));
  // ---------- servidor da conta
  const portaApi=await(await import('../../../cloud/test-porta.mjs')).portaLivre(),API='http://127.0.0.1:'+portaApi;let filho;
  const sobe=async(admin='')=>{
    if(filho){const fim=new Promise(r=>filho.once('exit',r));filho.kill();await fim}
    filho=spawn(process.execPath,[path.join(desktop,'..','cloud','server.js')],{stdio:'ignore',env:{...process.env,PORT:String(portaApi),LUME_DB:path.join(pasta,'db.json'),LUME_SAVES_DIR:path.join(pasta,'saves'),LUME_CATALOG_DIR:path.join(pasta,'cat'),LUME_MESSAGES_DIR:path.join(pasta,'msg'),LUME_ARCHIVE_DIR:path.join(pasta,'arq'),
      LUME_SESSION_SECRET:'tela-de-teste',LUME_FLOOD_PER_10S:'1000',LUME_ADMIN_IDS:admin,LUME_GITHUB_API:'http://127.0.0.1:9'}});
    for(let i=0;i<60;i++){try{if((await fetch(API+'/health')).ok)return}catch{}await dorme(100)}
    throw new Error('O servidor da conta não subiu.');
  };
  const api=async(method,rota,token,body)=>(await fetch(API+rota,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined})).json();
  await sobe();
  const pessoa=async(email,profile)=>{
    const a=await api('POST','/auth/register','',{email,password:SENHA});
    if(profile){await api('PUT','/profile',a.token,{nickname:profile[0],avatar:'lume-'+profile[1],favorite:profile[2],color:profile[3],bio:'Pessoa inventada.'});await api('POST','/community/rules',a.token,{})}
    return {...a,eu:(await api('GET','/me',a.token)).user};
  };
  const dono=await pessoa('dono@teste.invalid',['Dono Teste','robo','PS2','#63e6ff']),eu=await pessoa('eu@teste.invalid',['Jogador Teste','panda','SNES','#a35cff']);await pessoa('novo@teste.invalid');
  const gente=[];for(let i=0;i<10;i++)gente.push(await pessoa('pessoa'+i+'@teste.invalid',[i===4?'Pessoa Com Um Nome Compri':'Pessoa '+(i+1),['gato','raposa','lua','alien'][i%4],['PS2','PS4','GBA'][i%3],['#ff6fd0','#50fa7b','#ffbe44'][i%3]]));
  await sobe(dono.eu.id);
  for(let i=0;i<24;i++)await api('POST','/rooms/send',gente[i%4].token,{room:'geral',text:i%7===3?'Uma mensagem inventada bem mais comprida, para ver a linha quebrar no meio da conversa sem empurrar nada para fora do lugar. '.repeat(2):'Mensagem inventada '+(i+1)});
  for(const p of gente.slice(0,6))await api('GET','/rooms/messages?r=geral',p.token);
  for(const alvo of [dono,eu])for(const p of gente.slice(0,3))await api('POST','/messages/send',p.token,{to:alvo.eu.id,text:'Oi! Vamos jogar hoje?'});
  const msgs=(await api('GET','/rooms/messages?r=geral',eu.token)).messages||[];
  for(const [i,m] of msgs.slice(0,3).entries())await api('POST','/reports',gente[5+i].token,{kind:'sala',room:'geral',id:m.id,reason:'spam',note:i?'':'Observação inventada.'});

  // ---------- processo principal de mentira, um por cenário
  const mundos=new Map();
  const mundo=nome=>{if(!mundos.has(nome))mundos.set(nome,criaMundo(nome));return mundos.get(nome)};
  async function criaMundo(nome){
    const c=CENARIOS[nome]||CENARIOS.comum,tratadores=new Map(),ouvintes=new Set(),pastaDele=path.join(pasta,'perfil-'+nome),enviados=[];
    const m={c,tratadores,ouvintes,enviados,catalogo:dados.catalogo(c.itens),biblioteca:dados.biblioteca(c.jogos),chamadas:[]};
    const manda=m.manda=(canal,valor)=>{for(const r of ouvintes)r.write('data: '+JSON.stringify([canal,valor])+'\n\n')};
    const trata=(canal,f)=>tratadores.set(canal,(...a)=>f(...a)),falha=t=>{throw new Error(t)};
    process.env.LUME_API_URL=API;
    const cloud=createCloudSync({app:{getPath:()=>pastaDele},ipcMain:{handle:(canal,f)=>tratadores.set(canal,(...a)=>f({},...a))},send:manda});cloud.register();
    const acervo=createAcervo({pasta:()=>path.join(pastaDele,'acervo')}),lista=createContaCatalogo({pasta:()=>path.join(pastaDele,'acervo'),cloud,lista:acervo.dados,guarda:acervo,avisar:manda,nomePc:()=>'PC Teste'});
    if(c.conta)await tratadores.get('cloud-login')({email:c.conta,password:SENHA});
    const torrents=c.guardado?[{id:'torrent:1',name:'Torre Sem Fim',progress:.42,downloaded:1.3e9,total:3.1e9,speed:8.4e6,peers:12,paused:false,done:false,error:'',extract:true,extractState:'',extractPath:'',extractError:''},{id:'torrent:2',name:dados.LONGO,progress:0,downloaded:0,total:0,speed:0,peers:0,paused:false,done:false,error:'Não foi possível obter os metadados: nenhum peer respondeu.',extract:false,extractState:'',extractPath:'',extractError:''}]:[];
    const pronto=id=>['ps3'].includes(id)?{ok:false,need:'firmware'}:['segacd','pcfx','pcenginecd','ps2','xbox'].includes(id)?{ok:false,need:'bios'}:{ok:true};
    // ---------- TV (3.4.0): lista inventada no processo principal de verdade (desktop/tv.js), sem internet
    if(c.conta){
      const {createTv}=require('../../tv'),tv=createTv({pasta:()=>path.join(pastaDele,'tv-pasta'),fetch:async()=>new Response(dados.listaTv())});
      const pronta=tv.adiciona({nome:'Lista Teste',url:'http://example.com/lista.m3u'});
      trata('tv-listas',async()=>{await pronta;return {listas:await tv.listas(),conta:false,pagina:''}});
      trata('tv-canais',async id=>{await pronta;return tv.canais(id)});trata('tv-resumo',async id=>{await pronta;return tv.resumo(id)});
      trata('tv-secao',async p=>{await pronta;return tv.secao(p||{})});trata('tv-serie',async(id,k)=>{await pronta;return tv.serie(id,k)});
      trata('tv-tela-cheia',()=>true);
    }
    let controle='auto',botoes={},video={};
    const simples={
      'read-test-catalog':()=>m.catalogo,'library-info':()=>({root:'C:\\Lume Teste',pkg:'C:\\Lume Teste\\pkg',homebrew:'C:\\Lume Teste\\homebrew',roms:'C:\\Lume Teste\\roms'}),
      'retro-library':()=>m.biblioteca,'retro-cover':()=>'','retro-play':()=>({ok:true}),'retro-player-info':()=>({id:'1',console:'snes',consoleName:'Super Nintendo',core:'snes9x',title:c.erros?dados.LONGO:'Vale das Marés',file:'jogo.sfc',romUrl:'',biosUrl:'',gameNumber:1,hasState:true,video:{scale:0,intro:true},videoSupport:{scales:[0,1,2]},hasBios:false,som:{volume:4,mudo:false}}),
      'retro-player-cover':()=>'','retro-state-list':()=>Array.from({length:8},(_,i)=>({slot:i+1,time:i%3?0:1765000000000-i*864e5,thumb:i%3?'':m.foto||''})),'retro-state-write':(_d,slot)=>{m.salvou=slot;return true},
      'retro-credits':()=>JSON.parse(fs.readFileSync(path.join(app,'retro','consoles','creditos.json'),'utf8')),
      'retro-ready':pronto,'retro-controls':()=>({modo:controle,efetivo:'teclado',pad:''}),'retro-controls-set':v=>({modo:controle=v,efetivo:v==='controle'?'controle':'teclado',pad:''}),
      'retro-video-get':()=>Object.fromEntries(m.biblioteca.consoles.map(x=>[x.id,{scale:0,intro:true,...video[x.id],support:x.video}])),'retro-video-set':(id,p)=>video[id]={...video[id],...p},
      'retro-buttons-get':()=>botoes,'retro-buttons-set':v=>botoes=v,'retro-source-unknown':()=>['arquivo-estranho.dat','outro.xyz'],'retro-scan-pick':()=>({path:'D:\\Jogos Teste'}),
      'retro-scan-run':async()=>{for(let i=1;i<4;i++){manda('retro-scan-progress',{path:'D:\\Jogos Teste',files:i*20,found:i*2});await dorme(60)}return {ok:true,path:'D:\\Jogos Teste',found:6,byConsole:{snes:4,ps1:2},unknownCount:2,unknownExamples:['arquivo-estranho.dat'],stats:{}}},
      'check-local-copies':l=>(l||[]).map((_,i)=>i!==1),'show-local-copy':()=>true,'torrent-list':()=>torrents,
      'torrent-pause':id=>{const t=torrents.find(x=>x.id===id);t.paused=true;manda('torrent-progress',t);return true},'torrent-resume':id=>{const t=torrents.find(x=>x.id===id);t.paused=false;manda('torrent-progress',t);return true},
      'torrent-remove':id=>{const i=torrents.findIndex(x=>x.id===id);if(i>=0)torrents.splice(i,1);manda('torrent-progress',{id,removed:true});return true},'torrent-add':()=>({id:'torrent:'+Date.now()}),
      'app-update-state':()=>({state:c.dono?'ready':'idle',current:'9.9.0',version:'9.9.1',mode:'teste'}),'app-update-check':()=>({state:'current',current:'9.9.0',mode:'teste'}),
      'archive-auth-status':()=>({authenticated:Boolean(c.dono),loggedIn:Boolean(c.dono)}),'pick-download-folder':()=>'C:\\Lume Teste\\Outra pasta','game-metadata':()=>[],
      'ftpm-local-places':()=>[{name:'Este PC',path:''},{name:'Downloads',path:'C:\\Lume Teste'}],
      'ftpm-local-list':()=>({folder:'C:\\Lume Teste',parent:'C:\\',entries:[{name:'saves',type:'folder',size:0,modifiedAt:'2026-01-02T10:00:00Z'},...[0,1,2,3,4,5,6,7,8].map(i=>({name:i===2?dados.LONGO+'.pkg':'arquivo-'+i+'.pkg',type:'file',size:(i+1)*7e7,modifiedAt:'2026-01-02T10:00:00Z'}))]}),
      'ftpm-remote-list':(x)=>c.erros?falha('O PS4 não respondeu. Confira se o FTP está ligado.'):{folder:x?.folder||'/',parent:'/',entries:[{name:'data',type:'folder',size:0,modifiedAt:'2026-01-02T10:00:00Z'},{name:'mnt',type:'folder',size:0,modifiedAt:''},{name:'jogo-teste.pkg',type:'file',size:5e8,modifiedAt:'2026-01-02T10:00:00Z'}]},
      'ftpm-queue':()=>[],'ftp-test':()=>c.erros?falha('O PS4 não respondeu.'):{ok:true,message:'PS4 conectado com sucesso.'},
      'rp-consoles':()=>c.guardado?[{id:'AA',name:'PS4 Teste',nickname:'PS4 da Sala',host:'192.0.2.4',state:'ligado',registered:true,canWake:true,type:'PS4'},{id:'BB',name:'PS4 Teste 2',nickname:'',host:'192.0.2.5',state:'repouso',registered:false,canWake:false,type:'PS4'}]:[],'rp-session':()=>({active:false}),
      'bt-procurar':()=>c.erros?{ok:false,erro:'Nenhum Bartop respondeu.'}:{ok:true,lista:c.guardado?[{id:'cc',host:'192.0.2.6',porta:1,versao:'1.1.0',autorizado:true},{id:'dd',host:'192.0.2.7',porta:1,versao:'1.1.0',autorizado:false}]:[]},'bt-fechar':()=>({ok:true}),
      'loja-info-read':()=>({}),'loja-info-fill':()=>({total:0}),'loja-info-stats':()=>({prontas:12,traduzir:3,semFonte:4,retomaEm:0}),
      'catalog-validation-state':()=>({report:null,running:false,progress:null}),'capas-pacote-estado':()=>({ativo:false,dono:Boolean(c.dono),total:0}),'capas-lookup':()=>({}),
      'owner-status':()=>({owner:Boolean(c.dono),origem:c.dono?'conta':'',pasta:'C:\\Lume Teste\\capas',contagem:c.dono?{total:40,auto:30,manual:4,gerada:6,imagens:34}:null}),'owner-state':()=>({}),'owner-auto':()=>({total:0}),'owner-capas-catalogo':()=>({total:0}),
      'owner-candidates':()=>({store:[],libretro:[],wiki:[]}),'big-picture':on=>({on:Boolean(on)}),'sala-estado':()=>({ativo:false,comWindows:false,podeComWindows:true,temKodi:true}),'sala-modo':on=>({ativo:Boolean(on),comWindows:false,podeComWindows:true,temKodi:true}),'sala-abrir':()=>({ok:true}),'download-file':()=>c.erros?falha('O servidor respondeu 404.'):new Promise(()=>{}),'download-extract':()=>({ok:true}),
      'cancel-download':()=>({ok:true}),'pause-download':()=>({ok:true}),'discard-partial':()=>({ok:true}),'open-external':()=>true,'admin-varrer':()=>({itens:[]}),'export-catalog':()=>({ok:true}),'export-ps4-catalog':()=>({ok:true})
    };
    Object.assign(simples,{'acervo-ler':()=>{const conta=lista.inicio();return {...acervo.ler(),conta}},'acervo-gravar':t=>acervo.gravar(t),'acervo-gravar-ja':t=>acervo.gravar(t),'conta-catalogo':(acao,a)=>acao==='responder'?lista.responder(a.escolha):lista.pedido(acao,a||{}),
      'capas-diagnostico':()=>({})});
    for(const [canal,f] of Object.entries(simples))trata(canal,f);
    return m;
  }
  const PONTE=fs.readFileSync(path.join(__dirname,'ponte.js'),'utf8');
  const servidor=http.createServer(async(req,res)=>{
    const u=new URL(req.url,'http://x'),envia=(s,t,c)=>{res.writeHead(s,{'content-type':t,'cache-control':'no-store'});res.end(c)};
    try{
      if(u.pathname==='/ipc'){
        let s='';for await(const p of req)s+=p;const {canal,args}=JSON.parse(s),m=await mundo(u.searchParams.get('cenario')),f=m.tratadores.get(canal);m.chamadas.push([canal,args]);
        if(!f){m.semResposta=m.semResposta||new Set();m.semResposta.add(canal);return envia(200,TIPOS.json,'{"valor":null}')}
        try{return envia(200,TIPOS.json,JSON.stringify({valor:await f(...args)??null}))}catch(e){return envia(200,TIPOS.json,JSON.stringify({erro:e.message}))}
      }
      if(u.pathname==='/eventos'){const m=await mundo(u.searchParams.get('cenario'));res.writeHead(200,{'content-type':'text/event-stream'});res.write(':\n\n');m.ouvintes.add(res);req.on('close',()=>m.ouvintes.delete(res));return}
      if(u.pathname==='/ponte.js'){
        const c=CENARIOS[u.searchParams.get('cenario')]||{};
        return envia(200,TIPOS.js,'window.__guardado='+JSON.stringify(c.guardado?dados.guardado():{})+';\n'+PONTE.replace('/*PRELOAD*/',()=>fs.readFileSync(path.join(desktop,u.searchParams.get('qual')==='retro'?'retro-preload.js':'preload.js'),'utf8')));
      }
      const rel=decodeURIComponent(u.pathname).replace(/^\/+/,'')||'index.html',arq=path.join(app,rel);
      if(proibido(rel)||!path.resolve(arq).startsWith(path.resolve(app)+path.sep)||!fs.existsSync(arq))return envia(404,'text/plain','não');
      let corpo=fs.readFileSync(arq);
      if(/\.html$/.test(rel))corpo=String(corpo).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/i,'').replace('<head>','<head><script src="/ponte.js'+(u.search||'?cenario=comum')+(/retro\//.test(rel)?'&qual=retro':'')+'"></script>');
      envia(200,TIPOS[path.extname(rel).slice(1).toLowerCase()],corpo);
    }catch(e){envia(500,'text/plain',e.stack)}
  });
  await new Promise(r=>servidor.listen(porta,'127.0.0.1',r));
  const fala=text=>api('POST','/rooms/send',gente[1].token,{room:'geral',text});
  return {fala,url:'http://127.0.0.1:'+servidor.address().port,mundo,CENARIOS,async fecha(){servidor.closeAllConnections();servidor.close();filho.kill();await dorme(200);try{fs.rmSync(pasta,{recursive:true,force:true})}catch{}}};
}
module.exports={cria,CENARIOS};
if(require.main===module)cria({porta:Number(process.env.PORTA)||8123}).then(s=>console.log(Object.keys(CENARIOS).map(c=>s.url+'/index.html?cenario='+c).join('\n')));
