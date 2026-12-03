// Testa a busca de capas e de informações do Lume Retro (sem Electron e sem ROMs).
// Cria arquivos vazios só com o NOME de cada caso, para conferir o casamento de nomes do jeito do RetroArch.
// Uso: node test/test-retro-covers.js [pasta-de-saida]
const fs=require('fs');
const path=require('path');
const os=require('os');
const {createRetro,thumbName}=require('../retro');

const out=path.resolve(process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-retro-capas-')));
const roms=path.join(out,'roms'),data=path.join(out,'perfil');
fs.mkdirSync(path.join(data,'retro'),{recursive:true});
fs.writeFileSync(path.join(data,'retro','config.json'),JSON.stringify({romRoot:roms}));
const CASES=[
  {console:'nes',file:'Blockage (World) (v0.3.1) (NESDev 2019) (Aftermarket) (Unl).nes',why:'nome exato (No-Intro)'},
  {console:'nes',file:'Blockage.nes',why:'sem tags: procura no índice ignorando (tags)'},
  {console:'arcade',file:'pacman.zip',why:'arcade: nome curto do MAME vira título (Pac-Man (Midway)) pelo banco'},
  {console:'arcade',file:'gridlee.zip',why:'arcade sem capa na libretro-thumbnails',none:true},
  {console:'gbc',file:'uCity (World) (v1.3).gbc',why:'sem capa na libretro-thumbnails',none:true}
];
for(const item of CASES){fs.mkdirSync(path.join(roms,item.console),{recursive:true});fs.writeFileSync(path.join(roms,item.console,item.file),'')}
const stub={handle(){},on(){}};
const retro=createRetro({app:{getPath:name=>name==='userData'?data:out},ipcMain:stub,BrowserWindow:{},shell:{},dialog:{},session:{},net:{},getWindow:()=>null});
let failed=0;
const check=(name,ok,detail)=>{if(!ok)failed++;console.log(ok?'OK   ':'FALHA',name,detail===undefined?'':JSON.stringify(detail))};
(async()=>{
  check('thumbName troca &*/:`<>?\\|"',thumbName('A&B: C/D?')==='A_B_ C_D_');
  const lib=await retro.scan();
  for(const item of CASES){
    const game=lib.games.find(g=>g.file===item.file);
    const url=await retro.cover(game.id);
    const expect=!item.none;
    check('Capa '+item.file+' ('+item.why+')',Boolean(url)===expect,{titulo:game.title,genero:game.genre,ano:game.year,capa:url||'(sem capa)'});
  }
  const arcade=lib.games.find(g=>g.file==='gridlee.zip');
  check('Arcade: informações do banco',arcade.title==='Gridlee'&&arcade.developer==='Videa',{titulo:arcade.title,dev:arcade.developer});
  const files=fs.readdirSync(path.join(path.dirname(roms),'cache','covers','nes')).filter(f=>f.endsWith('.png'));
  check('Capas guardadas no cache local',files.length>=1,files);
  console.log(failed?failed+' falha(s).':'TESTE DE CAPAS OK');
  process.exit(failed?1:0);
})();
