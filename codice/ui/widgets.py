"""Peças visuais reutilizáveis do tema: papiro, couro, ornamentos, cards, chips."""

from PySide6.QtCore import QPoint, QRect, QRectF, QSize, Qt, Signal
from PySide6.QtGui import QColor, QPainter, QPen
from PySide6.QtWidgets import (QDialog, QFrame, QHBoxLayout, QLabel, QLayout, QProxyStyle,
                               QPushButton, QScrollArea, QSizePolicy, QStyle, QVBoxLayout, QWidget)

from .. import tema


# ---------------------------------------------------------------------------
# Estilo: a roda do mouse nunca troca o valor de um QComboBox
# (ela rola a área em volta, em vez de mudar um tipo de laço sem querer)
# ---------------------------------------------------------------------------

class EstiloCodice(QProxyStyle):
    def styleHint(self, hint, option=None, widget=None, returnData=None):
        if hint == QStyle.StyleHint.SH_ComboBox_AllowWheelScrolling:
            return 0
        return super().styleHint(hint, option, widget, returnData)


# ---------------------------------------------------------------------------
# Fundos
# ---------------------------------------------------------------------------

class PapiroFundo(QWidget):
    """Fundo de papiro: três variações de textura misturadas em grade (todas têm as
    mesmas bordas, então não há emenda), bordas escurecidas/levemente queimadas e
    cantoneiras decorativas."""

    ALTURA_QUEIMADO = 34
    OPACIDADE_QUEIMADO = 0.72
    CANTONEIRA_PX = 38

    def __init__(self, parent=None, cantoneiras=True, queimado=True, semente=0):
        super().__init__(parent)
        self._cantoneiras = cantoneiras
        self._queimado = queimado
        self._semente = semente

    def paintEvent(self, event):
        p = QPainter(self)
        p.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform)
        variacoes = [tema.textura(f"papiro_{i}") for i in (1, 2, 3)]
        lado = variacoes[0].width() or 384
        area = event.rect()
        x0, y0 = area.left() // lado, area.top() // lado
        x1, y1 = area.right() // lado, area.bottom() // lado
        for ty in range(y0, y1 + 1):
            for tx in range(x0, x1 + 1):
                h = (tx * 73856093) ^ (ty * 19349663) ^ (self._semente * 83492791)
                p.drawPixmap(tx * lado, ty * lado, variacoes[h % 3])
        if self._queimado:
            self._pintar_queimado(p)
        if self._cantoneiras:
            self._pintar_cantoneiras(p)
        p.end()

    def _pintar_queimado(self, p):
        faixa = tema.textura("queimado")
        if faixa.isNull():
            return
        p.setOpacity(self.OPACIDADE_QUEIMADO)
        w, h = self.width(), self.height()
        alt = self.ALTURA_QUEIMADO
        escala = alt / faixa.height()
        periodo = faixa.width() * escala

        def borda(comprimento):
            # repete a faixa um número inteiro de vezes ("round"): não há corte no fim
            reps = max(1, round(comprimento / periodo))
            passo = comprimento / reps
            for i in range(reps):
                p.drawPixmap(QRectF(i * passo, 0, passo + 0.5, alt), faixa, QRectF(faixa.rect()))

        for angulo, dx, dy, comp in ((0, 0, 0, w), (180, w, h, w), (-90, 0, h, h), (90, w, 0, h)):
            p.save()
            p.translate(dx, dy)
            p.rotate(angulo)
            borda(comp)
            p.restore()
        p.setOpacity(1.0)

    def _pintar_cantoneiras(self, p):
        tam = self.CANTONEIRA_PX
        pix = tema.svg_pixmap("orn_cantoneira", QColor(143, 113, 54, 190), tam)
        m = 9
        w, h = self.width(), self.height()
        for sx, sy, x, y in ((1, 1, m, m), (-1, 1, w - m, m), (1, -1, m, h - m), (-1, -1, w - m, h - m)):
            p.save()
            p.translate(x, y)
            p.scale(sx, sy)
            p.drawPixmap(0, 0, pix)
            p.restore()


def couro(widget, nome="moldura"):
    """Marca um QWidget para receber o fundo de couro do QSS."""
    widget.setObjectName(nome)
    widget.setAttribute(Qt.WidgetAttribute.WA_StyledBackground, True)
    return widget


# ---------------------------------------------------------------------------
# Ornamentos
# ---------------------------------------------------------------------------

ORNAMENTOS = {"⚜": "orn_flor_de_lis", "❦": "orn_hedera", "✦": "orn_estrela"}


