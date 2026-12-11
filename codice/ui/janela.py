"""Janela principal: barra lateral em couro + abas Scriptorium, Tomo, Teia do Destino, Biblioteca,
Oráculo e Mapa."""

import datetime
import json
import os

from PySide6.QtCore import QTimer
from PySide6.QtGui import QIcon
from PySide6.QtWidgets import (QCheckBox, QFileDialog, QHBoxLayout, QInputDialog, QMainWindow,
                               QMessageBox, QTabWidget, QVBoxLayout, QWidget)

from .. import dados, tema
from ..mapa.aba import AbaMapa
from ..sala.aba import AbaScriptorium
from ..teia.aba import AbaTeia
from .ajuda import Ajuda
from .barra_lateral import BarraLateral
from .biblioteca import AbaBiblioteca, _progresso_modal
from .editor import Editor
from .estado import Codice
from .fila_indexacao import FilaIndexacao
from .ficha import Ficha
from .importacao import Importacao
from .servico_semantico import ServicoSemantico
from .sugestoes import Sugestoes
from .tarefas import rodar
from .tomo import AbaTomo
from .versoes import Versoes
from .widgets import JanelaPergaminho, botao, couro, linha, rotulo


class JanelaPrincipal(QMainWindow):
    def __init__(self, codice=None):
        super().__init__()
        self.codice = codice or Codice()
        self.filtro = "todos"
        self.busca = ""
        self._janelas_abertas = []
        self._leitores = {}           # livro_id -> janela do leitor
        self.fila = FilaIndexacao(self)
        self.semantico = ServicoSemantico(self.codice, self)
        self.setWindowIcon(QIcon(tema.asset("icon.ico")))
        self.resize(1260, 800)
        self.setMinimumSize(960, 620)

        central = couro(QWidget(), "moldura")
        raiz = QHBoxLayout(central)
        raiz.setContentsMargins(0, 0, 0, 0)
        raiz.setSpacing(0)
        self.barra = BarraLateral(self)
        raiz.addWidget(self.barra)

        direita = QWidget()
        lay_dir = QVBoxLayout(direita)
        lay_dir.setContentsMargins(0, 0, 0, 0)
        self.abas = QTabWidget()
        self.abas.setDocumentMode(True)
        self.abas.tabBar().setDrawBase(False)
        self.scriptorium = AbaScriptorium(self.codice)
        self.tomo = AbaTomo()
        self.teia = AbaTeia(self.codice)
        self.abas.addTab(self.scriptorium, "Scriptorium")   # a primeira: o app abre na sala
        self.abas.addTab(self.tomo, "Tomo")
        self.abas.addTab(self.teia, "Teia do Destino")
        self.biblioteca = AbaBiblioteca(self, self.fila)
        self.abas.addTab(self.biblioteca, "Biblioteca")
        self.semantico.estado.connect(self.biblioteca.estado_semantico.setText)
        from .oraculo import AbaOraculo
        self.oraculo = AbaOraculo(self)
        self.abas.addTab(self.oraculo, "Oráculo")
        self.semantico.estado.connect(self.oraculo.estado.setText)
        self.mapa = AbaMapa()
        self.abas.addTab(self.mapa, "Mapa")
        lay_dir.addWidget(self.abas)
        raiz.addWidget(direita, 1)
        self.setCentralWidget(central)

        self.barra.filtro_mudou.connect(self.definir_filtro)
        self.barra.busca_mudou.connect(self.definir_busca)
        self.tomo.abrir_entrada.connect(self.abrir_ficha)
        self.teia.abrir_ficha.connect(self.abrir_ficha)
        self.abas.currentChanged.connect(self._aba_mudou)
        self.codice.mudou.connect(self.atualizar_tudo)
        self.atualizar_tudo()
        QTimer.singleShot(1500, self.fila.retomar_pendentes)   # continua indexações interrompidas
        QTimer.singleShot(2500, self.semantico.agora)          # campanha e embeddings em dia
        self.fila.mudou.connect(self._livro_mudou)

    # ---- atualização
    def atualizar_tudo(self):
        self.setWindowTitle(self.codice.titulo)
        self.barra.atualizar(self.codice, self.filtro)
        self.tomo.reconstruir(self.codice.entradas)
        self.tomo.filtrar(self.filtro, self.busca)
        if self.abas.currentWidget() is self.teia:
            self.teia.reconstruir()

    def definir_filtro(self, chave):
        self.filtro = chave
        self.barra.atualizar(self.codice, self.filtro)
        self.tomo.filtrar(self.filtro, self.busca)

    def definir_busca(self, texto):
        self.busca = texto
        self.tomo.filtrar(self.filtro, self.busca)
        self.teia.definir_busca(texto)

    def _aba_mudou(self, indice):
        self.scriptorium.ativar(self.abas.widget(indice) is self.scriptorium)
        self.teia.ativar(self.abas.widget(indice) is self.teia)
        self.mapa.ativar(self.abas.widget(indice) is self.mapa)

    # ---- janelas
    def _mostrar(self, janela, modal):
        if modal:
            janela.exec()
        else:
            self._janelas_abertas.append(janela)
            janela.destroyed.connect(lambda *_: self._janelas_abertas.remove(janela)
                                     if janela in self._janelas_abertas else None)
            janela.show()
        return janela

    def _original(self, entrada):
        """A entrada guardada nos dados (pelo id). Editar uma cópia não muda nada no arquivo —
        foi assim que um Signal(dict) já fez a edição "não pegar"."""
        return self.codice.entrada(entrada.get("id")) or entrada

    def abrir_ficha(self, entrada):
        return self._mostrar(Ficha(self, self._original(entrada)), modal=False)

    def nova_entrada(self):
        return self._mostrar(Editor(self, None), modal=True)

    def editar_entrada(self, entrada):
        return self._mostrar(Editor(self, self._original(entrada)), modal=True)

    def abrir_importacao(self):
        return self._mostrar(Importacao(self), modal=True)

    def abrir_sugestoes(self):
        return self._mostrar(Sugestoes(self), modal=True)

    def abrir_versoes(self):
        return self._mostrar(Versoes(self), modal=True)

    def abrir_ajuda(self):
        return self._mostrar(Ajuda(self), modal=False)

    def abrir_leitor(self, livro_id, pagina=1, destaque=None, ate_pagina=None):
        """Abre (ou traz para a frente) o leitor do livro, na página, com o trecho destacado.
        Com ate_pagina, o destaque é procurado da página até ela (trechos que cruzam páginas)."""
        from ..biblioteca import indice
        from .leitor import Leitor
        leitor = self._leitores.get(livro_id)
        if leitor is None:
            con = indice.conectar()
            lv = indice.livro(con, livro_id)
            con.close()
            if not lv:
                QMessageBox.warning(self, "Biblioteca", "Este livro não está mais na biblioteca.")
                return None
            leitor = Leitor(self, lv)
            self._leitores[livro_id] = leitor
            leitor.destroyed.connect(lambda *_: self._leitores.pop(livro_id, None))
            leitor.show()
        if destaque and ate_pagina and ate_pagina > pagina:
            for p in range(pagina, ate_pagina + 1):
                if leitor._achar(p, destaque):
                    pagina = p
                    break
        leitor.abrir_em(pagina, destaque)
        return leitor

    def _livro_mudou(self, livro_id):
        if not self.fila.indexando(livro_id):
            self.semantico.agendar()   # trechos novos (ou removidos): atualiza os embeddings

    def abrir_config_oraculo(self):
        from .config_oraculo import ConfigurarOraculo
        return self._mostrar(ConfigurarOraculo(self), modal=True)

    def fechar_leitor(self, livro_id):
        leitor = self._leitores.pop(livro_id, None)
        if leitor:
            leitor.close()

    # ---- ações
    def excluir_entrada(self, entrada, pai=None):
        entrada = self._original(entrada)
        resp = QMessageBox.question(pai or self, "Excluir", f'Excluir "{entrada["name"]}" permanentemente?')
        if resp != QMessageBox.StandardButton.Yes:
            return False
        self.codice.data["entries"] = [e for e in self.codice.entradas if e.get("id") != entrada.get("id")]
        self.codice.salvar()
        return True

    def renomear_codice(self):
        novo, ok = QInputDialog.getText(self, "Renomear códice", "Novo título:", text=self.codice.titulo)
        if ok and novo.strip():
            self.codice.data["title"] = novo.strip()
            self.codice.salvar()

    def exportar_backup(self):
        opcoes = OpcoesBackup(self)
        if not opcoes.exec():
            return
        com_livros = opcoes.com_livros.isChecked()
        hoje = datetime.date.today().isoformat()
        if com_livros:
            caminho, _ = QFileDialog.getSaveFileName(self, "Exportar backup", f"codice_backup_{hoje}.zip", "ZIP (*.zip)")
        else:
            caminho, _ = QFileDialog.getSaveFileName(self, "Exportar backup", f"codice_backup_{hoje}.json", "JSON (*.json)")
        if not caminho:
            return
        if not com_livros:
            try:
                dados.export_backup(self.codice.data, caminho)
                QMessageBox.information(self, "Backup exportado", f"Backup salvo em:\n{caminho}")
            except Exception as e:
                QMessageBox.critical(self, "Erro", f"Não consegui salvar o backup:\n{e}")
            return
        from ..biblioteca.backup import exportar_zip
        copia = json.loads(json.dumps(self.codice.data))
        dlg = _progresso_modal(self, "Exportando o backup com os livros…", 1)

        def pronto(n):
            dlg.close()
            if n is not None:
                QMessageBox.information(self, "Backup exportado",
                                        f"Backup salvo em:\n{caminho}\n\n{n} livro(s) incluído(s).")

        tarefa = rodar(lambda cancelar, progresso: exportar_zip(copia, caminho, cancelar, progresso),
                       ao_progresso=lambda a, t: (dlg.setMaximum(max(t, 1)), dlg.setValue(a)),
                       ao_concluir=pronto,
                       ao_falhar=lambda msg: (dlg.close(),
                                              QMessageBox.critical(self, "Erro", f"Não consegui salvar o backup:\n{msg}")))
        dlg.canceled.connect(tarefa.cancelar)
        dlg.show()

    def abrir_pasta_dados(self):
        try:
            os.startfile(dados.data_dir())  # Windows
        except Exception:
            QMessageBox.information(self, "Pasta dos dados", f"Seus dados estão em:\n{dados.data_file()}")

    def closeEvent(self, event):
        self.teia.ativar(False)
        self.scriptorium.encerrar()
        self.fila.encerrar()   # a indexação em andamento continua na próxima abertura
        self.semantico.encerrar()
        self.mapa.salvar_agora()
        dados.save_data(self.codice.data)  # como na versão Tkinter: salva ao fechar
        super().closeEvent(event)


class OpcoesBackup(JanelaPergaminho):
    def __init__(self, pai):
        super().__init__(pai, "Exportar Backup", 540, 300)
        self.corpo.addWidget(rotulo("O backup guarda os dados da campanha (entradas, laços, crônicas) num arquivo "
                                    ".json, que você pode guardar onde quiser.", wrap=True))
        self.com_livros = QCheckBox("Incluir também os livros da biblioteca (PDFs) — gera um .zip, bem maior")
        self.com_livros.setChecked(False)   # desmarcada por padrão
        self.corpo.addWidget(self.com_livros)
        self.corpo.addStretch(1)
        self.corpo.addLayout(linha(None, botao("Exportar…", self.accept, "primario"), botao("Cancelar", self.reject)))
