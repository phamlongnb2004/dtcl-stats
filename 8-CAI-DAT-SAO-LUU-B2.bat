@echo off
chcp 65001 >nul
title MetaCoVN - Cai dat sao luu Backblaze B2
cd /d "%~dp0"
where node >nul 2>nul || (echo Can cai Node.js tai https://nodejs.org roi chay lai. & pause & exit /b 1)
start "" https://secure.backblaze.com/b2_buckets.htm
node scripts\setup-b2.mjs && node scripts\backup.js
echo.
echo Tu gio moi lan cap nhat (3, 3B, lich 6 gio) deu tu sao luu len B2.
echo Khoi phuc khi doi may / hong o: chay  node scripts\restore.js
pause
