@echo off
chcp 65001 >nul
title DTCL Stats - Dat Riot API key
cd /d "%~dp0"
where node >nul 2>nul || (echo Can cai Node.js tai https://nodejs.org roi chay lai. & pause & exit /b 1)
start "" https://developer.riotgames.com
node scripts\setkey.mjs
echo.
pause
