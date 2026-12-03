// 2.2.0: Remote Play DENTRO do Lume (aba "Conectar PS4").
// - Descoberta e "acordar" o PS4: código do Lume (protocolo de descoberta UDP 987 do PS4).
// - Imagem/controle: motor do chiaki-ng 1.10.1 (AGPL-3.0, programa separado e sem alterações), cuja janela é
//   colocada dentro da janela do Lume pelo helper vendor/remote-play/lume-rp-host.exe (tools/rp-host).
// - Consoles registrados: lidos do registro do chiaki-ng (HKCU\Software\Chiaki\Chiaki\registered_hosts).
//   A chave de registro do PS4 fica só no processo principal (nunca vai para a tela).
const path=require('node:path');
const fs=require('node:fs');
const dgram=require('node:dgram');
const {spawn,execFile}=require('node:child_process');

const DISCOVERY_PORT=987,PROTOCOL='00020020';
const TARGETS={800:'PS4 (firmware 8)',900:'PS4 (firmware 9)',1000:'PS4'};

function parseDiscovery(text){
  const lines=String(text).split(/\r?\n/);
  const status=/^HTTP\/1\.1\s+(\d+)/.exec(lines[0]||'');
  if(!status)return null;
  const fields={};
  for(const line of lines.slice(1)){const i=line.indexOf(':');if(i>0)fields[line.slice(0,i).trim().toLowerCase()]=line.slice(i+1).trim()}
  if(!fields['host-id'])return null;
  return {state:status[1]==='200'?'ligado':status[1]==='620'?'repouso':'desconhecido',id:fields['host-id'].toUpperCase(),name:fields['host-name']||'PS4',
    type:fields['host-type']||'PS4',firmware:fields['system-version']||'',runningApp:fields['running-app-name']||'',requestPort:Number(fields['host-request-port'])||997};
}

// Valores do QSettings no registro: "@ByteArray(...)" como REG_SZ (1 byte por caractere) ou REG_BINARY em UTF-16.
// O PowerShell manda {b:[bytes]} (REG_BINARY) ou {c:[códigos dos caracteres]} (REG_SZ): texto puro perderia acentos.
function qtBytes(value){
  let text='';
  if(Array.isArray(value?.b))text=Buffer.from(value.b).toString('utf16le');
  else if(Array.isArray(value?.c))text=String.fromCharCode(...value.c);
  else text=String(value??'');
  const m=/^@ByteArray\(([\s\S]*)\)$/.exec(text);
  const inner=m?m[1]:text;
  return Buffer.from([...inner].map(c=>c.charCodeAt(0)&0xff));
}

