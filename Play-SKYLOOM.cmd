@echo off
setlocal
cd /d "%~dp0"
if not exist ".tmp" mkdir ".tmp"
set "TEMP=%CD%\.tmp"
set "TMP=%TEMP%"
set "npm_config_cache=%TEMP%\npm"
set "npm_config_userconfig=%TEMP%\empty.npmrc"
set "npm_config_globalconfig=%TEMP%\global.npmrc"
set "PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1"
if not exist "node_modules\.bin\vite.cmd" (
  call npm.cmd ci --no-audit --no-fund
  if errorlevel 1 goto failed
)
call npm.cmd run build
if errorlevel 1 goto failed
if /i "%~1"=="--check" (
  node tools\launch.mjs --check
) else (
  node tools\launch.mjs
)
if errorlevel 1 goto failed
exit /b 0

:failed
echo Could not start SKYLOOM. Check Node.js 24, npm and localhost availability.
if /i not "%~1"=="--check" pause
exit /b 1
