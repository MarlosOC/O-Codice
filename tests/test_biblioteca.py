"""Biblioteca (7A): extração, OCR, trechos, índice FTS5, indexação retomável e armazenamento.
Só PDFs de exemplo gerados aqui (tests/pdfs_exemplo.py) e APPDATA temporário."""
import os

import pytest

pymupdf = pytest.importorskip("pymupdf")

import pdfs_exemplo as px  # noqa: E402
from codice.biblioteca import armazem, extracao, indexador, indice, ocr, trechos  # noqa: E402
from codice.biblioteca.idioma import detectar_idioma  # noqa: E402

SEM_OCR = {"disponivel": False, "tessdata": None, "idiomas": [], "mensagem": "sem OCR"}


@pytest.fixture
def pdfs(tmp_path):
    return {
        "pt": px.livro_pt(str(tmp_path / "manual pt.pdf")),
        "en": px.livro_en(str(tmp_path / "city.pdf")),
        "colunas": px.livro_duas_colunas(str(tmp_path / "colunas.pdf")),
        "scan": px.livro_com_pagina_escaneada(str(tmp_path / "scan.pdf")),
    }


def elementos(caminho, pagina=0):
    doc = pymupdf.open(caminho)
    an = extracao.analisar_documento(doc)
    b, w, h = extracao.blocos_da_pagina(doc[pagina])
    return extracao.elementos_da_pagina(b, w, h, set(an["repetidos"]), an["estilo"]), an


def adicionar(con, caminho, **kw):
    exame = armazem.examinar_pdf(caminho)
    return armazem.adicionar(
        con, exame, kw.get("titulo", exame["titulo"]), kw.get("sigla", exame["sigla"]), kw.get("idioma", exame["idioma"]))


# ---- extração

def test_duas_colunas_lidas_na_ordem(pdfs):
    els, _ = elementos(pdfs["colunas"])
    textos = [e["texto"] for e in els]
    assert textos[0] == "Bestiário das Duas Colunas" and els[0]["t"] == "h"
    rotulos = [t.split(":")[0] for t in textos[1:]]
    assert rotulos == [f"ESQUERDA {i}" for i in range(1, 7)] + [f"DIREITA {i}" for i in range(1, 7)]


def test_cabecalhos_e_rodapes_repetidos_sao_removidos(pdfs):
    els, an = elementos(pdfs["pt"], pagina=2)
    assert set(an["repetidos"]) == {"manual do aventureiro de teste", "página #"}
    tudo = " ".join(e["texto"] for e in els)
    assert "Manual do Aventureiro" not in tudo and "Página 3" not in tudo
    assert "página 3, parágrafo 1" in tudo  # o texto do corpo que cita "página" fica


def test_titulos_por_tamanho_e_peso(pdfs):
    els, an = elementos(pdfs["pt"], pagina=0)
    assert an["estilo"]["corpo"] == 10.0
    assert els[0] == {"t": "h", "nivel": 1, "texto": "Capítulo 1: Águas Profundas"}
    assert els[1] == {"t": "h", "nivel": 2, "texto": "Distritos 1"}
    assert all(e["t"] == "p" for e in els[2:])


def test_hifenizacao_e_titulo_em_negrito_do_tamanho_do_corpo():
    bloco_titulo = {"bbox": (60, 100, 300, 112), "linhas": [
        {"texto": "Encontros Aleatórios", "tam": 10.0, "negrito": True, "bbox": (60, 100, 300, 112)}]}
    bloco_p = {"bbox": (60, 120, 500, 160), "linhas": [
        {"texto": "Os goblins atacam em embos-", "tam": 10.0, "negrito": False, "bbox": (60, 120, 500, 132)},
        {"texto": "cadas ao anoitecer.", "tam": 10.0, "negrito": False, "bbox": (60, 134, 500, 146)}]}
    estilo = {"corpo": 10.0, "niveis": {"20.0": 1}, "titulo_negrito": 2}
    els = extracao.elementos_da_pagina([bloco_titulo, bloco_p], 595, 842, set(), estilo)
    assert els == [{"t": "h", "nivel": 2, "texto": "Encontros Aleatórios"},
                   {"t": "p", "texto": "Os goblins atacam em emboscadas ao anoitecer."}]


