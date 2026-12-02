"""Divisão do texto extraído em trechos para a busca (e, depois, para o modelo de linguagem).

Por seção quando o livro tem títulos; senão, por página. Cada trecho tem ~2.000 a 3.000
caracteres, com ~200 de sobreposição com o anterior, e guarda as páginas e o caminho de títulos
da seção ("Capítulo 2 > Águas Profundas > Distritos"). Funções puras.
"""

import re

ALVO = 2500
MINIMO = 2000
MAXIMO = 3000
SOBREPOSICAO = 200
MIN_PARA_FECHAR_SECAO = 800   # seções menores que isso se juntam à seguinte


def _cauda(texto, n=SOBREPOSICAO):
    """Últimos ~n caracteres, começando numa palavra inteira."""
    if len(texto) <= n:
        return texto
    corte = texto[-n:]
    espaco = corte.find(" ")
    return corte[espaco + 1:] if 0 <= espaco < n // 2 else corte


def _partir(texto, tamanho=ALVO):
    """Quebra um parágrafo enorme em pedaços de ~tamanho, em fim de frase ou de palavra."""
    pedacos = []
    while len(texto) > MAXIMO:
        janela = texto[:tamanho]
        corte = max(janela.rfind(". "), janela.rfind("! "), janela.rfind("? "))
        if corte < tamanho // 2:
            corte = janela.rfind(" ")
        corte = corte + 1 if corte > 0 else tamanho
        pedacos.append(texto[:corte].strip())
        texto = texto[corte:].strip()
    if texto:
        pedacos.append(texto)
    return pedacos


def dividir_em_trechos(paginas, idioma="pt"):
    """paginas: [(numero_da_pagina, elementos)] na ordem do livro, onde elementos vem de
    extracao.elementos_da_pagina. Devolve [{texto, pag_ini, pag_fim, caminho, idioma}]."""
    tem_titulos = any(e["t"] == "h" for _, els in paginas for e in els)
    trechos = []
    pilha = []                      # [(nivel, texto)] dos títulos da seção atual
    partes, novo = [], 0            # partes do trecho em montagem; caracteres novos (sem a sobreposição)
    estado = {"caminho": "", "pag_ini": None, "pag_fim": None}

    def caminho_atual():
        return " > ".join(t for _, t in pilha)

    def adicionar(texto, pagina):
        nonlocal novo
        if novo == 0:
            estado["caminho"] = caminho_atual()
            if not partes:
                estado["pag_ini"] = pagina
        partes.append(texto)
        novo += len(texto)
        estado["pag_ini"] = pagina if estado["pag_ini"] is None else estado["pag_ini"]
        estado["pag_fim"] = pagina

    def fechar():
        nonlocal partes, novo
        if novo == 0:
            return
        texto = "\n".join(partes).strip()
        trechos.append({"texto": texto, "pag_ini": estado["pag_ini"], "pag_fim": estado["pag_fim"],
                        "caminho": estado["caminho"], "idioma": idioma})
        cauda = _cauda(texto)
        partes, novo = [cauda], 0           # a sobreposição abre o próximo trecho
        estado["pag_ini"] = estado["pag_fim"]

    def tamanho():
        return sum(len(p) for p in partes) + len(partes)

    for pagina, elementos in paginas:
        if not tem_titulos and novo >= MINIMO:
            fechar()                         # sem títulos: os trechos acompanham as páginas
        for e in elementos:
            if e["t"] == "h":
                if novo >= MIN_PARA_FECHAR_SECAO:
                    fechar()
                while pilha and pilha[-1][0] >= e["nivel"]:
                    pilha.pop()
                pilha.append((e["nivel"], e["texto"]))
                if novo == 0:
                    estado["caminho"] = caminho_atual()
                adicionar(e["texto"], pagina)
                continue
            for pedaco in _partir(e["texto"]):
                if novo and tamanho() + len(pedaco) > MAXIMO:
                    fechar()
                adicionar(pedaco, pagina)
                if tamanho() >= ALVO:
                    fechar()
    fechar()
    return trechos


def previa(texto, n=220):
    t = " ".join(texto.split())
    return t if len(t) <= n else t[:n].rsplit(" ", 1)[0] + "…"


def normalizar_espacos(texto):
    return re.sub(r"\s+", " ", texto).strip()
