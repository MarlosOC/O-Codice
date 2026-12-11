# -*- mode: python ; coding: utf-8 -*-
# Receita do PyInstaller para o Códice da Campanha (um único .exe, sem console).
# Use pelo build_exe.bat, na raiz do projeto:  .venv\Scripts\python -m PyInstaller empacotamento\codice.spec

import os

RAIZ = os.path.abspath(os.path.join(SPECPATH, ".."))

# Módulos Python que o app não usa (o PyInstaller às vezes os puxa por tabela).
# O Scriptorium (QtWebEngine) precisa do QtNetwork, do QtQml, do QtQuick e do QtQuickWidgets:
# eles ficam. A rede de verdade continua trancada (codice/sala/web.py, TRANCAS_DE_REDE).
EXCLUIR_MODULOS = [
    "tkinter", "unittest", "pydoc", "doctest", "pytest", "PIL",
    "ssl", "_ssl", "_hashlib",   # sem internet nem criptografia: poupa a libcrypto/libssl (~6 MB)
    "PySide6.QtWebEngineQuick",  # a sala usa o QWebEngineView (widgets), não o de QML
    "PySide6.QtSql", "PySide6.QtTest", "PySide6.QtXml", "PySide6.QtDBus", "PySide6.QtConcurrent",
    "PySide6.QtPdf", "PySide6.QtPdfWidgets", "PySide6.QtHelp",
    "PySide6.QtDesigner", "PySide6.QtUiTools", "PySide6.QtSvgWidgets",
]

# Arquivos do Qt que não fazem falta. O app usa QtCore, QtGui, QtWidgets, QtSvg, QtOpenGL,
# QtOpenGLWidgets e, no Scriptorium, o QtWebEngine (com QtNetwork, QtQml, QtQuick e
# QtWebChannel). opengl32sw.dll é um OpenGL por software (~20 MB): sem driver de vídeo com
# OpenGL 3.3, o app já cai na Teia 2D, então ele não é necessário.
EXCLUIR_ARQUIVOS = (
    "opengl32sw.dll", "qt6pdf", "qt6virtualkeyboard",
    "qt6sql", "qt6test", "qt6xml", "qt6dbus", "qt6concurrent",
    "qt6designer", "qt6uitools", "qt6help", "qt6webenginequick",
    # QtWebEngine: as ferramentas de desenvolvedor (~87 MB, nunca abertas) e as versões .debug
    "qtwebengine_devtools_resources",
)
EXCLUIR_PASTAS = (
    "translations",                     # traduções do próprio Qt (os textos do app são nossos)
    "qml",                              # módulos QML: o QWebEngineView não precisa deles
    "plugins/position",                 # geolocalização (a sala nunca pede)
    "plugins/tls", "plugins/networkinformation", "plugins/qmltooling", "plugins/generic",
    "plugins/platforminputcontexts", "plugins/sqldrivers", "plugins/printsupport",
    "plugins/styles",                   # o app usa o estilo Fusion, que já vem no Qt6Widgets
)
# plataformas: só a do Windows (qwindows) é usada
EXCLUIR_PLATAFORMAS = ("qdirect2d", "qminimal", "qoffscreen")


# Do Chromium embutido, só os idiomas pt-BR e en-US (as mensagens internas dele)
IDIOMAS_DO_CHROMIUM = ("pt-br.pak", "en-us.pak")


def manter(destino):
    d = destino.replace("\\", "/").lower()
    nome = os.path.basename(d)
    if "/qtwebengine_locales/" in f"/{d}":
        return nome in IDIOMAS_DO_CHROMIUM
    if ".debug." in nome or nome.endswith(".debug.pak"):
        return False
    if any(nome.startswith(x) for x in EXCLUIR_ARQUIVOS):
        return False
    if any(f"/{p}/" in f"/{d}" for p in EXCLUIR_PASTAS):
        return False
    if "plugins/platforms/" in d and any(x in nome for x in EXCLUIR_PLATAFORMAS):
        return False
    if nome.startswith(("libcrypto", "libssl")):
        return False
    # formatos de imagem: PNG (nativo), SVG, ICO e JPEG (os blocos do Mapa; também abre mapas .jpg)
    if "plugins/imageformats/" in d and not any(x in nome for x in ("qsvg", "qico", "qjpeg")):
        return False
    return True


a = Analysis(
    [os.path.join(RAIZ, "main.py")],
    pathex=[RAIZ],
    binaries=[],
    datas=[(os.path.join(RAIZ, "assets"), "assets")],
    hiddenimports=["glcontext.wgl", "glcontext.empty",    # o moderngl carrega o backend dinamicamente
                   "PySide6.QtWebEngineWidgets", "PySide6.QtWebEngineCore", "PySide6.QtWebChannel",
                   "PySide6.QtQuick"],                    # o Scriptorium os importa dentro de funções
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=EXCLUIR_MODULOS,
    noarchive=False,
    optimize=1,
)
a.binaries = [b for b in a.binaries if manter(b[0])]
a.datas = [d for d in a.datas if manter(d[0])]


def podar_qt(binarios):
    """Tira as DLLs Qt6*.dll de que nada no pacote depende. O QtWebEngine puxa, pelos módulos
    QML, dezenas delas (Quick 3D, Quick Controls, Charts, Qt 3D...: ~60 MB) que o app nunca
    carrega. Parte dos módulos .pyd, dos executáveis e dos plugins e segue a tabela de
    importação de cada um."""
    import pefile
    por_nome = {os.path.basename(b[0]).lower(): b for b in binarios}

    def importa(caminho):
        try:
            pe = pefile.PE(caminho, fast_load=True)
            pe.parse_data_directories(directories=[pefile.DIRECTORY_ENTRY["IMAGE_DIRECTORY_ENTRY_IMPORT"]])
            return [i.dll.decode().lower() for i in getattr(pe, "DIRECTORY_ENTRY_IMPORT", [])]
        except Exception:
            return []

    fila = [n for n, b in por_nome.items()
            if n.endswith((".pyd", ".exe")) or "/plugins/" in b[0].replace("\\", "/").lower()]
    usadas = set()
    while fila:
        n = fila.pop()
        if n in usadas or n not in por_nome:
            continue
        usadas.add(n)
        fila.extend(importa(por_nome[n][1]))
    fora = [n for n in por_nome if n.startswith("qt6") and n.endswith(".dll") and n not in usadas]
    print(f"podar_qt: {len(fora)} DLLs do Qt sem uso ficam fora")
    return [b for b in binarios if os.path.basename(b[0]).lower() not in fora]


a.binaries = podar_qt(a.binaries)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="CodiceDaCampanha",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    runtime_tmpdir=None,
    console=False,
    disable_windowed_traceback=False,
    icon=[os.path.join(RAIZ, "assets", "icon.ico")],
)
