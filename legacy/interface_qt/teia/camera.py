"""Câmera orbital da Teia: projeção perspectiva vetorizada (mesma da versão Tkinter)."""

import math

import numpy as np


class Camera:
    PITCH_MAX = 1.45
    DIST_MIN, DIST_MAX = 220.0, 1600.0

    def __init__(self):
        self.yaw = 0.6        # radianos
        self.pitch = -0.35
        self.distancia = 620.0
        self.alvo = np.zeros(3)  # ponto do mundo que fica no centro da tela

    def girar(self, dx, dy):
        self.yaw += dx * 0.012
        self.pitch = max(-self.PITCH_MAX, min(self.PITCH_MAX, self.pitch + dy * 0.012))

    def zoom(self, delta):
        """delta no padrão da roda do mouse (120 por "dente")."""
        self.distancia = max(self.DIST_MIN, min(self.DIST_MAX, self.distancia - (delta / 120.0) * 40))

    def seguir(self, ponto, dt, rapidez=4.0):
        """Desliza o centro da câmera em direção a ponto (suavização exponencial:
        independente da taxa de quadros). Retorna a distância que ainda falta."""
        ponto = np.asarray(ponto, dtype=np.float64)
        fator = 1.0 - math.exp(-max(dt, 0.0) * rapidez)
        self.alvo = self.alvo + (ponto - self.alvo) * fator
        return float(np.linalg.norm(ponto - self.alvo))

    def projetar(self, pos, cx, cy):
        """pos (n, 3) -> (sx, sy, escala, profundidade), cada um um array (n,)."""
        p = pos - self.alvo
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        cy_, sy_ = math.cos(self.yaw), math.sin(self.yaw)
        x1 = x * cy_ + z * sy_
        z1 = -x * sy_ + z * cy_
        cp, sp = math.cos(self.pitch), math.sin(self.pitch)
        y2 = y * cp - z1 * sp
        z2 = y * sp + z1 * cp
        prof = np.maximum(z2 + self.distancia, 40.0)
        escala = self.distancia / prof
        return cx + x1 * escala, cy + y2 * escala, escala, prof
