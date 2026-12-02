"""Gera as texturas do Códice em assets/texturas/ (PNG), só com numpy + Pillow.

Uso (na raiz do projeto):  .venv\\Scripts\\python ferramentas\\gerar_texturas.py

Tudo é procedural e determinístico (sementes fixas): rodar de novo gera os mesmos
arquivos. Nada é baixado da internet. Pillow fica só em requirements-dev.txt — as
texturas prontas é que vão para o .exe.

Texturas:
- papiro_1..3.png  — fundo do conteúdo. Tileáveis e intercambiáveis: as três têm as
  mesmas bordas, então qualquer combinação lado a lado não mostra emenda.
- queimado.png     — faixa da borda escurecida/levemente queimada do papiro, periódica no
  comprimento; o app a repete ao longo de cada borda do painel.
- folha.png        — folha avulsa dos cards, para border-image (9-slice). Bordas desgastadas
  e irregulares, periódicas para o modo "round" do Qt.
- couro.png        — couro com granulação sutil para a moldura. Tileável.

A legibilidade vem primeiro: todas as variações de tom são pequenas.
"""

import os

import numpy as np
from PIL import Image

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = os.path.join(RAIZ, "assets", "texturas")

PERGAMINHO = (239, 226, 196)        # #efe2c4
PERGAMINHO_CARTAO = (247, 237, 214)  # #f7edd6
COURO = (42, 25, 19)                 # #2a1913

TILE_PAPIRO = 384
FOLHA_TAM, FOLHA_FATIA = 160, 20     # 9-slice: fatias de 20 px; miolo de 120 px
TILE_COURO = 256


# ---------------------------------------------------------------------------
# Ruído periódico (tileável por construção: é síntese no domínio da frequência)
# ---------------------------------------------------------------------------

def ruido_2d(n, rng, beta=1.8, alonga_x=1.0, alonga_y=1.0, corte=0.0):
    """Ruído n×n periódico, normalizado (média 0, desvio 1).
    beta: inclinação do espectro (maior = mais suave). alonga_x > 1 estica o ruído no
    eixo x (fibras horizontais). corte remove frequências baixas (< corte)."""
    kx = np.fft.fftfreq(n)[None, :] * alonga_x
    ky = np.fft.fftfreq(n)[:, None] * alonga_y
    k = np.sqrt(kx ** 2 + ky ** 2)
    k[0, 0] = 1.0
    amp = 1.0 / k ** beta
    amp[0, 0] = 0.0
    if corte:
        amp[np.sqrt((kx / alonga_x) ** 2 + (ky / alonga_y) ** 2) < corte] = 0.0
    espectro = (rng.normal(size=(n, n)) + 1j * rng.normal(size=(n, n))) * amp
    campo = np.real(np.fft.ifft2(espectro))
    return (campo - campo.mean()) / (campo.std() + 1e-9)


def ruido_1d(n, rng, beta=1.6):
    k = np.abs(np.fft.fftfreq(n))
    k[0] = 1.0
    amp = 1.0 / k ** beta
    amp[0] = 0.0
    campo = np.real(np.fft.ifft((rng.normal(size=n) + 1j * rng.normal(size=n)) * amp))
    return (campo - campo.mean()) / (campo.std() + 1e-9)


def janela_central(n):
    """1 no centro, 0 nas bordas (suave): o que é multiplicado por ela não mexe nas bordas."""
    t = np.sin(np.linspace(0, np.pi, n, endpoint=False) + np.pi / (2 * n)) ** 2
    return t[:, None] * t[None, :]


def salvar(nome, arr, modo="RGB"):
    os.makedirs(SAIDA, exist_ok=True)
    arr = np.clip(arr, 0, 255).astype(np.uint8)
    Image.fromarray(arr, modo).save(os.path.join(SAIDA, nome), optimize=True)
    print("gerado", nome, arr.shape)


def colorir(base_rgb, luminancia, tinta=None, quanto_tinta=None):
    """Aplica uma variação de luminância (fator multiplicativo) sobre uma cor base e,
    opcionalmente, puxa para uma cor de tinta (manchas)."""
    rgb = np.array(base_rgb, dtype=np.float64)[None, None, :] * luminancia[..., None]
    if tinta is not None:
        t = np.clip(quanto_tinta, 0, 1)[..., None]
        rgb = rgb * (1 - t) + np.array(tinta, dtype=np.float64)[None, None, :] * t
    return rgb


# ---------------------------------------------------------------------------
# Papiro
# ---------------------------------------------------------------------------

def gerar_papiro():
    n = TILE_PAPIRO
    rng = np.random.default_rng(1207)
    # base comum às três variações: fibras cruzadas (as horizontais mais fortes) e mosqueado
    fibras_h = ruido_2d(n, rng, beta=1.2, alonga_x=14.0)
    fibras_v = ruido_2d(n, rng, beta=1.2, alonga_y=14.0)
    fios = ruido_2d(n, rng, beta=0.5, alonga_x=40.0, corte=0.10)   # fibras finas e longas
    fios_v = ruido_2d(n, rng, beta=0.5, alonga_y=40.0, corte=0.10)
    mosqueado = ruido_2d(n, rng, beta=2.4)
    grao = ruido_2d(n, rng, beta=0.2)
    base = (0.018 * fibras_h + 0.010 * fibras_v + 0.016 * fios + 0.008 * fios_v
            + 0.012 * mosqueado + 0.008 * grao)

    janela = janela_central(n)
    for i in range(3):
        rng_v = np.random.default_rng(300 + i)
        # o que muda entre variações fica "dentro" da janela: as bordas são iguais nas três
        detalhe = ruido_2d(n, rng_v, beta=1.2, alonga_x=14.0) * 0.016
        nuvem = ruido_2d(n, rng_v, beta=2.6) * 0.022
        manchas_campo = ruido_2d(n, rng_v, beta=2.2)
        limiar = 0.9 + 0.25 * i
        manchas = np.clip((manchas_campo - limiar) / 1.0, 0, 1) ** 1.3 * janela
        # um anel um pouco mais escuro na beira de cada mancha, como água que secou
        anel = np.clip(1 - np.abs(manchas_campo - limiar - 0.05) / 0.12, 0, 1) * janela
        lum = 1.0 + base + (detalhe + nuvem) * janela - 0.05 * manchas - 0.025 * anel
        rgb = colorir(PERGAMINHO, lum, tinta=(192, 160, 106), quanto_tinta=manchas * 0.30 + anel * 0.10)
        salvar(f"papiro_{i + 1}.png", rgb)


