@echo off
setlocal
if exist "C:\Dev\.venvs\personal-ai-workbench\Scripts\pythonw.exe" (
  start "" "C:\Dev\.venvs\personal-ai-workbench\Scripts\pythonw.exe" "%~dp0folio_links.py"
  exit /b
)
where pyw.exe >nul 2>nul
if not errorlevel 1 (
  start "" pyw.exe -3 "%~dp0folio_links.py"
  exit /b
)
echo This tool requires Python 3 with Tk.
pause
