"""O motor da sala: o QtWebEngine com o esquema codice://, o bloqueio de rede e o perfil
persistente (o armazenamento da própria página: arrumação da estante, era vista, qualidade).
O esquema também serve a capa e as páginas dos PDFs do Acervo (desenhadas na hora).

Ordem obrigatória: `preparar_antes_do_qapp()` roda ANTES de criar o QApplication (o esquema
precisa ser registrado e o QtWebEngine importado antes dele).
"""

import os

from PySide6.QtCore import QBuffer, QByteArray, QIODevice

from . import web

_preparado = False
_erro_motor = ""
_acervo = None     # função que devolve o acervo.Paginas da sala aberta (ou None)


def definir_acervo(fonte):
    """Quem desenha as páginas dos PDFs para codice://sala/_acervo/... (sala/cena.py)."""
    global _acervo
    _acervo = fonte


def motor_disponivel():
    """(True, "") se o QtWebEngine pode ser usado; senão (False, motivo)."""
    if not _preparado:
        return False, "o QtWebEngine não foi preparado antes do QApplication"
    return not _erro_motor, _erro_motor


def desligado_por_variavel():
    return os.environ.get("CODICE_SEM_SALA") == "1"


def preparar_antes_do_qapp():
    """Registra o esquema codice:// e carrega o QtWebEngine. Precisa rodar antes do QApplication.
    Sem o QtWebEngine (ou com CODICE_SEM_SALA=1), a janela mostra um aviso no lugar da sala."""
    global _preparado, _erro_motor
    if _preparado:
        return
    _preparado = True
    if desligado_por_variavel():
        _erro_motor = "desligado (CODICE_SEM_SALA=1)"
        return
    try:
        from PySide6.QtCore import QCoreApplication, Qt
        from PySide6.QtWebEngineCore import QWebEngineUrlScheme
        import PySide6.QtWebEngineWidgets  # noqa: F401  (precisa vir antes do QApplication)
    except ImportError as e:
        _erro_motor = f"QtWebEngine ausente ({e})"
        return
    esquema = QWebEngineUrlScheme(web.ESQUEMA.encode())
    esquema.setSyntax(QWebEngineUrlScheme.Syntax.Host)
    esquema.setFlags(QWebEngineUrlScheme.Flag.SecureScheme
                     | QWebEngineUrlScheme.Flag.LocalScheme
                     | QWebEngineUrlScheme.Flag.LocalAccessAllowed
                     | QWebEngineUrlScheme.Flag.CorsEnabled
                     | QWebEngineUrlScheme.Flag.FetchApiAllowed)
    QWebEngineUrlScheme.registerScheme(esquema)
    # Contextos compartilhados e o Qt Quick (que o QWebEngineView usa por dentro) em OpenGL.
    # Veio do tempo em que a Teia antiga (QOpenGLWidget) dividia a janela com a sala (sem isso,
    # a página ficava com innerWidth 0); continua por ser a configuração medida e testada, e
    # porque a interface antiga (legacy/interface_qt) ainda abre a Teia com o mesmo app.
    from PySide6.QtQuick import QQuickWindow, QSGRendererInterface
    QCoreApplication.setAttribute(Qt.ApplicationAttribute.AA_ShareOpenGLContexts)
    QQuickWindow.setGraphicsApi(QSGRendererInterface.GraphicsApi.OpenGL)
    os.environ["QTWEBENGINE_CHROMIUM_FLAGS"] = web.flags_do_chromium(os.environ.get("QTWEBENGINE_CHROMIUM_FLAGS", ""))


