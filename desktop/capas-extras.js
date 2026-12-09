// 3.1.3: mais fontes de capa, OPCIONAIS. Cada uma só é usada quando o dono cadastra a conta dela; sem conta, é pulada.
//   IGDB (Twitch)  → capas pelo nome, de preferência do mesmo console. Token "client credentials", guardado até vencer.
//   SteamGridDB    → capas pelo nome (bom para PC e PS4).
//   ScreenScraper  → capas de jogos retrô pelo nome + sistema. Muito rígido: um pedido por vez, com pausa entre eles.
// Só vale o resultado cujo nome bate com o do jogo (mesma regra do libretro: choose() do loja-covers.js), nunca o primeiro qualquer.
// Site ocupado (429/430/503) ou sem internet = "passageira": a fonte fica pausada um tempo e o item é procurado de novo depois.
// As contas vêm das variáveis LUME_* (workflow das capas) ou do arquivo cifrado que o dono preenche em Ajustes (main.js).
// Elas nunca vão para o log, para o banco de capas nem para o pacote: só para a API da própria fonte.
const fs=require('fs');
const path=require('path');
const {choose,prepareIndex}=require('./loja-covers');
const {retryAfter}=require('./capas-falhas');

const TEST_BASE=/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.LUME_LOJA_CAPAS_TESTE||'')?process.env.LUME_LOJA_CAPAS_TESTE:'';
const UA='Lume-Homebrew-Desktop/3.1 (capas do dono)';
const MIN=60e3,HORA=60*MIN;
const CAMPOS=['sgdbKey','igdbId','igdbSecret','ssDevId','ssDevPass','ssUser','ssPass'];
const AMBIENTE={sgdbKey:'LUME_STEAMGRIDDB_KEY',igdbId:'LUME_IGDB_ID',igdbSecret:'LUME_IGDB_SECRET',ssDevId:'LUME_SS_DEVID',ssDevPass:'LUME_SS_DEVPASS',ssUser:'LUME_SS_USER',ssPass:'LUME_SS_PASS'};
const NOMES={igdb:'IGDB',steamgriddb:'SteamGridDB',screenscraper:'ScreenScraper'};

// Plataformas do IGDB e sistemas do ScreenScraper para os consoles do Lume (ids de retro-consoles.js; ps4/ps5 da loja PS4).
const IGDB_PLAT={ps4:48,ps5:167,nes:18,snes:19,n64:4,gb:33,gbc:22,gba:24,nds:20,virtualboy:87,megadrive:29,mastersystem:64,gamegear:35,sg1000:84,
  segacd:78,sega32x:30,saturn:32,ps1:7,psp:38,pcengine:86,pcenginecd:150,supergrafx:128,pcfx:274,ngp:119,ngpc:120,wonderswan:57,wonderswancolor:123,
  atari2600:59,atari5200:66,atari7800:60,atarilynx:61,jaguar:62,colecovision:68,arcade:52,fbneo:52,amstradcpc:25,zxspectrum:26,c64:15,amiga:16,dos:13,
  ps2:8,ps3:9,gamecube:21,wii:5,wiiu:41,'3ds':37,dreamcast:23,xbox:11,switch:130};
const SS_SISTEMA={nes:3,snes:4,n64:14,gb:9,gbc:10,gba:12,nds:15,virtualboy:11,megadrive:1,mastersystem:2,gamegear:21,sg1000:109,segacd:20,sega32x:19,
  saturn:22,ps1:57,psp:61,pcengine:31,pcenginecd:114,supergrafx:105,pcfx:72,ngp:25,ngpc:82,wonderswan:45,wonderswancolor:46,atari2600:26,atari5200:40,
  atari7800:41,atarilynx:28,jaguar:27,colecovision:48,arcade:75,fbneo:75,amstradcpc:65,zxspectrum:76,zx81:77,c64:66,amiga:64,dos:135,
  ps2:58,ps3:59,gamecube:13,wii:16,wiiu:18,'3ds':17,dreamcast:23,xbox:32,switch:225};
const SS_REGIOES=['wor','us','eu','ss','br','jp'];

const passageira=()=>Object.assign(new Error('O site da capa não respondeu agora. Tente de novo mais tarde.'),{passageira:true});
const limpa=v=>typeof v==='string'?v.trim().slice(0,200):'';
function doAmbiente(env=process.env){const c={};for(const k of CAMPOS){const v=limpa(env[AMBIENTE[k]]||'');if(v)c[k]=v}return c}
const ativasDe=c=>[c.igdbId&&c.igdbSecret&&'igdb',c.sgdbKey&&'steamgriddb',c.ssDevId&&c.ssDevPass&&'screenscraper'].filter(Boolean);

