// 2.7.0: capas que faltam na Loja (Jogos e ROMs), com cache no PC. As descrições curtas ficam no loja-info.js.
//
// Capas:
//  - Jogos de PS4 com código CUSA: PlayStation Store (a mesma consulta do "Sincronizar todas as capas").
//  - Demais (PS1, PS2, PSP, ROMs...): libretro-thumbnails, com a comparação tolerante do tools/buscar-capas.mjs
//    (sem acentos, sem "The", romanos viram números, Dice >= 0,9 e mesma primeira palavra).
//  - Cada capa fica em <userData>\cache\loja-capas\<sha1(chave)>.<ext>; quem não tem capa fica marcado por 7 dias.
//  - O relatório (com nomes) vai para Documentos\Lume\Relatório de capas da Loja.html/.csv. No log só contagens.
const fs=require('fs');
const fsp=require('fs/promises');
const path=require('path');
const crypto=require('crypto');
const {pathToFileURL}=require('url');

// plataforma do catalog-platforms.js -> pasta do libretro-thumbnails
const REPOS={
  ps1:'Sony_-_PlayStation',ps2:'Sony_-_PlayStation_2',ps3:'Sony_-_PlayStation_3',psp:'Sony_-_PlayStation_Portable',
  nes:'Nintendo_-_Nintendo_Entertainment_System',snes:'Nintendo_-_Super_Nintendo_Entertainment_System',n64:'Nintendo_-_Nintendo_64',
  gb:'Nintendo_-_Game_Boy',gbc:'Nintendo_-_Game_Boy_Color',gba:'Nintendo_-_Game_Boy_Advance',nds:'Nintendo_-_Nintendo_DS',
  n3ds:'Nintendo_-_Nintendo_3DS',gc:'Nintendo_-_GameCube',wii:'Nintendo_-_Wii',
  md:'Sega_-_Mega_Drive_-_Genesis',sms:'Sega_-_Master_System_-_Mark_III',gg:'Sega_-_Game_Gear',saturn:'Sega_-_Saturn',dc:'Sega_-_Dreamcast',
  pce:'NEC_-_PC_Engine_-_TurboGrafx_16',neogeo:'SNK_-_Neo_Geo',arcade:'MAME',
  a2600:'Atari_-_2600',a5200:'Atari_-_5200',a7800:'Atari_-_7800',xbox:'Microsoft_-_Xbox'
};
const MISS_DAYS=7;
// Só para os testes automáticos: LUME_LOJA_CAPAS_TESTE=<http://127.0.0.1:porta> troca a PlayStation Store e o
// libretro-thumbnails por um servidor local com capas inventadas. Sem a variável, nada muda.
const TEST_BASE=/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.LUME_LOJA_CAPAS_TESTE||'')?process.env.LUME_LOJA_CAPAS_TESTE:'';

