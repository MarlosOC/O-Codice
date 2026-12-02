"""Geometria das marcações "desenhadas à mão" sobre o mapa. Sem Qt — tudo aqui é testável.

Cada marcação vira uma lista de polígonos (o contorno do traço de tinta), em coordenadas do mapa:
- as retas tremem e envergam um pouco, como uma linha riscada sem régua (à maneira do rough.js);
- o traço muda de espessura ao longo do caminho (pressão da pena) e afina nas pontas;
- cada traço ganha uma segunda passada, mais fraca e levemente deslocada.

A aleatoriedade vem da "semente" guardada em cada marcação: o desenho é sempre o mesmo, a cada
repintura, a cada abertura do app.
"""

import math
import random

# Opacidade da passada principal e da segunda passada (mais fraca)
OPACIDADE_TINTA = 0.9
OPACIDADE_SEGUNDA = 0.38

# ---------------------------------------------------------------------------
# Símbolos: traços num quadrado unitário centrado em (0, 0), y para baixo.
# Cada traço é uma lista de pontos ou ("elipse", cx, cy, rx, ry).
# ---------------------------------------------------------------------------

SIMBOLOS = {
    "x": ("Tesouro (X)", [
        [(-0.4, -0.4), (0.4, 0.4)],
        [(0.4, -0.4), (-0.4, 0.4)],
    ]),
    "circulo": ("Círculo", [("elipse", 0, 0, 0.45, 0.42)]),
    "estrela": ("Estrela", [
        [(0.0, -0.5), (0.12, -0.15), (0.48, -0.15), (0.19, 0.07), (0.3, 0.42),
         (0.0, 0.2), (-0.3, 0.42), (-0.19, 0.07), (-0.48, -0.15), (-0.12, -0.15), (0.0, -0.5)],
    ]),
    "bandeira": ("Bandeira", [
        [(-0.28, 0.5), (-0.28, -0.5)],
        [(-0.28, -0.48), (0.42, -0.3), (-0.28, -0.1)],
    ]),
    "castelo": ("Castelo", [
        [(-0.36, 0.45), (-0.36, -0.45), (-0.2, -0.45), (-0.2, -0.3), (-0.06, -0.3), (-0.06, -0.45),
         (0.06, -0.45), (0.06, -0.3), (0.2, -0.3), (0.2, -0.45), (0.36, -0.45), (0.36, 0.45)],
        [(-0.48, 0.45), (0.48, 0.45)],
        [(-0.1, 0.45), (-0.1, 0.22), (0.0, 0.12), (0.1, 0.22), (0.1, 0.45)],
    ]),
    "vila": ("Vila", [
        [(-0.4, 0.42), (-0.4, -0.05), (0.0, -0.45), (0.4, -0.05), (0.4, 0.42), (-0.4, 0.42)],
        [(-0.1, 0.42), (-0.1, 0.12), (0.1, 0.12), (0.1, 0.42)],
    ]),
    "acampamento": ("Acampamento", [
        [(-0.5, 0.4), (0.0, -0.45), (0.5, 0.4)],
        [(-0.56, 0.4), (0.56, 0.4)],
        [(-0.13, 0.4), (0.0, 0.05), (0.13, 0.4)],
    ]),
    "batalha": ("Batalha", [
        [(-0.42, 0.42), (0.42, -0.42)],
        [(-0.36, 0.14), (-0.14, 0.36)],
        [(0.42, 0.42), (-0.42, -0.42)],
        [(0.36, 0.14), (0.14, 0.36)],
    ]),
    "caveira": ("Perigo", [
        ("elipse", 0.0, -0.1, 0.38, 0.34),
        ("elipse", -0.14, -0.12, 0.08, 0.08),
        ("elipse", 0.14, -0.12, 0.08, 0.08),
        [(-0.2, 0.18), (-0.2, 0.44), (0.2, 0.44), (0.2, 0.18)],
        [(-0.07, 0.24), (-0.07, 0.44)],
        [(0.07, 0.24), (0.07, 0.44)],
    ]),
    "misterio": ("Mistério (?)", [
        [(-0.24, -0.22), (-0.18, -0.4), (0.0, -0.48), (0.19, -0.4), (0.24, -0.22), (0.14, -0.06),
         (0.0, 0.04), (0.0, 0.2)],
        ("elipse", 0.0, 0.4, 0.045, 0.045),
    ]),
}