def test_metadados_provaveis(pdfs):
    ex_pt = armazem.examinar_pdf(pdfs["pt"])
    assert ex_pt["titulo"] == "Manual do Aventureiro de Teste" and ex_pt["idioma"] == "pt"
    assert ex_pt["sigla"] == "MAT" and ex_pt["paginas"] == 6 and ex_pt["capa_png"].startswith(b"\x89PNG")
    ex_en = armazem.examinar_pdf(pdfs["en"], siglas_existentes={"CST"})   # "City of Splendors Test"
    assert ex_en["idioma"] == "en" and ex_en["sigla"] == "CST2"            # sigla já usada ganha número
    assert armazem.sigla_provavel("Forgotten Realms Campaign Setting") == "FRCS"
    assert detectar_idioma("") == "pt"


# ---- trechos

def test_trechos_por_secao_com_tamanho_e_sobreposicao():
    paginas = []
    texto = "Frase de exemplo sobre a cidade e seus segredos. " * 12   # ~600 caracteres
    for n in range(1, 9):
        els = [{"t": "p", "texto": f"[p{n}] " + texto} for _ in range(3)]
        if n == 1:
            els.insert(0, {"t": "h", "nivel": 1, "texto": "Capítulo 1"})
        if n == 5:
            els.insert(0, {"t": "h", "nivel": 2, "texto": "Seção B"})
        paginas.append((n, els))
    tr = trechos.dividir_em_trechos(paginas, "pt")
    assert len(tr) >= 4
    for t in tr[:-1]:
        assert trechos.MINIMO - 200 <= len(t["texto"]) <= trechos.MAXIMO + 50, len(t["texto"])
    for a, b in zip(tr, tr[1:]):
        if b["caminho"] == a["caminho"]:
            assert b["texto"].startswith(a["texto"][-trechos.SOBREPOSICAO:][:40].split(" ", 1)[1][:20])
    assert tr[0]["caminho"] == "Capítulo 1" and tr[0]["pag_ini"] == 1
    assert any(t["caminho"] == "Capítulo 1 > Seção B" for t in tr)
    assert tr[-1]["pag_fim"] == 8


def test_sem_titulos_os_trechos_acompanham_as_paginas():
    pagina = [{"t": "p", "texto": "Texto corrido da página, sem títulos. " * 60}]   # ~2300 caracteres
    tr = trechos.dividir_em_trechos([(n, pagina) for n in range(1, 5)], "en")
    assert [(t["pag_ini"], t["pag_fim"]) for t in tr] == [(1, 1), (1, 2), (2, 3), (3, 4)] or \
        all(t["pag_fim"] - t["pag_ini"] <= 1 for t in tr)
    assert all(t["idioma"] == "en" and t["caminho"] == "" for t in tr)


def test_paragrafo_enorme_e_partido():
    enorme = "Uma frase longa sobre o mapa. " * 400
    tr = trechos.dividir_em_trechos([(1, [{"t": "p", "texto": enorme}])])
    assert len(tr) >= 4 and all(len(t["texto"]) <= trechos.MAXIMO + 10 for t in tr)


# ---- índice, busca e indexação

def test_indexar_buscar_sem_acentos(pdfs):
    con = indice.conectar()
    lid = adicionar(con, pdfs["pt"])
    lv = indexador.indexar_livro(con, lid, estado_ocr=SEM_OCR)
    assert lv["status"] == "indexado" and lv["sem_texto"] == 0
    tr = indice.trechos_do_livro(con, lid)
    assert tr and tr[0]["caminho"].startswith("Capítulo 1: Águas Profundas")
    achados = indice.buscar(con, "aguas profundas")
    assert achados and achados[0]["livro_id"] == lid and "[" in achados[0]["destaque"]
    assert indice.buscar(con, "BOCEJ")                       # prefixo no último termo
    assert indice.buscar(con, "portal dragão") != []          # sem tudo, aceita qualquer termo
    assert indice.buscar(con, "xyzzy") == []
    assert indice.buscar(con, "aguas", livros_ids=["outro"]) == []


