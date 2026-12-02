"""Indexação de um livro, retomável: pode ser interrompida a qualquer momento e continua de onde
parou (o status de cada página fica gravado). Sem Qt: a interface roda isto numa thread.

Etapas: 1. análise do documento (cabeçalhos repetidos, fontes); 2. extração página a página
(com OCR das escaneadas, se houver Tesseract); 3. divisão em trechos e índice de palavras.
"""

import json

from . import indice, ocr
from .armazem import caminho_pdf
from .extracao import analisar_documento, blocos_da_pagina, elementos_da_pagina, texto_simples
from .idioma import idiomas_ocr
from .trechos import dividir_em_trechos


class Cancelado(Exception):
    pass


def indexar_livro(con, livro_id, cancelar=lambda: False, progresso=lambda etapa, atual, total: None,
                  estado_ocr=None):
    """Indexa (ou continua indexando) um livro. Devolve o registro final do livro.
    cancelar() é consultado entre as páginas; se devolver True, para e marca "cancelado"."""
    import pymupdf
    lv = indice.livro(con, livro_id)
    if lv is None:
        raise KeyError(livro_id)
    estado_ocr = estado_ocr or ocr.estado_ocr()
    indice.atualizar_livro(con, livro_id, status="indexando", erro=None)
    doc = pymupdf.open(caminho_pdf(lv))
    try:
        # 1. análise do documento inteiro (rápida: sem OCR)
        analise = json.loads(lv["analise"]) if lv["analise"] else None
        if analise is None:
            analise = analisar_documento(doc, cancelar, lambda i, n: progresso("analisando", i, n))
            if analise is None:
                raise Cancelado()
            indice.atualizar_livro(con, livro_id, analise=json.dumps(analise, ensure_ascii=False))
        repetidos = set(analise["repetidos"])
        estilo = analise["estilo"]

        # 2. páginas pendentes
        idiomas = None
        if estado_ocr["disponivel"]:
            idiomas = ocr.idiomas_para(idiomas_ocr(lv["idioma"]), estado_ocr["idiomas"])
        pendentes = indice.paginas_pendentes(con, livro_id)
        total = len(doc)
        feitas = total - len(pendentes)
        for num in pendentes:
            if cancelar():
                raise Cancelado()
            page = doc[num - 1]
            if texto_simples(page):
                blocos, w, h = blocos_da_pagina(page)
                indice.gravar_pagina(con, livro_id, num, "texto", elementos_da_pagina(blocos, w, h, repetidos, estilo))
            elif idiomas and page.get_images():
                tp = ocr.textpage_ocr(page, idiomas, estado_ocr["tessdata"])
                blocos, w, h = blocos_da_pagina(page, textpage=tp)
                # no OCR, o tamanho das letras não é confiável: só parágrafos, sem títulos
                indice.gravar_pagina(con, livro_id, num, "ocr", elementos_da_pagina(blocos, w, h, repetidos, None))
            else:
                indice.gravar_pagina(con, livro_id, num, "sem_texto", [])
            feitas += 1
            progresso("paginas", feitas, total)

        # 3. trechos + índice de palavras
        progresso("trechos", 0, 1)
        trechos = dividir_em_trechos(indice.elementos_das_paginas(con, livro_id), lv["idioma"])
        indice.gravar_trechos(con, livro_id, trechos)
        cont = indice.contagem_paginas(con, livro_id)
        indice.atualizar_livro(con, livro_id, status="indexado", sem_texto=cont["sem_texto"], com_ocr=cont["ocr"])
        progresso("trechos", 1, 1)
    except Cancelado:
        indice.atualizar_livro(con, livro_id, status="cancelado")
    except Exception as e:
        indice.atualizar_livro(con, livro_id, status="erro", erro=f"{type(e).__name__}: {e}")
        raise
    finally:
        doc.close()
    return indice.livro(con, livro_id)
