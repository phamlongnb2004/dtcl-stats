@echo off
chcp 65001 >nul
title DTCL Stats - Dua code len GitHub
cd /d "%~dp0"
where git >nul 2>nul || (echo Can cai Git tai https://git-scm.com roi chay lai. & pause & exit /b 1)
if exist .git goto push
git init -b main
echo.
echo Tao repo moi tren GitHub (ten goi y: dtcl-stats). De Public de GitHub Actions chay mien phi khong gioi han.
echo KHONG tick "Add a README".
start "" https://github.com/new
set /p REPO=Dan link repo (vd https://github.com/phamlongnb2004/dtcl-stats.git): 
git remote add origin %REPO%
:push
git add -A
git commit -m "Cap nhat DTCL Stats"
git push -u origin main
echo.
echo Xong. Nho them 3 secret trong repo: Settings - Secrets and variables - Actions (xem README).
pause