# ---------------------------------------------------------------------------
# Utilidades
# ---------------------------------------------------------------------------

def _dist(a, b):
    return math.hypot(b[0] - a[0], b[1] - a[1])


def distancia_ponto_segmento(p, a, b):
    ax, ay = a
    dx, dy = b[0] - ax, b[1] - ay
    comp2 = dx * dx + dy * dy
    if comp2 == 0:
        return _dist(p, a)
    t = max(0.0, min(1.0, ((p[0] - ax) * dx + (p[1] - ay) * dy) / comp2))
    return math.hypot(p[0] - (ax + t * dx), p[1] - (ay + t * dy))


def distancia_polilinha(p, pontos):
    if not pontos:
        return math.inf
    if len(pontos) == 1:
        return _dist(p, pontos[0])
    return min(distancia_ponto_segmento(p, pontos[i], pontos[i + 1]) for i in range(len(pontos) - 1))


def sem_repetidos(pontos, minimo=1e-9):
    """Tira pontos colados no anterior (a tangente de um segmento de comprimento zero não existe)."""
    saida = []
    for p in pontos:
        if not saida or _dist(saida[-1], p) > minimo:
            saida.append((float(p[0]), float(p[1])))
    return saida


def suavizar(pontos, passo_minimo, iteracoes=2):
    """Suaviza um risco feito com o mouse: descarta pontos muito próximos e arredonda os cantos
    (Chaikin), mantendo as pontas no lugar."""
    pts = []
    for p in pontos:
        if not pts or _dist(pts[-1], p) >= passo_minimo:
            pts.append((float(p[0]), float(p[1])))
    if pontos and pts and _dist(pts[-1], pontos[-1]) > 0:
        pts.append((float(pontos[-1][0]), float(pontos[-1][1])))
    for _ in range(iteracoes):
        if len(pts) < 3:
            break
        novo = [pts[0]]
        for a, b in zip(pts, pts[1:]):
            novo.append((0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]))
            novo.append((0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]))
        novo.append(pts[-1])
        pts = novo
    return pts


def _ondulacao(rng):
    """Uma função suave s -> fator (≈ 0.8 a 1.2): a pressão da pena ao longo do traço."""
    f1, f2 = rng.uniform(0.6, 1.4), rng.uniform(2.5, 4.5)
    a1, a2 = rng.uniform(0.12, 0.2), rng.uniform(0.04, 0.08)
    p1, p2 = rng.uniform(0, 2 * math.pi), rng.uniform(0, 2 * math.pi)
    return lambda u: 1.0 + a1 * math.sin(2 * math.pi * f1 * u + p1) + a2 * math.sin(2 * math.pi * f2 * u + p2)


# ---------------------------------------------------------------------------
# Retas tremidas e elipses à mão
# ---------------------------------------------------------------------------

def reta_tremida(a, b, rng, aspereza):
    """Uma reta de a até b "riscada sem régua": as pontas escapam um pouco e o meio enverga
    (curva de Bézier cúbica com pontos de controle deslocados)."""
    comp = _dist(a, b)
    if comp == 0:
        return [tuple(a)]
    desvio = min(aspereza, comp * 0.12)
    ux, uy = (b[0] - a[0]) / comp, (b[1] - a[1]) / comp
    nx, ny = -uy, ux
    curva = rng.uniform(-1, 1) * desvio * 0.9          # envergadura comum (a reta toda puxa para um lado)

    def mexer(p, escala):
        return (p[0] + rng.uniform(-1, 1) * desvio * escala, p[1] + rng.uniform(-1, 1) * desvio * escala)

    p0 = mexer(a, 0.35)
    p3 = mexer(b, 0.35)
    c1 = (a[0] + ux * comp / 3 + nx * (curva + rng.uniform(-1, 1) * desvio * 0.5),
          a[1] + uy * comp / 3 + ny * (curva + rng.uniform(-1, 1) * desvio * 0.5))
    c2 = (a[0] + ux * comp * 2 / 3 + nx * (curva + rng.uniform(-1, 1) * desvio * 0.5),
          a[1] + uy * comp * 2 / 3 + ny * (curva + rng.uniform(-1, 1) * desvio * 0.5))
    n = max(6, min(48, int(comp / max(aspereza, 1e-9) * 1.5)))
    pontos = []
    for i in range(n + 1):
        t = i / n
        mt = 1 - t
        x = mt ** 3 * p0[0] + 3 * mt * mt * t * c1[0] + 3 * mt * t * t * c2[0] + t ** 3 * p3[0]
        y = mt ** 3 * p0[1] + 3 * mt * mt * t * c1[1] + 3 * mt * t * t * c2[1] + t ** 3 * p3[1]
        pontos.append((x, y))
    return pontos


