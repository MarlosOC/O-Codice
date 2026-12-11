"""O Acervo da sala (o livro sobre a mesa): os PDFs da biblioteca como a página os recebe.

- `livros_para_a_sala`: a lista de livros, com o estado da indexação em texto e a ação que
  cabe (pausar, continuar, reindexar). Lógica pura, dada a fila (`ui/fila_indexacao.py`).
- `Paginas`: desenha a capa e as páginas de um PDF (PyMuPDF) para o endereço
  codice://sala/_acervo/... (web.rota_do_acervo) e acha um trecho numa página (os retângulos
  que a página destaca). Roda na thread da interface, com um documento aberto por livro: o
  PyMuPDF não é seguro entre threads (a busca no livro inteiro abre o seu, em segundo plano).
"""

import os
from collections import OrderedDict

from ..biblioteca import armazem, indice
from ..biblioteca.idioma import IDIOMAS

ETAPAS = {"analisando": "analisando o livro", "paginas": "lendo as páginas", "trechos": "montando o índice"}


def texto_status(lv, fila, contagem=None):
    """O estado de um livro, como aparece no Acervo ("indexado · 3 página(s) lida(s) por OCR")."""
    if fila.indexando(lv["id"]):
        etapa, atual, total = fila.ultimo_progresso.get(lv["id"], ("analisando", 0, 1))
        if etapa == "paginas":
            return f"indexando — página {atual} de {total}"
        return f"indexando — {ETAPAS.get(etapa, etapa)}"
    if fila.esta_na_fila(lv["id"]) or lv["status"] == "pendente":
        return "na fila para indexar"
    if lv["status"] == "indexado":
        partes = ["indexado"]
        if lv["com_ocr"]:
            partes.append(f"{lv['com_ocr']} página(s) lida(s) por OCR")
        if lv["sem_texto"]:
            partes.append(f"{lv['sem_texto']} página(s) sem texto")
        return " · ".join(partes)
    if lv["status"] == "cancelado":
        c = contagem or {}
        feitas = lv["paginas"] - c.get("pendente", 0)
        return f"indexação pausada ({feitas} de {lv['paginas']} páginas)"
    if lv["status"] == "erro":
        return f"erro na indexação: {lv['erro'] or ''}"
    return lv["status"]


def acao_do_livro(lv, fila):
    """"pausar" (indexando ou na fila), "continuar" (pausado ou com erro) ou "reindexar"."""
    if fila.indexando(lv["id"]) or fila.esta_na_fila(lv["id"]):
        return "pausar"
    if lv["status"] in ("cancelado", "erro"):
        return "continuar"
    return "reindexar"


def livros_para_a_sala(con, fila):
    saida = []
    for lv in indice.livros(con):
        progresso = None
        if fila.indexando(lv["id"]):
            etapa, atual, total = fila.ultimo_progresso.get(lv["id"], ("analisando", 0, 1))
            progresso = (atual / max(total, 1)) if etapa == "paginas" else 0
        saida.append({
            "id": lv["id"], "titulo": lv["titulo"], "sigla": lv["sigla"],
            "idioma": IDIOMAS.get(lv["idioma"], lv["idioma"]), "paginas": lv["paginas"],
            "estado": texto_status(lv, fila, indice.contagem_paginas(con, lv["id"])),
            "erro": lv["status"] == "erro", "progresso": progresso, "acao": acao_do_livro(lv, fila),
            "capa": os.path.isfile(armazem.caminho_capa(lv["id"])),
        })
    return saida


def fragmentos_para_destacar(texto, palavras=8):
    """Pedaços de um trecho (do mais longo ao mais curto) para achar na página com search_for:
    o texto extraído raramente bate inteiro com o do PDF (quebras de linha, hifenização)."""
    termos = texto.replace("…", " ").replace("[", " ").replace("]", " ").split()
    if not termos:
        return []
    saida = []
    for n in (palavras, 5, 3):
        if len(termos) >= n:
            saida.append(" ".join(termos[:n]))
    saida.append(" ".join(termos[:2]) if len(termos) >= 2 else termos[0])
    return list(dict.fromkeys(saida))


class Paginas:
    """Capa, páginas e trechos dos PDFs do Acervo (na thread da interface)."""

    ABERTOS = 3   # documentos abertos ao mesmo tempo (os mais recentes)

    def __init__(self):
        self._docs = OrderedDict()   # livro_id -> documento do PyMuPDF

    def _doc(self, livro_id):
        if livro_id in self._docs:
            self._docs.move_to_end(livro_id)
            return self._docs[livro_id]
        import pymupdf
        con = indice.conectar()
        try:
            lv = indice.livro(con, livro_id)
        finally:
            con.close()
        if not lv or not os.path.isfile(armazem.caminho_pdf(lv)):
            return None
        doc = pymupdf.open(armazem.caminho_pdf(lv))
        self._docs[livro_id] = doc
        while len(self._docs) > self.ABERTOS:
            self._docs.popitem(last=False)[1].close()
        return doc

    def capa(self, livro_id):
        try:
            with open(armazem.caminho_capa(livro_id), "rb") as f:
                return f.read()
        except OSError:
            return None

    def pagina(self, livro_id, n, escala=1.0):
        """A página n (a partir de 1) em PNG, ou None."""
        import pymupdf
        doc = self._doc(livro_id)
        if doc is None or not 1 <= n <= len(doc):
            return None
        pix = doc[n - 1].get_pixmap(matrix=pymupdf.Matrix(escala, escala), alpha=False)
        return pix.tobytes("png")

    def tamanho(self, livro_id, n):
        """[largura, altura] da página em pontos do PDF, ou None."""
        doc = self._doc(livro_id)
        if doc is None or not 1 <= n <= len(doc):
            return None
        r = doc[n - 1].rect
        return [r.width, r.height]

    def achar(self, livro_id, n, texto):
        """Retângulos [x0, y0, x1, y1] (pontos do PDF) do trecho na página; [] se não achar."""
        doc = self._doc(livro_id)
        if doc is None or not texto or not 1 <= n <= len(doc):
            return []
        page = doc[n - 1]
        for frag in fragmentos_para_destacar(texto):
            rects = page.search_for(frag)
            if rects:
                return [[r.x0, r.y0, r.x1, r.y1] for r in rects]
        return []

    def fechar(self, livro_id=None):
        """Fecha o documento de um livro (antes de removê-lo), ou todos."""
        for lid in [livro_id] if livro_id else list(self._docs):
            doc = self._docs.pop(lid, None)
            if doc is not None:
                doc.close()


def buscar_no_livro(caminho, termo, cancelar, progresso):
    """Todas as ocorrências de `termo` no PDF: [[página, [x0, y0, x1, y1]], ...]. Abre o seu
    próprio documento (roda em segundo plano, por ui/tarefas.rodar)."""
    import pymupdf
    doc = pymupdf.open(caminho)
    achados = []
    try:
        for i, page in enumerate(doc):
            if cancelar():
                return None
            achados += [[i + 1, [r.x0, r.y0, r.x1, r.y1]] for r in page.search_for(termo)]
            if i % 20 == 0:
                progresso(i + 1, len(doc))
    finally:
        doc.close()
    return achados
