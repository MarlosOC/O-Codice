"""Leitor de PDF integrado (renderização com PyMuPDF): navegação, zoom, busca dentro do livro e
abertura direto numa página com um trecho destacado. Cada livro abre na sua própria janela."""

import pymupdf
from PySide6.QtCore import QRectF, Qt
from PySide6.QtGui import QColor, QImage, QKeySequence, QPainter, QPixmap, QShortcut
from PySide6.QtWidgets import (QHBoxLayout, QLabel, QLineEdit, QScrollArea, QSpinBox, QVBoxLayout,
                               QWidget)

from codice import tema
from codice.biblioteca import armazem
from codice.ui.tarefas import rodar
from codice.ui.widgets import FaixaTitulo, JanelaPergaminho, botao, rotulo

ZOOM_MIN, ZOOM_MAX = 0.4, 4.0
COR_DESTAQUE = QColor(193, 154, 73, 110)        # ouro translúcido
COR_RESULTADO_ATUAL = QColor(201, 88, 74, 120)


def fragmentos_para_destacar(texto, palavras=8):
    """Pedaços de um trecho (do mais longo ao mais curto) para achar na página com search_for:
    o texto extraído raramente bate inteiro com o do PDF (quebras de linha, hifenização)."""
    termos = texto.replace("…", " ").replace("[", " ").replace("]", " ").split()
    if not termos:
        return []
    saida = []
    for n in (palavras, 5, 3):
        if len(termos) >= n:
            saida.append(" ".join(termos[:n]))
    saida.append(" ".join(termos[:2]) if len(termos) >= 2 else termos[0])
    return list(dict.fromkeys(saida))


