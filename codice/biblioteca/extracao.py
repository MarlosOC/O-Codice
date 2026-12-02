"""Extração de texto de PDFs com PyMuPDF, respeitando a ordem de leitura.

O trabalho é feito em duas passadas:
1. analisar_documento(): olha o livro inteiro para achar cabeçalhos/rodapés que se repetem
   e o tamanho de fonte do corpo do texto (e, a partir dele, os níveis de título);
2. elementos_da_pagina(): para cada página, ordena os blocos (colunas!), remove o que é
   cabeçalho/rodapé e devolve uma lista de elementos: títulos (com nível) e parágrafos.

As funções de ordenação, repetição e títulos trabalham sobre dicionários simples (blocos com
linhas), sem depender do PyMuPDF — por isso são testáveis com dados montados à mão.
"""

import re
from collections import Counter

MARGEM_VERTICAL = 0.09        # faixa do topo e do pé da página onde moram cabeçalhos/rodapés
FRACAO_REPETICAO = 0.4        # em quantas páginas (fração) a linha precisa se repetir
MIN_PAGINAS_REPETICAO = 3
FATOR_TITULO = 1.18           # tamanho mínimo de um título, em relação ao corpo do texto
MAX_CHARS_TITULO = 110
MAX_NIVEIS = 4


# ---------------------------------------------------------------------------
# Leitura bruta (PyMuPDF -> dicionários simples)
# ---------------------------------------------------------------------------

def blocos_da_pagina(page, textpage=None):
    """Blocos de texto da página: [{bbox, linhas: [{texto, tam, negrito, bbox}]}], largura, altura."""
    import pymupdf
    flags = pymupdf.TEXT_PRESERVE_WHITESPACE | pymupdf.TEXT_PRESERVE_LIGATURES | pymupdf.TEXT_MEDIABOX_CLIP
    d = page.get_text("dict", flags=flags, textpage=textpage, sort=False)
    blocos = []
    for b in d["blocks"]:
        if b.get("type") != 0:
            continue
        linhas = []
        for l in b["lines"]:
            spans = [s for s in l["spans"] if s["text"].strip()]
            if not spans:
                continue
            texto = " ".join("".join(s["text"] for s in l["spans"]).split())
            n = sum(len(s["text"]) for s in spans)
            tam = sum(s["size"] * len(s["text"]) for s in spans) / n
            negrito = sum(len(s["text"]) for s in spans
                          if (s["flags"] & 16) or "bold" in s["font"].lower()) / n > 0.6
            linhas.append({"texto": texto, "tam": round(tam, 1), "negrito": negrito, "bbox": tuple(l["bbox"])})
        if linhas:
            blocos.append({"bbox": tuple(b["bbox"]), "linhas": linhas})
    return blocos, d["width"], d["height"]


def texto_simples(page):
    return page.get_text("text").strip()


# ---------------------------------------------------------------------------
# Ordem de leitura (colunas)
# ---------------------------------------------------------------------------

def ordenar_blocos(blocos, largura):
    """Ordena os blocos na ordem de leitura. Blocos estreitos à esquerda e à direita do meio da
    página são colunas: lê-se a coluna da esquerda inteira e depois a da direita. Blocos largos
    (que atravessam o meio, como títulos de capítulo) separam faixas da página."""
    meio = largura / 2

    def largo(b):
        x0, _, x1, _ = b["bbox"]
        return (x1 - x0) > largura * 0.6 or (x0 < meio - 12 and x1 > meio + 12)

    saida, faixa = [], []

    def esvaziar():
        esquerda = sorted((b for b in faixa if b["bbox"][0] < meio), key=lambda b: (b["bbox"][1], b["bbox"][0]))
        direita = sorted((b for b in faixa if b["bbox"][0] >= meio), key=lambda b: (b["bbox"][1], b["bbox"][0]))
        saida.extend(esquerda + direita)
        faixa.clear()

    for b in sorted(blocos, key=lambda b: (b["bbox"][1], b["bbox"][0])):
        if largo(b):
            esvaziar()
            saida.append(b)
        else:
            faixa.append(b)
    esvaziar()
    return saida


