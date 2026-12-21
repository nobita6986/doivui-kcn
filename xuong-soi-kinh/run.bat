@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"

echo ===========================================
echo   XUONG SOI KINH ONLINE - TIKTOK LIVE 3D
echo ===========================================

if not defined KIT_DIR if exist "..\tiktok-live-kit\src\server.js" set "KIT_DIR=..\tiktok-live-kit"
if not defined KIT_DIR (
  echo [LOI] Khong tim thay thu muc tiktok-live-kit o canh repo nay.
  pause
  exit /b 1
)
for %%i in ("%KIT_DIR%") do set "KIT_DIR=%%~fi"

set "KIT_THEMES_DIR=%~dp0themes"
set "KIT_DATA_DIR=%~dp0data"
set "KIT_CONFIG=%~dp0config.json"

where node >nul 2>&1
if errorlevel 1 (
  echo [LOI] Chua cai Node.js 20 tro len: https://nodejs.org/
  pause
  exit /b 1
)

if not exist "%KIT_DIR%\node_modules\ws\package.json" (
  echo Dang cai dat thu vien cho tiktok-live-kit...
  pushd "%KIT_DIR%"
  call pnpm install
  if errorlevel 1 call npm install
  popd
)

powershell -NoProfile -Command "try { $h = Invoke-RestMethod -Uri 'http://127.0.0.1:3939/api/health' -TimeoutSec 2; if ($h.app -eq 'tiktok-live-kit') { exit 0 } } catch {}; exit 1" >nul 2>&1
if not errorlevel 1 (
  echo Server dang chay san o cong 3939. Mo bang dieu khien...
  goto :open
)

echo Dang khoi dong may chu (kit: %KIT_DIR%)...
start "Xuong Soi Kinh - TikTok Live" cmd /k "node "%KIT_DIR%\src\server.js""
for /l %%i in (1,1,20) do (
  powershell -NoProfile -Command "try { Invoke-RestMethod -Uri 'http://127.0.0.1:3939/api/health' -TimeoutSec 1 | Out-Null; exit 0 } catch { exit 1 }" >nul 2>&1
  if not errorlevel 1 goto :open
  ping 127.0.0.1 -n 2 >nul
)
echo [LOI] Server khong len sau 20 giay. Kiem tra cua so "Xuong Soi Kinh - TikTok Live".
pause
exit /b 1

:open
start "" "http://127.0.0.1:3939/"
echo.
echo   Bang dieu khien : http://127.0.0.1:3939/
echo   Overlay OBS 9:16: http://127.0.0.1:3939/overlay?obs=1
echo   Kiem tra vung che: http://127.0.0.1:3939/overlay?safe
echo.
