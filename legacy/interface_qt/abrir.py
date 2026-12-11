"""Abre a interface ANTIGA (Qt, com barra lateral e abas), guardada só como referência.

    .venv\\Scripts\\python legacy\\interface_qt\\abrir.py

Ela usa os mesmos dados do app (%APPDATA%\\CodiceDaCampanha). Para olhar sem risco, aponte o
APPDATA para uma pasta temporária antes de abrir.
"""

import os
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, RAIZ)
sys.path.append(os.path.join(RAIZ, "legacy"))  # no fim: legacy/codice.py não esconde o pacote


def main():
    from PySide6.QtGui import QSurfaceFormat

    from interface_qt.teia.gl import formato_superficie
    QSurfaceFormat.setDefaultFormat(formato_superficie())   # a Teia (OpenGL 3.3) vem antes do QApplication
    from codice.app import criar_aplicacao
    app = criar_aplicacao()
    from interface_qt.ui.janela import JanelaPrincipal
    janela = JanelaPrincipal()
    janela.show()
    return app.exec()


if __name__ == "__main__":
    sys.exit(main())
