// Apoio dos testes: compila ps4/tests/console_conta.cpp (o código do PS4/Bartop sem tela) e conversa com ele.
// No Windows usa o Ubuntu do WSL; no Linux, o g++ direto.
const {spawn,execFileSync}=require('child_process');const fs=require('fs'),path=require('path');
const WIN=process.platform==='win32',TESTES=path.join(__dirname,'..','..','ps4','tests');
const linux=p=>WIN?'/mnt/'+p[0].toLowerCase()+p.slice(2).replace(/\\/g,'/'):p;
const roda=(args,op={})=>WIN?['wsl',['-d','Ubuntu','-e',...args],{...op,env:{...process.env,MSYS_NO_PATHCONV:'1'}}]:[args[0],args.slice(1),op];
function compila(tmp,bartop){
  const bin=path.join(tmp,bartop?'bartop':'ps4'),r=roda(['sh',linux(path.join(TESTES,'compila_console.sh')),linux(bin),...(bartop?['-DLUME_LINUX']:[])],{stdio:['ignore','ignore','pipe']});
  execFileSync(...r);return bin;
}
// Endereço do servidor de teste visto de dentro do console.
function host(){
  if(!WIN)return '127.0.0.1';
  return /default via ([\d.]+)/.exec(execFileSync(...roda(['ip','route'],{encoding:'utf8',stdio:['ignore','pipe','ignore']})))[1];
}
// pasta = o /data/lume-retro deste aparelho
async function liga(bin,pasta){
  fs.mkdirSync(pasta,{recursive:true});
  const p=spawn(...roda(['sh','-c','cd "$0" && exec "$1"',linux(pasta),linux(bin)],{stdio:['pipe','pipe','inherit']}));
  p.stdin.on('error',()=>{});let resto='';const fila=[],esperando=[];
  p.stdout.setEncoding('utf8').on('data',d=>{resto+=d;let i;while((i=resto.indexOf('\n'))>=0){const l=resto.slice(0,i);resto=resto.slice(i+1);if(l[0]!=='@')continue;const v=JSON.parse(l.slice(1));esperando.length?esperando.shift().certo(v):fila.push(v)}});
  p.on('exit',c=>{for(const e of esperando.splice(0))e.errado(new Error('o console fechou ('+c+')'))});
  const resposta=()=>fila.length?Promise.resolve(fila.shift()):new Promise((certo,errado)=>esperando.push({certo,errado}));
  const pede=o=>{const r=resposta();p.stdin.write(o+'\n');return r};
  return {aberto:await resposta(),pede,
    // o que o app faz ao abrir com internet (ou de tempos em tempos, no menu): busca, troca na tela, avisa o servidor
    async volta(abrindo=true){const b=await pede('busca '+(abrindo?1:0)),t=await pede('troca');await pede('avisa');return {...t,busca:b.r,trocou:t.r,pedidos:b.pedidos,bytes:b.bytes}},
    desliga:()=>new Promise(r=>{p.once('exit',r);p.stdin.end('sair\n')}),
    matar:()=>new Promise(r=>{p.once('exit',r);p.kill('SIGKILL')})};
}
module.exports={compila,liga,host};
