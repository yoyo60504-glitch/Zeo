@echo off
rem Uses the C# compiler built into Windows (.NET Framework 4.x). Nothing to install.
cd /d "%~dp0"
set CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" set CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe
"%CSC%" /nologo /codepage:65001 /target:winexe /platform:anycpu /optimize+ /win32icon:src\podium.ico /out:PPTRemote.exe /r:System.dll,System.Core.dll,System.Drawing.dll,System.Windows.Forms.dll,System.Web.Extensions.dll,Microsoft.CSharp.dll src\*.cs
if errorlevel 1 (echo BUILD FAILED) else (echo OK: PPTRemote.exe)
pause