# ---------------------------------------------------------------------------
# Cabeçalhos e rodapés repetidos
# ---------------------------------------------------------------------------

def chave_repeticao(texto):
    """Normaliza uma linha para comparar entre páginas: números viram "#" ("Página 3" = "Página 9")."""
    return " ".join(re.sub(r"\d+", "#", texto.strip().lower()).split())


def _linhas_de_margem(blocos, altura):
    for b in blocos:
        for l in b["linhas"]:
            y0, y1 = l["bbox"][1], l["bbox"][3]
            if y1 <= altura * MARGEM_VERTICAL or y0 >= altura * (1 - MARGEM_VERTICAL):
                yield l


def detectar_repetidos(paginas):
    """paginas: [(blocos, largura, altura)]. Devolve o conjunto de chaves de linhas de topo/pé
    que se repetem em boa parte das páginas (cabeçalhos, rodapés, números de página)."""
    n = len(paginas)
    if n < MIN_PAGINAS_REPETICAO:
        return set()
    contagem = Counter()
    for blocos, _, altura in paginas:
        contagem.update({chave_repeticao(l["texto"]) for l in _linhas_de_margem(blocos, altura)})
    minimo = max(MIN_PAGINAS_REPETICAO, int(n * FRACAO_REPETICAO))
    return {k for k, c in contagem.items() if c >= minimo}


# ---------------------------------------------------------------------------
# Corpo do texto e títulos
# ---------------------------------------------------------------------------

def analisar_estilo(paginas, repetidos=()):
    """Tamanho de fonte do corpo (o mais usado, ponderado pelo número de caracteres) e os
    níveis de título: {"corpo": tam, "niveis": {tam: nivel}, "titulo_negrito": nivel}."""
    pesos = Counter()
    for blocos, _, altura in paginas:
        for b in blocos:
            for l in b["linhas"]:
                if chave_repeticao(l["texto"]) not in repetidos:
                    pesos[round(l["tam"] * 2) / 2] += len(l["texto"])
    if not pesos:
        return {"corpo": None, "niveis": {}, "titulo_negrito": None}
    corpo = pesos.most_common(1)[0][0]
    tamanhos = set()
    for blocos, _, _ in paginas:
        for b in blocos:
            for l in b["linhas"]:
                if _parece_titulo(l, corpo, b) and l["tam"] >= corpo * FATOR_TITULO:
                    tamanhos.add(round(l["tam"] * 2) / 2)
    ordem = sorted(tamanhos, reverse=True)[:MAX_NIVEIS]
    niveis = {str(t): i + 1 for i, t in enumerate(ordem)}
    return {"corpo": corpo, "niveis": niveis, "titulo_negrito": min(len(ordem) + 1, MAX_NIVEIS)}


def _parece_titulo(linha, corpo, bloco):
    t = linha["texto"]
    if not t or len(t) > MAX_CHARS_TITULO or t.endswith((".", ",", ";", ":")) and not t.isupper():
        return False
    if not re.search(r"[A-Za-zÀ-ÿ]", t):
        return False
    if linha["tam"] >= corpo * FATOR_TITULO:
        return True
    # mesmo tamanho do corpo, mas em negrito e sozinho no bloco: título de nível mais baixo
    return linha["negrito"] and len(bloco["linhas"]) <= 2 and linha["tam"] >= corpo * 0.97 and len(t) <= 80


def nivel_titulo(linha, bloco, estilo):
    """Nível do título (1 = maior) ou None se a linha não for título."""
    corpo = estilo.get("corpo")
    if not corpo or not _parece_titulo(linha, corpo, bloco):
        return None
    if linha["tam"] >= corpo * FATOR_TITULO:
        chave = str(round(linha["tam"] * 2) / 2)
        if chave in estilo["niveis"]:
            return estilo["niveis"][chave]
        # tamanho que não entrou nos níveis principais: o mais próximo abaixo
        maiores = [float(k) for k in estilo["niveis"] if float(k) >= linha["tam"]]
        return estilo["niveis"][str(min(maiores))] if maiores else MAX_NIVEIS
    return estilo.get("titulo_negrito") or MAX_NIVEIS


