@echo off
setlocal EnableExtensions
title Kestrel launcher
cd /d "%~dp0"

set "PORT=3000"
set "URL=http://localhost:%PORT%"

where node >nul 2>&1 || (echo Node.js is not on PATH. Install Node 20+ and retry. & pause & exit /b 1)
if not exist node_modules (
  echo node_modules missing, installing dependencies...
  call npm install || (pause & exit /b 1)
)

:menu
cls
echo  ============ Kestrel dev launcher ============
echo   %CD%
echo.
echo   1  Dev server (hot reload)        -^> %URL%/app
echo   2  Typecheck (tsc --noEmit)
echo   3  Production build
echo   4  Clean rebuild (wipe .next, then build)
echo   5  Build + run production server  -^> %URL%/app
echo   6  Run production server (last build)
echo   7  Deploy to live server (WSL + SSH)
echo   8  Full check: typecheck + clean build
echo   9  Free port %PORT% (kill stuck server)
echo   R  Reinstall dependencies (npm ci)
echo   O  Open %URL%/app in browser
echo   S  Start local SearXNG (Docker, 127.0.0.1:8080)
echo   D  Deploy dry-run ^& server audit (WSL + SSH)
echo   C  Clean up server leftovers (WSL + SSH)
echo   Q  Quit
echo.
choice /c 123456789ROSDCQ /n /m "Select: "
set "SEL=%ERRORLEVEL%"
if "%SEL%"=="1"  goto dev
if "%SEL%"=="2"  goto typecheck
if "%SEL%"=="3"  goto build
if "%SEL%"=="4"  goto cleanbuild
if "%SEL%"=="5"  goto buildstart
if "%SEL%"=="6"  goto start
if "%SEL%"=="7"  goto deploy
if "%SEL%"=="8"  goto fullcheck
if "%SEL%"=="9"  goto freeport
if "%SEL%"=="10" goto reinstall
if "%SEL%"=="11" goto open
if "%SEL%"=="12" goto searxng
if "%SEL%"=="13" goto deploydry
if "%SEL%"=="14" goto servercleanup
goto :eof

:dev
call :ensure_port_free || goto menu
rem Separate window so the menu stays usable (typecheck, build) while dev runs.
start "Kestrel dev :%PORT%" cmd /k "npm run dev -- -p %PORT%"
call :open_when_ready
goto menu

:typecheck
call npm run typecheck && echo. && echo Typecheck OK.
pause
goto menu

:build
call :ensure_port_free || goto menu
call npm run build && echo. && echo Build OK.
pause
goto menu

:cleanbuild
call :ensure_port_free || goto menu
call :wipe_next
call npm run build && echo. && echo Clean build OK.
pause
goto menu

:buildstart
call :ensure_port_free || goto menu
call npm run build || (pause & goto menu)
goto start_now

:start
call :ensure_port_free || goto menu
:start_now
if not exist ".next\BUILD_ID" (echo No production build found. Run option 3 first. & pause & goto menu)
start "Kestrel prod :%PORT%" cmd /k "npm run start -- -p %PORT%"
call :open_when_ready
goto menu

:deploy
call :check_deploy_prereqs || goto menu
rem Fast local gate (Docker on the server runs the full production build before touching live containers).
call npm run typecheck || (echo. & echo Typecheck FAILED. Nothing was deployed. & pause & goto menu)
setlocal EnableDelayedExpansion
echo.
echo Deploying !CD!
echo        to !DEPLOY_TARGET!:!DEPLOY_REMOTE!
endlocal
echo You will be asked for your SSH key passphrase, then the server's sudo password.
choice /c YN /m "Deploy to LIVE now"
if not "%ERRORLEVEL%"=="1" goto menu
rem tr strips CRLF in case Git checked the script out with Windows line endings;
rem process substitution keeps the terminal on stdin for the passphrase and sudo prompts.
wsl --cd "%CD%" --exec bash -c "bash <(tr -d '\r' < scripts/deploy.sh)"
if errorlevel 1 (echo. & echo Deploy FAILED. See the output above.) else (echo. & echo Deploy OK.)
pause
goto menu

:deploydry
call :check_deploy_prereqs || goto menu
setlocal EnableDelayedExpansion
echo.
echo Dry-run target: !DEPLOY_TARGET!:!DEPLOY_REMOTE!
endlocal
wsl --cd "%CD%" --exec bash -c "bash <(tr -d '\r' < scripts/deploy.sh) --dry-run"
if errorlevel 1 (echo. & echo Dry-run FAILED. See the output above.) else (echo. & echo Dry-run OK.)
pause
goto menu

:servercleanup
call :check_deploy_prereqs || goto menu
setlocal EnableDelayedExpansion
echo.
echo Server cleanup target: !DEPLOY_TARGET!:!DEPLOY_REMOTE!
endlocal
echo Removes dev-only leftovers automatically and prompts before removing .git, data, logs, or deprecated .env.production keys.
choice /c YN /m "Run server cleanup now"
if not "%ERRORLEVEL%"=="1" goto menu
wsl --cd "%CD%" --exec bash -c "bash <(tr -d '\r' < scripts/deploy.sh) --cleanup"
if errorlevel 1 (echo. & echo Cleanup FAILED. See the output above.) else (echo. & echo Cleanup OK.)
pause
goto menu

