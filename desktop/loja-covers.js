// Comparação de nomes com a base de capas libretro-thumbnails (mesmas regras do tools/buscar-capas.mjs): sem acentos, sem "The",
// romanos viram números, Dice >= 0,9 e mesma primeira palavra. Quem busca e guarda as capas é só o owner-covers.js.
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

module.exports={choose,prepareIndex,words};
