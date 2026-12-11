"""Vista do mapa: mostra os blocos da imagem no nível certo para o zoom (lidos em segundo plano,
com um nível mais grosseiro no lugar enquanto não chegam) e as marcações por cima.

Ferramentas (botão esquerdo): selecionar/mover, risco à mão livre, linha, seta, texto, símbolo e
borracha. Arrastar com o botão direito ou o do meio (ou com Espaço apertado) sempre move o mapa;
a roda do mouse dá zoom em volta do cursor.

Regra: uma marcação nunca é alterada no lugar — mover, recolorir ou mudar o tamanho troca o dict
por uma cópia. Assim o cache de desenho (por identidade do dict) e o desfazer ficam simples.
"""

import copy
import math
from collections import OrderedDict

from PySide6.QtCore import QObject, QPointF, QRectF, QRunnable, Qt, QThreadPool, QTimer, Signal
from PySide6.QtGui import QColor, QCursor, QImage, QPainter, QPen, QPixmap, QTransform
from PySide6.QtWidgets import QFrame, QPlainTextEdit, QWidget

from .. import tema
from . import anotacoes as anot
from . import blocos, pintura, rascunho

ZOOM_MAXIMO = 4.0
LIMITE_CACHE = 140             # blocos na memória (~1 MB cada)
SIMBOLO_PADRAO_PX = 44         # lado de um símbolo posto com um clique, em px de tela
TOLERANCIA_PX = 6              # folga para acertar uma marcação com o mouse
FERRAMENTAS = ("selecionar", "risco", "linha", "seta", "texto", "simbolo", "borracha")


# ---------------------------------------------------------------------------
# Leitura dos blocos em segundo plano
# ---------------------------------------------------------------------------

class _Ponte(QObject):
    pronto = Signal(object, object)     # chave, QImage (object: nada de cópias convertidas)


class _LerBloco(QRunnable):
    def __init__(self, chave, caminho, ponte, ainda_quer):
        super().__init__()
        self.chave, self.caminho, self.ponte, self.ainda_quer = chave, caminho, ponte, ainda_quer

    def run(self):
        if not self.ainda_quer(self.chave):     # o usuário já foi para outro canto do mapa
            self.ponte.pronto.emit(self.chave, None)
            return
        self.ponte.pronto.emit(self.chave, QImage(self.caminho))


# ---------------------------------------------------------------------------
# Caixa de texto que aparece sobre o mapa ao escrever
# ---------------------------------------------------------------------------

class EditorTexto(QPlainTextEdit):
    confirmar = Signal()
    cancelar = Signal()

    def __init__(self, parent):
        super().__init__(parent)
        self.setObjectName("editorTextoMapa")
        self.setFrameShape(QFrame.Shape.NoFrame)
        self.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self.setVerticalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self.setLineWrapMode(QPlainTextEdit.LineWrapMode.NoWrap)
        self.document().setDocumentMargin(0)
        self.setViewportMargins(0, 0, 0, 0)
        self.setContentsMargins(0, 0, 0, 0)
        self.textChanged.connect(self.ajustar_tamanho)
        self._fechando = False

    def definir_estilo(self, px, cor):
        px = max(4, min(round(px), 600))
        self.setFont(pintura.fonte_mapa(px))
        # o QSS central fixa a fonte de todos os widgets: aqui ela precisa vir no próprio QSS
        self.setStyleSheet(f"QPlainTextEdit#editorTextoMapa {{ background: rgba(247, 237, 214, 0.55); "
                           f"color: {QColor(cor).name()}; border: 1px dashed {tema.OURO_FOSCO}; padding: 0; "
                           f"font-family: \"{tema.FONTE_TEXTO}\"; font-size: {px}px; }}")
        self.ajustar_tamanho()

    def ajustar_tamanho(self):
        fm = self.fontMetrics()
        linhas = self.toPlainText().split("\n") or [""]
        w = max(fm.horizontalAdvance(l) for l in linhas) + fm.horizontalAdvance("MM")
        h = fm.lineSpacing() * len(linhas) + 6
        self.resize(int(w) + 4, int(h))

    def keyPressEvent(self, ev):
        if ev.key() in (Qt.Key.Key_Return, Qt.Key.Key_Enter) and not ev.modifiers() & Qt.KeyboardModifier.ShiftModifier:
            self.confirmar.emit()
            return
        if ev.key() == Qt.Key.Key_Escape:
            self.cancelar.emit()
            return
        super().keyPressEvent(ev)

    def focusOutEvent(self, ev):
        super().focusOutEvent(ev)
        if not self._fechando:
            self.confirmar.emit()