def gerar_queimado():
    """Faixa horizontal: y=0 é a beira do papel. RGBA com alfa: chamuscado fino na beira,
    tostado irregular logo depois e um escurecimento suave para dentro."""
    comprimento, altura = 512, 64
    rng = np.random.default_rng(77)
    prof_char = 2.5 + 1.6 * ruido_1d(comprimento, rng, beta=1.4)        # beira chamuscada
    prof_tostado = 9 + 4.5 * ruido_1d(comprimento, rng, beta=1.8)       # mancha tostada
    prof_tostado = np.maximum(prof_tostado, prof_char + 2)
    y = np.arange(altura)[:, None].astype(np.float64)
    char = np.clip((prof_char[None, :] - y) / 1.5 + 0.5, 0, 1)
    tostado = np.clip((prof_tostado[None, :] - y) / 4.0 + 0.5, 0, 1)
    envelhecido = np.exp(-y / 22.0)
    textura = 1 + 0.15 * ruido_2d(max(comprimento, altura), rng, beta=1.0)[:altura, :comprimento]

    alfa = np.clip(0.62 * char + 0.24 * tostado * textura + 0.16 * envelhecido, 0, 0.85)
    # cor: quase preto-marrom na beira, castanho no tostado, sépia no escurecimento
    cor_char = np.array([38, 20, 10], dtype=np.float64)
    cor_tost = np.array([105, 62, 28], dtype=np.float64)
    cor_env = np.array([120, 88, 50], dtype=np.float64)
    peso_char = char
    peso_tost = (1 - char) * tostado
    peso_env = np.clip(1 - peso_char - peso_tost, 0, 1)
    rgb = (cor_char * peso_char[..., None] + cor_tost * peso_tost[..., None]
           + cor_env * peso_env[..., None])
    rgba = np.concatenate([rgb, (alfa * 255)[..., None]], axis=-1)
    salvar("queimado.png", rgba, "RGBA")


# ---------------------------------------------------------------------------
# Folha avulsa (cards) — 9-slice
# ---------------------------------------------------------------------------

def gerar_folha():
    s, b = FOLHA_TAM, FOLHA_FATIA
    m = s - 2 * b                      # miolo: período de tudo, para o modo "round"
    rng = np.random.default_rng(4242)
    idx = (np.arange(s) - b) % m       # mapeia a imagem inteira no período do miolo

    papel = 0.018 * ruido_2d(m, rng, beta=1.3, alonga_x=6.0) + 0.010 * ruido_2d(m, rng, beta=0.4)
    papel = papel[np.ix_(idx, idx)]

    def borda():
        return 3.0 + 1.3 * ruido_1d(m, rng, beta=1.3)[idx]

    topo, base_, esq, dir_ = borda(), borda(), borda(), borda()
    y, x = np.mgrid[0:s, 0:s].astype(np.float64)
    d = np.minimum.reduce([
        y - topo[None, :],             # distância até a beira de cima (irregular)
        (s - 1 - y) - base_[None, :],
        x - esq[:, None],
        (s - 1 - x) - dir_[:, None],
    ])
    # cantos levemente gastos
    for cy, cx in [(0, 0), (0, s - 1), (s - 1, 0), (s - 1, s - 1)]:
        dc = np.hypot(y - cy, x - cx) - 7.5
        d = np.minimum(d, dc)

    alfa = np.clip(d / 1.4 + 0.5, 0, 1)
    envelhecimento = np.exp(-np.maximum(d, 0) / 5.5)     # beirada mais escura
    lum = 1.0 + papel - 0.13 * envelhecimento
    rgb = colorir(PERGAMINHO_CARTAO, lum, tinta=(188, 160, 112), quanto_tinta=0.35 * envelhecimento)
    rgba = np.concatenate([rgb, (alfa * 255)[..., None]], axis=-1)
    salvar("folha.png", rgba, "RGBA")


# ---------------------------------------------------------------------------
# Couro
# ---------------------------------------------------------------------------

def gerar_couro():
    n = TILE_COURO
    rng = np.random.default_rng(9001)
    vincos = 1 - np.abs(ruido_2d(n, rng, beta=1.5, corte=0.02))     # rugas: cristas do ruído
    vincos = (vincos - vincos.mean()) / (vincos.std() + 1e-9)
    poros = ruido_2d(n, rng, beta=0.3)
    nuvens = ruido_2d(n, rng, beta=2.5)
    lum = 1.0 + 0.045 * vincos + 0.035 * poros + 0.07 * nuvens
    salvar("couro.png", colorir(COURO, lum))


if __name__ == "__main__":
    gerar_papiro()
    gerar_queimado()
    gerar_folha()
    gerar_couro()
