import math
import random
import time

import numpy as np

from interface_qt.teia import fisica
from interface_qt.teia.camera import Camera


def passo_legado(posicoes, arestas):
    """Cópia do _physics_step_3d da versão Tkinter (dicionário id -> [x, y, z])."""
    ids = list(posicoes.keys())
    n = len(ids)
    forces = {i: [0.0, 0.0, 0.0] for i in ids}
    for i in range(n):
        for j in range(i + 1, n):
            a, b = ids[i], ids[j]
            ax, ay, az = posicoes[a]
            bx, by, bz = posicoes[b]
            dx, dy, dz = ax - bx, ay - by, az - bz
            dist = math.sqrt(dx * dx + dy * dy + dz * dz) or 0.01
            dist = max(dist, 1.0)
            f = fisica.REPULSION_K / (dist * dist)
            fx, fy, fz = (dx / dist) * f, (dy / dist) * f, (dz / dist) * f
            forces[a][0] += fx; forces[a][1] += fy; forces[a][2] += fz
            forces[b][0] -= fx; forces[b][1] -= fy; forces[b][2] -= fz
    for (id1, id2) in arestas:
        ax, ay, az = posicoes[id1]
        bx, by, bz = posicoes[id2]
        dx, dy, dz = bx - ax, by - ay, bz - az
        dist = math.sqrt(dx * dx + dy * dy + dz * dz) or 0.01
        f = fisica.SPRING_K * (dist - fisica.IDEAL_LEN)
        fx, fy, fz = (dx / dist) * f, (dy / dist) * f, (dz / dist) * f
        forces[id1][0] += fx; forces[id1][1] += fy; forces[id1][2] += fz
        forces[id2][0] -= fx; forces[id2][1] -= fy; forces[id2][2] -= fz
    for i in ids:
        x, y, z = posicoes[i]
        forces[i][0] += -x * fisica.CENTER_K
        forces[i][1] += -y * fisica.CENTER_K
        forces[i][2] += -z * fisica.CENTER_K
    out = {}
    for i in ids:
        x, y, z = posicoes[i]
        fx, fy, fz = (max(-16, min(16, c)) for c in forces[i])
        out[i] = [max(-360, min(360, x + fx)), max(-360, min(360, y + fy)), max(-360, min(360, z + fz))]
    return out


def cenario(n, m, seed):
    rnd = random.Random(seed)
    pos = {f"n{i}": fisica.posicao_inicial(rnd) for i in range(n)}
    pos["n0"] = list(pos["n1"])  # dois nós no mesmo lugar (distância zero)
    ids = list(pos)
    arestas = list({tuple(sorted(rnd.sample(ids, 2))) for _ in range(m)})
    return pos, arestas


def test_passo_igual_ao_legado():
    pos, arestas = cenario(40, 60, 1)
    ids = list(pos)
    idx = {i: k for k, i in enumerate(ids)}
    arr = np.array([pos[i] for i in ids])
    ar = np.array([[idx[a], idx[b]] for a, b in arestas])
    for _ in range(30):  # vários passos seguidos continuam batendo
        pos = passo_legado(pos, arestas)
        arr = fisica.passo(arr, ar)
        assert np.allclose(arr, np.array([pos[i] for i in ids]), atol=1e-6)


def test_grafo_vazio_e_sem_arestas():
    assert fisica.passo(np.zeros((0, 3)), np.zeros((0, 2), dtype=int)).shape == (0, 3)
    um = fisica.passo(np.array([[100.0, 0, 0]]), np.zeros((0, 2), dtype=int))
    assert np.allclose(um, [[99.6, 0, 0]])  # só o puxão para o centro


def test_grafo_preserva_posicoes_ao_reconstruir():
    g = fisica.Grafo(random.Random(3))
    ents = [{"id": "a"}, {"id": "b"}]
    g.reconstruir(ents, [("a", "b")], {("a", "b"): "aliado"})
    pos_a = g.pos[g.indice["a"]].copy()
    g.reconstruir(ents + [{"id": "c"}], [("a", "b"), ("a", "x")], {})
    assert np.allclose(g.pos[g.indice["a"]], pos_a)
    assert g.ids == ["a", "b", "c"] and g.pares == [("a", "b")]  # aresta para id inexistente cai fora
    assert g.vizinhos("a") == {"b"}
    g.reconstruir([{"id": "a", "category": "jogador"}, {"id": "b", "category": "local"}], [], {})
    assert list(g.escala) == [1.4, 1.0]


def test_500_nos_cabem_num_quadro():
    pos, arestas = cenario(500, 900, 2)
    ids = list(pos)
    idx = {i: k for k, i in enumerate(ids)}
    arr = np.array([pos[i] for i in ids])
    ar = np.array([[idx[a], idx[b]] for a, b in arestas])
    fisica.passo(arr, ar)
    t = time.perf_counter()
    for _ in range(10):
        arr = fisica.passo(arr, ar)
    ms = (time.perf_counter() - t) / 10 * 1000
    print(f"passo com 500 nós: {ms:.1f} ms")
    assert ms < 16, ms  # sobra tempo para desenhar a 60 quadros por segundo


def test_camera_igual_a_projecao_legada():
    cam = Camera()
    pts = np.array([[10.0, -40, 300], [0, 0, 0], [-200, 150, -900]])
    sx, sy, esc, prof = cam.projetar(pts, 400, 300)
    for k, (x, y, z) in enumerate(pts):
        cos_y, sin_y = math.cos(cam.yaw), math.sin(cam.yaw)
        x1, z1 = x * cos_y + z * sin_y, -x * sin_y + z * cos_y
        cos_p, sin_p = math.cos(cam.pitch), math.sin(cam.pitch)
        y2, z2 = y * cos_p - z1 * sin_p, y * sin_p + z1 * cos_p
        depth = max(z2 + cam.distancia, 40.0)
        scale = cam.distancia / depth
        assert math.isclose(sx[k], 400 + x1 * scale) and math.isclose(sy[k], 300 + y2 * scale)
        assert math.isclose(esc[k], scale) and math.isclose(prof[k], depth)


def test_camera_limites():
    cam = Camera()
    cam.girar(0, 10000)
    assert cam.pitch == Camera.PITCH_MAX
    cam.zoom(120 * 1000)
    assert cam.distancia == Camera.DIST_MIN
    cam.zoom(-120 * 1000)
    assert cam.distancia == Camera.DIST_MAX


def test_camera_desliza_ate_o_alvo_independente_da_taxa_de_quadros():
    a, b = Camera(), Camera()
    for _ in range(60):          # 1 s a 60 quadros por segundo
        a.seguir([100.0, -50.0, 20.0], 1 / 60)
    for _ in range(30):          # 1 s a 30 quadros por segundo
        b.seguir([100.0, -50.0, 20.0], 1 / 30)
    assert np.allclose(a.alvo, b.alvo)
    assert 0 < np.linalg.norm(a.alvo - [100, -50, 20]) < 0.03 * 115  # ~98% do caminho em 1 s, sem pulo
    c = Camera()
    c.seguir([10.0, 0, 0], 0.016)
    assert 0 < c.alvo[0] < 1.0                                    # o primeiro quadro só começa o movimento
    pts = np.array([[100.0, -50.0, 20.0]])
    a.alvo = pts[0].copy()
    sx, sy, _, _ = a.projetar(pts, 400, 300)
    assert math.isclose(sx[0], 400) and math.isclose(sy[0], 300)  # o alvo fica no centro da tela
