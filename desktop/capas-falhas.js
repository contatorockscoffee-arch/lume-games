// Registro único de capa que não baixou, para todo o app: <userData>\cache\capas-falhas.json. Antes cada busca tinha o seu, quase
// todos só na memória, e a mesma capa era pedida de novo a cada abertura. Guarda só o resumo do endereço, sem nome e sem link.
// Espera crescente: 10 min, 1 h, 6 h, 1 dia, 3 dias, 7 dias. "Não existe" (404/410): 7 e depois 30 dias. Retry-After é respeitado.
const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const MIN=60e3,HORA=60*MIN,DIA=24*HORA;
const ESPERA=[10*MIN,HORA,6*HORA,DIA,3*DIA,7*DIA],SUMIU=[7*DIA,30*DIA],MAXIMO=90*DIA;
function retryAfter(valor,agora){
  if(!valor)return 0;
  const s=Number(valor);if(Number.isFinite(s))return Math.max(0,s*1000);
  const d=Date.parse(valor);return Number.isFinite(d)?Math.max(0,d-agora):0;
}
function createCapasFalhas({arquivo,agora=Date.now}){
  let dados=null,t=null;
  const chave=u=>crypto.createHash('sha1').update(String(u)).digest('hex').slice(0,20);
  const site=u=>{try{return 'site:'+chave(new URL(u).host)}catch{return ''}};
  function abre(){
    if(dados)return dados;
    try{dados=JSON.parse(fs.readFileSync(arquivo(),'utf8')).falhas||{}}catch{dados={}}
    for(const [k,f] of Object.entries(dados))if(!f||!(f.ate>agora()-MAXIMO))delete dados[k];
    return dados;
  }
  function grava(){
    clearTimeout(t);t=null;if(!dados)return;
    try{fs.mkdirSync(path.dirname(arquivo()),{recursive:true});fs.writeFileSync(arquivo()+'.tmp',JSON.stringify({v:1,falhas:dados}));fs.renameSync(arquivo()+'.tmp',arquivo())}catch{}
  }
  const logo=()=>{if(!t){t=setTimeout(grava,1000);t.unref?.()}};
  return {
    // 0 = pode pedir; senão, a hora em que pode
    espera(u){const d=abre(),a=Math.max(d[chave(u)]?.ate||0,d[site(u)]?.ate||0);return a>agora()?a:0},
    status:u=>abre()[chave(u)]?.s||0,
    falhou(u,{status=0,retry=''}={}){
      const d=abre(),k=chave(u),n=(d[k]?.n||0)+1,tabela=status===404||status===410?SUMIU:ESPERA,pedida=Math.min(30*DIA,retryAfter(retry,agora()));
      d[k]={n,s:status,ate:agora()+Math.max(tabela[Math.min(n,tabela.length)-1],pedida)};
      // o site pediu para esperar: nenhuma outra capa dele é pedida até lá
      if((status===429||status===503)&&site(u))d[site(u)]={n:1,s:status,ate:agora()+Math.max(pedida,MIN)};
      logo();
    },
    funcionou(u){const d=abre();if(d[chave(u)]){delete d[chave(u)];logo()}},
    limpar(){dados={};grava()},
    gravar:grava
  };
}
module.exports={createCapasFalhas,retryAfter};