def polilinha_tremida(pontos, rng, aspereza):
    saida = []
    for a, b in zip(pontos, pontos[1:]):
        trecho = reta_tremida(a, b, rng, aspereza)
        saida.extend(trecho[1:] if saida else trecho)
    return saida or [tuple(p) for p in pontos]


def elipse_tremida(cx, cy, rx, ry, rng):
    """Elipse à mão: o raio oscila um pouco e o fim passa do começo (a pena não fecha certinho)."""
    inicio = rng.uniform(0, 2 * math.pi)
    volta = 2 * math.pi + rng.uniform(0.25, 0.6)
    onda = _ondulacao(rng)
    inclinacao = rng.uniform(-0.12, 0.12)
    n = max(18, min(72, int(max(rx, ry) * 6)))
    n = max(n, 28)
    pontos = []
    for i in range(n + 1):
        u = i / n
        ang = inicio + volta * u
        fator = 0.94 + 0.06 * onda(u) + 0.05 * u          # espiral leve: o fim não cai em cima do começo
        x, y = math.cos(ang) * rx * fator, math.sin(ang) * ry * fator
        x, y = x * math.cos(inclinacao) - y * math.sin(inclinacao), x * math.sin(inclinacao) + y * math.cos(inclinacao)
        pontos.append((cx + x, cy + y))
    return pontos


# ---------------------------------------------------------------------------
# Contorno de tinta: o traço vira um polígono de espessura variável
# ---------------------------------------------------------------------------

