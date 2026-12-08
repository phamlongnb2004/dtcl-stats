@echo off
chcp 65001 >nul
title DTCL Stats - Chay thu tren may
cd /d "%~dp0"
where node >nul 2>nul || (echo Can cai Node.js tai https://nodejs.org roi chay lai. & pause & exit /b 1)
start "" http://localhost:3000
node server.js
pause
