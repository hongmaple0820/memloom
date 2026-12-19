@echo off
setlocal
bash "%~dp0orca-docker-resume.sh" %*
exit /b %ERRORLEVEL%
