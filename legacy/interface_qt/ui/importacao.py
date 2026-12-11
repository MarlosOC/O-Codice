"""Crônica da Sessão: importar o JSON gerado a partir das anotações da sessão."""

from PySide6.QtWidgets import QPlainTextEdit

from codice import dados
from codice.modelo import CAT_KEYS, RELATION_KEYS
from codice.ui.widgets import JanelaPergaminho, botao, linha, rotulo

ESQUEMA = ('[{\n'
           f'  "category": "{" | ".join(CAT_KEYS)}",\n'
           '  "name": "string",\n'
           '  "summary": "string (opcional)",\n'
           '  "tags": ["string", ...] (opcional),\n'
           '  "aliases": ["apelido", "título", ...] (opcional),\n'
           '  "session": "string (opcional, ex: Sessão 12)",\n'
           '  "log": "o que aconteceu nesta sessão (opcional)",\n'
           '  "related": [{"name": "string", "category": "string",\n'
           '               "type": "tipo (opcional)"}] (opcional),\n'
           '  "pj": {  (opcional, só para a categoria jogador)\n'
           '    "raca": "string", "classe": "string",\n'
           '    "nascimento": "nome de um local", "historia": "string",\n'
           '    "filiacoes": [{"name": "string", "category": "string",\n'
           '                   "desde": "Sessão 3", "ate": "Sessão 9 (vazio = ativa)",\n'
           '                   "nota": "string"}]\n'
           '  }\n'
           '}]\n'
           f'tipos: {" | ".join(RELATION_KEYS)}')


class Importacao(JanelaPergaminho):
    def __init__(self, janela):
        super().__init__(janela, "Crônica da Sessão", 640, 860)
        self.codice = janela.codice
        C = self.corpo
        C.addWidget(rotulo("Cole aqui o JSON gerado pelo Claude a partir das suas anotações. "
                           "Entradas com o mesmo nome + categoria de uma já existente são atualizadas "
                           "(o resumo é substituído e o novo trecho vira um item no histórico); "
                           "as demais são criadas.", wrap=True))
        esquema = QPlainTextEdit(ESQUEMA)
        esquema.setObjectName("caixaJson")
        esquema.setReadOnly(True)
        esquema.setFixedHeight(esquema.fontMetrics().lineSpacing() * 21 + 16)
        C.addWidget(esquema)
        C.addSpacing(6)
        C.addWidget(rotulo("Cole o JSON aqui:", "rotuloCampo"))
        self.caixa = QPlainTextEdit()
        C.addWidget(self.caixa, 1)
        self.resultado = rotulo("", wrap=True)
        C.addWidget(self.resultado)
        C.addLayout(linha(None, botao("Importar", self._importar, "primario"), botao("Fechar", self.reject),
                          margens=(0, 6, 0, 0)))

    def _importar(self):
        try:
            itens = dados.parse_import_text(self.caixa.toPlainText())
        except ValueError as e:
            self._mostrar(str(e), erro=True)
            return
        criadas, atualizadas, ignoradas = dados.import_items(self.codice.data, itens)
        self.codice.salvar()
        self._mostrar(dados.import_summary(criadas, atualizadas, ignoradas))
        self.caixa.clear()

    def _mostrar(self, texto, erro=False):
        self.resultado.setObjectName("erro" if erro else "")
        self.resultado.style().unpolish(self.resultado)
        self.resultado.style().polish(self.resultado)
        self.resultado.setText(texto)
