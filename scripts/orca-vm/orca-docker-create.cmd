@echo off
setlocal
bash "%~dp0orca-docker-create.sh" %*
exit /b %ERRORLEVEL%
