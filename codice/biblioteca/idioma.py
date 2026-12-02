"""Detecção simples de idioma (pt/en) por palavras muito comuns. Basta para sugerir o idioma
de um livro ao adicioná-lo; o usuário confirma."""

import re

from ..texto import normalize_text

IDIOMAS = {"pt": "Português", "en": "Inglês"}

_COMUNS = {
    "pt": set("de da do das dos que nao uma um para com por como mais seu sua seus suas pelo pela "
              "ao aos ate entre sobre quando tambem esta este isso essa ele ela eles elas sao foi".split()),
    "en": set("the of and to in is that for it with as was on be by this are from or an which "
              "his her their they at not have has can its into when also were".split()),
}


def detectar_idioma(texto, padrao="pt"):
    """"pt" ou "en", conforme as palavras comuns de cada idioma no texto."""
    palavras = re.findall(r"[a-z]+", normalize_text(texto))
    if not palavras:
        return padrao
    contagem = {k: sum(1 for p in palavras if p in comuns) for k, comuns in _COMUNS.items()}
    melhor = max(contagem, key=contagem.get)
    return melhor if contagem[melhor] > 0 else padrao


def idiomas_ocr(idioma):
    """Idiomas do Tesseract para o OCR de um livro."""
    return "por+eng" if idioma == "pt" else "eng+por"
