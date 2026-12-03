// 2.7.0: descrição curta em português para os jogos e ROMs da Loja (sem chave, sem API paga).
//  0. Jogo de PS4 (CUSA): PlayStation Store em português.
//  1. Wikipédia em português: o título do artigo tem que ser IGUAL ao nome do jogo e o texto tem que falar de jogo; usa 1–2 frases (até ~200 caracteres).
//  2. Só existe em inglês: guarda o texto em <userData>\cache\loja-info\traduzir.json. A tradução é feita pelo Claude Code
//     (plano da própria pessoa): ele grava traduzidas.json e o app incorpora sozinho (ver LEIA.md em tools\descrever-jogos).
//  3. Sem fonte confiável: fica em branco (e só tenta de novo depois de 30 dias).
// Crédito: cada descrição guarda a fonte + o link do artigo (texto da Wikipédia sob CC BY-SA); o painel mostra "Fonte: ...".
//
// 2.8.0 — como pedir pouco à Wikipédia (ela devolve 429 para quem exagera):
//  - User-Agent no padrão da Wikimedia (nome/versão + URL pública do projeto, sem dado pessoal) e o mesmo valor em Api-User-Agent.
//  - Consulta por TÍTULO em lote (até 10 jogos por pedido: "Nome (jogo eletrônico)" e "Nome", com redirecionamentos). A busca por texto
//    (1 pedido por jogo) só roda no fim, para o que não achou pelo título, e só em português.
//  - 429/maxlag: espera o Retry-After (mínimo 60 s), mostra o tempo que falta e continua do mesmo ponto. Depois de 3 limites seguidos o
//    intervalo entre pedidos sobe de 1,1 s para 2,5 s. A pausa fica gravada: se o app fechar e abrir, a rodada retoma e respeita o que falta.
// No log só contagens.
const fs=require('fs');
const fsp=require('fs/promises');
const path=require('path');
const {words}=require('./loja-covers');

const PROJECT_URL='https://github.com/contatorockscoffee-arch/lume-games';   // a mesma URL pública do canal de atualização do app
const MISS_DAYS=30,MAX_CHARS=200,MISS_VERSION=2;
const TEST_BASE=/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.LUME_LOJA_CAPAS_TESTE||'')?process.env.LUME_LOJA_CAPAS_TESTE:'';
const BASE_GAP=TEST_BASE?20:1100,SLOW_GAP=TEST_BASE?60:2500,STORE_GAP=TEST_BASE?20:400;
const PAUSE_MIN=TEST_BASE?150:60000,PAUSE_SOFT=TEST_BASE?150:10000;      // 429/503: no mínimo 60 s; maxlag: 10 s
const BATCH=10;                                                            // jogos por pedido de título em lote (2 títulos cada = 20 páginas)

// O título do artigo (sem "(jogo eletrônico)") tem que ser IGUAL ao nome do jogo na comparação tolerante (sem acentos, sem "The",
// romanos viram números). Nada de "parecido": a Wikipédia real mostrou "Super Mario 3D World" passando por "Super Mario World".
function sameGame(name,title){
  const a=words(name),b=words(String(title).replace(/\s*\((?:[^)]*(?:jogo|game|videogame)[^)]*)\)\s*$/i,''));
  return a.length>0&&a.join(' ')===b.join(' ');
}
const looksLikeGame={pt:/\b(?:jogo eletr[ôo]nico|videogame|v[ií]deo ?game|jogo de [a-zçãé]+|jogo para)\b/i,en:/\b(?:video game|videogame|arcade game|computer game|role-playing game|puzzle game)\b|\bgame\b/i};
// filme/livro/álbum e páginas de franquia ou série ("é uma franquia de jogos") não servem como descrição de um jogo
const NOT_GAME=/\b(?:filme|film|s[ée]rie de televis[ãa]o|television series|album|[áa]lbum|romance|novel|anime|mang[áa])\b|(?:é uma|é um|is an?)\s+(?:[\wçãéíóúâêô-]+\s+){0,3}(?:franquia|franchise|s[ée]rie|series)\b/i;

