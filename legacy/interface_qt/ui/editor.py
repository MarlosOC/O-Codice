"""Nova Inscrição / Reescrever Inscrição: o formulário de uma entrada, com o editor de laços
e, para Personagens de Jogadores, a folha de personagem."""

from PySide6.QtCore import QStringListModel, Qt
from PySide6.QtGui import QStandardItem, QStandardItemModel
from PySide6.QtWidgets import (QComboBox, QCompleter, QFrame, QGridLayout, QHBoxLayout,
                               QInputDialog, QLineEdit, QMessageBox, QPlainTextEdit, QPushButton,
                               QVBoxLayout, QWidget)

from codice import tema
from codice.dados import find_entry, new_id, now_iso
from codice.deteccao import merge_relation, normalize_text, relations_of
from codice.modelo import (CAT_KEYS, CATEGORIES, CLASSES_PADRAO, DEFAULT_CATEGORY, DEFAULT_RELATION,
                      PJ_CATEGORY, PJ_FILIACAO_CATEGORIA_PADRAO, RACAS_PADRAO, RELATION_TYPES,
                      category, rel_type)
from codice.pj import pj_de, sessoes_conhecidas, ultima_sessao, valores_usados
from codice.ui.widgets import AreaRolavel, Divisoria, JanelaPergaminho, botao, linha, rotulo

PAPEL_NORMALIZADO = Qt.ItemDataRole.UserRole + 1


def combo_categorias(atual=None):
    """Seletor de categoria com os ícones."""
    cb = QComboBox()
    for c in CATEGORIES:
        cb.addItem(tema.qicon_categoria(c["key"]), c["label"], c["key"])
    if atual:
        cb.setCurrentIndex(max(0, cb.findData(atual)))
    return cb


def combo_tipos(atual=DEFAULT_RELATION):
    cb = QComboBox()
    for t in RELATION_TYPES:
        cb.addItem(t["label"], t["key"])
    cb.setCurrentIndex(max(0, cb.findData(atual)))
    return cb


class CompletadorSemAcento(QCompleter):
    """Completa comparando sem acentos e sem maiúsculas ("aguas" acha "Águas Profundas"),
    mas mostra e insere o texto original."""

    def __init__(self, modelo, parent=None):
        super().__init__(modelo, parent)
        self.setCompletionRole(PAPEL_NORMALIZADO)
        self.setFilterMode(Qt.MatchFlag.MatchContains)
        self.setCaseSensitivity(Qt.CaseSensitivity.CaseInsensitive)
        self.setCompletionMode(QCompleter.CompletionMode.PopupCompletion)
        self.setMaxVisibleItems(10)
        self.popup().setObjectName("popupCompletar")

    def splitPath(self, caminho):
        return [normalize_text(caminho)]

    def pathFromIndex(self, indice):
        return indice.data(Qt.ItemDataRole.DisplayRole)


def modelo_alvos(entradas):
    """Modelo com "Nome · Categoria" de cada entrada (com ícone), para o alvo de um laço."""
    modelo = QStandardItemModel()
    for e in sorted(entradas, key=lambda e: normalize_text(e.get("name", ""))):
        cat = category(e.get("category"))
        texto = f'{e["name"]} · {cat["label"]}'
        item = QStandardItem(tema.qicon_categoria(cat["key"]), texto)
        item.setData(normalize_text(texto), PAPEL_NORMALIZADO)
        item.setData(e["id"], Qt.ItemDataRole.UserRole)
        modelo.appendRow(item)
    return modelo


def modelo_textos(textos, icone=None):
    """Modelo simples de textos (com busca sem acento), para autocompletar campos livres."""
    modelo = QStandardItemModel()
    for t in textos:
        item = QStandardItem(icone, t) if icone is not None else QStandardItem(t)
        item.setData(normalize_text(t), PAPEL_NORMALIZADO)
        modelo.appendRow(item)
    return modelo


