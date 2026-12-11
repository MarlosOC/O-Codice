"""Aba Oráculo: perguntas livres sobre a campanha e os livros, respondidas pelo modelo local só com
base nos trechos recuperados, em streaming, com citações clicáveis e os trechos usados à mostra."""

import json

from PySide6.QtCore import Qt, QTimer
from PySide6.QtGui import QAction
from PySide6.QtWidgets import (QComboBox, QHBoxLayout, QLabel, QMenu, QPlainTextEdit, QPushButton,
                               QToolButton, QVBoxLayout, QWidget)

from codice import config, tema
from codice.biblioteca import indice
from codice.biblioteca.trechos import previa
from codice.oraculo import busca, perguntas
from codice.oraculo.ollama import COMO_INSTALAR, Cliente, OllamaErro
from codice.ui.tarefas import rodar
from codice.ui.widgets import AreaRolavel, Chip, Divisoria, Folha, PapiroFundo, botao, linha, rotulo

FONTES = [("ambos", "Campanha e livros", ("campanha", "livros")),
          ("campanha", "Só a campanha", ("campanha",)),
          ("livros", "Só os livros", ("livros",))]
K_TRECHOS = 10

ESTILO_LINKS = (f"a.livro {{ color: {tema.OURO_FOSCO}; text-decoration: none; font-weight: bold; }}"
                f"a.campanha {{ color: #3f7a57; text-decoration: none; font-weight: bold; }}")


class Resposta(Folha):
    """Uma troca: a pergunta, a resposta (que vai chegando) e os trechos usados (recolhível)."""

    def __init__(self, aba, pergunta):
        super().__init__(clicavel=False)
        self.aba = aba
        self.pergunta = pergunta
        self.itens = []
        self.texto = ""
        lay = QVBoxLayout(self)
        lay.setContentsMargins(10, 6, 10, 8)
        lay.setSpacing(4)
        lay.addWidget(rotulo("pergunta", "rotuloBloco"))
        q = rotulo(pergunta, "textoCronica", wrap=True)
        q.setTextInteractionFlags(Qt.TextInteractionFlag.TextSelectableByMouse)
        lay.addWidget(q)
        lay.addWidget(Divisoria("✦", largura=90, tamanho=10))
        self.cab = rotulo("o Oráculo responde", "rotuloBloco")
        lay.addWidget(self.cab)
        self.corpo_resposta = QLabel()
        self.corpo_resposta.setObjectName("textoCronica")
        self.corpo_resposta.setWordWrap(True)
        self.corpo_resposta.setTextFormat(Qt.TextFormat.RichText)
        self.corpo_resposta.setTextInteractionFlags(Qt.TextInteractionFlag.TextBrowserInteraction)
        self.corpo_resposta.linkActivated.connect(aba.abrir_link)
        lay.addWidget(self.corpo_resposta)
        self.aviso = rotulo("", "meta", wrap=True)
        lay.addWidget(self.aviso)
        self.botao_trechos = QToolButton()
        self.botao_trechos.setObjectName("recolher")
        self.botao_trechos.setCheckable(True)
        self.botao_trechos.setVisible(False)
        self.botao_trechos.toggled.connect(self._mostrar_trechos)
        lay.addWidget(self.botao_trechos, 0, Qt.AlignmentFlag.AlignLeft)
        self.caixa_trechos = QWidget()
        self.lay_trechos = QVBoxLayout(self.caixa_trechos)
        self.lay_trechos.setContentsMargins(12, 0, 0, 0)
        self.caixa_trechos.setVisible(False)
        lay.addWidget(self.caixa_trechos)
        self.mostrar("…")

    def mostrar(self, texto_html):
        self.corpo_resposta.setText(f"<style>{ESTILO_LINKS}</style>{texto_html}")

    def definir_itens(self, itens):
        self.itens = itens
        self.botao_trechos.setText(f"▸ trechos usados ({len(itens)})")
        self.botao_trechos.setVisible(bool(itens))
        for it in itens:
            chip = Chip(f"{it['rotulo']} · {perguntas.citacao_legivel(it)}", "chipLaco", clicavel=True)
            href = f"livro:{it['livro_id']}:{it['pag_ini']}" if it["origem"] == "livro" else f"entrada:{it['entrada_id']}"
            chip.clicado.connect(lambda h=href: self.aba.abrir_link(h))
            self.lay_trechos.addLayout(linha(chip, None))
            self.lay_trechos.addWidget(rotulo(previa(it["texto"], 300), "resumo", wrap=True))

    def _mostrar_trechos(self, aberto):
        self.caixa_trechos.setVisible(aberto)
        self.botao_trechos.setText(("▾" if aberto else "▸") + f" trechos usados ({len(self.itens)})")


