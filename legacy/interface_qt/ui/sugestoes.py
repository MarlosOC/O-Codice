"""Laços Sugeridos: aprovar (com tipo e direção) ou recusar cada sugestão."""

from PySide6.QtCore import Qt
from PySide6.QtWidgets import QGridLayout, QHBoxLayout, QVBoxLayout, QWidget

from codice import tema
from codice.dados import now_iso
from codice.deteccao import chave_sugestao_livro, merge_relation
from codice.modelo import COOCCURRENCE_MIN_SESSIONS, DEFAULT_RELATION, category
from .editor import combo_tipos
from codice.ui.widgets import AreaRolavel, Chip, Folha, JanelaPergaminho, botao, icone, linha, rotulo

ORIGENS = {"menção": "menção no texto", "coocorrência": "coocorrência em sessões",
           "ambas": "menção no texto + coocorrência em sessões", "livros": "livros (Segundo os livros)"}


def _bloco_entrada(e, nao_registrado=False):
    cat = category(e.get("category"))
    caixa = QVBoxLayout()
    caixa.setSpacing(0)
    nome = rotulo(e.get("name", "") + (" (não registrado)" if nao_registrado else ""), "nomeCard", wrap=True)
    nome.setMaximumWidth(190)
    caixa.addWidget(nome)
    rot = rotulo(cat["label"].lower(), "rotuloBloco")
    rot.setStyleSheet(f"color: {cat['ink']};")
    caixa.addLayout(linha(icone(tema.icone_categoria(cat["key"], px=14)), rot, None, espaco=4))
    return caixa


class CardSugestao(Folha):
    def __init__(self, janela_sugestoes, sugestao):
        super().__init__(clicavel=False)
        self.jan = janela_sugestoes
        self.sugestao = sugestao
        self.a, self.b = sugestao["a"], sugestao["b"]
        self.tipo = sugestao.get("tipo") or DEFAULT_RELATION
        self.lay = QVBoxLayout(self)
        self.lay.setContentsMargins(10, 6, 10, 8)
        self.lay.setSpacing(3)
        self._montar()

    def _montar(self):
        while self.lay.count():
            item = self.lay.takeAt(0)
            if item.widget():
                item.widget().deleteLater()
            elif item.layout():
                _limpar(item.layout())
        codice = self.jan.codice
        a, b = codice.entrada(self.a), codice.entrada(self.b)
        s = self.sugestao
        sem_b = self.b is None   # sugestão dos livros com alvo ainda não cadastrado
        if sem_b:
            b = {"name": s["b_nome"], "category": s["b_categoria"]}

        # frase: A [tipo] B   ⇄ inverter
        frase = QGridLayout()
        frase.setHorizontalSpacing(12)
        frase.addLayout(_bloco_entrada(a), 0, 0, Qt.AlignmentFlag.AlignTop)
        self.combo = combo_tipos(self.tipo)
        self.combo.setFixedWidth(140)
        self.combo.currentIndexChanged.connect(lambda _: setattr(self, "tipo", self.combo.currentData()))
        frase.addWidget(self.combo, 0, 1, Qt.AlignmentFlag.AlignTop)
        frase.addLayout(_bloco_entrada(b, sem_b), 0, 2, Qt.AlignmentFlag.AlignTop)
        inverter = botao("⇄ inverter", self._inverter)
        inverter.setToolTip("Trocar a direção: o laço é salvo na entrada da esquerda")
        inverter.setEnabled(not sem_b)
        frase.addWidget(inverter, 0, 3, Qt.AlignmentFlag.AlignTop | Qt.AlignmentFlag.AlignRight)
        frase.setColumnStretch(2, 1)
        self.lay.addLayout(frase)

        self.lay.addSpacing(4)
        origem = rotulo(f"origem: {ORIGENS[s['origin']]}", "rotuloGrupo")
        self.lay.addWidget(origem)

        for m in s["mentions"][:3]:
            fonte = codice.entrada(m["source"])
            onde = f"em {fonte['name'] if fonte else '?'}" + (f" · {m['session']}" if m["session"] else "")
            self.lay.addWidget(rotulo(onde, "meta"))
            trecho = rotulo(f"“{m['snippet']}”", "textoCronica", wrap=True)
            trecho.setContentsMargins(10, 0, 0, 2)
            self.lay.addWidget(trecho)
        extra = len(s["mentions"]) - 3
        if extra > 0:
            self.lay.addWidget(rotulo(f"… e mais {extra} {'menção' if extra == 1 else 'menções'}", "textoSuave"))
        if s["sessions"]:
            n = len(s["sessions"])
            self.lay.addWidget(rotulo(f"juntos em {n} sessões: " + ", ".join(s["sessions"]), wrap=True))
        fonte = s.get("fonte") or {}
        if fonte.get("livro_id"):
            chip = Chip(f"{fonte.get('sigla', '?')}, p. {fonte.get('pagina', '?')}", "chipLaco", clicavel=True)
            chip.setToolTip("Abrir o livro nesta página")
            chip.clicado.connect(lambda f=fonte, n=b["name"]: self.jan.janela.abrir_leitor(
                f["livro_id"], f.get("pagina", 1), destaque=n))
            self.lay.addLayout(linha(rotulo("fonte:", "meta"), chip, None))

        self.lay.addLayout(linha(None, botao("Aprovar", self._aprovar, "primario"), botao("Recusar", self._recusar),
                                 margens=(0, 6, 0, 0)))

    def _inverter(self):
        self.a, self.b = self.b, self.a
        self._montar()

    def _aprovar(self):
        codice = self.jan.codice
        a = codice.entrada(self.a)
        if self.b is None:
            b = {"name": self.sugestao["b_nome"], "category": self.sugestao["b_categoria"]}
        else:
            b = codice.entrada(self.b)
        if not a or not b:
            return
        rel = {"name": b["name"], "category": b["category"], "type": self.tipo}
        if merge_relation(a.setdefault("related", []), rel):
            a["updatedAt"] = now_iso()
        self._tirar_dos_pendentes()
        codice.salvar()

    def _recusar(self):
        codice = self.jan.codice
        codice.data.setdefault("dismissed_suggestions", []).append(list(self.sugestao["key"]))
        self._tirar_dos_pendentes()
        codice.salvar()

    def _tirar_dos_pendentes(self):
        """Sugestões dos livros saem da lista de pendentes ao serem aprovadas ou recusadas."""
        if self.sugestao.get("origin") != "livros":
            return
        dados_ = self.jan.codice.data
        chave = tuple(self.sugestao["key"])
        dados_["sugestoes_livros"] = [
            s for s in dados_.get("sugestoes_livros") or []
            if not (isinstance(s, dict) and chave_sugestao_livro(s.get("a"), s.get("nome") or "", s.get("categoria")) == chave)]


