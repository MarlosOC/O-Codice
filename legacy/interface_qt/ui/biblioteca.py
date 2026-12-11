"""Aba Biblioteca: livros em PDF (capa, título, idioma, páginas, status da indexação), adicionar
vários de uma vez, remover, reindexar, busca em todos os livros e configuração do OCR."""

import os
import re

from PySide6.QtCore import Qt, QTimer, Signal
from PySide6.QtGui import QPixmap
from PySide6.QtWidgets import (QComboBox, QFileDialog, QHBoxLayout, QHeaderView, QLabel, QLineEdit,
                               QMessageBox, QProgressBar, QProgressDialog, QTableWidget,
                               QTableWidgetItem, QVBoxLayout)

from codice import config, tema
from codice.biblioteca import armazem, indice, ocr
from codice.biblioteca.idioma import IDIOMAS
from codice.biblioteca.trechos import previa
from codice.ui.tarefas import rodar
from codice.ui.widgets import (AreaRolavel, Chip, Divisoria, Faixa, Folha, JanelaPergaminho, PapiroFundo,
                      botao, linha, rotulo)

ETAPAS = {"analisando": "analisando o livro", "paginas": "lendo as páginas", "trechos": "montando o índice"}


def _progresso_modal(pai, texto, total):
    dlg = QProgressDialog(texto, "Cancelar", 0, max(total, 1), pai)
    dlg.setWindowTitle("Biblioteca")
    dlg.setWindowModality(Qt.WindowModality.WindowModal)
    dlg.setMinimumDuration(0)
    dlg.setAutoClose(False)
    dlg.setAutoReset(False)
    dlg.setValue(0)
    return dlg


# ---------------------------------------------------------------------------
# Adicionar livros
# ---------------------------------------------------------------------------

class AdicionarLivros(JanelaPergaminho):
    """Uma linha por livro (capa, arquivo, título, sigla, idioma, páginas), pré-preenchida pela
    detecção automática; o usuário corrige o que quiser e confirma de uma vez."""

    def __init__(self, pai, exames, avisos):
        super().__init__(pai, "Adicionar Livros", 900, 560)
        self.exames = exames
        self.corpo.addWidget(rotulo("Confira o título, a sigla curta usada nas citações (ex: FRCS) e o idioma de "
                                    "cada livro. Os PDFs são copiados para a pasta de dados do Códice e "
                                    "indexados em segundo plano.", wrap=True))
        if avisos:
            self.corpo.addWidget(rotulo("\n".join(avisos), "erro", wrap=True))
        self.tabela = QTableWidget(len(exames), 6)
        self.tabela.setHorizontalHeaderLabels(["Capa", "Arquivo", "Título", "Sigla", "Idioma", "Páginas"])
        self.tabela.verticalHeader().setVisible(False)
        cab = self.tabela.horizontalHeader()
        cab.setSectionResizeMode(QHeaderView.ResizeMode.ResizeToContents)
        cab.setSectionResizeMode(2, QHeaderView.ResizeMode.Stretch)
        self.idiomas = []
        for i, ex in enumerate(exames):
            capa = QLabel()
            pix = QPixmap()
            pix.loadFromData(ex["capa_png"])
            capa.setPixmap(pix.scaledToHeight(64, Qt.TransformationMode.SmoothTransformation))
            capa.setAlignment(Qt.AlignmentFlag.AlignCenter)
            self.tabela.setCellWidget(i, 0, capa)
            arq = QTableWidgetItem(os.path.basename(ex["origem"]))
            arq.setFlags(arq.flags() & ~Qt.ItemFlag.ItemIsEditable)
            self.tabela.setItem(i, 1, arq)
            self.tabela.setItem(i, 2, QTableWidgetItem(ex["titulo"]))
            self.tabela.setItem(i, 3, QTableWidgetItem(ex["sigla"]))
            cb = QComboBox()
            for k, nome in IDIOMAS.items():
                cb.addItem(nome, k)
            cb.setCurrentIndex(max(0, cb.findData(ex["idioma"])))
            self.idiomas.append(cb)
            self.tabela.setCellWidget(i, 4, cb)
            pag = QTableWidgetItem(str(ex["paginas"]))
            pag.setFlags(pag.flags() & ~Qt.ItemFlag.ItemIsEditable)
            self.tabela.setItem(i, 5, pag)
            self.tabela.setRowHeight(i, 72)
        self.corpo.addWidget(self.tabela, 1)
        self.corpo.addLayout(linha(None, botao("Adicionar", self.accept, "primario"), botao("Cancelar", self.reject),
                                   margens=(0, 6, 0, 0)))

    def escolhas(self):
        """[(exame, titulo, sigla, idioma)] como estão na tabela."""
        out = []
        for i, ex in enumerate(self.exames):
            titulo = self.tabela.item(i, 2).text().strip() or ex["titulo"]
            sigla = re.sub(r"\s+", "", self.tabela.item(i, 3).text()).upper() or ex["sigla"]
            out.append((ex, titulo, sigla, self.idiomas[i].currentData()))
        return out


