"""Capturas da sala dentro do app (a janela, por QWidget.grab(): nunca a tela).

    .venv\\Scripts\\python ferramentas\\capturas_sala.py [--saida pasta] [--prefixo app3] [--modo eras|uma-era]

APPDATA temporário com os dados de exemplo da sala no formato do app (ferramentas/exemplo_da_sala.py):
os dados reais nunca são tocados. A sala lê os dados pela ponte, como no uso de verdade.

- modo "eras" (as oito eras do exemplo): a estante, a etiqueta de um objeto (o baú, com o mouse
  em cima), um livro aberto com a folha do capítulo, o menu de pausa (e Configurações, Ajuda e a
  confirmação de Sair com alterações pendentes), a busca (Ctrl+K), o baú, o Acervo, o mapa sobre
  a mesa, o Observatório (com os laços sugeridos, se houver) e uma inscrição nova (gravada pelo
  app) aparecendo na estante sem recarregar. Confere também se o backdrop-filter (o vidro
  desfocado dos painéis) funciona no QtWebEngine: a busca é fotografada com e sem ele;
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
    ap.add_argument("--prefixo", default="app3")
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
    from codice.sala.janela import JanelaSala
    j = JanelaSala()
    j.show()
    s = j.cena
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

    # ---- a etiqueta de um objeto: o mouse sobre o baú
    def etiqueta():
        s.pagina.runJavaScript("""(() => {
            const [x, y] = window.__sala.naTela(window.__sala.pontoDe('bau'));
            const c = document.querySelector('#palco canvas');
            c.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true, pointerType: 'mouse' }));
        })()""")
        depois(900, lambda: (foto("1b-etiqueta-bau"), seguir()))

    # ---- livro aberto e a folha do capítulo
    def livro():
        s.pagina.runJavaScript("window.__sala.interacoes.leitura.abrir('2-local-1')")
        esperar("window.__sala.interacoes.leitura.fase === 'lendo'", lambda: depois(800, livro_folha))

    def livro_folha():
        foto("2-livro")
        s.pagina.runJavaScript("window.__sala.interacoes.leitura.proxima?.(); window.__sala.interacoes.leitura.abrirFolha()")
        depois(900, lambda: (foto("2b-folha-do-capitulo"), fechar_livro()))

    def fechar_livro():
        s.pagina.runJavaScript("window.__sala.camadas.folha.fechar(); window.__sala.interacoes.leitura.sair()")
        esperar("!window.__sala.interacoes.leitura.ativa", lambda: depois(1500, seguir))

    # ---- as folhas por cima da sala
    def camada(nome, js_abrir, js_fechar, espera=900):
        def passo():
            s.pagina.runJavaScript(js_abrir)
            depois(espera, lambda: (foto(nome), s.pagina.runJavaScript(js_fechar), depois(500, seguir)))
        return passo

    pausa = camada("3-pausa", "window.__sala.camadas.pausa.abrir()", "window.__sala.camadas.pausa.fechar()")
    configuracoes = camada("3b-configuracoes", "window.__sala.camadas.pausa.abrir(); window.__sala.camadas.pausa.mostrar('configuracoes')",
                           "window.__sala.camadas.pausa.fechar()", 1200)
    ajuda = camada("3h-ajuda", "window.__sala.camadas.pausa.abrir(); window.__sala.camadas.pausa.mostrar('ajuda')",
                   "window.__sala.camadas.pausa.fechar()")

    # Sair com algo escrito e não confirmado: a confirmação (Cancelar fecha a pergunta)
    def sair_pendente():
        s.pagina.runJavaScript("window.__sala.interacoes.temPendencias = () => true; window.__sala.camadas.pausa.abrir();"
                               " [...document.querySelectorAll('.arc-item-menu')].at(-1).click()")
        depois(900, lambda: (foto("3i-sair-pendente"), s.pagina.runJavaScript(
            "document.querySelector('.arc-dialogo .arc-botao').click(); window.__sala.camadas.pausa.fechar()"), depois(500, seguir)))

    # o vidro (backdrop-filter) funciona? a busca com e sem ele, e a diferença atrás do painel
    def vidro():
        s.pagina.runJavaScript("window.__sala.interacoes.busca.abrir(); window.__sala.interacoes.busca.digitar('har');"
                               " JSON.stringify({ suporta: CSS.supports('backdrop-filter', 'blur(14px)'),"
                               " valor: getComputedStyle(document.querySelector('.busca')).backdropFilter })",
                               0, lambda r: print("backdrop-filter:", r))
        depois(900, vidro_sem)

    def vidro_sem():
        com = j.grab().toImage()
        s.pagina.runJavaScript("document.documentElement.style.setProperty('--arc-desfoque', 'none')")
        depois(600, lambda: vidro_comparar(com))

    def vidro_comparar(com):
        sem = j.grab().toImage()
        sem.save(os.path.join(args.saida, f"{prefixo}-3c-busca-sem-vidro.png"))
        # a diferença média (0–255) dentro do painel da busca: perto de 0 = o filtro não age
        s.pagina.runJavaScript("JSON.stringify((() => { const r = document.querySelector('.busca').getBoundingClientRect();"
                               " return [r.left, r.top, r.width, r.height, devicePixelRatio]; })())", 0,
                               lambda r: (comparar(com, sem, r), s.pagina.runJavaScript(
                                   "document.documentElement.style.removeProperty('--arc-desfoque');"
                                   " window.__sala.interacoes.busca.fechar()"), depois(500, seguir)))

    def comparar(a, b, r):
        import json
        x, y, w, h, dpr = json.loads(r)
        dy = j.height() - s.vista.height()    # a vista começa abaixo de nada (sem menus): 0
        soma = n = 0
        for py in range(int(y * dpr) + 4, int((y + h) * dpr) - 4, 6):
            for px in range(int(x * dpr) + 4, int((x + w) * dpr) - 4, 6):
                ca, cb = a.pixelColor(px, py + dy), b.pixelColor(px, py + dy)
                soma += abs(ca.red() - cb.red()) + abs(ca.green() - cb.green()) + abs(ca.blue() - cb.blue())
                n += 3
        print(f"vidro: diferença média atrás da busca com e sem backdrop-filter = {soma / max(n, 1):.2f}")

    busca = camada("3c-busca", "window.__sala.interacoes.busca.abrir(); (() => { const c = document.querySelector('.busca-campo');"
                   " c.value = 'har'; c.dispatchEvent(new Event('input')); })()", "window.__sala.interacoes.busca.fechar()")
    bau = camada("3d-bau", "window.__sala.interacoes.irAoObjeto('bau'); setTimeout(() => window.__sala.camadas.bau.abrir(), 1000)",
                 "window.__sala.camadas.bau.fechar()", 2200)
    acervo = camada("3e-acervo", "window.__sala.interacoes.irAoObjeto('acervo'); setTimeout(() => window.__sala.camadas.acervo.abrir(), 1000)",
                    "window.__sala.camadas.acervo.fechar()", 2200)

    def mapa():
        s.pagina.runJavaScript("window.__sala.interacoes.irAoObjeto('mapa')")
        depois(1300, lambda: (foto("3f-mesa-mapa"), j.abrir_mapa(), depois(600, fechar_mapa)))

    def fechar_mapa():
        foto("3g-mapa-aberto")
        j.fechar_mapa()
        depois(1500, seguir)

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
            "summary": "Inscrita pelo app enquanto a sala estava aberta.", "tags": [], "aliases": [],
            "related": [], "log": [], "createdAt": dados.now_iso(), "updatedAt": dados.now_iso()})
        j.codice.salvar()          # Era I (sem o campo "era"): surge o volume Facções I
        esperar("window.__sala.sincronizacoes >= 1", lambda: depois(500, focar))

    def focar():
        s.pagina.runJavaScript("""(() => {
            const l = window.__sala.arrumacao.livros.find((x) => x.volume.id === '1-faccao-1');
            window.__sala.interacoes.focarLivro(l.volume.id, l.volume.capitulos[0]); })()""")
        depois(2500, lambda: (foto("4-sincronia-volume-novo"), seguir()))

    if args.modo == "eras":
        passos += [biblioteca, etiqueta, livro, pausa, configuracoes, ajuda, sair_pendente, busca, vidro, bau, acervo, mapa,
                   observatorio, sincronia]
    else:
        passos += [biblioteca, observatorio]
    esperar("window.__sala?.pronta", seguir)
    app.exec()


if __name__ == "__main__":
    main()
