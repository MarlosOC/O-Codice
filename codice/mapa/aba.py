"""Aba Mapa: a barra de ferramentas em pergaminho, a vista do mapa e a importação da imagem.

A imagem é escolhida uma vez ("Escolher imagem do mapa…") e cortada em blocos em segundo plano;
as marcações são salvas sozinhas, pouco depois de cada mudança, e ao fechar o app.
"""

import os

from PySide6.QtCore import QEvent, QSize, Qt, QTimer
from PySide6.QtWidgets import (QButtonGroup, QComboBox, QFileDialog, QFrame, QHBoxLayout, QLabel,
                               QMenu, QMessageBox, QProgressDialog, QSpinBox, QStackedWidget,
                               QToolButton, QVBoxLayout, QWidget)

from .. import tema
from ..ui.tarefas import rodar
from ..ui.widgets import Divisoria, LayoutFluxo, PapiroFundo, botao, rotulo
from . import anotacoes as anot
from . import blocos, pintura
from .rascunho import SIMBOLOS
from .vista import VistaMapa

NOMES_FERRAMENTAS = {
    "selecionar": ("Selecionar e mover", "V"),
    "risco": ("Risco à mão livre", "R"),
    "linha": ("Linha", "L"),
    "seta": ("Seta", "S"),
    "texto": ("Texto", "T"),
    "simbolo": ("Símbolo", "M"),
    "borracha": ("Borracha", "B"),
}

DICAS = {
    "selecionar": "Clique numa marcação para selecionar · arraste para mover · duplo clique edita o texto · Delete apaga",
    "risco": "Arraste para riscar à mão livre",
    "linha": "Arraste de um ponto a outro",
    "seta": "Arraste o caminho da seta · com Shift, a seta sai reta",
    "texto": "Clique onde quer escrever · Enter confirma · Shift+Enter quebra a linha · Esc cancela",
    "simbolo": "Clique para pôr o símbolo · arraste para escolher o tamanho",
    "borracha": "Clique ou arraste sobre as marcações para apagá-las",
}
DICA_GERAL = "Roda do mouse: zoom · botão direito (ou Espaço): arrastar o mapa"

FILTRO_IMAGENS = "Imagens (*.png *.jpg *.jpeg *.webp *.bmp *.tif *.tiff)"


def _separador():
    s = QFrame()
    s.setObjectName("separadorMapa")
    s.setFixedSize(1, 26)
    return s


def _grupo(*widgets, espaco=2):
    w = QWidget()
    lay = QHBoxLayout(w)
    lay.setContentsMargins(0, 0, 0, 0)
    lay.setSpacing(espaco)
    for x in widgets:
        lay.addWidget(x)
    return w


def _acao(texto, ao_clicar=None, dica=""):
    b = QToolButton()
    b.setObjectName("acaoMapa")
    b.setText(texto)
    b.setToolTip(dica)
    b.setCursor(Qt.CursorShape.PointingHandCursor)
    if ao_clicar:
        b.clicked.connect(ao_clicar)
    return b


