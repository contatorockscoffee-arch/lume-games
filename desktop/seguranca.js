// Travas do processo principal. A tela mostra texto de terceiros (Internet Archive, listas): mesmo que algum vire
// script, ele não pode gravar onde quiser, abrir outro tipo de link nem levar a janela para outra página.
const fs=require('fs');
const path=require('path');

// Só http e https vão para o navegador do sistema (nada de file:, smb:, ms-*:).
function linkWeb(url){
  try{const u=new URL(String(url));return u.protocol==='https:'||u.protocol==='http:'?u.href:''}catch{return ''}
}

// A janela principal nunca sai da página do app (recarregar a mesma página continua valendo).
function travaNavegacao(contents){
  const semHash=u=>String(u||'').split('#')[0];
  contents.on('will-navigate',(event,url)=>{if(semHash(event.url||url)!==semHash(contents.getURL()))event.preventDefault()});
}

const absoluta=p=>typeof p==='string'&&p!==''&&path.isAbsolute(p);
const caixa=p=>process.platform==='win32'?p.toLowerCase():p;
function dentro(raiz,alvo){
  const r=path.relative(caixa(path.resolve(raiz)),caixa(path.resolve(alvo)));
  return r===''||(r!=='..'&&!r.startsWith('..'+path.sep)&&!path.isAbsolute(r));
}

// Onde o app pode gravar downloads: as pastas fixas (biblioteca) e as que a pessoa escolheu num diálogo
// do sistema, guardadas em <userData>\pastas-escolhidas.json (a tela não escreve neste arquivo).
function createPastas({arquivo,fixas}){
  let escolhidas=null;
  function lista(){
    if(!escolhidas)try{const v=JSON.parse(fs.readFileSync(arquivo(),'utf8'));escolhidas=Array.isArray(v)?v.filter(absoluta):[]}catch{escolhidas=[]}
    return escolhidas;
  }
  function grava(){
    try{fs.mkdirSync(path.dirname(arquivo()),{recursive:true});fs.writeFileSync(arquivo(),JSON.stringify(lista()))}
    catch(e){console.warn('[lume] não consegui guardar a pasta escolhida:',e.code||e.message)}
  }
  const permite=p=>absoluta(p)&&[...fixas(),...lista()].some(raiz=>dentro(raiz,p));
  function adiciona(p){if(absoluta(p)&&!permite(p)){lista().push(path.resolve(p));grava()}}
  function confere(p){if(!permite(p))throw new Error('O Lume não reconhece esta pasta. Escolha a pasta de downloads de novo nos Ajustes.')}
  // Só uma vez, na primeira abertura depois desta trava: as pastas que já estavam salvas continuam valendo.
  function migra(anteriores){
    if(fs.existsSync(arquivo()))return false;
    escolhidas=[...new Set((Array.isArray(anteriores)?anteriores:[]).filter(absoluta).map(p=>path.resolve(p)))];
    grava();return true;
  }
  return {permite,adiciona,confere,migra};
}

module.exports={linkWeb,travaNavegacao,createPastas,dentro};
