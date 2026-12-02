"""Livros no disco: cópia dos PDFs para a pasta da biblioteca, duplicatas pelo hash, capas e os
metadados prováveis (título, sigla, idioma) sugeridos ao adicionar."""

import datetime
import hashlib
import os
import re
import shutil

from ..texto import normalize_text
from . import indice
from .extracao import texto_simples, titulo_provavel
from .idioma import detectar_idioma

_PALAVRAS_MENORES = set("a o as os de da do das dos e em no na nos nas the of and to in on for a an".split())


def hash_arquivo(caminho, bloco=1 << 20):
    h = hashlib.sha256()
    with open(caminho, "rb") as f:
        while True:
            parte = f.read(bloco)
            if not parte:
                break
            h.update(parte)
    return h.hexdigest()[:16]


def caminho_pdf(livro):
    return os.path.join(indice.pasta_biblioteca(), "livros", livro["arquivo"])


def caminho_capa(livro_id):
    return os.path.join(indice.pasta_biblioteca(), "capas", f"{livro_id}.png")


def sigla_provavel(titulo, existentes=()):
    """Sigla curta para citações: iniciais das palavras importantes ("Forgotten Realms Campaign
    Setting" -> "FRCS"), sem repetir uma sigla já usada."""
    palavras = [p for p in re.findall(r"[A-Za-zÀ-ÿ0-9]+", titulo) if normalize_text(p) not in _PALAVRAS_MENORES]
    base = "".join(p[0] for p in palavras[:5]).upper() or "LIVRO"
    if len(base) == 1 and palavras:
        base = palavras[0][:4].upper()
    sigla, n = base, 2
    existentes = {s.upper() for s in existentes}
    while sigla in existentes:
        sigla, n = f"{base}{n}", n + 1
    return sigla


def examinar_pdf(caminho, siglas_existentes=()):
    """Abre o PDF e sugere os metadados: {hash, titulo, sigla, idioma, paginas, capa_png (bytes)}.
    Levanta exceção se o arquivo não for um PDF legível."""
    import pymupdf
    doc = pymupdf.open(caminho)
    try:
        if doc.needs_pass:
            raise ValueError("o PDF é protegido por senha")
        titulo = titulo_provavel(doc, os.path.basename(caminho))
        amostra = " ".join(texto_simples(doc[i]) for i in range(min(len(doc), 12)))
        capa = doc[0].get_pixmap(matrix=pymupdf.Matrix(0.35, 0.35), alpha=False).tobytes("png") if len(doc) else b""
        return {"hash": hash_arquivo(caminho), "titulo": titulo,
                "sigla": sigla_provavel(titulo, siglas_existentes),
                "idioma": detectar_idioma(amostra), "paginas": len(doc), "capa_png": capa,
                "origem": caminho}
    finally:
        doc.close()


def adicionar(con, exame, titulo, sigla, idioma):
    """Copia o PDF para a biblioteca e registra o livro (status "pendente" para indexar).
    Devolve o id, ou None se o livro já estava na biblioteca."""
    livro_id = exame["hash"]
    if indice.livro(con, livro_id):
        return None
    arquivo = f"{livro_id}.pdf"
    destino = os.path.join(indice.pasta_biblioteca(), "livros", arquivo)
    shutil.copy2(exame["origem"], destino)
    if exame.get("capa_png"):
        with open(caminho_capa(livro_id), "wb") as f:
            f.write(exame["capa_png"])
    indice.inserir_livro(con, {
        "id": livro_id, "titulo": titulo.strip() or "Livro sem título", "sigla": sigla.strip().upper() or "LIVRO",
        "idioma": idioma if idioma in ("pt", "en") else "pt", "arquivo": arquivo,
        "nome_original": os.path.basename(exame["origem"]), "paginas": exame["paginas"],
        "adicionado_em": datetime.datetime.now().isoformat(timespec="seconds"),
    })
    return livro_id


def remover(con, livro_id):
    """Apaga o livro da biblioteca: o registro, o índice, a cópia do PDF e a capa."""
    lv = indice.livro(con, livro_id)
    indice.apagar_livro(con, livro_id)
    if lv:
        for caminho in (caminho_pdf(lv), caminho_capa(livro_id)):
            try:
                os.remove(caminho)
            except OSError:
                pass
