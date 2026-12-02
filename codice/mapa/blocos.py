"""A imagem do mapa em blocos, numa pirâmide de níveis de zoom.

O mapa do usuário é grande (ex: 18607 x 10517 px, 375 MB em PNG, ~780 MB na memória): abrir a
imagem inteira a cada vez seria lento e pesado. Na importação, ela é lida UMA vez e cortada em
blocos de LADO x LADO px, em vários níveis (o nível k tem 1/2^k da resolução). A vista só lê os
blocos que aparecem na tela, no nível certo para o zoom.

Os blocos ficam em %APPDATA%\\CodiceDaCampanha\\mapa\\blocos\\<nível>\\<x>_<y>.jpg, com a
descrição em mapa\\mapa.json. Nada disso vai no .exe nem no histórico de versões.
"""

import datetime
import json
import math
import os
import shutil

from .. import dados

LADO = 512
QUALIDADE_JPEG = 90
FORMATO = "jpg"
VERSAO = 1


# ---------------------------------------------------------------------------
# Caminhos
# ---------------------------------------------------------------------------

def pasta_mapa():
    d = os.path.join(dados.data_dir(), "mapa")
    os.makedirs(d, exist_ok=True)
    return d


def pasta_blocos(pasta=None):
    return os.path.join(pasta or pasta_mapa(), "blocos")


def arquivo_info(pasta=None):
    return os.path.join(pasta or pasta_mapa(), "mapa.json")


def caminho_bloco(pasta_dos_blocos, nivel, bx, by):
    return os.path.join(pasta_dos_blocos, str(nivel), f"{bx}_{by}.{FORMATO}")


# ---------------------------------------------------------------------------
# Contas da pirâmide (puras)
# ---------------------------------------------------------------------------

def niveis(largura, altura, lado=LADO):
    """Tamanhos [(w, h), ...] de cada nível, do 0 (resolução cheia) até o primeiro que cabe
    num bloco só."""
    tam = [(largura, altura)]
    while max(tam[-1]) > lado:
        w, h = tam[-1]
        tam.append((max(1, math.ceil(w / 2)), max(1, math.ceil(h / 2))))
    return tam


def grade(largura, altura, lado=LADO):
    """Quantos blocos (colunas, linhas) cobrem uma imagem desse tamanho."""
    return math.ceil(largura / lado), math.ceil(altura / lado)


def total_blocos(largura, altura, lado=LADO):
    return sum(c * l for c, l in (grade(w, h, lado) for w, h in niveis(largura, altura, lado)))


def nivel_para_escala(escala, n_niveis):
    """Nível a usar quando 1 px do mapa ocupa `escala` px na tela: o mais leve que ainda tem
    pelo menos 1 px de imagem por px de tela."""
    if escala >= 1 or n_niveis <= 1:
        return 0
    return max(0, min(n_niveis - 1, int(math.floor(math.log2(1 / escala)))))


def blocos_visiveis(nivel_tam, x0, y0, x1, y1, fator, lado=LADO):
    """Blocos do nível (tamanho nivel_tam) que cobrem o retângulo (x0, y0)-(x1, y1) em
    coordenadas do mapa (nível 0); fator = 2^nível."""
    w, h = nivel_tam
    cols, lins = grade(w, h, lado)
    bx0 = max(0, int(math.floor(x0 / fator / lado)))
    by0 = max(0, int(math.floor(y0 / fator / lado)))
    bx1 = min(cols - 1, int(math.floor(x1 / fator / lado)))
    by1 = min(lins - 1, int(math.floor(y1 / fator / lado)))
    return [(bx, by) for by in range(by0, by1 + 1) for bx in range(bx0, bx1 + 1)]


# ---------------------------------------------------------------------------
# Descrição do mapa importado
# ---------------------------------------------------------------------------

def carregar_info(pasta=None):
    """Descrição do mapa importado, ou None se não há mapa (ou se os blocos sumiram)."""
    try:
        with open(arquivo_info(pasta), encoding="utf-8") as f:
            info = json.load(f)
    except (OSError, ValueError):
        return None
    if not isinstance(info, dict) or not all(k in info for k in ("largura", "altura", "lado", "niveis")):
        return None
    if not os.path.isdir(pasta_blocos(pasta)):
        return None
    return info