function registerRemotePlay({ipcMain,app,shell,getWindow,send}){
  const base=app.isPackaged?process.resourcesPath:path.join(__dirname,'vendor');
  const chiakiDir=app.isPackaged?path.join(base,'emuladores','chiaki-ng'):path.join(base,'emuladores','chiaki-ng');
  const chiakiExe=[path.join(chiakiDir,'chiaki-ng-Win','chiaki.exe'),path.join(chiakiDir,'chiaki.exe')].find(f=>fs.existsSync(f))||'';
  const hostExe=path.join(base,'remote-play','lume-rp-host.exe');
  let session=null;   // {chiaki,helper,mode,host,name,embedded}

  // ---------- consoles registrados (chiaki-ng)
  function readRegistered(){
    const script="$ErrorActionPreference='SilentlyContinue';function V($v){if($v -is [byte[]]){@{b=[int[]]$v}}else{@{c=[int[]][char[]][string]$v}}};$o=@();Get-ChildItem 'HKCU:\\Software\\Chiaki\\Chiaki\\registered_hosts'|ForEach-Object{$p=Get-ItemProperty $_.PSPath;if($p.server_nickname){$o+=[pscustomobject]@{target=[int]$p.target;nick=[int[]][char[]][string]$p.server_nickname;mac=(V $p.server_mac);key=(V $p.rp_regist_key)}}};ConvertTo-Json -Compress -Depth 5 @($o)";
    return new Promise(resolve=>{
      execFile('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command',script],{windowsHide:true,timeout:15000,maxBuffer:1<<20},(error,stdout)=>{
        if(error||!stdout.trim())return resolve([]);
        let list;try{list=JSON.parse(stdout.trim())}catch{return resolve([])}
        if(!Array.isArray(list))list=[list];
        resolve(list.map(h=>{
          const mac=qtBytes(h.mac).subarray(0,6).toString('hex').toUpperCase();
          const keyBytes=qtBytes(h.key);const end=keyBytes.indexOf(0);
          const registKey=keyBytes.subarray(0,end<0?keyBytes.length:end).toString('latin1');
          return {nickname:Array.isArray(h.nick)?String.fromCharCode(...h.nick):String(h.nickname||''),target:h.target,id:mac,registKey:/^[0-9a-f]+$/i.test(registKey)?registKey:''};
        }));
      });
    });
  }

  // ---------- descoberta (broadcast + IPs informados)
  function discover(hosts=[],timeout=1600){
    return new Promise(resolve=>{
      const found=new Map();const socket=dgram.createSocket({type:'udp4',reuseAddr:true});
      const done=()=>{try{socket.close()}catch{};resolve([...found.values()])};
      socket.on('error',done);
      socket.on('message',(msg,rinfo)=>{const c=parseDiscovery(msg.toString('utf8'));if(c)found.set(c.id,{...c,host:rinfo.address})});
      socket.bind(0,()=>{
        try{socket.setBroadcast(true)}catch{}
        const packet=Buffer.from('SRCH * HTTP/1.1\ndevice-discovery-protocol-version:'+PROTOCOL+'\n');
        const targets=[...new Set(['255.255.255.255',...hosts.filter(h=>/^[\w.-]+$/.test(h||''))])];
        const blast=()=>{for(const t of targets)socket.send(packet,DISCOVERY_PORT,t,()=>{})};
        blast();setTimeout(blast,500);
        setTimeout(done,timeout);
      });
    });
  }
  async function consoles(hosts){
    const [list,registered]=await Promise.all([discover(hosts),readRegistered()]);
    const out=list.map(c=>{const r=registered.find(x=>x.id===c.id);return {...c,registered:Boolean(r),nickname:r?.nickname||'',canWake:Boolean(r?.registKey)}});
    for(const r of registered)if(!out.some(c=>c.id===r.id))out.push({id:r.id,name:r.nickname,nickname:r.nickname,host:'',state:'fora',registered:true,canWake:Boolean(r.registKey),type:TARGETS[r.target]||'PS4'});
    return out;
  }

  // ---------- acordar (mesmo pacote do app oficial/chiaki: credencial = chave de registro em hexadecimal)
  async function wake(host,id){
    const r=(await readRegistered()).find(x=>x.id===id);
    if(!r?.registKey)throw new Error('Esse PS4 ainda não foi registrado neste PC.');
    const credential=BigInt('0x'+r.registKey).toString(10);
    const packet=Buffer.from('WAKEUP * HTTP/1.1\nclient-type:vr\nauth-type:R\nmodel:w\napp-type:r\nuser-credential:'+credential+'\ndevice-discovery-protocol-version:'+PROTOCOL+'\n');
    await new Promise((resolve,reject)=>{const s=dgram.createSocket('udp4');s.send(packet,DISCOVERY_PORT,host,error=>{s.close();error?reject(error):resolve()})});
    return {ok:true};
  }

  // ---------- sessão (chiaki-ng dentro da janela do Lume)
  const state=(name,extra={})=>send('rp-state',{state:name,mode:session?.mode||'',host:session?.host||'',name:session?.name||'',...extra});
  function stop(reason){
    const s=session;if(!s)return;
    session=null;
    try{s.helper?.stdin.write('quit\n')}catch{}
    try{s.helper?.kill()}catch{}
    try{if(s.chiaki&&s.chiaki.exitCode===null)s.chiaki.kill()}catch{}
    send('rp-state',{state:'encerrado',reason:reason||''});
  }
  async function start({mode,host,id,rect}){
    if(!chiakiExe)throw new Error('O motor de Remote Play (chiaki-ng) não está na instalação.');
    if(!fs.existsSync(hostExe))throw new Error('lume-rp-host.exe não encontrado na instalação.');
    const win=getWindow();if(!win||win.isDestroyed())throw new Error('Janela do Lume fechada.');
    stop('nova sessão');
    let args=[],name='Registrar PS4';
    if(mode==='stream'){
      if(!/^[\w.:-]+$/.test(host||''))throw new Error('IP do PS4 inválido.');
      const r=(await readRegistered()).find(x=>x.id===id);
      if(!r)throw new Error('Registre este PS4 primeiro (botão "Registrar").');
      args=['stream',r.nickname,host,'--exit-app-on-stream-exit'];name=r.nickname;
    }
    const chiaki=spawn(chiakiExe,args,{cwd:path.dirname(chiakiExe),windowsHide:false,stdio:'ignore'});
    const helper=spawn(hostExe,[],{windowsHide:true,stdio:['pipe','pipe','ignore']});
    session={chiaki,helper,mode:mode==='stream'?'stream':'setup',host:host||'',name,embedded:false,started:Date.now()};
    const me=session;
    const hwnd=win.getNativeWindowHandle();
    const handle=hwnd.length>=8?hwnd.readBigUInt64LE(0):BigInt(hwnd.readUInt32LE(0));
    helper.stdin.write('watch '+chiaki.pid+' '+handle.toString()+'\n');
    if(rect)setRect(rect);
    let buffer='';
    helper.stdout.on('data',chunk=>{
      buffer+=chunk.toString();let i;
      while((i=buffer.indexOf('\n'))>=0){
        const line=buffer.slice(0,i).trim();buffer=buffer.slice(i+1);
        if(session!==me)continue;
        if(line.startsWith('embedded ')){me.embedded=true;state('na-tela',{title:line.split(' ').slice(2).join(' ')});setTimeout(()=>focus(),150)}
      }
    });
    chiaki.on('exit',code=>{if(session===me){const quick=Date.now()-me.started<4000;stop(quick&&code?'O motor fechou com código '+code+'.':'')}});
    chiaki.on('error',error=>{if(session===me)stop(error.message)});
    state('abrindo');
    return {ok:true};
  }
  function setRect(r){
    if(!session?.helper)return;
    const n=v=>Math.max(0,Math.round(Number(v)||0));
    try{session.helper.stdin.write('rect '+n(r.x)+' '+n(r.y)+' '+Math.max(1,n(r.width))+' '+Math.max(1,n(r.height))+'\n')}catch{}
  }
  function visible(on){try{session?.helper?.stdin.write(on?'show\n':'hide\n')}catch{}}
  function focus(){try{session?.helper?.stdin.write('focus\n')}catch{}}

  ipcMain.handle('rp-consoles',(_e,hosts)=>consoles(Array.isArray(hosts)?hosts:[]));
  ipcMain.handle('rp-wake',(_e,{host,id})=>wake(host,id));
  ipcMain.handle('rp-start',(_e,options)=>start(options||{}));
  ipcMain.handle('rp-stop',()=>{stop('');return true});
  ipcMain.on('rp-rect',(_e,rect)=>setRect(rect||{}));
  ipcMain.on('rp-visible',(_e,on)=>visible(Boolean(on)));
  ipcMain.on('rp-focus',()=>focus());
  ipcMain.handle('rp-session',()=>session?{active:true,mode:session.mode,host:session.host,name:session.name,embedded:session.embedded}:{active:false});
  ipcMain.handle('rp-fullscreen',(_e,on)=>{const w=getWindow();if(w&&!w.isDestroyed())w.setFullScreen(Boolean(on));return Boolean(on)});
  ipcMain.handle('rp-license',()=>shell.openPath(path.join(chiakiDir,'FONTE-chiaki-ng.txt')));
  app.on('before-quit',()=>stop('saindo'));
  return {stop,get session(){return session}};
}

module.exports={registerRemotePlay,parseDiscovery,qtBytes};
