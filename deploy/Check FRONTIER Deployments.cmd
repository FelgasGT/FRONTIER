@echo off
schtasks.exe /Run /TN "FRONTIER Git Deploy"
if errorlevel 1 (
  echo Could not start the FRONTIER deployment check.
  pause
  exit /b 1
)
