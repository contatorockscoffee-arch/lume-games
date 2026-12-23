// 2.8.0 — MODO DONO: banco de capas do dono + busca automática em camadas + escolha manual + exportador do pacote de capas.
// O dono é a CONTA ADMINISTRADORA (account.admin do /profile, a mesma que modera a Comunidade; o servidor define pelo ID em LUME_ADMIN_IDS).
// O app lembra se a conta é admin em `owner-estado.json` (userData), para o modo dono continuar disponível sem conta ou sem internet.
// O arquivo `owner.json` na pasta de dados continua valendo só como alternativa de teste local. Nenhum dos dois vai dentro do instalador.
// Formato do pacote (desktop e PS4): FORMATO-PACOTE-CAPAS.md.
//
// Banco do dono:  <Lume Games Data>\owner\capas\   banco.json  +  orig\<id>.<ext> (original)  +  img\<id>.jpg (240x320)  +  grande\<id>.jpg (até 360x480, nunca ampliada)
// Busca automática (camadas): [PlayStation Store p/ CUSA] → libretro Named_Boxarts exato/sem tags/tolerante/parecido →
//   [IGDB → SteamGridDB → ScreenScraper; ROM: ScreenScraper → IGDB → SteamGridDB] (3.1.3, só com conta: capas-extras.js) →
//   imagem da Wikipédia/Wikimedia → libretro Named_Titles → Named_Snaps → capa gerada (só um registro; o app desenha).
// A escolha manual é guardada com manual:true e NUNCA é sobrescrita por busca automática.
const fs=require('fs');
const fsp=require('fs/promises');
const path=require('path');
const crypto=require('crypto');
const {pathToFileURL}=require('url');
const {CONSOLES}=require('./retro-consoles');
const {choose,prepareIndex}=require('./loja-covers');
const {sameGame,looksLikeGame,NOT_GAME}=require('./loja-info');
const K=require('./app/capas-chave.js');
const {createCapasFalhas,retryAfter}=require('./capas-falhas');
const {createCapasExtras}=require('./capas-extras');

