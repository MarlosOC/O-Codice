"""A janela do app: só a moldura da cena (a barra de título do Windows e a sala por dentro).

Tudo acontece na sala (sala/cena.py): os livros, o Acervo, o baú, o Observatório, a busca e o
menu de pausa. O mapa da mesa é a única peça em Qt: quando a câmera chega ao pergaminho, ele
abre por cima da cena (codice/mapa) e o Esc volta à sala. F11 alterna a tela cheia.
"""

from PySide6.QtCore import Qt, QTimer
from PySide6.QtGui import QIcon, QKeySequence, QShortcut
from PySide6.QtWidgets import QMainWindow, QWidget

from .. import dados, tema
from ..ui.estado import Codice
from ..ui.fila_indexacao import FilaIndexacao
from .cena import CenaDaSala


class JanelaSala(QMainWindow):
    def __init__(self, codice=None):
        super().__init__()
        self.codice = codice or Codice()
        self.fila = FilaIndexacao(self)
        self.mapa = None
        self.setWindowIcon(QIcon(tema.asset("icon.ico")))
        self.setWindowTitle(self.codice.titulo)
        self.resize(1440, 860)
        self.setMinimumSize(960, 620)

        self._fundo = QWidget()
        self._fundo.setObjectName("moldura")
        self._fundo.setStyleSheet(f"#moldura {{ background: {tema.SALA_FUNDO}; }}")
        self.setCentralWidget(self._fundo)
        self.cena = CenaDaSala(self.codice, self.fila, self, parent=self._fundo)
        self._fundo.installEventFilter(self)

        tela_cheia = QShortcut(QKeySequence(Qt.Key.Key_F11), self)
        tela_cheia.setContext(Qt.ShortcutContext.ApplicationShortcut)
        tela_cheia.activated.connect(self.alternar_tela_cheia)
        self._atalho_tela_cheia = tela_cheia

        QTimer.singleShot(1500, self.fila.retomar_pendentes)   # continua indexações interrompidas

    # ---- geometria: a cena (e o mapa, quando aberto) ocupam a janela toda
    def eventFilter(self, obj, ev):
        if obj is self._fundo and ev.type() == ev.Type.Resize:
            self.cena.setGeometry(self._fundo.rect())
            if self.mapa is not None:
                self.mapa.setGeometry(self._fundo.rect())
        return super().eventFilter(obj, ev)

    def alternar_tela_cheia(self):
        if self.isFullScreen():
            self.showNormal()
        else:
            self.showFullScreen()

    # ---- o mapa da mesa
    def abrir_mapa(self):
        if self.mapa is None:
            from ..mapa.aba import AbaMapa
            self.mapa = AbaMapa(self._fundo, ao_voltar=self.fechar_mapa)
            self.mapa.vista.pediu_sair.connect(self.fechar_mapa)
            self.mapa.vista.pediu_busca.connect(self._buscar_do_mapa)
        self.mapa.setGeometry(self._fundo.rect())
        self.mapa.show()
        self.mapa.raise_()
        self.mapa.ativar(True)
        (self.mapa.vista if self.mapa.info else self.mapa).setFocus()

    def fechar_mapa(self):
        if self.mapa is None or self.mapa.isHidden():
            return
        self.mapa.salvar_agora()
        self.mapa.hide()
        self.cena.focar()
        if self.cena.ponte is not None:
            self.cena.ponte.mapaFechou.emit()

    @property
    def mapa_aberto(self):
        return self.mapa is not None and not self.mapa.isHidden()

    def _buscar_do_mapa(self):
        self.fechar_mapa()
        if self.cena.ponte is not None:
            self.cena.ponte.abrirBusca.emit()

    # ---- fechar
    def closeEvent(self, event):
        self.cena.encerrar()
        self.fila.encerrar()   # a indexação em andamento continua na próxima abertura
        if self.mapa is not None:
            self.mapa.salvar_agora()
        dados.save_data(self.codice.data)  # como sempre: salva ao fechar
        super().closeEvent(event)
