@echo off
chcp 65001 >nul
title MetaCoVN - Tinh thong ke tu cac tran da luu
cd /d "%~dp0"
where node >nul 2>nul || (echo Can cai Node.js tai https://nodejs.org roi chay lai. & pause & exit /b 1)
echo Chi tinh lai thong ke tu cac tran da tai (khong goi Riot API).
node scripts\static.js && node scripts\aggregate.js && node scripts\content.js && node scripts\backup.js && node scripts\trigger-deploy.js
echo.
echo Xong. Bam 4-DAY-LEN-CLOUDFLARE.bat de dua len.
pause
