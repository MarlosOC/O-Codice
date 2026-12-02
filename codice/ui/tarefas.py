"""Tarefas em segundo plano (QThreadPool): nada demorado roda na thread da interface.

Uma Tarefa recebe uma função funcao(cancelar, progresso) que roda numa thread do pool;
cancelar() diz se o usuário pediu para parar, progresso(*dados) avisa a interface.
"""

from PySide6.QtCore import QObject, QRunnable, QThreadPool, Signal, Slot

_vivas = set()   # mantém as tarefas (e seus sinais) vivas até terminarem


class SinaisTarefa(QObject):
    progresso = Signal(object)    # tupla com o que a função passou para progresso(...)
    concluida = Signal(object)    # o retorno da função
    falhou = Signal(str)
    terminou = Signal()           # sempre, depois de concluida ou falhou


class Tarefa(QRunnable):
    def __init__(self, funcao):
        super().__init__()
        self.setAutoDelete(False)
        self.funcao = funcao
        self.sinais = SinaisTarefa()
        self._cancelada = False

    def cancelar(self):
        self._cancelada = True

    @property
    def cancelada(self):
        return self._cancelada

    def run(self):
        try:
            resultado = self.funcao(lambda: self._cancelada, lambda *dados: self.sinais.progresso.emit(dados))
        except Exception as e:  # o erro vira mensagem na interface, não derruba o app
            self.sinais.falhou.emit(f"{type(e).__name__}: {e}")
        else:
            self.sinais.concluida.emit(resultado)
        self.sinais.terminou.emit()


class _Ponte(QObject):
    """Recebe os sinais da thread de trabalho e chama os retornos na thread da interface
    (o QObject vive na thread principal, então a conexão é enfileirada)."""

    def __init__(self, tarefa, ao_progresso, ao_concluir, ao_falhar, ao_terminar):
        super().__init__()
        self.tarefa = tarefa
        self.cb = (ao_progresso, ao_concluir, ao_falhar, ao_terminar)
        tarefa.sinais.progresso.connect(self.progresso)
        tarefa.sinais.concluida.connect(self.concluida)
        tarefa.sinais.falhou.connect(self.falhou)
        tarefa.sinais.terminou.connect(self.terminou)

    @Slot(object)
    def progresso(self, dados):
        if self.cb[0]:
            self.cb[0](*dados)

    @Slot(object)
    def concluida(self, resultado):
        if self.cb[1]:
            self.cb[1](resultado)

    @Slot(str)
    def falhou(self, msg):
        if self.cb[2]:
            self.cb[2](msg)

    @Slot()
    def terminou(self):
        _vivas.discard(self)
        if self.cb[3]:
            self.cb[3]()


def rodar(funcao, ao_progresso=None, ao_concluir=None, ao_falhar=None, ao_terminar=None, pool=None):
    """Roda funcao(cancelar, progresso) em segundo plano e devolve a Tarefa (para cancelar).
    Os retornos rodam na thread da interface."""
    t = Tarefa(funcao)
    ponte = _Ponte(t, ao_progresso, ao_concluir, ao_falhar, ao_terminar)
    _vivas.add(ponte)
    (pool or QThreadPool.globalInstance()).start(t)
    return t