// separa em frases sem cortar em abreviaturas ("Super Mario Bros. 4", "Dr. Mario", "Inc.") nem antes de número/minúscula
const ABBR=/(?:\b(?:Bros|Dr|Dra|Sr|Sra|St|Mr|Mrs|Inc|Co|Ltd|Corp|vs|Jr|Vol|No|Nº|etc|ex|Ed)|\b[A-Z])\.$/;
function sentences(text){
  const parts=String(text).split(/(?<=[.!?])\s+/).map(x=>x.trim()).filter(Boolean),out=[];
  let cur='';
  for(let i=0;i<parts.length;i++){
    cur=cur?cur+' '+parts[i]:parts[i];
    const next=parts[i+1];
    if(next&&(ABBR.test(parts[i])||!/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ"“]/.test(next)))continue;
    out.push(cur);cur='';
  }
  if(cur)out.push(cur);
  return out;
}
function clean(extract){
  return String(extract||'').replace(/\[\d+\]|\[[a-z]\]/gi,'').replace(/\s*\((?:[^()]|\([^)]*\))*\)/g,'').replace(/\s+([,.;:!?])/g,'$1').replace(/\s{2,}/g,' ').trim();
}
// 1–2 frases, até 200 caracteres (corta na última vírgula se a primeira frase for longa demais)
function shorten(extract,max=MAX_CHARS){
  const list=sentences(clean(extract));if(!list.length)return '';
  let out=list[0];
  if(out.length>max){
    const cut=out.slice(0,max),comma=Math.max(cut.lastIndexOf(', '),cut.lastIndexOf('; '));
    out=comma>60?cut.slice(0,comma).replace(/[,;]\s*$/,'')+'.':cut.replace(/\s+\S*$/,'')+'…';
  }else if(list[1]&&(out+' '+list[1]).length<=max)out+=' '+list[1];
  return out;
}

function createLojaInfo({app,ipcMain,shell,getWindow,fetchImpl=fetch,allowed=()=>true,packageDescriptions=()=>({})}){
  const version=typeof app.getVersion==='function'?app.getVersion():'2.8.0';
  const UA=`LumeHomebrew/${version} (${PROJECT_URL}; catalogo de jogos) fetch`;
  const HEADERS={'User-Agent':UA,'Api-User-Agent':UA,'Accept':'application/json'};
  const dir=()=>path.join(app.getPath('userData'),'cache','loja-info');
  const file=n=>path.join(dir(),n);
  const readJson=async(n,def)=>{try{return JSON.parse(await fsp.readFile(file(n),'utf8'))}catch{return def}};
  const writeJson=async(n,data)=>{await fsp.mkdir(dir(),{recursive:true});await fsp.writeFile(file(n)+'.tmp',JSON.stringify(data,null,1));await fsp.rename(file(n)+'.tmp',file(n))};
  const send=(ch,data)=>{try{const w=getWindow();if(w&&!w.isDestroyed())w.webContents.send(ch,data)}catch{}};
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  let run=null;

  // ---------- ritmo e espera (um controle por servidor): a pausa e o intervalo ficam gravados em estado.json
  const lim={wiki:{gap:BASE_GAP,until:0,streak:0,ok:0,last:0},store:{gap:STORE_GAP,until:0,streak:0,ok:0,last:0}};
  let limLoaded=false;
  async function loadLimits(){
    if(limLoaded)return;limLoaded=true;
    const s=await readJson('estado.json',{});
    if(s.wiki){lim.wiki.until=Number(s.wiki.until)||0;lim.wiki.gap=[BASE_GAP,SLOW_GAP].includes(Number(s.wiki.gap))?Number(s.wiki.gap):BASE_GAP}
  }
  const saveLimits=()=>writeJson('estado.json',{wiki:{until:lim.wiki.until,gap:lim.wiki.gap}}).catch(()=>{});
  const cancelled=()=>Object.assign(new Error('cancelado'),{cancel:true});
  const retryAfterMs=r=>{const h=r.headers?.get?.('Retry-After');if(h&&/^\d+$/.test(h))return Number(h)*1000;const d=Date.parse(h||'');return Number.isFinite(d)?Math.max(0,d-Date.now()):0};
  function paintPause(l){if(run)send('loja-info-progress',progressOf(run,{running:true,paused:true,retomaEm:l.until}))}
  async function waitTurn(key){
    const l=lim[key];
    while(Date.now()<l.until){
      if(run?.cancel)throw cancelled();
      paintPause(l);
      await sleep(Math.min(2000,Math.max(50,l.until-Date.now())));
    }
    if(run?.cancel)throw cancelled();
    const d=l.last+l.gap-Date.now();if(d>0)await sleep(d);
    l.last=Date.now();
  }
  // limite atingido: espera (Retry-After, no mínimo `min`), e depois de 3 seguidos desacelera
  function hit(key,ms,min){
    const l=lim[key];l.until=Date.now()+Math.max(min,ms);l.streak++;l.ok=0;
    if(l.streak>=3&&l.gap<SLOW_GAP&&key==='wiki')l.gap=SLOW_GAP;
    if(key==='wiki')saveLimits();
  }
  function okay(key){
    const l=lim[key];l.streak=0;
    if(key==='wiki'&&l.gap>BASE_GAP&&++l.ok>=200){l.gap=BASE_GAP;l.ok=0;saveLimits()}
  }
  // um pedido respeitando espera/limites; repete o mesmo pedido depois de esperar
  async function http(key,url,{wikiJson=false,redirect}={}){
    for(let tries=0;tries<12;tries++){
      await waitTurn(key);
      const r=await fetchImpl(url,{headers:HEADERS,redirect,signal:AbortSignal.timeout(20000)});
      if(r.status===429||r.status===503){hit(key,retryAfterMs(r),PAUSE_MIN);continue}
      if(!wikiJson){okay(key);return {r}}
      if(!r.ok){okay(key);return {r}}
      const data=await r.json();
      if(data.error?.code==='maxlag'||data.error?.code==='ratelimited'){hit(key,retryAfterMs(r),PAUSE_SOFT);continue}
      okay(key);return {r,data};
    }
    throw Object.assign(new Error('limite'),{limit:true});
  }

  // ---------- Wikipédia
  const wikiUrl=(lang,params)=>TEST_BASE?TEST_BASE+'/wiki/'+lang+'?'+params:'https://'+lang+'.wikipedia.org/w/api.php?'+params;
  const COMMON={action:'query',format:'json',formatversion:'2',prop:'extracts|pageprops',exintro:'1',explaintext:'1',exchars:'600',ppprop:'disambiguation',maxlag:'5'};
  const pageUrl=(lang,title)=>'https://'+lang+'.wikipedia.org/wiki/'+encodeURIComponent(title.replace(/ /g,'_'));
  const okPage=(lang,nome,p)=>{
    if(!p||p.missing||p.invalid)return false;
    if(p.pageprops&&'disambiguation' in p.pageprops)return false;
    const text=String(p.extract||'');
    return Boolean(text)&&sameGame(nome,p.title)&&looksLikeGame[lang].test(text.slice(0,400))&&!NOT_GAME.test(text.slice(0,120));
  };
  // busca por texto (1 pedido por jogo): só no fim, para o que não foi achado pelo título
  async function search(lang,nome){
    const params=new URLSearchParams({...COMMON,generator:'search',gsrsearch:nome+' '+(lang==='pt'?'jogo eletrônico':'video game'),gsrnamespace:'0',gsrlimit:'5',exlimit:'5'});
    const {r,data}=await http('wiki',wikiUrl(lang,params),{wikiJson:true});
    if(!r.ok||!data)return null;
    for(const p of (data.query?.pages||[]).sort((a,b)=>(a.index||0)-(b.index||0)))if(okPage(lang,nome,p))return {title:p.title,extract:p.extract,url:pageUrl(lang,p.title)};
    return null;
  }
  // título direto, em lote: "Nome (jogo eletrônico)" e "Nome" para vários jogos num pedido só, seguindo redirecionamentos
  const cleanTitle=s=>String(s).replace(/[|#<>\[\]{}_]+/g,' ').replace(/\s+/g,' ').trim();
  async function direct(lang,group){
    const titlesOf=nome=>[...new Set([cleanTitle(nome+(lang==='pt'?' (jogo eletrônico)':' (video game)')),cleanTitle(nome)])].filter(Boolean);
    const all=[...new Set(group.flatMap(it=>titlesOf(it.nome)))];
    const params=new URLSearchParams({...COMMON,titles:all.join('|'),redirects:'1',exlimit:'max'});
    const {r,data}=await http('wiki',wikiUrl(lang,params),{wikiJson:true});
    const found=new Map();
    if(!r.ok||!data)return found;
    const norm=new Map((data.query?.normalized||[]).map(x=>[x.from,x.to])),red=new Map((data.query?.redirects||[]).map(x=>[x.from,x.to])),byTitle=new Map((data.query?.pages||[]).map(p=>[p.title,p]));
    for(const it of group){
      for(const t of titlesOf(it.nome)){
        const n=norm.get(t)||t,f=red.get(n)||n,p=byTitle.get(f);
        if(okPage(lang,it.nome,p)){found.set(it.chave,{title:p.title,extract:p.extract,url:pageUrl(lang,p.title)});break}
      }
    }
    return found;
  }

  // ---------- PlayStation Store em português (br/pt): fonte para jogos de PS4 com código CUSA (a mesma consulta que o app já usa para a capa)
  const htmlToText=h=>String(h||'').replace(/<br\s*\/?>|<\/p>|<\/li>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#0?39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
  const LEGAL=/Recursos online|Online features require|Software subject to|Sujeito a licen|Termos de Servi|Terms of Service|privacy policy|pol[íi]tica de privacidade|Taxa de licen/i;
  const BOILER=/\bPS5\b|software do sistema|system software|PlayStation\.com|PlayStation Plus|\bPS Plus\b|Consulte |retrocompat|backward compat/i;
  const isPortuguese=t=>{const pt=(t.match(/\b(?:de|da|do|dos|das|que|um|uma|para|com|em|os|as|seu|sua|n[aã]o)\b/gi)||[]).length,en=(t.match(/\b(?:the|and|of|to|with|for|in|your|you|is|are)\b/gi)||[]).length;return pt>=en};
  async function storeText(serial){
    const url=TEST_BASE?TEST_BASE+'/store-info/'+serial:`https://store.playstation.com/store/api/chihiro/00_09_000/titlecontainer/br/pt/999/${serial}_00`;
    const {r}=await http('store',url,{redirect:'error'});
    if(!r.ok)return null;
    const data=await r.json();
    let text=htmlToText(data.long_desc||data.short_desc||'').replace(/[®™©]/g,'').replace(/[’‘]/g,"'").replace(/\*/g,'');
    const cut=text.search(LEGAL);if(cut>40)text=text.slice(0,cut).trim();
    // a loja abre com avisos ("para jogar no PS5, atualize o sistema…"): só entram as frases que falam do jogo
    text=sentences(text).filter(x=>!BOILER.test(x)).join(' ');
    if(text.length<40||!isPortuguese(text))return null;
    return {extract:text,url:`https://store.playstation.com/pt-br/concept/${serial}_00`};
  }

  // ---------- incorpora traduzidas.json (gravado pelo Claude Code) em descricoes.json
  async function ingestTranslations(){
    const incoming=await readJson('traduzidas.json',null);if(!incoming||typeof incoming!=='object')return 0;
    const map=incoming.itens&&typeof incoming.itens==='object'?incoming.itens:incoming;
    const pending=await readJson('traduzir.json',{itens:[]});const byKey=new Map((pending.itens||[]).map(x=>[x.chave,x]));
    const done=await readJson('descricoes.json',{itens:{}});done.itens||={};
    let n=0;
    for(const [chave,value] of Object.entries(map)){
      const text=String(typeof value==='object'?value?.descricao:value||'').replace(/\s+/g,' ').trim();
      const src=byKey.get(chave);
      if(!src||text.length<15||text.length>240)continue;
      done.itens[chave]={descricao:text,fonte:'Wikipédia',url:src.url,idioma:'en→pt',em:new Date().toISOString().slice(0,10)};
      byKey.delete(chave);n++;
    }
    if(n){await writeJson('descricoes.json',done);await writeJson('traduzir.json',{itens:[...byKey.values()]})}
    await fsp.rename(file('traduzidas.json'),file('traduzidas-incorporadas-'+new Date().toISOString().slice(0,10)+'.json')).catch(()=>{});
    return n;
  }

  // ---------- andamento real
  async function stats(){
    const done=await readJson('descricoes.json',{itens:{}}),tr=await readJson('traduzir.json',{itens:[]}),miss=await readJson('semdescricao.json',{});
    await loadLimits();
    return {prontas:Object.values(done.itens||{}).filter(x=>x?.descricao).length,traduzir:(tr.itens||[]).length,semFonte:Object.keys(miss).filter(k=>k!=='_v').length,
      retomaEm:lim.wiki.until>Date.now()?lim.wiki.until:0};
  }
  function progressOf(r,extra={}){
    const now=Date.now();r.stamps=r.stamps.filter(t=>now-t<120000);
    const span=Math.max(15000,Math.min(120000,now-r.t0));
    return {total:r.total,done:r.done,pt:r.pt,en:r.en,none:r.none,ritmo:Math.round(r.stamps.length*60000/span),...extra};
  }

  // ---------- uma rodada (o renderer manda os itens sem descrição: {chave,nome,console,tipo,serial})
  async function fill(list,{force=false}={}){
    if(!allowed())return {total:0,bloqueado:true};      // 2.9.0: só a conta dona busca descrição (nenhuma chamada à Wikipédia/loja sai de quem não é dono)
    if(run)return {busy:true};
    await loadLimits();
    await ingestTranslations();
    const done=await readJson('descricoes.json',{itens:{}});done.itens||={};
    const misses=await readJson('semdescricao.json',{});
    // as regras mudaram (loja em português para CUSA, espera em vez de parar): o que a versão anterior marcou "sem fonte" é reavaliado
    if(misses._v!==MISS_VERSION){for(const k of Object.keys(misses))delete misses[k];misses._v=MISS_VERSION}
    const tr=await readJson('traduzir.json',{itens:[]});const trKeys=new Set((tr.itens||[]).map(x=>x.chave));
    const seen=new Set(),queue=[];
    for(const it of Array.isArray(list)?list:[]){
      const chave=String(it?.chave||''),nome=String(it?.nome||'').trim();
      if(!chave||!nome||seen.has(chave)||done.itens[chave]?.descricao||trKeys.has(chave))continue;seen.add(chave);
      if(!force&&misses[chave]&&Date.now()-misses[chave]<MISS_DAYS*864e5)continue;
      queue.push({chave,nome,console:String(it.console||''),serial:String(it.serial||'')});
    }
    const r=run={total:queue.length,done:0,pt:0,en:0,none:0,cancel:false,t0:Date.now(),stamps:[]};
    const paint=(extra={})=>send('loja-info-progress',progressOf(r,{running:true,...extra}));
    paint();
    let saveAt=0;
    const save=async(forceSave=false)=>{
      if(!forceSave&&Date.now()-saveAt<8000)return;saveAt=Date.now();
      // relê antes de gravar: se o Claude Code incorporou traduções no meio, não perdemos nada
      const cur=await readJson('descricoes.json',{itens:{}});cur.itens={...(cur.itens||{}),...done.itens};
      await writeJson('descricoes.json',cur);await writeJson('semdescricao.json',misses);await writeJson('traduzir.json',tr);
    };
    const today=()=>new Date().toISOString().slice(0,10);
    const finish=()=>{r.done++;r.stamps.push(Date.now());if(r.done%10===0)paint()};
    const give=(it,text,fonte,url,idioma)=>{done.itens[it.chave]={descricao:text,fonte,url,idioma,em:today()};r.pt++;finish();send('loja-info-found',{chave:it.chave,...done.itens[it.chave]})};
    const toTranslate=(it,en)=>{
      const text=sentences(clean(en.extract)).slice(0,2).join(' ').slice(0,420);
      if(text.length<25)return false;
      tr.itens.push({chave:it.chave,nome:it.nome,console:it.console,en:text,url:en.url});trKeys.add(it.chave);r.en++;finish();return true;
    };
    const chunks=(a,n)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,i*n+n));
    try{
      let rest=[];
      // A) PlayStation Store em português (só jogos de PS4 com CUSA)
      for(const it of queue){
        if(r.cancel)break;
        if(/^CUSA\d{5}$/i.test(it.serial)){
          let st=null;try{st=await storeText(it.serial.toUpperCase())}catch(e){if(e.cancel)throw e}
          const text=st&&shorten(st.extract);
          if(text&&text.length>=25){give(it,text,'PlayStation Store',st.url,'pt');await save().catch(()=>{});continue}
        }
        rest.push(it);
      }
      // B) Wikipédia pt pelo título, em lote
      let rest2=[];
      for(const group of chunks(rest,BATCH)){
        if(r.cancel)break;
        let found=new Map();try{found=await direct('pt',group)}catch(e){if(e.cancel)throw e}
        for(const it of group){
          const hit=found.get(it.chave),text=hit&&shorten(hit.extract);
          if(text&&text.length>=25)give(it,text,'Wikipédia',hit.url,'pt');else rest2.push(it);
        }
        await save().catch(()=>{});
      }
      // C) Wikipédia en pelo título, em lote (vai para tradução)
      let rest3=[];
      for(const group of chunks(rest2,BATCH)){
        if(r.cancel)break;
        let found=new Map();try{found=await direct('en',group)}catch(e){if(e.cancel)throw e}
        for(const it of group){const hit=found.get(it.chave);if(!(hit&&toTranslate(it,hit)))rest3.push(it)}
        await save().catch(()=>{});
      }
      // D) busca por texto em português (1 pedido por jogo), só para o que sobrou
      for(const it of rest3){
        if(r.cancel)break;
        let hit=null,failed=false;
        try{hit=await search('pt',it.nome)}catch(e){if(e.cancel)throw e;failed=true}
        const text=hit&&shorten(hit.extract);
        if(text&&text.length>=25){give(it,text,'Wikipédia',hit.url,'pt')}
        else{misses[it.chave]=failed?Date.now()-(MISS_DAYS-1)*864e5:Date.now();r.none++;finish()}      // erro de rede: tenta de novo em 1 dia
        await save().catch(()=>{});
      }
    }catch(error){if(!error.cancel&&!error.limit)console.log('[loja-info] erro: '+(error.message||error));r.cancel=true}
    finally{
      await save(true).catch(()=>{});
      console.log(`[loja-info] ${r.total} na fila · ${r.done} feitas · ${r.pt} em português · ${r.en} para traduzir · ${r.none} sem fonte${r.cancel?' · parado':''}`);
      const result={...progressOf(r),canceled:r.cancel,retomaEm:lim.wiki.until>Date.now()?lim.wiki.until:0};
      run=null;send('loja-info-progress',{...result,running:false});
    }
    return {total:r.total,done:r.done,pt:r.pt,en:r.en,none:r.none,canceled:r.cancel};
  }

  // descrições do pacote (quem não é dono só usa estas) + as que o dono juntou neste PC (valem mais)
  ipcMain.handle('loja-info-read',async()=>{await ingestTranslations();const d=await readJson('descricoes.json',{itens:{}});return {...(packageDescriptions()||{}),...(d.itens||{})}});
  ipcMain.handle('loja-info-fill',(_e,list,opts)=>fill(list,opts||{}));
  ipcMain.handle('loja-info-cancel',()=>{if(run)run.cancel=true;return true});
  ipcMain.handle('loja-info-stats',()=>stats());
  ipcMain.handle('loja-info-folder',async()=>{await fsp.mkdir(dir(),{recursive:true});await shell.openPath(dir());return true});
  return {fill,ingestTranslations,stats,dir,userAgent:UA};
}
module.exports={createLojaInfo,sameGame,shorten,clean,looksLikeGame,NOT_GAME};
