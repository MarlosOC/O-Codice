"""Capturas do Scriptorium dentro do app (a janela principal, por QWidget.grab(): nunca a tela).

    .venv\\Scripts\\python ferramentas\\capturas_scriptorium.py [--saida pasta] [--prefixo app1]

APPDATA temporário e os dados de exemplo da sala: os dados reais nunca são tocados.
Fotos: a biblioteca, o Observatório, a Teia e o Tomo com o Scriptorium por perto, e os avisos
(sem WebGL 2, sem o build da sala).
"""

import argparse
import os
import sys
import tempfile

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--saida", default=os.path.join(RAIZ, "prototipos", "sala-3d", "capturas"))
    ap.add_argument("--prefixo", default="app1")
    args = ap.parse_args()
    os.makedirs(args.saida, exist_ok=True)

    os.environ["APPDATA"] = os.path.join(tempfile.mkdtemp(prefix="codice_capturas_"), "appdata")
    os.makedirs(os.environ["APPDATA"])
    os.environ.pop("CODICE_SEM_SALA", None)
    os.environ["CODICE_SALA_QUERY"] = "t=12"          # tempo fixo: capturas reprodutíveis
    sys.path.insert(0, RAIZ)
    from codice.app import criar_aplicacao
    app = criar_aplicacao([])
    from PySide6.QtCore import QTimer, QUrl

    from codice.sala import aba as aba_mod
    from codice.sala import web
    from codice.ui.janela import JanelaPrincipal
    j = JanelaPrincipal()
    j.show()
    s = j.scriptorium
    j.resize(j.width() + 1600 - s.vista.width(), j.height() + 900 - s.vista.height())

    def foto(nome):
        caminho = os.path.join(args.saida, f"{args.prefixo}-{nome}.png")
        j.grab().save(caminho)
        print(caminho)

    def quando_pronta(fn, url=None, tentativas=0):
        cond = "!!window.__sala?.pronta" if url is None else \
            f"location.href === '{url}' && !!window.__sala?.pronta && !!window.__sala.observatorio.obs?.constelacao"
        s.pagina.runJavaScript(cond, 0, lambda ok: fn() if ok else (
            QTimer.singleShot(250, lambda: quando_pronta(fn, url, tentativas + 1)) if tentativas < 240 else fn()))

    def biblioteca():
        foto("1-scriptorium-biblioteca")
        url = web.endereco_inicial("t=12&observatorio&pendentes=depois")
        s.vista.load(QUrl(url))
        quando_pronta(observatorio, url)

    def observatorio():
        s.pagina.runJavaScript("window.__sala.observatorio.obs.constelacao.assentarJa()")
        QTimer.singleShot(2500, lambda: (foto("2-scriptorium-observatorio"), tomo()))

    def tomo():
        j.abas.setCurrentWidget(j.tomo)
        QTimer.singleShot(400, lambda: (foto("3-tomo"), teia()))

    def teia():
        j.abas.setCurrentWidget(j.teia)
        QTimer.singleShot(1500, lambda: (j.teia.vista.grabFramebuffer().save(
            os.path.join(args.saida, f"{args.prefixo}-4-teia-opengl.png")), avisos()))

    def avisos():
        j.abas.setCurrentWidget(j.scriptorium)
        s.ponte.sem_webgl.emit("O navegador embutido não conseguiu criar um contexto WebGL 2.")
        QTimer.singleShot(300, lambda: foto("5-aviso-sem-webgl"))
        QTimer.singleShot(600, lambda: (s._mostrar_aviso(aba_mod.AVISO_SEM_BUILD), foto("6-aviso-sem-build"), j.close()))

    quando_pronta(lambda: QTimer.singleShot(1500, biblioteca))
    app.exec()


if __name__ == "__main__":
    main()
