"""Aba Scriptorium: a sala 3D (biblioteca e Observatório) dentro do app, num QWebEngineView.

A página lê os dados do códice pela ponte ao abrir e recebe os dados novos a cada salvamento
(Codice.mudou), agrupados: vários salvamentos seguidos viram um envio só. Ela só lê: nada
volta da página para os dados nesta fase.

Sem QtWebEngine, sem o build da sala ou sem WebGL 2, a aba mostra um aviso discreto em vez de
uma tela preta.
"""

from PySide6.QtCore import QTimer, QUrl, Qt
from PySide6.QtGui import QColor
from PySide6.QtWidgets import QLabel, QStackedLayout, QVBoxLayout, QWidget

from .. import tema
from . import motor, web

AVISO_SEM_MOTOR = "O Scriptorium não está disponível nesta instalação ({motivo})."
AVISO_SEM_BUILD = ("O Scriptorium ainda não foi gerado. Rode, em prototipos/sala-3d:\n"
                   "npm run build:app")
AVISO_SEM_WEBGL = ("Este computador não oferece WebGL 2, que o Scriptorium precisa para "
                   "desenhar a sala.\n{motivo}")
AVISO_CAIU = "O Scriptorium parou de responder. Troque de aba e volte para recarregar."


# salvamentos seguidos (uma importação, várias decisões) viram um envio só
ESPERA_ENVIO_MS = 150


class AbaScriptorium(QWidget):
    def __init__(self, codice=None, parent=None):
        """codice: o estado compartilhado (ui/estado.Codice); sem ele, a sala abre vazia."""
        super().__init__(parent)
        self.codice = codice
        self.setObjectName("scriptorium")
        self.setAttribute(Qt.WidgetAttribute.WA_StyledBackground, True)
        self.setStyleSheet(f"#scriptorium {{ background: {tema.SALA_FUNDO}; }}")
        self.ponte = None
        self.vista = None
        self.pagina = None
        self.motivo = ""          # por que a sala não está aparecendo ("" = está)
        self.carregada = False
        self._caiu = False
        self._envio = QTimer(self)
        self._envio.setSingleShot(True)
        self._envio.setInterval(ESPERA_ENVIO_MS)
        self._envio.timeout.connect(self._enviar_dados)

        self._pilha = QStackedLayout(self)
        self._aviso = QLabel()
        self._aviso.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self._aviso.setWordWrap(True)
        self._aviso.setStyleSheet(f"color: {tema.SALA_TEXTO}; font-family: '{tema.FONTE_TEXTO}';"
                                  " font-size: 15px; padding: 40px;")
        self._pilha.addWidget(self._aviso)

        ok, motivo = motor.motor_disponivel()
        if not ok:
            self._mostrar_aviso(AVISO_SEM_MOTOR.format(motivo=motivo))
        elif not web.sala_disponivel():
            self._mostrar_aviso(AVISO_SEM_BUILD)
        else:
            self._criar_vista()

    # ---- montagem
    def _criar_vista(self):
        from PySide6.QtWebChannel import QWebChannel
        from PySide6.QtWebEngineCore import QWebEngineScript
        from PySide6.QtWebEngineWidgets import QWebEngineView

        from .ponte import Ponte, script_do_canal
        self.vista = QWebEngineView(self)
        self.vista.setContextMenuPolicy(Qt.ContextMenuPolicy.NoContextMenu)
        self.pagina = motor.nova_pagina(self.vista)
        self.pagina.setBackgroundColor(QColor(tema.SALA_FUNDO))
        self.ponte = Ponte(self, dados=(lambda: self.codice.data) if self.codice is not None else None)
        canal = QWebChannel(self.pagina)
        canal.registerObject("ponte", self.ponte)
        self.pagina.setWebChannel(canal)
        script = QWebEngineScript()
        script.setName("qwebchannel")
        script.setSourceCode(script_do_canal())
        script.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentCreation)
        script.setWorldId(QWebEngineScript.ScriptWorldId.MainWorld)
        script.setRunsOnSubFrames(False)
        self.pagina.scripts().insert(script)
        self.pagina.renderProcessTerminated.connect(self._processo_caiu)
        self.pagina.loadFinished.connect(self._carregou)
        self.ponte.sem_webgl.connect(lambda m: self._mostrar_aviso(AVISO_SEM_WEBGL.format(motivo=m)))
        self.vista.setPage(self.pagina)
        self._pilha.addWidget(self.vista)
        self._pilha.setCurrentWidget(self.vista)
        self.vista.load(QUrl(web.endereco_inicial()))
        if self.codice is not None:
            self.codice.mudou.connect(self._envio.start)

    def _enviar_dados(self):
        if self.ponte is not None and self.pagina is not None:
            self.ponte.enviar_dados()

    def _mostrar_aviso(self, texto):
        self.motivo = texto
        self._aviso.setText(texto)
        self._pilha.setCurrentWidget(self._aviso)

    def _carregou(self, ok):
        self.carregada = bool(ok)
        if not ok:
            self._mostrar_aviso("Não consegui abrir o Scriptorium.")

    def _processo_caiu(self, status, codigo):
        print("Scriptorium: o processo da página terminou:", status, codigo)
        self._caiu = True
        self._mostrar_aviso(AVISO_CAIU)

    # ---- ciclo de vida
    def ativar(self, ativa):
        """Chamado pela janela ao trocar de aba. Oculta, a página já pausa sozinha (o
        navegador avisa a sala por visibilitychange); se o processo caiu, recarrega ao voltar."""
        if ativa and self._caiu and self.vista is not None:
            self._caiu = False
            self._pilha.setCurrentWidget(self.vista)
            self.vista.reload()

    def encerrar(self):
        """Solta a página antes do perfil (o QtWebEngine reclama, e às vezes trava, se o perfil
        for destruído com uma página viva)."""
        self._envio.stop()
        if self.codice is not None and self.ponte is not None:
            try:
                self.codice.mudou.disconnect(self._envio.start)
            except (RuntimeError, TypeError):
                pass
        if self.pagina is not None:
            from shiboken6 import delete
            pagina, self.pagina = self.pagina, None
            delete(pagina)