class AbaOraculo(PapiroFundo):
    def __init__(self, janela, parent=None):
        super().__init__(parent, semente=11)
        self.janela = janela
        self.historico = []          # [(pergunta, resposta em texto)] desta sessão
        self.tarefa = None
        self.livros_marcados = None  # None = todos
        lay = QVBoxLayout(self)
        lay.setContentsMargins(34, 26, 30, 22)
        lay.setSpacing(0)
        lay.addWidget(rotulo("Oráculo", "tituloSecao"))
        lay.addWidget(Divisoria("❦", largura=170), 0, Qt.AlignmentFlag.AlignLeft)
        lay.addWidget(rotulo("Pergunte sobre a sua campanha e os livros. O Oráculo responde só com o que "
                             "encontrar neles, citando as fontes; quando a campanha diverge dos livros, a "
                             "campanha prevalece.", "textoSuave", wrap=True))
        lay.addSpacing(8)

        self.fontes = QComboBox()
        for chave, texto, _ in FONTES:
            self.fontes.addItem(texto, chave)
        self.botao_livros = QToolButton()
        self.botao_livros.setObjectName("menuLivros")
        self.botao_livros.setText("Livros: todos")
        self.botao_livros.setPopupMode(QToolButton.ToolButtonPopupMode.InstantPopup)
        self.menu_livros = QMenu(self.botao_livros)
        self.menu_livros.aboutToShow.connect(self._montar_menu_livros)
        self.botao_livros.setMenu(self.menu_livros)
        self.fontes.currentIndexChanged.connect(
            lambda _: self.botao_livros.setEnabled(self.fontes.currentData() != "campanha"))
        lay.addLayout(linha(rotulo("Consultar:", "rotuloCampo"), self.fontes, self.botao_livros, None,
                            botao("Limpar conversa", self.limpar),
                            botao("Configurar Oráculo", lambda: janela.abrir_config_oraculo()), espaco=8))
        lay.addSpacing(8)

        self.conversa = AreaRolavel(margens=(0, 0, 10, 0))
        self.conversa.layout_.setSpacing(8)
        self.vazio = rotulo("Nenhuma pergunta ainda. Exemplos: \"Quem governa Águas Profundas?\", "
                            "\"O que sabemos sobre os Harpistas?\", \"O que aconteceu na Sessão 3?\"",
                            "textoSuave", wrap=True)
        self.conversa.layout_.addWidget(self.vazio)
        self.conversa.layout_.addStretch(1)
        lay.addWidget(self.conversa, 1)
        lay.addSpacing(8)

        self.campo = QPlainTextEdit()
        self.campo.setPlaceholderText("Escreva a pergunta e tecle Ctrl+Enter (ou clique em Perguntar)…")
        self.campo.setFixedHeight(64)
        self.campo.installEventFilter(self)
        self.botao_perguntar = botao("Perguntar", self.perguntar, "primario")
        self.botao_parar = botao("Parar", self.parar)
        self.botao_parar.setVisible(False)
        lay.addLayout(linha(self.campo, self.botao_parar, self.botao_perguntar, espaco=8))
        self.estado = rotulo("", "meta", wrap=True)
        lay.addWidget(self.estado)

    # ---- teclado: Ctrl+Enter pergunta
    def eventFilter(self, obj, ev):
        from PySide6.QtCore import QEvent
        if obj is self.campo and ev.type() == QEvent.Type.KeyPress and \
                ev.key() in (Qt.Key.Key_Return, Qt.Key.Key_Enter) and ev.modifiers() & Qt.KeyboardModifier.ControlModifier:
            self.perguntar()
            return True
        return super().eventFilter(obj, ev)

    # ---- filtro de livros
    def _montar_menu_livros(self):
        self.menu_livros.clear()
        con = indice.conectar()
        livros = [lv for lv in indice.livros(con) if lv["status"] == "indexado"]
        con.close()
        todos = QAction("Todos os livros", self.menu_livros)
        todos.triggered.connect(lambda: self._definir_livros(None))
        self.menu_livros.addAction(todos)
        self.menu_livros.addSeparator()
        for lv in livros:
            a = QAction(f"{lv['sigla']} — {lv['titulo']}", self.menu_livros)
            a.setCheckable(True)
            a.setChecked(self.livros_marcados is None or lv["id"] in self.livros_marcados)
            a.toggled.connect(lambda marcado, lid=lv["id"], ids=[l["id"] for l in livros]: self._alternar(lid, marcado, ids))
            self.menu_livros.addAction(a)

    def _alternar(self, livro_id, marcado, todos_ids):
        atuais = set(todos_ids) if self.livros_marcados is None else set(self.livros_marcados)
        (atuais.add if marcado else atuais.discard)(livro_id)
        self._definir_livros(None if atuais == set(todos_ids) else atuais)

    def _definir_livros(self, ids):
        self.livros_marcados = ids
        self.botao_livros.setText("Livros: todos" if ids is None else f"Livros: {len(ids)} escolhido(s)")

    # ---- conversa
    def limpar(self):
        self.parar()
        self.historico = []
        self.conversa.limpar()
        self.conversa.layout_.addWidget(self.vazio)
        self.vazio.show()
        self.conversa.layout_.addStretch(1)
        self.estado.setText("Conversa limpa.")

    def parar(self):
        if self.tarefa:
            self.tarefa.cancelar()

    def perguntar(self):
        pergunta = " ".join(self.campo.toPlainText().split())
        if not pergunta or self.tarefa:
            return
        self.campo.clear()
        self.vazio.hide()
        resposta = Resposta(self, pergunta)
        self.conversa.layout_.insertWidget(self.conversa.layout_.count() - 1, resposta)
        QTimer.singleShot(50, lambda: self.conversa.verticalScrollBar().setValue(self.conversa.verticalScrollBar().maximum()))
        fontes = dict((c, f) for c, _, f in FONTES)[self.fontes.currentData()]
        livros_ids = None if self.livros_marcados is None else list(self.livros_marcados)
        dados = json.loads(json.dumps(self.janela.codice.data))
        historico = list(self.historico)
        endereco, modelo = config.obter("ollama_endereco"), config.obter("modelo_conversa")
        contexto = int(config.obter("contexto_tokens"))
        resposta.cab.setText(f"o Oráculo responde · {modelo}")

        def trabalho(cancelar, progresso):
            try:
                cliente = Cliente(endereco)
                cliente.versao()
            except OllamaErro as e:
                return ("sem_ollama", str(e))
            con = indice.conectar()
            try:
                citadas = perguntas.entradas_citadas(dados, pergunta)
                expansoes = [n for e in citadas for n in [e["name"]] + list(e.get("aliases") or [])]
                itens, aviso = busca.buscar(con, pergunta, cliente, expansoes=expansoes, fontes=fontes,
                                            livros_ids=livros_ids, k=K_TRECHOS)
            finally:
                con.close()
            if not itens:
                return ("nada", aviso)
            hist_chars = sum(len(p) + len(r) for p, r in historico[-perguntas.MAX_TROCAS_HISTORICO:])
            rotulados = perguntas.rotular(perguntas.caber(itens, contexto, hist_chars))
            progresso("itens", rotulados, aviso)
            partes = []
            nomes = perguntas.glossario(dados, rotulados)
            for pedaco in cliente.conversar(perguntas.mensagens(pergunta, rotulados, historico, nomes), modelo=modelo,
                                            cancelar=cancelar):
                partes.append(pedaco)
                progresso("texto", "".join(partes), None)
            return ("ok" if not cancelar() else "parado", "".join(partes), rotulados)

        def prog(tipo, valor, aviso):
            if tipo == "itens":
                resposta.definir_itens(valor)
                if aviso:
                    resposta.aviso.setText(aviso)
            else:
                resposta.texto = valor
                resposta.mostrar(perguntas.html_resposta(valor, resposta.itens))

        def pronto(res):
            if res[0] == "sem_ollama":
                resposta.mostrar(f"<p>O Oráculo precisa do Ollama, que não respondeu.</p><p>{COMO_INSTALAR}</p>")
                return
            if res[0] == "nada":
                resposta.mostrar(f"<p>{perguntas.NAO_ENCONTREI}</p>")
                if res[1]:
                    resposta.aviso.setText(res[1])
                return
            texto, rotulados = res[1], res[2]
            resposta.mostrar(perguntas.html_resposta(texto, rotulados) or "<p>(sem resposta)</p>")
            inventadas = perguntas.citacoes_inventadas(texto, rotulados)
            if inventadas:
                resposta.aviso.setText(f"Citações sem trecho correspondente foram removidas: {', '.join(inventadas)}.")
            if res[0] == "parado":
                resposta.aviso.setText((resposta.aviso.text() + " Resposta interrompida.").strip())
            self.historico.append((pergunta, perguntas.texto_simples(texto, rotulados)))

        def fim():
            self.tarefa = None
            self.botao_parar.setVisible(False)
            self.botao_perguntar.setEnabled(True)
            self.estado.setText(f"{len(self.historico)} troca(s) nesta conversa (as últimas "
                                f"{perguntas.MAX_TROCAS_HISTORICO} entram no contexto).")

        self.botao_parar.setVisible(True)
        self.botao_perguntar.setEnabled(False)
        self.estado.setText("Procurando trechos e consultando o modelo…")
        self.tarefa = rodar(trabalho, ao_progresso=prog, ao_concluir=pronto,
                            ao_falhar=lambda msg: resposta.mostrar(f"<p>Erro: {msg}</p>"), ao_terminar=fim)

    def abrir_link(self, href):
        tipo, _, resto = href.partition(":")
        if tipo == "entrada":
            e = self.janela.codice.entrada(resto)
            if e:
                self.janela.abrir_ficha(e)
        elif tipo == "livro":
            livro_id, _, pagina = resto.rpartition(":")
            leitor = self.janela.abrir_leitor(livro_id, int(pagina or 1))
            ultima = self.historico[-1][0] if self.historico else ""
            if leitor and ultima:   # destaca uma palavra da pergunta que esteja na página
                for palavra in sorted(set(ultima.replace("?", " ").split()), key=len, reverse=True):
                    if len(palavra) > 4 and leitor._achar(int(pagina or 1), palavra):
                        leitor.abrir_em(int(pagina or 1), palavra)
                        break
