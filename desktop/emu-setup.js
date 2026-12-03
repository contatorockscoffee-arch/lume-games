// Deixa cada emulador de PC pronto para jogar antes de abrir: tela cheia, controles (teclado ou controle)
// e a pasta da BIOS. Formatos conferidos no código-fonte de cada emulador, nas versões que vêm com o Lume.
// Regra: o Lume só reescreve os controles quando o modo muda (arquivo .lume-controles na pasta do emulador),
// para não desfazer ajustes que a pessoa fizer dentro do emulador.
const path=require('path');
const fs=require('fs');
const fsp=fs.promises;

// ---------- PCSX2: ini completo o bastante para não pedir "resetar configurações" nem abrir o assistente.
// Teclado (padrão do PCSX2) E controle (SDL, qualquer marca) ao mesmo tempo no jogador 1.
const PCSX2_KEYS={Up:'Up',Right:'Right',Down:'Down',Left:'Left',Triangle:'I',Circle:'L',Cross:'K',Square:'J',Select:'Backspace',Start:'Return',
  L1:'Q',L2:'1',L3:'2',R1:'E',R2:'3',R3:'4',LUp:'W',LRight:'D',LDown:'S',LLeft:'A',RUp:'T',RRight:'H',RDown:'G',RLeft:'F'};
const PCSX2_PAD={Up:'DPadUp',Right:'DPadRight',Down:'DPadDown',Left:'DPadLeft',Triangle:'FaceNorth',Circle:'FaceEast',Cross:'FaceSouth',Square:'FaceWest',
  Select:'Back',Start:'Start',L1:'LeftShoulder',L2:'+LeftTrigger',L3:'LeftStick',R1:'RightShoulder',R2:'+RightTrigger',R3:'RightStick',
  LUp:'-LeftY',LRight:'+LeftX',LDown:'+LeftY',LLeft:'-LeftX',RUp:'-RightY',RRight:'+RightX',RDown:'+RightY',RLeft:'-RightX',Analog:'Guide',LargeMotor:'LargeMotor',SmallMotor:'SmallMotor'};
function pcsx2Ini(bios){
  const pad=[];
  for(const [k,v] of Object.entries(PCSX2_KEYS))pad.push(k+' = Keyboard/'+v);
  for(const [k,v] of Object.entries(PCSX2_PAD))pad.push(k+' = SDL-0/'+v);
  return ['[UI]','SettingsVersion = 1','SetupWizardIncomplete = false','StartFullscreen = true','ConfirmShutdown = false','',
    '[Folders]','Bios = '+bios,'',
    '[InputSources]','Keyboard = true','Mouse = true','SDL = true','SDLControllerEnhancedMode = true','XInput = false','DInput = false','',
    '[Pad]','MultitapPort1 = false','MultitapPort2 = false','',
    '[Pad1]','Type = DualShock2',...pad,'',
    '[Pad2]','Type = None','',
    '[Hotkeys]','OpenPauseMenu = Keyboard/Escape','ToggleFullscreen = Keyboard/Alt & Keyboard/Return','SaveStateToSlot = Keyboard/F1','LoadStateFromSlot = Keyboard/F3','',
  ].join('\r\n');
}
async function setupPcsx2(data,{romRoot}){
  const bios=path.join(romRoot,'ps2','bios');
  await fsp.mkdir(bios,{recursive:true});
  const ini=path.join(data,'inis','PCSX2.ini');
  let text='';try{text=await fsp.readFile(ini,'utf8')}catch{}
  // Sem SettingsVersion o PCSX2 pergunta se pode resetar tudo (era o caso do ini da 1.6.0): refaz.
  if(!/^\s*SettingsVersion\s*=\s*1\s*$/m.test(text)){
    await fsp.mkdir(path.dirname(ini),{recursive:true});
    await fsp.writeFile(ini,pcsx2Ini(bios),'utf8');
  }
}

