SETLOCAL EnableDelayedExpansion

Rem Package information
set PKG_TITLE="Lume Games"
set PKG_VERSION="02.45"
Rem Versao mestre (VERSION do param.sfo): fica fixa para os PKG de atualizacao (patch) instalarem por cima
set PKG_MASTER_VERSION="02.30"
set PKG_ASSETS="assets"
set PKG_TITLE_ID="LUME00003"
set PKG_CONTENT_ID="IV0000-LUME00003_00-LUMERETRO0000000"

Rem Libraries to link in
set libraries=-lc -lkernel -lc++ -lSceUserService -lSceVideoOut -lSceAudioOut -lScePad -lSceSysmodule -lSceNet -lSceSsl -lSceHttp -lSceBgft -lSceAppInstUtil -lSceImeDialog -lSceCommonDialog -lSceLncUtil -lSceSystemService -lSceFreeType -lSDL2 -lSDL2_image ..\vendor\bearssl\lib\libbearssl-ps4.a

set extra_flags=-O2 -march=btver2 -fno-math-errno -fno-exceptions -I"..\vendor\bearssl\inc" -I"..\vendor\cores\include"

Rem Read the script arguments into local vars
set intdir=%1
set targetname=%~2
set outputPath=%3

set outputElf=%intdir%\%targetname%.elf
set outputOelf=%intdir%\%targetname%.oelf

@mkdir %intdir%
@mkdir %outputPath% 2>nul

Rem Remove resultados antigos: se algo falhar, nunca empacotar um eboot.bin velho
del /q %intdir%\*.o "%outputElf%" "%outputOelf%" eboot.bin %outputPath%\eboot.bin 2>nul
set build_failed=0

Rem Emuladores: cada core vira sce_module\lume_<core>.prx, carregado so ao abrir um jogo (cores: tools\retro\build-core.mjs)
node ..\tools\retro\build-prx.mjs || set build_failed=1
Rem Cave Story (freeware, vem com o core NXEngine) num arquivo so: assets\misc\cavestory.pak
node ..\tools\retro\pack-cavestory.mjs || set build_failed=1

Rem Lista ROM padrão do Internet Archive (URLs diretas, somente fontes autorizadas)
node ..\tools\retro\generate-archive-rom-list.mjs || set build_failed=1

Rem Compile object files for all the source files
for %%f in (*.c) do (
    clang --target=x86_64-pc-freebsd12-elf -fPIC -funwind-tables -I"%OO_PS4_TOOLCHAIN%\\include" -I"%OO_PS4_TOOLCHAIN%\\include\\c++\\v1" %extra_flags% -c -o %intdir%\%%~nf.o %%~nf.c || set build_failed=1
)

for %%f in (*.cpp) do (
    clang++ --target=x86_64-pc-freebsd12-elf -fPIC -funwind-tables -I"%OO_PS4_TOOLCHAIN%\\include" -I"%OO_PS4_TOOLCHAIN%\\include\\c++\\v1" %extra_flags% -c -o %intdir%\%%~nf.o %%~nf.cpp || set build_failed=1
)

for %%f in (..\_common\*.c) do (
    clang --target=x86_64-pc-freebsd12-elf -fPIC -funwind-tables -I"%OO_PS4_TOOLCHAIN%\\include" -I"%OO_PS4_TOOLCHAIN%\\include\\c++\\v1" %extra_flags% -c -o %intdir%\%%~nf.o ..\_common\%%~nf.c || set build_failed=1
)

for %%f in (..\_common\*.cpp) do (
    clang++ --target=x86_64-pc-freebsd12-elf -fPIC -funwind-tables -I"%OO_PS4_TOOLCHAIN%\\include" -I"%OO_PS4_TOOLCHAIN%\\include\\c++\\v1" %extra_flags% -c -o %intdir%\%%~nf.o ..\_common\%%~nf.cpp || set build_failed=1
)

