// A lista deste PC (cards, fontes e versão do catálogo geral) num arquivo só: <userData>\acervo\lista.json.
// Arquivo e não localStorage/IndexedDB porque: não tem limite de tamanho, a troca é de uma vez (grava ao lado, relê, confere,
// troca), a cópia anterior fica ao lado e o processo principal lê o mesmo arquivo para enviar à conta (conta-catalogo.js).
// A tela manda o texto pronto; aqui ele não é interpretado para gravar. Teste: test/test-acervo.js.
const fs=require('fs');
const path=require('path');

function createAcervo({pasta}){
  const arq=n=>path.join(pasta(),n);
  const inteira=t=>{try{const d=JSON.parse(t);return d&&Array.isArray(d.itens)?d:null}catch{return null}};
  let ultimo='';
  // {texto, aviso}: texto vazio = ainda não existe lista aqui (a tela traz a do formato antigo)
  function ler(){
    let existe=false;
    for(const nome of ['lista.json','lista.anterior.json']){
      let t;try{t=fs.readFileSync(arq(nome),'utf8');existe=true}catch(e){if(e.code!=='ENOENT')existe=true;continue}
      if(inteira(t)){ultimo=t;return {texto:t,existe:true,aviso:nome==='lista.json'?'':'A última gravação da lista estava estragada. Abri a cópia anterior.'}}
      try{fs.copyFileSync(arq(nome),arq(nome+'.estragada'))}catch{}
    }
    return {texto:'',existe,aviso:existe?'Não consegui ler a lista guardada neste PC. O arquivo continua na pasta, sem apagar nada.':''};
  }
  function gravar(texto){
    texto=String(texto||'');
    if(!inteira(texto))throw new Error('A lista veio incompleta e não foi gravada.');
    if(texto===ultimo&&fs.existsSync(arq('lista.json')))return {ok:true,igual:true};
    fs.mkdirSync(pasta(),{recursive:true});
    const novo=arq('lista.json.tmp'),dados=Buffer.from(texto);
    try{
      const h=fs.openSync(novo,'w');
      try{let p=0;while(p<dados.length)p+=fs.writeSync(h,dados,p);fs.fsyncSync(h)}finally{fs.closeSync(h)}
      if(!fs.readFileSync(novo).equals(dados))throw new Error('o que foi gravado não confere');
      if(fs.existsSync(arq('lista.json'))&&inteira(fs.readFileSync(arq('lista.json'),'utf8')))fs.copyFileSync(arq('lista.json'),arq('lista.anterior.json'));
      fs.renameSync(novo,arq('lista.json'));
    }catch(e){
      try{fs.rmSync(novo,{force:true})}catch{}
      throw new Error(e.code==='ENOSPC'?'o disco está cheio':e.code==='EPERM'||e.code==='EACCES'||e.code==='EBUSY'?'o Windows não deixou gravar o arquivo':e.message);
    }
    ultimo=texto;
    return {ok:true};
  }
  // Troca de conta: a lista da conta que saiu fica guardada com outro nome e nunca é apagada.
  function guardarComo(nome){if(fs.existsSync(arq('lista.json'))){fs.mkdirSync(path.dirname(arq(nome)),{recursive:true});fs.copyFileSync(arq('lista.json'),arq(nome))}}
  // a cópia ao lado também passa a ser a da lista nova: um arquivo estragado não traz de volta a lista de outra conta
  function trazer(nome){let t='';try{t=fs.readFileSync(arq(nome),'utf8')}catch{}gravar(inteira(t)?t:JSON.stringify({formato:1,itens:[],fontes:[],oficial:{}}));fs.copyFileSync(arq('lista.json'),arq('lista.anterior.json'))}
  return {ler,gravar,guardarComo,trazer,dados:()=>ultimo?JSON.parse(ultimo):ler().texto?JSON.parse(ultimo):null};
}
module.exports={createAcervo};
