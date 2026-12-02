@echo off
REM Gera o executavel do Codice da Campanha: dist\CodiceDaCampanha.exe (arquivo unico).
REM Rode este arquivo no Windows, na pasta do projeto. Precisa do Python 3.12 instalado
REM (o moderngl ainda nao tem pacote pronto para o Python 3.14).

cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo Criando o ambiente Python 3.12 em .venv ...
    py -3.12 -m venv .venv
    if errorlevel 1 (
        echo.
        echo Nao achei o Python 3.12. Instale-o em python.org e rode este arquivo de novo.
        pause
        exit /b 1
    )
)

echo Instalando/atualizando as dependencias...
".venv\Scripts\python.exe" -m pip install --upgrade pip >nul
".venv\Scripts\python.exe" -m pip install -r requirements-dev.txt
if errorlevel 1 goto erro

echo.
echo Rodando os testes...
".venv\Scripts\python.exe" -m pytest -q
if errorlevel 1 (
    echo.
    echo Algum teste falhou: o executavel NAO foi gerado.
    pause
    exit /b 1
)

echo.
echo Gerando o executavel...
".venv\Scripts\python.exe" -m PyInstaller --noconfirm --clean --distpath dist --workpath build empacotamento\codice.spec
if errorlevel 1 goto erro

echo.
echo Pronto! O executavel esta em dist\CodiceDaCampanha.exe
pause
exit /b 0

:erro
echo.
echo Algo deu errado (veja as mensagens acima).
pause
exit /b 1
