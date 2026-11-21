@echo off
REM PortfolioLab Web: one double-click starts everything on http://127.0.0.1:8000
cd /d "%~dp0"

echo [1/3] Checking Python packages...
py -m pip install --quiet -r backend\requirements.txt
if errorlevel 1 (
  echo Could not install the Python packages. Is Python installed?
  pause
  exit /b 1
)

if not exist frontend\dist\index.html (
  echo [2/3] Building the web page the first time ^(needs Node.js^)...
  pushd frontend
  call npm install --no-fund --no-audit
  call npm run build
  popd
) else (
  echo [2/3] Web page already built. Delete frontend\dist to rebuild.
)

echo [3/3] Starting PortfolioLab on http://127.0.0.1:8000  ^(close this window to stop^)
start "" http://127.0.0.1:8000
cd backend
py -m uvicorn api:app --host 127.0.0.1 --port 8000
pause
