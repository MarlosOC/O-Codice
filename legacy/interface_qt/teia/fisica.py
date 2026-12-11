"""Física 3D da Teia do Destino, vetorizada com numpy.

Mesmo algoritmo e mesmas constantes da versão Tkinter (repulsão entre todos os nós,
molas nas arestas, puxão para o centro, força e posição limitadas), só que calculado
em arrays: cada passo é O(n²) em memória, mas sem laços em Python.
"""

import math
import random

import numpy as np

from codice.modelo import PJ_CATEGORY, PJ_ESCALA_NO

REPULSION_K = 70000.0
SPRING_K = 0.015
IDEAL_LEN = 150.0
CENTER_K = 0.004
MAXF = 16.0
BOUND = 360.0


def passo(pos, arestas):
    """Um passo da simulação. pos: (n, 3) float; arestas: (m, 2) int (índices).
    Retorna as novas posições (não altera pos)."""
    n = len(pos)
    if n == 0:
        return pos.copy()

    # repulsão: cada par empurra os dois nós em sentidos opostos
    diff = pos[:, None, :] - pos[None, :, :]                  # (n, n, 3): a - b
    dist = np.sqrt(np.einsum("ijk,ijk->ij", diff, diff))
    dist = np.maximum(dist, 1.0)
    fator = REPULSION_K / (dist * dist * dist)                 # f / dist
    np.fill_diagonal(fator, 0.0)
    forcas = np.einsum("ijk,ij->ik", diff, fator)

    # molas: puxam (ou afastam) os dois lados de cada aresta até o comprimento ideal
    if len(arestas):
        a, b = arestas[:, 0], arestas[:, 1]
        d = pos[b] - pos[a]
        dist_m = np.sqrt(np.einsum("ij,ij->i", d, d))
        dist_m = np.where(dist_m == 0, 0.01, dist_m)
        f = (SPRING_K * (dist_m - IDEAL_LEN) / dist_m)[:, None] * d
        np.add.at(forcas, a, f)
        np.add.at(forcas, b, -f)

    forcas -= pos * CENTER_K
    np.clip(forcas, -MAXF, MAXF, out=forcas)
    return np.clip(pos + forcas, -BOUND, BOUND)


def posicao_inicial(rnd=random):
    """Posição aleatória numa casca esférica (como na versão Tkinter)."""
    theta = rnd.uniform(0, 2 * math.pi)
    phi = math.acos(rnd.uniform(-1, 1))
    r = rnd.uniform(50, 220)
    return [r * math.sin(phi) * math.cos(theta), r * math.sin(phi) * math.sin(theta), r * math.cos(phi)]


class Grafo:
    """Nós (ids + posições 3D) e arestas da Teia. Ao reconstruir a partir dos dados,
    quem já existia mantém a posição; nós novos nascem numa posição aleatória."""

    def __init__(self, rnd=None):
        self.ids = []
        self.indice = {}
        self.pos = np.zeros((0, 3))
        self.arestas = np.zeros((0, 2), dtype=np.int64)
        self.pares = []          # [(id1, id2)] na mesma ordem de self.arestas
        self.tipos = {}          # (id1, id2) -> tipo do laço
        self.escala = np.ones(0)  # tamanho relativo de cada nó (PJs são maiores)
        self._rnd = rnd or random.Random()

    def reconstruir(self, entradas, pares, tipos):
        antigas = {i: self.pos[k] for i, k in self.indice.items()}
        entradas = [e for e in entradas if e.get("id")]
        self.ids = [e["id"] for e in entradas]
        self.escala = np.array([PJ_ESCALA_NO if e.get("category") == PJ_CATEGORY else 1.0 for e in entradas])
        self.indice = {i: k for k, i in enumerate(self.ids)}
        self.pos = np.array([antigas[i] if i in antigas else posicao_inicial(self._rnd) for i in self.ids],
                            dtype=np.float64).reshape(-1, 3)
        self.pares = [p for p in pares if p[0] in self.indice and p[1] in self.indice]
        self.arestas = np.array([[self.indice[a], self.indice[b]] for a, b in self.pares],
                                dtype=np.int64).reshape(-1, 2)
        self.tipos = tipos

    def passo(self):
        self.pos = passo(self.pos, self.arestas)

    def vizinhos(self, node_id):
        out = set()
        for a, b in self.pares:
            if a == node_id:
                out.add(b)
            elif b == node_id:
                out.add(a)
        return out
