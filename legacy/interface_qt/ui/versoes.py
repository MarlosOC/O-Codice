"""Arquivo de Versões: listar e restaurar versões salvas do códice."""

from PySide6.QtWidgets import QHBoxLayout, QMessageBox, QVBoxLayout

from codice import dados
from codice.ui.widgets import AreaRolavel, Folha, JanelaPergaminho, botao, linha, rotulo


class Versoes(JanelaPergaminho):
    def __init__(self, janela):
        super().__init__(janela, "Arquivo de Versões", 520, 640)
        self.janela = janela
        C = self.corpo
        C.addWidget(rotulo("Toda vez que você salva algo, o estado anterior é guardado aqui "
                           f"automaticamente (até {dados.MAX_VERSIONS} versões). Restaurar uma versão "
                           "antiga não apaga o estado atual — ele também vira uma versão, então "
                           "nada se perde.", wrap=True))
        C.addSpacing(6)
        area = AreaRolavel()
        C.addWidget(area, 1)
        versoes = dados.list_versions()
        if not versoes:
            area.layout_.addWidget(rotulo("Ainda não há versões antigas — elas aparecem aqui conforme "
                                          "você for salvando alterações.", "textoSuave", wrap=True))
        for caminho, dt in versoes:
            rotulo_dt = dt.strftime("%d/%m/%Y às %H:%M:%S")
            folha = Folha(clicavel=False)
            lay = QHBoxLayout(folha)
            lay.setContentsMargins(8, 4, 8, 4)
            textos = QVBoxLayout()
            textos.setSpacing(0)
            data = rotulo(rotulo_dt)
            data.setStyleSheet("font-weight: bold;")
            textos.addWidget(data)
            textos.addWidget(rotulo(f"{dados.version_entry_count(caminho)} entradas", "meta"))
            lay.addLayout(textos, 1)
            lay.addWidget(botao("Restaurar", lambda c=caminho, r=rotulo_dt: self._restaurar(c, r), "primario"))
            area.layout_.addWidget(folha)
        area.layout_.addStretch(1)
        C.addLayout(linha(None, botao("Fechar", self.reject), margens=(0, 6, 0, 0)))

    def _restaurar(self, caminho, rotulo_dt):
        resp = QMessageBox.question(
            self, "Restaurar versão",
            f"Restaurar o códice para como estava em {rotulo_dt}?\n\n"
            "O estado atual será preservado como uma nova versão no histórico.")
        if resp != QMessageBox.StandardButton.Yes:
            return
        try:
            restaurado = dados.restore_version(caminho)
        except Exception as e:
            QMessageBox.critical(self, "Erro", f"Não consegui restaurar essa versão:\n{e}")
            return
        self.janela.codice.substituir(restaurado)  # isso já guarda o estado pré-restauração como versão
        self.accept()
        QMessageBox.information(self.janela, "Restaurado", f"Códice restaurado para {rotulo_dt}.")
