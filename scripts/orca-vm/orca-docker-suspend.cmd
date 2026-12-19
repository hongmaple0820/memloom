@echo off
setlocal
bash "%~dp0orca-docker-suspend.sh" %*
exit /b %ERRORLEVEL%
