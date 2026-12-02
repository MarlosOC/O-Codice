"""PDFs de exemplo gerados com PyMuPDF para os testes da Biblioteca (nunca livros reais)."""

import pymupdf

A4 = (595, 842)
CABECALHO = "Manual do Aventureiro de Teste"

PARAGRAFOS_PT = [
    "Águas Profundas é a maior cidade da Costa da Espada, governada pelos Lordes Mascarados, "
    "cujas identidades são um segredo bem guardado. A cidade cresce sobre as ruínas de antigos "
    "reinos, e seus porões escondem passagens que descem até a Montanha Profunda.",
    "O Portal Bocejante é a taverna mais famosa da cidade. No centro do salão comum há um poço "
    "largo que desce às masmorras, e aventureiros descem por uma corda em troca de algumas moedas.",
    "Os Harpistas mantêm agentes discretos em todos os distritos. Eles se opõem aos Zhentarim, "
    "que tentam controlar as rotas de comércio do norte com ouro, chantagem e mercenários.",
]
PARAGRAFOS_EN = [
    "Waterdeep is the greatest city of the Sword Coast, ruled by the Masked Lords, whose "
    "identities are a well kept secret. The city grows over the ruins of ancient kingdoms.",
    "The Yawning Portal is the most famous tavern of the city. In the middle of its common room "
    "there is a wide well that descends into Undermountain, and adventurers go down by rope.",
    "The Harpers keep discreet agents in every ward. They oppose the Zhentarim, who try to "
    "control the trade routes of the north with gold, blackmail and mercenaries.",
]


def _texto(page, rect, texto, tam=10, negrito=False):
    sobra = page.insert_textbox(pymupdf.Rect(*rect), texto, fontsize=tam,
                                fontname="hebo" if negrito else "helv")
    assert sobra >= 0, f"texto não coube na caixa {rect}"
    return rect[1] + (rect[3] - rect[1]) - sobra


def _moldura(page, num):
    page.insert_text((60, 34), CABECALHO, fontsize=8, fontname="helv")
    page.insert_text((280, 822), f"Página {num}", fontsize=8, fontname="helv")


def livro_pt(caminho, paginas=6, titulo_meta="Manual do Aventureiro de Teste"):
    """Uma coluna, com títulos (capítulo 20pt, seção 14pt), cabeçalho e rodapé repetidos."""
    doc = pymupdf.open()
    for n in range(1, paginas + 1):
        page = doc.new_page(width=A4[0], height=A4[1])
        _moldura(page, n)
        y = 80
        if n == 1:
            _texto(page, (60, y, 535, y + 40), "Capítulo 1: Águas Profundas", 20, True)
            y += 46
        if n in (1, 3, 5):
            _texto(page, (60, y, 535, y + 30), f"Distritos {n}" if n != 5 else "Os Harpistas", 14, True)
            y += 34
        for i in range(4):
            p = PARAGRAFOS_PT[(n + i) % 3] + f" (página {n}, parágrafo {i + 1})"
            _texto(page, (60, y, 535, y + 80), p)
            y += 92
    doc.set_metadata({"title": titulo_meta})
    doc.save(caminho)
    return caminho


def livro_en(caminho, paginas=3):
    doc = pymupdf.open()
    for n in range(1, paginas + 1):
        page = doc.new_page(width=A4[0], height=A4[1])
        y = 80
        if n == 1:
            _texto(page, (60, y, 535, y + 40), "Chapter 1: Waterdeep", 20, True)
            y += 46
        for i in range(4):
            _texto(page, (60, y, 535, y + 80), PARAGRAFOS_EN[(n + i) % 3])
            y += 92
    doc.set_metadata({"title": "City of Splendors Test"})
    doc.save(caminho)
    return caminho


def livro_duas_colunas(caminho):
    """Uma página: título largo em cima e duas colunas. A coluna da esquerda vai mais para baixo
    que a da direita começa — a leitura por linha (y) misturaria as duas."""
    doc = pymupdf.open()
    page = doc.new_page(width=A4[0], height=A4[1])
    _texto(page, (60, 55, 535, 95), "Bestiário das Duas Colunas", 20, True)
    for i in range(6):
        _texto(page, (60, 110 + i * 100, 285, 200 + i * 100),
               f"ESQUERDA {i + 1}: o texto da coluna da esquerda continua por aqui, falando de dragões e de goblins.")
        _texto(page, (310, 110 + i * 100, 535, 200 + i * 100),
               f"DIREITA {i + 1}: a coluna da direita só deve ser lida depois de toda a coluna da esquerda.")
    doc.save(caminho)
    return caminho


def livro_com_pagina_escaneada(caminho):
    """Duas páginas: a primeira com texto normal, a segunda só uma imagem (um "scan")."""
    doc = pymupdf.open()
    page = doc.new_page(width=A4[0], height=A4[1])
    _texto(page, (60, 80, 535, 150), PARAGRAFOS_PT[0])

    rascunho = pymupdf.open()
    p = rascunho.new_page(width=A4[0], height=A4[1])
    p.insert_textbox(pymupdf.Rect(60, 80, 535, 300),
                     "O DRAGAO VERMELHO DORME SOBRE O TESOURO DA MONTANHA", fontsize=26, fontname="helv")
    imagem = p.get_pixmap(dpi=200, alpha=False).tobytes("png")
    escaneada = doc.new_page(width=A4[0], height=A4[1])
    escaneada.insert_image(escaneada.rect, stream=imagem)
    doc.save(caminho)
    return caminho