Rem Backend BitTorrent nativo (MIT, OpenOrbis): compila com excecoes porque
Rem o parser/session reportam erros como std::runtime_error. Ele e separado
Rem do downloader HTTP para preservar o fluxo de PKG existente.
for %%f in (..\torrent\src\*.cpp) do (
    if /I not "%%~nxf"=="shim.cpp" clang++ --target=x86_64-pc-freebsd12-elf -fPIC -funwind-tables -I"%OO_PS4_TOOLCHAIN%\\include" -I"%OO_PS4_TOOLCHAIN%\\include\\c++\\v1" -I"..\\torrent\\include" %extra_flags% -fexceptions -c -o %intdir%\torrent_%%~nf.o ..\torrent\src\%%~nf.cpp || set build_failed=1
)

if "%build_failed%"=="1" (
    echo ERRO: falha ao compilar. PKG NAO foi gerado.
    exit /b 1
)

Rem Get a list of object files for linking
set obj_files=
for %%f in (%1\\*.o) do set obj_files=!obj_files! .\%%f

Rem Link the input ELF
ld.lld -m elf_x86_64 -pie --script "%OO_PS4_TOOLCHAIN%\link.x" --eh-frame-hdr -o "%outputElf%" "-L%OO_PS4_TOOLCHAIN%\\lib" %libraries% --verbose "%OO_PS4_TOOLCHAIN%\lib\crt1.o" %obj_files%
if errorlevel 1 (
    echo ERRO: falha ao ligar o ELF. PKG NAO foi gerado.
    exit /b 1
)

Rem Create the eboot
%OO_PS4_TOOLCHAIN%\bin\windows\create-fself.exe -in "%outputElf%" --out "%outputOelf%" --eboot "eboot.bin" --paid 0x3800000000000011
if not exist "eboot.bin" (
    echo ERRO: create-fself nao gerou o eboot.bin. PKG NAO foi gerado.
    exit /b 1
)

Rem Eboot cleanup
copy /y "eboot.bin" "%outputPath%\eboot.bin" >nul
if not exist "%outputPath%\eboot.bin" (
    echo ERRO: eboot novo nao foi salvo na pasta de saida. PKG NAO foi gerado.
    exit /b 1
)
Rem O GP4 e criado depois de voltar para a pasta raiz; copie tambem o eboot
Rem novo para a raiz para nunca reutilizar um binario antigo.
copy /y "eboot.bin" ..\eboot.bin >nul
if not exist "..\eboot.bin" (
    echo ERRO: eboot novo nao foi copiado para a raiz do projeto. PKG NAO foi gerado.
    exit /b 1
)
fc /b "eboot.bin" "%outputPath%\eboot.bin" >nul
if errorlevel 1 (
    echo ERRO: eboot da saida diverge do eboot recem-gerado. PKG NAO foi gerado.
    exit /b 1
)
fc /b "eboot.bin" "..\eboot.bin" >nul
if errorlevel 1 (
    echo ERRO: eboot da raiz diverge do eboot recem-gerado. PKG NAO foi gerado.
    exit /b 1
)
del "eboot.bin"

Rem Create param.sfo
cd ..
%OO_PS4_TOOLCHAIN%\bin\windows\PkgTool.Core.exe sfo_new sce_sys/param.sfo
%OO_PS4_TOOLCHAIN%\bin\windows\PkgTool.Core.exe sfo_setentry sce_sys/param.sfo APP_TYPE --type Integer --maxsize 4 --value 1
%OO_PS4_TOOLCHAIN%\bin\windows\PkgTool.Core.exe sfo_setentry sce_sys/param.sfo APP_VER --type Utf8 --maxsize 8 --value %PKG_VERSION%
%OO_PS4_TOOLCHAIN%\bin\windows\PkgTool.Core.exe sfo_setentry sce_sys/param.sfo ATTRIBUTE --type Integer --maxsize 4 --value 0
%OO_PS4_TOOLCHAIN%\bin\windows\PkgTool.Core.exe sfo_setentry sce_sys/param.sfo CATEGORY --type Utf8 --maxsize 4 --value "gd"
%OO_PS4_TOOLCHAIN%\bin\windows\PkgTool.Core.exe sfo_setentry sce_sys/param.sfo CONTENT_ID --type Utf8 --maxsize 48 --value %PKG_CONTENT_ID%
%OO_PS4_TOOLCHAIN%\bin\windows\PkgTool.Core.exe sfo_setentry sce_sys/param.sfo DOWNLOAD_DATA_SIZE --type Integer --maxsize 4 --value 0
%OO_PS4_TOOLCHAIN%\bin\windows\PkgTool.Core.exe sfo_setentry sce_sys/param.sfo SYSTEM_VER --type Integer --maxsize 4 --value 0
%OO_PS4_TOOLCHAIN%\bin\windows\PkgTool.Core.exe sfo_setentry sce_sys/param.sfo TITLE --type Utf8 --maxsize 128 --value %PKG_TITLE%
%OO_PS4_TOOLCHAIN%\bin\windows\PkgTool.Core.exe sfo_setentry sce_sys/param.sfo TITLE_ID --type Utf8 --maxsize 12 --value %PKG_TITLE_ID%
%OO_PS4_TOOLCHAIN%\bin\windows\PkgTool.Core.exe sfo_setentry sce_sys/param.sfo VERSION --type Utf8 --maxsize 8 --value %PKG_MASTER_VERSION%

