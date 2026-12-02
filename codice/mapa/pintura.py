"""Pintura das marcações com QPainter: os polígonos de tinta de rascunho.py viram QPainterPath,
o texto vira contorno de letras com um leve tremor (cada letra um pouco torta e fora da linha,
como escrita à pena), e tudo é pintado em modo "multiplicar" — a tinta escurece o mapa por
baixo em vez de cobri-lo.

Os caminhos ficam em coordenadas do mapa; quem pinta aplica a transformação da vista.
"""

import math
import random

from PySide6.QtCore import QPointF, QRectF, Qt
from PySide6.QtGui import (QColor, QFont, QFontMetricsF, QIcon, QPainter, QPainterPath, QPixmap,
                           QPolygonF, QTransform)

from .. import tema
from . import rascunho

TAMANHO_REFERENCIA = 100     # px da fonte usada para montar o texto (depois escalado)
OPACIDADE_TEXTO = 1.0
OPACIDADE_SOMBRA_TEXTO = 0.28


def _caminho_de_poligonos(polis):
    caminho = QPainterPath()
    caminho.setFillRule(Qt.FillRule.WindingFill)   # traços que se cruzam não abrem buracos
    for pontos in polis:
        caminho.addPolygon(QPolygonF([QPointF(x, y) for x, y in pontos]))
        caminho.closeSubpath()
    return caminho


def fonte_mapa(px=TAMANHO_REFERENCIA):
    f = QFont(tema.FONTE_TEXTO)
    f.setPixelSize(max(1, int(round(px))))
    return f


def caminho_texto(anotacao):
    """Contorno das letras do texto (em coordenadas do mapa), com o tremor da pena."""
    texto = str(anotacao.get("texto", ""))
    tamanho = float(anotacao.get("tamanho", 20.0))
    x0, y0 = anotacao["pontos"][0]
    rng = random.Random(anotacao.get("semente", 0))
    fonte = fonte_mapa()
    fm = QFontMetricsF(fonte)
    caminho = QPainterPath()
    caminho.setFillRule(Qt.FillRule.WindingFill)
    for i, linha in enumerate(texto.split("\n")):
        x = 0.0
        base = fm.ascent() + i * fm.lineSpacing()
        deriva = 0.0
        for ch in linha:
            avanco = fm.horizontalAdvance(ch)
            if not ch.isspace():
                letra = QPainterPath()
                letra.addText(0, 0, fonte, ch)
                deriva = deriva * 0.55 + rng.uniform(-1, 1) * TAMANHO_REFERENCIA * 0.025
                t = QTransform()
                t.translate(x + avanco / 2, base + deriva)
                t.rotate(rng.uniform(-5, 5))
                t.scale(rng.uniform(0.94, 1.06), rng.uniform(0.93, 1.07))
                t.translate(-avanco / 2, 0)
                caminho.addPath(t.map(letra))
            x += avanco
    escala = tamanho / TAMANHO_REFERENCIA
    t = QTransform()
    t.translate(x0, y0)
    t.scale(escala, escala)
    return t.map(caminho)


def camadas(anotacao):
    """[(QPainterPath, opacidade), ...] de uma marcação, em coordenadas do mapa."""
    if anotacao.get("tipo") == "texto":
        letras = caminho_texto(anotacao)
        d = float(anotacao.get("tamanho", 20.0)) * 0.03
        sombra = QTransform.fromTranslate(d, d * 0.6).map(letras)
        return [(letras, OPACIDADE_TEXTO), (sombra, OPACIDADE_SOMBRA_TEXTO)]
    por_opacidade = {}
    for pontos, opacidade in rascunho.poligonos(anotacao):
        por_opacidade.setdefault(opacidade, []).append(pontos)
    return [(_caminho_de_poligonos(polis), op) for op, polis in por_opacidade.items()]


# A tinta é pintada em duas demãos: uma em "multiplicar" (a textura do mapa aparece por baixo,
# como tinta absorvida pelo papel) e uma normal, que segura a cor (só a multiplicação deixaria
# o vermelho marrom em cima do mar azul).
DEMAO_MULTIPLICAR = 0.7
DEMAO_NORMAL = 0.6