def combo_livre(modelo, texto="", placeholder=""):
    """QComboBox editável com autocompletar sem acento; aceita texto que não está na lista."""
    cb = QComboBox()
    cb.setEditable(True)
    cb.setInsertPolicy(QComboBox.InsertPolicy.NoInsert)
    # sem isto o combo pede a largura do item mais longo da lista e estoura a janela
    cb.setSizeAdjustPolicy(QComboBox.SizeAdjustPolicy.AdjustToMinimumContentsLengthWithIcon)
    cb.setMinimumContentsLength(10)
    cb.setModel(modelo)
    cb.setCompleter(CompletadorSemAcento(modelo, cb))
    cb.setCurrentIndex(-1)
    cb.setEditText(texto)
    if placeholder:
        cb.lineEdit().setPlaceholderText(placeholder)
    return cb


def linha_sessao(texto, placeholder, sessoes):
    campo = QLineEdit(texto)
    campo.setPlaceholderText(placeholder)
    comp = QCompleter(sessoes, campo)
    comp.setCaseSensitivity(Qt.CaseSensitivity.CaseInsensitive)
    comp.setFilterMode(Qt.MatchFlag.MatchContains)
    comp.popup().setObjectName("popupCompletar")
    campo.setCompleter(comp)
    return campo


class CampoAlvo(QWidget):
    """Entrada alvo (autocompletar com as entradas existentes) + categoria, que só aparece
    quando o nome digitado não é de nenhuma entrada cadastrada."""

    def __init__(self, editor, nome="", cat=None, categoria_padrao=DEFAULT_CATEGORY):
        super().__init__()
        self.editor = editor
        lay = QHBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(6)
        self.alvo = combo_livre(editor.modelo_alvos, placeholder="entrada (comece a digitar)")
        self.categoria = combo_categorias(categoria_padrao)
        self.categoria.setFixedWidth(146)
        self.categoria.setToolTip("Categoria do nome ainda não cadastrado")
        lay.addWidget(self.alvo, 1)
        lay.addWidget(self.categoria)
        self.alvo.editTextChanged.connect(self._atualizar_categoria)
        if nome:
            alvo = find_entry(editor.codice.entradas, nome, cat)
            if alvo and alvo is not editor.entrada:
                self.alvo.setEditText(f'{alvo["name"]} · {category(alvo["category"])["label"]}')
            else:
                self.alvo.setEditText(nome)
                self.categoria.setCurrentIndex(max(0, self.categoria.findData(cat)))
        self._atualizar_categoria()

    def _atualizar_categoria(self, *_):
        texto = self.alvo.currentText().strip()
        self.categoria.setVisible(bool(texto) and self.editor.resolver_alvo(texto) is None)

    def valor(self):
        """(nome, categoria) do alvo, ou None se estiver vazio."""
        texto = " ".join(self.alvo.currentText().split())
        if not texto:
            return None
        alvo = self.editor.resolver_alvo(texto)
        if alvo:
            return alvo["name"], alvo["category"]
        return texto, self.categoria.currentData() or DEFAULT_CATEGORY


def botao_remover(dica, ao_clicar):
    b = QPushButton("×")
    b.setObjectName("removerLaco")
    b.setFixedSize(30, 28)
    b.setToolTip(dica)
    b.setCursor(Qt.CursorShape.PointingHandCursor)
    b.clicked.connect(ao_clicar)
    return b


class LinhaLaco(QWidget):
    """Uma linha do editor de laços: tipo + entrada alvo (+ categoria, se não cadastrada) + remover."""

    def __init__(self, editor, rel=None):
        super().__init__()
        rel = rel or {}
        lay = QHBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(6)
        self.tipo = combo_tipos(rel_type(rel) if rel else DEFAULT_RELATION)
        self.tipo.setFixedWidth(132)
        self.campo_alvo = CampoAlvo(editor, rel.get("name", ""), rel.get("category"))
        self.alvo, self.categoria = self.campo_alvo.alvo, self.campo_alvo.categoria
        lay.addWidget(self.tipo)
        lay.addWidget(self.campo_alvo, 1)
        lay.addWidget(botao_remover("Remover este laço", lambda: editor.remover_linha(self)))

    def valor(self):
        """{name, category, type} desta linha, ou None se estiver vazia."""
        v = self.campo_alvo.valor()
        if not v:
            return None
        return {"name": v[0], "category": v[1], "type": self.tipo.currentData() or DEFAULT_RELATION}


