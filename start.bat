@echo off
title Small-Cap Trading Platform
cd /d %~dp0

REM Kill any existing processes on ports 9180, 9100, 9558
echo Stopping existing servers...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :9180 ^| findstr LISTENING') do taskkill /F /PID %%a 2>nul
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :9100 ^| findstr LISTENING') do taskkill /F /PID %%a 2>nul
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :9558 ^| findstr LISTENING') do taskkill /F /PID %%a 2>nul
timeout /t 1 >nul

REM Start Backend API on port 9180
echo Starting backend on port 9180...
start "Small-Cap - Backend" cmd /k "cd /d %~dp0\backend && python -m uvicorn app:app --host 0.0.0.0 --port 9180 --reload"

REM Start frontend-v2 (Vite dev server) on port 9100
echo Starting frontend-v2 on port 9100...
start "Small-Cap - Frontend v2" cmd /k "cd /d %~dp0\frontend-v2 && npm run dev"

REM Start frontend legacy on port 9558 (secondary)
start "Small-Cap - Frontend Legacy" /min cmd /c "cd /d %~dp0\frontend && python -m http.server 9558 --bind 0.0.0.0"

REM Wait and open browser
timeout /t 5 >nul
start http://localhost:9100

echo.
echo ========================================
echo    Servers Running!
echo.
echo    Frontend v2 (MAIN): http://localhost:9100
echo    Frontend (legacy):  http://localhost:9558
echo    API:                http://localhost:9180
echo ========================================
