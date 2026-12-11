"""Mede o Scriptorium DENTRO do app (QtWebEngine), sem o limite do vsync, nas mesmas cenas de
prototipos/sala-3d/ferramentas/medir-fps-observatorio.mjs (que mede no Chrome). Os dois no
mesmo tamanho dão a comparação justa:

    .venv\\Scripts\\python ferramentas\\medir_scriptorium.py [--tamanho 1600x900] [--cenas biblioteca,500]
    node prototipos\\sala-3d\\ferramentas\\medir-fps-observatorio.mjs --tamanho 1600x900 --dpr 1 --cenas biblioteca,500

A janela é a principal do app, com a Teia em OpenGL por perto (a configuração real). APPDATA
temporário: os dados reais nunca são tocados. Não captura a tela.
"""

import argparse
import json
import os
import statistics
import sys
import tempfile

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

CENAS = {
    "biblioteca": ("", {"biblioteca": True}),
    "era2": ("observatorio&pendentes=depois&era=2", {}),
    "500": ("observatorio&estrelas=500", {}),
    "500-girando": ("observatorio&estrelas=500", {"girar": True}),
    "500-escolhida": ("observatorio&estrelas=500", {"escolher": True}),
    "787": ("observatorio&pendentes=depois&era=3", {}),
}

PREPARAR = {
    "girar": """(() => { const c = window.__sala.observatorio.obs.cam; let n = 0;
        const passo = () => { c.definirOrbita({ dTheta: n * 0.4, dPhi: Math.sin(n / 40) * 8 }); n++; requestAnimationFrame(passo); };
        requestAnimationFrame(passo); })()""",
    "escolher": """(() => { const c = window.__sala.observatorio.obs.constelacao; const g = new Array(c.n).fill(0);
        for (const a of c.arestas) { g[c.indiceDe(a.a)]++; g[c.indiceDe(a.b)]++; }
        window.__sala.observatorio.obs.teia.escolher(g.indexOf(Math.max(...g))); })()""",
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tamanho", default="1600x900")
    ap.add_argument("--cenas", default="biblioteca,era2,500,500-girando,500-escolhida,787")
    ap.add_argument("--vsync", action="store_true", help="mantém o limite do vsync (60 fps)")
    args = ap.parse_args()
    largura, altura = (int(v) for v in args.tamanho.split("x"))
    pedidas = args.cenas.split(",")

    tmp = tempfile.mkdtemp(prefix="codice_medida_")
    os.environ["APPDATA"] = os.path.join(tmp, "appdata")
    os.makedirs(os.environ["APPDATA"])
    sys.path.insert(0, os.path.join(RAIZ, "ferramentas"))
    import exemplo_da_sala
    exemplo_da_sala.gravar(os.environ["APPDATA"], "eras")   # as oito eras: era2 e 787 são delas
    os.environ.pop("CODICE_SEM_SALA", None)
    if not args.vsync:
        os.environ["QTWEBENGINE_CHROMIUM_FLAGS"] = "--disable-gpu-vsync --disable-frame-rate-limit"
    sys.path.insert(0, RAIZ)
    from codice.app import criar_aplicacao
    app = criar_aplicacao([])
    from PySide6.QtCore import QTimer, QUrl

    from codice.autoteste import memoria_mb
    from codice.sala import web
    from codice.ui.janela import JanelaPrincipal
    j = JanelaPrincipal()
    j.show()
    s = j.scriptorium
    j.resize(j.width() + largura - s.vista.width(), j.height() + altura - s.vista.height())

    fila = list(pedidas)
    resultados = []

    def js(codigo, depois=None):
        if depois:
            s.pagina.runJavaScript(codigo, 0, depois)
        else:
            s.pagina.runJavaScript(codigo)

    def proxima():
        if not fila:
            for r in resultados:
                print(r)
            j.close()
            return
        nome = fila.pop(0)
        query, opcoes = CENAS[nome]
        url = web.endereco_inicial(f"{query}&gpu")
        s.vista.load(QUrl(url))
        esperar(nome, opcoes, url, 0)

    def esperar(nome, opcoes, url, tentativas):
        # o endereço confere: logo depois do load(), quem responde ainda é a página anterior
        cond = f"location.href === {json.dumps(url)} && window.__sala?.pronta" + ("" if opcoes.get("biblioteca") else " && !!window.__sala.observatorio.obs?.constelacao")
        def ver(ok):
            if ok:
                if not opcoes.get("biblioteca"):
                    js("window.__sala.observatorio.obs.constelacao.assentarJa()")
                for k in ("girar", "escolher"):
                    if opcoes.get(k):
                        js(f"(() => {{ try {{ {PREPARAR[k]}; return 'ok'; }} catch (e) {{ return String(e); }} }})()",
                           lambda r, k=k: r != "ok" and print(f"{nome}: {k} falhou: {r}"))
                QTimer.singleShot(2500, lambda: amostrar(nome, opcoes, []))
            elif tentativas > 240:
                resultados.append(f"{nome}: não ficou pronta em 60 s")
                proxima()
            else:
                QTimer.singleShot(250, lambda: esperar(nome, opcoes, url, tentativas + 1))
        js(f"!!({cond})", ver)

    def amostrar(nome, opcoes, amostras):
        if len(amostras) < 8:
            js("window.__sala.fps", lambda v: (amostras.append(v or 0), QTimer.singleShot(500, lambda: amostrar(nome, opcoes, amostras))))
            return
        def fechar(texto):
            info = json.loads(texto)
            fps = statistics.mean(amostras)
            gpu = info.get("gpu") or {}
            passes = " · ".join(f"{n.replace('obs: ', '').replace('bib: ', '')} {ms:.2f}"
                                for n, ms in (gpu.get("passes") or {}).items()
                                if opcoes.get("biblioteca") or n.startswith("obs"))
            mem = memoria_mb()
            resultados.append(f"{nome:15} GPU {gpu.get('total', float('nan')):5.2f} ms · {fps:5.0f} FPS "
                              f"({1000 / max(fps, 1e-9):5.2f} ms) · {info['n']} estrelas · memória: app {mem['app']} MB, "
                              f"Chromium {mem['chromium']} MB\n{'':17}{passes}")
            proxima()
        js("JSON.stringify({ n: window.__sala.observatorio.obs?.constelacao?.n ?? 0, gpu: window.__sala.gpu })", fechar)

    QTimer.singleShot(500, lambda: print(f"vista {s.vista.width()}x{s.vista.height()}, "
                                         f"vsync {'ligado' if args.vsync else 'desligado'}"))
    QTimer.singleShot(1000, proxima)
    app.exec()


if __name__ == "__main__":
    main()
