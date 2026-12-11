"""Ficha de uma entrada: faixa em couro com categoria e nome, resumo, tags, laços nos dois
sentidos (agrupados por tipo) e a crônica."""

from PySide6.QtCore import Qt
from PySide6.QtWidgets import QFrame, QGridLayout, QHBoxLayout, QVBoxLayout

from codice import tema
from codice.dados import find_entry
from codice.deteccao import group_relations, relations_of
from codice.modelo import category, relation_color
from codice.pj import filiacao_ativa, is_pj, periodo, pj_de
from codice.ui.widgets import (AreaRolavel, Chip, FaixaTitulo, JanelaPergaminho, LayoutFluxo, SwatchLaco,
                      botao, icone, linha, rotulo, rotulo_bloco)


class Ficha(JanelaPergaminho):
    def __init__(self, janela, entrada):
        cat = category(entrada.get("category"))
        faixa = FaixaTitulo()
        topo = QHBoxLayout()
        topo.setSpacing(6)
        topo.addWidget(icone(tema.icone_categoria(cat["key"], sobre_escuro=True)))
        rot = rotulo(cat["label"].lower(), "rotuloBloco")
        rot.setStyleSheet(f"color: {cat['color']};")
        topo.addWidget(rot)
        topo.addStretch(1)
        faixa.layout_.addLayout(topo)
        faixa.layout_.addWidget(rotulo(entrada.get("name", ""), "nomeFicha", wrap=True))
        super().__init__(janela, entrada.get("name", ""), 520, 660, modal=False, faixa=faixa)
        self.setAttribute(Qt.WidgetAttribute.WA_DeleteOnClose)
        self.janela = janela
        self.entrada = entrada
        C = self.corpo

        if entrada.get("summary"):
            C.addWidget(rotulo(entrada["summary"], "textoCronica", wrap=True))
        tags = entrada.get("tags", [])
        if tags:
            fluxo = LayoutFluxo(espaco_h=5)
            for t in tags:
                fluxo.addWidget(Chip(t))
            C.addLayout(fluxo)
        C.addLayout(linha(botao("Editar", self._editar), botao("Excluir", self._excluir, "perigo"), None,
                          botao("Buscar nos livros", self._buscar_nos_livros)))
        C.addSpacing(6)

        area = AreaRolavel()
        L = area.layout_
        L.setSpacing(4)
        C.addWidget(area, 1)

        if is_pj(entrada):
            self._folha_de_personagem(L)

        # laços nos dois sentidos, agrupados por tipo (ex: "abriga: Larethiel"). Num PJ, a terra
        # natal e as filiações já aparecem na folha de personagem, com período e nota.
        rels = [r for r in relations_of(janela.codice.entradas, entrada)
                if not (r.get("derivado") and r["direction"] == "out")]
        if rels:
            rotulo_bloco("laços", L)
            for texto, grupo in group_relations(rels):
                L.addSpacing(2)
                L.addLayout(linha(SwatchLaco(relation_color(grupo[0]["type"]), 16, 10),
                                  rotulo(texto, "rotuloGrupo"), None))
                fluxo = LayoutFluxo(espaco_h=6)
                for r in grupo:
                    alvo = r["other"]
                    if alvo:
                        chip = Chip(r["name"], "chipLaco", clicavel=True)
                        chip.clicado.connect(lambda a=alvo: self._ir_para(a))
                    else:
                        chip = Chip(r["name"] + " (não registrado)", "chipLaco", orfao=True)
                    fluxo.addWidget(chip)
                L.addLayout(fluxo)
                L.addSpacing(4)
            L.addSpacing(8)

        self._segundo_os_livros(L)

        log = entrada.get("log", [])
        if log:
            rotulo_bloco("crônica", L)
            for item in reversed(log):
                if item.get("session"):
                    L.addWidget(rotulo(item["session"], "sessaoCronica"))
                L.addWidget(rotulo(item.get("text", ""), "textoCronica", wrap=True))
                L.addSpacing(8)
        L.addStretch(1)

    def _chip_alvo(self, nome, cat):
        alvo = find_entry(self.janela.codice.entradas, nome, cat)
        if alvo and alvo is not self.entrada:
            chip = Chip(nome, "chipLaco", clicavel=True)
            chip.clicado.connect(lambda a=alvo: self._ir_para(a))
        else:
            chip = Chip(nome + " (não registrado)", "chipLaco", orfao=True)
        return chip

    def _folha_de_personagem(self, L):
        pj = pj_de(self.entrada)
        rotulo_bloco("folha de personagem", L)
        dados = [("raça", pj["raca"]), ("classe", pj["classe"])]
        if any(v for _, v in dados):
            grade = QGridLayout()
            grade.setHorizontalSpacing(10)
            grade.setVerticalSpacing(2)
            for i, (rot, valor) in enumerate(dados):
                grade.addWidget(rotulo(rot, "rotuloGrupo"), i, 0)
                grade.addWidget(rotulo(valor or "—", "textoCronica"), i, 1)
            grade.setColumnStretch(1, 1)
            L.addLayout(grade)
        if pj["nascimento"]:
            L.addSpacing(4)
            L.addLayout(linha(rotulo("natural de", "rotuloGrupo"), self._chip_alvo(pj["nascimento"], "local"), None))

        ativas = [f for f in pj["filiacoes"] if filiacao_ativa(f)]
        encerradas = [f for f in pj["filiacoes"] if not filiacao_ativa(f)]
        for titulo, prefixo, grupo in (("filiações", "membro de", ativas),
                                       ("filiações encerradas", "ex-membro de", encerradas)):
            if not grupo:
                continue
            L.addSpacing(6)
            L.addWidget(rotulo(titulo, "rotuloGrupo"))
            for f in grupo:
                p = periodo(f)
                p = f"({p})" if p and not filiacao_ativa(f) else p
                L.addLayout(linha(rotulo(prefixo, "textoSuave"), self._chip_alvo(f["name"], f["category"]),
                                  rotulo(p, "meta"), None, margens=(8, 0, 0, 0)))
                if f["nota"]:
                    nota = rotulo(f["nota"], "resumo", wrap=True)
                    nota.setContentsMargins(14, 0, 0, 0)
                    L.addWidget(nota)
        if pj["historia"]:
            L.addSpacing(6)
            L.addWidget(rotulo("história", "rotuloGrupo"))
            L.addWidget(rotulo(pj["historia"], "textoCronica", wrap=True))
        L.addSpacing(12)

    def _segundo_os_livros(self, L):
        """Camada canônica: o que os livros dizem, separada (e diferente) da campanha."""
        canon = self.entrada.get("canon") if isinstance(self.entrada.get("canon"), dict) else {}
        if not canon.get("resumo") and not canon.get("fatos"):
            return
        caixa = QFrame()
        caixa.setObjectName("canon")
        v = QVBoxLayout(caixa)
        v.setContentsMargins(14, 10, 12, 12)
        v.setSpacing(4)
        v.addWidget(rotulo("Segundo os livros", "tituloCanon"))
        data = (canon.get("data") or "")[:10]
        if data:
            data = "/".join(reversed(data.split("-")))
        v.addWidget(rotulo(f"resumido por {canon.get('modelo', '?')} em {data} · aprovado por você", "meta"))
        if canon.get("resumo"):
            v.addWidget(rotulo(canon["resumo"], "textoCanon", wrap=True))
            v.addLayout(self._citacoes(canon.get("fontes_resumo") or []))
        for f in canon.get("fatos") or []:
            v.addSpacing(2)
            v.addWidget(rotulo("✦ " + f.get("texto", ""), "textoCronica", wrap=True))
            v.addLayout(self._citacoes(f.get("fontes") or []))
        L.addWidget(caixa)
        L.addSpacing(10)

    def _citacoes(self, fontes):
        fluxo = LayoutFluxo(espaco_h=5)
        for fonte in fontes:
            pag = fonte.get("pagina", "?")
            fim = fonte.get("pagina_fim")
            texto = f"{fonte.get('sigla', '?')}, p. {pag}" + (f"–{fim}" if fim and fim != pag else "")
            chip = Chip(texto, "citacao", clicavel=True)
            chip.setToolTip("Abrir o livro nesta página")
            chip.clicado.connect(lambda f=fonte: self._abrir_fonte(f))
            fluxo.addWidget(chip)
        return fluxo

    def _abrir_fonte(self, fonte):
        nomes = [self.entrada.get("name", "")] + list(self.entrada.get("aliases") or [])
        leitor = self.janela.abrir_leitor(fonte.get("livro_id"), fonte.get("pagina", 1))
        if leitor:   # destaca o nome (ou um apelido) da entrada onde ele aparece na página
            for n in nomes:
                if n and leitor._achar(fonte.get("pagina", 1), n):
                    leitor.abrir_em(fonte.get("pagina", 1), n)
                    break

    def _buscar_nos_livros(self):
        from .segundo_os_livros import BuscarNosLivros
        self.close()
        self.janela._mostrar(BuscarNosLivros(self.janela, self.entrada), modal=True)

    def _ir_para(self, alvo):
        self.close()
        self.janela.abrir_ficha(alvo)

    def _editar(self):
        self.close()
        self.janela.editar_entrada(self.entrada)

    def _excluir(self):
        if self.janela.excluir_entrada(self.entrada, self):
            self.close()
