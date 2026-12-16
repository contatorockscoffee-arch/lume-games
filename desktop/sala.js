// Modo TV (processo principal): abre os streamings no Edge e os filmes no Kodi por cima do Lume e traz de volta.
// Voltar, com o app de fora na frente:
//   1. lume-sala.exe (tools/sala-controle): botão Início do controle de TV, Ctrl+Alt+H ou Select+Start no videogame;
//   2. levar a seta ao canto de cima à esquerda: aparece o botão "Início" (funciona com qualquer air mouse).
const path=require('path');
const fs=require('fs');
const {spawn,execFile}=require('child_process');
const {destino}=require('./sala-destinos');

const ARG='--modo-tv';

function registerSala({app,ipcMain,BrowserWindow,shell,screen,getWindow}){
  let ativo=process.argv.includes(ARG),atual=null,botao=null,ronda=null;

  const janela=()=>{const w=getWindow();return w&&!w.isDestroyed()?w:null};
  const avisa=motivo=>janela()?.webContents.send('sala-voltou',{motivo});
  const ajudanteExe=()=>app.isPackaged?path.join(process.resourcesPath,'sala','lume-sala.exe'):path.join(__dirname,'vendor','sala','lume-sala.exe');

  // taskkill sem /F pede para a janela fechar (o Edge guarda o login, o Kodi salva onde parou); se não fechar, força.
  function encerra(filho){
    if(!filho||filho.exitCode!==null||!filho.pid)return;
    if(process.platform!=='win32'){filho.kill();return}
    execFile('taskkill',['/PID',String(filho.pid),'/T'],()=>{});
    setTimeout(()=>{if(filho.exitCode===null)execFile('taskkill',['/PID',String(filho.pid),'/T','/F'],()=>{})},4000).unref?.();
  }

  // Quem fecha o de fora é o ajudante ou o botão, e o Windows não passa a frente ao Lume sozinho.
  function puxa(w){
    const exe=ajudanteExe();
    if(process.platform!=='win32'||!fs.existsSync(exe))return;
    const h=w.getNativeWindowHandle();
    execFile(exe,['--frente',String(h.length>=8?h.readBigUInt64LE(0):h.readUInt32LE(0))],{windowsHide:true},()=>{});
  }

  function mostraLume(){
    const w=janela();if(!w)return;
    if(w.isMinimized())w.restore();
    w.setAlwaysOnTop(true,'screen-saver');w.show();w.focus();
    // o Windows nem sempre entrega a frente a quem pede: minimizar e restaurar entrega
    if(process.platform==='win32'&&!w.isFocused()){w.minimize();w.restore();w.focus()}
    if(ativo&&!w.isFullScreen())w.setFullScreen(true);
    puxa(w);
    setTimeout(()=>{if(!w.isDestroyed())w.setAlwaysOnTop(false)},1500).unref?.();
  }

  function voltar(motivo='voltar'){
    const s=atual;atual=null;
    clearInterval(ronda);ronda=null;
    if(botao&&!botao.isDestroyed())botao.destroy();botao=null;
    if(!s)return;
    try{s.ajudante?.stdin.end();s.ajudante?.kill()}catch{}
    // de novo quando o de fora terminar de fechar: é aí que o Windows escolhe quem fica na frente
    if(s.filho.exitCode===null&&motivo!=='troca'&&motivo!=='fim')s.filho.once('exit',()=>{if(!atual)mostraLume()});
    encerra(s.filho);
    mostraLume();avisa(motivo);
  }

  // O botão "Início" por cima do app de fora, só quando a seta vai para o canto.
  function vigiaCanto(){
    const area=screen.getDisplayMatching(janela().getBounds()).bounds;
    botao=new BrowserWindow({x:area.x+12,y:area.y+12,width:230,height:84,frame:false,resizable:false,movable:false,focusable:false,
      skipTaskbar:true,show:false,alwaysOnTop:true,backgroundColor:'#1b1815',
      webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false}});
    botao.setAlwaysOnTop(true,'screen-saver');
    botao.loadFile(path.join(__dirname,'app','sala-botao.html'));
    ronda=setInterval(()=>{
      if(!botao||botao.isDestroyed())return;
      const p=screen.getCursorScreenPoint(),x=p.x-area.x,y=p.y-area.y;
      if(!botao.isVisible()){if(x>=0&&y>=0&&x<24&&y<24){botao.showInactive();botao.moveTop()}}
      else if(x>300||y>150)botao.hide();
    },150);
  }

  function ligaAjudante(mouse){
    const exe=ajudanteExe();
    if(process.platform!=='win32'||!fs.existsSync(exe))return null;
    const filho=spawn(exe,mouse?['--mouse']:[],{stdio:['pipe','pipe','ignore'],windowsHide:true});
    filho.on('error',e=>console.log('[sala] ajudante: '+e.message));
    filho.stdout.on('data',d=>{if(String(d).includes('inicio')&&atual?.ajudante===filho)voltar('inicio')});
    return filho;
  }

  async function abrir(id){
    const d=destino(String(id||''),{env:process.env,existe:fs.existsSync,perfil:path.join(app.getPath('userData'),'sala-edge')});
    if(!d)return{ok:false};
    if(d.falta==='edge'){await shell.openExternal(d.url);return{ok:true}}
    if(d.falta)return{ok:false,falta:d.falta};
    voltar('troca');
    const filho=spawn(d.exe,d.args,{stdio:'ignore',detached:false});
    const s={filho,ajudante:null,desde:Date.now()};
    try{await new Promise((ok,nao)=>{filho.once('spawn',ok);filho.once('error',nao)})}
    catch(error){return{ok:false,erro:error.message}}
    atual=s;
    // fechou sozinho (Kodi > Sair, Alt+F4): volta. Saída em menos de 3 s é o Edge passando a janela para outro processo.
    filho.on('exit',()=>{if(atual===s&&Date.now()-s.desde>3000)voltar('fechou')});
    s.ajudante=ligaAjudante(d.mouse);
    vigiaCanto();
    return{ok:true};
  }

  const podeLigarComWindows=()=>process.platform==='win32'&&app.isPackaged&&!process.env.PORTABLE_EXECUTABLE_DIR;
  const comWindows=()=>podeLigarComWindows()&&app.getLoginItemSettings({args:[ARG]}).openAtLogin;
  const estado=()=>({ativo,comWindows:comWindows(),podeComWindows:podeLigarComWindows(),temKodi:!destino('filmes',{env:process.env,existe:fs.existsSync}).falta});

  ipcMain.handle('sala-estado',()=>estado());
  ipcMain.handle('sala-modo',(_e,on)=>{ativo=Boolean(on);if(!ativo)voltar('saiu');return estado()});
  ipcMain.handle('sala-abrir',(_e,id)=>abrir(id));
  ipcMain.handle('sala-voltar',()=>{voltar('botao')});
  ipcMain.handle('sala-com-windows',(_e,on)=>{if(podeLigarComWindows())app.setLoginItemSettings({openAtLogin:Boolean(on),args:[ARG]});return estado()});
  ipcMain.handle('sala-energia',(_e,acao)=>{
    const chave=acao==='desligar'?'/s':acao==='reiniciar'?'/r':'';
    if(!chave||process.platform!=='win32')return false;
    execFile('shutdown',[chave,'/t','0'],()=>{});return true;
  });
  app.on('before-quit',()=>voltar('fim'));

  // chamada quando a janela principal é criada
  function cuida(w){
    w.on('closed',()=>voltar('fim'));
    // o Lume voltou a ficar na frente (o app de fora fechou ou foi trocado por Alt+Tab): encerra o de fora
    w.on('focus',()=>{if(atual&&Date.now()-atual.desde>8000)voltar('foco')});
    // no Modo TV a janela não sai da tela cheia (Conectar PS4/Bartop e vídeos pedem para sair ao terminar)
    w.on('leave-full-screen',()=>{if(ativo)setTimeout(()=>{if(ativo&&!w.isDestroyed())w.setFullScreen(true)},200)});
  }
  return {cuida,get ativo(){return ativo}};
}
module.exports={registerSala,ARG};
