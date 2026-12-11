// 3.4.1: L1/R1 passam reto pela aba Emuladores, sem a pergunta "Entrar no modo emulação?".
// Entrar no modo emulação continua pelo clique na aba ou no botão Entrar. Roda o step() de verdade do nav.js
// num ambiente simulado (sem Electron); o teste pela tela fica em test/real/parte3.js (grupo controle).
const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const fonte=fs.readFileSync(path.join(__dirname,'..','app','nav.js'),'utf8');
let falhas=0;const t=(nome,fn)=>{try{fn();console.log('ok  ',nome)}catch(e){falhas++;console.log('FALHOU',nome,'-',e.message)}};

// pega o corpo de step() e roda com um show() falso que anota para onde foi
function passo(atual,direcao){
  const i=fonte.indexOf('function step(direction){');assert.ok(i>=0,'step() no nav.js');
  let n=0,k=fonte.indexOf('{',i);for(;k<fonte.length;k++){if(fonte[k]==='{')n++;else if(fonte[k]==='}'&&--n===0)break}
  const corpo=fonte.slice(i,k+1),foi=[];
  const ctx={window:{lumeEmulacao:{ativo:false},lumeSom:{toca(){}},lumeTv:{troca(){return true}}},
    current:atual,ultimaAba:atual,VIEWS:{[atual]:{tab:atual}},recusou:'',Promise,
    abas:()=>['jogos','loja','tv','emuladores','downloads','comunidade','configuracoes'],
    show:(v,o)=>{foi.push(v);return Promise.resolve(true)}};
  vm.runInNewContext(corpo+';step('+direcao+')',ctx);
  return foi;
}
t('L1 em Downloads pula Emuladores e vai para a TV',()=>assert.deepStrictEqual(passo('downloads',-1),['tv']));
t('R1 na TV fica na TV (troca de seção); na Loja, R1 vai para a TV',()=>{assert.deepStrictEqual(passo('tv',1),[]);assert.deepStrictEqual(passo('loja',1),['tv'])});
t('L1/R1 nunca pedem para abrir Emuladores',()=>{for(const a of ['jogos','loja','downloads','comunidade','configuracoes'])for(const d of [1,-1])assert.ok(!passo(a,d).includes('emuladores'),a+' '+d)});
if(falhas){console.log(falhas+' falha(s)');process.exit(1)}console.log('tudo certo');