// Contas que o dono digita em Ajustes: <userData>\fontes-capa.json, cifrado com o safeStorage do Windows quando ele existe.
function createContasCapa({arquivo,safeStorage=null}){
  const cifra=()=>Boolean(safeStorage?.isEncryptionAvailable?.());
  function ler(){
    try{
      const s=JSON.parse(fs.readFileSync(arquivo(),'utf8'));
      const texto=s.cifrado?safeStorage.decryptString(Buffer.from(s.cifrado,'base64')):JSON.stringify(s.contas||{});
      const c=JSON.parse(texto)||{};return Object.fromEntries(CAMPOS.filter(k=>limpa(c[k])).map(k=>[k,limpa(c[k])]));
    }catch{return {}}
  }
  function gravar(c){
    fs.mkdirSync(path.dirname(arquivo()),{recursive:true});
    const conteudo=cifra()?{cifrado:safeStorage.encryptString(JSON.stringify(c)).toString('base64')}:{contas:c};
    fs.writeFileSync(arquivo()+'.tmp',JSON.stringify(conteudo));fs.renameSync(arquivo()+'.tmp',arquivo());
  }
  return {
    ler,
    // só os campos conhecidos; vazio = não muda; apagar:true = esquece tudo
    mudar(novos={},{apagar=false}={}){
      const c=apagar?{}:ler();
      for(const k of CAMPOS){const v=limpa(novos?.[k]);if(v)c[k]=v}
      gravar(c);return this.estado();
    },
    // para a tela: só diz o que está preenchido, nunca o valor
    estado(){const c={...ler(),...doAmbiente()};return {campos:Object.fromEntries(CAMPOS.map(k=>[k,Boolean(c[k])])),ativas:ativasDe(c)}}
  };
}

