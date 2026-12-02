# -*- mode: python ; coding: utf-8 -*-
# Receita do PyInstaller para o Códice da Campanha (um único .exe, sem console).
# Use pelo build_exe.bat, na raiz do projeto:  .venv\Scripts\python -m PyInstaller empacotamento\codice.spec

import os

RAIZ = os.path.abspath(os.path.join(SPECPATH, ".."))

# Módulos Python que o app não usa (o PyInstaller às vezes os puxa por tabela).
EXCLUIR_MODULOS = [
    "tkinter", "unittest", "pydoc", "doctest", "pytest", "PIL",
    "ssl", "_ssl", "_hashlib",   # sem internet nem criptografia: poupa a libcrypto/libssl (~6 MB)
    "PySide6.QtNetwork", "PySide6.QtQml", "PySide6.QtQuick", "PySide6.QtQuickWidgets",
    "PySide6.QtSql", "PySide6.QtTest", "PySide6.QtXml", "PySide6.QtDBus", "PySide6.QtConcurrent",
    "PySide6.QtPrintSupport", "PySide6.QtPdf", "PySide6.QtPdfWidgets", "PySide6.QtHelp",
    "PySide6.QtDesigner", "PySide6.QtUiTools", "PySide6.QtSvgWidgets",
]

# Arquivos do Qt que não fazem falta. O app só usa QtCore, QtGui, QtWidgets, QtSvg,
# QtOpenGL e QtOpenGLWidgets. opengl32sw.dll é um OpenGL por software (~20 MB): sem
# driver de vídeo com OpenGL 3.3, o app já cai na Teia 2D, então ele não é necessário.
EXCLUIR_ARQUIVOS = (
    "opengl32sw.dll", "qt6network", "qt6qml", "qt6quick", "qt6pdf", "qt6virtualkeyboard",
    "qt6sql", "qt6test", "qt6xml", "qt6dbus", "qt6concurrent", "qt6printsupport",
    "qt6designer", "qt6uitools", "qt6help",
)
EXCLUIR_PASTAS = (
    "translations",                     # traduções do próprio Qt (os textos do app são nossos)
    "plugins/tls", "plugins/networkinformation", "plugins/qmltooling", "plugins/generic",
    "plugins/platforminputcontexts", "plugins/sqldrivers", "plugins/printsupport",
    "plugins/styles",                   # o app usa o estilo Fusion, que já vem no Qt6Widgets
)
# plataformas: só a do Windows (qwindows) é usada
EXCLUIR_PLATAFORMAS = ("qdirect2d", "qminimal", "qoffscreen")


def manter(destino):
    d = destino.replace("\\", "/").lower()
    nome = os.path.basename(d)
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
    hiddenimports=["glcontext.wgl", "glcontext.empty"],   # o moderngl carrega o backend dinamicamente
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=EXCLUIR_MODULOS,
    noarchive=False,
    optimize=1,
)
a.binaries = [b for b in a.binaries if manter(b[0])]
a.datas = [d for d in a.datas if manter(d[0])]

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