def _limpar(layout):
    while layout.count():
        item = layout.takeAt(0)
        if item.widget():
            item.widget().deleteLater()
        elif item.layout():
            _limpar(item.layout())


class Sugestoes(JanelaPergaminho):
    def __init__(self, janela):
        super().__init__(janela, "Laços Sugeridos", 700, 780)
        self.codice = janela.codice
        self.janela = janela
        self.corpo.addWidget(rotulo(
            "Laços encontrados por menções de nomes e apelidos nos resumos e históricos, e por "
            f"entradas que aparecem juntas em {COOCCURRENCE_MIN_SESSIONS} ou mais sessões. Nada é "
            "criado sem a sua aprovação. Use \"inverter\" para trocar a direção antes de aprovar: "
            "o laço é salvo na entrada da esquerda. Laços aprovados em \"Segundo os livros\" também "
            "esperam aqui, com a página de onde vieram.", wrap=True))
        self.area = AreaRolavel()
        self.corpo.addWidget(self.area, 1)
        self.corpo.addLayout(linha(None, botao("Fechar", self.reject), margens=(0, 6, 0, 0)))
        self.codice.mudou.connect(self._renderizar)
        self._renderizar()

    def done(self, r):
        self.codice.mudou.disconnect(self._renderizar)
        super().done(r)

    def _renderizar(self):
        self.area.limpar()
        L = self.area.layout_
        if not self.codice.sugestoes:
            folha = Folha(clicavel=False)
            lay = QVBoxLayout(folha)
            lay.setContentsMargins(10, 16, 10, 18)
            lay.addWidget(icone(tema.svg_pixmap("orn_hedera", tema.OURO_FOSCO, 22)), 0, Qt.AlignmentFlag.AlignHCenter)
            lay.addWidget(rotulo("Nenhum laço sugerido no momento", "tituloVazio"), 0, Qt.AlignmentFlag.AlignHCenter)
            lay.addWidget(rotulo("Novas sugestões aparecem conforme as crônicas citam outras entradas.",
                                 "textoSuave"), 0, Qt.AlignmentFlag.AlignHCenter)
            L.addWidget(folha)
        for s in self.codice.sugestoes:
            L.addWidget(CardSugestao(self, s))
        L.addStretch(1)
