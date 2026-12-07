// 2.9.11: jogo dentro de pastas (ps1/Jogo/Jogo/Jogo.bin) aparece na biblioteca. Roda o scan() do retro.js DE VERDADE, com arquivos inventados.
const assert=require('assert'),crypto=require('crypto'),fs=require('fs'),os=require('os'),path=require('path');
const {CONSOLES,createRetro}=require('../retro');
const T=fs.mkdtempSync(path.join(os.tmpdir(),'lume-pastas-')),roms=path.join(T,'roms');
const cria=(...p)=>{const f=path.join(roms,...p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,'teste')};
const cd='ps1';                                                   // no PC o PS1 abre o .bin, não o .cue
cria(cd,'Solto Inventado.chd');
cria(cd,'Jogo Inventado','Jogo Inventado','Jogo Inventado.cue');
cria(cd,'Jogo Inventado','Jogo Inventado','Jogo Inventado.bin');
cria(cd,'a','b','c','d','e','Fundo Inventado.chd');
cria('saturn','Disco Saturn','Disco Saturn','Disco Saturn.cue');   // o Saturn abre o .cue: o .bin é faixa
cria('saturn','Disco Saturn','Disco Saturn','Disco Saturn.bin');
cria(cd,'bios','Nao E Jogo.bin');
cria('ps3','Pasta','Disco Inventado','PS3_GAME','USRDIR','EBOOT.BIN');
cria('ps3','Incompleto','USRDIR','EBOOT.BIN');
const app={isPackaged:false,getPath:()=>path.join(T,'perfil')};
const retro=createRetro({app,ipcMain:{handle(){},on(){}},getWindow:()=>null,libraryRoot:()=>roms});
(async()=>{
  const {games}=await retro.scan();
  assert.deepStrictEqual(games.map(g=>g.console+' '+g.file).sort(),
    [cd+' Fundo Inventado.chd',cd+' Jogo Inventado.bin',cd+' Solto Inventado.chd','saturn Disco Saturn.cue','ps3 Disco Inventado'].sort());
  // quem já estava na raiz mantém o id de antes
  assert.strictEqual(games.find(g=>g.file==='Solto Inventado.chd').id,crypto.createHash('sha1').update(cd+'/Solto Inventado.chd').digest('hex').slice(0,20));
  fs.rmSync(T,{recursive:true,force:true});
  console.log('test-pastas-2911: ok');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