class AbaMapa(QWidget):
    def __init__(self, parent=None, ao_voltar=None):
        """ao_voltar: com ele, a barra ganha "Voltar à sala" (o mapa aberto sobre a mesa da sala)."""
        super().__init__(parent)
        self._ao_voltar = ao_voltar
        self.info = None
        self._carregado = False
        self._importando = None
        lay = QVBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(0)

        self.vista = VistaMapa()
        self.barra = self._montar_barra()
        if ao_voltar is not None:
            self.setFocusPolicy(Qt.FocusPolicy.StrongFocus)   # o Esc sem mapa (keyPressEvent)
        lay.addWidget(self.barra)
        linha = QFrame()
        linha.setFixedHeight(1)
        linha.setStyleSheet(f"background: {tema.PERGAMINHO_BORDA};")
        lay.addWidget(linha)

        self.pilha = QStackedWidget()
        self.vazio = self._montar_vazio()
        self.pilha.addWidget(self.vazio)
        self.pilha.addWidget(self.vista)
        lay.addWidget(self.pilha, 1)
        self._montar_sobreposicoes()

        self._timer_salvar = QTimer(self)
        self._timer_salvar.setSingleShot(True)
        self._timer_salvar.setInterval(700)
        self._timer_salvar.timeout.connect(self.salvar_agora)
        self.vista.mudou.connect(self._timer_salvar.start)
        self.vista.escala_mudou.connect(self._escala_mudou)
        self.vista.selecao_mudou.connect(self._selecao_mudou)
        self.vista.historico_mudou.connect(self._historico_mudou)
        self.vista.pediu_ferramenta.connect(self.escolher_ferramenta)
        self.escolher_ferramenta("selecionar")
        self._historico_mudou()
        self._mostrar_estado()

    # ---- montagem
    def _montar_barra(self):
        barra = PapiroFundo(cantoneiras=False, queimado=False, semente=5)
        barra.setObjectName("barraMapa")
        fluxo = LayoutFluxo(barra, espaco_h=8, espaco_v=4)
        fluxo.setContentsMargins(12, 6, 12, 6)

        self._botao_voltar = None
        if self._ao_voltar is not None:
            voltar = _acao("← Voltar à sala", lambda: self._ao_voltar(), "Voltar à biblioteca (Esc)")
            voltar.setObjectName("voltarMapa")
            fluxo.addWidget(voltar)
            fluxo.addWidget(_separador())
            self._botao_voltar = voltar

        self.botoes_ferramenta = {}
        grupo_f = QButtonGroup(self)
        grupo_f.setExclusive(True)
        botoes = []
        for nome, (titulo, tecla) in NOMES_FERRAMENTAS.items():
            b = QToolButton()
            b.setObjectName("ferramentaMapa")
            b.setCheckable(True)
            b.setIcon(pintura.icone_ferramenta(nome))
            b.setIconSize(QSize(24, 24))
            b.setToolTip(f"{titulo} ({tecla})")
            b.setCursor(Qt.CursorShape.PointingHandCursor)
            b.clicked.connect(lambda _=False, n=nome: self.escolher_ferramenta(n))
            grupo_f.addButton(b)
            self.botoes_ferramenta[nome] = b
            botoes.append(b)
        fluxo.addWidget(_grupo(*botoes))

        self.combo_simbolo = QComboBox()
        self.combo_simbolo.setIconSize(QSize(22, 22))
        self.combo_simbolo.setToolTip("Símbolo a pôr no mapa")
        for chave, (nome, _) in SIMBOLOS.items():
            self.combo_simbolo.addItem(pintura.icone_simbolo(chave), nome, chave)
        self.combo_simbolo.activated.connect(self._simbolo_escolhido)
        fluxo.addWidget(self.combo_simbolo)

        fluxo.addWidget(_separador())
        self.botoes_cor = {}
        grupo_c = QButtonGroup(self)
        grupo_c.setExclusive(True)
        cores = []
        for nome, cor in tema.MAPA_TINTAS:
            b = QToolButton()
            b.setObjectName("corMapa")
            b.setCheckable(True)
            b.setIcon(pintura.icone_cor(cor))
            b.setIconSize(QSize(20, 20))
            b.setToolTip(f"Tinta: {nome}")
            b.setCursor(Qt.CursorShape.PointingHandCursor)
            b.clicked.connect(lambda _=False, c=cor: self.vista.definir_cor(c))
            grupo_c.addButton(b)
            self.botoes_cor[cor] = b
            cores.append(b)
        self.botoes_cor[tema.MAPA_TINTAS[0][1]].setChecked(True)
        fluxo.addWidget(_grupo(*cores))

        fluxo.addWidget(_separador())
        self.espessura = QSpinBox()
        self.espessura.setRange(1, 40)
        self.espessura.setValue(self.vista.espessura_px)
        self.espessura.setSuffix(" px")
        self.espessura.setToolTip("Espessura do traço (vale para o próximo traço e para o selecionado)")
        self.espessura.valueChanged.connect(self.vista.definir_espessura)
        fluxo.addWidget(_grupo(rotulo("Traço", "rotuloCampo"), self.espessura, espaco=5))

        self.tamanho_texto = QSpinBox()
        self.tamanho_texto.setRange(6, 240)
        self.tamanho_texto.setValue(self.vista.tamanho_texto_px)
        self.tamanho_texto.setSuffix(" px")
        self.tamanho_texto.setToolTip("Tamanho do texto, como aparece na tela agora "
                                      "(vale para o texto sendo escrito e para o selecionado)")
        self.tamanho_texto.valueChanged.connect(self.vista.definir_tamanho_texto)
        fluxo.addWidget(_grupo(rotulo("Texto", "rotuloCampo"), self.tamanho_texto, espaco=5))

        fluxo.addWidget(_separador())
        self.botao_desfazer = _acao("Desfazer", self.vista.desfazer, "Desfazer (Ctrl+Z)")
        self.botao_refazer = _acao("Refazer", self.vista.refazer, "Refazer (Ctrl+Y)")
        fluxo.addWidget(_grupo(self.botao_desfazer, self.botao_refazer, espaco=4))

        self.botao_menu = _acao("Opções")
        menu = QMenu(self.botao_menu)
        menu.addAction("Trocar imagem do mapa…", self.escolher_imagem)
        menu.addSeparator()
        menu.addAction("Apagar todas as marcações…", self.apagar_todas)
        self.botao_menu.setMenu(menu)
        self.botao_menu.setPopupMode(QToolButton.ToolButtonPopupMode.InstantPopup)
        fluxo.addWidget(self.botao_menu)
        return barra

    def _montar_vazio(self):
        fundo = PapiroFundo(semente=9)
        lay = QVBoxLayout(fundo)
        lay.setContentsMargins(90, 40, 90, 40)
        lay.addStretch(1)
        titulo = rotulo("O Mapa", "tituloSecao")
        titulo.setAlignment(Qt.AlignmentFlag.AlignCenter)
        lay.addWidget(titulo)
        lay.addWidget(Divisoria("⚜", largura=200), 0, Qt.AlignmentFlag.AlignHCenter)
        texto = rotulo("Escolha a imagem do mapa da campanha (PNG ou JPG). Na primeira vez ela é preparada "
                       "para o zoom — com um mapa grande, isso leva alguns segundos. A imagem original "
                       "não é alterada; o Códice guarda uma cópia em blocos na pasta de dados.", "resumo", wrap=True)
        texto.setAlignment(Qt.AlignmentFlag.AlignCenter)
        lay.addWidget(texto)
        lay.addSpacing(14)
        lay.addWidget(botao("Escolher imagem do mapa…", self.escolher_imagem, "primario"), 0,
                      Qt.AlignmentFlag.AlignHCenter)
        self.erro = rotulo("", "erro", wrap=True)
        self.erro.setAlignment(Qt.AlignmentFlag.AlignCenter)
        lay.addWidget(self.erro)
        lay.addStretch(2)
        return fundo

    def _montar_sobreposicoes(self):
        self.zoom = QFrame(self.vista)
        self.zoom.setObjectName("zoomMapa")
        lz = QHBoxLayout(self.zoom)
        lz.setContentsMargins(2, 2, 2, 2)
        lz.setSpacing(0)
        menos = QToolButton()
        menos.setText("−")
        menos.setToolTip("Afastar (−)")
        menos.clicked.connect(lambda: self.vista.zoom(0.8))
        self.rotulo_zoom = QLabel("100%")
        self.rotulo_zoom.setAlignment(Qt.AlignmentFlag.AlignCenter)
        mais = QToolButton()
        mais.setText("+")
        mais.setToolTip("Aproximar (+)")
        mais.clicked.connect(lambda: self.vista.zoom(1.25))
        ajustar = QToolButton()
        ajustar.setText("Ajustar")
        ajustar.setToolTip("Mostrar o mapa inteiro (0)")
        ajustar.clicked.connect(self.vista.ajustar)
        for w in (menos, self.rotulo_zoom, mais, ajustar):
            if isinstance(w, QToolButton):
                w.setCursor(Qt.CursorShape.PointingHandCursor)
            lz.addWidget(w)
        self.dica = QLabel(self.vista)
        self.dica.setObjectName("dicaMapa")
        self.vista.installEventFilter(self)

    def eventFilter(self, obj, ev):
        if obj is self.vista and ev.type() == QEvent.Type.Resize:
            self._posicionar_sobreposicoes()
        return super().eventFilter(obj, ev)

    def _posicionar_sobreposicoes(self):
        m = 12
        self.zoom.adjustSize()
        self.zoom.move(self.vista.width() - self.zoom.width() - m, self.vista.height() - self.zoom.height() - m)
        self.dica.setMaximumWidth(max(120, self.vista.width() - self.zoom.width() - 3 * m))
        self.dica.adjustSize()
        self.dica.move(m, self.vista.height() - self.dica.height() - m)

    # ---- estado
    def ativar(self, ativa):
        if ativa and not self._carregado:
            self.carregar()

    def carregar(self):
        self._carregado = True
        self.info = blocos.carregar_info()
        if self.info:
            self.vista.abrir(self.info, blocos.pasta_blocos())
        self.vista.definir_anotacoes(anot.carregar())
        self._mostrar_estado()

    def _mostrar_estado(self):
        tem = bool(self.info)
        self.pilha.setCurrentWidget(self.vista if tem else self.vazio)
        # sem mapa, as ferramentas ficam desligadas; o "Voltar à sala" não
        for w in self.barra.findChildren(QWidget, options=Qt.FindChildOption.FindDirectChildrenOnly):
            if w is not self._botao_voltar:
                w.setEnabled(tem)

    def keyPressEvent(self, ev):
        # sem mapa (o convite para importar), o Esc também volta à sala
        if ev.key() == Qt.Key.Key_Escape and self._ao_voltar is not None:
            self._ao_voltar()
            return
        super().keyPressEvent(ev)

    def salvar_agora(self):
        self._timer_salvar.stop()
        if not self._carregado:
            return
        try:
            anot.salvar(self.vista.anotacoes)
        except OSError as e:
            QMessageBox.critical(self, "Mapa", f"Não consegui salvar as marcações do mapa:\n{e}")

    # ---- barra
    def escolher_ferramenta(self, nome):
        self.botoes_ferramenta[nome].setChecked(True)
        self.vista.definir_ferramenta(nome)
        self.dica.setText(DICAS[nome] + "\n" + DICA_GERAL)
        self._posicionar_sobreposicoes()

    def _simbolo_escolhido(self, indice):
        self.vista.definir_simbolo(self.combo_simbolo.itemData(indice))
        if not (self.vista.selecionada and self.vista.ferramenta == "selecionar"):
            self.escolher_ferramenta("simbolo")

    def _historico_mudou(self):
        self.botao_desfazer.setEnabled(self.vista.historico.pode_desfazer)
        self.botao_refazer.setEnabled(self.vista.historico.pode_refazer)

    def _escala_mudou(self, escala):
        self.rotulo_zoom.setText(f"{escala * 100:.0f}%" if escala >= 0.1 else f"{escala * 100:.1f}%")
        self._mostrar_tamanho_texto()
        self._posicionar_sobreposicoes()

    def _mostrar_tamanho_texto(self):
        px = self.vista.tamanho_texto_na_tela()
        if px is not None:
            self._valor_sem_sinal(self.tamanho_texto, round(px))
            self.vista.tamanho_texto_px = self.tamanho_texto.value()

    def _selecao_mudou(self, a):
        if not a:
            return
        if a.get("cor") in self.botoes_cor:
            self.botoes_cor[a["cor"]].setChecked(True)
            self.vista.cor = a["cor"]
        if a["tipo"] in ("risco", "linha", "seta", "simbolo"):
            self._valor_sem_sinal(self.espessura, round(a["largura"] * self.vista.escala))
            self.vista.espessura_px = self.espessura.value()
        if a["tipo"] == "simbolo":
            self.combo_simbolo.setCurrentIndex(max(0, self.combo_simbolo.findData(a.get("simbolo"))))
            self.vista.simbolo = a.get("simbolo", "x")
        self._mostrar_tamanho_texto()

    @staticmethod
    def _valor_sem_sinal(spin, valor):
        spin.blockSignals(True)
        spin.setValue(max(spin.minimum(), min(spin.maximum(), valor)))
        spin.blockSignals(False)

    def apagar_todas(self):
        if not self.vista.anotacoes:
            return
        resp = QMessageBox.question(self, "Apagar marcações",
                                    f"Apagar todas as {len(self.vista.anotacoes)} marcações do mapa?\n"
                                    "Dá para desfazer com Ctrl+Z enquanto o app estiver aberto.")
        if resp == QMessageBox.StandardButton.Yes:
            self.vista.apagar_todas()

    # ---- importação da imagem
    def escolher_imagem(self):
        inicio = os.path.join(os.path.expanduser("~"), "Downloads")
        caminho, _ = QFileDialog.getOpenFileName(self, "Escolher imagem do mapa",
                                                 inicio if os.path.isdir(inicio) else "", FILTRO_IMAGENS)
        if caminho:
            self.importar(caminho)

    def importar(self, caminho):
        """Corta a imagem em blocos em segundo plano. Devolve a Tarefa."""
        if not self._carregado:
            self.carregar()
        antigo = self.info
        self.erro.setText("")
        dlg = QProgressDialog("Lendo a imagem do mapa…", "Cancelar", 0, 0, self)
        dlg.setWindowTitle("Mapa")
        dlg.setWindowModality(Qt.WindowModality.WindowModal)
        dlg.setMinimumDuration(0)
        dlg.setAutoClose(False)
        dlg.setAutoReset(False)

        def progresso(feitos, total, etapa):
            dlg.setMaximum(total if feitos else 0)
            dlg.setValue(feitos)
            dlg.setLabelText(f"Preparando o mapa: {etapa}…")

        def pronto(info):
            dlg.close()
            self._importando = None
            if info is None:
                return
            if antigo and (antigo["largura"], antigo["altura"]) != (info["largura"], info["altura"]) \
                    and self.vista.anotacoes:
                resp = QMessageBox.question(
                    self, "Mapa", "A nova imagem tem outro tamanho. Ajustar as marcações à nova escala?\n\n"
                                  "Sim: as marcações acompanham o mapa (mesma imagem em outra resolução).\n"
                                  "Não: as marcações ficam onde estão, em pixels.")
                if resp == QMessageBox.StandardButton.Yes:
                    self._reescalar(info["largura"] / antigo["largura"], info["altura"] / antigo["altura"])
            self.info = info
            self.vista.abrir(info, blocos.pasta_blocos())
            self._mostrar_estado()

        def falhou(msg):
            dlg.close()
            self._importando = None
            self.erro.setText(f"Não consegui preparar o mapa: {msg}")
            QMessageBox.critical(self, "Mapa", f"Não consegui preparar o mapa:\n{msg}")

        tarefa = rodar(lambda cancelar, prog: blocos.gerar_piramide(caminho, cancelar, prog),
                       ao_progresso=progresso, ao_concluir=pronto, ao_falhar=falhou)
        dlg.canceled.connect(tarefa.cancelar)
        dlg.show()
        self._importando = tarefa
        return tarefa

    def _reescalar(self, fx, fy):
        f = (fx + fy) / 2
        novas = []
        for a in self.vista.anotacoes:
            n = dict(a)
            n["pontos"] = [[x * fx, y * fy] for x, y in a["pontos"]]
            n["largura"] = a["largura"] * f
            if "tamanho" in a:
                n["tamanho"] = a["tamanho"] * f
            novas.append(n)
        self.vista.historico.registrar(self.vista.anotacoes)
        self.vista.anotacoes = novas
        self.vista.mudou.emit()
        self._historico_mudou()