const byId=Object.fromEntries(CONSOLES.map(c=>[c.id,c]));
const TEST_BASE=/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.LUME_LOJA_CAPAS_TESTE||'')?process.env.LUME_LOJA_CAPAS_TESTE:'';
const UA='Lume-Homebrew-Desktop/2.8 (banco de capas do dono; uso local)';
const FOLDERS={capa:'Named_Boxarts',titulo:'Named_Titles',tela:'Named_Snaps'};
const W=240,H=320,Q_DESK=82,PW=120,PH=160,Q_PS4=85,GW=360,GH=480;
const thumbName=n=>String(n).replace(/[&*/:`<>?\\|"]/g,'_');
const sha1=b=>crypto.createHash('sha1').update(b).digest('hex');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

const passageira=()=>Object.assign(new Error('O site da capa não respondeu agora. Tente de novo mais tarde.'),{passageira:true});
function createOwnerCovers({extras=null,falhas=null,converter=async()=>null,app,ipcMain,dialog,shell,nativeImage,getWindow,libraryRoot,appRoot,fetchImpl=fetch,documentsDir}){
  extras||=createCapasExtras({fetchImpl});         // sem contas cadastradas, as fontes extras são puladas
  falhas||=createCapasFalhas({arquivo:()=>path.join(app.getPath('userData'),'cache','capas-falhas.json')});
  const stateFile=()=>path.join(app.getPath('userData'),'owner-estado.json');
  let adminCache=null;
  function readAdmin(){
    if(adminCache!==null)return adminCache;
    try{const s=JSON.parse(fs.readFileSync(stateFile(),'utf8'));adminCache=Boolean(s&&s.admin===true)}catch{adminCache=false}
    return adminCache;
  }
  // 2.9.4: LUME_CAPAS_CI=1 só no workflow "Capas - atualizar pacote" (gera o pacote no GitHub, sem conta).
  const enabled=()=>process.env.LUME_CAPAS_CI==='1'||readAdmin()||fs.existsSync(path.join(app.getPath('userData'),'owner.json'));
  // chamado a cada /profile que o servidor responde (cloud-sync.js): admin verdadeiro liga o modo dono; falso desliga
  function setAccount(account){
    if(!account||typeof account.admin!=='boolean')return;
    const admin=account.admin===true;
    if(admin===readAdmin())return;
    adminCache=admin;
    try{fs.writeFileSync(stateFile(),JSON.stringify({admin,id:admin?String(account.id||''):'',em:new Date().toISOString()}))}catch{}
  }
  const root=()=>process.env.LUME_OWNER_PASTA||path.join(libraryRoot(),'owner','capas');
  const dir=n=>path.join(root(),n);
  const send=(ch,data)=>{try{const w=getWindow?.();if(w&&!w.isDestroyed())w.webContents.send(ch,data)}catch{}};

  // ---------------------------------------------------------------- banco
  let db=null,saveTimer=null;
  async function load(){
    if(db)return db;
    try{db=JSON.parse(await fsp.readFile(dir('banco.json'),'utf8'))}catch{db={}}
    db.v=1;db.itens||={};await trazerAntigas();return db;
  }
  // Até a 2.9.14 existia uma segunda busca, que guardava em <userData>\cache\loja-capas. As capas dela entram no banco uma vez; os arquivos ficam lá.
  async function trazerAntigas(){
    if(db.lojaCapas)return;
    const pasta=path.join(app.getPath('userData'),'cache','loja-capas');let antigas;
    try{antigas=JSON.parse(await fsp.readFile(path.join(pasta,'capas.json'),'utf8')).covers||{}}catch(e){if(e.code==='ENOENT'){db.lojaCapas=1}return}
    for(const [k,e] of Object.entries(antigas)){
      const [,plat,nome]=/^([a-z0-9]+):(.+)$/i.exec(k)||[];if(!nome)continue;
      const chave=plat==='ps4'&&/^CUSA\d{5}$/.test(nome)?K.ps4(nome):K.rom(K.consoleOf(plat),nome),ja=db.itens[chave];
      if(!chave||ja?.id||ja?.manual)continue;
      try{const b=await fsp.readFile(path.join(pasta,path.basename(String(e.file))));const id=await storeImage(decode(b)?b:await converter(b)||b);if(id)db.itens[chave]={id,estado:'auto',origem:/playstation/i.test(e.via||'')?'playstation-store':'libretro',fonte:'',how:e.how||''}}catch{}
    }
    db.lojaCapas=1;save();
  }
  function save(now=false){
    clearTimeout(saveTimer);
    const go=async()=>{try{await fsp.mkdir(root(),{recursive:true});await fsp.writeFile(dir('banco.json')+'.tmp',JSON.stringify(db));await fsp.rename(dir('banco.json')+'.tmp',dir('banco.json'))}catch{}};
    if(now)return go();
    saveTimer=setTimeout(go,500);
  }
  const imgFile=id=>path.join(dir('img'),id+'.jpg');
  const urlOf=id=>pathToFileURL(imgFile(id)).href;
  function publicEntry(key,e){
    if(!e)return null;
    return {chave:key,estado:e.estado,origem:e.origem||'',fonte:e.fonte||'',how:e.how||'',manual:Boolean(e.manual),id:e.id||'',url:e.id&&fs.existsSync(imgFile(e.id))?urlOf(e.id):''};
  }

  // ---------------------------------------------------------------- imagens (nativeImage: PNG e JPEG)
  function decode(buf){try{const img=nativeImage.createFromBuffer(buf);return img.isEmpty()?null:img}catch{return null}}
  // recorta no centro para 3:4 (cobre a área) e redimensiona; JPEG baseline (codificador do Chromium)
  function fitJpeg(img,w,h,q){
    const s=img.getSize(),target=w/h;let cw=s.width,ch=s.height;
    if(cw/ch>target)cw=Math.round(ch*target);else ch=Math.round(cw/target);
    const x=Math.max(0,Math.round((s.width-cw)/2)),y=Math.max(0,Math.round((s.height-ch)/2));
    return img.crop({x,y,width:Math.max(1,cw),height:Math.max(1,ch)}).resize({width:w,height:h,quality:'best'}).toJPEG(q);
  }
  const extOf=b=>{const h=b.subarray(0,4).toString('hex');return h==='89504e47'?'png':h.startsWith('ffd8ff')?'jpg':'bin'};
  // Cópia grande para a estante do PS4 e do Bartop: 360x480, ou o tamanho da própria imagem se ela for menor.
  const grandeFile=id=>path.join(dir('grande'),id+'.jpg');
  async function guardarGrande(id,img){
    if(fs.existsSync(grandeFile(id)))return;
    const s=img.getSize(),w=Math.min(GW,Math.floor(Math.min(s.width,s.height*3/4)));if(w<=PW)return;
    await fsp.mkdir(dir('grande'),{recursive:true});await fsp.writeFile(grandeFile(id),fitJpeg(img,w,Math.round(w*4/3),Q_DESK));
  }
  async function storeImage(buf){
    const img=decode(buf);if(!img)return '';
    const id=sha1(buf).slice(0,16);
    await fsp.mkdir(dir('orig'),{recursive:true});await fsp.mkdir(dir('img'),{recursive:true});
    const orig=path.join(dir('orig'),id+'.'+extOf(buf));
    if(!fs.existsSync(orig))await fsp.writeFile(orig,buf);
    if(!fs.existsSync(imgFile(id)))await fsp.writeFile(imgFile(id),fitJpeg(img,W,H,Q_DESK));
    await guardarGrande(id,img);
    return id;
  }
  async function origBuffer(id){
    for(const ext of ['png','jpg','bin']){try{return await fsp.readFile(path.join(dir('orig'),id+'.'+ext))}catch{}}
    try{return await fsp.readFile(imgFile(id))}catch{return null}
  }

  // ---------------------------------------------------------------- rede
  async function getBuffer(url,{json=false}={}){
    // null = não existe. Site ocupado ou sem internet = erro "passageira": o item continua "sem capa" e é procurado de novo depois.
    const paciencia=process.env.LUME_CAPAS_CI==='1'?5*60e3:0;      // no workflow das capas vale a pena esperar; no PC não
    if(falhas.espera(url)){if([404,410].includes(falhas.status(url)))return null;if(!paciencia)throw passageira()}
    for(let attempt=0;;attempt++){
      let status=0,retry='';
      try{
        const r=await fetchImpl(url,{headers:{'User-Agent':UA,Accept:json?'application/json':'image/*'},signal:AbortSignal.timeout(30000)});
        status=r.status;retry=r.headers?.get?.('retry-after')||'';
        if(status===404||status===410){if(!json)falhas.falhou(url,{status});return null}
        if(!r.ok)throw new Error('HTTP '+status);
        const buf=Buffer.from(await r.arrayBuffer());
        falhas.funcionou(url);
        return buf.length>15*1024*1024?null:buf;
      }catch{
        const cheio=status===429||status===503,pausa=cheio?Math.max(30000,retryAfter(retry,Date.now())):1200*(attempt+1);
        if(attempt<2&&(status>=500||!status||cheio)&&(!cheio||pausa<=paciencia)){await sleep(TEST_BASE?50:pausa);continue}
        falhas.falhou(url,{status:status>=200&&status<300?0:status,retry});throw passageira();
      }
    }
  }
  const indexes=new Map();
  function lrIndex(repo,folder){
    const key=repo+'/'+folder;
    if(indexes.has(key))return indexes.get(key);
    const task=(async()=>{
      const cache=path.join(dir('indice'),repo+'-'+folder+'.json');
      try{const saved=JSON.parse(await fsp.readFile(cache,'utf8'));if(Date.now()-saved.at<30*24*3600e3)return {names:saved.names,ix:prepareIndex(saved.names)}}catch{}
      let names=[];
      if(TEST_BASE){const b=await getBuffer(TEST_BASE+'/lr-index/'+repo+'/'+folder,{json:true});names=b?JSON.parse(b.toString('utf8')):[]}
      else{
        const headers={Accept:'application/vnd.github+json','User-Agent':UA};if(process.env.GITHUB_TOKEN)headers.Authorization='Bearer '+process.env.GITHUB_TOKEN;
        const pedir=async(sha,ms)=>{const r=await fetchImpl('https://api.github.com/repos/libretro-thumbnails/'+repo+'/git/trees/'+sha,{headers,signal:AbortSignal.timeout(ms)});if(!r.ok&&r.status!==404)throw new Error('HTTP '+r.status);return r.json()};
        const top=await pedir('master',30000);
        const f=(top.tree||[]).find(i=>i.path===folder);
        if(f){const tree=await pedir(f.sha,90000);
          names=(tree.tree||[]).map(i=>i.path).filter(n=>/\.png$/i.test(n)).map(n=>n.slice(0,-4))}
      }
      if(names.length){await fsp.mkdir(dir('indice'),{recursive:true});await fsp.writeFile(cache,JSON.stringify({at:Date.now(),names}))}
      return {names,ix:prepareIndex(names)};
    })().catch(()=>{indexes.delete(key);throw passageira()});
    indexes.set(key,task);return task;
  }
  const lrUrl=(repo,folder,name)=>TEST_BASE?TEST_BASE+'/lr-img/'+repo+'/'+folder+'/'+encodeURIComponent(name)+'.png'
    :'https://raw.githubusercontent.com/libretro-thumbnails/'+repo+'/master/'+folder+'/'+encodeURIComponent(thumbName(name))+'.png';

  // Wikipédia/Wikimedia: imagem do artigo (1 pedido por ~1,1 s; título do artigo tem que ser IGUAL ao nome do jogo)
  let lastWiki=0;
  async function wikiImage(lang,nome){
    const d=lastWiki+(TEST_BASE?20:1100)-Date.now();if(d>0)await sleep(d);lastWiki=Date.now();
    const params=new URLSearchParams({action:'query',format:'json',formatversion:'2',generator:'search',gsrsearch:nome+' '+(lang==='pt'?'jogo eletrônico':'video game'),gsrnamespace:'0',gsrlimit:'5',
      prop:'pageimages|extracts|pageprops',piprop:'thumbnail',pithumbsize:'480',pilimit:'5',exintro:'1',explaintext:'1',exlimit:'5',exchars:'400',ppprop:'disambiguation',maxlag:'5'});
    const url=TEST_BASE?TEST_BASE+'/wiki/'+lang+'?'+params:'https://'+lang+'.wikipedia.org/w/api.php?'+params;
    const b=await getBuffer(url,{json:true});if(!b)return null;
    let pages;try{pages=(JSON.parse(b.toString('utf8')).query?.pages||[]).sort((a,c)=>(a.index||0)-(c.index||0))}catch{return null}
    for(const p of pages){
      if(p.pageprops&&'disambiguation' in p.pageprops)continue;
      const text=String(p.extract||'');
      if(!p.thumbnail?.source||!sameGame(nome,p.title)||!looksLikeGame[lang].test(text.slice(0,400))||NOT_GAME.test(text.slice(0,120)))continue;
      return {url:p.thumbnail.source,page:'https://'+lang+'.wikipedia.org/wiki/'+encodeURIComponent(p.title.replace(/ /g,'_'))};
    }
    return null;
  }
  async function storeCover(serial){
    const base=TEST_BASE?TEST_BASE+'/store/'+serial:`https://store.playstation.com/store/api/chihiro/00_09_000/titlecontainer/us/en/999/${serial}_00`;
    const b=await getBuffer(base,{json:true});if(!b)return null;
    try{const data=JSON.parse(b.toString('utf8'));const images=Array.isArray(data.images)?data.images:[];
      const url=TEST_BASE?(images[0]?.url||''):((images.find(i=>Number(i.type)===10)||images.find(i=>i?.url))?.url||'');
      if(!url.startsWith('https://')&&!TEST_BASE)return null;
      return url||null}catch{return null}
  }

  // ---------------------------------------------------------------- busca automática (camadas)
  // Uma camada que não respondeu não impede as outras; se nenhuma achar, o item fica para depois em vez de virar "gerada".
  async function autoFind(it){
    let faltou=false;
    const camada=async fn=>{try{return await fn()}catch(e){if(!e.passageira)throw e;faltou=true;return null}};
    const repo=byId[it.console]?.repo||'';
    const names=[...new Set([it.nome,...(it.names||[])].filter(Boolean).map(String))];
    // 0) PlayStation Store pelo código CUSA
    if(/^CUSA\d{5}$/.test(String(it.serial||'').toUpperCase())){
      const buf=await camada(async()=>{const url=await storeCover(String(it.serial).toUpperCase());return url&&await getBuffer(url)});if(buf&&decode(buf))return {buf,origem:'playstation-store',fonte:'https://store.playstation.com/pt-br/concept/'+String(it.serial).toUpperCase()+'_00',how:'código '+it.serial};
    }
    // 1-2) libretro: nome exato → sem tags → tolerante → parecido
    const libretro=tipo=>camada(async()=>{
      const pick=choose(names,(await lrIndex(repo,FOLDERS[tipo])).ix,0.9);if(!pick.name)return null;
      const url=lrUrl(repo,FOLDERS[tipo],pick.name),buf=await getBuffer(url);
      return buf&&decode(buf)?{buf,origem:'libretro',fonte:url,how:tipo!=='capa'?FOLDERS[tipo]:pick.how==='parecido'?'semelhança '+Math.round(pick.score*100)+'%':pick.how}:null;
    });
    if(repo){const c=await libretro('capa');if(c)return c}
    // 3.1.3: fontes com conta (puladas sem ela). ROM: ScreenScraper primeiro; PS4 e o resto: IGDB e SteamGridDB primeiro.
    for(const qual of repo?['screenscraper','igdb','steamgriddb']:['igdb','steamgriddb','screenscraper']){
      const c=await camada(async()=>{
        const r=await extras.buscar(qual,{nome:it.nome,names:it.names||[],console:it.console||''});if(!r)return null;
        const buf=r.baixar?await r.baixar():await getBuffer(r.url);
        return buf&&decode(buf)?{buf,origem:r.origem,fonte:r.fonte,how:r.how}:null;
      });
      if(c)return c;
    }
    // 3) Wikipédia/Wikimedia (pt, depois en)
    for(const lang of ['pt','en']){
      const c=await camada(async()=>{const w=await wikiImage(lang,it.nome),buf=w&&await getBuffer(w.url);return buf&&decode(buf)?{buf,origem:'wikipedia',fonte:w.page,how:'artigo ('+lang+')'}:null});
      if(c)return c;
    }
    // 4) outro tipo de imagem do libretro: título, depois tela
    if(repo)for(const tipo of ['titulo','tela']){const c=await libretro(tipo);if(c)return c}
    if(faltou)throw passageira();
    return null;                                   // 5) capa gerada
  }

  let run=null;
  async function auto(items,{force=false}={}){
    if(run)return {busy:true};
    await load();
    const queue=[],seen=new Set(),adiar=db.adiar||={},ativas=extras.ativas();
    const fonteNova=e=>ativas.some(f=>!(e.tentou||[]).includes(f));     // conta cadastrada depois que o item ficou sem capa
    for(const it of Array.isArray(items)?items:[]){
      const key=String(it?.chave||'');if(!key||seen.has(key))continue;seen.add(key);
      const e=db.itens[key];
      if(e?.manual)continue;                       // a escolha manual nunca é sobrescrita
      if(e&&e.estado==='auto'&&e.id)continue;      // já tem capa
      if(e&&e.estado==='gerada'&&!force&&!fonteNova(e))continue;
      if(!force&&adiar[key]>Date.now())continue;   // não deu agora há pouco: não insiste a cada abertura
      queue.push(it);
    }
    const r=run={total:queue.length,done:0,found:0,gerada:0,adiadas:0,cancel:false};
    const paint=running=>send('owner-progress',{total:r.total,done:r.done,found:r.found,gerada:r.gerada,adiadas:r.adiadas,running});
    paint(true);
    const work=async()=>{
      while(!r.cancel&&queue.length){
        const it=queue.shift();
        try{
          const found=await autoFind(it);
          const cur=db.itens[it.chave];
          if(cur?.manual){/* escolheu à mão enquanto a busca rodava */}
          else if(found){
            const id=await storeImage(found.buf);
            if(id){db.itens[it.chave]={id,estado:'auto',origem:found.origem,fonte:found.fonte,how:found.how,nome:it.nome,console:it.console,tipo:it.tipo,em:new Date().toISOString().slice(0,10)};r.found++}
            else{db.itens[it.chave]={estado:'gerada',origem:'gerada',nome:it.nome,console:it.console,tipo:it.tipo,tentou:ativas,em:new Date().toISOString().slice(0,10)};r.gerada++}
          }else{db.itens[it.chave]={estado:'gerada',origem:'gerada',nome:it.nome,console:it.console,tipo:it.tipo,tentou:ativas,em:new Date().toISOString().slice(0,10)};r.gerada++}
          delete adiar[it.chave];
          send('owner-found',publicEntry(it.chave,db.itens[it.chave]));
        }catch{r.adiadas++;adiar[it.chave]=Date.now()+6*3600e3}
        finally{r.done++;if(r.done%5===0)paint(true);save()}
      }
    };
    try{await Promise.all(Array.from({length:Math.min(4,queue.length||1)},work))}
    finally{await save(true);if(process.env.LUME_CAPAS_CI!=='1')console.log(`[capas-dono] ${r.total} conferidos · ${r.found} com capa · ${r.gerada} gerados`);const out={total:r.total,done:r.done,found:r.found,gerada:r.gerada,adiadas:r.adiadas,canceled:r.cancel};run=null;send('owner-progress',{...out,running:false})}
    return {total:r.total,done:r.done,found:r.found,gerada:r.gerada,adiadas:r.adiadas,canceled:r.cancel};
  }

  // ---------------------------------------------------------------- capas que já estão no catálogo (2.9.10)
  // A busca acima é pelo nome; o que ela não acha ficava fora do pacote e cada aparelho baixava sozinho. Aqui cada endereço
  // de capa do catálogo ganha a chave url/…: usa a imagem que o item já tem no banco ou baixa a do catálogo, uma vez.
  async function capasDoCatalogo(lista){
    if(run)return {busy:true};
    await load();
    const grupos=new Map();
    for(const it of Array.isArray(lista)?lista:[]){
      const chave=K.url(it?.url);if(!chave)continue;
      if(!grupos.has(chave))grupos.set(chave,{chave,url:String(it.url),itens:[]});
      if(it.chave)grupos.get(chave).itens.push(it);
    }
    const queue=[...grupos.values()],r=run={total:queue.length,guardadas:0,falhas:0,cancel:false};
    const serve=e=>e?.id&&fs.existsSync(imgFile(e.id))?e:null;
    const work=async()=>{
      while(!r.cancel&&queue.length){
        const g=queue.shift();
        try{
          // capa enviada na Administração = o dono trocou a deste jogo: vale a imagem dela, e o jogo passa a usá-la no pacote
          const doDono=/\/catalog\/capa\//.test(g.url),ja=serve(db.itens[g.chave]);
          const doItem=g.itens.map(it=>serve(db.itens[it.chave]));
          let e=doItem.find(x=>x?.manual)||(doDono?ja?.dono&&ja:ja||doItem.find(Boolean));      // a escolhida à mão vale também para o endereço do catálogo
          if(!e){
            let buf=await getBuffer(g.url);if(buf&&!decode(buf))buf=await converter(buf);   // webp e outros: o navegador interno converte
            const id=buf?await storeImage(buf):'';
            if(!id){r.falhas++;continue}                                                      // a próxima rodada tenta de novo
            e={id,origem:'catalogo',fonte:'',...(doDono?{dono:true}:{})};
          }
          enderecos.set(e.id,g.url);
          db.itens[g.chave]={id:e.id,estado:'auto',origem:e.origem||'catalogo',fonte:e.fonte||'',...(e.dono?{dono:true}:{})};r.guardadas++;
          for(const it of g.itens){
            const atual=db.itens[it.chave];if(atual?.manual||(serve(atual)&&!e.dono)||(e.dono&&atual?.id===e.id))continue;
            db.itens[it.chave]={id:e.id,estado:'auto',origem:e.origem||'catalogo',fonte:e.fonte||'',how:'capa do catálogo',...(e.dono?{dono:true}:{}),nome:it.nome,console:it.console,tipo:it.tipo,em:new Date().toISOString().slice(0,10)};
          }
          save();
        }catch{r.falhas++}
      }
    };
    try{await Promise.all(Array.from({length:6},work))}
    finally{await save(true);run=null}
    return {total:r.total,guardadas:r.guardadas,falhas:r.falhas,canceled:r.cancel};
  }

  // Capas guardadas antes de existir a cópia grande: baixa a MESMA imagem de novo, uma vez. Só vale se o conteúdo for igual (o id é o resumo dele).
  const enderecos=new Map();                         // id -> endereço da capa no catálogo (capasDoCatalogo)
  async function melhorar({ate=Infinity}={}){
    if(run)return {busy:true};
    await load();const nao=db.semGrande||={},fila=new Map();
    for(const e of Object.values(db.itens)){
      if(!e?.id||fila.has(e.id)||nao[e.id]||fs.existsSync(grandeFile(e.id)))continue;
      const url=/^https:\/\//.test(e.fonte||'')?e.fonte:enderecos.get(e.id);if(url)fila.set(e.id,url);
    }
    const queue=[...fila],r=run={total:queue.length,feitas:0,cancel:false};
    const work=async()=>{
      while(!r.cancel&&queue.length&&Date.now()<ate){
        const [id,url]=queue.shift();
        try{
          let buf=await getBuffer(url);if(buf&&!decode(buf))buf=await converter(buf);
          if(buf&&sha1(buf).slice(0,16)===id){await guardarGrande(id,decode(buf));r.feitas++}
          if(!fs.existsSync(grandeFile(id)))nao[id]=1;      // mudou, saiu do ar ou é pequena: fica a que já existe
        }catch{}                                            // site ocupado: a próxima rodada tenta
        save();
      }
    };
    try{await Promise.all(Array.from({length:4},work))}finally{await save(true);run=null}
    return {total:r.total,feitas:r.feitas};
  }

  // ---------------------------------------------------------------- escolha manual
  async function candidates({console:consoleId,nome,query,pasta='capa'}={}){
    const repo=byId[consoleId]?.repo;if(!repo)return [];
    const {names}=await lrIndex(repo,FOLDERS[pasta]||FOLDERS.capa);
    const q=K.normName(query||nome||'');const words=String(query||nome||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').split(/[^a-z0-9]+/).filter(Boolean);
    const scored=[];
    for(const n of names){
      const norm=K.normName(n);if(!norm)continue;
      const flat=n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
      const hit=words.length?words.filter(w=>flat.includes(w)).length/words.length:0;
      const s=norm===q?2:(norm.includes(q)&&q.length>2)?1.5+q.length/norm.length:hit;
      if(s>=(words.length>1?0.5:0.99))scored.push({n,s});
    }
    scored.sort((a,b)=>b.s-a.s||a.n.length-b.n.length);
    return scored.slice(0,36).map(x=>({name:x.n,pasta,repo,url:lrUrl(repo,FOLDERS[pasta]||FOLDERS.capa,x.n)}));
  }
  async function setManual(key,buf,{fonte,origem='manual',nome,console:consoleId,tipo}={}){
    await load();
    const id=await storeImage(buf);if(!id)throw new Error('Não consegui abrir essa imagem (use PNG ou JPEG).');
    db.itens[key]={id,estado:'manual',manual:true,origem,fonte:fonte||'',nome,console:consoleId,tipo,em:new Date().toISOString().slice(0,10)};
    await save(true);return publicEntry(key,db.itens[key]);
  }
  async function pick(key,item,source){
    if(!key)throw new Error('Item sem chave.');
    let buf=null,fonte='';
    if(source?.tipo==='libretro'){
      const folder=FOLDERS[source.pasta]||FOLDERS.capa;fonte=lrUrl(String(source.repo),folder,String(source.name));
      if(!byId[item?.console]||byId[item.console].repo!==source.repo)throw new Error('Base de capas inválida.');
      buf=await getBuffer(fonte);
    }else if(source?.tipo==='arquivo'){
      const p=String(source.path||'');fonte=path.basename(p);buf=await fsp.readFile(p);
    }else if(source?.tipo==='url'){
      const u=String(source.url||'').trim();if(!/^https:\/\/[^\s]+$/i.test(u))throw new Error('Use um link https:// de imagem.');
      fonte=u;buf=await getBuffer(u);
    }else throw new Error('Origem desconhecida.');
    if(!buf)throw new Error('Não consegui baixar essa imagem.');
    return setManual(key,buf,{fonte,nome:item?.nome,console:item?.console,tipo:item?.tipo});
  }
  async function setGenerated(key,item){await load();db.itens[key]={estado:'gerada',manual:true,origem:'gerada',nome:item?.nome,console:item?.console,tipo:item?.tipo,em:new Date().toISOString().slice(0,10)};await save(true);return publicEntry(key,db.itens[key])}
  async function clear(key){await load();delete db.itens[key];await save(true);return true}
  async function state(keys){
    await load();const out={};
    for(const k of Array.isArray(keys)?keys:Object.keys(db.itens)){const e=publicEntry(k,db.itens[k]);if(e)out[k]=e}
    return out;
  }
  function counts(){
    const c={total:0,auto:0,manual:0,gerada:0,imagens:0};const ids=new Set();
    for(const [k,e] of Object.entries(db.itens||{})){if(k.startsWith('url/'))continue;c.total++;if(e.manual&&e.estado==='manual')c.manual++;else if(e.estado==='auto')c.auto++;else c.gerada++;if(e.id)ids.add(e.id)}
    c.imagens=ids.size;return c;
  }

  // ---------------------------------------------------------------- exportador
  // desktop: capas/indice.json + capas/img/<id>.jpg (240x320) + capas/CREDITOS.txt
  async function exportDesktop(out){
    await load();
    const capas={},ids={},gerados=[];
    for(const [key,e] of Object.entries(db.itens)){
      if(e.estado==='gerada'||!e.id){gerados.push(key);continue}
      if(!fs.existsSync(imgFile(e.id))){gerados.push(key);continue}
      capas[key]=e.id;
      ids[e.id]||={w:W,h:H,origem:e.origem==='manual'?'manual':e.origem,fonte:e.fonte||''};
    }
    await fsp.mkdir(path.join(out,'img'),{recursive:true});
    for(const f of await fsp.readdir(path.join(out,'img')))if(/\.jpg$/i.test(f))await fsp.rm(path.join(out,'img',f),{force:true});   // só nossos .jpg
    for(const id of Object.keys(ids))await fsp.copyFile(imgFile(id),path.join(out,'img',id+'.jpg'));
    const index={v:1,capas,ids,gerados:gerados.sort()};
    await fsp.writeFile(path.join(out,'indice.json'),JSON.stringify(index));
    // descrições (Wikipédia/loja, já traduzidas) que o dono juntou: capas/descricoes.json = {"v":1,"itens":{"<console>:<nome tolerante>":{descricao,fonte,url,idioma}}}
    let descCount=0;
    try{
      const info=JSON.parse(await fsp.readFile(path.join(app.getPath('userData'),'cache','loja-info','descricoes.json'),'utf8')).itens||{};
      const itens={};for(const [k,v] of Object.entries(info)){if(v&&v.descricao)itens[k]={descricao:v.descricao,fonte:v.fonte||'',url:v.url||'',idioma:v.idioma||''}}
      descCount=Object.keys(itens).length;
      await fsp.writeFile(path.join(out,'descricoes.json'),JSON.stringify({v:1,itens}));
    }catch{await fsp.rm(path.join(out,'descricoes.json'),{force:true})}
    const by={};for(const [id,m] of Object.entries(ids)){(by[m.origem]||=[]).push(m.fonte||id)}
    const lines=['CRÉDITOS DAS CAPAS — Lume','','As capas pertencem aos seus respectivos donos (jogos, editoras e artistas). Estas imagens foram reunidas apenas para identificar cada item.','',
      'libretro-thumbnails (https://github.com/libretro-thumbnails): '+(by.libretro||[]).length+' imagens','PlayStation Store (https://store.playstation.com): '+(by['playstation-store']||[]).length+' imagens',
      'IGDB (https://www.igdb.com): '+(by.igdb||[]).length+' imagens','SteamGridDB (https://www.steamgriddb.com): '+(by.steamgriddb||[]).length+' imagens',
      'ScreenScraper (https://www.screenscraper.fr): '+(by.screenscraper||[]).length+' imagens',
      'Wikipédia / Wikimedia Commons: '+(by.wikipedia||[]).length+' imagens — autores e licenças em cada página:',...[...new Set(by.wikipedia||[])].sort().map(u=>'  '+u),
      'Capas que já estavam no catálogo: '+(by.catalogo||[]).length+' imagens','Escolhidas à mão pelo dono: '+(by.manual||[]).length+' imagens','Capas geradas pelo app (sem imagem): '+gerados.length,''];
    await fsp.writeFile(path.join(out,'CREDITOS.txt'),lines.join('\r\n'));
    return {alvo:'desktop',saida:out,capas:Object.keys(capas).length,imagens:Object.keys(ids).length,gerados:gerados.length,descricoes:descCount};
  }
  // ps4: capas.pak (LCP1, 120x160). grande: capas-grandes.pak, no mesmo formato, com a cópia grande ou, sem ela, a de 240x320.
  async function exportPs4(file,grande=false){
    await load();
    const blobs=new Map(),entries=[],seen=new Map();let colisoes=0,gerados=0;
    for(const [key,e] of Object.entries(db.itens)){
      if(e.estado==='gerada'||!e.id){gerados++;continue}
      let blob=blobs.get(e.id);
      if(!blob&&grande){blob=await fsp.readFile(grandeFile(e.id)).catch(()=>fsp.readFile(imgFile(e.id))).catch(()=>null);if(!blob){gerados++;continue}blobs.set(e.id,blob)}
      if(!blob){const buf=await origBuffer(e.id);const img=buf&&decode(buf);if(!img){gerados++;continue}blob=fitJpeg(img,PW,PH,Q_PS4);blobs.set(e.id,blob)}
      const h=K.fnv1a64(key);
      if(seen.has(h)){colisoes++;continue}
      seen.set(h,key);entries.push({h,id:e.id});
    }
    entries.sort((a,b)=>a.h<b.h?-1:a.h>b.h?1:0);
    const head=Buffer.alloc(16);head.write('LCP1',0,'ascii');head.writeUInt32LE(entries.length,4);
    const table=Buffer.alloc(entries.length*16);
    const offsets=new Map();let pos=16+table.length;const parts=[];
    for(const id of new Set(entries.map(e=>e.id))){offsets.set(id,pos);parts.push(blobs.get(id));pos+=blobs.get(id).length}
    entries.forEach((e,i)=>{table.writeBigUInt64LE(e.h,i*16);table.writeUInt32LE(offsets.get(e.id),i*16+8);table.writeUInt32LE(blobs.get(e.id).length,i*16+12)});
    await fsp.mkdir(path.dirname(file),{recursive:true});
    await fsp.writeFile(file,Buffer.concat([head,table,...parts]));
    return {alvo:'ps4',saida:file,capas:entries.length,imagens:blobs.size,gerados,colisoes,bytes:pos};
  }
  function exportDefaults(alvo,saida){
    if(saida)return saida;
    // 2.9.4: sem pasta antiga fixa; no código-fonte vai direto para o app PS4 do repositório (ps4/assets/misc)
    if(alvo==='ps4')return app.isPackaged?path.join(documentsDir?documentsDir():app.getPath('documents'),'Lume','pacote-capas','ps4','capas.pak'):path.join(appRoot,'..','ps4','assets','misc','capas.pak');
    return app.isPackaged?path.join(documentsDir?documentsDir():app.getPath('documents'),'Lume','pacote-capas','desktop','capas'):path.join(appRoot,'capas');
  }
  async function exportar({alvo,saida}={}){
    if(alvo!=='desktop'&&alvo!=='ps4')throw new Error('Use --alvo desktop ou --alvo ps4.');
    const target=exportDefaults(alvo,saida);
    if(alvo==='desktop')return exportDesktop(target);
    const r=await exportPs4(target);r.grandes=(await exportPs4(path.join(path.dirname(target),'capas-grandes.pak'),true)).bytes;return r;
  }
  // linha de comando: electron . --exportar-capas --alvo desktop|ps4 [--saida <caminho>] [--biblioteca <Lume Games Data>]
  async function exportCli(argv){
    const opt=n=>{const i=argv.indexOf(n);return i>=0&&argv[i+1]?argv[i+1]:''};
    if(opt('--biblioteca'))process.env.LUME_OWNER_PASTA=path.join(opt('--biblioteca'),'owner','capas');
    try{const r=await exportar({alvo:opt('--alvo'),saida:opt('--saida')});console.log('[capas-dono] exportado: '+JSON.stringify(r));return 0}
    catch(error){console.log('[capas-dono] erro: '+error.message);return 1}
  }

  // ---------------------------------------------------------------- IPC (só no modo dono)
  const guard=fn=>async(e,...a)=>{if(!enabled())throw new Error('Modo dono desligado.');return fn(e,...a)};
  ipcMain.handle('owner-status',async()=>{const on=enabled();if(on)await load();return {owner:on,origem:on?(readAdmin()?'conta':'arquivo'):'',pasta:on?root():'',contagem:on?counts():null}});
  ipcMain.handle('owner-state',guard((_e,keys)=>state(keys)));
  ipcMain.handle('owner-auto',guard((_e,items,opts)=>auto(items,opts||{})));
  ipcMain.handle('owner-capas-catalogo',guard((_e,lista)=>capasDoCatalogo(lista)));
  ipcMain.handle('owner-auto-cancel',guard(()=>{if(run)run.cancel=true;return true}));
  ipcMain.handle('owner-candidates',guard((_e,q)=>candidates(q||{})));
  ipcMain.handle('owner-pick',guard((_e,key,item,source)=>pick(String(key||''),item||{},source||{})));
  ipcMain.handle('owner-pick-file',guard(async()=>{
    const r=await dialog.showOpenDialog(getWindow?.(),{title:'Escolher imagem da capa',properties:['openFile'],filters:[{name:'Imagens',extensions:['png','jpg','jpeg']}]});
    return r.canceled||!r.filePaths[0]?'':r.filePaths[0];
  }));
  ipcMain.handle('owner-generate',guard((_e,key,item)=>setGenerated(String(key||''),item||{})));
  ipcMain.handle('owner-clear',guard((_e,key)=>clear(String(key||''))));
  ipcMain.handle('owner-export',guard((_e,alvo,saida)=>exportar({alvo,saida:process.env.LUME_HOMEBREW_USER_DATA?saida:undefined})));   // caminho livre só nos testes
  ipcMain.handle('owner-open-folder',guard(async()=>{await fsp.mkdir(root(),{recursive:true});await shell.openPath(root());return true}));
  // para o app do dono usar o próprio banco nos cartões (capa guardada no banco)
  const lookupUrl=key=>{if(!enabled()||!db)return '';const e=db.itens[key];return e?.id&&fs.existsSync(imgFile(e.id))?urlOf(e.id):''};
  const imagem=async chave=>{await load();const e=db.itens[chave];return e?.id?origBuffer(e.id):null};
  return {imagem,enabled,setAccount,load,auto,capasDoCatalogo,melhorar,cancelar:()=>{if(run)run.cancel=true},state,exportar,exportCli,lookupUrl,counts,root,autoFind,candidates,pick,storeImage};
}
module.exports={createOwnerCovers};
