"""Capturas do Scriptorium dentro do app (a janela principal, por QWidget.grab(): nunca a tela).

    .venv\\Scripts\\python ferramentas\\capturas_scriptorium.py [--saida pasta] [--prefixo app2] [--modo eras|uma-era]

APPDATA temporário com os dados de exemplo da sala no formato do app (ferramentas/exemplo_da_sala.py):
os dados reais nunca são tocados. A sala lê os dados pela ponte, como no uso de verdade.

- modo "eras" (as oito eras do exemplo): a estante, um livro aberto (com o aviso de só leitura),
  o Observatório (com o aviso dos laços), uma inscrição nova feita pelo app aparecendo na estante
  sem recarregar a página, e o Tomo;
- modo "uma-era" (787 inscrições sem eras, como os dados reais de hoje): a estante e o Observatório.
"""

import argparse
import os
import sys
import tempfile

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--saida", default=os.path.join(RAIZ, "prototipos", "sala-3d", "capturas"))
    ap.add_argument("--prefixo", default="app2")
    ap.add_argument("--modo", default="eras", choices=("eras", "uma-era"))
    args = ap.parse_args()
    os.makedirs(args.saida, exist_ok=True)

    os.environ["APPDATA"] = os.path.join(tempfile.mkdtemp(prefix="codice_capturas_"), "appdata")
    os.makedirs(os.environ["APPDATA"])
    sys.path.insert(0, os.path.join(RAIZ, "ferramentas"))
    import exemplo_da_sala
    exemplo_da_sala.gravar(os.environ["APPDATA"], args.modo)
    os.environ.pop("CODICE_SEM_SALA", None)
    os.environ["CODICE_SALA_QUERY"] = "t=12"          # tempo fixo: capturas reprodutíveis
    sys.path.insert(0, RAIZ)
    from codice.app import criar_aplicacao
    app = criar_aplicacao([])
    from PySide6.QtCore import QTimer, QUrl

    from codice import dados
    from codice.sala import web
    from codice.ui.janela import JanelaPrincipal
    j = JanelaPrincipal()
    j.show()
    s = j.scriptorium
    j.resize(j.width() + 1600 - s.vista.width(), j.height() + 900 - s.vista.height())
    prefixo = f"{args.prefixo}-{args.modo}"

    def foto(nome):
        caminho = os.path.join(args.saida, f"{prefixo}-{nome}.png")
        j.grab().save(caminho)
        print(caminho)

    def esperar(cond, fn, tentativas=0):
        """Roda fn quando a condição (JavaScript) for verdadeira (ou depois de ~60 s)."""
        s.pagina.runJavaScript(f"!!({cond})", 0, lambda ok: fn() if ok or tentativas >= 240 else
                               QTimer.singleShot(250, lambda: esperar(cond, fn, tentativas + 1)))

    def carregar(extra, fn, obs=False):
        url = web.endereco_inicial(extra)
        s.vista.load(QUrl(url))
        cond = f"location.href === '{url}' && window.__sala?.pronta"
        if obs:
            cond += " && window.__sala.observatorio.obs?.constelacao"
        esperar(cond, fn)

    passos = []

    def seguir():
        if passos:
            passos.pop(0)()
        else:
            j.close()

    def depois(ms, fn):
        QTimer.singleShot(ms, fn)

    # ---- biblioteca
    def biblioteca():
        depois(1500, lambda: (foto("1-biblioteca"), seguir()))

    # ---- livro aberto e o aviso de só leitura (um clique na página)
    def livro():
        s.pagina.runJavaScript("window.__sala.interacoes.leitura.abrir('2-local-1')")
        esperar("window.__sala.interacoes.leitura.fase === 'lendo'", lambda: depois(800, clicar))

    def clicar():
        s.pagina.runJavaScript("window.__sala.interacoes.leitura.escrita.clique({ x: 0.25, y: 0 })")
        depois(400, lambda: (foto("2-livro-so-leitura"), seguir()))

    # ---- Observatório (o aviso dos laços aparece ao chegar)
    def observatorio():
        era = 3 if args.modo == "eras" else 1
        carregar(f"t=12&observatorio&era={era}", lambda: (
            s.pagina.runJavaScript("window.__sala.observatorio.obs.constelacao.assentarJa()"),
            depois(2500, lambda: (foto("3-observatorio"), seguir()))), obs=True)

    # ---- uma inscrição nova pelo app chega à estante sem recarregar a página
    def sincronia():
        carregar("t=12", lambda: depois(1000, inscrever))

    def inscrever():
        j.codice.entradas.append({
            "id": dados.new_id(), "category": "faccao", "name": "Guilda dos Cartógrafos",
            "summary": "Inscrita pelo Tomo enquanto a sala estava aberta.", "tags": [], "aliases": [],
            "related": [], "log": [], "createdAt": dados.now_iso(), "updatedAt": dados.now_iso()})
        j.codice.salvar()          # Era I (sem o campo "era"): surge o volume Facções I
        esperar("window.__sala.sincronizacoes >= 1", lambda: depois(500, focar))

    def focar():
        s.pagina.runJavaScript("""(() => {
            const l = window.__sala.arrumacao.livros.find((x) => x.volume.id === '1-faccao-1');
            window.__sala.interacoes.focarLivro(l.volume.id, l.volume.capitulos[0]); })()""")
        depois(2500, lambda: (foto("4-sincronia-volume-novo"), seguir()))

    def tomo():
        j.abas.setCurrentWidget(j.tomo)
        depois(400, lambda: (foto("5-tomo"), seguir()))

    if args.modo == "eras":
        passos += [biblioteca, livro, observatorio, sincronia, tomo]
    else:
        passos += [biblioteca, observatorio]
    esperar("window.__sala?.pronta", seguir)
    app.exec()


if __name__ == "__main__":
    main()
