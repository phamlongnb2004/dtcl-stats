@echo off
chcp 65001 >nul
title DTCL Stats - Day len Cloudflare
cd /d "%~dp0"
where npx >nul 2>nul || (echo Can cai Node.js tai https://nodejs.org roi chay lai. & pause & exit /b 1)
call npx -y -p node@22 node scripts\cloudflare.mjs deploy
echo.
pause