class Divisoria(QWidget):
    """Divisória com um ornamento no meio: ───── ⚜ ─────."""

    def __init__(self, glifo="❦", cor_linha=tema.PERGAMINHO_BORDA, cor_glifo=tema.OURO_FOSCO,
                 largura=None, parent=None, tamanho=14):
        super().__init__(parent)
        self._svg = ORNAMENTOS.get(glifo, glifo)
        self._linha = QColor(cor_linha)
        self._cor = QColor(cor_glifo)
        self._tam = tamanho
        self.setFixedHeight(tamanho + 8)
        if largura:
            self.setFixedWidth(largura)
        else:
            self.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Fixed)

    def paintEvent(self, event):
        p = QPainter(self)
        p.setRenderHint(QPainter.RenderHint.Antialiasing)
        w, h = self.width(), self.height()
        meio = h / 2
        folga = self._tam / 2 + 7
        p.setPen(QPen(self._linha, 1))
        p.drawLine(QPoint(0, int(meio)), QPoint(int(w / 2 - folga), int(meio)))
        p.drawLine(QPoint(int(w / 2 + folga), int(meio)), QPoint(w, int(meio)))
        pix = tema.svg_pixmap(self._svg, self._cor, self._tam)
        p.drawPixmap(int(w / 2 - self._tam / 2), int(meio - self._tam / 2), pix)
        p.end()


