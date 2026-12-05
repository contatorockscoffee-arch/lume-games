# Teste do extrator de .7z do PS4 (ps4/SDL2/lume_7z.c) com .7z de verdade, criados pelo 7-Zip do runner.
# Dados inventados (bytes gerados aqui). Roda em testes-ps4.yml e ps4.yml.
$ErrorActionPreference = 'Stop'
$env:PATH = "C:\Program Files\LLVM\bin;C:\Program Files\7-Zip;$env:PATH"
$t = Join-Path $env:RUNNER_TEMP 'teste-7z'
if (Test-Path $t) { Remove-Item -Recurse -Force $t }
New-Item -ItemType Directory -Force $t | Out-Null
clang ps4/tests/test_7z.c -O2 -D_CRT_SECURE_NO_WARNINGS -Wno-deprecated-declarations -o "$t\test_7z.exe"
if ($LASTEXITCODE -ne 0) { throw 'teste do 7z não compilou' }

# ---- arquivos originais
$orig = Join-Path $t 'orig'; New-Item -ItemType Directory -Force "$orig\sub\mais fundo", "$orig\pasta vazia" | Out-Null
$rnd = [System.Random]::new(42)
function Bytes([int]$n, [int]$modo) {
  $b = New-Object byte[] $n
  if ($modo -eq 0) { $rnd.NextBytes($b) }                                   # aleatório: LZMA2 grava sem compressão
  else { for ($i = 0; $i -lt $n; $i++) { $b[$i] = [byte](($i * 7 + [math]::Floor($i / 1000)) % 251) } ; for ($i = 0; $i -lt $n; $i += 997) { $b[$i] = [byte]$rnd.Next(256) } }
  return ,$b
}
[IO.File]::WriteAllBytes("$orig\Jogo Teste.pkg", (Bytes (24MB) 1))
[IO.File]::WriteAllBytes("$orig\aleatorio.bin", (Bytes (3MB) 0))
[IO.File]::WriteAllBytes("$orig\sub\mais fundo\dados.bin", (Bytes 70000 1))
[IO.File]::WriteAllText("$orig\sub\leia-me.txt", ("Jogo Teste CUSA99999`r`n" * 2000))
[IO.File]::WriteAllText("$orig\sub\ação ñ 日本.txt", "nome com acento")
New-Item -ItemType File "$orig\vazio.txt" | Out-Null
Copy-Item "$env:WINDIR\System32\notepad.exe" "$orig\programa.exe"         # para o filtro BCJ x86

function Comparar($destino) {
  $a = Get-ChildItem -Recurse -File $orig | ForEach-Object { $_.FullName.Substring($orig.Length) + ' ' + (Get-FileHash $_.FullName -Algorithm SHA256).Hash } | Sort-Object
  $b = Get-ChildItem -Recurse -File $destino | ForEach-Object { $_.FullName.Substring($destino.Length) + ' ' + (Get-FileHash $_.FullName -Algorithm SHA256).Hash } | Sort-Object
  $d = Compare-Object $a $b
  if ($d) { $d | Out-String | Write-Host; throw "arquivos extraídos diferentes do original ($destino)" }
  if (-not (Test-Path "$destino\pasta vazia" -PathType Container)) { throw "pasta vazia não foi criada ($destino)" }
}

