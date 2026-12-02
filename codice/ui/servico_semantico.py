"""Mantém o índice de busca da CAMPANHA e o índice SEMÂNTICO em dia, em segundo plano:
sincroniza os textos da campanha quando os dados mudam e gera os embeddings que faltam (de
livros e da campanha). Sem Ollama, só a parte de palavras é atualizada — e o estado avisa."""

import json

from PySide6.QtCore import QObject, QThreadPool, QTimer, Signal

from .. import config
from ..biblioteca import indice
from ..oraculo import campanha, vetores
from ..oraculo.ollama import Cliente, OllamaErro
from .tarefas import rodar


class ServicoSemantico(QObject):
    estado = Signal(str)           # mensagem curta para mostrar na interface
    progresso = Signal(int, int)   # feitos, total (vetores do modelo atual)

    def __init__(self, codice, parent=None):
        super().__init__(parent)
        self.codice = codice
        self.pool = QThreadPool(self)
        self.pool.setMaxThreadCount(1)
        self.tarefa = None
        self.de_novo = False
        self.ultimo_estado = ""
        self._adiar = QTimer(self)
        self._adiar.setSingleShot(True)
        self._adiar.setInterval(2500)          # junta várias mudanças seguidas numa só atualização
        self._adiar.timeout.connect(self._rodar)
        codice.mudou.connect(self.agendar)

    def agendar(self, *_):
        self._adiar.start()

    def agora(self):
        self._adiar.stop()
        self._rodar()

    def _rodar(self):
        if self.tarefa is not None:
            self.de_novo = True
            return
        dados = json.loads(json.dumps(self.codice.data))   # cópia: a thread não mexe nos dados vivos
        endereco = config.obter("ollama_endereco")
        modelo = config.obter("modelo_embeddings")

        def trabalho(cancelar, progresso):
            con = indice.conectar()
            try:
                campanha.sincronizar(con, dados)
                try:
                    cliente = Cliente(endereco)
                    cliente.versao()
                except OllamaErro as e:
                    return "sem_ollama", str(e)
                if any(m != modelo for m in vetores.modelos_em_uso(con)):
                    return "modelo_trocado", modelo
                feitos, total = vetores.contagem(con, modelo)
                progresso(feitos, total)
                vetores.vetorizar_pendentes(con, cliente, modelo, cancelar, progresso)
                return "ok", vetores.contagem(con, modelo)
            finally:
                con.close()

        def concluido(res):
            tipo, info = res
            if tipo == "sem_ollama":
                self._avisar("Índice semântico parado: Ollama não encontrado (a busca usa só palavras).")
            elif tipo == "modelo_trocado":
                self._avisar("O modelo de embeddings mudou: reindexe os vetores em \"Configurar Oráculo\".")
            else:
                feitos, total = info
                self._avisar(f"Índice semântico em dia: {feitos} de {total} trechos.")

        def terminou():
            self.tarefa = None
            if self.de_novo:
                self.de_novo = False
                self._rodar()

        self._avisar("Atualizando o índice de busca…")
        self.tarefa = rodar(trabalho,
                            ao_progresso=lambda f, t: (self.progresso.emit(f, t),
                                                       self._avisar(f"Gerando embeddings: {f} de {t} trechos…")),
                            ao_concluir=concluido,
                            ao_falhar=lambda msg: self._avisar(f"Erro no índice semântico: {msg}"),
                            ao_terminar=terminou, pool=self.pool)

    def _avisar(self, texto):
        self.ultimo_estado = texto
        self.estado.emit(texto)

    def reindexar_vetores(self):
        """Apaga todos os vetores (ex.: o modelo de embeddings mudou) e gera de novo."""
        def apagar_e_agendar():
            con = indice.conectar()
            vetores.apagar_todos(con)
            con.close()
            self.agora()
        if self.tarefa:
            self.tarefa.cancelar()
            QTimer.singleShot(400, self.reindexar_vetores)
            return
        apagar_e_agendar()

    def encerrar(self, espera_ms=5000):
        self._adiar.stop()
        if self.tarefa:
            self.tarefa.cancelar()
        self.pool.waitForDone(espera_ms)
