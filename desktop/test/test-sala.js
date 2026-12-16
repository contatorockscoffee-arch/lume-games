// Modo TV, processo principal (sala.js), sem Electron: abre, volta para casa e fecha o que abriu; nada de sobra.
const assert=require('assert'),path=require('path'),Module=require('module'),EventEmitter=require('events');
const processos=[],ordens=[],fs=require('fs');
const falso={
  spawn(exe,args){const p=new EventEmitter();p.exe=exe;p.args=args;p.pid=100+processos.length;p.exitCode=null;p.stdout=new EventEmitter();p.stdin={end(){}};
    p.kill=()=>{p.morto=true;p.exitCode=0};processos.push(p);process.nextTick(()=>p.emit('spawn'));return p},
  execFile(cmd,args){ordens.push([cmd,...args].join(' '))}
};
const load=Module._load;
Module._load=function(pedido,...r){return pedido==='child_process'?falso:load.call(this,pedido,...r)};
const existe=fs.existsSync;fs.existsSync=f=>/msedge\.exe$|kodi\.exe$|lume-sala\.exe$/.test(String(f))||existe(f);
Object.defineProperty(process,'platform',{value:'win32'});
Object.assign(process.env,{ProgramFiles:'C:\\Program Files','ProgramFiles(x86)':'C:\\Program Files (x86)'});
process.resourcesPath='R';process.argv.push('--modo-tv');
const {registerSala}=require('../sala');

const handlers={},avisos=[],botoes=[];let login={openAtLogin:false};
class Janela extends EventEmitter{constructor(o){super();this.o=o;botoes.push(this)}setAlwaysOnTop(){}loadFile(){}isDestroyed(){return Boolean(this.fim)}isVisible(){return false}destroy(){this.fim=true}showInactive(){}moveTop(){}hide(){}}
const principal=Object.assign(new EventEmitter(),{cheia:true,isDestroyed:()=>false,isMinimized:()=>false,isFullScreen(){return this.cheia},setFullScreen(v){this.cheia=v},
  setAlwaysOnTop(){},show(){},focus(){},isFocused:()=>true,getNativeWindowHandle:()=>Buffer.from([42,0,0,0,0,0,0,0]),getBounds:()=>({x:0,y:0,width:1920,height:1080}),webContents:{send:(c,d)=>avisos.push([c,d])}});
const app=Object.assign(new EventEmitter(),{isPackaged:true,getPath:()=>'U',getLoginItemSettings:()=>login,setLoginItemSettings:o=>{login=o}});
const sala=registerSala({app,ipcMain:{handle:(n,f)=>{handlers[n]=f}},BrowserWindow:Janela,shell:{openExternal(){}},
  screen:{getDisplayMatching:()=>({bounds:{x:0,y:0,width:1920,height:1080}}),getCursorScreenPoint:()=>({x:500,y:500})},getWindow:()=>principal});
const chama=(n,a)=>handlers[n]({},a);

(async()=>{
  assert.strictEqual(sala.ativo,true,'--modo-tv começa ligado');
  assert.deepStrictEqual(await chama('sala-abrir','netflix'),{ok:true});
  const [edge,ajuda]=processos;
  assert.ok(/msedge\.exe$/.test(edge.exe));assert.ok(/lume-sala\.exe$/.test(ajuda.exe));assert.deepStrictEqual(ajuda.args,['--mouse']);
  assert.strictEqual(botoes.length,1);assert.strictEqual(botoes[0].o.focusable,false,'o botão não rouba o foco do vídeo');
  // botão Início do controle
  ajuda.stdout.emit('data',Buffer.from('inicio\r\n'));
  assert.ok(ordens.includes('taskkill /PID '+edge.pid+' /T'),'pede para o Edge fechar');
  assert.ok(ordens.some(o=>/lume-sala\.exe --frente 42/.test(o)),'puxa o Lume para a frente');
  assert.ok(ajuda.morto);assert.ok(botoes[0].fim);
  assert.deepStrictEqual(avisos.at(-1),['sala-voltou',{motivo:'inicio'}]);
  // filmes: Kodi já entende controle, então o ajudante não vira mouse
  await chama('sala-abrir','filmes');
  assert.ok(/kodi\.exe$/.test(processos[2].exe));assert.deepStrictEqual(processos[3].args,[]);
  // abrir outro fecha o anterior
  await chama('sala-abrir','prime');
  assert.ok(ordens.includes('taskkill /PID '+processos[2].pid+' /T'));
  chama('sala-voltar');
  // ligar junto com o Windows leva o --modo-tv
  assert.strictEqual(chama('sala-com-windows',true).comWindows,true);assert.deepStrictEqual(login,{openAtLogin:true,args:['--modo-tv']});
  // energia: só as duas ações conhecidas
  assert.strictEqual(chama('sala-energia','formatar'),false);
  assert.strictEqual(chama('sala-energia','desligar'),true);assert.ok(ordens.includes('shutdown /s /t 0'));
  console.log('test-sala: ok');process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
