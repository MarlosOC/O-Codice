@echo off
REM Gera o executavel do Codice da Campanha: dist\CodiceDaCampanha.exe (arquivo unico).
REM Rode este arquivo no Windows, na pasta do projeto. Precisa do Python 3.12 instalado
REM (o moderngl da Teia antiga, usado nos testes de legacy\, ainda nao tem pacote para o 3.14)
REM e do Node.js (gera a sala 3D, a interface do app, em assets\sala).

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
echo Gerando a sala 3D (prototipos\sala-3d)...
where npm >nul 2>nul
if errorlevel 1 (
    echo.
    echo Nao achei o Node.js ^(npm^). Instale-o em nodejs.org e rode este arquivo de novo.
    pause
    exit /b 1
)
pushd prototipos\sala-3d
call npm ci --no-audit --no-fund
if errorlevel 1 ( popd & goto erro )
call npm test
if errorlevel 1 (
    popd
    echo.
    echo Algum teste da sala falhou: o executavel NAO foi gerado.
    pause
    exit /b 1
)
call npm run build:app
if errorlevel 1 ( popd & goto erro )
popd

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
