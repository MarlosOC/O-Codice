"""Teia do Destino desenhada com QPainter (projeção 3D em 2D, como na versão Tkinter).
É a versão usada quando o OpenGL não está disponível."""

import numpy as np
from PySide6.QtCore import QPointF, QRectF, Qt, Signal
from PySide6.QtGui import QColor, QFont, QPainter, QPen, QRadialGradient
from PySide6.QtWidgets import QWidget

from codice import tema
from codice.modelo import DEFAULT_RELATION, category, relation_color
from .interacao import InteracaoTeia


def _mistura(c1, c2, t):
    t = max(0.0, min(1.0, t))
    a, b = QColor(c1), QColor(c2)
    return QColor(round(a.red() + (b.red() - a.red()) * t),
                  round(a.green() + (b.green() - a.green()) * t),
                  round(a.blue() + (b.blue() - a.blue()) * t))


class Teia2D(InteracaoTeia, QWidget):
    """Versão simples, sem OpenGL: a mesma Teia desenhada com QPainter."""
    selecionado = Signal(object)   # id da entrada ou None
    abrir = Signal(str)            # duplo clique num nó

    INTERVALO_MS = 33

    def __init__(self, grafo, parent=None):
        QWidget.__init__(self, parent)
        self._iniciar_interacao(grafo)
        self.setMinimumSize(300, 300)

    # ---- desenho
    def paintEvent(self, event):
        p = QPainter(self)
        p.setRenderHint(QPainter.RenderHint.Antialiasing)
        p.fillRect(self.rect(), QColor(tema.TEIA_FUNDO))
        g = self.grafo
        if not len(g.ids):
            p.end()
            return
        w, h = max(self.width(), 300), max(self.height(), 300)
        sx, sy, esc, prof = self.camera.projetar(g.pos, w / 2, h / 2)
        raio = np.clip(16 * esc, 5, 46) * g.escala
        self._tela = {nid: (sx[k], sy[k], raio[k], prof[k]) for k, nid in enumerate(g.ids)}

        sel, conectados = self.destaques()
        perto = max(self.camera.distancia - 360, 40)
        longe = self.camera.distancia + 360

        itens = [("aresta", (prof[g.indice[a]] + prof[g.indice[b]]) / 2, (a, b)) for a, b in g.pares]
        itens += [("no", prof[k], nid) for k, nid in enumerate(g.ids)]
        itens.sort(key=lambda it: it[1], reverse=True)  # mais longe primeiro, mais perto por cima

        fundo = QColor(tema.TEIA_FUNDO)
        for tipo, profundidade, carga in itens:
            t = max(0.0, min(1.0, (profundidade - perto) / max(longe - perto, 1.0)))
            if tipo == "aresta":
                a, b = carga
                ia, ib = g.indice[a], g.indice[b]
                cor_tipo = relation_color(g.tipos.get((a, b), DEFAULT_RELATION))
                if sel:
                    quente = sel in (a, b)
                    cor = _mistura(cor_tipo, fundo, t * 0.25) if quente else _mistura(tema.TEIA_APAGADO, fundo, t * 0.6)
                    largura = 2.6 if quente else 1.0
                else:
                    ok = self.casa_busca(a) and self.casa_busca(b)
                    cor = _mistura(cor_tipo, fundo, 0.15 + t * 0.4) if ok else _mistura(tema.TEIA_APAGADO, fundo, t * 0.55)
                    largura = 1.6
                p.setPen(QPen(cor, largura))
                p.drawLine(QPointF(sx[ia], sy[ia]), QPointF(sx[ib], sy[ib]))
            else:
                self._desenhar_no(p, carga, g.indice[carga], sx, sy, raio, esc, t, sel, conectados, fundo)
        if self.aviso:
            p.setPen(QColor(tema.TEIA_TEXTO_FRACO))
            p.setFont(tema.fonte_ui(8))
            p.drawText(QRectF(10, h - 24, w - 20, 18), Qt.AlignmentFlag.AlignLeft, self.aviso)
        p.end()

    def _desenhar_no(self, p, nid, k, sx, sy, raio, esc, t, sel, conectados, fundo):
        entrada = self.entradas.get(nid)
        if not entrada:
            return
        x, y, r = sx[k], sy[k], raio[k]
        cat = category(entrada.get("category"))
        destaque = (nid in conectados) if sel else self.casa_busca(nid)
        nucleo = QColor(cat["color"]) if destaque else _mistura(tema.TEIA_APAGADO, fundo, 0.2)
        nucleo = _mistura(nucleo, fundo, t * 0.35)

        if destaque:  # halo "mágico" esmaecendo para o fundo
            halo = QRadialGradient(QPointF(x, y), r * 2.4)
            c = QColor(cat["color"])
            c.setAlpha(110)
            halo.setColorAt(0.0, c)
            c.setAlpha(40)
            halo.setColorAt(0.45, c)
            c.setAlpha(0)
            halo.setColorAt(1.0, c)
            p.setPen(Qt.PenStyle.NoPen)
            p.setBrush(halo)
            p.drawEllipse(QPointF(x, y), r * 2.4, r * 2.4)

        p.setPen(QPen(fundo, 3 if nid == sel else 2))
        p.setBrush(nucleo)
        p.drawEllipse(QPointF(x, y), r, r)
        if nid == sel:
            p.setPen(QPen(QColor(tema.OURO), 2))
            p.setBrush(Qt.BrushStyle.NoBrush)
            p.drawEllipse(QPointF(x, y), r + 2, r + 2)

        if r > 9:
            iniciais = "".join(w[0] for w in entrada.get("name", "?").split()[:2]).upper() or "?"
            f = QFont(tema.FONTE_UI)
            f.setPixelSize(max(6, int(r * 0.7)))
            f.setBold(True)
            p.setFont(f)
            p.setPen(QColor(tema.COURO))
            p.drawText(QRectF(x - r, y - r, 2 * r, 2 * r), Qt.AlignmentFlag.AlignCenter, iniciais)
        if r > 7:
            cor = QColor(tema.TEIA_TEXTO) if destaque else _mistura(tema.TEIA_TEXTO_FRACO, fundo, t * 0.5)
            f = QFont(tema.FONTE_UI)
            f.setPixelSize(max(9, int(11 * esc[k])))
            p.setFont(f)
            p.setPen(cor)
            p.drawText(QRectF(x - 120, y + r + 2, 240, 20), Qt.AlignmentFlag.AlignHCenter | Qt.AlignmentFlag.AlignTop,
                       entrada.get("name", ""))