class SwatchLaco(QWidget):
    """Amostra da cor de um grupo de laço, desenhada sobre o fundo escuro da Teia."""

    def __init__(self, cor, largura=26, altura=12, parent=None):
        super().__init__(parent)
        self._cor = QColor(cor)
        self.setFixedSize(largura, altura)

    def paintEvent(self, event):
        p = QPainter(self)
        p.setRenderHint(QPainter.RenderHint.Antialiasing)
        p.setPen(Qt.PenStyle.NoPen)
        p.setBrush(QColor(tema.TEIA_FUNDO))
        p.drawRoundedRect(QRectF(self.rect()), 2, 2)
        p.setPen(QPen(self._cor, 3, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
        p.drawLine(QPoint(5, self.height() // 2), QPoint(self.width() - 5, self.height() // 2))
        p.end()


def icone(pixmap, parent=None):
    lbl = QLabel(parent)
    lbl.setPixmap(pixmap)
    lbl.setFixedSize(pixmap.deviceIndependentSize().toSize())
    return lbl


def rotulo(texto, nome=None, wrap=False, parent=None):
    lbl = QLabel(texto, parent)
    if nome:
        lbl.setObjectName(nome)
    lbl.setWordWrap(wrap)
    return lbl


def botao(texto, ao_clicar=None, tipo=None, parent=None):
    """Botão sobre pergaminho. tipo: None (secundário), "primario" ou "perigo"."""
    b = QPushButton(texto, parent)
    if tipo:
        b.setObjectName(tipo)
    b.setCursor(Qt.CursorShape.PointingHandCursor)
    if ao_clicar:
        b.clicked.connect(ao_clicar)
    return b


def rotulo_bloco(texto, parent_layout, largura_ornamento=110):
    """Rótulo de bloco em Cinzel com o ornamento ❦ embaixo (ex: "laços", "crônica")."""
    parent_layout.addWidget(rotulo(texto, "rotuloBloco"))
    parent_layout.addWidget(Divisoria("❦", largura=largura_ornamento))


# ---------------------------------------------------------------------------
# Faixa de título e janela-base
# ---------------------------------------------------------------------------

class FaixaTitulo(QWidget):
    def __init__(self, titulo="", parent=None):
        super().__init__(parent)
        couro(self, "faixaTitulo")
        self.layout_ = QVBoxLayout(self)
        self.layout_.setContentsMargins(22, 12, 22, 12)
        self.layout_.setSpacing(0)
        if titulo:
            self.titulo = rotulo(titulo, "tituloJanela")
            self.layout_.addWidget(self.titulo)


class JanelaPergaminho(QDialog):
    """Janela em pergaminho com faixa superior em couro e o título em dourado.
    O conteúdo vai em self.corpo (um QVBoxLayout sobre papiro)."""

    def __init__(self, parent, titulo, largura, altura, modal=True, faixa=None):
        super().__init__(parent)
        self.setWindowTitle(titulo)
        self.resize(largura, altura)
        self.setModal(modal)
        self.setWindowFlag(Qt.WindowType.WindowContextHelpButtonHint, False)
        raiz = QVBoxLayout(self)
        raiz.setContentsMargins(0, 0, 0, 0)
        raiz.setSpacing(0)
        self.faixa = faixa or FaixaTitulo(titulo)
        raiz.addWidget(self.faixa)
        self.fundo = PapiroFundo(semente=sum(map(ord, titulo)))
        raiz.addWidget(self.fundo, 1)
        self.corpo = QVBoxLayout(self.fundo)
        self.corpo.setContentsMargins(34, 26, 34, 24)
        self.corpo.setSpacing(8)


# ---------------------------------------------------------------------------
# Rolagem, cards e chips
# ---------------------------------------------------------------------------

class AreaRolavel(QScrollArea):
    """QScrollArea transparente (o papiro de trás aparece). O conteúdo vai em self.conteudo."""

    def __init__(self, parent=None, margens=(0, 0, 8, 0)):
        super().__init__(parent)
        self.setWidgetResizable(True)
        self.setFrameShape(QFrame.Shape.NoFrame)
        self.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self.viewport().setAutoFillBackground(False)
        self.conteudo = QWidget()
        self.conteudo.setObjectName("conteudoRolavel")
        self.conteudo.setAutoFillBackground(False)
        self.layout_ = QVBoxLayout(self.conteudo)
        self.layout_.setContentsMargins(*margens)
        self.layout_.setSpacing(6)
        self.setWidget(self.conteudo)

    def limpar(self):
        while self.layout_.count():
            item = self.layout_.takeAt(0)
            w = item.widget()
            if w is not None:
                w.hide()           # some na hora; o deleteLater só apaga no próximo ciclo de eventos
                w.deleteLater()
            elif item.layout() is not None:
                _apagar_layout(item.layout())


def _apagar_layout(layout):
    while layout.count():
        item = layout.takeAt(0)
        if item.widget() is not None:
            item.widget().deleteLater()
        elif item.layout() is not None:
            _apagar_layout(item.layout())


class Folha(QFrame):
    """Folha avulsa (card): border-image 9-slice do QSS. Emite clicado ao ser clicada."""
    clicado = Signal()

    def __init__(self, parent=None, clicavel=True):
        super().__init__(parent)
        self.setObjectName("folha")
        if clicavel:
            self.setCursor(Qt.CursorShape.PointingHandCursor)
        self._clicavel = clicavel

    def mouseReleaseEvent(self, event):
        if self._clicavel and event.button() == Qt.MouseButton.LeftButton and self.rect().contains(event.position().toPoint()):
            self.clicado.emit()
        super().mouseReleaseEvent(event)


class Faixa(QWidget):
    """Faixa vertical colorida (lateral dos cards, na cor "tinta" da categoria)."""

    def __init__(self, cor, largura=4, parent=None):
        super().__init__(parent)
        self._cor = QColor(cor)
        self.setFixedWidth(largura)

    def paintEvent(self, event):
        p = QPainter(self)
        p.fillRect(self.rect(), self._cor)
        p.end()


class Chip(QLabel):
    clicado = Signal()

    def __init__(self, texto, nome="chip", clicavel=False, orfao=False, parent=None):
        super().__init__(texto, parent)
        self.setObjectName(nome)
        self.setProperty("clicavel", "true" if clicavel else "false")
        self.setProperty("orfao", "true" if orfao else "false")
        self._clicavel = clicavel
        if clicavel:
            self.setCursor(Qt.CursorShape.PointingHandCursor)

    def mouseReleaseEvent(self, event):
        if self._clicavel and event.button() == Qt.MouseButton.LeftButton:
            self.clicado.emit()
        super().mouseReleaseEvent(event)


class LayoutFluxo(QLayout):
    """Layout que quebra linha quando os itens não cabem (para tags e chips)."""

    def __init__(self, parent=None, espaco_h=6, espaco_v=6):
        super().__init__(parent)
        self._itens = []
        self._h, self._v = espaco_h, espaco_v
        self.setContentsMargins(0, 0, 0, 0)

    def addItem(self, item):
        self._itens.append(item)

    def count(self):
        return len(self._itens)

    def itemAt(self, i):
        return self._itens[i] if 0 <= i < len(self._itens) else None

    def takeAt(self, i):
        return self._itens.pop(i) if 0 <= i < len(self._itens) else None

    def expandingDirections(self):
        return Qt.Orientation(0)

    def hasHeightForWidth(self):
        return True

    def heightForWidth(self, largura):
        return self._arrumar(QRect(0, 0, largura, 0), so_medir=True)

    def setGeometry(self, rect):
        super().setGeometry(rect)
        self._arrumar(rect, so_medir=False)

    def sizeHint(self):
        return self.minimumSize()

    def minimumSize(self):
        tam = QSize()
        for item in self._itens:
            tam = tam.expandedTo(item.minimumSize())
        m = self.contentsMargins()
        return tam + QSize(m.left() + m.right(), m.top() + m.bottom())

    def _arrumar(self, rect, so_medir):
        x, y, altura_linha = rect.x(), rect.y(), 0
        for item in self._itens:
            dica = item.sizeHint()
            prox_x = x + dica.width() + self._h
            if prox_x - self._h > rect.right() and altura_linha > 0:
                x, y = rect.x(), y + altura_linha + self._v
                prox_x = x + dica.width() + self._h
                altura_linha = 0
            if not so_medir:
                item.setGeometry(QRect(QPoint(x, y), dica))
            x = prox_x
            altura_linha = max(altura_linha, dica.height())
        return y + altura_linha - rect.y()


def linha(*widgets, espaco=6, margens=(0, 0, 0, 0)):
    """QHBoxLayout com os widgets dados (None vira um stretch)."""
    lay = QHBoxLayout()
    lay.setContentsMargins(*margens)
    lay.setSpacing(espaco)
    for w in widgets:
        if w is None:
            lay.addStretch(1)
        elif isinstance(w, QLayout):
            lay.addLayout(w)
        else:
            lay.addWidget(w)
    return lay
