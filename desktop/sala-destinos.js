// Modo TV: o que cada bloco da tela inicial abre no Windows. Só contas, sem Electron (test/test-sala-destinos.js).
const path=require('path');

const STREAMINGS={
  netflix:{nome:'Netflix',url:'https://www.netflix.com/browse'},
  prime:{nome:'Prime Video',url:'https://www.primevideo.com/'},
  disney:{nome:'Disney+',url:'https://www.disneyplus.com/'},
  max:{nome:'HBO Max',url:'https://play.hbomax.com/'},
  'baixar-kodi':{nome:'Baixar o Kodi',url:'https://kodi.tv/download/windows/'}
};
const pastas=env=>[env['ProgramFiles(x86)'],env.ProgramFiles,env.LOCALAPPDATA,env.LOCALAPPDATA&&path.win32.join(env.LOCALAPPDATA,'Programs')].filter(Boolean);
const primeiro=(env,existe,rel)=>pastas(env).map(p=>path.win32.join(p,rel)).find(existe)||'';
const acharEdge=(env,existe)=>primeiro(env,existe,'Microsoft\\Edge\\Application\\msedge.exe');
const acharKodi=(env,existe)=>primeiro(env,existe,'Kodi\\kodi.exe');

// Perfil próprio do Edge: o login de cada streaming fica guardado, o Edge do dia a dia não se mistura e dá para
// fechar a janela certa na volta. Não usar --kiosk: no Edge ele abre em InPrivate e esquece o login.
function argsEdge(url,perfil){
  return ['--user-data-dir='+perfil,'--no-first-run','--no-default-browser-check','--disable-background-mode',
    '--disable-features=msStartupBoost','--start-fullscreen','--app='+url];
}

// {exe,args,mouse} do bloco, ou {falta:'edge'|'kodi'}. mouse: o controle de videogame vira mouse (o Kodi já entende controle).
function destino(id,{env,existe,perfil}){
  if(id==='filmes'){
    const exe=acharKodi(env,existe);
    return exe?{exe,args:['-fs'],mouse:false}:{falta:'kodi'};
  }
  if(!Object.hasOwn(STREAMINGS,id))return null;
  const exe=acharEdge(env,existe);
  return exe?{exe,args:argsEdge(STREAMINGS[id].url,perfil),mouse:true}:{falta:'edge',url:STREAMINGS[id].url};
}
module.exports={STREAMINGS,acharEdge,acharKodi,argsEdge,destino};
