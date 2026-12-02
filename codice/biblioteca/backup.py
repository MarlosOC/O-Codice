"""Backup com os livros: um .zip com os dados da campanha, a lista de livros e os PDFs.
O índice fica de fora (é reconstruído a partir dos PDFs)."""

import json
import os
import zipfile

from . import indice
from .armazem import caminho_pdf


def exportar_zip(data, caminho_zip, cancelar=lambda: False, progresso=lambda atual, total: None):
    """Grava o .zip. Devolve o número de livros incluídos (ou None se foi cancelado)."""
    con = indice.conectar()
    try:
        livros = indice.livros(con)
    finally:
        con.close()
    tmp = caminho_zip + ".parcial"
    try:
        with zipfile.ZipFile(tmp, "w", compression=zipfile.ZIP_DEFLATED) as z:
            z.writestr("codice_dados.json", json.dumps(data, ensure_ascii=False, indent=2))
            lista = [{k: lv[k] for k in ("id", "titulo", "sigla", "idioma", "arquivo", "nome_original", "paginas")}
                     for lv in livros]
            z.writestr("biblioteca/livros.json", json.dumps(lista, ensure_ascii=False, indent=2))
            for i, lv in enumerate(livros):
                if cancelar():
                    raise InterruptedError
                progresso(i, len(livros))
                pdf = caminho_pdf(lv)
                if os.path.exists(pdf):   # PDF já é comprimido: guardar sem recomprimir
                    z.write(pdf, f"biblioteca/livros/{lv['arquivo']}", compress_type=zipfile.ZIP_STORED)
            progresso(len(livros), len(livros))
        os.replace(tmp, caminho_zip)
        return len(livros)
    except InterruptedError:
        return None
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