class LinhaFiliacao(QFrame):
    """Uma filiação do PJ: alvo, desde, até, nota; botões Encerrar e remover."""

    def __init__(self, editor, f=None):
        super().__init__()
        self.setObjectName("filiacao")
        self.editor = editor
        f = f or {}
        grade = QGridLayout(self)
        grade.setContentsMargins(8, 6, 8, 6)
        grade.setHorizontalSpacing(6)
        grade.setVerticalSpacing(4)
        self.campo_alvo = CampoAlvo(editor, f.get("name", ""), f.get("category"),
                                    categoria_padrao=PJ_FILIACAO_CATEGORIA_PADRAO)
        self.encerrar = botao("Encerrar", self._encerrar)
        self.encerrar.setToolTip("Marcar a sessão em que a filiação terminou")
        grade.addWidget(self.campo_alvo, 0, 0, 1, 3)
        grade.addWidget(self.encerrar, 0, 3)
        grade.addWidget(botao_remover("Remover esta filiação", lambda: editor.remover_filiacao(self)), 0, 4)
        self.desde = linha_sessao(f.get("desde", ""), "desde (sessão)", editor.sessoes)
        self.ate = linha_sessao(f.get("ate", ""), "até (se encerrada)", editor.sessoes)
        self.nota = QLineEdit(f.get("nota", ""))
        self.nota.setPlaceholderText("nota")
        grade.addWidget(self.desde, 1, 0)
        grade.addWidget(self.ate, 1, 1)
        grade.addWidget(self.nota, 1, 2, 1, 3)
        grade.setColumnStretch(0, 2)
        grade.setColumnStretch(1, 2)
        grade.setColumnStretch(2, 3)

    def _encerrar(self):
        atual = self.ate.text().strip() or ultima_sessao(self.editor.codice.entradas)
        texto, ok = QInputDialog.getText(self, "Encerrar filiação", "Encerrada em qual sessão?", text=atual)
        if ok and texto.strip():
            self.ate.setText(texto.strip())

    def valor(self):
        v = self.campo_alvo.valor()
        if not v:
            return None
        return {"name": v[0], "category": v[1], "desde": self.desde.text().strip(),
                "ate": self.ate.text().strip(), "nota": self.nota.text().strip()}


class SecaoPJ(QWidget):
    """Folha de personagem no editor: raça, classe, terra natal, história e filiações."""

    def __init__(self, editor, entrada):
        super().__init__()
        self.editor = editor
        pj = pj_de(entrada or {})
        todos = editor.codice.entradas
        L = QVBoxLayout(self)
        L.setContentsMargins(0, 10, 0, 0)
        L.setSpacing(3)
        L.addWidget(rotulo("folha de personagem", "rotuloBloco"))
        L.addWidget(Divisoria("⚜", largura=150))

        def sugestoes(campo, padrao):
            usados = valores_usados(todos, campo)
            vistos = {normalize_text(v) for v in usados}
            return usados + [p for p in padrao if normalize_text(p) not in vistos]

        self.raca = combo_livre(modelo_textos(sugestoes("raca", RACAS_PADRAO)), pj["raca"], "raça")
        self.classe = combo_livre(modelo_textos(sugestoes("classe", CLASSES_PADRAO)), pj["classe"], "classe")
        grade = QGridLayout()
        grade.setHorizontalSpacing(10)
        grade.setVerticalSpacing(3)
        grade.addWidget(rotulo("Raça", "rotuloCampo"), 0, 0)
        grade.addWidget(rotulo("Classe", "rotuloCampo"), 0, 1)
        grade.addWidget(self.raca, 1, 0)
        grade.addWidget(self.classe, 1, 1)
        L.addLayout(grade)

        locais = sorted((e["name"] for e in todos if e.get("category") == "local"), key=normalize_text)
        L.addSpacing(6)
        L.addWidget(rotulo("Natural de (local de nascimento — pode ser um lugar ainda não cadastrado)",
                           "rotuloCampo", wrap=True))
        self.nascimento = combo_livre(modelo_textos(locais, tema.qicon_categoria("local")),
                                      pj["nascimento"], "local de nascimento")
        L.addWidget(self.nascimento)

        L.addSpacing(6)
        L.addWidget(rotulo("História (a origem do personagem)", "rotuloCampo"))
        self.historia = _texto(pj["historia"], 6)
        L.addWidget(self.historia)

        L.addSpacing(6)
        L.addWidget(rotulo("Filiações — facções e outros vínculos, com a sessão de entrada e, se acabou, "
                           "a de saída", "rotuloCampo", wrap=True))
        self.caixa_filiacoes = QVBoxLayout()
        self.caixa_filiacoes.setSpacing(4)
        L.addLayout(self.caixa_filiacoes)
        self.filiacoes = []
        for f in pj["filiacoes"]:
            self.adicionar(f)
        L.addLayout(linha(botao("+ adicionar filiação", lambda: self.adicionar().campo_alvo.alvo.setFocus()),
                          None, margens=(0, 4, 0, 0)))

    def adicionar(self, f=None):
        ln = LinhaFiliacao(self.editor, f)
        self.filiacoes.append(ln)
        self.caixa_filiacoes.addWidget(ln)
        return ln

    def remover(self, ln):
        self.filiacoes.remove(ln)
        ln.deleteLater()

    def valor(self):
        return {
            "raca": " ".join(self.raca.currentText().split()),
            "classe": " ".join(self.classe.currentText().split()),
            "nascimento": " ".join(self.nascimento.currentText().split()),
            "historia": self.historia.toPlainText().strip(),
            "filiacoes": [v for v in (ln.valor() for ln in self.filiacoes) if v],
        }