def _criar_classes():
    """As classes que herdam do QtWebEngine (só existem se ele estiver instalado)."""
    from PySide6.QtWebEngineCore import (QWebEngineUrlRequestInterceptor,
                                         QWebEngineUrlRequestJob, QWebEngineUrlSchemeHandler)

    class ArquivosDaSala(QWebEngineUrlSchemeHandler):
        """Serve codice://sala/<caminho> a partir da pasta do build da sala."""

        def __init__(self, raiz, parent=None):
            super().__init__(parent)
            self.raiz = raiz

        def requestStarted(self, job):
            url = job.requestUrl().toString()
            rota = web.rota_do_acervo(url)
            if rota is not None:
                self._acervo(job, rota)
                return
            alvo = web.arquivo_do_endereco(self.raiz, url)
            if alvo is None:
                job.fail(QWebEngineUrlRequestJob.Error.UrlNotFound)
                return
            try:
                with open(alvo, "rb") as f:
                    conteudo = f.read()
            except OSError:
                job.fail(QWebEngineUrlRequestJob.Error.RequestFailed)
                return
            self._responder(job, web.tipo_de(alvo), conteudo)

        def _responder(self, job, tipo, conteudo):
            buf = QBuffer(job)   # vive enquanto a resposta for lida
            buf.setData(QByteArray(conteudo))
            buf.open(QIODevice.OpenModeFlag.ReadOnly)
            job.reply(tipo.encode(), buf)

        def _acervo(self, job, rota):
            paginas = _acervo() if _acervo else None
            conteudo = None
            if paginas is not None:
                try:
                    if rota[0] == "capa":
                        conteudo = paginas.capa(rota[1])
                    else:
                        conteudo = paginas.pagina(rota[1], rota[2], rota[3])
                except Exception as e:  # noqa: BLE001  (PDF ilegível: a página mostra o erro)
                    print("Sala: não consegui desenhar", rota, e)
            if conteudo is None:
                job.fail(QWebEngineUrlRequestJob.Error.UrlNotFound)
            else:
                self._responder(job, "image/png", conteudo)

    class SemRede(QWebEngineUrlRequestInterceptor):
        """Recusa todo endereço que não seja da própria sala (REGRA DE REDE)."""

        def __init__(self, parent=None):
            super().__init__(parent)
            self.recusados = []

        def interceptRequest(self, info):
            url = info.requestUrl().toString()
            if not web.endereco_permitido(url):
                info.block(True)
                self.recusados.append(url)
                print("Scriptorium: endereço recusado:", url)

    from PySide6.QtWebEngineCore import QWebEnginePage

    class PaginaDaSala(QWebEnginePage):
        """A página não sai da sala: navegar para qualquer outro endereço é recusado, e
        janelas novas (target=_blank, window.open) não abrem."""

        def acceptNavigationRequest(self, url, tipo, principal):
            ok = web.navegacao_permitida(url.toString())
            if not ok:
                print("Scriptorium: navegação recusada:", url.toString())
            return ok

        def createWindow(self, tipo):
            return None

    return ArquivosDaSala, SemRede, PaginaDaSala


_perfil = None


def nova_pagina(parent):
    """Uma página do Scriptorium, no perfil da sala."""
    return _criar_classes()[2](perfil(), parent)


def perfil():
    """O perfil do Scriptorium (um só por app): armazenamento da página em
    %APPDATA%\\CodiceDaCampanha\\sala, o esquema codice:// e o bloqueio de rede."""
    global _perfil
    if _perfil is not None:
        return _perfil
    from PySide6.QtWebEngineCore import QWebEngineProfile, QWebEngineSettings

    from ..dados import data_dir
    ArquivosDaSala, SemRede, _ = _criar_classes()
    pasta = os.path.join(data_dir(), "sala")
    p = QWebEngineProfile("sala")
    p.setPersistentStoragePath(os.path.join(pasta, "armazenamento"))
    p.setCachePath(os.path.join(pasta, "cache"))
    p.setHttpCacheType(QWebEngineProfile.HttpCacheType.NoCache)   # os arquivos já são locais
    p.setPersistentCookiesPolicy(QWebEngineProfile.PersistentCookiesPolicy.NoPersistentCookies)
    p.setSpellCheckEnabled(False)
    p._arquivos = ArquivosDaSala(web.pasta_da_sala(), p)
    p._sem_rede = SemRede(p)
    p.installUrlSchemeHandler(web.ESQUEMA.encode(), p._arquivos)
    p.setUrlRequestInterceptor(p._sem_rede)
    s = p.settings()
    s.setAttribute(QWebEngineSettings.WebAttribute.WebGLEnabled, True)
    s.setAttribute(QWebEngineSettings.WebAttribute.Accelerated2dCanvasEnabled, True)
    s.setAttribute(QWebEngineSettings.WebAttribute.LocalContentCanAccessRemoteUrls, False)
    s.setAttribute(QWebEngineSettings.WebAttribute.PluginsEnabled, False)
    s.setAttribute(QWebEngineSettings.WebAttribute.PdfViewerEnabled, False)
    s.setAttribute(QWebEngineSettings.WebAttribute.DnsPrefetchEnabled, False)
    s.setAttribute(QWebEngineSettings.WebAttribute.NavigateOnDropEnabled, False)
    s.setAttribute(QWebEngineSettings.WebAttribute.ShowScrollBars, False)
    _perfil = p
    return p
