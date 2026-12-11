"""Aba Teia do Destino: a Teia (OpenGL, ou 2D se o OpenGL não estiver disponível) + o
painel lateral em pergaminho."""

from PySide6.QtCore import Signal
from PySide6.QtWidgets import QHBoxLayout, QWidget

from codice import tema
from codice.deteccao import graph_edges
from .fisica import Grafo
from .painel import PainelTeia
from .teia2d import Teia2D

AVISO_2D = "OpenGL indisponível neste computador — mostrando a Teia simplificada."


class AbaTeia(QWidget):
    abrir_ficha = Signal(object)   # object, não dict: dict viraria uma cópia

    def __init__(self, codice, parent=None, usar_opengl=None):
        super().__init__(parent)
        self.codice = codice
        self.grafo = Grafo()
        self.motivo_2d = ""
        self._ativa = False
        self._lay = QHBoxLayout(self)
        self._lay.setContentsMargins(0, 0, 0, 0)
        self._lay.setSpacing(0)

        if usar_opengl is None:
            from .gl import opengl_disponivel
            usar_opengl, self.motivo_2d = opengl_disponivel()
        self.vista = self._criar_vista(usar_opengl)
        self._lay.addWidget(self.vista, 1)
        costura = QWidget()
        costura.setFixedWidth(2)
        costura.setStyleSheet(f"background: {tema.OURO_FOSCO};")
        self._lay.addWidget(costura)
        self.painel = PainelTeia()
        self._lay.addWidget(self.painel)
        self.painel.abrir_ficha.connect(self.abrir_ficha)
        self.painel.mostrar_legenda()

    @property
    def usando_opengl(self):
        return type(self.vista).__name__ == "TeiaGL"

    def _criar_vista(self, usar_opengl):
        if usar_opengl:
            from .gl import TeiaGL
            vista = TeiaGL(self.grafo)
            vista.falhou.connect(self._trocar_para_2d)
        else:
            vista = Teia2D(self.grafo)
            vista.aviso = AVISO_2D
        vista.selecionado.connect(self._ao_selecionar)
        vista.abrir.connect(self._abrir)
        return vista

    def _trocar_para_2d(self, motivo):
        """O OpenGL falhou ao iniciar: troca pela Teia 2D em vez de travar o app."""
        print("Teia em OpenGL indisponível:", motivo)
        self.motivo_2d = motivo
        antiga = self.vista
        self.vista = self._criar_vista(False)
        self._lay.replaceWidget(antiga, self.vista)
        antiga.parar()
        antiga.hide()
        antiga.deleteLater()
        self.reconstruir()
        if self._ativa:
            self.vista.iniciar()

    def reconstruir(self):
        entradas = self.codice.entradas
        pares, tipos = graph_edges(entradas)
        self.grafo.reconstruir(entradas, pares, tipos)
        self.vista.definir_dados({e["id"]: e for e in entradas if e.get("id")})
        self._ao_selecionar(self.vista.selecionado_id)

    def definir_busca(self, texto):
        self.vista.definir_busca(texto)

    def ativar(self, ativa):
        self._ativa = ativa
        if ativa:
            self.reconstruir()
            self.vista.iniciar()
        else:
            self.vista.parar()

    def _ao_selecionar(self, node_id):
        e = self.codice.entrada(node_id) if node_id else None
        if e:
            self.painel.mostrar_entrada(self.codice.entradas, e)
        else:
            self.painel.mostrar_legenda()

    def _abrir(self, node_id):
        e = self.codice.entrada(node_id)
        if e:
            self.abrir_ficha.emit(e)