# ---------------------------------------------------------------------------
# Configurar OCR
# ---------------------------------------------------------------------------

class ConfigurarOCR(JanelaPergaminho):
    def __init__(self, pai):
        super().__init__(pai, "Configurar OCR", 620, 380)
        C = self.corpo
        C.addWidget(rotulo("Páginas escaneadas (sem texto selecionável) são lidas com o Tesseract OCR. "
                           "Indique a pasta onde ele foi instalado, ou deixe em branco para procurar nos "
                           "lugares padrão do Windows.", wrap=True))
        self.campo = QLineEdit(config.obter("tesseract_dir") or "")
        self.campo.setPlaceholderText(r"ex: C:\Program Files\Tesseract-OCR  (em branco = automático)")
        self.campo.textChanged.connect(self._atualizar)
        C.addLayout(linha(self.campo, botao("Procurar…", self._procurar)))
        self.estado = rotulo("", wrap=True)
        C.addWidget(self.estado)
        C.addStretch(1)
        C.addLayout(linha(None, botao("Salvar", self._salvar, "primario"), botao("Cancelar", self.reject)))
        self._atualizar()

    def _procurar(self):
        pasta = QFileDialog.getExistingDirectory(self, "Pasta do Tesseract", self.campo.text() or r"C:\Program Files")
        if pasta:
            self.campo.setText(os.path.normpath(pasta))

    def _atualizar(self):
        e = ocr.estado_ocr(self.campo.text().strip() or None)
        texto = e["mensagem"] + (f"\nIdiomas em {e['tessdata']}" if e["tessdata"] else "")
        self.estado.setObjectName("" if e["disponivel"] else "erro")
        self.estado.style().unpolish(self.estado)
        self.estado.style().polish(self.estado)
        self.estado.setText(texto)

    def _salvar(self):
        config.definir("tesseract_dir", self.campo.text().strip() or None)
        self.accept()


# ---------------------------------------------------------------------------
# Cards e aba
# ---------------------------------------------------------------------------

def texto_status(lv, fila, contagem=None):
    if fila.indexando(lv["id"]):
        etapa, atual, total = fila.ultimo_progresso.get(lv["id"], ("analisando", 0, 1))
        if etapa == "paginas":
            return f"indexando — página {atual} de {total}"
        return f"indexando — {ETAPAS.get(etapa, etapa)}"
    if fila.esta_na_fila(lv["id"]) or lv["status"] == "pendente":
        return "na fila para indexar"
    if lv["status"] == "indexado":
        partes = ["indexado"]
        if lv["com_ocr"]:
            partes.append(f"{lv['com_ocr']} página(s) lida(s) por OCR")
        if lv["sem_texto"]:
            partes.append(f"{lv['sem_texto']} página(s) sem texto")
        return " · ".join(partes)
    if lv["status"] == "cancelado":
        c = contagem or {}
        feitas = lv["paginas"] - c.get("pendente", 0)
        return f"indexação pausada ({feitas} de {lv['paginas']} páginas)"
    if lv["status"] == "erro":
        return f"erro na indexação: {lv['erro'] or ''}"
    return lv["status"]


