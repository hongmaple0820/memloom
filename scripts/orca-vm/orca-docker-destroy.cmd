@echo off
setlocal
bash "%~dp0orca-docker-destroy.sh" %*
exit /b %ERRORLEVEL%
