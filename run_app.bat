@echo off
setlocal
cd /d "%~dp0"
title VideoCraft Studio
py -3.12 -c "import sys" >nul 2>nul
if not errorlevel 1 (
    py -3.12 setup_desktop.py %*
    goto finished
)
where python.exe >nul 2>nul
if errorlevel 1 (
    echo Install Python 3.12 x64, then reopen this launcher.
    set "RESULT=1"
    goto report
)
python setup_desktop.py %*
:finished
set "RESULT=%ERRORLEVEL%"
:report
if not "%RESULT%"=="0" pause
exit /b %RESULT%
