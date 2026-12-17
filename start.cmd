@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "PYTHONUTF8=1"
if not exist ".venv\Scripts\python.exe" (
  if defined FOLIO_PYTHON (
    "%FOLIO_PYTHON%" -m venv .venv || goto failed
  ) else (
    py -3.13 -m venv .venv || py -V:Astral/CPython3.13 -m venv .venv || python -m venv .venv || goto failed
  )
)
.venv\Scripts\python.exe backend\bootstrap.py || goto failed
.venv\Scripts\python.exe backend\launch.py || goto failed
exit /b 0

:failed
echo Folio could not start. See the error above.
if not "%OPEN_BROWSER%"=="0" pause
exit /b 1
