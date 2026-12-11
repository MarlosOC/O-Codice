"""Painel lateral da Teia, em pergaminho: legenda (sem seleção) ou resumo do nó selecionado."""

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import QGridLayout, QHBoxLayout, QVBoxLayout, QWidget

from codice import tema
from codice.deteccao import group_relations, relations_of
from codice.modelo import CATEGORIES, RELATION_GROUPS, category, relation_color
from codice.ui.widgets import (AreaRolavel, Divisoria, PapiroFundo, SwatchLaco, botao, icone,
                          rotulo, rotulo_bloco)

MAX_LACOS = 10


class PainelTeia(PapiroFundo):
    abrir_ficha = Signal(object)   # object, não dict: dict viraria uma cópia
    LARGURA = 286

    def __init__(self, parent=None):
        super().__init__(parent, semente=7)
        self.setFixedWidth(self.LARGURA)
        lay = QVBoxLayout(self)
        lay.setContentsMargins(14, 30, 8, 26)
        self.area = AreaRolavel(margens=(12, 0, 14, 0))
        self.area.layout_.setSpacing(4)
        lay.addWidget(self.area)

    def mostrar_legenda(self):
        self.area.limpar()
        L = self.area.layout_
        rotulo_bloco("teia do destino", L, 120)
        L.addWidget(rotulo("Clique num nó para ver os detalhes e destacar suas conexões; "
                           "clique duas vezes para abrir a ficha.\n\n"
                           "Arraste o espaço vazio para girar a estrutura em 3D — os nós continuam "
                           "se ajustando sozinhos. Use a roda do mouse para aproximar/afastar.",
                           "textoSuave", wrap=True))
        L.addSpacing(14)
        rotulo_bloco("laços", L, 120)
        grade = QGridLayout()
        grade.setHorizontalSpacing(12)
        grade.setVerticalSpacing(5)
        for i, g in enumerate(RELATION_GROUPS):
            grade.addLayout(_par(SwatchLaco(g["color"]), rotulo(g["label"])), i // 2, i % 2)
        L.addLayout(grade)
        L.addSpacing(14)
        rotulo_bloco("categorias", L, 120)
        grade = QGridLayout()
        grade.setHorizontalSpacing(12)
        grade.setVerticalSpacing(5)
        for i, c in enumerate(CATEGORIES):  # uma coluna: "Personagens de Jogadores" não cabe em duas
            grade.addLayout(_par(icone(tema.icone_categoria(c["key"])), rotulo(c["label"])), i, 0)
        L.addLayout(grade)
        L.addStretch(1)

    def mostrar_entrada(self, entradas, entrada):
        self.area.limpar()
        L = self.area.layout_
        cat = category(entrada.get("category"))
        topo = rotulo(cat["label"].lower(), "rotuloBloco")
        topo.setStyleSheet(f"color: {cat['ink']};")
        L.addLayout(_par(icone(tema.icone_categoria(cat["key"])), topo))
        L.addWidget(rotulo(entrada.get("name", ""), "nomePainel", wrap=True))
        if entrada.get("summary"):
            L.addWidget(rotulo(entrada["summary"], "resumo", wrap=True))

        # só laços com as duas pontas cadastradas, que são os que viram linha na Teia
        rels = [r for r in relations_of(entradas, entrada) if r["other"]]
        if rels:
            n = len(rels)
            L.addSpacing(10)
            rotulo_bloco(f"{n} {'laço' if n == 1 else 'laços'}", L, 120)
            mostrados = 0
            for texto, grupo in group_relations(rels):
                if mostrados >= MAX_LACOS:
                    break
                L.addSpacing(4)
                L.addLayout(_par(SwatchLaco(relation_color(grupo[0]["type"]), 16, 10), rotulo(texto, "rotuloGrupo")))
                for r in grupo[:MAX_LACOS - mostrados]:
                    L.addLayout(_par(icone(tema.icone_categoria(r["category"], px=14)), rotulo(r["name"]),
                                     recuo=22))
                    mostrados += 1
            if n > mostrados:
                L.addWidget(rotulo(f"… e mais {n - mostrados}", "textoSuave"))
        L.addSpacing(16)
        L.addWidget(botao("Abrir ficha completa", lambda: self.abrir_ficha.emit(entrada), "primario"))
        L.addStretch(1)


def _par(a, b, recuo=0):
    lay = QHBoxLayout()
    lay.setContentsMargins(recuo, 0, 0, 0)
    lay.setSpacing(7)
    lay.addWidget(a, 0, Qt.AlignmentFlag.AlignVCenter)
    lay.addWidget(b, 1)
    return lay
