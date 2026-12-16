// Modo TV no Windows de verdade: o Electron abre com --modo-tv, o Edge abre um streaming em tela cheia, o lume-sala.exe
// sobe junto e voltar (tecla e botão) fecha os dois. Uso: node test/real/sala.js [pasta de saída]
// Precisa de vendor/sala/lume-sala.exe (o workflow monta antes).
const {spawn,execFileSync}=require('child_process'),fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert');
const {liga,dorme}=require('../tela/navegador');
const desktop=path.join(__dirname,'..','..'),saida=path.resolve(process.argv[2]||path.join(os.tmpdir(),'lume-sala-real'));
const ps=s=>execFileSync('powershell',['-NoProfile','-NonInteractive','-Command',s],{encoding:'utf8'}).trim();
const conta=filtro=>Number(ps(`@(Get-CimInstance Win32_Process | Where-Object { ${filtro} }).Count`));
const edge=()=>conta("$_.Name -eq 'msedge.exe' -and $_.CommandLine -like '*sala-edge*'"),ajudante=()=>conta("$_.Name -eq 'lume-sala.exe'");
const ate=async(f,ms,nome)=>{const fim=Date.now()+ms;for(;;){if(await f())return;if(Date.now()>fim)throw new Error('Tempo esgotado: '+nome);await dorme(500)}};
const foto=nome=>ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $r=[System.Windows.Forms.SystemInformation]::VirtualScreen; $b=New-Object System.Drawing.Bitmap $r.Width,$r.Height; [System.Drawing.Graphics]::FromImage($b).CopyFromScreen($r.Location,[System.Drawing.Point]::Empty,$r.Size); $b.Save('${path.join(saida,nome)}')`);
// quem está na frente de tudo: o nome do programa dono da janela
const naFrente=()=>ps(`$t=Add-Type -Name F -Namespace L -PassThru -MemberDefinition '[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint p);'; $p=0; [void]$t::GetWindowThreadProcessId($t::GetForegroundWindow(),[ref]$p); (Get-Process -Id $p).ProcessName`);
const tecla=codigos=>ps(`$t=Add-Type -Name K -Namespace L -PassThru -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte v, byte s, uint f, System.UIntPtr e);'; foreach($k in ${codigos}){$t::keybd_event($k,0,0,[System.UIntPtr]::Zero)}; Start-Sleep -Milliseconds 80; foreach($k in ${codigos}){$t::keybd_event($k,0,2,[System.UIntPtr]::Zero)}`);
(async()=>{
  fs.mkdirSync(saida,{recursive:true});
  const perfil=fs.mkdtempSync(path.join(os.tmpdir(),'lume-sala-')),lista=path.join(perfil,'lista.json');fs.writeFileSync(lista,'[]');
  const porta=9333,app=spawn(require(path.join(desktop,'node_modules','electron')),['.','--modo-tv','--remote-debugging-port='+porta],
    {cwd:desktop,env:{...process.env,LUME_HOMEBREW_USER_DATA:perfil,LUME_CATALOGO_TESTE:lista},stdio:'inherit'});
  let falhas=0;
  const ok=async(nome,f)=>{try{await f();console.log('ok      '+nome)}catch(e){falhas++;console.log('FALHOU  '+nome+': '+e.message.split('\n')[0])}};
  try{
    let alvo;await ate(async()=>{try{alvo=(await(await fetch('http://127.0.0.1:'+porta+'/json/list')).json()).find(x=>/app\/index\.html/.test(x.url))}catch{}return alvo},60000,'o app abrir');
    const p=await liga(alvo.webSocketDebuggerUrl);
    await ok('abre já na tela inicial do Modo TV, em tela cheia',async()=>{
      await p.ate('Boolean(window.lumeSala?.aberta)',30000);await dorme(3000);
      assert.ok(await p.js('innerWidth*devicePixelRatio>=screen.width*devicePixelRatio-4'),'a janela não ocupa a largura da tela');foto('1-inicio.png');
    });
    const abre=async()=>{await p.js("document.querySelector('[data-sala=netflix]').click();0");await ate(()=>edge()>0&&ajudante()===1,30000,'Edge e ajudante abertos')};
    const fechou=async()=>{await ate(()=>edge()===0&&ajudante()===0,20000,'Edge e ajudante fechados');await dorme(2000);const quem=naFrente();assert.strictEqual(quem,'electron','na frente ficou '+quem)};
    await ok('Netflix abre no Edge, com o ajudante ligado',async()=>{await abre();await dorme(8000);foto('2-netflix.png')});
    await ok('Ctrl+Alt+H volta e fecha o Edge',async()=>{tecla('0x11,0x12,0x48');await fechou()});
    await p.js('window.desktop.salaVoltar()');await dorme(3000);
    await ok('a tecla de página inicial (botão casinha) volta',async()=>{await abre();await dorme(4000);tecla('0xAC');await fechou()});
    await p.js('window.desktop.salaVoltar()');await dorme(3000);
    await ok('o botão Início (canto da tela) volta',async()=>{await abre();await dorme(4000);await p.js('window.desktop.salaVoltar()');await fechou();await dorme(1500);foto('3-de-volta.png')});
  }finally{
    app.kill();
    try{ps("Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*sala-edge*' -or $_.Name -eq 'lume-sala.exe' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }")}catch{}
  }
  console.log(falhas?falhas+' falha(s)':'sala: ok');process.exit(falhas?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
