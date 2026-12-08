@echo off
chcp 65001 >nul
title DTCL Stats - Lay so lieu that tu Riot API
cd /d "%~dp0"
where node >nul 2>nul || (echo Can cai Node.js tai https://nodejs.org roi chay lai. & pause & exit /b 1)
call npm run update
echo.
pause