Rem Get a list of assets for packaging
set module_files=
for %%f in (sce_module\\*) do set module_files=!module_files! sce_module/%%~nxf

set asset_audio_files=
for %%f in (assets\\audio\\*) do set asset_audio_files=!asset_audio_files! assets/audio/%%~nxf

set asset_fonts_files=
for %%f in (assets\\fonts\\*) do set asset_fonts_files=!asset_fonts_files! assets/fonts/%%~nxf

set asset_images_files=
for %%f in (assets\\images\\*) do set asset_images_files=!asset_images_files! assets/images/%%~nxf

set asset_misc_files=
if /I "%LUME_CLEAN_BUILD%"=="1" (
    Rem Build de manutenção: não empacotar jogos, ROMs, DLCs ou listas antigas.
    if exist assets\\misc\\homebrew.json set asset_misc_files=!asset_misc_files! assets/misc/homebrew.json
    if exist assets\\misc\\emulators.json set asset_misc_files=!asset_misc_files! assets/misc/emulators.json
) else (
    for %%f in (assets\\misc\\*) do set asset_misc_files=!asset_misc_files! assets/misc/%%~nxf
)

Rem Base de dados dos jogos/ROMs (omitida na build limpa)
set asset_retro_files=
if /I not "%LUME_CLEAN_BUILD%"=="1" for %%f in (assets\\retrodb\\*) do set asset_retro_files=!asset_retro_files! assets/retrodb/%%~nxf

set asset_videos_files=
for %%f in (assets\\videos\\*) do set asset_videos_files=!asset_videos_files! assets/videos/%%~nxf

Rem Fotos dos consoles (aba Emuladores) + CREDITOS.txt: geradas por tools\retro\pack-consoles.js
set asset_consoles_files=
for %%f in (assets\\consoles\\*) do set asset_consoles_files=!asset_consoles_files! assets/consoles/%%~nxf

Rem Create gp4
%OO_PS4_TOOLCHAIN%\bin\windows\create-gp4.exe -out pkg.gp4 --content-id=%PKG_CONTENT_ID% --files "eboot.bin sce_sys/about/right.sprx sce_sys/param.sfo sce_sys/icon0.png %module_files% %asset_audio_files% %asset_fonts_files% %asset_images_files% %asset_misc_files% %asset_retro_files% %asset_videos_files% %asset_consoles_files%"

node tools\retro\fix-gp4.mjs pkg.gp4

Rem Create pkg (o PkgTool pode "quebrar" com codigo de saida negativo, que o errorlevel nao pega:
Rem por isso o resultado e conferido pela existencia do arquivo)
set pkg_file=%PKG_CONTENT_ID:"=%.pkg
del /q "%pkg_file%" 2>nul
%OO_PS4_TOOLCHAIN%\bin\windows\PkgTool.Core.exe pkg_build pkg.gp4 .
if not exist "%pkg_file%" (
    echo ERRO: pkg_build falhou. PKG NAO foi gerado.
    exit /b 1
)
echo OK: PKG gerado: %pkg_file%
node tools\retro\write-update-manifest.mjs "%pkg_file%"
