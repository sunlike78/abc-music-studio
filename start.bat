@echo off
title ABC Music Studio
cd /d "%~dp0"
echo Freeing port 5173...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":5173 " ^| findstr "LISTENING"') do taskkill /f /pid %%a 2>nul
timeout /t 1 /nobreak >nul
echo Starting ABC Music Studio...
start "" "http://localhost:5173"
npm run dev
pause
