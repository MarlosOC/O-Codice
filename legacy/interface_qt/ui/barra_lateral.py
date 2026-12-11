"""Barra lateral em couro: título do códice, busca, categorias e ações."""

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import QHBoxLayout, QLabel, QLineEdit, QPushButton, QVBoxLayout, QWidget

from codice import tema
from codice.modelo import CATEGORIES
from codice.ui.widgets import Divisoria, couro, icone, rotulo


class ItemNav(QWidget):
    clicado = Signal(str)

    def __init__(self, chave, rotulo_texto, pixmap, parent=None):
        super().__init__(parent)
        self.chave = chave
        self.setObjectName("itemNav")
        self.setAttribute(Qt.WidgetAttribute.WA_StyledBackground, True)
        self.setAttribute(Qt.WidgetAttribute.WA_Hover, True)
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        lay = QHBoxLayout(self)
        lay.setContentsMargins(10, 6, 10, 6)
        lay.setSpacing(9)
        lay.addWidget(icone(pixmap))
        # nomes longos ("Personagens de Jogadores") quebram em duas linhas em vez de serem cortados
        lay.addWidget(rotulo(rotulo_texto, "rotuloNav", wrap=True), 1)
        self.contagem = rotulo("0", "contagemNav")
        lay.addWidget(self.contagem)

    def definir_ativo(self, ativo):
        self.setProperty("ativo", "true" if ativo else "false")
        for w in [self] + self.findChildren(QLabel):
            w.style().unpolish(w)
            w.style().polish(w)

    def mouseReleaseEvent(self, event):
        if event.button() == Qt.MouseButton.LeftButton:
            self.clicado.emit(self.chave)


class TituloCodice(QLabel):
    duplo_clique = Signal()

    def mouseDoubleClickEvent(self, event):
        self.duplo_clique.emit()


class BarraLateral(QWidget):
    filtro_mudou = Signal(str)
    busca_mudou = Signal(str)

    LARGURA = 236

    def __init__(self, janela, parent=None):
        super().__init__(parent)
        self.janela = janela
        couro(self, "barraLateral")
        self.setFixedWidth(self.LARGURA)
        lay = QVBoxLayout(self)
        lay.setContentsMargins(14, 20, 14, 14)
        lay.setSpacing(0)

        self.titulo = TituloCodice()
        self.titulo.setObjectName("tituloCodice")
        self.titulo.setWordWrap(True)
        self.titulo.setCursor(Qt.CursorShape.PointingHandCursor)
        self.titulo.setToolTip("Clique duas vezes para renomear o códice")
        self.titulo.duplo_clique.connect(janela.renomear_codice)
        lay.addWidget(self.titulo)
        lay.addWidget(rotulo("crônicas do reino", "subtituloCodice"))
        lay.addSpacing(8)
        lay.addWidget(Divisoria("⚜", tema.COURO_BORDA, tema.OURO_FOSCO))
        lay.addSpacing(8)

        self.busca = QLineEdit()
        self.busca.setObjectName("busca")
        self.busca.setPlaceholderText("Buscar por nome, tag, texto...")
        self.busca.setClearButtonEnabled(True)
        self.busca.textChanged.connect(self.busca_mudou)
        lay.addWidget(self.busca)
        lay.addSpacing(10)

        self.itens = {}
        itens = [("todos", "Todos", tema.svg_pixmap("orn_estrela", tema.OURO_FOSCO, tema.ICONE_CATEGORIA_PX))]
        itens += [(c["key"], c["label"], tema.icone_categoria(c["key"], sobre_escuro=True)) for c in CATEGORIES]
        for chave, texto, pix in itens:
            item = ItemNav(chave, texto, pix)
            item.clicado.connect(self.filtro_mudou)
            lay.addWidget(item)
            lay.addSpacing(1)
            self.itens[chave] = item

        lay.addStretch(1)
        lay.addWidget(Divisoria("✦", tema.COURO_BORDA, tema.OURO_FOSCO, tamanho=12))
        lay.addSpacing(6)

        def acao(texto, funcao, primaria=False):
            b = QPushButton(texto)
            b.setObjectName("acaoLateralPrimaria" if primaria else "acaoLateral")
            b.setCursor(Qt.CursorShape.PointingHandCursor)
            b.clicked.connect(funcao)
            lay.addWidget(b)
            lay.addSpacing(4)
            return b

        acao("+  Nova entrada", janela.nova_entrada, primaria=True)
        acao("↓  Importar sessão", janela.abrir_importacao)
        self.botao_sugestoes = acao("✧  Laços sugeridos (0)", janela.abrir_sugestoes)
        acao("⇪  Exportar backup", janela.exportar_backup)
        acao("🕐  Histórico de versões", janela.abrir_versoes)
        acao("⌂  Abrir pasta dos dados", janela.abrir_pasta_dados)
        acao("?  Ajuda", janela.abrir_ajuda)

    def atualizar(self, codice, filtro):
        self.titulo.setText(codice.titulo)
        total = len(codice.entradas)
        for chave, item in self.itens.items():
            n = total if chave == "todos" else sum(1 for e in codice.entradas if e.get("category") == chave)
            item.contagem.setText(str(n))
            item.definir_ativo(chave == filtro)
        self.botao_sugestoes.setText(f"✧  Laços sugeridos ({len(codice.sugestoes)})")
