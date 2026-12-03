@echo off
rem Compila o lume-rp-host.exe (Remote Play dentro do Lume) com o csc.exe do .NET Framework 4 que vem no Windows.
set CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" (echo csc.exe nao encontrado & exit /b 1)
if not exist "%~dp0..\..\vendor\remote-play" mkdir "%~dp0..\..\vendor\remote-play"
"%CSC%" /nologo /optimize+ /platform:x64 /target:exe /out:"%~dp0..\..\vendor\remote-play\lume-rp-host.exe" "%~dp0LumeRpHost.cs"