// ---------- Dolphin (GameCube e Wii): teclado = padrão do Dolphin; controle = XInput no jogador 1.
const q=v=>'`'+v+'`';
const DOLPHIN_GC=['[GCPad1]','Device = XInput/0/Gamepad','Buttons/A = '+q('Button A'),'Buttons/B = '+q('Button B'),'Buttons/X = '+q('Button X'),'Buttons/Y = '+q('Button Y'),
  'Buttons/Z = '+q('Shoulder R'),'Buttons/Start = Start','Main Stick/Up = '+q('Left Y+'),'Main Stick/Down = '+q('Left Y-'),'Main Stick/Left = '+q('Left X-'),'Main Stick/Right = '+q('Left X+'),
  'C-Stick/Up = '+q('Right Y+'),'C-Stick/Down = '+q('Right Y-'),'C-Stick/Left = '+q('Right X-'),'C-Stick/Right = '+q('Right X+'),
  'Triggers/L = '+q('Trigger L'),'Triggers/R = '+q('Trigger R'),'Triggers/L-Analog = '+q('Trigger L'),'Triggers/R-Analog = '+q('Trigger R'),
  'D-Pad/Up = '+q('Pad N'),'D-Pad/Down = '+q('Pad S'),'D-Pad/Left = '+q('Pad W'),'D-Pad/Right = '+q('Pad E'),'Rumble/Motor = '+q('Motor L')+' | '+q('Motor R'),''].join('\r\n');
const DOLPHIN_WII=['[Wiimote1]','Source = 1','Device = XInput/0/Gamepad','Buttons/A = '+q('Button A'),'Buttons/B = '+q('Trigger R'),'Buttons/1 = '+q('Button X'),'Buttons/2 = '+q('Button Y'),
  'Buttons/- = Back','Buttons/+ = Start','Buttons/Home = '+q('Button B'),'D-Pad/Up = '+q('Pad N'),'D-Pad/Down = '+q('Pad S'),'D-Pad/Left = '+q('Pad W'),'D-Pad/Right = '+q('Pad E'),
  'IR/Up = '+q('Right Y+'),'IR/Down = '+q('Right Y-'),'IR/Left = '+q('Right X-'),'IR/Right = '+q('Right X+'),'Shake/X = '+q('Thumb R'),'Shake/Y = '+q('Thumb R'),'Shake/Z = '+q('Thumb R'),
  'Extension = Nunchuk','Nunchuk/Buttons/C = '+q('Shoulder L'),'Nunchuk/Buttons/Z = '+q('Trigger L'),'Nunchuk/Stick/Up = '+q('Left Y+'),'Nunchuk/Stick/Down = '+q('Left Y-'),
  'Nunchuk/Stick/Left = '+q('Left X-'),'Nunchuk/Stick/Right = '+q('Left X+'),'Nunchuk/Shake/X = '+q('Thumb L'),'Nunchuk/Shake/Y = '+q('Thumb L'),'Nunchuk/Shake/Z = '+q('Thumb L'),
  'Rumble/Motor = '+q('Motor L')+' | '+q('Motor R'),''].join('\r\n');
async function setupDolphin(data,{mode}){
  const dir=path.join(data,'Config');await fsp.mkdir(dir,{recursive:true});
  const gc=path.join(dir,'GCPadNew.ini'),wii=path.join(dir,'WiimoteNew.ini');
  if(mode==='teclado'){await fsp.rm(gc,{force:true});await fsp.rm(wii,{force:true})}   // sem arquivo, o Dolphin usa o teclado
  else{await fsp.writeFile(gc,DOLPHIN_GC);await fsp.writeFile(wii,DOLPHIN_WII)}
}

// ---------- RPCS3: jogador 1 no teclado, no XInput (Xbox e compatíveis) ou no controle da Sony.
// O RPCS3 preenche os botões padrão do aparelho escolhido ("Reload with proper defaults", pad_thread.cpp).
async function setupRpcs3(data,{mode,pad}){
  const handler=mode==='teclado'?['Keyboard','Keyboard']:pad==='dualsense'?['DualSense','DualSense Pad #1']:pad==='dualshock4'?['DualShock 4','DS4 Pad #1']:['XInput','XInput Pad #1'];
  const file=path.join(data,'config','input_configs','global','Default.yml');
  await fsp.mkdir(path.dirname(file),{recursive:true});
  await fsp.writeFile(file,'Player 1 Input:\n  Handler: '+handler[0]+'\n  Device: '+handler[1]+'\n');
}

