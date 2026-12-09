// Tema da janela (antes de a página desenhar) e som do menu: o que o processo principal precisa saber da tela.
// A escolha é feita em Ajustes (app/tema.js e app/retro/sons.js) e fica em aparencia.json, na pasta de dados do usuário.
const fs=require('node:fs');
const path=require('node:path');
const TEMAS={escuro:'dark',claro:'light',auto:'system'};

function createAparencia({app,ipcMain,nativeTheme}){
  const arquivo=()=>path.join(app.getPath('userData'),'aparencia.json');
  let dados={};try{dados=JSON.parse(fs.readFileSync(arquivo(),'utf8'))||{}}catch{}
  const salva=()=>{try{fs.mkdirSync(path.dirname(arquivo()),{recursive:true});fs.writeFileSync(arquivo(),JSON.stringify(dados))}catch{}};
  const tema=()=>TEMAS[dados.tema]?dados.tema:'escuro';
  nativeTheme.themeSource=TEMAS[tema()];
  // As cores moram só em app/retro/tema.css: o fundo da janela sai de --carvao do tema escolhido.
  function corDeFundo(){
    const css=fs.readFileSync(path.join(__dirname,'app','retro','tema.css'),'utf8'),cores=[...css.matchAll(/--carvao:\s*(#[0-9a-f]{6})/gi)].map(m=>m[1]);
    const claro=tema()==='claro'||(tema()==='auto'&&!nativeTheme.shouldUseDarkColors);
    return (claro&&cores[1])||cores[0];
  }
  function register(getWindow){
    ipcMain.handle('tema',(_e,novo)=>{
      if(!TEMAS[novo])return false;
      if(dados.tema!==novo){dados.tema=novo;salva()}
      if(nativeTheme.themeSource!==TEMAS[novo])nativeTheme.themeSource=TEMAS[novo];
      const w=getWindow();if(w&&!w.isDestroyed())w.setBackgroundColor(corDeFundo());
      return true;
    });
    ipcMain.handle('som-menu',(_e,som)=>{
      const novo={volume:Math.max(0,Math.min(10,Math.round(Number(som?.volume)||0))),mudo:Boolean(som?.mudo)};
      if(JSON.stringify(novo)!==JSON.stringify(dados.som)){dados.som=novo;salva()}
      return true;
    });
  }
  return {register,corDeFundo,som:()=>dados.som||{volume:4,mudo:false}};
}
module.exports={createAparencia};