def pintar(p, anotacao, camadas_prontas=None):
    """Pinta a marcação com o QPainter já transformado para coordenadas do mapa."""
    cor = QColor(anotacao.get("cor", tema.TINTA))
    p.setPen(Qt.PenStyle.NoPen)
    modo = p.compositionMode()
    for caminho, opacidade in (camadas_prontas or camadas(anotacao)):
        for composicao, demao in ((QPainter.CompositionMode.CompositionMode_Multiply, DEMAO_MULTIPLICAR),
                                  (QPainter.CompositionMode.CompositionMode_SourceOver, DEMAO_NORMAL)):
            c = QColor(cor)
            c.setAlphaF(max(0.0, min(1.0, opacidade * demao)))
            p.setCompositionMode(composicao)
            p.setBrush(c)
            p.drawPath(caminho)
    p.setCompositionMode(modo)


def limites(camadas_prontas):
    r = QRectF()
    for caminho, _ in camadas_prontas:
        r = r.united(caminho.boundingRect())
    return r


# ---------------------------------------------------------------------------
# Ícones da barra de ferramentas, desenhados com o mesmo traço
# ---------------------------------------------------------------------------

def _ondas(x0, x1, y, amp, n=5):
    return [(x0 + (x1 - x0) * i / 24, y + amp * math.sin(i / 24 * n * math.pi)) for i in range(25)]


ICONES = {
    "selecionar": [("risco", [(7, 3), (7, 20), (11, 16), (14, 22), (16.5, 21), (13.5, 15), (19, 15), (7, 3)])],
    "risco": [("risco", _ondas(3, 21, 12, 5, 3))],
    "linha": [("linha", [(4, 20), (20, 4)])],
    "seta": [("seta", [(3, 20), (20, 4)])],
    "texto": [("linha", [(5, 21), (12, 3)]), ("linha", [(12, 3), (19, 21)]), ("linha", [(8, 14), (16, 14)])],
    "simbolo": [("simbolo", "estrela")],
    "borracha": [("risco", [(4, 15), (13, 6), (20, 12), (11, 21), (4, 15)]), ("linha", [(8, 11), (15, 18)])],
}


def _pixmap(desenhar, lado=24, dpr=2.0):
    pix = QPixmap(int(lado * dpr), int(lado * dpr))
    pix.fill(Qt.GlobalColor.transparent)
    p = QPainter(pix)
    p.setRenderHint(QPainter.RenderHint.Antialiasing)
    p.scale(dpr, dpr)
    desenhar(p)
    p.end()
    pix.setDevicePixelRatio(dpr)
    return pix


def icone_ferramenta(nome, cor=tema.TINTA):
    def desenhar(p):
        for i, (tipo, dados) in enumerate(ICONES[nome]):
            if tipo == "simbolo":
                a = {"tipo": "simbolo", "pontos": [(12, 12)], "simbolo": dados, "tamanho": 21,
                     "largura": 1.7, "semente": 7 + i, "cor": cor}
            else:
                a = {"tipo": tipo, "pontos": dados, "largura": 1.8, "semente": 11 + i, "cor": cor}
            pintar(p, a)
    return QIcon(_pixmap(desenhar))


def icone_simbolo(nome, cor=tema.TINTA):
    def desenhar(p):
        pintar(p, {"tipo": "simbolo", "pontos": [(12, 12)], "simbolo": nome, "tamanho": 20,
                   "largura": 1.6, "semente": 5, "cor": cor})
    return QIcon(_pixmap(desenhar))


def icone_cor(cor):
    def desenhar(p):
        a = {"tipo": "risco", "pontos": rascunho.elipse_tremida(12, 12, 5.5, 5.5, random.Random(3)),
             "largura": 6.5, "semente": 3, "cor": cor}
        pintar(p, a)
    return QIcon(_pixmap(desenhar))
