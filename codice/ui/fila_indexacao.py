"""Fila de indexação da Biblioteca: um livro por vez, em segundo plano, com progresso e
cancelamento. Um livro interrompido pelo fechamento do app volta a "pendente" e é retomado na
próxima abertura; um livro pausado pelo usuário ("cancelado") só continua quando ele pedir."""

from PySide6.QtCore import QObject, QThreadPool, Signal

from ..biblioteca import indexador, indice, ocr
from .tarefas import rodar


class FilaIndexacao(QObject):
    progresso = Signal(str, str, int, int)   # livro_id, etapa, atual, total
    mudou = Signal(str)                      # o status de um livro mudou
    erro = Signal(str, str)                  # livro_id, mensagem

    def __init__(self, parent=None):
        super().__init__(parent)
        self.pool = QThreadPool(self)
        self.pool.setMaxThreadCount(1)
        self.fila = []
        self.atual = None          # (livro_id, Tarefa)
        self.ultimo_progresso = {}  # livro_id -> (etapa, atual, total)

    def retomar_pendentes(self):
        con = indice.conectar()
        for lv in indice.livros(con):
            if lv["status"] in ("pendente", "indexando"):
                self.enfileirar(lv["id"])
        con.close()

    def enfileirar(self, livro_id):
        if livro_id in self.fila or (self.atual and self.atual[0] == livro_id):
            return
        self.fila.append(livro_id)
        self._proximo()

    def esta_na_fila(self, livro_id):
        return livro_id in self.fila

    def indexando(self, livro_id):
        return bool(self.atual and self.atual[0] == livro_id)

    def cancelar(self, livro_id):
        if livro_id in self.fila:
            self.fila.remove(livro_id)
            self.mudou.emit(livro_id)
        if self.indexando(livro_id):
            self.atual[1].cancelar()

    def _proximo(self):
        if self.atual or not self.fila:
            return
        livro_id = self.fila.pop(0)
        estado = ocr.estado_ocr()

        def trabalho(cancelar, progresso):
            con = indice.conectar()
            try:
                return indexador.indexar_livro(
                    con, livro_id, cancelar, lambda etapa, a, t: progresso(etapa, a, t), estado_ocr=estado)
            finally:
                con.close()

        tarefa = rodar(trabalho,
                       ao_progresso=lambda etapa, a, t: self._ao_progresso(livro_id, etapa, a, t),
                       ao_falhar=lambda msg: self.erro.emit(livro_id, msg),
                       ao_terminar=lambda: self._terminou(livro_id),
                       pool=self.pool)
        self.atual = (livro_id, tarefa)
        self.mudou.emit(livro_id)

    def _ao_progresso(self, livro_id, etapa, atual, total):
        self.ultimo_progresso[livro_id] = (etapa, atual, total)
        self.progresso.emit(livro_id, etapa, atual, total)

    def _terminou(self, livro_id):
        self.atual = None
        self.ultimo_progresso.pop(livro_id, None)
        self.mudou.emit(livro_id)
        self._proximo()

    def encerrar(self, espera_ms=8000):
        """Ao fechar o app: para a indexação e deixa o livro como "pendente", para retomar depois."""
        self.fila.clear()
        if not self.atual:
            return
        livro_id, tarefa = self.atual
        tarefa.cancelar()
        self.pool.waitForDone(espera_ms)
        con = indice.conectar()
        indice.atualizar_livro(con, livro_id, status="pendente")
        con.close()
