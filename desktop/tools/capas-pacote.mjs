// Pacote de capas: conferir e juntar. Roda nos workflows, só com Node. Formato: desktop/FORMATO-PACOTE-CAPAS.md.
//   node capas-pacote.mjs confere --pak capas.pak            (PS4 e Bartop)   sai com erro se não presta
//   node capas-pacote.mjs confere --desktop pasta/capas
//   node capas-pacote.mjs juntar --antes <pasta> --novo <pasta> --trocadas trocadas.json
//     cada pasta tem desktop/capas, ps4/capas.pak e ps4/capas-grandes.pak; o resultado fica em --novo.
//   node capas-pacote.mjs grandes --desktop pasta/capas --pak capas-grandes.pak   (as de 240x320, enquanto não há um publicado)
// Juntar só acrescenta: capa que já foi publicada nunca some nem muda, a não ser a que o dono trocou (trocadas.json).
// Nas grandes, a MESMA imagem (mesmo id) pode ser trocada por uma cópia maior; outra imagem, não.
// O pacote não leva link de download. Teste: desktop/test/test-capas-pacote.js (dados inventados).
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const K=createRequire(import.meta.url)('../app/capas-chave.js');
const erro=m=>{throw new Error(m)};
const LIMITE_GRANDES=600*2**20;                        // cabe no PKG e na imagem do Bartop; o que passar fica só com a de 120x160
const LIMITE=200000;                                   // o mesmo do lume_capas_header (ps4/SDL2/lume_capas.cpp)
const LINK=/magnet:\?|xt=urn:btih|https?:\/\/[^"\s]+\.(?:torrent|pkg)\b|archive\.org\/download\//i;
const jpeg=b=>b.length>3&&b[0]===0xff&&b[1]===0xd8&&b[2]===0xff;

// largura x altura escritas no JPEG (0 = não achou)
export function pontos(b){
  for(let p=2;p+9<b.length&&b[p]===0xff;){const m=b[p+1];if(m>=0xc0&&m<=0xcf&&m!==0xc4&&m!==0xc8&&m!==0xcc)return b.readUInt16BE(p+5)*b.readUInt16BE(p+7);p+=2+b.readUInt16BE(p+2)}
  return 0;
}
// Corta o que passa do limite: as primeiras da lista ficam.
export function caber(capas,limite=LIMITE_GRANDES){
  const fica=new Map(),vistas=new Set();let soma=0;
  for(const [h,img] of capas){const k=img.toString('latin1');if(!vistas.has(k)){if(soma+img.length>limite)continue;soma+=img.length;vistas.add(k)}fica.set(h,img)}
  return fica;
}
export function grandesDoDesktop(dir,arquivo){
  const capas=new Map(),img=new Map();
  for(const [k,id] of Object.entries(lerDesktop(dir).capas)){if(!img.has(id))img.set(id,fs.readFileSync(path.join(dir,'img',id+'.jpg')));capas.set(K.fnv1a64(k),img.get(id))}
  gravarPak(arquivo,caber(capas));return lerPak(arquivo).size;
}
export function lerPak(arquivo){
  let b;try{b=fs.readFileSync(arquivo)}catch{erro('capas.pak não existe')}
  if(b.length<16||b.toString('latin1',0,4)!=='LCP1')erro('capas.pak não é um pacote de capas');
  const n=b.readUInt32LE(4);if(!n)erro('capas.pak está vazio');if(n>LIMITE)erro('capas.pak tem mais capas do que o PS4 lê');
  if(16+n*16>b.length)erro('capas.pak está cortado');
  const capas=new Map();let antes=-1n;
  for(let i=0;i<n;i++){
    const p=16+i*16,h=b.readBigUInt64LE(p),off=b.readUInt32LE(p+8),tam=b.readUInt32LE(p+12);
    if(h<=antes)erro('capas.pak está fora de ordem');antes=h;
    if(off+tam>b.length)erro('capas.pak está cortado');
    const img=b.subarray(off,off+tam);if(!jpeg(img))erro('capas.pak tem imagem estragada');
    capas.set(h,img);
  }
  return capas;
}
export function gravarPak(arquivo,capas){
  const ordem=[...capas].sort((a,b)=>a[0]<b[0]?-1:1),head=Buffer.alloc(16),tab=Buffer.alloc(ordem.length*16),partes=[],onde=new Map();
  head.write('LCP1',0,'latin1');head.writeUInt32LE(ordem.length,4);let pos=16+tab.length;
  ordem.forEach(([h,img],i)=>{
    const k=img.toString('latin1');if(!onde.has(k)){onde.set(k,pos);partes.push(img);pos+=img.length}
    tab.writeBigUInt64LE(h,i*16);tab.writeUInt32LE(onde.get(k),i*16+8);tab.writeUInt32LE(img.length,i*16+12);
  });
  if(pos>0xffffffff)erro('capas.pak passou de 4 GB');
  fs.writeFileSync(arquivo,Buffer.concat([head,tab,...partes]));
}
export function lerDesktop(dir){
  let t;try{t=fs.readFileSync(path.join(dir,'indice.json'),'utf8')}catch{erro('o pacote do desktop não tem indice.json')}
  let d;try{d=JSON.parse(t)}catch{erro('indice.json está cortado')}
  const capas=d&&d.capas&&typeof d.capas==='object'?d.capas:erro('indice.json não tem capas');
  if(!Object.keys(capas).length)erro('o pacote do desktop está vazio');
  for(const id of new Set(Object.values(capas))){
    if(!/^[0-9a-f]{8,40}$/i.test(id))erro('indice.json tem imagem com nome inválido');
    let b;try{b=fs.readFileSync(path.join(dir,'img',id+'.jpg'))}catch{erro('falta imagem no pacote do desktop')}
    if(!jpeg(b))erro('o pacote do desktop tem imagem estragada');
  }
  for(const f of ['indice.json','descricoes.json','CREDITOS.txt'])if(fs.existsSync(path.join(dir,f))&&LINK.test(fs.readFileSync(path.join(dir,f),'utf8')))erro(f+' tem link de download: o pacote só leva capas');
  return {v:1,ids:{},gerados:[],...d,capas};
}
const json=(f,nada)=>{try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch{return nada}};

const pakG=d=>path.join(d,'ps4','capas-grandes.pak'),lerG=d=>fs.existsSync(pakG(d))?lerPak(pakG(d)):new Map();
// idA, idN: imagem de cada chave no pacote publicado e no novo, antes de juntar
function juntarGrandes(antes,novo,idA,idN,t,limite){
  const ga=lerG(antes),gn=lerG(novo),sai=new Map(ga),usos=new Map();let soma=0;       // imagem repetida ocupa lugar uma vez só
  const conta=(img,d)=>{if(!img)return;const k=img.toString('latin1'),n=usos.get(k)||0;if(!n&&d>0)soma+=img.length;if(n===1&&d<0)soma-=img.length;usos.set(k,n+d)};
  for(const img of ga.values())conta(img,1);
  for(const k of Object.keys(idN)){
    const h=K.fnv1a64(k),nova=gn.get(h),velha=ga.get(h);if(!nova)continue;
    if(!idA[k]||t.has(k)||(idA[k]===idN[k]&&(!velha||pontos(nova)>pontos(velha)))){
      conta(nova,1);conta(velha,-1);
      if(soma>limite){conta(nova,-1);conta(velha,1)}else sai.set(h,nova);                  // não cabe: fica a que já estava
    }
  }
  if(sai.size){gravarPak(pakG(novo)+'.tmp',sai);fs.renameSync(pakG(novo)+'.tmp',pakG(novo))}
}
// Só escreve na pasta nova. Imagem do pacote novo que deixou de ser usada fica no disco do runner e não entra no índice.
export function juntar({antes,novo,trocadas=[],limite=LIMITE_GRANDES}){
  const t=new Set(trocadas),th=new Set(trocadas.map(k=>K.fnv1a64(k))),dirA=path.join(antes,'desktop','capas'),dirN=path.join(novo,'desktop','capas'),pakN=path.join(novo,'ps4','capas.pak');
  const a=lerDesktop(dirA),n=lerDesktop(dirN),pa=lerPak(path.join(antes,'ps4','capas.pak')),pn=lerPak(pakN);
  juntarGrandes(antes,novo,a.capas,n.capas,t,limite);
  const capas={...n.capas},ids={...n.ids};
  for(const [k,id] of Object.entries(a.capas)){
    if(capas[k]===id||(t.has(k)&&capas[k]))continue;
    capas[k]=id;if(a.ids[id])ids[id]=a.ids[id];
    const f=path.join(dirN,'img',id+'.jpg');if(!fs.existsSync(f))fs.copyFileSync(path.join(dirA,'img',id+'.jpg'),f);
  }
  const usadas=new Set(Object.values(capas));
  for(const id of Object.keys(ids))if(!usadas.has(id))delete ids[id];
  fs.writeFileSync(path.join(dirN,'indice.json'),JSON.stringify({v:1,capas,ids,gerados:[...new Set([...a.gerados,...n.gerados])].filter(k=>!capas[k]).sort()}));
  const desc={...json(path.join(dirA,'descricoes.json'),{}).itens,...json(path.join(dirN,'descricoes.json'),{}).itens};
  if(Object.keys(desc).length)fs.writeFileSync(path.join(dirN,'descricoes.json'),JSON.stringify({v:1,itens:desc}));
  const cred=path.join(dirN,'CREDITOS.txt'),la=fs.existsSync(path.join(dirA,'CREDITOS.txt'))?fs.readFileSync(path.join(dirA,'CREDITOS.txt'),'utf8').split(/\r?\n/):[],tem=fs.existsSync(cred)?fs.readFileSync(cred,'utf8'):'';
  const faltam=la.filter(l=>/^\s+https:/.test(l)&&!tem.includes(l.trim()));if(faltam.length)fs.writeFileSync(cred,tem+'De pacotes anteriores:\r\n'+faltam.join('\r\n')+'\r\n');
  for(const [h,img] of pa)if(!(th.has(h)&&pn.has(h)))pn.set(h,img);
  gravarPak(pakN+'.tmp',pn);fs.renameSync(pakN+'.tmp',pakN);
  return conferirJuncao({antes,novo,trocadas});
}
// Relê o que ficou no disco: nenhuma capa publicada pode faltar nem ter mudado.
export function conferirJuncao({antes,novo,trocadas=[]}){
  const t=new Set(trocadas),th=new Set(trocadas.map(k=>K.fnv1a64(k))),a=lerDesktop(path.join(antes,'desktop','capas')),n=lerDesktop(path.join(novo,'desktop','capas')),pa=lerPak(path.join(antes,'ps4','capas.pak')),pn=lerPak(path.join(novo,'ps4','capas.pak'));
  let sumiram=0,mudaram=0;
  for(const [k,id] of Object.entries(a.capas)){if(!n.capas[k])sumiram++;else if(n.capas[k]!==id&&!t.has(k))mudaram++}
  for(const [h,img] of pa){const x=pn.get(h);if(!x)sumiram++;else if(!x.equals(img)&&!th.has(h))mudaram++}
  const gn=lerG(novo);for(const [h,img] of lerG(antes)){const x=gn.get(h);if(!x)sumiram++;else if(!x.equals(img)&&!th.has(h)&&pontos(x)<=pontos(img))mudaram++}
  if(sumiram||mudaram)erro('o pacote novo perderia '+sumiram+' e mudaria '+mudaram+' capas já publicadas. Nada foi trocado.');
  return {desktop:{antes:Object.keys(a.capas).length,agora:Object.keys(n.capas).length},ps4:{antes:pa.size,agora:pn.size}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const opt=n=>{const i=process.argv.indexOf('--'+n);return i>0?process.argv[i+1]||'':''};
  try{
    if(process.argv[2]==='juntar')console.log('Capas (antes e agora): '+JSON.stringify(juntar({antes:opt('antes'),novo:opt('novo'),trocadas:opt('trocadas')?JSON.parse(fs.readFileSync(opt('trocadas'),'utf8')):[]})));
    else if(process.argv[2]==='grandes'&&opt('desktop')&&opt('pak'))console.log('capas-grandes.pak montado: '+grandesDoDesktop(opt('desktop'),opt('pak'))+' capas');
    else if(process.argv[2]==='confere'&&(opt('pak')||opt('desktop'))){
      if(opt('pak'))console.log('capas.pak inteiro: '+lerPak(opt('pak')).size+' capas');
      if(opt('desktop'))console.log('pacote do desktop inteiro: '+Object.keys(lerDesktop(opt('desktop')).capas).length+' capas');
    }else erro('uso: confere --pak arquivo | confere --desktop pasta | grandes --desktop pasta --pak arquivo | juntar --antes pasta --novo pasta --trocadas arquivo');
  }catch(e){console.log('::error::Pacote de capas: '+e.message);process.exit(1)}
}
