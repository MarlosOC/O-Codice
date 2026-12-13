"""Autoteste do app empacotado: com a variável CODICE_AUTOTESTE=<pasta>, o app abre, confere
fontes, texturas, ícones e a sala 3D (se abriu, com que placa, em quanto tempo e com quanta
memória; os dados que chegaram; as folhas de pausa, baú e Acervo), grava um relatório
(autoteste.json) e capturas na pasta e fecha sozinho. Serve para conferir o .exe sem clicar em
nada. Não salva nada nos dados.

Opcionais (use SEMPRE com APPDATA temporário):
- CODICE_AUTOTESTE_PDFS=<pasta com PDFs de exemplo>: adiciona e indexa os PDFs, busca no
  índice e abre o leitor da sala (prova que o PyMuPDF e o OCR funcionam dentro do .exe);
- CODICE_AUTOTESTE_ORACULO=1: se o Ollama responder, gera embeddings e faz uma pergunta curta
  (o Oráculo está fora da interface, mas o código continua no app);
- CODICE_AUTOTESTE_MAPA=<imagem>: prepara o mapa em blocos, desenha uma marcação e captura o
  mapa aberto sobre a sala (prova que o plugin JPEG está no .exe).
"""

import json
import os
import time

from PySide6.QtCore import QTimer

from . import dados, tema


def _biblioteca(rel, pasta_pdfs):
    """Adiciona e indexa os PDFs de exemplo; devolve o id do primeiro livro (ou None)."""
    from .biblioteca import armazem, indexador, indice, ocr
    estado = ocr.estado_ocr()
    rel["ocr"] = {"disponivel": estado["disponivel"], "idiomas": estado["idiomas"], "mensagem": estado["mensagem"]}
    con = indice.conectar()
    livros = []
    for nome in sorted(os.listdir(pasta_pdfs)):
        if not nome.lower().endswith(".pdf"):
            continue
        ex = armazem.examinar_pdf(os.path.join(pasta_pdfs, nome))
        lid = armazem.adicionar(con, ex, ex["titulo"], ex["sigla"], ex["idioma"]) or ex["hash"]
        lv = indexador.indexar_livro(con, lid, estado_ocr=estado)
        livros.append({"arquivo": nome, "status": lv["status"], "paginas": lv["paginas"], "com_ocr": lv["com_ocr"],
                       "sem_texto": lv["sem_texto"], "trechos": len(indice.trechos_do_livro(con, lid))})
    rel["biblioteca"] = {"livros": livros,
                         "busca_harpistas": len(indice.buscar(con, "harpistas")),
                         "busca_dragao_ocr": len(indice.buscar(con, "dragao vermelho"))}
    primeiro = indice.livros(con)[0]["id"] if livros else None
    con.close()
    return primeiro


def _oraculo(rel):
    from . import config
    from .biblioteca import indice
    from .oraculo import busca, ollama, perguntas, vetores
    e = ollama.estado()
    rel["oraculo"] = {"ollama_ok": e["ok"], "mensagem": e["mensagem"]}
    if not e["ok"]:
        return
    con = indice.conectar()
    c = ollama.Cliente()
    vetores.vetorizar_pendentes(con, c, config.obter("modelo_embeddings"))
    itens, aviso = busca.buscar(con, "Quem são os Harpistas?", c, k=4)
    r = perguntas.rotular(itens)
    t = time.perf_counter()
    texto = "".join(c.conversar(perguntas.mensagens("Quem são os Harpistas?", r)))
    rel["oraculo"].update(trechos=len(itens), aviso=aviso, segundos=round(time.perf_counter() - t, 1),
                          resposta=perguntas.texto_simples(texto, r)[:400])
    con.close()


