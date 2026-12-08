@echo off
chcp 65001 >nul
title DTCL Stats - Xem thu du lieu mau
cd /d "%~dp0"
where node >nul 2>nul || (echo Can cai Node.js tai https://nodejs.org roi chay lai. & pause & exit /b 1)
call npm run demo || (pause & exit /b 1)
echo.
echo Mo http://localhost:3000 ... (tat cua so nay de dung)
start "" http://localhost:3000
node server.js
pause
