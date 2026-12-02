"""Autoteste do app empacotado: com a variável CODICE_AUTOTESTE=<pasta>, o app abre, confere
fontes, texturas, ícones e a Teia, grava um relatório (autoteste.json) e capturas na pasta e
fecha sozinho. Serve para conferir o .exe sem clicar em nada. Não salva nada nos dados.

Opcionais (use SEMPRE com APPDATA temporário):
- CODICE_AUTOTESTE_PDFS=<pasta com PDFs de exemplo>: adiciona e indexa os PDFs, busca no
  índice e abre o leitor (prova que o PyMuPDF e o OCR funcionam dentro do .exe);
- CODICE_AUTOTESTE_ORACULO=1: se o Ollama responder, gera embeddings e faz uma pergunta curta;
- CODICE_AUTOTESTE_MAPA=<imagem>: prepara o mapa em blocos, desenha uma marcação e captura a aba
  (prova que o plugin JPEG está no .exe).
"""

import json
import os
import time

from PySide6.QtCore import QTimer

from . import dados, tema


def _biblioteca(rel, pasta, pasta_pdfs, janela):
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
    con.close()
    if livros:
        con = indice.conectar()
        lid = indice.livros(con)[0]["id"]
        con.close()
        leitor = janela.abrir_leitor(lid, 1)
        rel["biblioteca"]["leitor_abriu"] = leitor is not None and not leitor.imagem.pixmap().isNull()
        if leitor:
            leitor.grab().save(os.path.join(pasta, "leitor.png"))
            leitor.close()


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
    janela.abas.setCurrentWidget(janela.mapa)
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
    janela.mapa.grab().save(os.path.join(pasta, "mapa.png"))


def agendar(app, janela, pasta, inicio):
    os.makedirs(pasta, exist_ok=True)
    rel = {"aberto_em_s": round(time.perf_counter() - inicio, 2), "dados": dados.data_dir()}

    def checar_recursos():
        rel["fontes"] = {"titulo": tema.FONTE_TITULO, "texto": tema.FONTE_TEXTO,
                         "embutidas": tema.FONTES_CARREGADAS}
        rel["texturas"] = {n: not tema.textura(n).isNull()
                           for n in ("papiro_1", "papiro_2", "papiro_3", "queimado", "folha", "couro")}
        rel["icones"] = {c: not tema.svg_pixmap("cat_" + c, "#000000", 18).isNull()
                         for c in ("personagem", "jogador", "local", "evento", "faccao", "item", "lore")}
        rel["executavel"] = bool(getattr(__import__("sys"), "frozen", False))
        rel["abas"] = [janela.abas.tabText(i) for i in range(janela.abas.count())]
        janela.grab().save(os.path.join(pasta, "tomo.png"))
        janela.abas.setCurrentIndex(1)

    def checar_teia():
        teia = janela.teia
        rel["teia"] = {"opengl": teia.usando_opengl, "motivo_2d": teia.motivo_2d,
                       "nos": len(teia.grafo.ids)}
        vista = teia.vista
        if teia.usando_opengl:
            rel["teia"]["contexto_ok"] = vista.ctx is not None
            rel["teia"]["ms_por_quadro"] = round(sum(vista.tempos_ms) / max(len(vista.tempos_ms), 1), 2)
            rel["teia"]["quadros"] = len(vista.tempos_ms)
            vista.grabFramebuffer().save(os.path.join(pasta, "teia.png"))
        else:
            vista.grab().save(os.path.join(pasta, "teia.png"))
        janela.teia.ativar(False)
        try:
            if os.environ.get("CODICE_AUTOTESTE_PDFS"):
                _biblioteca(rel, pasta, os.environ["CODICE_AUTOTESTE_PDFS"], janela)
            if os.environ.get("CODICE_AUTOTESTE_ORACULO"):
                _oraculo(rel)
            if os.environ.get("CODICE_AUTOTESTE_MAPA"):
                _mapa(rel, pasta, os.environ["CODICE_AUTOTESTE_MAPA"], janela)
        except Exception as e:  # o relatório registra a falha em vez de o .exe travar
            import traceback
            rel["erro"] = f"{type(e).__name__}: {e}"
            rel["traceback"] = traceback.format_exc()[-2000:]
        with open(os.path.join(pasta, "autoteste.json"), "w", encoding="utf-8") as f:
            json.dump(rel, f, ensure_ascii=False, indent=2)
        janela.fila.encerrar(0)
        janela.semantico.encerrar(0)
        app.exit(0)   # sai sem passar pelo closeEvent: o autoteste não salva nada

    QTimer.singleShot(800, checar_recursos)
    QTimer.singleShot(3500, checar_teia)
