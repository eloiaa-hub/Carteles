@echo off
rem Prepara las fuentes de esta carpeta para el editor de carteles.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0actualizar-fuentes.ps1"
echo.
pause