class CardLivro(Folha):
    def __init__(self, aba, lv):
        super().__init__(clicavel=True)
        self.aba = aba
        self.lv = lv
        self.clicado.connect(lambda: aba.janela.abrir_leitor(lv["id"]))
        lay = QHBoxLayout(self)
        lay.setContentsMargins(6, 4, 8, 4)
        lay.setSpacing(12)
        capa = QLabel()
        pix = QPixmap(armazem.caminho_capa(lv["id"]))
        if not pix.isNull():
            capa.setPixmap(pix.scaledToHeight(84, Qt.TransformationMode.SmoothTransformation))
        capa.setFixedWidth(64)
        lay.addWidget(capa)
        meio = QVBoxLayout()
        meio.setSpacing(3)
        meio.addWidget(rotulo(lv["titulo"], "nomeCard", wrap=True))
        meio.addLayout(linha(Chip(lv["sigla"]), rotulo(IDIOMAS.get(lv["idioma"], lv["idioma"]), "textoSuave"),
                             rotulo(f"{lv['paginas']} {'página' if lv['paginas'] == 1 else 'páginas'}", "textoSuave"),
                             None, espaco=10))
        self.status = rotulo("", "meta", wrap=True)
        meio.addWidget(self.status)
        self.barra = QProgressBar()
        self.barra.setTextVisible(False)
        self.barra.setFixedHeight(6)
        meio.addWidget(self.barra)
        lay.addLayout(meio, 1)
        botoes = QVBoxLayout()
        botoes.setSpacing(4)
        botoes.addWidget(botao("Abrir", lambda: aba.janela.abrir_leitor(lv["id"]), "primario"))
        self.acao = botao("", self._acao)
        botoes.addWidget(self.acao)
        botoes.addWidget(botao("Remover", lambda: aba.remover(lv), "perigo"))
        botoes.addStretch(1)
        lay.addLayout(botoes)
        self.atualizar()

    def atualizar(self, lv=None):
        if lv:
            self.lv = lv
        fila = self.aba.fila
        con = self.aba.con
        self.status.setText(texto_status(self.lv, fila, indice.contagem_paginas(con, self.lv["id"])))
        ativo = fila.indexando(self.lv["id"])
        self.barra.setVisible(ativo)
        if ativo:
            etapa, atual, total = fila.ultimo_progresso.get(self.lv["id"], ("analisando", 0, 1))
            self.barra.setRange(0, max(total, 1))
            self.barra.setValue(atual if etapa == "paginas" else 0)
        if ativo or fila.esta_na_fila(self.lv["id"]):
            self.acao.setText("Pausar")
        elif self.lv["status"] in ("cancelado", "erro"):
            self.acao.setText("Continuar")
        else:
            self.acao.setText("Reindexar")

    def _acao(self):
        texto = self.acao.text()
        if texto == "Pausar":
            self.aba.fila.cancelar(self.lv["id"])
        elif texto == "Continuar":
            self.aba.fila.enfileirar(self.lv["id"])
        else:
            self.aba.reindexar(self.lv)


