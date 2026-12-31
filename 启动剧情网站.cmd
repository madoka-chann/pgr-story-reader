@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "URL=http://127.0.0.1:8788/"
curl.exe -fs --noproxy "*" --max-time 3 -o NUL "%URL%api/v1/health"
if not errorlevel 1 (
    start "" "%URL%"
    exit /b 0
)
if not exist "node_modules\.bin\tsc.cmd" (
    echo Please run npm ci in the project folder first.
    pause
    exit /b 1
)
echo Starting at %URL%
echo Keep this window open. Press Ctrl+C to stop.
start "" /b node -e "const url=process.env.URL;const deadline=Date.now()+90000;async function check(){try{const r=await fetch(url+'api/v1/health',{signal:AbortSignal.timeout(3000)});if(r.ok){await r.body?.cancel();require('child_process').exec('start '+url);return}}catch{}if(Date.now()<deadline)setTimeout(check,1000)}check()"
call npm.cmd run dev
if errorlevel 1 pause