// ---------------------------------------------------------------- nomes (mesmas regras do tools/buscar-capas.mjs)
const REGION_ORDER=['USA','World','Brazil','Europe'];
const stripTags=n=>String(n).replace(/\s*[([][^)\]]*[)\]]/g,'').trim();
const normalize=n=>stripTags(n).toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'');
const thumbName=n=>String(n).replace(/[&*/:`<>?\\|"]/g,'_');
const regionRank=n=>{const tags=(String(n).match(/\(([^)]*)\)/g)||[]).join(' ');const i=REGION_ORDER.findIndex(r=>new RegExp('\\b'+r+'\\b','i').test(tags));return i<0?REGION_ORDER.length:i};
const bestByRegion=list=>[...list].sort((a,b)=>regionRank(a)-regionRank(b)||a.length-b.length)[0];
const ROMAN={ii:'2',iii:'3',iv:'4',v:'5',vi:'6',vii:'7',viii:'8',ix:'9',x:'10'};
function words(n){
  let s=stripTags(n).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/&/g,' and ');
  s=s.replace(/,\s*the\b/g,' ').replace(/^the\s+/,'');
  return s.split(/[^a-z0-9]+/).filter(Boolean).map(w=>ROMAN[w]||w).filter(w=>w!=='the');
}
const loose=n=>words(n).join('');
function bigrams(ws){const s=ws.join(' '),m=new Map();for(let i=0;i<s.length-1;i++){const k=s.slice(i,i+2);m.set(k,(m.get(k)||0)+1)}return {m,n:Math.max(0,s.length-1)}}
function diceBg(A,B){
  if(!A.n||!B.n)return 0;
  if(2*Math.min(A.n,B.n)/(A.n+B.n)<0.55)return 0;          // tamanhos muito diferentes: nem calcula
  const [small,large]=A.m.size<B.m.size?[A.m,B.m]:[B.m,A.m];let inter=0;
  for(const [k,v] of small)inter+=Math.min(v,large.get(k)||0);
  return (2*inter)/(A.n+B.n);
}
const dice=(a,b)=>diceBg(bigrams(a),bigrams(b));
// "Sonic 3" não pode pegar a capa do "Sonic 2": os números do título precisam ser os mesmos.
const numbersOf=ws=>ws.filter(w=>/^\d+$/.test(w)).sort().join(' ');
const sameNumbers=(a,b)=>numbersOf(a)===numbersOf(b);
// Prepara o índice uma vez por console (milhares de nomes): evita refazer words()/loose() a cada jogo.
function prepareIndex(names){
  const byNorm=new Map(),byLoose=new Map(),exact=new Set(names);
  for(const n of names){
    const a=normalize(n);if(a){if(!byNorm.has(a))byNorm.set(a,[]);byNorm.get(a).push(n)}
    const w=words(n),l=w.join('');if(l){if(!byLoose.has(l))byLoose.set(l,{words:w,bg:null,names:[]});byLoose.get(l).names.push(n)}
  }
  return {exact,byNorm,byLoose};
}
// 1) exato; 2) igual sem as (tags); 3) igual na comparação tolerante; 4) parecido (Dice >= minimo e mesma 1ª palavra).
function choose(candidates,ix,minimo=0.9){
  const names=[...new Set(candidates.filter(Boolean).map(String))];
  for(const n of names)if(ix.exact.has(thumbName(n))||ix.exact.has(n))return {name:ix.exact.has(n)?n:thumbName(n),how:'exato',score:1};
  for(const n of names){const m=ix.byNorm.get(normalize(n));if(m?.length)return {name:bestByRegion(m),how:'sem tags',score:1}}
  for(const n of names){const m=ix.byLoose.get(loose(n));if(m)return {name:bestByRegion(m.names),how:'tolerante',score:1}}
  let top=[];
  for(const n of names){
    const ww=words(n);if(!ww.length)continue;
    const scored=[],q=bigrams(ww);
    for(const entry of ix.byLoose.values()){entry.bg||=bigrams(entry.words);const sc=diceBg(q,entry.bg);if(sc>=0.55)scored.push({entry,s:sc})}
    scored.sort((a,b)=>b.s-a.s);
    const best=scored.slice(0,3).map(x=>({name:bestByRegion(x.entry.names),score:x.s,first:x.entry.words[0]}));
    if(best[0]&&best[0].score>=minimo&&best[0].first===ww[0]&&sameNumbers(ww,words(best[0].name)))return {name:best[0].name,how:'parecido',score:best[0].score,top:best};
    if(!top.length||(best[0]&&best[0].score>top[0].score))top=best;
  }
  return {name:'',how:'nao',score:top[0]?.score||0,top};
}

// ---------------------------------------------------------------- módulo
function createLojaCovers({app,ipcMain,shell,getWindow,fetchImpl=fetch,documentsDir,allowed=()=>true}){
  const root=()=>path.join(app.getPath('userData'),'cache','loja-capas');
  const infoRoot=()=>path.join(app.getPath('userData'),'cache','loja-info');   // pasta das descrições (loja-info.js)
  const indexFile=()=>path.join(root(),'capas.json');
  const reportDir=()=>documentsDir?documentsDir():path.join(app.getPath('documents'),'Lume');
  const sha1=t=>crypto.createHash('sha1').update(t).digest('hex');
  let state=null;          // {covers:{chave:{file,via,how,at}}, misses:{chave:{at,top}}}
  async function load(){
    if(state)return state;
    try{state=JSON.parse(await fsp.readFile(indexFile(),'utf8'))}catch{state={}}
    state.covers||={};state.misses||={};
    // limpa entradas cujo arquivo sumiu
    for(const [key,entry] of Object.entries(state.covers))if(!fs.existsSync(path.join(root(),entry.file)))delete state.covers[key];
    return state;
  }
  let saveTimer=null;
  function save(){clearTimeout(saveTimer);saveTimer=setTimeout(async()=>{try{await fsp.mkdir(root(),{recursive:true});await fsp.writeFile(indexFile()+'.tmp',JSON.stringify(state));await fsp.rename(indexFile()+'.tmp',indexFile())}catch{}},400)}
  const urlOf=entry=>pathToFileURL(path.join(root(),entry.file)).href;

  // ---------- índice do libretro-thumbnails (mesmo formato de cache do retro.js, mas guardado aqui)
  const indexes=new Map();
  function repoIndex(repo){
    if(indexes.has(repo))return indexes.get(repo);
    const task=(async()=>{
      const file=path.join(root(),'indice-'+repo+'.json');
      try{const saved=JSON.parse(await fsp.readFile(file,'utf8'));if(Date.now()-saved.at<30*24*3600e3)return prepareIndex(saved.names)}catch{}
      if(TEST_BASE){const names=await (await fetchImpl(TEST_BASE+'/indice/'+repo)).json();return prepareIndex(Array.isArray(names)?names:[])}
      const headers={Accept:'application/vnd.github+json','User-Agent':'Lume-Homebrew-Desktop'};
      if(process.env.GITHUB_TOKEN)headers.Authorization='Bearer '+process.env.GITHUB_TOKEN;
      const top=await (await fetchImpl('https://api.github.com/repos/libretro-thumbnails/'+repo+'/git/trees/master',{headers,signal:AbortSignal.timeout(20000)})).json();
      const folder=(top.tree||[]).find(i=>i.path==='Named_Boxarts');if(!folder)return prepareIndex([]);
      const tree=await (await fetchImpl('https://api.github.com/repos/libretro-thumbnails/'+repo+'/git/trees/'+folder.sha,{headers,signal:AbortSignal.timeout(60000)})).json();
      const names=(tree.tree||[]).map(i=>i.path).filter(n=>/\.png$/i.test(n)).map(n=>n.slice(0,-4));
      if(names.length){await fsp.mkdir(root(),{recursive:true});await fsp.writeFile(file,JSON.stringify({at:Date.now(),names}))}
      return prepareIndex(names);
    })().catch(()=>{indexes.delete(repo);return null});
    indexes.set(repo,task);return task;
  }
  async function download(url,base){
    for(let attempt=0;attempt<3;attempt++){
      try{
        const r=await fetchImpl(url,{signal:AbortSignal.timeout(30000)});
        if(r.status===404)return '';
        if(!r.ok)throw new Error('HTTP '+r.status);
        const data=Buffer.from(await r.arrayBuffer());
        const head=data.subarray(0,4).toString('hex');
        const ext=head==='89504e47'?'.png':head.startsWith('ffd8ff')?'.jpg':head==='52494646'?'.webp':'';
        if(!ext)return '';
        const file=base+ext,target=path.join(root(),file);
        await fsp.mkdir(root(),{recursive:true});await fsp.writeFile(target+'.tmp',data);await fsp.rename(target+'.tmp',target);
        return file;
      }catch{await new Promise(r=>setTimeout(r,1200*(attempt+1)))}
    }
    return '';
  }
  async function storeCover(serial){
    if(TEST_BASE){try{const r=await fetchImpl(TEST_BASE+'/store/'+serial);return r.ok?TEST_BASE+'/img/store/'+serial:''}catch{return ''}}
    for(const [country,language] of [['us','en'],['br','pt']]){
      try{
        const r=await fetchImpl(`https://store.playstation.com/store/api/chihiro/00_09_000/titlecontainer/${country}/${language}/999/${serial}_00`,{redirect:'error',signal:AbortSignal.timeout(12000)});
        if(!r.ok)continue;
        const data=await r.json();const images=Array.isArray(data.images)?data.images:[];
        const url=(images.find(i=>Number(i.type)===10)||images.find(i=>i?.url))?.url||'';
        if(url.startsWith('https://'))return url;
      }catch{}
    }
    return '';
  }

  // ---------- uma rodada (o renderer manda só os itens que estão sem capa)
  let run=null;
  const send=(channel,data)=>{try{const w=getWindow();if(w&&!w.isDestroyed())w.webContents.send(channel,data)}catch{}};
  async function fill(items,{force=false,minimo=0.9,report=true}={}){
    if(!allowed())return {total:0,bloqueado:true};      // 2.9.0: só a conta dona busca capa
    if(run)return {busy:true};
    await load();
    const now=Date.now();
    const seen=new Set();
    const queue=[];
    for(const it of Array.isArray(items)?items:[]){
      const key=String(it?.key||'');if(!key||seen.has(key))continue;seen.add(key);
      if(state.covers[key])continue;
      const miss=state.misses[key];
      if(!force&&miss&&now-miss.at<MISS_DAYS*864e5)continue;
      queue.push({key,serial:String(it.serial||'').toUpperCase(),platform:String(it.platform||''),kind:it.kind==='rom'?'rom':'game',
        names:(Array.isArray(it.names)?it.names:[]).map(String).filter(Boolean).slice(0,3),label:String(it.label||it.names?.[0]||'')});
    }
    run={total:queue.length,done:0,found:0,similar:0,none:0,cancel:false,rows:[]};
    const r=run;
    const paint=()=>send('loja-covers-progress',{total:r.total,done:r.done,found:r.found,similar:r.similar,none:r.none,running:true});
    paint();
    const work=async()=>{
      while(!r.cancel&&queue.length){
        const it=queue.shift();
        try{
          let file='',via='',how='',top=[];
          if(/^CUSA\d{5}$/.test(it.serial)){
            const url=await storeCover(it.serial);
            if(url){file=await download(url,sha1(it.key));via='PlayStation Store';how='código '+it.serial}
          }
          const repo=REPOS[it.platform];
          if(!file&&repo){
            const ix=await repoIndex(repo);
            if(ix){
              const pick=choose(it.names,ix,minimo);top=pick.top||[];
              if(pick.name){
                file=await download((TEST_BASE?TEST_BASE+'/img/':'https://raw.githubusercontent.com/libretro-thumbnails/')+repo+(TEST_BASE?'/':'/master/Named_Boxarts/')+encodeURIComponent(thumbName(pick.name))+'.png',sha1(it.key));
                via='libretro-thumbnails';how=pick.how==='parecido'?'semelhança '+Math.round(pick.score*100)+'%':pick.how;
                if(file&&pick.how==='parecido'){r.similar++;r.rows.push({...it,status:'Aplicada por semelhança ('+Math.round(pick.score*100)+'%)',used:pick.name,top})}
              }
            }
          }
          if(file){
            state.covers[it.key]={file,via,how,at:Date.now()};delete state.misses[it.key];r.found++;
            send('loja-covers-found',{key:it.key,url:urlOf(state.covers[it.key])});
          }else{
            state.misses[it.key]={at:Date.now()};r.none++;
            r.rows.push({...it,status:repo||/^CUSA/.test(it.serial)?'Não encontrada':'Sem base de capas para este console',top});
          }
          save();
        }catch{r.none++}
        finally{r.done++;if(r.done%5===0||!queue.length)paint()}
      }
    };
    try{await Promise.all(Array.from({length:Math.min(4,queue.length||1)},work))}
    finally{run=null}
    let reportFile='';
    if(report&&r.rows.length)reportFile=await writeReport(r).catch(()=>'');
    // log só com números (nada de nomes)
    console.log(`[loja-capas] ${r.total} conferidas · ${r.found} novas (${r.similar} por semelhança) · ${r.none} sem capa`);
    const result={total:r.total,found:r.found,similar:r.similar,none:r.none,canceled:r.cancel,report:reportFile};
    send('loja-covers-progress',{...result,done:r.done,running:false});
    return result;
  }
  const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const csvq=s=>'"'+String(s??'').replace(/"/g,'""')+'"';
  async function writeReport(r){
    const dir=reportDir();await fsp.mkdir(dir,{recursive:true});
    const when=new Date().toLocaleString('pt-BR');
    const rows=r.rows.map(x=>`<tr><td>${esc(x.kind==='rom'?'ROM':'Jogo')}</td><td>${esc(x.platform.toUpperCase())}</td><td>${esc(x.label)}${x.names[1]&&x.names[1]!==x.label?'<br><small>'+esc(x.names[1])+'</small>':''}</td><td class="${x.used?'ok':'no'}">${esc(x.status)}${x.used?'<br><small>usada: '+esc(x.used)+'</small>':''}</td><td>${(x.top||[]).map(s=>esc(s.name)+' <small>('+Math.round(s.score*100)+'%)</small>').join('<br>')||'<small>nenhuma parecida</small>'}</td></tr>`).join('\n');
    const html=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Lume — capas da Loja</title><style>body{font:14px system-ui;background:#0b1024;color:#e9f2ff;margin:24px}h1{font-size:22px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #26305a;padding:8px;text-align:left;vertical-align:top}th{color:#63e6ff}.ok{color:#ffc46b}.no{color:#ff7b8f}small{color:#9aa6c8}p{color:#b8c3e6}</style>
<h1>Capas da Loja — ${esc(when)}</h1>
<p>Conferidas: ${r.total} · novas: ${r.found} (por semelhança, confira: ${r.similar}) · sem capa: ${r.none}</p>
<p>"Aplicada por semelhança" pegou o nome mais parecido da base de capas. Em "Não encontrada", a coluna Sugestões mostra os 3 nomes mais próximos. Itens sem capa são conferidos de novo depois de ${MISS_DAYS} dias (ou ao clicar em "Buscar capas da Loja" nas Configurações).</p>
<table><tr><th>Tipo</th><th>Console</th><th>Nome</th><th>Resultado</th><th>Sugestões (base de capas)</th></tr>
${rows}
</table></html>`;
    const file=path.join(dir,'Relatório de capas da Loja.html');
    await fsp.writeFile(file,html);
    const csv=['tipo;console;nome;arquivo;resultado;capa usada;sugestao 1;sugestao 2;sugestao 3',...r.rows.map(x=>[x.kind==='rom'?'ROM':'Jogo',x.platform.toUpperCase(),x.label,x.names[1]||'',x.status,x.used||'',...(x.top||[]).map(s=>s.name)].map(csvq).join(';'))].join('\r\n');
    await fsp.writeFile(path.join(dir,'Relatório de capas da Loja.csv'),'﻿'+csv);
    return file;
  }

  ipcMain.handle('loja-covers-known',async()=>{await load();const out={};for(const [k,e] of Object.entries(state.covers))out[k]=urlOf(e);return out});
  ipcMain.handle('loja-covers-fill',(_e,items,opts)=>fill(items,opts||{}));
  ipcMain.handle('loja-covers-cancel',()=>{if(run)run.cancel=true;return true});
  ipcMain.handle('loja-open',async(_e,which)=>{
    if(which==='relatorio'){const f=path.join(reportDir(),'Relatório de capas da Loja.html');if(!fs.existsSync(f))return false;await shell.openPath(f);return true}
    if(which==='descricoes'){await fsp.mkdir(infoRoot(),{recursive:true});await shell.openPath(infoRoot());return true}
    return false;
  });
  return {fill,load,root};
}

module.exports={createLojaCovers,choose,prepareIndex,words,loose,dice,REPOS};