$casos = @(
  @{ n = 'padrao';        a = @('-mx5') },                                   # LZMA2, sólido, cabeçalho compactado
  @{ n = 'lzma-ultra';    a = @('-m0=LZMA', '-mx9') },                       # LZMA com dicionário grande
  @{ n = 'bcj-lzma2';     a = @('-m0=BCJ', '-m1=LZMA2', '-mx7') },           # filtro BCJ x86 + LZMA2
  @{ n = 'bcj-lzma';      a = @('-m0=BCJ', '-m1=LZMA') },                    # filtro BCJ x86 + LZMA
  @{ n = 'sem-compressao';a = @('-m0=Copy') },
  @{ n = 'nao-solido';    a = @('-ms=off', '-mhc=off') },                    # um folder por arquivo, cabeçalho aberto
  @{ n = 'rapido-mt';     a = @('-mx1', '-mmt=4', '-md=1m') },               # LZMA2 em blocos (vários resets)
  @{ n = 'auto-filtro';   a = @('-mx9', '-mf=on') }                          # o 7-Zip escolhe o filtro do .exe
)
foreach ($c in $casos) {
  $arq = "$t\$($c.n).7z"
  & 7z a -bd -y $arq "$orig\*" @($c.a) | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "7-Zip não criou $($c.n)" }
  $dest = "$t\saida-$($c.n)"
  $saida = & "$t\test_7z.exe" ok $arq $dest; $codigo = $LASTEXITCODE; $saida | Write-Host
  if ($codigo -ne 0 -and ($saida -join ' ') -match 'BCJ2') {
    # o 7-Zip pôs o filtro BCJ2 no .exe (o PS4 não abre BCJ2; PKG não é .exe, então não usa): refaz com BCJ comum
    Write-Host "aviso: $($c.n) usou BCJ2 no .exe; refazendo com -mf=BCJ"
    Remove-Item -Recurse -Force $dest, $arq -ErrorAction SilentlyContinue
    & 7z a -bd -y $arq "$orig\*" @($c.a) '-mf=BCJ' | Out-Null
    & "$t\test_7z.exe" ok $arq $dest; $codigo = $LASTEXITCODE
  }
  if ($codigo -ne 0) { throw "extração falhou: $($c.n)" }
  Comparar $dest
  Write-Host "ok  $($c.n)"
}

# (o trecho esperado vai sem acento: o Windows estraga acento passado na linha de comando)
# ---- o que o PS4 não abre: recusa com mensagem clara, sem travar
& 7z a -bd -y "$t\senha.7z" "$orig\sub\*" -p1234 | Out-Null
& "$t\test_7z.exe" falha "$t\senha.7z" "$t\saida-senha" 'senha'; if ($LASTEXITCODE -ne 0) { throw 'senha' }
& 7z a -bd -y "$t\bcj2.7z" "$orig\programa.exe" -m0=BCJ2 -m1=LZMA -m2=LZMA -m3=LZMA -mb0:1 -mb0s1:2 -mb0s2:3 | Out-Null
if ($LASTEXITCODE -eq 0) { & "$t\test_7z.exe" falha "$t\bcj2.7z" "$t\saida-bcj2" 'extraia no PC'; if ($LASTEXITCODE -ne 0) { throw 'bcj2' } } else { Write-Host 'aviso: 7-Zip não criou BCJ2 (pulado)' }
& 7z a -bd -y "$t\ppmd.7z" "$orig\sub\leia-me.txt" -m0=PPMd | Out-Null
& "$t\test_7z.exe" falha "$t\ppmd.7z" "$t\saida-ppmd" 'extraia no PC'; if ($LASTEXITCODE -ne 0) { throw 'ppmd' }
# cortado no meio (download incompleto) e lixo
$b = [IO.File]::ReadAllBytes("$t\padrao.7z"); [IO.File]::WriteAllBytes("$t\cortado.7z", $b[0..([int]($b.Length / 2))])
& "$t\test_7z.exe" falha "$t\cortado.7z" "$t\saida-cortado" '7z'; if ($LASTEXITCODE -ne 0) { throw 'cortado' }
$c2 = [byte[]]$b.Clone(); for ($i = 40000; $i -lt 40100; $i++) { $c2[$i] = [byte]($c2[$i] -bxor 0x5A) }; [IO.File]::WriteAllBytes("$t\estragado.7z", $c2)
& "$t\test_7z.exe" falha "$t\estragado.7z" "$t\saida-estragado" 'corrompido'; if ($LASTEXITCODE -ne 0) { throw 'estragado' }
[IO.File]::WriteAllBytes("$t\lixo.7z", (Bytes 5000 0))
& "$t\test_7z.exe" falha "$t\lixo.7z" "$t\saida-lixo" 'um arquivo .7z'; if ($LASTEXITCODE -ne 0) { throw 'lixo' }
# cancelar no meio: para e não deixa arquivo pela metade com o nome final
& "$t\test_7z.exe" cancela "$t\padrao.7z" "$t\saida-cancela"; if ($LASTEXITCODE -ne 0) { throw 'cancela' }
if (Get-ChildItem -Recurse -File "$t\saida-cancela" -Filter '*.part') { throw 'cancelar deixou .part para trás' }
Write-Host 'test_7z: ok'
