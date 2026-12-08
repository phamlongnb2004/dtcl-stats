@echo off
chcp 65001 >nul
title DTCL Stats - Bat tu dong cap nhat
cd /d "%~dp0"
schtasks /Create /F /SC HOURLY /MO 6 /TN "DTCL Stats cap nhat" /TR "\"%~dp0tools\tu-dong-cap-nhat.bat\""
if errorlevel 1 (echo Khong tao duoc lich. & pause & exit /b 1)
echo.
echo Da bat: cu 6 gio may se tu lay so lieu moi va day len Cloudflare (khi may dang bat).
echo Nhat ky: tu-dong-log.txt.  Tat: chay tools\tat-tu-dong.bat
pause
