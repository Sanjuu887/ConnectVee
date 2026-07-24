@echo off
REM Inclusive Meeting - Quick Start Script for Windows
REM This script will install dependencies for both frontend and backend

echo.
echo 🚀 Starting Inclusive Meeting Setup...
echo.

REM Check if npm is installed
where npm >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo ❌ npm is not installed. Please install Node.js and npm first.
    pause
    exit /b 1
)

echo 📦 Installing backend dependencies...
cd server
call npm install
if %ERRORLEVEL% NEQ 0 (
    echo ❌ Failed to install backend dependencies
    pause
    exit /b 1
)
echo ✓ Backend dependencies installed
echo.

echo 📦 Installing frontend dependencies...
cd ..\frontend
call npm install
if %ERRORLEVEL% NEQ 0 (
    echo ❌ Failed to install frontend dependencies
    pause
    exit /b 1
)
echo ✓ Frontend dependencies installed
echo.

echo 🎉 Setup complete!
echo.
echo To start the application:
echo   1. Terminal 1 (Backend): cd server ^&^& npm start
echo   2. Terminal 2 (Frontend): cd frontend ^&^& npm run dev
echo.
echo Then open: http://localhost:5173
echo.
pause
