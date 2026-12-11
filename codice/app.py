"""Inicialização do app Qt: estilo, fontes, QSS e janela principal."""

import sys

from PySide6.QtGui import QSurfaceFormat
from PySide6.QtWidgets import QApplication, QStyleFactory

from . import tema
from .modelo import APP_TITLE_DEFAULT


def criar_aplicacao(argv=None):
    if QApplication.instance() is None:
        # o formato OpenGL (3.3 core) precisa ser definido antes de criar o QApplication
        from .teia.gl import formato_superficie
        QSurfaceFormat.setDefaultFormat(formato_superficie())
        # o Scriptorium (QtWebEngine): o esquema codice:// também vem antes do QApplication
        from .sala.motor import preparar_antes_do_qapp
        preparar_antes_do_qapp()
    app = QApplication.instance() or QApplication(argv if argv is not None else sys.argv)
    app.setApplicationName(APP_TITLE_DEFAULT)
    from .ui.widgets import EstiloCodice
    app.setStyle(EstiloCodice(QStyleFactory.create("Fusion")))
    tema.carregar_fontes()
    app.setStyleSheet(tema.qss())
    return app


def executar():
    import os
    import time
    inicio = time.perf_counter()
    app = criar_aplicacao()
    from .ui.janela import JanelaPrincipal
    janela = JanelaPrincipal()
    janela.show()
    pasta_autoteste = os.environ.get("CODICE_AUTOTESTE")
    if pasta_autoteste:
        from . import autoteste
        autoteste.agendar(app, janela, pasta_autoteste, inicio)
    return app.exec()