// ---------- Cemu: Wii U GamePad no jogador 1 (o Cemu vem sem nenhum controle configurado).
// Teclado: mesmo desenho do PCSX2 (I/J/K/L nos botões, setas, WASD e TFGH). Controle: XInput 0.
// Ids do VPAD (VPADController.h) e códigos do XInput/teclado (Controller.h, KeyboardController.cpp).
const VK=c=>typeof c==='number'?c:c.charCodeAt(0);
const CEMU_KEYS={1:'L',2:'K',3:'I',4:'J',5:'Q',6:'E',7:'1',8:'3',9:13,10:8,11:38,12:40,13:37,14:39,15:'2',16:'4',17:'W',18:'S',19:'A',20:'D',21:'T',22:'G',23:'F',24:'H'};
const CEMU_PAD={1:13,2:12,3:15,4:14,5:8,6:9,7:32,8:33,9:4,10:5,11:0,12:1,13:2,14:3,15:6,16:7,17:39,18:45,19:44,20:38,21:41,22:47,23:46,24:40};
function cemuXml(mode){
  const map=mode==='teclado'?CEMU_KEYS:CEMU_PAD;
  const entries=Object.entries(map).map(([m,b])=>'\t\t\t<entry>\n\t\t\t\t<mapping>'+m+'</mapping>\n\t\t\t\t<button>'+(mode==='teclado'?VK(b):b)+'</button>\n\t\t\t</entry>').join('\n');
  const ctl=mode==='teclado'?'\t\t<api>Keyboard</api>\n\t\t<uuid>Keyboard</uuid>\n':'\t\t<api>XInput</api>\n\t\t<uuid>0</uuid>\n\t\t<display_name>Controller 1</display_name>\n';
  return '<?xml version="1.0" encoding="UTF-8"?>\n<emulated_controller>\n\t<type>Wii U GamePad</type>\n\t<controller>\n'+ctl+'\t\t<mappings>\n'+entries+'\n\t\t</mappings>\n\t</controller>\n</emulated_controller>\n';
}
async function setupCemu(data,{mode}){
  const file=path.join(data,'portable','controllerProfiles','controller0.xml');
  await fsp.mkdir(path.dirname(file),{recursive:true});
  await fsp.writeFile(file,cemuXml(mode));
}

