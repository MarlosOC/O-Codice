"""Interação comum às duas Teias (OpenGL e 2D): arrastar gira a câmera, a roda aproxima,
clique seleciona, duplo clique abre a ficha e a câmera desliza até o nó selecionado."""

import time

import numpy as np
from PySide6.QtCore import QTimer

from codice.dados import entry_matches
from .camera import Camera


class InteracaoTeia:
    """Mixin para um QWidget. Quem usa define self.grafo e chama _iniciar_interacao().
    Precisa ter os sinais selecionado(object) e abrir(str)."""

    INTERVALO_MS = 16

    def _iniciar_interacao(self, grafo):
        self.grafo = grafo
        self.camera = Camera()
        self.entradas = {}
        self.busca = ""
        self._casa = {}             # cache da busca: id -> casa?
        self.selecionado_id = None
        self.aviso = ""
        self._tela = {}            # id -> (x, y, raio, profundidade) na última projeção
        self._arraste = None
        self._arraste_total = 0.0
        self._ultimo_quadro = time.perf_counter()
        self._timer = QTimer(self)
        self._timer.timeout.connect(self._quadro)

    # ---- ciclo
    def iniciar(self):
        self._ultimo_quadro = time.perf_counter()
        self._timer.start(self.INTERVALO_MS)

    def parar(self):
        self._timer.stop()

    def _quadro(self):
        agora = time.perf_counter()
        dt = min(agora - self._ultimo_quadro, 0.1)
        self._ultimo_quadro = agora
        self.grafo.passo()
        # a câmera desliza até o nó selecionado (e volta ao centro sem seleção)
        k = self.grafo.indice.get(self.selecionado_id)
        destino = self.grafo.pos[k] if k is not None else np.zeros(3)
        self.camera.seguir(destino, dt)
        self.update()

    def definir_dados(self, entradas_por_id):
        self.entradas = entradas_por_id
        self._casa = {}
        if self.selecionado_id not in self.entradas:
            self.selecionado_id = None
        self.update()

    def definir_busca(self, texto):
        self.busca = texto
        self._casa = {}
        self.update()

    def casa_busca(self, nid):
        """A entrada passa na busca atual? (guardado em cache até a busca ou os dados mudarem)"""
        if not self.busca.strip():
            return True
        if nid not in self._casa:
            self._casa[nid] = entry_matches(self.entradas.get(nid, {}), self.busca)
        return self._casa[nid]

    def selecionar(self, node_id):
        self.selecionado_id = node_id if node_id in self.entradas else None
        self.selecionado.emit(self.selecionado_id)
        self.update()

    def destaques(self):
        """(selecionado, conjunto de nós em destaque): o nó selecionado e seus vizinhos."""
        sel = self.selecionado_id
        return sel, ((self.grafo.vizinhos(sel) | {sel}) if sel else set())

    # ---- mouse
    def mousePressEvent(self, e):
        self._arraste = e.position()
        self._arraste_total = 0.0

    def mouseMoveEvent(self, e):
        if self._arraste is None:
            return
        d = e.position() - self._arraste
        self._arraste = e.position()
        self._arraste_total += abs(d.x()) + abs(d.y())
        self.camera.girar(d.x(), d.y())
        self.update()

    def mouseReleaseEvent(self, e):
        if self._arraste_total < 5:  # foi um clique, não um arraste
            self.selecionar(self._no_em(e.position()))
        self._arraste = None

    def mouseDoubleClickEvent(self, e):
        nid = self._no_em(e.position())
        if nid:
            self.abrir.emit(nid)

    def wheelEvent(self, e):
        self.camera.zoom(e.angleDelta().y())
        self.update()

    def _no_em(self, ponto):
        melhor, melhor_prof = None, None
        for nid, (x, y, r, prof) in self._tela.items():
            if (ponto.x() - x) ** 2 + (ponto.y() - y) ** 2 <= max(r, 10) ** 2:
                if melhor_prof is None or prof < melhor_prof:
                    melhor, melhor_prof = nid, prof
        return melhor
