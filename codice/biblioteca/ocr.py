"""OCR das páginas escaneadas, pelo suporte a OCR do próprio PyMuPDF.

O PyMuPDF usa o motor Tesseract embutido no MuPDF: do Tesseract instalado, ele só precisa da
pasta de idiomas (tessdata, com por.traineddata e eng.traineddata). O caminho da instalação é
configurável; sem configuração, procuramos nos lugares padrão do Windows.
"""

import os

from .. import config

LOCAIS_PADRAO = [
    r"C:\Program Files\Tesseract-OCR",
    r"C:\Program Files (x86)\Tesseract-OCR",
    os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "Tesseract-OCR"),
    os.path.join(os.environ.get("LOCALAPPDATA", ""), "Tesseract-OCR"),
]

COMO_INSTALAR = (
    "Para ler páginas escaneadas (sem texto selecionável), instale o Tesseract OCR: "
    "baixe o instalador para Windows da UB Mannheim (github.com/UB-Mannheim/tesseract/wiki) "
    "e, na instalação, marque o idioma \"Portuguese\" em \"Additional language data\". "
    "Depois, reabra o Códice (ou indique a pasta de instalação em \"Configurar OCR\")."
)


def _tessdata(pasta):
    if not pasta:
        return None
    for candidata in (os.path.join(pasta, "tessdata"), pasta):
        if os.path.isfile(os.path.join(candidata, "eng.traineddata")) or \
                os.path.isfile(os.path.join(candidata, "por.traineddata")):
            return candidata
    return None


def localizar_tessdata(pasta_configurada=None):
    """Pasta tessdata a usar: a configurada, a do TESSDATA_PREFIX ou a de uma instalação padrão."""
    if os.environ.get("CODICE_SEM_OCR"):   # para testar o app como se o Tesseract não existisse
        return None
    if pasta_configurada is None:
        pasta_configurada = config.obter("tesseract_dir")
    candidatos = [pasta_configurada, os.environ.get("TESSDATA_PREFIX")] + LOCAIS_PADRAO
    for c in candidatos:
        t = _tessdata(c)
        if t:
            return t
    return None


def idiomas_instalados(tessdata):
    if not tessdata or not os.path.isdir(tessdata):
        return []
    return sorted(f[:-len(".traineddata")] for f in os.listdir(tessdata) if f.endswith(".traineddata"))


def estado_ocr(pasta_configurada=None):
    """{"disponivel": bool, "tessdata": caminho|None, "idiomas": [...], "mensagem": texto}"""
    tessdata = localizar_tessdata(pasta_configurada)
    idiomas = idiomas_instalados(tessdata)
    if not tessdata:
        return {"disponivel": False, "tessdata": None, "idiomas": [],
                "mensagem": "OCR indisponível: Tesseract não encontrado. " + COMO_INSTALAR}
    falta = [i for i in ("por", "eng") if i not in idiomas]
    msg = f"OCR disponível ({', '.join(i for i in idiomas if i in ('por', 'eng'))})"
    if falta:
        msg += f" — falta o idioma {', '.join(falta)}: reinstale o Tesseract marcando-o."
    return {"disponivel": True, "tessdata": tessdata, "idiomas": idiomas, "mensagem": msg}


def idiomas_para(idiomas_desejados, instalados):
    """Filtra "por+eng" para só os idiomas que existem (o Tesseract falha com um ausente)."""
    usar = [i for i in idiomas_desejados.split("+") if i in instalados]
    return "+".join(usar) if usar else None


def textpage_ocr(page, idiomas, tessdata, dpi=300):
    """TextPage com o resultado do OCR da página inteira (lento: ~1 a 3 s por página)."""
    return page.get_textpage_ocr(language=idiomas, dpi=dpi, full=True, tessdata=tessdata)
