// 3.4.1: renovar o link de uma ROM confere o console. Na lista há dois itens com o mesmo nome de arquivo,
// um de Mega Drive e outro de Super Nintendo; o download de Super Nintendo nunca pode receber o link do Mega Drive.
// Os consoles vêm com os ids da lista de ROMs (ps4/tools/retro/generate-archive-rom-list.mjs: 'megadrive', 'snes').
// Dados inventados (Jogo Teste, example.com). Roda o link-lista.js real.
const assert=require('assert'),fs=require('fs'),path=require('path');
const L=require('../link-lista');
let falhas=0;const t=(nome,fn)=>{try{fn();console.log('ok  ',nome)}catch(e){falhas++;console.log('FALHOU',nome,'-',e.message)}};

const lista={itens:[
  {nome:'Jogo Teste (USA)',arquivo:'Jogo Teste (USA).zip',console:'megadrive',loja:'roms',links:['https://example.com/md/Jogo%20Teste%20(USA).zip']},
  {nome:'Jogo Teste (USA)',arquivo:'Jogo Teste (USA).zip',console:'snes',loja:'roms',links:['https://example.com/snes/Jogo%20Teste%20(USA).zip']},
]};
const entradas=L.extrairEntradas(lista,'rom');
const alvo=(console,urlVelha)=>({codigo:'',nome:'Jogo Teste (USA)',arquivo:'Jogo Teste (USA).zip',tipo:'rom',versao:'',console,urlVelha});

t('a lista traz o console de cada item',()=>{
  assert.deepStrictEqual(entradas.map(e=>e.console),['megadrive','snes']);
  assert.deepStrictEqual(['Mega Drive','Sega Genesis','SNES','Super Nintendo'].map(L.consoleId),['megadrive','megadrive','snes','snes']);
});
t('o link do Super Nintendo ainda vale: não troca pelo do Mega Drive',()=>{
  const r=L.acharNaLista(entradas,alvo('snes','https://example.com/snes/Jogo%20Teste%20(USA).zip'));
  assert.ok(!r||!/\/md\//.test(r.url),'veio '+JSON.stringify(r));
});
t('link velho de outro lugar: vem o do Super Nintendo',()=>{
  const r=L.acharNaLista(entradas,alvo('snes','https://example.com/velho/Jogo%20Teste%20(USA).zip'));
  assert.strictEqual(r?.url,'https://example.com/snes/Jogo%20Teste%20(USA).zip');
});
t('download de Mega Drive acha o do Mega Drive',()=>{
  const r=L.acharNaLista(entradas,alvo('Mega Drive','https://example.com/md-velho/x.zip'));
  assert.strictEqual(r?.url,'https://example.com/md/Jogo%20Teste%20(USA).zip');
});
t('só existe o de outro console: não usa',()=>{
  const r=L.acharNaLista(entradas.filter(e=>e.console==='megadrive'),alvo('snes','https://example.com/velho/Jogo%20Teste%20(USA).zip'));
  assert.ok(!r,'veio '+JSON.stringify(r));
});
t('lista sem console continua funcionando como antes',()=>{
  const sem=L.extrairEntradas({itens:[{nome:'Jogo Teste (USA)',arquivo:'Jogo Teste (USA).zip',loja:'roms',links:['https://example.com/novo/Jogo%20Teste%20(USA).zip']}]},'rom');
  assert.strictEqual(L.acharNaLista(sem,alvo('snes','https://example.com/velho/a.zip'))?.url,'https://example.com/novo/Jogo%20Teste%20(USA).zip');
});
t('o app manda o console da ROM para a renovação (downloads.js → main.js)',()=>{
  const d=fs.readFileSync(path.join(__dirname,'..','app','downloads.js'),'utf8'),m=fs.readFileSync(path.join(__dirname,'..','main.js'),'utf8');
  assert.ok(/console:consoleId/.test(d),'renovaDoJob manda o console');
  assert.ok(/console:String\(renova\.console/.test(m),'main.js repassa o console');
});
if(falhas){console.log(falhas+' falha(s)');process.exit(1)}console.log('tudo certo');
