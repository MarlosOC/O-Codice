@echo off
REM Abre o Códice da Campanha (a sala 3D) pelo código-fonte, sem janela de console.
REM O uso do dia a dia é o .exe (dist\Códex.exe).
REM Usa os mesmos dados de sempre (%APPDATA%\CodiceDaCampanha).
cd /d "%~dp0"
start "" ".venv\Scripts\pythonw.exe" main.py