# ---------------------------------------------------------------------------
# A vista
# ---------------------------------------------------------------------------

class VistaMapa(QWidget):
    mudou = Signal()                 # as marcações mudaram (salvar)
    escala_mudou = Signal(float)
    selecao_mudou = Signal(object)   # a marcação selecionada (ou None)
    historico_mudou = Signal()
    pediu_ferramenta = Signal(str)   # atalho de teclado (V, R, L, S, T, M, B)
    pediu_sair = Signal()            # Esc sem nada a cancelar: volta à sala
    pediu_busca = Signal()           # Ctrl+K: a busca da sala

    TECLAS = {Qt.Key.Key_V: "selecionar", Qt.Key.Key_R: "risco", Qt.Key.Key_L: "linha", Qt.Key.Key_S: "seta",
              Qt.Key.Key_T: "texto", Qt.Key.Key_M: "simbolo", Qt.Key.Key_B: "borracha"}

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setMouseTracking(True)
        self.setFocusPolicy(Qt.FocusPolicy.StrongFocus)
        self.setAttribute(Qt.WidgetAttribute.WA_OpaquePaintEvent, True)
        self.setMinimumSize(200, 200)
        self.info = None
        self.pasta_blocos = None
        self.anotacoes = []
        self.historico = anot.Historico()
        self.ferramenta = "selecionar"
        self.cor = tema.MAPA_TINTAS[0][1]
        self.espessura_px = 4
        self.tamanho_texto_px = 22
        self.simbolo = "x"
        self.selecionada = None       # id
        self._escala = 1.0
        self._ox = self._oy = 0.0
        self._ajustada = False
        self._cache = OrderedDict()   # chave -> QPixmap
        self._fixos = {}              # níveis grosseiros, sempre na memória
        self._pedidos = set()
        self._desejados = frozenset()
        self._pool = QThreadPool(self)
        self._pool.setMaxThreadCount(3)
        self._ponte = _Ponte()
        self._ponte.pronto.connect(self._bloco_chegou)
        self._desenho = {}            # id -> (dict, camadas, limites)
        self._rascunho = None         # marcação sendo desenhada
        self._caminho_bruto = []
        self._arrasto = None
        self._espaco = False
        self._shift = False
        self._editor = None
        self._editando = None         # {"original": marcação ou None, "pos": (x, y), "tamanho": px do mapa}
        self._ajuste_registrado = None

    # ---- mapa e marcações
    def abrir(self, info, pasta_dos_blocos):
        self.info = info
        self.pasta_blocos = pasta_dos_blocos
        self._cache.clear()
        self._fixos.clear()
        self._pedidos.clear()
        self._ajustada = False
        lado = info["lado"]
        for k, (w, h) in enumerate(info["niveis"]):
            cols, lins = blocos.grade(w, h, lado)
            if cols * lins <= 4:          # os níveis mais leves ficam sempre à mão (fundo provisório)
                for by in range(lins):
                    for bx in range(cols):
                        img = QImage(blocos.caminho_bloco(pasta_dos_blocos, k, bx, by))
                        if not img.isNull():
                            self._fixos[(k, bx, by)] = QPixmap.fromImage(img)
        if self.width() > 0 and self.isVisible():
            self.ajustar()
        self.update()

    def definir_anotacoes(self, lista):
        self.anotacoes = list(lista)
        self.historico = anot.Historico()
        self._desenho.clear()
        self._selecionar(None)
        self.historico_mudou.emit()
        self.update()

    def _marcacao(self, ident):
        for a in self.anotacoes:
            if a["id"] == ident:
                return a
        return None

    def _registrar(self):
        self.historico.registrar(self.anotacoes)
        self._ajuste_registrado = None
        self.historico_mudou.emit()

    def _alterou(self):
        self.mudou.emit()
        self.historico_mudou.emit()
        self.update()

    def adicionar(self, a):
        self._registrar()
        self.anotacoes.append(a)
        self._alterou()

    def substituir(self, nova, registrar=True):
        if registrar:
            self._registrar()
        self.anotacoes = [nova if a["id"] == nova["id"] else a for a in self.anotacoes]
        self._alterou()

    def remover(self, ident, registrar=True):
        if registrar:
            self._registrar()
        self.anotacoes = [a for a in self.anotacoes if a["id"] != ident]
        if self.selecionada == ident:
            self._selecionar(None)
        self._alterou()

    def apagar_todas(self):
        if self.anotacoes:
            self._registrar()
            self.anotacoes = []
            self._selecionar(None)
            self._alterou()

    def desfazer(self):
        self._terminar_edicao(salvar=True)
        estado = self.historico.desfazer(self.anotacoes)
        if estado is not None:
            self._restaurar(estado)

    def refazer(self):
        self._terminar_edicao(salvar=True)
        estado = self.historico.refazer(self.anotacoes)
        if estado is not None:
            self._restaurar(estado)

    def _restaurar(self, estado):
        self.anotacoes = estado
        if self.selecionada and not self._marcacao(self.selecionada):
            self._selecionar(None)
        else:
            self.selecao_mudou.emit(self._marcacao(self.selecionada) if self.selecionada else None)
        self._ajuste_registrado = None
        self._alterou()

    def _selecionar(self, ident):
        self.selecionada = ident
        self._ajuste_registrado = None
        self.selecao_mudou.emit(self._marcacao(ident) if ident else None)
        self.update()

    # ---- opções vindas da barra: valem para o próximo desenho e para a marcação selecionada
    def _ajustar_selecionada(self, **campos):
        a = self._marcacao(self.selecionada) if self.selecionada else None
        if not a:
            return False
        if all(a.get(k) == v for k, v in campos.items()):
            return True
        if self._ajuste_registrado != (a["id"], tuple(sorted(campos))):
            self._registrar()
            self._ajuste_registrado = (a["id"], tuple(sorted(campos)))
        nova = dict(a)
        nova.update(campos)
        self.substituir(nova, registrar=False)
        return True

    def definir_ferramenta(self, nome):
        self._terminar_edicao(salvar=True)
        self.ferramenta = nome
        self._rascunho = None
        if nome != "selecionar":
            self._selecionar(None)
        self._atualizar_cursor()

    def definir_cor(self, cor):
        self.cor = cor
        if self._editor:
            self._reposicionar_editor()
        else:
            self._ajustar_selecionada(cor=cor)

    def definir_espessura(self, px):
        self.espessura_px = px
        a = self._marcacao(self.selecionada) if self.selecionada else None
        if a and a["tipo"] in ("risco", "linha", "seta", "simbolo"):
            self._ajustar_selecionada(largura=px / self._escala)

    def definir_tamanho_texto(self, px):
        self.tamanho_texto_px = px
        if self._editor:
            self._editando["tamanho"] = px / self._escala
            self._reposicionar_editor()
            return
        a = self._marcacao(self.selecionada) if self.selecionada else None
        if a and a["tipo"] == "texto":
            self._ajustar_selecionada(tamanho=px / self._escala)

    def definir_simbolo(self, nome):
        self.simbolo = nome
        a = self._marcacao(self.selecionada) if self.selecionada else None
        if a and a["tipo"] == "simbolo":
            self._ajustar_selecionada(simbolo=nome)

    # ---- câmera
    @property
    def escala(self):
        return self._escala

    def escala_ajuste(self):
        if not self.info or self.width() <= 0:
            return 1.0
        return min(self.width() / self.info["largura"], self.height() / self.info["altura"]) * 0.96

    def escala_minima(self):
        return self.escala_ajuste() * 0.5

    def ajustar(self):
        if not self.info:
            return
        self._escala = self.escala_ajuste()
        self._ox = self.info["largura"] / 2 - self.width() / 2 / self._escala
        self._oy = self.info["altura"] / 2 - self.height() / 2 / self._escala
        self._ajustada = True
        self._mudou_camera()

    def zoom(self, fator, centro=None):
        if not self.info:
            return
        centro = centro or QPointF(self.width() / 2, self.height() / 2)
        mx, my = self.tela_para_mapa(centro)
        nova = max(self.escala_minima(), min(ZOOM_MAXIMO, self._escala * fator))
        self._escala = nova
        self._ox = mx - centro.x() / nova
        self._oy = my - centro.y() / nova
        self._mudou_camera()

    def mover(self, dx_tela, dy_tela):
        self._ox -= dx_tela / self._escala
        self._oy -= dy_tela / self._escala
        self._mudou_camera()

    def _mudou_camera(self):
        self._prender()
        self._reposicionar_editor()
        self.escala_mudou.emit(self._escala)
        self.update()

    def _prender(self):
        """Não deixa o mapa sumir da tela: pelo menos um terço da vista mostra o mapa."""
        if not self.info:
            return
        vw, vh = self.width() / self._escala, self.height() / self._escala
        w, h = self.info["largura"], self.info["altura"]
        folga_x, folga_y = vw * 2 / 3, vh * 2 / 3
        self._ox = max(-folga_x, min(w - vw + folga_x, self._ox))
        self._oy = max(-folga_y, min(h - vh + folga_y, self._oy))

    def tela_para_mapa(self, pt):
        return (pt.x() / self._escala + self._ox, pt.y() / self._escala + self._oy)

    def mapa_para_tela(self, x, y):
        return QPointF((x - self._ox) * self._escala, (y - self._oy) * self._escala)

    def _transformacao(self):
        e = self._escala
        return QTransform(e, 0, 0, e, -self._ox * e, -self._oy * e)

    # ---- blocos
    def _ainda_quer(self, chave):
        return chave in self._desejados

    def _bloco(self, chave):
        if chave in self._fixos:
            return self._fixos[chave]
        pix = self._cache.get(chave)
        if pix is not None:
            self._cache.move_to_end(chave)
        return pix

    def _pedir(self, chave):
        if chave in self._pedidos or chave in self._fixos:
            return
        self._pedidos.add(chave)
        k, bx, by = chave
        self._pool.start(_LerBloco(chave, blocos.caminho_bloco(self.pasta_blocos, k, bx, by),
                                   self._ponte, self._ainda_quer))

    def _bloco_chegou(self, chave, imagem):
        self._pedidos.discard(chave)
        if imagem is None or imagem.isNull():
            return
        self._cache[chave] = QPixmap.fromImage(imagem)
        while len(self._cache) > LIMITE_CACHE:
            self._cache.popitem(last=False)
        self.update()

    def esperar_blocos(self, ms=5000):
        """Para testes e capturas: espera os blocos pedidos chegarem."""
        from PySide6.QtCore import QCoreApplication
        self._pool.waitForDone(ms)
        QCoreApplication.processEvents()

    def _x_tela(self, x):
        return round((x - self._ox) * self._escala)

    def _y_tela(self, y):
        return round((y - self._oy) * self._escala)

    def _pintar_blocos(self, p):
        info = self.info
        lado = info["lado"]
        n = len(info["niveis"])
        dpr = self.devicePixelRatioF()
        k = blocos.nivel_para_escala(self._escala * dpr, n)
        fator = 2 ** k
        x0, y0 = self._ox, self._oy
        x1, y1 = x0 + self.width() / self._escala, y0 + self.height() / self._escala
        visiveis = blocos.blocos_visiveis(info["niveis"][k], x0, y0, x1, y1, fator, lado)
        self._desejados = frozenset((k, bx, by) for bx, by in visiveis)
        p.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform, True)
        for bx, by in visiveis:
            chave = (k, bx, by)
            wk, hk = info["niveis"][k]
            # área do bloco no mapa (nível 0)
            mx0, my0 = bx * lado * fator, by * lado * fator
            mx1 = min(info["largura"], (bx * lado + min(lado, wk - bx * lado)) * fator)
            my1 = min(info["altura"], (by * lado + min(lado, hk - by * lado)) * fator)
            alvo = QRectF(self._x_tela(mx0), self._y_tela(my0),
                          self._x_tela(mx1) - self._x_tela(mx0), self._y_tela(my1) - self._y_tela(my0))
            pix = self._bloco(chave)
            if pix is not None:
                p.drawPixmap(alvo, pix, QRectF(pix.rect()))
                continue
            self._pedir(chave)
            # enquanto não chega: o pedaço correspondente de um nível mais grosseiro
            for k2 in range(k + 1, n):
                f2 = 2 ** k2
                cx, cy = int(mx0 // (lado * f2)), int(my0 // (lado * f2))
                pai = self._bloco((k2, cx, cy))
                if pai is None:
                    continue
                fonte = QRectF(mx0 / f2 - cx * lado, my0 / f2 - cy * lado, (mx1 - mx0) / f2, (my1 - my0) / f2)
                p.drawPixmap(alvo, pai, fonte)
                break

    # ---- marcações
    def _desenho_de(self, a):
        guardado = self._desenho.get(a["id"])
        if guardado is not None and guardado[0] is a:
            return guardado[1], guardado[2]
        cam = pintura.camadas(a)
        lim = pintura.limites(cam)
        self._desenho[a["id"]] = (a, cam, lim)
        return cam, lim

    def marcacao_em(self, x, y):
        """A marcação de cima que está sob o ponto (coordenadas do mapa), ou None."""
        tol = TOLERANCIA_PX / self._escala
        caixa = QRectF(x - tol, y - tol, 2 * tol, 2 * tol)
        for a in reversed(self.anotacoes):
            cam, lim = self._desenho_de(a)
            if not lim.adjusted(-tol, -tol, tol, tol).contains(QPointF(x, y)):
                continue
            if a["tipo"] in ("texto", "simbolo"):
                return a            # texto e símbolo: a caixa toda conta (letras finas são difíceis de acertar)
            if any(c.intersects(caixa) for c, _ in cam):
                return a
        return None

    def _pintar_marcacoes(self, p):
        p.save()
        p.setTransform(self._transformacao())
        p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        visivel = QRectF(self._ox, self._oy, self.width() / self._escala, self.height() / self._escala)
        vivos = set()
        for a in self.anotacoes:
            vivos.add(a["id"])
            if self._editando and self._editando["original"] is a:
                continue          # o texto em edição aparece na caixa de texto
            cam, lim = self._desenho_de(a)
            if lim.intersects(visivel):
                pintura.pintar(p, a, cam)
        if self._rascunho:
            pintura.pintar(p, self._rascunho)
        p.restore()
        for ident in list(self._desenho):
            if ident not in vivos:
                del self._desenho[ident]
        a = self._marcacao(self.selecionada) if self.selecionada else None
        if a:
            _, lim = self._desenho_de(a)
            r = QRectF(self.mapa_para_tela(lim.left(), lim.top()), self.mapa_para_tela(lim.right(), lim.bottom()))
            r = r.adjusted(-5, -5, 5, 5)
            p.setRenderHint(QPainter.RenderHint.Antialiasing, False)
            p.setBrush(Qt.BrushStyle.NoBrush)
            p.setPen(QPen(QColor(tema.PERGAMINHO_CARTAO), 3))
            p.drawRect(r)
            caneta = QPen(QColor(tema.OURO_FOSCO), 1.5, Qt.PenStyle.DashLine)
            p.setPen(caneta)
            p.drawRect(r)

    def paintEvent(self, event):
        p = QPainter(self)
        p.fillRect(self.rect(), QColor(tema.MAPA_FUNDO))
        if self.info:
            if not self._ajustada:
                self.ajustar()
            # sombra em volta do mapa
            r = QRectF(self.mapa_para_tela(0, 0), self.mapa_para_tela(self.info["largura"], self.info["altura"]))
            p.setRenderHint(QPainter.RenderHint.Antialiasing, True)
            p.setPen(Qt.PenStyle.NoPen)
            for i in range(6, 0, -1):
                p.setBrush(QColor(0, 0, 0, 14))
                p.drawRoundedRect(r.adjusted(-i * 2, -i * 2 + 2, i * 2, i * 2 + 2), i * 2, i * 2)
            p.setRenderHint(QPainter.RenderHint.Antialiasing, False)
            self._pintar_blocos(p)
            self._pintar_marcacoes(p)
        p.end()

    # ---- mouse
    def _atualizar_cursor(self, sobre_marcacao=False):
        if self._arrasto and self._arrasto["tipo"] == "mover_mapa":
            forma = Qt.CursorShape.ClosedHandCursor
        elif self._espaco:
            forma = Qt.CursorShape.OpenHandCursor
        elif self.ferramenta == "selecionar":
            forma = Qt.CursorShape.SizeAllCursor if sobre_marcacao else Qt.CursorShape.OpenHandCursor
        elif self.ferramenta == "texto":
            forma = Qt.CursorShape.IBeamCursor
        elif self.ferramenta == "borracha":
            forma = Qt.CursorShape.PointingHandCursor
        else:
            forma = Qt.CursorShape.CrossCursor
        self.setCursor(QCursor(forma))

    def mousePressEvent(self, ev):
        if not self.info:
            return
        self.setFocus()
        pos = ev.position()
        botao = ev.button()
        if self._editor and botao == Qt.MouseButton.LeftButton:
            self._terminar_edicao(salvar=True)
            if self.ferramenta == "texto":
                return            # o clique fora fecha o texto; o próximo começa outro
        if botao in (Qt.MouseButton.MiddleButton, Qt.MouseButton.RightButton) or (
                botao == Qt.MouseButton.LeftButton and self._espaco):
            self._arrasto = {"tipo": "mover_mapa", "ultimo": pos}
            self._atualizar_cursor()
            return
        if botao != Qt.MouseButton.LeftButton:
            return
        mx, my = self.tela_para_mapa(pos)
        f = self.ferramenta
        largura = self.espessura_px / self._escala
        if f == "selecionar":
            alvo = self.marcacao_em(mx, my)
            self._selecionar(alvo["id"] if alvo else None)
            if alvo:
                self._arrasto = {"tipo": "mover_marcacao", "inicio": (mx, my), "original": alvo, "movido": False}
            else:
                self._arrasto = {"tipo": "mover_mapa", "ultimo": pos}
            self._atualizar_cursor(bool(alvo))
        elif f in ("risco", "seta"):
            self._caminho_bruto = [(mx, my)]
            self._rascunho = anot.nova(f, [(mx, my)], self.cor, largura)
            self._arrasto = {"tipo": "desenhar", "ultimo": pos}
        elif f == "linha":
            self._rascunho = anot.nova("linha", [(mx, my), (mx, my)], self.cor, largura)
            self._arrasto = {"tipo": "desenhar", "ultimo": pos}
        elif f == "simbolo":
            self._rascunho = anot.nova("simbolo", [(mx, my)], self.cor, largura, simbolo=self.simbolo,
                                       tamanho=SIMBOLO_PADRAO_PX / self._escala)
            self._arrasto = {"tipo": "simbolo", "inicio": (mx, my)}
        elif f == "texto":
            alvo = self.marcacao_em(mx, my)
            if alvo and alvo["tipo"] == "texto":
                self.editar_texto(alvo)
            else:
                self.escrever_texto(mx, my)
        elif f == "borracha":
            self._arrasto = {"tipo": "apagar", "registrado": False}
            self._apagar_em(mx, my)
        self.update()

    def mouseMoveEvent(self, ev):
        pos = ev.position()
        arr = self._arrasto
        if not arr:
            if self.ferramenta == "selecionar" and self.info:
                self._atualizar_cursor(self.marcacao_em(*self.tela_para_mapa(pos)) is not None)
            return
        mx, my = self.tela_para_mapa(pos)
        tipo = arr["tipo"]
        if tipo == "mover_mapa":
            d = pos - arr["ultimo"]
            arr["ultimo"] = pos
            self.mover(d.x(), d.y())
        elif tipo == "mover_marcacao":
            dx, dy = mx - arr["inicio"][0], my - arr["inicio"][1]
            if not arr["movido"]:
                if math.hypot(dx, dy) * self._escala < 3:
                    return
                self._registrar()
                arr["movido"] = True
            nova = dict(arr["original"])
            nova["pontos"] = [[x + dx, y + dy] for x, y in arr["original"]["pontos"]]
            self.substituir(nova, registrar=False)
        elif tipo == "desenhar":
            r = self._rascunho
            if r["tipo"] == "linha":
                r["pontos"][1] = [mx, my]
            else:
                ultimo = self._caminho_bruto[-1]
                if math.hypot(mx - ultimo[0], my - ultimo[1]) * self._escala >= 1.5:
                    self._caminho_bruto.append((mx, my))
                self._atualizar_rascunho(r)
            self.update()
        elif tipo == "simbolo":
            cx, cy = arr["inicio"]
            lado = 2 * math.hypot(mx - cx, my - cy)
            self._rascunho["tamanho"] = max(SIMBOLO_PADRAO_PX / self._escala * 0.4, lado) \
                if lado * self._escala > 8 else SIMBOLO_PADRAO_PX / self._escala
            self.update()
        elif tipo == "apagar":
            self._apagar_em(mx, my)

    def _atualizar_rascunho(self, r):
        bruto = self._caminho_bruto
        if r["tipo"] == "seta" and self._shift and len(bruto) > 1:
            r["pontos"] = [list(bruto[0]), list(bruto[-1])]
        else:
            r["pontos"] = [list(p) for p in rascunho.suavizar(bruto, 2.0 / self._escala)]

    def mouseReleaseEvent(self, ev):
        arr, self._arrasto = self._arrasto, None
        if not arr:
            return
        tipo = arr["tipo"]
        if tipo == "desenhar" and self._rascunho:
            r, self._rascunho = self._rascunho, None
            if r["tipo"] in ("risco", "seta"):
                self._atualizar_rascunho(r)
            pts = r["pontos"]
            comprimento = sum(math.dist(a, b) for a, b in zip(pts, pts[1:])) * self._escala
            if r["tipo"] == "risco" or comprimento >= 6:   # um clique com o lápis faz um ponto
                self.adicionar(r)
        elif tipo == "simbolo" and self._rascunho:
            r, self._rascunho = self._rascunho, None
            self.adicionar(r)
        self._atualizar_cursor()
        self.update()

    def mouseDoubleClickEvent(self, ev):
        if self.ferramenta == "selecionar" and ev.button() == Qt.MouseButton.LeftButton:
            a = self.marcacao_em(*self.tela_para_mapa(ev.position()))
            if a and a["tipo"] == "texto":
                self._arrasto = None
                self.editar_texto(a)
                return
        super().mouseDoubleClickEvent(ev)

    def wheelEvent(self, ev):
        if not self.info:
            return
        passos = ev.angleDelta().y() or ev.angleDelta().x()
        if passos:
            self.zoom(1.0015 ** passos, ev.position())

    def _apagar_em(self, mx, my):
        alvo = self.marcacao_em(mx, my)
        if not alvo:
            return
        if not self._arrasto["registrado"]:
            self._registrar()
            self._arrasto["registrado"] = True     # um gesto da borracha = um passo de desfazer
        self.remover(alvo["id"], registrar=False)

    # ---- teclado
    def keyPressEvent(self, ev):
        k = ev.key()
        mod = ev.modifiers()
        ctrl = bool(mod & Qt.KeyboardModifier.ControlModifier)
        if k == Qt.Key.Key_Shift:
            self._shift = True
        if k == Qt.Key.Key_Space and not ev.isAutoRepeat():
            self._espaco = True
            self._atualizar_cursor()
        elif ctrl and k == Qt.Key.Key_Z:
            self.refazer() if mod & Qt.KeyboardModifier.ShiftModifier else self.desfazer()
        elif ctrl and k == Qt.Key.Key_Y:
            self.refazer()
        elif k in (Qt.Key.Key_Delete, Qt.Key.Key_Backspace) and self.selecionada:
            self.remover(self.selecionada)
        elif k == Qt.Key.Key_Escape:
            if self._rascunho is None and self._arrasto is None and not self.selecionada:
                self.pediu_sair.emit()
            self._rascunho = None
            self._arrasto = None
            self._selecionar(None)
        elif ctrl and k == Qt.Key.Key_K:
            self.pediu_busca.emit()
        elif k in (Qt.Key.Key_Plus, Qt.Key.Key_Equal):
            self.zoom(1.25)
        elif k == Qt.Key.Key_Minus:
            self.zoom(0.8)
        elif k == Qt.Key.Key_0:
            self.ajustar()
        elif k in self.TECLAS and not ctrl and not self._arrasto:
            self.pediu_ferramenta.emit(self.TECLAS[k])
        else:
            super().keyPressEvent(ev)

    def keyReleaseEvent(self, ev):
        if ev.key() == Qt.Key.Key_Shift:
            self._shift = False
        if ev.key() == Qt.Key.Key_Space and not ev.isAutoRepeat():
            self._espaco = False
            self._atualizar_cursor()
        super().keyReleaseEvent(ev)

    def focusOutEvent(self, ev):
        self._espaco = self._shift = False
        super().focusOutEvent(ev)

    # ---- texto
    def escrever_texto(self, mx, my):
        self._abrir_editor(None, (mx, my), "")

    def editar_texto(self, a):
        self._selecionar(a["id"])
        self.cor = a.get("cor", self.cor)
        self._abrir_editor(a, tuple(a["pontos"][0]), a.get("texto", ""), a["tamanho"])

    def _abrir_editor(self, original, pos, texto, tamanho=None):
        self._terminar_edicao(salvar=True)
        self._editando = {"original": original, "pos": pos,
                          "tamanho": tamanho or self.tamanho_texto_px / self._escala}
        ed = EditorTexto(self)
        ed.setPlainText(texto)
        ed.moveCursor(ed.textCursor().MoveOperation.End)
        ed.confirmar.connect(self._confirmar_texto)
        ed.cancelar.connect(self._cancelar_texto)
        self._editor = ed
        self._reposicionar_editor()
        self.selecao_mudou.emit(original)     # a barra mostra o tamanho deste texto
        ed.show()
        ed.setFocus()
        self.update()

    def _reposicionar_editor(self):
        if self._editor and self._editando:
            x, y = self._editando["pos"]
            self._editor.definir_estilo(self._editando["tamanho"] * self._escala, self.cor)
            pt = self.mapa_para_tela(x, y)
            self._editor.move(int(pt.x()) - 1, int(pt.y()) - 1)

    def tamanho_texto_na_tela(self):
        """Tamanho (px de tela) do texto em edição ou selecionado; None se não há texto."""
        if self._editando:
            return self._editando["tamanho"] * self._escala
        a = self._marcacao(self.selecionada) if self.selecionada else None
        if a and a["tipo"] == "texto":
            return a["tamanho"] * self._escala
        return None

    def _confirmar_texto(self):
        self._terminar_edicao(salvar=True)
        self.setFocus()

    def _cancelar_texto(self):
        self._terminar_edicao(salvar=False)
        self.setFocus()

    def _terminar_edicao(self, salvar):
        ed = self._editor
        if not ed:
            return
        original, (x, y), tamanho = (self._editando[k] for k in ("original", "pos", "tamanho"))
        texto = ed.toPlainText().rstrip()
        self._editor = None
        self._editando = None
        ed._fechando = True
        ed.hide()
        ed.deleteLater()
        if salvar:
            if original is None and texto.strip():
                a = anot.nova("texto", [(x, y)], self.cor, 1.0, texto=texto, tamanho=tamanho)
                self.adicionar(a)
                if self.ferramenta == "selecionar":
                    self._selecionar(a["id"])
            elif original is not None and not texto.strip():
                self.remover(original["id"])
            elif original is not None:
                nova = dict(original)
                nova.update(texto=texto, tamanho=tamanho, cor=self.cor)
                if nova != original:
                    self.substituir(nova)
        self.update()

    def editando_texto(self):
        return self._editor is not None

    def resizeEvent(self, ev):
        super().resizeEvent(ev)
        if self.info and not self._ajustada:
            self.ajustar()
        else:
            self._prender()
