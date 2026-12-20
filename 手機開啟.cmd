@echo off
setlocal
node "%~dp0source\phone.cjs"
if errorlevel 1 pause
endlocal
