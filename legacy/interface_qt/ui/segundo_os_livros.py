"""Buscar nos livros: recuperar trechos sobre uma entrada, gerar o resumo "Segundo os livros"
com o modelo local e revisar item a item antes de gravar na camada "canon"."""

from PySide6.QtCore import Qt
from PySide6.QtWidgets import (QCheckBox, QHBoxLayout, QLineEdit, QMessageBox, QPlainTextEdit,
                               QSplitter,
                               QStackedWidget, QVBoxLayout, QWidget)

from codice import config
from codice.biblioteca import indice
from codice.biblioteca.trechos import previa
from codice.oraculo import busca
from codice.oraculo import segundo_os_livros as sol
from codice.oraculo.ollama import Cliente, OllamaErro
from codice.texto import normalize_text
from codice.ui.tarefas import rodar
from codice.ui.widgets import AreaRolavel, Chip, Folha, JanelaPergaminho, botao, linha, rotulo, rotulo_bloco

K_TRECHOS = 15


def idiomas_sem_nome(con, entrada):
    """Idiomas da biblioteca em cujos livros nem o nome nem os apelidos da entrada aparecem."""
    nomes = [entrada.get("name", "")] + list(entrada.get("aliases") or [])
    por_idioma = {}
    for lv in indice.livros(con):
        if lv["status"] == "indexado":
            por_idioma.setdefault(lv["idioma"], []).append(lv["id"])
    faltam = []
    for idioma, ids in sorted(por_idioma.items()):
        if not any(indice.buscar(con, n, ids, limite=1) for n in nomes if n.strip()):
            faltam.append((idioma, ids))
    return faltam


