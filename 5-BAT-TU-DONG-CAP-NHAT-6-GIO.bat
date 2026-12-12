@echo off
chcp 65001 >nul
title DTCL Stats - Bat tu dong cap nhat
cd /d "%~dp0"
set "TASKBAT=%~dp0tools\tu-dong-cap-nhat.bat"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$a = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument ('/c \"' + $env:TASKBAT + '\"');" ^
  "$t = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddHours(1) -RepetitionInterval (New-TimeSpan -Hours 6);" ^
  "$s = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 5) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries;" ^
  "Register-ScheduledTask -TaskName 'DTCL Stats cap nhat' -Action $a -Trigger $t -Settings $s -Force | Out-Null"
if errorlevel 1 (echo Khong tao duoc lich. & pause & exit /b 1)
echo.
echo Da bat: cu 6 gio may tu lay so lieu moi tu Riot va day len Cloudflare.
echo - May dang ngu se tu thuc day de chay; may tat thi lan bo lo se chay ngay khi bat lai.
echo - Nhat ky: tu-dong-log.txt.   Tat: chay tools\tat-tu-dong.bat
pause