:fullcheck
call :ensure_port_free || goto menu
call npm run typecheck || (echo. & echo Typecheck FAILED. & pause & goto menu)
call :wipe_next
call npm run build || (echo. & echo Build FAILED. & pause & goto menu)
echo.
echo Typecheck + clean build OK.
pause
goto menu

:freeport
call :kill_port
pause
goto menu

:reinstall
call npm ci
pause
goto menu

:open
start "" "%URL%/app"
goto menu

:searxng
where docker >nul 2>&1 || (
  echo Docker is not installed or not on PATH.
  echo Install Docker Desktop: https://docs.docker.com/desktop/setup/install/windows-install/
  echo   or run: winget install Docker.DockerDesktop
  echo Start Docker Desktop, then pick S again.
  pause
  goto menu
)
docker info >nul 2>&1 || call :start_docker_desktop || (pause & goto menu)
call docker compose -f docker-compose.searxng.yml up -d || (echo Is Docker Desktop running? & pause & goto menu)
rem Restart so edits to searxng\settings.yml (mounted read-write) take effect.
call docker compose -f docker-compose.searxng.yml restart searxng
echo Waiting for SearXNG on http://127.0.0.1:8080 ...
powershell -NoProfile -Command "for($i=0;$i -lt 60;$i++){ try { Invoke-WebRequest 'http://127.0.0.1:8080/search?q=test&format=json' -UseBasicParsing -TimeoutSec 3 | Out-Null; Write-Host 'SearXNG is up.'; exit 0 } catch { Start-Sleep 1 } }; Write-Host 'SearXNG did not answer within 60s. Check: docker logs darksearch-searxng'"
set "SXURL="
for /f "tokens=1,* delims==" %%a in ('findstr /b /c:"SEARXNG_URL=" .env.local 2^>nul') do set "SXURL=%%b"
if /i not "%SXURL%"=="http://127.0.0.1:8080" (
  echo.
  echo .env.local has SEARXNG_URL=%SXURL%
  echo Set it to SEARXNG_URL=http://127.0.0.1:8080 and restart the dev server.
)
pause
goto menu

rem ---------- helpers ----------

:check_deploy_prereqs
where wsl >nul 2>&1 || (echo WSL is not installed. Run: wsl --install & pause & exit /b 1)
if not exist "scripts\deploy.sh" (
  echo scripts\deploy.sh is missing.
  pause
  exit /b 1
)
if not exist ".env.deploy.local" (
  echo .env.deploy.local is missing. Create it with:
  echo   KESTREL_SSH=user@server-ip
  echo   KESTREL_REMOTE=/var/www/app
  pause
  exit /b 1
)
set "DEPLOY_TARGET="
set "DEPLOY_REMOTE="
for /f "tokens=1,* delims==" %%a in ('findstr /b /c:"KESTREL_SSH=" .env.deploy.local') do set "DEPLOY_TARGET=%%b"
for /f "tokens=1,* delims==" %%a in ('findstr /b /c:"KESTREL_REMOTE=" .env.deploy.local') do set "DEPLOY_REMOTE=%%b"
exit /b 0

:start_docker_desktop
rem Docker Desktop installs per-user or machine-wide; the engine only runs while the app does.
set "DDEXE="
if exist "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe" set "DDEXE=%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe"
if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" set "DDEXE=%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
if not defined DDEXE (echo Docker Desktop not found. Install it, then pick S again. & exit /b 1)
echo Starting Docker Desktop (first start can take a couple of minutes; accept any prompts it shows) ...
start "" "%DDEXE%"
powershell -NoProfile -Command "for($i=0;$i -lt 180;$i++){ docker info *> $null; if($LASTEXITCODE -eq 0){ Write-Host 'Docker engine is running.'; exit 0 }; Start-Sleep 1 }; Write-Host 'Docker engine did not start within 3 minutes. Open Docker Desktop and check for errors.'; exit 1"
exit /b %ERRORLEVEL%

:wipe_next
if exist .next (echo Removing .next ... & rmdir /s /q .next)
if exist tsconfig.tsbuildinfo del /q tsconfig.tsbuildinfo
exit /b 0

:port_pid
set "PID="
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":%PORT% .*LISTENING"') do set "PID=%%p"
exit /b 0

:ensure_port_free
rem dev and build share .next; a running server on the port would also block or corrupt it.
call :port_pid
if not defined PID exit /b 0
echo Port %PORT% is in use by PID %PID%.
choice /c YN /m "Kill it and continue"
if not "%ERRORLEVEL%"=="1" exit /b 1
call :kill_port
exit /b 0

:kill_port
call :port_pid
if not defined PID (echo Nothing listening on port %PORT%. & exit /b 0)
taskkill /PID %PID% /T /F
exit /b 0

:open_when_ready
echo Waiting for %URL% ...
powershell -NoProfile -Command "$u='%URL%'; for($i=0;$i -lt 90;$i++){ try { Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 2 | Out-Null; Start-Process ($u + '/app'); exit 0 } catch { if($_.Exception.Response){ Start-Process ($u + '/app'); exit 0 }; Start-Sleep 1 } }; Write-Host 'Server did not answer within 90s; check its window.'"
exit /b 0
