@echo off
chcp 65001 >nul
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
  echo Python nao encontrado. Instale o Python 3 em python.org e marque "Add python.exe to PATH".
  pause
  exit /b
)
python servidor.py
pause