# ---------------------------------------------------------------------------
# Página -> elementos
# ---------------------------------------------------------------------------

def _juntar_linhas(textos):
    """Junta linhas de um parágrafo, desfazendo hifenização de quebra de linha."""
    saida = ""
    for t in textos:
        if not saida:
            saida = t
        elif saida.endswith("-") and t[:1].islower():
            saida = saida[:-1] + t
        else:
            saida += " " + t
    return saida


def elementos_da_pagina(blocos, largura, altura, repetidos=(), estilo=None):
    """Lista de elementos da página, na ordem de leitura:
    [{"t": "h", "nivel": n, "texto": ...}, {"t": "p", "texto": ...}, ...]"""
    estilo = estilo or {"corpo": None, "niveis": {}}
    saida = []
    for b in ordenar_blocos(blocos, largura):
        paragrafo = []
        for l in b["linhas"]:
            y0, y1 = l["bbox"][1], l["bbox"][3]
            na_margem = y1 <= altura * MARGEM_VERTICAL or y0 >= altura * (1 - MARGEM_VERTICAL)
            if na_margem and chave_repeticao(l["texto"]) in repetidos:
                continue
            nivel = nivel_titulo(l, b, estilo)
            if nivel:
                if paragrafo:
                    saida.append({"t": "p", "texto": _juntar_linhas(paragrafo)})
                    paragrafo = []
                if saida and saida[-1]["t"] == "h" and saida[-1]["nivel"] == nivel:
                    saida[-1]["texto"] += " " + l["texto"]      # título quebrado em duas linhas
                else:
                    saida.append({"t": "h", "nivel": nivel, "texto": l["texto"]})
            else:
                paragrafo.append(l["texto"])
        if paragrafo:
            saida.append({"t": "p", "texto": _juntar_linhas(paragrafo)})
    return saida


def analisar_documento(doc, cancelar=lambda: False, progresso=lambda i, n: None):
    """Primeira passada pelo livro inteiro: {"repetidos": [...], "estilo": {...}}.
    Páginas sem texto (escaneadas) simplesmente não contribuem."""
    paginas = []
    n = len(doc)
    for i in range(n):
        if cancelar():
            return None
        paginas.append(blocos_da_pagina(doc[i]))
        progresso(i + 1, n)
    repetidos = detectar_repetidos(paginas)
    return {"repetidos": sorted(repetidos), "estilo": analisar_estilo(paginas, repetidos)}


def titulo_provavel(doc, nome_arquivo):
    """Título do livro: metadados do PDF, senão a maior linha da capa, senão o nome do arquivo."""
    meta = (doc.metadata or {}).get("title") or ""
    if len(meta.strip()) >= 3 and not meta.lower().endswith((".pdf", ".doc", ".docx", ".indd")):
        return " ".join(meta.split())
    for i in range(min(3, len(doc))):
        blocos, _, _ = blocos_da_pagina(doc[i])
        linhas = [l for b in blocos for l in b["linhas"] if 3 <= len(l["texto"]) <= 90]
        if not linhas:
            continue
        tamanhos = sorted(l["tam"] for l in linhas)
        mediana = tamanhos[len(tamanhos) // 2]
        maior = tamanhos[-1]
        if maior >= mediana * FATOR_TITULO:   # só vale se houver algo claramente maior que o texto
            partes = [l["texto"] for l in linhas if l["tam"] >= maior * 0.95]
            return " ".join(" ".join(partes).split())[:120]
        break
    base = re.sub(r"[_\-]+", " ", nome_arquivo.rsplit(".", 1)[0])
    return " ".join(base.split()) or "Livro sem título"