// ---------- xemu: o controle entra sozinho na porta 1 (auto_bind). No modo teclado, o teclado fica na porta 1.
const tomlSection=(text,name,body)=>{
  text=text.replace(new RegExp('\\n?\\['+name.replace(/\./g,'\\.')+'\\][^\\[]*'),'').trimEnd();
  return body?(text?text+'\n\n':'')+'['+name+']\n'+body:text;
};
async function setupXemu(data,{mode}){
  const file=path.join(data,'xemu.toml');
  let text='';try{text=await fsp.readFile(file,'utf8')}catch{}
  text=tomlSection(text,'input.bindings',mode==='teclado'?"port1_driver = 'usb-xbox-gamepad'\nport1 = 'keyboard'\n":'');
  await fsp.writeFile(file,text.trimEnd()+'\n');
}
// Arquivos do Xbox: HD sem direitos autorais (vem com o Lume) + MCPX e BIOS que a pessoa tirou do próprio Xbox,
// colocados em roms\xbox\bios (o Lume reconhece pelo tamanho: MCPX tem 512 bytes; a BIOS, 256 KB ou 1 MB).
async function xboxBios(romRoot){
  const dir=path.join(romRoot,'xbox','bios');let mcpx='',flash='';
  try{
    for(const name of await fsp.readdir(dir)){
      const file=path.join(dir,name);const st=await fsp.stat(file);if(!st.isFile())continue;
      if(st.size===512&&!mcpx)mcpx=file;
      if((st.size===262144||st.size===1048576)&&!flash)flash=file;
    }
  }catch{}
  return {mcpx,flash};
}
async function setupXemuFiles(data,{romRoot,hddSource}){
  await fsp.mkdir(path.join(romRoot,'xbox','bios'),{recursive:true});
  const hdd=path.join(data,'xbox_hdd.qcow2');
  if(hddSource){try{await fsp.access(hdd)}catch{await fsp.copyFile(hddSource,hdd)}}   // nunca sobrescreve: os saves ficam no HD
  const {mcpx,flash}=await xboxBios(romRoot);
  const file=path.join(data,'xemu.toml');
  let text='';try{text=await fsp.readFile(file,'utf8')}catch{}
  const s=v=>"'"+v.replace(/'/g,"''")+"'";
  const lines=[];if(mcpx)lines.push('bootrom_path = '+s(mcpx));if(flash)lines.push('flashrom_path = '+s(flash));lines.push('hdd_path = '+s(hdd));
  text=tomlSection(text,'sys.files',lines.join('\n')+'\n');
  await fsp.writeFile(file,text.trimEnd()+'\n');
  return {mcpx:Boolean(mcpx),flash:Boolean(flash)};
}

// ---------- 2.4.0: tamanho da imagem e abertura do console nos emuladores de PC (só onde o emulador tem a opção).
// Nomes conferidos nos próprios .exe que vêm com o Lume (PCSX2 EnableFastBoot/AspectRatio/IntegerScaling,
// Dolphin SkipIPL/AspectRatio, xemu fit/skip_boot_anim). Muda só essas chaves; o resto do arquivo fica como a pessoa deixou.
function iniSet(text,section,key,value){
  const lines=text.split(/\r?\n/);const head='['+section+']';
  let start=lines.findIndex(l=>l.trim()===head);
  if(start<0){while(lines.length&&!lines[lines.length-1].trim())lines.pop();lines.push('',head,key+' = '+value,'');return lines.join('\r\n')}
  let end=lines.findIndex((l,i)=>i>start&&/^\s*\[/.test(l));if(end<0)end=lines.length;
  const at=lines.findIndex((l,i)=>i>start&&i<end&&new RegExp('^\\s*'+key.replace(/[.*+?^()|[\]\\]/g,'\\$&')+'\\s*=').test(l));
  if(at>=0)lines[at]=key+' = '+value;else{let ins=end;while(ins>start+1&&!lines[ins-1].trim())ins--;lines.splice(ins,0,key+' = '+value)}
  return lines.join('\r\n');
}
function tomlSet(text,section,key,value){
  const lines=text.split(/\r?\n/);const head='['+section+']';
  let start=lines.findIndex(l=>l.trim()===head);
  if(start<0){while(lines.length&&!lines[lines.length-1].trim())lines.pop();if(lines.length)lines.push('');lines.push(head,key+' = '+value);return lines.join('\n')}
  let end=lines.findIndex((l,i)=>i>start&&/^\s*\[/.test(l));if(end<0)end=lines.length;
  const at=lines.findIndex((l,i)=>i>start&&i<end&&new RegExp('^\\s*'+key+'\\s*=').test(l));
  if(at>=0)lines[at]=key+' = '+value;else{let ins=end;while(ins>start+1&&!lines[ins-1].trim())ins--;lines.splice(ins,0,key+' = '+value)}
  return lines.join('\n');
}
async function hasGameCubeIpl(data){
  for(const region of ['USA','EUR','JAP']){try{await fsp.access(path.join(data,'GC',region,'IPL.bin'));return true}catch{}}
  return false;
}
async function applyVideo(dir,data,{consoleId,video}){
  const scale=[0,1,2].includes(video?.scale)?video.scale:0,intro=video?.intro!==false;
  if(dir==='pcsx2'){
    const ini=path.join(data,'inis','PCSX2.ini');let text='';try{text=await fsp.readFile(ini,'utf8')}catch{return []}
    text=iniSet(text,'EmuCore','EnableFastBoot',intro?'false':'true');           // fast boot = pula a abertura do PS2
    text=iniSet(text,'EmuCore/GS','AspectRatio',scale===2?'Stretch':'Auto 4:3/3:2');
    text=iniSet(text,'EmuCore/GS','IntegerScaling',scale===1?'true':'false');
    await fsp.writeFile(ini,text,'utf8');return [];
  }
  if(dir==='dolphin'){
    const args=['-C','GFX.Settings.AspectRatio='+(scale===2?3:0)];               // 0 automático, 3 esticar
    if(consoleId==='gamecube')args.push('-C','Dolphin.Core.SkipIPL='+(intro&&await hasGameCubeIpl(data)?'False':'True'));
    return args;
  }
  if(dir==='xemu'){
    const file=path.join(data,'xemu.toml');let text='';try{text=await fsp.readFile(file,'utf8')}catch{}
    text=tomlSet(text,'display.ui','fit',scale===2?"'stretch'":"'scale'");
    text=tomlSet(text,'general','skip_boot_anim',intro?'false':'true');
    await fsp.writeFile(file,text.trimEnd()+'\n');return [];
  }
  return [];
}

// Azahar (3DS) e Flycast (Dreamcast) já vêm com teclado; o Flycast também reconhece o controle sozinho.
const SETUP={pcsx2:setupPcsx2,dolphin:setupDolphin,rpcs3:setupRpcs3,cemu:setupCemu,xemu:setupXemu};
// Tela cheia: argumento de linha de comando de cada emulador (conferidos com --help).
// (PCSX2 e Cemu já recebem a tela cheia nos argumentos do jogo: -fullscreen / -f.)
const FULLSCREEN={dolphin:['-C','Dolphin.Display.Fullscreen=True'],rpcs3:['--fullscreen'],azahar:['-f'],flycast:['-config','window:fullscreen=yes'],xemu:['-full-screen']};

async function prepareEmulator(dir,data,{mode='controle',pad='',romRoot,hddSource='',consoleId='',video=null}){
  const key=mode+(dir==='rpcs3'?':'+(pad||'xinput'):'');
  const marker=path.join(data,'.lume-controles');
  let applied='';try{applied=(await fsp.readFile(marker,'utf8')).trim()}catch{}
  if(dir==='pcsx2')await setupPcsx2(data,{romRoot});
  else if(SETUP[dir]&&applied!==key){await SETUP[dir](data,{mode,pad,romRoot});await fsp.writeFile(marker,key)}
  if(dir==='xemu')await setupXemuFiles(data,{romRoot,hddSource});
  const videoArgs=video?await applyVideo(dir,data,{consoleId,video}):[];
  return [...(FULLSCREEN[dir]||[]),...videoArgs];
}

// O que falta para cada console de PC funcionar (o Lume não baixa BIOS: só confere o que a pessoa colocou).
async function readiness(consoleId,{romRoot,data}){
  if(consoleId==='ps2'){
    let found='';try{for(const n of await fsp.readdir(path.join(romRoot,'ps2','bios'))){const st=await fsp.stat(path.join(romRoot,'ps2','bios',n));if(st.isFile()&&st.size>=4194304&&st.size<=8388608){found=n;break}}}catch{}
    return {ok:Boolean(found),need:found?'':'bios-ps2',detail:found};
  }
  if(consoleId==='xbox'){const b=await xboxBios(romRoot);return {ok:b.mcpx&&b.flash,need:b.mcpx&&b.flash?'':'bios-xbox',detail:[b.mcpx?'MCPX ok':'falta MCPX',b.flash?'BIOS ok':'falta BIOS'].join(' · ')}}
  if(consoleId==='ps3'){
    let ok=false;try{await fsp.access(path.join(data,'dev_flash','vsh','module','vsh.self'));ok=true}catch{}
    return {ok,need:ok?'':'firmware-ps3',detail:''};
  }
  return {ok:true,need:'',detail:''};
}

module.exports={prepareEmulator,readiness,pcsx2Ini,cemuXml,xboxBios,FULLSCREEN,applyVideo,iniSet,tomlSet};
