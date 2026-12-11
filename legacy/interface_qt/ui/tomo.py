"""Aba Tomo: a lista de entradas como folhas avulsas sobre o papiro."""

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import QHBoxLayout, QVBoxLayout, QWidget

from codice import tema
from codice.dados import entry_matches
from codice.modelo import category
from codice.ui.widgets import (AreaRolavel, Chip, Divisoria, Faixa, Folha, LayoutFluxo, PapiroFundo,
                      icone, rotulo)


class CardEntrada(Folha):
    def __init__(self, entrada, parent=None):
        super().__init__(parent)
        self.entrada = entrada
        cat = category(entrada.get("category"))
        lay = QHBoxLayout(self)
        lay.setContentsMargins(4, 4, 8, 6)
        lay.setSpacing(12)
        lay.addWidget(Faixa(cat["ink"]))

        corpo = QVBoxLayout()
        corpo.setSpacing(3)
        topo = QHBoxLayout()
        topo.setSpacing(8)
        topo.addWidget(icone(tema.icone_categoria(cat["key"])))
        topo.addWidget(rotulo(entrada.get("name", ""), "nomeCard"))
        topo.addStretch(1)
        rot_cat = rotulo(cat["label"].lower(), "rotuloBloco")
        rot_cat.setStyleSheet(f"color: {cat['ink']};")
        topo.addWidget(rot_cat)
        corpo.addLayout(topo)

        if entrada.get("summary"):
            corpo.addWidget(rotulo(entrada["summary"], "resumo", wrap=True))

        tags = entrada.get("tags", [])
        if tags:
            fluxo = LayoutFluxo(espaco_h=5)
            for t in tags[:6]:
                fluxo.addWidget(Chip(t))
            corpo.addSpacing(4)
            corpo.addLayout(fluxo)
        lay.addLayout(corpo, 1)


class AbaTomo(PapiroFundo):
    abrir_entrada = Signal(object)   # object, não dict: dict viraria uma cópia

    def __init__(self, parent=None):
        super().__init__(parent, semente=1)
        lay = QVBoxLayout(self)
        lay.setContentsMargins(34, 26, 30, 22)
        lay.setSpacing(0)
        self.titulo = rotulo("O Códice Completo", "tituloSecao")
        lay.addWidget(self.titulo)
        lay.addWidget(Divisoria("❦", largura=170), 0, Qt.AlignmentFlag.AlignLeft)
        self.meta = rotulo("", "meta")
        lay.addWidget(self.meta)
        lay.addSpacing(10)
        self.lista = AreaRolavel(margens=(0, 0, 10, 0))
        self.lista.layout_.setSpacing(4)
        lay.addWidget(self.lista, 1)
        self.cards = []
        self.vazio = None

    def reconstruir(self, entradas):
        """Recria os cards (chamado quando os dados mudam)."""
        self.lista.limpar()
        self.cards = []
        for e in sorted(entradas, key=lambda e: e.get("name", "").lower()):
            card = CardEntrada(e)
            card.clicado.connect(lambda en=e: self.abrir_entrada.emit(en))
            self.lista.layout_.addWidget(card)
            self.cards.append(card)
        self.vazio = self._estado_vazio()
        self.lista.layout_.addWidget(self.vazio)
        self.lista.layout_.addStretch(1)

    def filtrar(self, filtro, busca):
        """Mostra só os cards da categoria e da busca (sem recriar nada)."""
        self.titulo.setText("O Códice Completo" if filtro == "todos" else category(filtro)["label"])
        visiveis = 0
        for card in self.cards:
            e = card.entrada
            ok = (filtro == "todos" or e.get("category") == filtro) and entry_matches(e, busca)
            card.setVisible(ok)
            visiveis += ok
        self.meta.setText(f"{visiveis} {'entrada' if visiveis == 1 else 'entradas'}")
        self.vazio.setVisible(visiveis == 0)

    def _estado_vazio(self):
        folha = Folha(clicavel=False)
        lay = QVBoxLayout(folha)
        lay.setContentsMargins(10, 16, 10, 18)
        lay.setSpacing(4)
        lay.addWidget(icone(tema.svg_pixmap("orn_hedera", tema.OURO_FOSCO, 22)), 0, Qt.AlignmentFlag.AlignHCenter)
        lay.addWidget(rotulo("Páginas em branco", "tituloVazio"), 0, Qt.AlignmentFlag.AlignHCenter)
        lay.addWidget(rotulo("Crie uma entrada ou importe as anotações da sua sessão.", "textoSuave"),
                      0, Qt.AlignmentFlag.AlignHCenter)
        return folha
