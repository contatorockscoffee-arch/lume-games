// "Apagar do disco": apaga de verdade o arquivo (ou a pasta extraída) de uma ROM ou jogo baixado.
// Só aceita caminhos DENTRO das pastas do próprio Lume (raízes), recusa ../, o caminho de uma raiz inteira,
// atalhos (links) e qualquer coisa que leve aos saves (pastas protegidas). Sobras .part / .part.json saem junto.
const fs=require('fs');
const fsp=fs.promises;
const path=require('path');

const minusculo=p=>process.platform==='win32'?p.toLowerCase():p;
const dentro=(pai,filho)=>{const r=path.relative(minusculo(pai),minusculo(filho));return r!==''&&!r.startsWith('..')&&!path.isAbsolute(r)};
const igual=(a,b)=>path.relative(minusculo(a),minusculo(b))==='';
async function real(p){try{return await fsp.realpath(p)}catch{return null}}

// Confere o alvo. Devolve {real,pasta,raiz}, null se já não existe, ou lança Error com a razão (em português).
async function conferir(alvo,raizes,protegidos=[]){
  if(typeof alvo!=='string'||!alvo||!path.isAbsolute(alvo))throw new Error('Caminho inválido.');
  if(alvo.split(/[\\/]/).includes('..'))throw new Error('Caminho recusado: tem “..”.');
  const lista=[];
  for(const r of raizes||[]){if(typeof r==='string'&&r&&path.isAbsolute(r)){const rr=await real(r);if(rr)lista.push(rr)}}
  if(!lista.length)throw new Error('A pasta do Lume não está disponível.');
  let st;try{st=await fsp.lstat(alvo)}catch(e){if(e.code==='ENOENT')return null;throw e}
  if(st.isSymbolicLink())throw new Error('Caminho recusado: é um atalho.');
  const rr=await real(alvo);
  if(!rr||!lista.some(r=>dentro(r,rr)))throw new Error('Só dá para apagar arquivos dentro das pastas do Lume.');
  for(const p of protegidos){
    const pr=p&&await real(p);
    if(pr&&(igual(pr,rr)||dentro(pr,rr)||dentro(rr,pr)))throw new Error('Caminho recusado: contém os saves.');
  }
  return {real:rr,pasta:st.isDirectory(),raiz:lista.find(r=>dentro(r,rr))};
}

// Faixas de um disco .cue: só nomes simples, na mesma pasta do .cue.
async function faixasDoCue(cue){
  let texto='';try{texto=await fsp.readFile(cue,'utf8')}catch{return []}
  const dir=path.dirname(cue),achadas=[];
  for(const m of texto.matchAll(/^\s*FILE\s+(?:"([^"]+)"|(\S+))/gim)){
    const nome=m[1]||m[2];if(!nome||nome!==path.basename(nome))continue;
    const f=path.join(dir,nome);try{if((await fsp.lstat(f)).isFile())achadas.push(f)}catch{}
  }
  return achadas;
}

// alvo: arquivo ou pasta. Apaga também .part/.part.json (e, num .cue, as faixas). Devolve {ok,apagados:[...]}.
async function apagarDoDisco(alvo,raizes,{protegidos=[]}={}){
  const c=await conferir(alvo,raizes,protegidos);
  if(!c)return {ok:true,apagados:[],jaNaoExistia:true};
  const apagados=[];
  const tira=async f=>{
    try{await fsp.rm(f,{recursive:true,force:true,maxRetries:5,retryDelay:150});apagados.push(f)}
    catch(e){throw new Error('Não foi possível apagar '+path.basename(f)+': '+(e.code==='EBUSY'||e.code==='EPERM'?'o arquivo está em uso.':e.message))}
  };
  const extras=[];
  if(!c.pasta&&/\.cue$/i.test(c.real))extras.push(...await faixasDoCue(c.real));
  await tira(c.real);
  for(const f of extras){if(igual(f,c.real))continue;const ok=await conferir(f,raizes,protegidos).catch(()=>null);if(ok)await tira(ok.real)}
  for(const f of [c.real,...extras])for(const s of ['.part','.part.json'])await fsp.rm(f+s,{force:true}).catch(()=>{});
  // subpasta que sobrou vazia (disco em subpasta de um console): sai; nunca a raiz nem a pasta do console
  const pai=path.dirname(c.real);
  if(path.relative(c.raiz,pai).split(path.sep).length>=2&&dentro(c.raiz,pai)){try{if(!(await fsp.readdir(pai)).length){await fsp.rmdir(pai);apagados.push(pai)}}catch{}}
  return {ok:true,apagados};
}

// Jogo da biblioteca de ROMs (retro.js: scan) -> o que apagar. Jogo de pasta escaneada (source) nunca.
function alvoDoJogo(game){
  if(!game||typeof game.path!=='string')return null;
  if(game.source)return null;                                   // arquivos fora da pasta do Lume: não mexemos
  if(game.console==='ps3'&&/EBOOT\.BIN$/i.test(game.path))return path.dirname(path.dirname(path.dirname(game.path)));   // pasta do jogo
  return game.path;
}
// Cópia baixada (downloads.js: copy). A pasta "Extraído" dentro de "Meu Acervo - …" leva junto a pasta da operação (volumes).
function alvoDaCopia(copy){
  if(!copy||typeof copy.path!=='string')return null;
  if(copy.files&&path.basename(copy.path)==='Extraído'&&/^Meu Acervo - /.test(path.basename(path.dirname(copy.path))))return path.dirname(copy.path);
  return copy.path;
}

module.exports={apagarDoDisco,conferir,alvoDoJogo,alvoDaCopia};
