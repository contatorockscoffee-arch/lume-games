// Aba "Conectar PS4" (Remote Play dentro do Lume) no app de verdade.
// - Procura PS4 na rede (LUME_PS4_IP ajuda a achar por IP); sem PS4 a lista fica vazia e o teste segue.
// - Abre a tela de registro do motor (chiaki-ng) e confere NO WINDOWS que a janela dele virou filha da janela do Lume.
// - Captura a tela de verdade (a captura do Chromium não mostra janelas nativas).
// - Encerrar fecha o motor. NÃO faz streaming (precisa registrar o PS4 com o código de 8 dígitos).
// Uso: node test/test-remote-play.js [pasta-de-saida]   (LUME_APP_EXE=<exe> testa o empacotado)
const {spawn,execFileSync}=require('child_process');
const fs=require('fs');
const path=require('path');
const os=require('os');
const root=path.join(__dirname,'..');
const out=path.resolve(process.argv[2]||fs.mkdtempSync(path.join(os.tmpdir(),'lume-rp-')));
const PORT=9367,IP=process.env.LUME_PS4_IP||'';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let failures=0;const report=[];
const step=(name,ok,detail)=>{if(!ok)failures++;report.push({name,ok,detail});console.log(ok?'OK   ':'FALHA',name,detail!==undefined?JSON.stringify(detail):'')};
async function cdp(wsUrl){
  const ws=new WebSocket(wsUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let id=0;const pending=new Map();
  ws.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.id&&pending.has(msg.id)){pending.get(msg.id)(msg);pending.delete(msg.id)}};
  const call=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.result?.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,300));return r.result?.result?.value};
  return {evaluate,call};
}
async function list(){try{return await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json()}catch{return []}}
async function waitFor(fn,ms,label){const end=Date.now()+ms;while(Date.now()<end){const v=await fn().catch(()=>null);if(v)return v;await sleep(300)}throw new Error('Tempo esgotado: '+label)}
// Win32 pelo PowerShell: janelas-filhas da janela do Lume que pertencem ao chiaki.exe, e captura da tela.
function ps(script){return execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command',script],{encoding:'utf8',timeout:60000}).trim()}
const WIN32=`Add-Type @'
using System;using System.Runtime.InteropServices;using System.Text;using System.Collections.Generic;
public static class W{public delegate bool P(IntPtr h,IntPtr l);
[DllImport("user32.dll")]public static extern bool EnumWindows(P p,IntPtr l);
[DllImport("user32.dll")]public static extern bool EnumChildWindows(IntPtr h,P p,IntPtr l);
[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
[DllImport("user32.dll")]public static extern IntPtr GetWindow(IntPtr h,uint c);
[DllImport("user32.dll")]public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out R r);
[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();
public struct R{public int L,T,Ri,B;}
public static List<IntPtr> Top(uint pid){var l=new List<IntPtr>();EnumWindows((h,x)=>{uint p;GetWindowThreadProcessId(h,out p);if(p==pid&&IsWindowVisible(h))l.Add(h);return true;},IntPtr.Zero);return l;}
public static List<IntPtr> Kids(IntPtr owner,uint pid){var l=new List<IntPtr>();EnumWindows((h,x)=>{uint p;GetWindowThreadProcessId(h,out p);if(p==pid&&GetWindow(h,4)==owner)l.Add(h);return true;},IntPtr.Zero);return l;}
public static List<IntPtr> Loose(uint pid){var l=new List<IntPtr>();EnumWindows((h,x)=>{uint p;GetWindowThreadProcessId(h,out p);if(p==pid&&IsWindowVisible(h)&&GetWindow(h,4)==IntPtr.Zero)l.Add(h);return true;},IntPtr.Zero);return l;}}
'@;[void][W]::SetProcessDPIAware();`;

(async()=>{
  const profile=path.join(out,'perfil');fs.mkdirSync(profile,{recursive:true});
  const exe=process.env.LUME_APP_EXE;
  const electron=exe||require(path.join(root,'node_modules','electron'));
  const child=spawn(electron,exe?['--remote-debugging-port='+PORT]:['.','--remote-debugging-port='+PORT],{cwd:root,env:{...process.env,LUME_HOMEBREW_USER_DATA:profile,LUME_CONVITE_CONTA:'0'},stdio:'ignore'});
  try{
    const target=await waitFor(async()=>(await list()).find(t=>t.type==='page'&&t.url.includes('index.html')),30000,'janela');
    const main=await cdp(target.webSocketDebuggerUrl);
    await waitFor(()=>main.evaluate('Boolean(window.lumeRemotePlay&&window.lumeNav)'),30000,'tela');
    await sleep(2500);
    await main.evaluate("(()=>{const g=document.getElementById('loginGate');if(g){g.hidden=true;document.body.classList.remove('gate-on');for(const n of document.body.children)n.inert=false}return true})()");
    if(IP)await main.evaluate(`localStorage.setItem('lume-rp-v1',JSON.stringify({host:${JSON.stringify(IP)}})),true`);
    await main.evaluate("document.getElementById('openChiaki').click(),true");
    const view=await main.evaluate("[window.lumeNav.current,!document.getElementById('rpPage').hidden]");
    step('"Conectar PS4" abre a aba Remote Play dentro do Lume (não abre programa por fora)',view[0]==='remoteplay'&&view[1],view);
    await waitFor(()=>main.evaluate("document.getElementById('rpStatus').dataset.state!=='busy'&&document.getElementById('rpStatus').dataset.state"),20000,'procurar');
    const consoles=await main.evaluate("window.lumeRemotePlay.consoles.map(c=>({name:c.name,host:c.host,state:c.state,registered:c.registered}))");
    step('Procura PS4 na rede (descoberta do Lume)',IP?consoles.some(c=>c.host===IP):true,consoles);
    // Abre o registro do motor dentro do Lume
    const lumePid=Number(ps(`(Get-CimInstance Win32_Process -Filter "ProcessId=${child.pid}").ProcessId`))||child.pid;
    await main.evaluate("window.lumeRemotePlay.start({mode:'setup',name:'Registrar PS4'}),true");
    await waitFor(()=>main.evaluate("document.getElementById('rpSessionState').textContent.includes('registro')"),30000,'janela do motor dentro do Lume');
    await sleep(2500);
    const check=JSON.parse(ps(WIN32+`
$lume=Get-Process -Id ${lumePid};$h=$lume.MainWindowHandle;
$ch=Get-Process chiaki -ErrorAction SilentlyContinue|Select-Object -First 1;
if(-not $ch){'{"chiaki":false}';exit}
$kids=@([W]::Kids($h,[uint32]$ch.Id));$tops=@([W]::Loose([uint32]$ch.Id));
$r=New-Object W+R;$rr=New-Object W+R;[void][W]::GetWindowRect($h,[ref]$r);if($kids.Count){[void][W]::GetWindowRect($kids[0],[ref]$rr)};
@{chiaki=$true;lume=[int64]$h;filhas=$kids.Count;soltas=$tops.Count;lumeRect=@($r.L,$r.T,$r.Ri,$r.B);motorRect=@($rr.L,$rr.T,$rr.Ri,$rr.B)}|ConvertTo-Json -Compress`));
    step('Janela do motor pertence à janela do Lume (sem moldura e nenhuma janela solta)',check.chiaki&&check.filhas>0&&check.soltas===0,check);
    const H=check.lume;   // janela do Lume (fixa daqui em diante)
    const motorRect=()=>JSON.parse(ps(WIN32+`$h=[IntPtr]${H};$ch=Get-Process chiaki|Select-Object -First 1;$k=@([W]::Kids($h,[uint32]$ch.Id));$r=New-Object W+R;if($k.Count){[void][W]::GetWindowRect($k[0],[ref]$r)};@($r.L,$r.T,$r.Ri,$r.B)|ConvertTo-Json -Compress`));
    const motorVisible=()=>ps(WIN32+`$h=[IntPtr]${H};$ch=Get-Process chiaki|Select-Object -First 1;$k=@([W]::Kids($h,[uint32]$ch.Id));if($k.Count){[W]::IsWindowVisible($k[0])}else{'sem-janela'}`);
    const screenshot=file=>ps(WIN32+`Add-Type -AssemblyName System.Drawing;$h=[IntPtr]${H};[void][W]::SetForegroundWindow($h);Start-Sleep -Milliseconds 700;$r=New-Object W+R;[void][W]::GetWindowRect($h,[ref]$r);$b=New-Object System.Drawing.Bitmap ($r.Ri-$r.L),($r.B-$r.T);$g=[System.Drawing.Graphics]::FromImage($b);$g.CopyFromScreen($r.L,$r.T,0,0,$b.Size);$b.Save('${file.replace(/'/g,"''")}');'ok'`);
    const inside=check.motorRect&&check.motorRect[0]>=check.lumeRect[0]&&check.motorRect[2]<=check.lumeRect[2]+2&&check.motorRect[1]>=check.lumeRect[1]&&check.motorRect[3]<=check.lumeRect[3]+2&&check.motorRect[2]-check.motorRect[0]>200;
    step('Motor ocupa a área da tela do PS4 dentro do Lume',inside,{lume:check.lumeRect,motor:check.motorRect});
    // captura da tela de verdade (janela do Lume em primeiro plano)
    const shot=path.join(out,'remote-play-registro.png');screenshot(shot);
    step('Captura da tela salva',fs.existsSync(shot),shot);
    // A imagem do motor não pode ficar preta: confere o brilho médio da área do motor na captura.
    const lit=Number(ps(`Add-Type -AssemblyName System.Drawing;$b=[System.Drawing.Bitmap]::FromFile('${shot.replace(/'/g,"''")}');$x0=${check.motorRect[0]-check.lumeRect[0]};$y0=${check.motorRect[1]-check.lumeRect[1]};$w=${check.motorRect[2]-check.motorRect[0]};$hh=${check.motorRect[3]-check.motorRect[1]};$s=0;$n=0;for($i=0;$i -lt 40;$i++){for($j=0;$j -lt 40;$j++){$c=$b.GetPixel([int]($x0+$w*($i+.5)/40),[int]($y0+$hh*($j+.5)/40));$s+=$c.R+$c.G+$c.B;$n++}};$b.Dispose();[int]($s/$n/3)`));
    step('A tela do motor aparece (não está preta)',lit>15,{brilhoMedio:lit});
    // Mover a janela do Lume: o motor acompanha
    ps(WIN32+`Add-Type @'
using System;using System.Runtime.InteropServices;public static class M{[DllImport("user32.dll")]public static extern bool SetWindowPos(IntPtr h,IntPtr a,int x,int y,int w,int hh,uint f);}
'@;[void][M]::SetWindowPos([IntPtr]${H},[IntPtr]::Zero,${check.lumeRect[0]+60},${check.lumeRect[1]+40},0,0,0x15)`);
    await sleep(700);
    const moved=motorRect();
    step('Mover a janela do Lume leva a tela do PS4 junto',moved[0]-check.motorRect[0]===60&&moved[1]-check.motorRect[1]===40,{antes:check.motorRect,depois:moved});
    // Tela cheia e voltar; trocar de aba esconde, voltar mostra
    await main.evaluate("document.getElementById('rpFull').click(),true");await sleep(1500);
    const fullCheck=motorRect();
    const shotFull=path.join(out,'remote-play-tela-cheia.png');screenshot(shotFull);
    step('Tela cheia aumenta a área do motor',(fullCheck[2]-fullCheck[0])>(check.motorRect[2]-check.motorRect[0]),{antes:check.motorRect,depois:fullCheck});
    await main.evaluate("document.getElementById('rpFull').click(),true");await sleep(1200);
    await main.evaluate("window.lumeNav.show('ftp'),true");await sleep(800);
    const hidden=motorVisible();
    await main.evaluate("window.lumeNav.show('remoteplay'),true");await sleep(800);
    const shown=motorVisible();
    step('Outra aba esconde a tela do PS4 e voltar mostra de novo',hidden==='False'&&shown==='True',{outraAba:hidden,voltou:shown});
    // Encerrar
    await main.evaluate("document.getElementById('rpStop').click(),true");
    await waitFor(()=>main.evaluate("document.getElementById('rpSession').hidden"),10000,'encerrar');await sleep(1500);
    const still=ps(`@(Get-Process chiaki -ErrorAction SilentlyContinue).Count`);
    step('Encerrar fecha o motor e volta para a lista',still==='0',{processos:still});
  }catch(error){step('Erro inesperado',false,String(error.message||error))}
  finally{fs.writeFileSync(path.join(out,'resultado-remote-play.json'),JSON.stringify(report,null,2));child.kill();try{execFileSync('taskkill',['/IM','chiaki.exe','/F'],{stdio:'ignore'})}catch{}}
  console.log(failures?failures+' falha(s).':'REMOTE PLAY DENTRO DO LUME OK (sem streaming)');
  process.exit(failures?1:0);
})();