class AbaBiblioteca(PapiroFundo):
    def __init__(self, janela, fila, parent=None):
        super().__init__(parent, semente=3)
        self.janela = janela
        self.fila = fila
        self.con = indice.conectar()
        self.cards = {}
        lay = QVBoxLayout(self)
        lay.setContentsMargins(34, 26, 30, 22)
        lay.setSpacing(0)
        lay.addWidget(rotulo("Biblioteca", "tituloSecao"))
        lay.addWidget(Divisoria("❦", largura=170), 0, Qt.AlignmentFlag.AlignLeft)
        self.meta = rotulo("", "meta", wrap=True)
        lay.addWidget(self.meta)
        lay.addSpacing(8)

        self.busca = QLineEdit()
        self.busca.setPlaceholderText("Buscar em todos os livros (Enter)…")
        self.busca.setClearButtonEnabled(True)
        self.busca.returnPressed.connect(self.buscar)
        self.busca.textChanged.connect(lambda t: None if t.strip() else self.mostrar_livros())
        self.busca.setMinimumWidth(320)
        lay.addLayout(linha(botao("+ Adicionar livros", self.adicionar, "primario"),
                            botao("Configurar OCR", self.configurar_ocr),
                            botao("Configurar Oráculo", lambda: janela.abrir_config_oraculo()),
                            None, self.busca, espaco=8))
        self.estado_semantico = rotulo("", "meta", wrap=True)
        lay.addWidget(self.estado_semantico)
        lay.addSpacing(10)
        self.lista = AreaRolavel(margens=(0, 0, 10, 0))
        self.lista.layout_.setSpacing(4)
        lay.addWidget(self.lista, 1)

        fila.mudou.connect(self._livro_mudou)
        fila.progresso.connect(self._progresso)
        fila.erro.connect(lambda lid, msg: self._livro_mudou(lid))
        self.mostrar_livros()

    # ---- lista
    def mostrar_livros(self):
        self.lista.limpar()
        self.cards = {}
        livros = indice.livros(self.con)
        estado = ocr.estado_ocr()
        n = len(livros)
        self.meta.setText(f"{n} {'livro' if n == 1 else 'livros'} · {estado['mensagem']}")
        self.meta.setObjectName("meta" if estado["disponivel"] else "erro")
        self.meta.style().unpolish(self.meta)
        self.meta.style().polish(self.meta)
        if not livros:
            vazio = Folha(clicavel=False)
            v = QVBoxLayout(vazio)
            v.setContentsMargins(10, 16, 10, 18)
            v.addWidget(rotulo("Estantes vazias", "tituloVazio"), 0, Qt.AlignmentFlag.AlignHCenter)
            v.addWidget(rotulo("Adicione os PDFs dos seus livros de RPG para ler e buscar neles.", "textoSuave"),
                        0, Qt.AlignmentFlag.AlignHCenter)
            self.lista.layout_.addWidget(vazio)
        for lv in livros:
            card = CardLivro(self, lv)
            self.cards[lv["id"]] = card
            self.lista.layout_.addWidget(card)
        self.lista.layout_.addStretch(1)

    def _livro_mudou(self, livro_id):
        card = self.cards.get(livro_id)
        lv = indice.livro(self.con, livro_id)
        if card and lv:
            card.atualizar(lv)
        elif lv and not card and not self.busca.text().strip():
            self.mostrar_livros()

    def _progresso(self, livro_id, etapa, atual, total):
        card = self.cards.get(livro_id)
        if card:
            card.atualizar()

    # ---- ações
    def adicionar(self):
        caminhos, _ = QFileDialog.getOpenFileNames(self, "Adicionar livros", "", "PDF (*.pdf)")
        if caminhos:
            self.examinar(caminhos)

    def examinar(self, caminhos):
        """Examina os PDFs em segundo plano e abre a tabela para confirmar título, sigla e idioma."""
        siglas = {lv["sigla"] for lv in indice.livros(self.con)}
        existentes = {lv["id"] for lv in indice.livros(self.con)}
        dlg = _progresso_modal(self, "Examinando os PDFs…", len(caminhos))

        def trabalho(cancelar, progresso):
            exames, avisos, vistos = [], [], set()
            for i, c in enumerate(caminhos):
                if cancelar():
                    return None
                progresso(i, os.path.basename(c))
                try:
                    ex = armazem.examinar_pdf(c, siglas)
                except Exception as e:
                    avisos.append(f"{os.path.basename(c)}: não consegui abrir ({e}).")
                    continue
                if ex["hash"] in existentes or ex["hash"] in vistos:
                    avisos.append(f"{os.path.basename(c)}: este livro já está na biblioteca.")
                    continue
                vistos.add(ex["hash"])
                siglas.add(ex["sigla"])
                exames.append(ex)
            return exames, avisos

        tarefa = rodar(trabalho,
                       ao_progresso=lambda i, nome: (dlg.setValue(i), dlg.setLabelText(f"Examinando {nome}…")),
                       ao_concluir=lambda r: (dlg.close(), self._confirmar(r)),
                       ao_falhar=lambda msg: (dlg.close(), QMessageBox.critical(self, "Biblioteca", msg)))
        dlg.canceled.connect(tarefa.cancelar)
        dlg.show()
        return tarefa

    def _confirmar(self, resultado):
        if resultado is None:
            return
        exames, avisos = resultado
        if not exames:
            QMessageBox.information(self, "Biblioteca", "\n".join(avisos) or "Nenhum livro novo.")
            return
        jan = AdicionarLivros(self, exames, avisos)
        if jan.exec():
            self.registrar(jan.escolhas())

    def registrar(self, escolhas):
        """Copia os PDFs e registra os livros (em segundo plano), depois põe todos na fila."""
        dlg = _progresso_modal(self, "Copiando os livros para a biblioteca…", len(escolhas))

        def trabalho(cancelar, progresso):
            con = indice.conectar()
            novos = []
            try:
                for i, (ex, titulo, sigla, idioma) in enumerate(escolhas):
                    if cancelar():
                        break
                    progresso(i, titulo)
                    lid = armazem.adicionar(con, ex, titulo, sigla, idioma)
                    if lid:
                        novos.append(lid)
            finally:
                con.close()
            return novos

        def pronto(novos):
            dlg.close()
            self.mostrar_livros()
            for lid in novos:
                self.fila.enfileirar(lid)

        tarefa = rodar(trabalho, ao_progresso=lambda i, t: (dlg.setValue(i), dlg.setLabelText(f"Copiando {t}…")),
                       ao_concluir=pronto,
                       ao_falhar=lambda msg: (dlg.close(), QMessageBox.critical(self, "Biblioteca", msg)))
        dlg.canceled.connect(tarefa.cancelar)
        dlg.show()
        return tarefa

    def remover(self, lv):
        resp = QMessageBox.question(self, "Remover livro",
                                    f'Remover "{lv["titulo"]}" da biblioteca?\n\n'
                                    "A cópia do PDF na pasta do Códice e o índice dele serão apagados "
                                    "(o arquivo original, de onde você o adicionou, não é tocado).")
        if resp != QMessageBox.StandardButton.Yes:
            return
        self.fila.cancelar(lv["id"])
        if self.fila.indexando(lv["id"]):
            # espera a indexação parar antes de apagar
            QTimer.singleShot(300, lambda: self._remover_quando_parar(lv))
            return
        self._remover_agora(lv)

    def _remover_quando_parar(self, lv):
        if self.fila.indexando(lv["id"]):
            QTimer.singleShot(300, lambda: self._remover_quando_parar(lv))
        else:
            self._remover_agora(lv)

    def _remover_agora(self, lv):
        self.janela.fechar_leitor(lv["id"])
        armazem.remover(self.con, lv["id"])
        self.mostrar_livros()

    def reindexar(self, lv):
        indice.zerar_indexacao(self.con, lv["id"])
        self.fila.enfileirar(lv["id"])
        self._livro_mudou(lv["id"])

    def configurar_ocr(self):
        if ConfigurarOCR(self).exec():
            self.mostrar_livros()

    # ---- busca em todos os livros
    def buscar(self):
        termo = self.busca.text().strip()
        if not termo:
            self.mostrar_livros()
            return
        achados = indice.buscar(self.con, termo, limite=40)
        livros = {lv["id"]: lv for lv in indice.livros(self.con)}
        self.lista.limpar()
        self.cards = {}
        self.meta.setText(f"{len(achados)} trecho(s) para \"{termo}\" — clique para abrir no livro")
        for a in achados:
            lv = livros.get(a["livro_id"])
            if not lv:
                continue
            folha = Folha()
            v = QVBoxLayout(folha)
            v.setContentsMargins(8, 4, 8, 6)
            paginas = f"p. {a['pag_ini']}" if a["pag_ini"] == a["pag_fim"] else f"p. {a['pag_ini']}–{a['pag_fim']}"
            cab = linha(Chip(lv["sigla"]), rotulo(paginas, "rotuloGrupo"), rotulo(a["caminho"], "meta"), None)
            v.addLayout(cab)
            destaque = rotulo(_destaque_html(a["destaque"]), "resumo", wrap=True)
            destaque.setTextFormat(Qt.TextFormat.RichText)
            v.addWidget(destaque)
            termos = re.findall(r"\[([^\]]+)\]", a["destaque"])
            folha.clicado.connect(lambda lv=lv, a=a, t=termos: self.janela.abrir_leitor(
                lv["id"], a["pag_ini"], destaque=(t[0] if t else termo), ate_pagina=a["pag_fim"]))
            self.lista.layout_.addWidget(folha)
        if not achados:
            self.lista.layout_.addWidget(rotulo("Nada encontrado nos livros indexados.", "textoSuave"))
        self.lista.layout_.addStretch(1)

    def closeEvent(self, e):
        self.con.close()
        super().closeEvent(e)


def _destaque_html(trecho):
    from html import escape
    t = escape(trecho)
    return re.sub(r"\[([^\]]+)\]", rf'<b style="color:{tema.LACRE}">\1</b>', t)