// nomes: os do jogo; lista: [{nomes:[...], ...}]. Devolve o item cujo nome bate (exato, sem tags, tolerante ou ≥ 90% parecido).
function mesmoNome(nomes,lista){
  const pares=[];for(const c of lista)for(const n of c.nomes||[])if(n)pares.push([String(n),c]);
  if(!pares.length)return null;
  const pick=choose(nomes,prepareIndex(pares.map(p=>p[0])),0.9);if(!pick.name)return null;
  const p=pares.find(x=>x[0]===pick.name)||pares.find(x=>x[0].replace(/[&*/:`<>?\\|"]/g,'_')===pick.name);
  return p?{...p[1],how:pick.how==='parecido'?'semelhança '+Math.round(pick.score*100)+'%':pick.how,nome:p[0]}:null;
}

function createCapasExtras({fetchImpl=fetch,contas=doAmbiente,base=TEST_BASE,agora=Date.now,log=m=>console.log('[capas] '+m)}={}){
  const URLS=base?{token:base+'/twitch/token',igdb:base+'/igdb/games',igdbImg:base+'/igdb-img/',sgdb:base+'/sgdb',ss:base+'/ss'}
    :{token:'https://id.twitch.tv/oauth2/token',igdb:'https://api.igdb.com/v4/games',igdbImg:'https://images.igdb.com/igdb/image/upload/t_cover_big_2x/',sgdb:'https://www.steamgriddb.com/api/v2',ss:'https://api.screenscraper.fr/api2'};
  // intervalo mínimo entre pedidos de cada fonte (IGDB aceita 4 por segundo; ScreenScraper é o mais rígido)
  const INTERVALO=base?{igdb:5,steamgriddb:5,screenscraper:5}:{igdb:260,steamgriddb:300,screenscraper:1200};
  const fila={},ultimo={},pausa={},recusada={};
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const atual=()=>{try{return {...contas()}}catch{return {}}};
  const ativas=()=>ativasDe(atual()).filter(f=>!recusada[f]);

  // um pedido por vez em cada fonte, com intervalo; 429/430/503 pausam a fonte (respeita o Retry-After)
  function pedir(fonte,url,opts={}){
    if(pausa[fonte]>agora())return Promise.reject(passageira());
    const vez=(fila[fonte]||Promise.resolve()).catch(()=>{}).then(async()=>{
      if(pausa[fonte]>agora())throw passageira();
      const d=(ultimo[fonte]||0)+INTERVALO[fonte]-Date.now();if(d>0)await sleep(d);
      ultimo[fonte]=Date.now();
      let r;
      try{r=await fetchImpl(url,{...opts,headers:{'User-Agent':UA,...opts.headers},signal:AbortSignal.timeout(30000)})}catch{throw passageira()}
      if(r.status===429||r.status===430||r.status===431||r.status===503){
        const pedido=retryAfter(r.headers?.get?.('retry-after')||'',agora());
        pausa[fonte]=agora()+Math.min(24*HORA,Math.max(pedido,r.status===429||r.status===503?MIN:6*HORA));   // 430/431: cota do dia acabou
        log(NOMES[fonte]+' pediu para esperar (HTTP '+r.status+')');
        throw passageira();
      }
      if(r.status>=500)throw passageira();
      return r;
    });
    fila[fonte]=vez;return vez;
  }
  const recusou=fonte=>{if(!recusada[fonte])log(NOMES[fonte]+' recusou a conta cadastrada; confira em Ajustes ou nos segredos do GitHub');recusada[fonte]=true;return null};
  async function json(fonte,url,opts){
    const r=await pedir(fonte,url,opts);
    if(r.status===401||r.status===403)return {recusou:true};
    if(!r.ok)return null;
    try{return JSON.parse(await r.text())}catch{return null}
  }

  // ---------------------------------------------------------------- IGDB
  let token=null,tokenPedido=null;              // {valor, ate, id}
  async function tokenIgdb(c,novo=false){
    if(!novo&&token&&token.id===c.igdbId&&token.ate>agora())return token.valor;
    if(tokenPedido)return tokenPedido;
    tokenPedido=(async()=>{
      const q=new URLSearchParams({client_id:c.igdbId,client_secret:c.igdbSecret,grant_type:'client_credentials'});
      let r;try{r=await fetchImpl(URLS.token+'?'+q,{method:'POST',headers:{'User-Agent':UA},signal:AbortSignal.timeout(30000)})}catch{throw passageira()}
      if(r.status===429||r.status>=500)throw passageira();
      if(!r.ok)return '';
      const d=await r.json().catch(()=>({}));if(!d.access_token)return '';
      token={valor:d.access_token,id:c.igdbId,ate:agora()+Math.max(60,(Number(d.expires_in)||3600)-300)*1000};
      return token.valor;
    })().finally(()=>{tokenPedido=null});
    return tokenPedido;
  }
  async function igdb({nomes,console:con}){
    const c=atual();if(!c.igdbId||!c.igdbSecret||recusada.igdb)return null;
    const plat=IGDB_PLAT[con]||0,termo=nomes[0].replace(/["\\]/g,' ').trim();if(!termo)return null;
    const consulta=async filtro=>{
      const corpo='search "'+termo+'"; fields name,alternative_names.name,cover.image_id,platforms;'+(filtro?' where platforms = ('+filtro+');':'')+' limit 20;';
      for(let vez=0;vez<2;vez++){
        const t=await tokenIgdb(c,vez>0);if(!t)return recusou('igdb');
        const d=await json('igdb',URLS.igdb,{method:'POST',headers:{'Client-ID':c.igdbId,Authorization:'Bearer '+t,Accept:'application/json','Content-Type':'text/plain'},body:corpo});
        if(d?.recusou){token=null;continue}                    // token venceu antes da hora: pede outro uma vez
        return Array.isArray(d)?d:[];
      }
      return recusou('igdb');
    };
    let lista=await consulta(plat);if(lista===null)return null;
    if(plat&&!lista.length)lista=await consulta(0);if(!lista)return null;
    const jogos=lista.filter(g=>g?.cover?.image_id).map(g=>({nomes:[g.name,...(g.alternative_names||[]).map(a=>a?.name)].filter(Boolean),g}));
    // primeiro os do mesmo console
    const m=mesmoNome(nomes,jogos.filter(j=>plat&&(j.g.platforms||[]).includes(plat)))||mesmoNome(nomes,jogos);if(!m)return null;
    const url=URLS.igdbImg+encodeURIComponent(m.g.cover.image_id)+'.jpg';
    return {origem:'igdb',url,fonte:url,titulo:m.g.name,how:'IGDB, '+m.how};
  }

  // ---------------------------------------------------------------- SteamGridDB
  async function steamgriddb({nomes}){
    const c=atual();if(!c.sgdbKey||recusada.steamgriddb)return null;
    const h={headers:{Authorization:'Bearer '+c.sgdbKey,Accept:'application/json'}};
    const busca=await json('steamgriddb',URLS.sgdb+'/search/autocomplete/'+encodeURIComponent(nomes[0]),h);
    if(busca?.recusou)return recusou('steamgriddb');
    const m=mesmoNome(nomes,(busca?.data||[]).filter(g=>g?.id).map(g=>({nomes:[g.name],g})));if(!m)return null;
    const q=new URLSearchParams({dimensions:'600x900,342x482,660x930',mimes:'image/png,image/jpeg',types:'static',nsfw:'false',humor:'false'});
    const grades=await json('steamgriddb',URLS.sgdb+'/grids/game/'+encodeURIComponent(m.g.id)+'?'+q,h);
    if(grades?.recusou)return recusou('steamgriddb');
    const url=(grades?.data||[]).map(x=>x?.url).find(u=>/^https?:\/\//.test(u||''));if(!url||!/^https:\/\//.test(url)&&!base)return null;
    return {origem:'steamgriddb',url,fonte:url,titulo:m.g.name,how:'SteamGridDB, '+m.how};
  }

  // ---------------------------------------------------------------- ScreenScraper
  // O endereço da imagem leva a conta de desenvolvedor: ele só serve para baixar (baixar()); o que fica guardado é a página do jogo.
  async function screenscraper({nomes,console:con}){
    const c=atual(),sistema=SS_SISTEMA[con];if(!c.ssDevId||!c.ssDevPass||recusada.screenscraper||!sistema)return null;
    const conta={devid:c.ssDevId,devpassword:c.ssDevPass,softname:'Lume',output:'json',ssid:c.ssUser||'',sspassword:c.ssPass||''};
    const d=await json('screenscraper',URLS.ss+'/jeuRecherche.php?'+new URLSearchParams({...conta,systemeid:String(sistema),recherche:nomes[0]}));
    if(d?.recusou)return recusou('screenscraper');
    const jogos=(d?.response?.jeux||[]).filter(j=>j&&j.id).map(j=>({nomes:(Array.isArray(j.noms)?j.noms:[]).map(n=>n?.text),j}));
    const m=mesmoNome(nomes,jogos);if(!m)return null;
    const caixas=(m.j.medias||[]).filter(x=>x&&x.type==='box-2D'&&/^https?:\/\//.test(x.url||''));
    const media=SS_REGIOES.map(r=>caixas.find(x=>x.region===r)).find(Boolean)||caixas[0];if(!media)return null;
    if(!/^https:\/\//.test(media.url)&&!base)return null;
    const fonte='https://www.screenscraper.fr/gameinfos.php?gameid='+encodeURIComponent(m.j.id);
    return {origem:'screenscraper',fonte,titulo:m.nome,how:'ScreenScraper, '+m.how,privada:true,
      baixar:async()=>{const r=await pedir('screenscraper',media.url);if(!r.ok)return null;return Buffer.from(await r.arrayBuffer())}};
  }

  const FONTES={igdb,steamgriddb,screenscraper};
  // uma fonte: {origem,url?,fonte,titulo,how,baixar?} ou null. Erro "passageira" quando a fonte não respondeu.
  async function buscar(qual,{nome,names=[],console:con=''}={}){
    const nomes=[...new Set([nome,...names].filter(Boolean).map(String))];
    if(!nomes.length||!FONTES[qual]||!ativas().includes(qual))return null;
    return FONTES[qual]({nomes,console:con});
  }
  // Para a Loja e a Administração (lookupGame): só IGDB e SteamGridDB, cujos endereços de imagem são públicos.
  async function porNome(title,{console:con=''}={}){
    const out=[];
    for(const qual of ['igdb','steamgriddb']){
      try{const r=await buscar(qual,{nome:title,console:con});if(r?.url)out.push({id:qual+':'+r.url,title:r.titulo,description:'',date:'',platform:NOMES[qual],cover:r.url,sourceUrl:r.fonte})}catch{}
    }
    return out;
  }
  return {ativas,buscar,porNome};
}

module.exports={createCapasExtras,createContasCapa,doAmbiente,mesmoNome,CAMPOS,AMBIENTE,IGDB_PLAT,SS_SISTEMA};
