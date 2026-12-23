@echo off
where node >nul 2>nul
if errorlevel 1 (
  echo AERIS needs Node.js. Type:  winget install OpenJS.NodeJS.LTS
  echo Then open a new window and try again.
  exit /b 1
)
node "%~dp0tools\aeris.mjs" %*