class Editor(JanelaPergaminho):
    def __init__(self, janela, entrada=None):
        self.nova = entrada is None
        super().__init__(janela, "Nova Inscrição" if self.nova else "Reescrever Inscrição", 620, 840)
        self.janela = janela
        self.codice = janela.codice
        self.entrada = entrada
        self.corpo.setContentsMargins(32, 22, 24, 20)

        outras = [e for e in self.codice.entradas if e is not entrada and e.get("id")]
        self.modelo_alvos = modelo_alvos(outras)
        self.sessoes = QStringListModel(sessoes_conhecidas(self.codice.entradas))
        self._por_texto = {f'{e["name"]} · {category(e["category"])["label"]}': e for e in outras}
        self._por_nome = {}
        for e in outras:
            self._por_nome.setdefault(" ".join(normalize_text(e["name"]).split()), []).append(e)

        area = AreaRolavel(margens=(0, 0, 12, 0))
        F = area.layout_
        F.setSpacing(3)
        self.corpo.addWidget(area, 1)

        def campo(texto, widget):
            F.addSpacing(8)
            F.addWidget(rotulo(texto, "rotuloCampo", wrap=True))
            F.addWidget(widget)
            return widget

        e = entrada or {}
        self.categoria = campo("Categoria", combo_categorias(e.get("category", CAT_KEYS[0])))
        self.nome = campo("Nome", QLineEdit(e.get("name", "")))
        self.apelidos = campo("Outros nomes (apelidos, títulos — separados por vírgula; usados para sugerir laços)",
                              QLineEdit(", ".join(e.get("aliases") or [])))
        self.resumo = campo("Resumo (estado atual)", _texto(e.get("summary", ""), 3))
        self.tags = campo("Tags (separadas por vírgula)", QLineEdit(", ".join(e.get("tags", []))))

        # folha de personagem: só para Personagens de Jogadores
        self.secao_pj = SecaoPJ(self, entrada)
        F.addWidget(self.secao_pj)
        self.categoria.currentIndexChanged.connect(self._mostrar_secao_pj)
        self._mostrar_secao_pj()

        self.sessao = campo("Sessão/data (opcional, para o novo registro abaixo)",
                            linha_sessao("", "", self.sessoes))
        self.registro = campo("Primeiro registro do histórico" if self.nova
                              else "Adicionar novo registro ao histórico (opcional)", _texto("", 3))

        # ---- editor de laços
        F.addSpacing(8)
        F.addWidget(rotulo("Laços — escolha o tipo e a entrada (pode digitar um nome ainda não cadastrado)",
                           "rotuloCampo", wrap=True))
        self.linhas_box = QVBoxLayout()
        self.linhas_box.setSpacing(4)
        F.addLayout(self.linhas_box)
        self.linhas = []
        for rel in e.get("related", []):
            if isinstance(rel, dict) and rel.get("name"):
                self.adicionar_linha(rel)
        F.addLayout(linha(botao("+ adicionar laço", self._nova_linha_com_foco), None, margens=(0, 4, 0, 0)))

        # laços declarados em outras entradas que apontam para esta (só leitura)
        if entrada:
            entrando = [r for r in relations_of(self.codice.entradas, entrada) if r["direction"] == "in"]
            if entrando:
                F.addSpacing(8)
                F.addWidget(rotulo("Declarados em outras entradas (para mudar, edite a entrada de origem)",
                                   "rotuloCampo", wrap=True))
                for r in entrando:
                    lbl = rotulo(f'{r["label"]}: {r["name"]}', "textoSuave")
                    lbl.setContentsMargins(8, 0, 0, 0)
                    F.addWidget(lbl)
        F.addStretch(1)

        self.corpo.addLayout(linha(None, botao("Salvar", self._salvar, "primario"),
                                   botao("Cancelar", self.reject), margens=(0, 10, 8, 0)))
        self.nome.setFocus()

    def _mostrar_secao_pj(self, *_):
        self.secao_pj.setVisible(self.categoria.currentData() == PJ_CATEGORY)

    # ---- laços
    def resolver_alvo(self, texto):
        """Entrada cadastrada escolhida/digitada na linha, ou None se o nome é novo."""
        texto = " ".join(texto.split())
        if texto in self._por_texto:
            return self._por_texto[texto]
        achadas = self._por_nome.get(normalize_text(texto), [])
        return achadas[0] if len(achadas) == 1 else None

    def adicionar_linha(self, rel=None):
        ln = LinhaLaco(self, rel)
        self.linhas.append(ln)
        self.linhas_box.addWidget(ln)
        return ln

    def _nova_linha_com_foco(self):
        self.adicionar_linha().alvo.setFocus()

    def remover_linha(self, ln):
        self.linhas.remove(ln)
        ln.deleteLater()

    def remover_filiacao(self, ln):
        self.secao_pj.remover(ln)

    # ---- salvar
    def _salvar(self):
        nome = self.nome.text().strip()
        if not nome:
            QMessageBox.warning(self, "Faltou o nome", "Dê um nome para a entrada.")
            return
        categoria = self.categoria.currentData() or CAT_KEYS[0]
        resumo = self.resumo.toPlainText().strip()
        tags = [t.strip() for t in self.tags.text().split(",") if t.strip()]
        apelidos = []
        for a in self.apelidos.text().split(","):
            a = " ".join(a.split())
            if a and normalize_text(a) not in {normalize_text(x) for x in apelidos}:
                apelidos.append(a)
        sessao = self.sessao.text().strip()
        registro = self.registro.toPlainText().strip()
        lacos = []
        for ln in self.linhas:
            v = ln.valor()
            if v:
                merge_relation(lacos, v)
        # o "pj" só é gravado para PJs; se a categoria mudou, o que já existia fica guardado
        pj = self.secao_pj.valor() if categoria == PJ_CATEGORY else None

        if self.nova:
            nova = {
                "id": new_id(), "category": categoria, "name": nome, "summary": resumo,
                "tags": tags, "aliases": apelidos, "related": lacos,
                "log": [{"session": sessao, "text": registro}] if registro else [],
                "createdAt": now_iso(), "updatedAt": now_iso(),
            }
            if pj is not None:
                nova["pj"] = pj
            self.codice.entradas.append(nova)
        else:
            e = self.entrada
            e["category"] = categoria
            e["name"] = nome
            e["summary"] = resumo
            e["tags"] = tags
            e["aliases"] = apelidos
            e["related"] = lacos
            if pj is not None:
                e["pj"] = pj
            e["updatedAt"] = now_iso()
            if registro:
                e.setdefault("log", []).append({"session": sessao, "text": registro})
        self.codice.salvar()
        self.accept()


def _texto(valor, linhas):
    t = QPlainTextEdit(valor)
    t.setTabChangesFocus(True)
    altura = t.fontMetrics().lineSpacing() * linhas + 14
    t.setFixedHeight(altura)
    return t
