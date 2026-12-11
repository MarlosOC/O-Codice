"""A ponte entre a página do Scriptorium e o app (QWebChannel).

Tudo viaja como texto JSON: assim o PySide não converte nada pelo caminho (um dict viraria
QVariantMap, e quem recebe ganharia uma cópia; ver CLAUDE.md). Os sinais usam `object`.
"""

import json

from PySide6.QtCore import QFile, QIODevice, QObject, Signal, Slot


def _ler(texto):
    try:
        v = json.loads(texto) if texto else {}
    except (TypeError, ValueError):
        return {}
    return v if isinstance(v, dict) else {}


class Ponte(QObject):
    """Registrada no canal como "ponte". A página chama os slots; o app ouve os sinais."""

    # do app para a página: os dados do códice mudaram (o texto JSON de codice_dados.json)
    dadosMudaram = Signal(str)  # noqa: N815  (o nome é o que a página usa)

    pronta = Signal(object)      # {"webgl2", "gpu", "quadros"...}: a sala desenhou os primeiros quadros
    sem_webgl = Signal(str)      # a página não conseguiu um contexto WebGL 2
    medida = Signal(object)      # resultado de uma medição de quadros (medirQuadros)
    erro = Signal(str)           # erro de JavaScript não tratado

    def __init__(self, parent=None, dados=None):
        """dados: função que devolve o dicionário do códice (ou None, sem dados)."""
        super().__init__(parent)
        self._dados = dados
        self.leituras = 0         # quantas vezes a página leu os dados (testes)
        self.envios = 0           # quantas vezes o app mandou dados novos
        self.info = {}
        self.ultima_medida = None
        self.erros = []

    # ---- dados do códice (só leitura nesta fase)
    @Slot(result=str)
    def lerDados(self):
        """A página pede os dados ao abrir (o texto JSON, ou "null")."""
        self.leituras += 1
        return texto_dos_dados(self._dados() if self._dados else None)

    def enviar_dados(self):
        """Avisa a página de que os dados mudaram (ela refaz a estante e a constelação)."""
        self.envios += 1
        self.dadosMudaram.emit(texto_dos_dados(self._dados() if self._dados else None))

    # ---- avisos da página
    @Slot(str)
    def avisarPronta(self, texto):
        self.info = _ler(texto)
        self.pronta.emit(self.info)

    @Slot(str)
    def avisarSemWebgl(self, motivo):
        self.sem_webgl.emit(motivo or "")

    @Slot(str)
    def informarMedida(self, texto):
        self.ultima_medida = _ler(texto)
        self.medida.emit(self.ultima_medida)

    @Slot(str)
    def informarErro(self, texto):
        self.erros.append(texto)
        print("Scriptorium (JS):", texto)
        self.erro.emit(texto)


def texto_dos_dados(data):
    """Os dados como a página os recebe: o mesmo JSON de codice_dados.json (a página só lê)."""
    if not isinstance(data, dict):
        return "null"
    return json.dumps(data, ensure_ascii=False)


def script_do_canal():
    """O qwebchannel.js que vem com o Qt (recurso :/qtwebchannel/qwebchannel.js)."""
    import PySide6.QtWebChannel  # noqa: F401  (registra o recurso)
    f = QFile(":/qtwebchannel/qwebchannel.js")
    if not f.open(QIODevice.OpenModeFlag.ReadOnly):
        raise RuntimeError("qwebchannel.js não encontrado nos recursos do Qt")
    try:
        return bytes(f.readAll()).decode("utf-8")
    finally:
        f.close()
