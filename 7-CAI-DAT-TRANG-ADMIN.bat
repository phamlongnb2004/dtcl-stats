@echo off
chcp 65001 >nul
title DTCL Stats - Cai dat trang admin
cd /d "%~dp0"
where npx >nul 2>nul || (echo Can cai Node.js tai https://nodejs.org roi chay lai. & pause & exit /b 1)
rem Tao kho luu KV, day web len va dat mat khau admin (chay lai de doi mat khau)
call npx -y -p node@22 node scripts\setup-admin.mjs
echo.
pause
