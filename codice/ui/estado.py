"""Estado compartilhado da interface: os dados do códice e o aviso de que mudaram."""

from PySide6.QtCore import QObject, Signal

from .. import dados, deteccao
from ..modelo import titulo_visivel


class Codice(QObject):
    """Guarda o dicionário de dados e as sugestões pendentes. Quem altera self.data
    chama salvar(); todas as telas escutam o sinal mudou e se atualizam."""

    mudou = Signal()

    def __init__(self, data=None):
        super().__init__()
        self.data = data if data is not None else dados.load_data()
        self.sugestoes = []
        self._recalcular()

    @property
    def entradas(self):
        return self.data["entries"]

    @property
    def titulo(self):
        return titulo_visivel(self.data)

    def entrada(self, entry_id):
        return next((e for e in self.entradas if e.get("id") == entry_id), None)

    def salvar(self, snapshot=True):
        """Salva (guardando o estado anterior no histórico de versões) e avisa as telas."""
        ok = dados.save_data(self.data, snapshot=snapshot)
        self._recalcular()
        self.mudou.emit()
        return ok

    def substituir(self, data):
        """Troca os dados inteiros (ex: restaurar uma versão) e salva."""
        self.data = data
        return self.salvar()

    def _recalcular(self):
        self.sugestoes = deteccao.compute_suggestions(self.data)
