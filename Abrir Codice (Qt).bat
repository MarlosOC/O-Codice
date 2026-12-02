@echo off
REM Abre a versão nova (Qt) do Códice da Campanha, sem janela de console.
REM Provisório: na Fase 6 da migração isto vira um .exe único.
REM Usa os mesmos dados de sempre (%APPDATA%\CodiceDaCampanha).
cd /d "%~dp0"
start "" ".venv\Scripts\pythonw.exe" main.py
