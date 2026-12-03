# Compila a BearSSL (vendor\bearssl) para o PS4 e gera vendor\bearssl\lib\libbearssl-ps4.a.
# Só precisa rodar de novo se a pasta vendor\bearssl mudar. Requer OO_PS4_TOOLCHAIN e o LLVM.
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Resolve-Path (Join-Path $here '..')
$tc = $env:OO_PS4_TOOLCHAIN
if (-not $tc) { $tc = Join-Path $root '..\..\..\$dest\OpenOrbis\PS4Toolchain' }
$llvm = 'C:\Program Files\LLVM\bin'
$bssl = Join-Path $root 'vendor\bearssl'
$obj = Join-Path $bssl 'obj-ps4'; New-Item -ItemType Directory -Force $obj | Out-Null
New-Item -ItemType Directory -Force (Join-Path $bssl 'lib') | Out-Null

# Sem /dev/urandom, getentropy, rdrand ou relógio do sistema: o app fornece entropia e hora (lume_https).
$defs = @('-DBR_USE_URANDOM=0','-DBR_USE_GETENTROPY=0','-DBR_USE_UNIX_TIME=0','-DBR_USE_WIN32_TIME=0','-DBR_USE_WIN32_RAND=0','-DBR_RDRAND=0')
$flags = @('--target=x86_64-pc-freebsd12-elf','-fPIC','-funwind-tables','-O2',
           '-isysroot', $tc, '-isystem', (Join-Path $tc 'include'),
           '-I', (Join-Path $bssl 'inc'), '-I', (Join-Path $bssl 'src')) + $defs

$objs = @()
foreach ($c in Get-ChildItem (Join-Path $bssl 'src') -Recurse -Filter *.c) {
  $o = Join-Path $obj ($c.BaseName + '.o')
  & "$llvm\clang.exe" @flags -c $c.FullName -o $o
  if ($LASTEXITCODE -ne 0) { throw "falhou: $($c.Name)" }
  $objs += $o
}
$lib = Join-Path $bssl 'lib\libbearssl-ps4.a'
Remove-Item $lib -ErrorAction SilentlyContinue
$rsp = Join-Path $obj 'objs.rsp'
($objs | ForEach-Object { '"' + ($_ -replace '\\', '/') + '"' }) -join "`n" | Set-Content -Encoding ascii $rsp
& "$llvm\llvm-ar.exe" rcs $lib "@$rsp"
if ($LASTEXITCODE -ne 0) { throw 'llvm-ar' }
"ok: $lib ($($objs.Count) arquivos)"