# ---------------------------------------------------------------------------
# Importação: lê a imagem uma vez e grava todos os blocos (roda em segundo plano)
# ---------------------------------------------------------------------------

def gerar_piramide(origem, cancelar=lambda: False, progresso=lambda *a: None, pasta=None,
                   lado=LADO, fundo="#efe2c4"):
    """Lê a imagem `origem` e grava a pirâmide de blocos em `pasta` (padrão: a pasta do mapa).
    Grava numa pasta nova e só troca pela antiga no fim: cancelar ou falhar não estraga o mapa
    que já existia. Devolve a descrição (dict) ou None se foi cancelado."""
    from PySide6.QtCore import QRect
    from PySide6.QtGui import QColor, QImage, QImageReader, QPainter
    from PySide6.QtCore import Qt

    pasta = pasta or pasta_mapa()
    progresso(0, 1, "lendo a imagem")
    leitor = QImageReader(origem)
    limite = QImageReader.allocationLimit()
    QImageReader.setAllocationLimit(0)     # o padrão do Qt (256 MB) não deixa abrir mapas grandes
    try:
        imagem = leitor.read()
    finally:
        QImageReader.setAllocationLimit(limite)
    if imagem.isNull():
        raise ValueError(f"não consegui abrir a imagem ({leitor.errorString()})")
    largura, altura = imagem.width(), imagem.height()
    tamanhos = niveis(largura, altura, lado)
    total = total_blocos(largura, altura, lado)

    nova = os.path.join(pasta, "blocos_novo")
    shutil.rmtree(nova, ignore_errors=True)
    os.makedirs(nova)
    cor_fundo = QColor(fundo)
    feitos = 0
    try:
        for k, (w, h) in enumerate(tamanhos):
            if k > 0:
                imagem = imagem.scaled(w, h, Qt.AspectRatioMode.IgnoreAspectRatio,
                                       Qt.TransformationMode.SmoothTransformation)
            os.makedirs(os.path.join(nova, str(k)))
            cols, lins = grade(w, h, lado)
            for by in range(lins):
                for bx in range(cols):
                    if cancelar():
                        shutil.rmtree(nova, ignore_errors=True)
                        return None
                    r = QRect(bx * lado, by * lado, min(lado, w - bx * lado), min(lado, h - by * lado))
                    bloco = QImage(r.width(), r.height(), QImage.Format.Format_RGB32)
                    bloco.fill(cor_fundo)          # áreas transparentes da imagem viram papel
                    p = QPainter(bloco)
                    p.drawImage(0, 0, imagem, r.x(), r.y(), r.width(), r.height())
                    p.end()
                    if not bloco.save(caminho_bloco(nova, k, bx, by), "JPG", QUALIDADE_JPEG):
                        raise OSError("não consegui gravar os blocos do mapa (o formato JPEG está disponível?)")
                    feitos += 1
                    if feitos % 8 == 0 or feitos == total:
                        progresso(feitos, total, f"preparando o zoom ({k + 1} de {len(tamanhos)})")
    except BaseException:
        shutil.rmtree(nova, ignore_errors=True)
        raise
    del imagem

    info = {
        "versao": VERSAO,
        "largura": largura,
        "altura": altura,
        "lado": lado,
        "niveis": [list(t) for t in tamanhos],
        "formato": FORMATO,
        "origem": os.path.basename(origem),
        "importado_em": datetime.datetime.now().isoformat(timespec="seconds"),
    }
    antiga = pasta_blocos(pasta)
    lixo = os.path.join(pasta, "blocos_antigo")
    shutil.rmtree(lixo, ignore_errors=True)
    if os.path.isdir(antiga):
        os.replace(antiga, lixo)
    os.replace(nova, antiga)
    tmp = arquivo_info(pasta) + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(info, f, ensure_ascii=False, indent=2)
    os.replace(tmp, arquivo_info(pasta))
    shutil.rmtree(lixo, ignore_errors=True)
    return info