class BuscarNosLivros(JanelaPergaminho):
    def __init__(self, janela, entrada):
        super().__init__(janela, f"Buscar nos livros — {entrada['name']}", 1100, 820)
        self.janela = janela
        self.entrada = entrada
        self.extras = []          # nomes usados só nesta busca (ex.: nome em inglês sugerido)
        self.itens = []
        self.marcas = []
        self.tarefa = None
        self.rotulados = []
        self.resultado = None
        self.modelo = config.obter("modelo_conversa")

        self.estado = rotulo("", wrap=True)
        self.corpo.addWidget(self.estado)
        self.pilha = QStackedWidget()
        self.corpo.addWidget(self.pilha, 1)

        # ---- página 1: nome em outro idioma + trechos
        p1 = QWidget()
        l1 = QVBoxLayout(p1)
        l1.setContentsMargins(0, 0, 0, 0)
        self.caixa_nome = QVBoxLayout()
        l1.addLayout(self.caixa_nome)
        self.lista = AreaRolavel(margens=(0, 0, 10, 0))
        self.lista.layout_.setSpacing(4)
        l1.addWidget(self.lista, 1)
        self.botao_gerar = botao("Gerar resumo com os trechos marcados", self.gerar, "primario")
        self.botao_cancelar = botao("Cancelar", self.cancelar)
        self.botao_cancelar.setVisible(False)
        l1.addLayout(linha(botao("Buscar de novo", self.recuperar), None, self.botao_cancelar, self.botao_gerar,
                           margens=(0, 6, 0, 0)))
        self.pilha.addWidget(p1)

        # ---- página 2: revisão
        p2 = QWidget()
        l2 = QVBoxLayout(p2)
        l2.setContentsMargins(0, 0, 0, 0)
        divisor = QSplitter(Qt.Orientation.Horizontal)
        self.revisao = AreaRolavel(margens=(0, 0, 10, 0))
        self.origens = AreaRolavel(margens=(6, 0, 10, 0))
        divisor.addWidget(self.revisao)
        divisor.addWidget(self.origens)
        divisor.setSizes([620, 440])
        l2.addWidget(divisor, 1)
        l2.addLayout(linha(botao("Voltar aos trechos", lambda: self.pilha.setCurrentIndex(0)), None,
                           botao("Aprovar os itens marcados", self.aprovar, "primario"), margens=(0, 6, 0, 0)))
        self.pilha.addWidget(p2)

        self.con = indice.conectar()
        if not any(lv["status"] == "indexado" for lv in indice.livros(self.con)):
            self._avisar("Ainda não há livros indexados. Adicione os PDFs na aba Biblioteca e espere a indexação.",
                         erro=True)
            self.botao_gerar.setEnabled(False)
            return
        self._conferir_nomes()

    # ---- utilidades
    def _avisar(self, texto, erro=False):
        self.estado.setObjectName("erro" if erro else "textoSuave")
        self.estado.style().unpolish(self.estado)
        self.estado.style().polish(self.estado)
        self.estado.setText(texto)

    def _rodar(self, funcao, **kw):
        self.botao_cancelar.setVisible(True)
        terminou = kw.pop("ao_terminar", None)

        def fim():
            self.tarefa = None
            self.botao_cancelar.setVisible(False)
            if terminou:
                terminou()
        self.tarefa = rodar(funcao, ao_terminar=fim, **kw)

    def cancelar(self):
        if self.tarefa:
            self.tarefa.cancelar()
            self._avisar("Cancelado.")

    def _limpar(self, layout):
        while layout.count():
            item = layout.takeAt(0)
            if item.widget():
                item.widget().hide()
                item.widget().deleteLater()
            elif item.layout():
                self._limpar(item.layout())

    # ---- 1. nome em outro idioma
    def _conferir_nomes(self):
        faltam = idiomas_sem_nome(self.con, self.entrada)
        if not faltam:
            self.recuperar()
            return
        idioma, livros_ids = faltam[0]
        lingua = {"en": "inglês", "pt": "português"}.get(idioma, idioma)
        self._avisar(f"\"{self.entrada['name']}\" não aparece nos livros em {lingua}. "
                     f"Perguntando ao modelo o nome correspondente no cenário…")
        endereco = config.obter("ollama_endereco")
        modelo = self.modelo

        def trabalho(cancelar, progresso):
            obj = sol.interpretar(Cliente(endereco).conversar_tudo(
                sol.mensagens_nome(self.entrada, idioma), modelo=modelo, formato=sol.esquema_nome(),
                temperatura=0.0, cancelar=cancelar))
            return sol.candidatos_do_modelo(obj)

        def pronto(candidatos):
            candidatos = [c for c in candidatos if normalize_text(c) != normalize_text(self.entrada["name"])]
            self._mostrar_sugestao_nome(candidatos, lingua, livros_ids)

        def falhou(msg):
            self._avisar(f"Não deu para perguntar o nome em {lingua} ({msg.split('. ')[0]}). "
                         "Você pode digitar o nome abaixo, ou seguir com os nomes da campanha.", erro=True)
            self._mostrar_sugestao_nome([], lingua, livros_ids)

        self._rodar(trabalho, ao_concluir=pronto, ao_falhar=falhou)

    def _contar(self, nome, livros_ids):
        return len(indice.buscar(self.con, nome, livros_ids, limite=50)) if nome.strip() else 0

    def _mostrar_sugestao_nome(self, candidatos, lingua, livros_ids):
        """Candidatos do modelo, cada um conferido nos livros daquele idioma (quantos trechos citam o
        nome). O mais encontrado vem escolhido; dá para digitar outro, com a contagem ao vivo."""
        self._limpar(self.caixa_nome)
        contagens = {c: self._contar(c, livros_ids) for c in candidatos}
        folha = Folha(clicavel=False)
        v = QVBoxLayout(folha)
        v.setContentsMargins(10, 6, 10, 8)
        v.addWidget(rotulo(f"Nome nos livros em {lingua} — sugestão de apelido", "rotuloBloco"))
        if candidatos:
            v.addWidget(rotulo("Candidatos do modelo, conferidos nos livros (clique para escolher):", "meta"))
            fluxo = QHBoxLayout()
            for c in candidatos:
                n = contagens[c]
                chip = Chip(f"{c} — {n} trecho(s)" if n else f"{c} — não aparece nos livros", "chipLaco",
                            clicavel=True, orfao=not n)
                chip.clicado.connect(lambda c=c: self.campo_nome.setText(c))
                fluxo.addWidget(chip)
            fluxo.addStretch(1)
            v.addLayout(fluxo)
        else:
            v.addWidget(rotulo("O modelo não sugeriu um nome. Se você souber, digite abaixo.", "meta"))
        melhor = max(candidatos, key=lambda c: contagens[c]) if candidatos else ""
        self.campo_nome = QLineEdit(melhor if contagens.get(melhor) else "")
        self.campo_nome.setPlaceholderText(f"nome em {lingua} (como aparece no livro)")
        contagem = rotulo("", "meta")

        def atualizar(texto):
            n = self._contar(texto, livros_ids)
            contagem.setText(f"aparece em {n} trecho(s) dos livros em {lingua}" if texto.strip() else "")
        self.campo_nome.textChanged.connect(atualizar)
        atualizar(self.campo_nome.text())
        v.addWidget(self.campo_nome)
        v.addWidget(contagem)

        def nome():
            return self.campo_nome.text().strip() or None
        v.addLayout(linha(None, botao("Seguir sem outro nome", lambda: self._usar_nome(None, aprovar=False)),
                          botao("Usar só nesta busca", lambda: self._usar_nome(nome(), aprovar=False)),
                          botao("Aprovar como apelido", lambda: self._usar_nome(nome(), aprovar=True), "primario")))
        self.caixa_nome.addWidget(folha)
        if contagens.get(melhor):
            self._avisar(f'O nome "{melhor}" aparece nos livros em {lingua}. Confira antes de buscar os trechos.')
        else:
            self._avisar(f"Nenhum candidato do modelo aparece nos livros em {lingua}: digite o nome certo, se souber.")

    def _usar_nome(self, nome, aprovar):
        self._limpar(self.caixa_nome)
        if nome and aprovar:
            apelidos = list(self.entrada.get("aliases") or [])
            if normalize_text(nome) not in {normalize_text(a) for a in apelidos}:
                apelidos.append(nome)
                self.entrada["aliases"] = apelidos
                self.janela.codice.salvar()     # passa pelo histórico de versões
        elif nome:
            self.extras.append(nome)
        self.recuperar()

    # ---- 2. trechos
    def recuperar(self):
        expansoes = list(self.entrada.get("aliases") or []) + self.extras
        self._avisar("Buscando trechos nos livros…")
        nome = self.entrada["name"]
        endereco = config.obter("ollama_endereco")

        def trabalho(cancelar, progresso):
            con = indice.conectar()
            try:
                try:
                    cliente = Cliente(endereco)
                except OllamaErro:
                    cliente = None
                return busca.buscar(con, nome, cliente, expansoes=expansoes, fontes=("livros",), k=K_TRECHOS)
            finally:
                con.close()

        self._rodar(trabalho, ao_concluir=self._mostrar_trechos,
                    ao_falhar=lambda msg: self._avisar(f"Erro na busca: {msg}", erro=True))

    def _mostrar_trechos(self, res):
        itens, aviso = res
        self.itens = itens
        self.lista.limpar()
        self.marcas = []
        if not itens:
            self._avisar("Nenhum trecho encontrado nos livros para esta entrada. " + aviso, erro=True)
            self.botao_gerar.setEnabled(False)
            self.lista.layout_.addStretch(1)
            return
        self.botao_gerar.setEnabled(True)
        self._avisar(f"{len(itens)} trecho(s) encontrado(s). Desmarque os que não falam desta entrada e gere o "
                     f"resumo. {aviso}".strip())
        for it in itens:
            folha = Folha(clicavel=False)
            h = QHBoxLayout(folha)
            h.setContentsMargins(8, 4, 8, 6)
            marca = QCheckBox()
            marca.setChecked(True)
            self.marcas.append(marca)
            h.addWidget(marca, 0, Qt.AlignmentFlag.AlignTop)
            v = QVBoxLayout()
            fonte = Chip(sol.descrever_fonte(it), "chipLaco", clicavel=True)
            fonte.clicado.connect(lambda it=it: self.janela.abrir_leitor(
                it["livro_id"], it["pag_ini"], destaque=self.entrada["name"], ate_pagina=it["pag_fim"]))
            v.addLayout(linha(fonte, rotulo(it.get("caminho") or "", "meta"), None))
            v.addWidget(rotulo(previa(it["texto"], 360), "resumo", wrap=True))
            h.addLayout(v, 1)
            self.lista.layout_.addWidget(folha)
        self.lista.layout_.addStretch(1)

    # ---- 3. geração
    def gerar(self):
        escolhidos = [it for it, m in zip(self.itens, self.marcas) if m.isChecked()]
        if not escolhidos:
            self._avisar("Marque pelo menos um trecho.", erro=True)
            return
        cabem, cortados = sol.caber_no_contexto(escolhidos, int(config.obter("contexto_tokens")))
        self.rotulados = sol.rotular(cabem)
        msgs = sol.mensagens(self.entrada, self.rotulados)
        endereco, modelo = config.obter("ollama_endereco"), self.modelo
        aviso_corte = f" ({len(cortados)} trecho(s) ficaram de fora por falta de contexto)" if cortados else ""
        self._avisar(f"Gerando com {modelo}{aviso_corte}… isso pode levar um minuto.")
        self.botao_gerar.setEnabled(False)

        rotulados = self.rotulados

        def trabalho(cancelar, progresso):
            cliente = Cliente(endereco)
            partes = []
            for p in cliente.conversar(msgs, modelo=modelo, formato=sol.esquema(), cancelar=cancelar):
                partes.append(p)
                progresso(sum(len(x) for x in partes))
            if cancelar():
                return None
            try:
                obj = sol.interpretar("".join(partes))
            except sol.RespostaInvalida as e:
                return ("invalida", str(e))
            resultado, descartados = sol.validar(obj, rotulados)
            try:   # corta citações "preguiçosas" comparando cada fato com os trechos citados
                sol.refinar_fontes(resultado, rotulados, cliente.embeddings)
            except OllamaErro:
                pass
            return ("ok", resultado, descartados)

        def pronto(res):
            self.botao_gerar.setEnabled(True)
            if res is None:
                return
            if res[0] == "invalida":
                self._avisar(f"O modelo devolveu uma resposta que não deu para ler ({res[1]}). Tente gerar de novo.",
                             erro=True)
                return
            self.resultado, descartados = res[1], res[2]
            self._mostrar_revisao(descartados)

        self._rodar(trabalho, ao_progresso=lambda n: self._avisar(f"Gerando com {modelo}… {n} caracteres recebidos."),
                    ao_concluir=pronto,
                    ao_falhar=lambda msg: (self.botao_gerar.setEnabled(True), self._avisar(msg, erro=True)))

    # ---- 4. revisão
    def _mostrar_revisao(self, descartados):
        res = self.resultado
        self.revisao.limpar()
        self.origens.limpar()
        R = self.revisao.layout_
        self.marcas_rev = {"resumo": None, "fatos": [], "tags": [], "apelidos": [], "lacos": []}
        if res["insuficiente"]:
            R.addWidget(rotulo("Os trechos não descrevem esta entrada (o modelo marcou \"insuficiente\"). "
                               "Volte e escolha outros trechos, ou aprove um nome em outro idioma.", "erro", wrap=True))
        rotulo_bloco("resumo canônico", R)
        if res["resumo"]:
            self.marcas_rev["resumo"] = QCheckBox("Aprovar o resumo")
            self.marcas_rev["resumo"].setChecked(not res["insuficiente"])
            R.addWidget(self.marcas_rev["resumo"])
            self.texto_resumo = QPlainTextEdit(res["resumo"])
            self.texto_resumo.setFixedHeight(90)
            R.addWidget(self.texto_resumo)
            if res.get("resumo_copiado"):
                R.addWidget(rotulo("⚠ O resumo repete uma frase inteira de um trecho — reescreva antes de aprovar.", "erro", wrap=True))
            R.addWidget(rotulo("fontes: " + (", ".join(res["fontes_resumo"]) or "—"), "meta"))
        R.addSpacing(6)
        rotulo_bloco("fatos", R)
        for f in res["fatos"]:
            texto = f"{f['texto']}  [{', '.join(f['fontes'])}]" + ("  ⚠ cópia literal do livro" if f["copiado"] else "")
            self.marcas_rev["fatos"].append(self._item_marcavel(R, texto, marcado=not f["copiado"]))
        for campo, titulo in (("tags", "tags"), ("apelidos", "apelidos")):
            if res[campo]:
                R.addSpacing(6)
                rotulo_bloco(titulo, R)
                for t in res[campo]:
                    cb = QCheckBox(t)
                    cb.setChecked(True)
                    self.marcas_rev[campo].append(cb)
                    R.addWidget(cb)
        if res["lacos"]:
            from codice.modelo import RELATION_MAP, category
            R.addSpacing(6)
            rotulo_bloco("laços (vão para \"Laços sugeridos\")", R)
            for l in res["lacos"]:
                texto = f"{RELATION_MAP[l['tipo']]['label']} {l['nome']} ({category(l['categoria'])['label']}) [{l['fonte']}]"
                self.marcas_rev["lacos"].append(self._item_marcavel(R, texto))
        if descartados:
            R.addSpacing(8)
            R.addWidget(rotulo("Descartados na validação: " + "; ".join(descartados), "meta", wrap=True))
        R.addStretch(1)

        O = self.origens.layout_
        rotulo_bloco("trechos de origem", O)
        for it in self.rotulados:
            folha = Folha(clicavel=False)
            v = QVBoxLayout(folha)
            v.setContentsMargins(8, 4, 8, 6)
            chip = Chip(f"{it['rotulo']} · {sol.descrever_fonte(it)}", "chipLaco", clicavel=True)
            chip.clicado.connect(lambda it=it: self.janela.abrir_leitor(
                it["livro_id"], it["pag_ini"], destaque=self.entrada["name"], ate_pagina=it["pag_fim"]))
            v.addLayout(linha(chip, None))
            v.addWidget(rotulo(previa(it["texto"], 600), "resumo", wrap=True))
            O.addWidget(folha)
        O.addStretch(1)
        self._avisar(f"Revise o que o modelo ({self.modelo}) encontrou e aprove só o que estiver certo.")
        self.pilha.setCurrentIndex(1)

    def _item_marcavel(self, layout, texto, marcado=True):
        """Caixa de seleção + texto que quebra linha (o texto do QCheckBox não quebra e estoura a coluna)."""
        cb = QCheckBox()
        cb.setChecked(marcado)
        lbl = rotulo(texto, wrap=True)
        lbl.mousePressEvent = lambda e: cb.toggle()
        h = QHBoxLayout()
        h.setSpacing(8)
        h.addWidget(cb, 0, Qt.AlignmentFlag.AlignTop)
        h.addWidget(lbl, 1)
        layout.addLayout(h)
        return cb

    def aprovar(self):
        res = dict(self.resultado)
        if self.marcas_rev["resumo"] is not None:
            res["resumo"] = " ".join(self.texto_resumo.toPlainText().split())
        aprovado = {
            "resultado": res,
            "resumo": bool(self.marcas_rev["resumo"] and self.marcas_rev["resumo"].isChecked()),
            "fatos": [i for i, cb in enumerate(self.marcas_rev["fatos"]) if cb.isChecked()],
            "tags": [cb.text() for cb in self.marcas_rev["tags"] if cb.isChecked()],
            "apelidos": [cb.text() for cb in self.marcas_rev["apelidos"] if cb.isChecked()],
            "lacos": [i for i, cb in enumerate(self.marcas_rev["lacos"]) if cb.isChecked()],
        }
        if not any([aprovado["resumo"], aprovado["fatos"], aprovado["tags"], aprovado["apelidos"], aprovado["lacos"]]):
            self._avisar("Nada marcado para aprovar.", erro=True)
            return
        lacos = sol.aplicar(self.entrada, aprovado, self.rotulados, self.modelo)
        if lacos:
            self.janela.codice.data.setdefault("sugestoes_livros", []).extend(lacos)
        self.janela.codice.salvar()      # salvamento normal: passa pelo histórico de versões
        QMessageBox.information(self, "Segundo os livros",
                                "Aprovado." + (f" {len(lacos)} laço(s) esperam em \"Laços sugeridos\"." if lacos else ""))
        self.accept()

    def done(self, r):
        self.cancelar()
        self.con.close()
        super().done(r)