def contorno(pontos, largura, rng, afinar_inicio=0.45, afinar_fim=0.3):
    """Polígono que envolve o caminho com a espessura da pena: varia com a "pressão",
    afina no começo e no fim e tem pontas arredondadas."""
    pts = sem_repetidos(pontos, largura * 1e-3)
    meia = largura / 2
    if len(pts) < 2:
        c = pts[0] if pts else (0.0, 0.0)
        return [(c[0] + math.cos(a) * meia, c[1] + math.sin(a) * meia)
                for a in (2 * math.pi * i / 12 for i in range(12))]
    acumulado = [0.0]
    for a, b in zip(pts, pts[1:]):
        acumulado.append(acumulado[-1] + _dist(a, b))
    total = acumulado[-1]
    rampa = min(total * 0.25, largura * 5)
    onda = _ondulacao(rng)

    def espessura(s):
        f = onda(s / total)
        if rampa > 0 and s < rampa:
            t = s / rampa
            f *= afinar_inicio + (1 - afinar_inicio) * (1 - (1 - t) ** 2)
        if rampa > 0 and total - s < rampa:
            t = (total - s) / rampa
            f *= afinar_fim + (1 - afinar_fim) * (1 - (1 - t) ** 2)
        return meia * f

    esquerda, direita = [], []
    n = len(pts)
    for i, p in enumerate(pts):
        a = pts[max(0, i - 1)]
        b = pts[min(n - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        d = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / d, dx / d
        w = espessura(acumulado[i])
        # bordas um pouco irregulares, como a tinta que se espalha na fibra do papel
        we, wd = w * rng.uniform(0.9, 1.08), w * rng.uniform(0.9, 1.08)
        esquerda.append((p[0] + nx * we, p[1] + ny * we))
        direita.append((p[0] - nx * wd, p[1] - ny * wd))

    def ponta(centro, angulo, raio):
        # meia-volta a partir do ângulo dado, no sentido que passa por fora da ponta do traço
        return [(centro[0] + math.cos(angulo - math.pi * k / 6) * raio,
                 centro[1] + math.sin(angulo - math.pi * k / 6) * raio) for k in range(1, 6)]

    def angulo_normal(i, j):
        dx, dy = pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]
        return math.atan2(dx, -dy)   # ângulo da normal esquerda (-dy, dx)

    # esquerda -> ponta do fim -> direita, de trás para a frente -> ponta do começo
    tampa_fim = ponta(pts[-1], angulo_normal(n - 2, n - 1), espessura(total))
    tampa_ini = ponta(pts[0], angulo_normal(0, 1) + math.pi, espessura(0.0))
    return esquerda + tampa_fim + direita[::-1] + tampa_ini


def deslocar(pontos, dx, dy):
    return [(x + dx, y + dy) for x, y in pontos]


# ---------------------------------------------------------------------------
# Das marcações aos polígonos
# ---------------------------------------------------------------------------

def _tracos_seta(caminho, largura, rng):
    """Corpo da seta + as duas farpas da ponta, voltadas para a direção final do traço."""
    tracos = [caminho]
    if len(caminho) < 2:
        return tracos
    total = sum(_dist(a, b) for a, b in zip(caminho, caminho[1:]))
    ponta = caminho[-1]
    # direção: do ponto ~1/8 do comprimento antes da ponta até ela (ignora o tremido do fim)
    alvo = min(total / 8, largura * 6)
    s, ref = 0.0, caminho[0]
    for a, b in zip(caminho[::-1], caminho[-2::-1]):
        s += _dist(a, b)
        ref = b
        if s >= alvo:
            break
    ang = math.atan2(ponta[1] - ref[1], ponta[0] - ref[0])
    comp = min(max(largura * 6, total * 0.1), total * 0.35, largura * 11)
    for lado in (-1, 1):
        a = ang + math.pi + lado * math.radians(rng.uniform(24, 32))
        fim = (ponta[0] + math.cos(a) * comp, ponta[1] + math.sin(a) * comp)
        tracos.append(reta_tremida(ponta, fim, rng, largura * 0.6))
    return tracos


def tracos_simbolo(nome, centro, tamanho, rng):
    _, modelo = SIMBOLOS.get(nome, SIMBOLOS["x"])
    cx, cy = centro
    aspereza = tamanho * 0.035
    tracos = []
    for t in modelo:
        if isinstance(t, tuple) and t and t[0] == "elipse":
            _, ex, ey, rx, ry = t
            tracos.append(elipse_tremida(cx + ex * tamanho, cy + ey * tamanho, rx * tamanho, ry * tamanho, rng))
        else:
            pts = [(cx + x * tamanho, cy + y * tamanho) for x, y in t]
            tracos.append(polilinha_tremida(pts, rng, aspereza))
    return tracos


def tracos(anotacao):
    """Os caminhos (antes da espessura) de uma marcação de traço."""
    rng = random.Random(anotacao.get("semente", 0))
    tipo = anotacao.get("tipo")
    largura = float(anotacao.get("largura", 1.0))
    pts = [tuple(p) for p in anotacao.get("pontos", [])]
    if tipo == "risco":
        return [pts]
    if tipo == "linha":
        if len(pts) < 2:
            return [pts]
        return [reta_tremida(pts[0], pts[-1], rng, largura * 1.4)]
    if tipo == "seta":
        if len(pts) == 2:
            caminho = reta_tremida(pts[0], pts[1], rng, largura * 1.4)
        else:
            caminho = pts
        return _tracos_seta(caminho, largura, rng)
    if tipo == "simbolo":
        centro = pts[0] if pts else (0.0, 0.0)
        return tracos_simbolo(anotacao.get("simbolo", "x"), centro, float(anotacao.get("tamanho", 40)), rng)
    return []


def poligonos(anotacao):
    """Polígonos de tinta de uma marcação de traço: [(pontos, opacidade), ...].
    Primeiro a passada principal de cada traço, depois a segunda passada, mais fraca."""
    rng = random.Random((anotacao.get("semente", 0) * 7919) ^ 0x5EED)
    largura = float(anotacao.get("largura", 1.0))
    if anotacao.get("tipo") == "simbolo":
        largura = max(largura, float(anotacao.get("tamanho", 40)) * 0.035)
    principais, segundas = [], []
    for caminho in tracos(anotacao):
        if not caminho:
            continue
        principais.append((contorno(caminho, largura, rng), OPACIDADE_TINTA))
        if len(caminho) >= 2:
            dx, dy = rng.uniform(-0.5, 0.5) * largura, rng.uniform(-0.5, 0.5) * largura
            segundas.append((contorno(deslocar(caminho, dx, dy), largura * 0.45, rng, 0.2, 0.2),
                             OPACIDADE_SEGUNDA))
    return principais + segundas


def caixa(pontos):
    """(x0, y0, x1, y1) dos pontos."""
    xs = [p[0] for p in pontos]
    ys = [p[1] for p in pontos]
    return min(xs), min(ys), max(xs), max(ys)