class Leitor(JanelaPergaminho):
    def __init__(self, janela, livro):
        faixa = FaixaTitulo()
        faixa.layout_.addWidget(rotulo(f'{livro["titulo"]}  ·  {livro["sigla"]}', "tituloJanela"))
        super().__init__(janela, livro["titulo"], 900, 1000, modal=False, faixa=faixa)
        self.setAttribute(Qt.WidgetAttribute.WA_DeleteOnClose)
        self.livro = livro
        self.doc = pymupdf.open(armazem.caminho_pdf(livro))
        self.pagina = 1
        self.zoom = 1.0
        self.ajustar_largura = True
        self.destaques = []          # [(pagina, [Rect], atual?)]
        self.resultados = []         # [(pagina, Rect)] da busca
        self.indice_resultado = -1
        self._busca = None
        self.corpo.setContentsMargins(18, 12, 18, 14)

        barra = QHBoxLayout()
        barra.setSpacing(6)
        barra.addWidget(botao("◀", lambda: self.ir_para(self.pagina - 1)))
        self.campo_pagina = QSpinBox()
        self.campo_pagina.setRange(1, max(1, len(self.doc)))
        self.campo_pagina.setFixedWidth(70)
        self.campo_pagina.editingFinished.connect(lambda: self.ir_para(self.campo_pagina.value()))
        barra.addWidget(self.campo_pagina)
        barra.addWidget(rotulo(f"de {len(self.doc)}", "textoSuave"))
        barra.addWidget(botao("▶", lambda: self.ir_para(self.pagina + 1)))
        barra.addSpacing(12)
        barra.addWidget(botao("−", lambda: self.definir_zoom(self.zoom / 1.2)))
        barra.addWidget(botao("+", lambda: self.definir_zoom(self.zoom * 1.2)))
        barra.addWidget(botao("Ajustar à largura", self._ajustar))
        barra.addStretch(1)
        self.campo_busca = QLineEdit()
        self.campo_busca.setPlaceholderText("Buscar neste livro…")
        self.campo_busca.setClearButtonEnabled(True)
        self.campo_busca.setFixedWidth(220)
        self.campo_busca.returnPressed.connect(self.buscar)
        barra.addWidget(self.campo_busca)
        barra.addWidget(botao("▲", lambda: self.ir_resultado(-1)))
        barra.addWidget(botao("▼", lambda: self.ir_resultado(+1)))
        self.rotulo_busca = rotulo("", "meta")
        self.rotulo_busca.setMinimumWidth(90)
        barra.addWidget(self.rotulo_busca)
        self.corpo.addLayout(barra)

        self.area = QScrollArea()
        self.area.setWidgetResizable(False)
        self.area.setAlignment(Qt.AlignmentFlag.AlignHCenter)
        self.area.setStyleSheet(f"QScrollArea {{ background: {tema.COURO}; border: 1px solid {tema.COURO_BORDA}; }}")
        self.imagem = QLabel()
        self.imagem.setStyleSheet("background: transparent;")
        self.area.setWidget(self.imagem)
        self.corpo.addWidget(self.area, 1)
        self.aviso = rotulo("", "meta")
        self.corpo.addWidget(self.aviso)

        QShortcut(QKeySequence(Qt.Key.Key_PageDown), self, lambda: self.ir_para(self.pagina + 1))
        QShortcut(QKeySequence(Qt.Key.Key_PageUp), self, lambda: self.ir_para(self.pagina - 1))
        QShortcut(QKeySequence.StandardKey.Find, self, self.campo_busca.setFocus)
        self.ir_para(1)

    # ---- navegação
    def abrir_em(self, pagina, destaque=None):
        """Vai para a página e destaca o trecho (se for encontrado nela)."""
        self.destaques = []
        if destaque:
            rects = self._achar(pagina, destaque)
            if rects:
                self.destaques.append((pagina, rects))
                self.aviso.setText("")
            else:
                self.aviso.setText("O trecho citado está nesta página (não deu para destacá-lo exatamente).")
        self.ir_para(pagina, rolar_para=self.destaques[0][1][0] if self.destaques else None)
        self.raise_()
        self.activateWindow()

    def _achar(self, pagina, texto):
        page = self.doc[pagina - 1]
        for frag in fragmentos_para_destacar(texto):
            rects = page.search_for(frag)
            if rects:
                return rects
        return []

    def ir_para(self, pagina, rolar_para=None):
        self.pagina = max(1, min(len(self.doc), pagina))
        self.campo_pagina.blockSignals(True)
        self.campo_pagina.setValue(self.pagina)
        self.campo_pagina.blockSignals(False)
        self._desenhar(rolar_para)

    def definir_zoom(self, zoom):
        self.ajustar_largura = False
        self.zoom = max(ZOOM_MIN, min(ZOOM_MAX, zoom))
        self._desenhar()

    def _ajustar(self):
        self.ajustar_largura = True
        self._desenhar()

    def resizeEvent(self, e):
        super().resizeEvent(e)
        if self.ajustar_largura and hasattr(self, "imagem"):
            self._desenhar(manter_rolagem=True)

    def _desenhar(self, rolar_para=None, manter_rolagem=False):
        page = self.doc[self.pagina - 1]
        if self.ajustar_largura:
            disponivel = max(200, self.area.viewport().width() - 24)
            self.zoom = max(ZOOM_MIN, min(ZOOM_MAX, disponivel / page.rect.width))
        dpr = self.devicePixelRatioF()
        pix = page.get_pixmap(matrix=pymupdf.Matrix(self.zoom * dpr, self.zoom * dpr), alpha=False)
        img = QImage(pix.samples, pix.width, pix.height, pix.stride, QImage.Format.Format_RGB888).copy()
        qpix = QPixmap.fromImage(img)
        qpix.setDevicePixelRatio(dpr)
        marcas = [(r, COR_DESTAQUE) for p, rects in self.destaques if p == self.pagina for r in rects]
        for i, (p, r) in enumerate(self.resultados):
            if p == self.pagina:
                marcas.append((r, COR_RESULTADO_ATUAL if i == self.indice_resultado else COR_DESTAQUE))
        if marcas:
            pintor = QPainter(qpix)
            pintor.setPen(Qt.PenStyle.NoPen)
            for r, cor in marcas:
                pintor.setBrush(cor)
                pintor.drawRect(QRectF(r.x0 * self.zoom - 1, r.y0 * self.zoom - 1,
                                       r.width * self.zoom + 2, r.height * self.zoom + 2))
            pintor.end()
        self.imagem.setPixmap(qpix)
        self.imagem.resize(qpix.deviceIndependentSize().toSize())
        if rolar_para is not None:
            self.area.verticalScrollBar().setValue(int(max(0, rolar_para.y0 * self.zoom - 120)))
        elif not manter_rolagem:
            self.area.verticalScrollBar().setValue(0)

    # ---- busca dentro do livro (em segundo plano)
    def buscar(self):
        termo = self.campo_busca.text().strip()
        if self._busca:
            self._busca.cancelar()
        self.resultados, self.indice_resultado = [], -1
        if not termo:
            self.rotulo_busca.setText("")
            self._desenhar()
            return
        caminho = armazem.caminho_pdf(self.livro)
        self.rotulo_busca.setText("buscando…")

        def trabalho(cancelar, progresso):
            doc = pymupdf.open(caminho)   # documento próprio: o PyMuPDF não é seguro entre threads
            achados = []
            try:
                for i, page in enumerate(doc):
                    if cancelar():
                        return None
                    achados += [(i + 1, r) for r in page.search_for(termo)]
                    if i % 20 == 0:
                        progresso(i + 1, len(doc))
            finally:
                doc.close()
            return achados

        self._busca = rodar(trabalho, ao_progresso=lambda a, t: self.rotulo_busca.setText(f"buscando… {a}/{t}"),
                            ao_concluir=self._busca_pronta)

    def _busca_pronta(self, achados):
        if achados is None:
            return
        self.resultados = achados
        if not achados:
            self.rotulo_busca.setText("nada encontrado")
            self._desenhar()
            return
        self.indice_resultado = -1
        self.ir_resultado(+1)

    def ir_resultado(self, passo):
        if not self.resultados:
            return
        self.indice_resultado = (self.indice_resultado + passo) % len(self.resultados)
        pagina, rect = self.resultados[self.indice_resultado]
        self.rotulo_busca.setText(f"{self.indice_resultado + 1} de {len(self.resultados)}")
        self.ir_para(pagina, rolar_para=rect)

    def closeEvent(self, e):
        if self._busca:
            self._busca.cancelar()
        self.doc.close()
        super().closeEvent(e)
