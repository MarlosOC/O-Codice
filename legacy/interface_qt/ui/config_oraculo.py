"""Configurar Oráculo: endereço do Ollama (testar conexão), modelos de conversa e de embeddings,
download dos modelos recomendados com progresso, contexto e o estado do índice semântico."""

from PySide6.QtCore import Qt
from PySide6.QtWidgets import QComboBox, QGridLayout, QLineEdit, QMessageBox, QProgressBar, QSpinBox

from codice import config
from codice.biblioteca import indice
from codice.oraculo import ollama, vetores
from codice.ui.tarefas import rodar
from codice.ui.widgets import JanelaPergaminho, botao, linha, rotulo


def _combo_modelo(atual):
    cb = QComboBox()
    cb.setEditable(True)   # dá para digitar um modelo que ainda não foi baixado
    cb.setInsertPolicy(QComboBox.InsertPolicy.NoInsert)
    cb.setEditText(atual)
    return cb


class ConfigurarOraculo(JanelaPergaminho):
    def __init__(self, janela):
        super().__init__(janela, "Configurar Oráculo", 680, 640)
        self.janela = janela
        self._download = None
        C = self.corpo
        C.addWidget(rotulo("O Oráculo usa modelos de linguagem que rodam no seu computador, pelo Ollama. "
                           "Nada sai da sua máquina: o Códice só conversa com o Ollama local.", wrap=True))
        C.addSpacing(4)
        C.addWidget(rotulo("Endereço do Ollama", "rotuloCampo"))
        self.endereco = QLineEdit(config.obter("ollama_endereco"))
        C.addLayout(linha(self.endereco, botao("Testar conexão", self.testar)))
        self.estado = rotulo("", wrap=True)
        C.addWidget(self.estado)

        grade = QGridLayout()
        grade.setHorizontalSpacing(10)
        grade.setVerticalSpacing(4)
        grade.addWidget(rotulo("Modelo de conversa (resumos e perguntas)", "rotuloCampo"), 0, 0)
        grade.addWidget(rotulo("Modelo de embeddings (busca por significado)", "rotuloCampo"), 0, 1)
        self.conversa = _combo_modelo(config.obter("modelo_conversa"))
        self.embeddings = _combo_modelo(config.obter("modelo_embeddings"))
        grade.addWidget(self.conversa, 1, 0)
        grade.addWidget(self.embeddings, 1, 1)
        grade.addWidget(rotulo("Contexto (tokens) — maior lembra mais texto, mas usa mais memória de vídeo",
                               "rotuloCampo", wrap=True), 2, 0, 1, 2)
        self.contexto = QSpinBox()
        self.contexto.setRange(2048, 131072)
        self.contexto.setSingleStep(2048)
        self.contexto.setValue(int(config.obter("contexto_tokens")))
        grade.addWidget(self.contexto, 3, 0)
        C.addLayout(grade)

        C.addSpacing(6)
        recomendados = f'{config.PADROES["modelo_conversa"]} e {config.PADROES["modelo_embeddings"]}'
        self.botao_baixar = botao(f"Baixar modelos recomendados ({recomendados})", self.baixar_recomendados)
        C.addLayout(linha(self.botao_baixar, None))
        self.barra = QProgressBar()
        self.barra.setVisible(False)
        self.status_download = rotulo("", "meta", wrap=True)
        C.addWidget(self.barra)
        C.addWidget(self.status_download)

        C.addSpacing(6)
        C.addWidget(rotulo("Índice semântico", "rotuloBloco"))
        self.estado_indice = rotulo("", "textoSuave", wrap=True)
        C.addWidget(self.estado_indice)
        C.addLayout(linha(botao("Reindexar vetores", self.reindexar), None))
        C.addStretch(1)
        C.addLayout(linha(None, botao("Salvar", self.salvar, "primario"), botao("Fechar", self.reject)))
        self.testar()
        self._mostrar_indice()

    def testar(self):
        e = ollama.estado(self.endereco.text())
        self.estado.setObjectName("" if e["ok"] else "erro")
        self.estado.style().unpolish(self.estado)
        self.estado.style().polish(self.estado)
        self.estado.setText(e["mensagem"])
        for cb in (self.conversa, self.embeddings):
            atual = cb.currentText()
            cb.clear()
            cb.addItems([m["nome"] for m in e["modelos"]])
            cb.setEditText(atual)
        self.modelos = e["modelos"]
        faltam = [m for m in (self.conversa.currentText(), self.embeddings.currentText())
                  if not ollama.modelo_instalado(m, self.modelos)]
        if e["ok"] and faltam:
            self.estado.setText(e["mensagem"] + "\nAinda não instalado(s): " + ", ".join(faltam))
        return e["ok"]

    def _mostrar_indice(self):
        con = indice.conectar()
        modelo = config.obter("modelo_embeddings")
        feitos, total = vetores.contagem(con, modelo)
        outros = [m for m in vetores.modelos_em_uso(con) if m != modelo]
        con.close()
        texto = f"{feitos} de {total} trechos com embeddings do modelo {modelo}."
        if outros:
            texto += f" Há vetores de outro modelo ({', '.join(outros)}): reindexe."
        servico = getattr(self.janela, "semantico", None)
        if servico and servico.ultimo_estado:
            texto += "\n" + servico.ultimo_estado
        self.estado_indice.setText(texto)

    def baixar_recomendados(self):
        if self._download:
            self._download.cancelar()
            return
        try:
            cliente = ollama.Cliente(self.endereco.text())
        except ollama.OllamaErro as e:
            QMessageBox.warning(self, "Oráculo", str(e))
            return
        alvos = [config.PADROES["modelo_conversa"], config.PADROES["modelo_embeddings"]]

        def trabalho(cancelar, progresso):
            for nome in alvos:
                if cancelar():
                    return False
                cliente.baixar(nome, lambda s, f, t, n=nome: progresso(n, s, f, t), cancelar)
            return not cancelar()

        def prog(nome, status, feito, total):
            self.barra.setVisible(True)
            self.barra.setRange(0, max(total, 1))
            self.barra.setValue(feito if total else 0)
            gb = f" — {feito / 1e9:.1f} de {total / 1e9:.1f} GB" if total else ""
            self.status_download.setText(f"{nome}: {status}{gb}")

        def pronto(ok):
            self._download = None
            self.botao_baixar.setText("Baixar modelos recomendados")
            self.status_download.setText("Modelos baixados." if ok else "Download interrompido.")
            self.barra.setVisible(False)
            self.testar()

        self.botao_baixar.setText("Cancelar download")
        self._download = rodar(trabalho, ao_progresso=prog, ao_concluir=pronto,
                               ao_falhar=lambda msg: (pronto(False), self.status_download.setText(msg)))

    def reindexar(self):
        resp = QMessageBox.question(self, "Reindexar vetores",
                                    "Apagar todos os embeddings e gerá-los de novo com o modelo escolhido? "
                                    "Pode levar alguns minutos (roda em segundo plano).")
        if resp == QMessageBox.StandardButton.Yes and getattr(self.janela, "semantico", None):
            self.janela.semantico.reindexar_vetores()
            self.estado_indice.setText("Reindexando em segundo plano…")

    def salvar(self):
        try:
            endereco = ollama.validar_endereco(self.endereco.text())
        except ollama.OllamaErro as e:
            QMessageBox.warning(self, "Oráculo", str(e))
            return
        novo_emb = self.embeddings.currentText().strip() or config.PADROES["modelo_embeddings"]
        trocou_emb = novo_emb != config.obter("modelo_embeddings")
        if trocou_emb:
            con = indice.conectar()
            tem_vetores = bool(vetores.modelos_em_uso(con))
            con.close()
            if tem_vetores:
                resp = QMessageBox.question(
                    self, "Trocar o modelo de embeddings",
                    "Os embeddings de modelos diferentes não se misturam: trocar o modelo exige reindexar "
                    "todos os trechos (em segundo plano). Enquanto isso, a busca usa só palavras.\n\nContinuar?")
                if resp != QMessageBox.StandardButton.Yes:
                    return
        config.definir("ollama_endereco", endereco)
        config.definir("modelo_conversa", self.conversa.currentText().strip() or config.PADROES["modelo_conversa"])
        config.definir("modelo_embeddings", novo_emb)
        config.definir("contexto_tokens", self.contexto.value())
        servico = getattr(self.janela, "semantico", None)
        if servico:
            servico.reindexar_vetores() if trocou_emb else servico.agora()
        self.accept()

    def reject(self):
        if self._download:
            self._download.cancelar()
        super().reject()
