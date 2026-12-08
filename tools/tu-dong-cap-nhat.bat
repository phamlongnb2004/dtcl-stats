@echo off
chcp 65001 >nul
cd /d "%~dp0.."
echo ===== %date% %time% ===== >> tu-dong-log.txt
call node scripts\update.js >> tu-dong-log.txt 2>&1 || exit /b 1
call npx -y -p node@22 node scripts\cloudflare.mjs deploy-auto >> tu-dong-log.txt 2>&1
