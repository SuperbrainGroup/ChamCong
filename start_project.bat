@echo off
title Khoi dong Cham Cong Superbrain (Debug)
powershell -ExecutionPolicy Bypass -File "%~dp0start_project.ps1" -Configuration Debug
if %ERRORLEVEL% NEQ 0 (
    echo [!] Co loi xay ra trong qua trinh khoi dong.
    pause
)