def test_duplicata_pelo_hash(pdfs, tmp_path):
    con = indice.conectar()
    assert adicionar(con, pdfs["pt"])
    copia = tmp_path / "outro nome.pdf"
    copia.write_bytes(open(pdfs["pt"], "rb").read())
    assert adicionar(con, str(copia)) is None
    assert len(indice.livros(con)) == 1


def test_indexacao_retoma_de_onde_parou(pdfs):
    con = indice.conectar()
    lid = adicionar(con, pdfs["pt"])
    paginas_feitas = []

    def progresso(etapa, atual, total):
        if etapa == "paginas":
            paginas_feitas.append(atual)

    lv = indexador.indexar_livro(con, lid, cancelar=lambda: len(paginas_feitas) >= 2,
                                 progresso=progresso, estado_ocr=SEM_OCR)
    assert lv["status"] == "cancelado"
    assert indice.contagem_paginas(con, lid)["pendente"] == 4
    lv = indexador.indexar_livro(con, lid, estado_ocr=SEM_OCR)
    assert lv["status"] == "indexado" and indice.contagem_paginas(con, lid)["pendente"] == 0
    retomado = [t["texto"] for t in indice.trechos_do_livro(con, lid)]
    indice.zerar_indexacao(con, lid)
    indexador.indexar_livro(con, lid, estado_ocr=SEM_OCR)
    assert [t["texto"] for t in indice.trechos_do_livro(con, lid)] == retomado   # igual a do zero


def test_remover_apaga_arquivos(pdfs):
    con = indice.conectar()
    lid = adicionar(con, pdfs["en"])
    lv = indice.livro(con, lid)
    assert os.path.exists(armazem.caminho_pdf(lv)) and os.path.exists(armazem.caminho_capa(lid))
    assert armazem.caminho_pdf(lv).startswith(os.environ["APPDATA"])     # dentro da pasta de dados
    armazem.remover(con, lid)
    assert not os.path.exists(armazem.caminho_pdf(lv)) and not os.path.exists(armazem.caminho_capa(lid))
    assert indice.livros(con) == []


# ---- OCR

def test_sem_tesseract_paginas_ficam_sem_texto(pdfs):
    con = indice.conectar()
    lid = adicionar(con, pdfs["scan"])
    lv = indexador.indexar_livro(con, lid, estado_ocr=SEM_OCR)
    assert lv["status"] == "indexado" and lv["sem_texto"] == 1 and lv["com_ocr"] == 0


def test_estado_ocr_sem_instalacao(tmp_path, monkeypatch):
    monkeypatch.setattr(ocr, "LOCAIS_PADRAO", [])
    monkeypatch.delenv("TESSDATA_PREFIX", raising=False)
    e = ocr.estado_ocr(str(tmp_path))
    assert not e["disponivel"] and "Tesseract" in e["mensagem"] and "Portuguese" in e["mensagem"]
    assert ocr.idiomas_para("por+eng", ["eng", "osd"]) == "eng"
    assert ocr.idiomas_para("por", ["eng"]) is None


@pytest.mark.skipif(not ocr.estado_ocr()["disponivel"], reason="Tesseract não instalado")
def test_ocr_le_pagina_escaneada(pdfs):
    con = indice.conectar()
    lid = adicionar(con, pdfs["scan"])
    lv = indexador.indexar_livro(con, lid)
    assert lv["com_ocr"] == 1 and lv["sem_texto"] == 0
    texto = " ".join(t["texto"] for t in indice.trechos_do_livro(con, lid)).upper()
    assert "DRAGAO" in texto and "TESOURO" in texto
    assert indice.buscar(con, "dragao vermelho")


def test_titulo_sem_destaque_usa_o_nome_do_arquivo(pdfs):
    ex = armazem.examinar_pdf(pdfs["scan"])          # sem metadados e sem título maior que o texto
    assert ex["titulo"] == "scan"
    ex = armazem.examinar_pdf(pdfs["colunas"])       # sem metadados, mas com título grande
    assert ex["titulo"] == "Bestiário das Duas Colunas"


def test_variavel_sem_ocr_desliga_o_tesseract(monkeypatch):
    monkeypatch.setenv("CODICE_SEM_OCR", "1")
    e = ocr.estado_ocr()
    assert not e["disponivel"] and "Tesseract não encontrado" in e["mensagem"]