def _mapa(rel, pasta, imagem, janela):
    from .mapa import anotacoes, blocos
    t = time.perf_counter()
    info = blocos.gerar_piramide(imagem)
    rel["mapa"] = {"tamanho": [info["largura"], info["altura"]], "niveis": len(info["niveis"]),
                   "blocos": blocos.total_blocos(info["largura"], info["altura"]),
                   "segundos": round(time.perf_counter() - t, 1)}
    janela.abrir_mapa()
    janela.mapa.carregar()
    vista = janela.mapa.vista
    vista.ajustar()
    cx, cy = info["largura"] / 2, info["altura"] / 2
    e = vista.escala
    vista.adicionar(anotacoes.nova("texto", [(cx - 200 / e, cy - 40 / e)], tema.MAPA_TINTAS[2][1],
                                   texto="Autoteste do mapa", tamanho=36 / e))
    vista.adicionar(anotacoes.nova("simbolo", [(cx, cy + 60 / e)], tema.MAPA_TINTAS[0][1], 3 / e,
                                   simbolo="castelo", tamanho=60 / e))
    vista.zoom(3.0)
    vista.update()
    from PySide6.QtCore import QCoreApplication
    for _ in range(3):
        QCoreApplication.processEvents()
        vista.esperar_blocos()
    rel["mapa"]["blocos_na_memoria"] = len(vista._cache)
    janela.grab().save(os.path.join(pasta, "mapa.png"))


def memoria_mb():
    """Memória (conjunto de trabalho, MB) do processo do app e dos processos do Chromium da
    sala (QtWebEngineProcess). Só no Windows; fora dele, vazio."""
    import subprocess

    def somar(filtro):
        r = subprocess.run(["tasklist", "/FI", filtro, "/FO", "CSV", "/NH"], capture_output=True,
                           text=True, encoding="cp850", errors="replace")
        total = 0
        for linha in r.stdout.splitlines():
            partes = [p.strip('"') for p in linha.split('","')]
            if len(partes) >= 5:
                total += int("".join(c for c in partes[4] if c.isdigit()) or 0)
        return round(total / 1024)
    try:
        return {"app": somar(f"PID eq {os.getpid()}"), "chromium": somar("IMAGENAME eq QtWebEngineProcess.exe")}
    except OSError:
        return {}


def agendar(app, janela, pasta, inicio):
    os.makedirs(pasta, exist_ok=True)
    # aberto_em_epoch: o instante em que a janela apareceu, para medir de fora o tempo total de
    # abertura do .exe (que inclui a extração do arquivo único, antes de o Python começar)
    rel = {"aberto_em_s": round(time.perf_counter() - inicio, 2), "aberto_em_epoch": time.time(),
           "dados": dados.data_dir()}
    cena = janela.cena

    def js(codigo, depois):
        """Roda JavaScript na sala e passa o resultado (JSON lido) adiante."""
        if cena.pagina is None:
            depois(None)
            return

        def ler(texto):
            try:
                depois(json.loads(texto) if isinstance(texto, str) else texto)
            except ValueError:
                depois(texto)
        cena.pagina.runJavaScript(codigo, 0, ler)

    def capturar(nome):
        janela.grab().save(os.path.join(pasta, nome))

    def checar_recursos():
        rel["fontes"] = {"titulo": tema.FONTE_TITULO, "texto": tema.FONTE_TEXTO,
                         "embutidas": tema.FONTES_CARREGADAS}
        rel["texturas"] = {n: not tema.textura(n).isNull()
                           for n in ("papiro_1", "papiro_2", "papiro_3", "queimado", "folha", "couro")}
        rel["icones"] = {c: not tema.svg_pixmap("cat_" + c, "#000000", 18).isNull()
                         for c in ("personagem", "jogador", "local", "evento", "faccao", "item", "lore")}
        rel["executavel"] = bool(getattr(__import__("sys"), "frozen", False))
        rel["janela"] = {"titulo": janela.windowTitle(), "menus": len(janela.menuBar().actions())}
        esperar_sala(0)

    def esperar_sala(tentativas):
        pronta = cena.ponte is not None and bool(cena.ponte.info)
        if pronta or cena.motivo or tentativas >= 120:      # até 30 s
            rel["sala"] = {"pronta": pronta, "motivo": cena.motivo or ("" if pronta else "tempo esgotado"),
                           "info": cena.ponte.info if cena.ponte else {},
                           "pronta_em_s": rel.get("_sala_s"),
                           "memoria_mb": memoria_mb()}
            capturar("sala.png")
            if pronta:
                # os dados do códice chegaram pela ponte: as eras e os livros da estante
                js("JSON.stringify({ eras: window.__sala.eras.map((e) => [e.numero, e.entradas.length]),"
                   " livros: window.__sala.livros.total, somenteLeitura: window.__sala.somenteLeitura })",
                   dados_da_sala)
            else:
                terminar()
        else:
            QTimer.singleShot(250, lambda: esperar_sala(tentativas + 1))

    def dados_da_sala(valor):
        rel["sala"]["dados"] = valor
        rel["sala"]["entradas_no_app"] = len(janela.codice.entradas)
        esperar_abertura(0)

    def esperar_abertura(tentativas):
        """A tela de abertura (a constelação) sai sozinha depois que a sala fica pronta."""
        def ver(valor):
            a = valor if isinstance(valor, dict) else None
            if (a and a.get("terminou")) or a is None or tentativas >= 60:     # até 15 s
                rel["abertura"] = dict(a or {}, saiu_em_s=round(time.perf_counter() - inicio, 2))
                capturar("sala_sem_abertura.png")
                camadas(["pausa", "bau", "acervo"])
            else:
                QTimer.singleShot(250, lambda: esperar_abertura(tentativas + 1))
        js("JSON.stringify(window.__abertura || null)", ver)

    def camadas(fila):
        """Abre cada folha por cima da sala, captura e fecha (pausa, baú, Acervo)."""
        if not fila:
            extras()
            return
        nome = fila[0]
        js(f"window.__sala.camadas.{nome}.abrir(); true",
           lambda _: QTimer.singleShot(900, lambda: fechar_camada(nome, fila)))

    def fechar_camada(nome, fila):
        capturar(f"{nome}.png")

        def contar(n):
            rel.setdefault("camadas", {})[nome] = n == 1
            js(f"window.__sala.camadas.{nome}.fechar(); true", lambda _: camadas(fila[1:]))
        js("JSON.stringify(document.querySelectorAll('.folio-fundo.aberto').length)", contar)

    def extras():
        livro = None
        try:
            if os.environ.get("CODICE_AUTOTESTE_PDFS"):
                livro = _biblioteca(rel, os.environ["CODICE_AUTOTESTE_PDFS"])
            if os.environ.get("CODICE_AUTOTESTE_ORACULO"):
                _oraculo(rel)
        except Exception as e:  # noqa: BLE001  (o relatório registra a falha em vez de o .exe travar)
            falhou(e)
        if livro:
            js(f"window.__sala.camadas.acervo.ler({json.dumps(livro)}, 1); true", lambda _: esperar_leitor(0))
        else:
            mapa()

    def esperar_leitor(tentativas):
        def ver(largura):
            if (largura or 0) > 0 or tentativas >= 40:
                leitor_pronto(largura)
            else:
                QTimer.singleShot(250, lambda: esperar_leitor(tentativas + 1))
        js("JSON.stringify((document.querySelector('.leitor-pagina') || {}).naturalWidth || 0)", ver)

    def leitor_pronto(largura):
        rel["biblioteca"]["leitor_abriu"] = (largura or 0) > 0

        def capturar_e_fechar():
            capturar("leitor.png")
            js("window.__sala.camadas.acervo.leitor.fechar(); true", lambda _: mapa())
        # a folha entra num esmaecer (--arc-entrada): capturada antes, a sala aparece através da página
        QTimer.singleShot(600, capturar_e_fechar)

    def mapa():
        try:
            if os.environ.get("CODICE_AUTOTESTE_MAPA"):
                _mapa(rel, pasta, os.environ["CODICE_AUTOTESTE_MAPA"], janela)
                janela.fechar_mapa()
        except Exception as e:  # noqa: BLE001
            falhou(e)
        terminar()

    def falhou(e):
        import traceback
        rel["erro"] = f"{type(e).__name__}: {e}"
        rel["traceback"] = traceback.format_exc()[-2000:]

    def terminar():
        if cena.ponte is not None:
            rel.setdefault("sala", {})["erros_js"] = list(cena.ponte.erros)
        rel.pop("_sala_s", None)
        rel["memoria_mb"] = memoria_mb()
        cena.encerrar()
        with open(os.path.join(pasta, "autoteste.json"), "w", encoding="utf-8") as f:
            json.dump(rel, f, ensure_ascii=False, indent=2)
        janela.fila.encerrar(0)
        app.exit(0)   # sai sem passar pelo closeEvent: o autoteste não salva nada

    if cena.ponte is not None:
        cena.ponte.pronta.connect(lambda _: rel.setdefault("_sala_s", round(time.perf_counter() - inicio, 2)))
    QTimer.singleShot(800, checar_recursos)
