"""Marcações do mapa (riscos, linhas, setas, textos e símbolos): formato, leitura, gravação e o
histórico de desfazer. Sem Qt.

Ficam em %APPDATA%\\CodiceDaCampanha\\mapa\\anotacoes.json, separadas de codice_dados.json:
desenhar não gera uma versão nova da campanha a cada risco. A gravação anterior fica guardada
em anotacoes.anterior.json.

Coordenadas, espessuras e tamanhos estão em px do mapa (resolução cheia): a marcação acompanha
o zoom, como tinta no papel.

Formato de uma marcação:
    {"id": "…", "tipo": "risco" | "linha" | "seta" | "simbolo" | "texto",
     "pontos": [[x, y], …],          # risco/seta: o caminho; linha: [a, b]; símbolo/texto: [posição]
     "cor": "#3a2817", "largura": 4.0, "semente": 123,
     "simbolo": "x",                  # só símbolo
     "tamanho": 40.0,                 # símbolo: lado; texto: altura da letra
     "texto": "…"}                    # só texto
"""

import copy
import json
import os
import random
import uuid

from .blocos import pasta_mapa
from .rascunho import SIMBOLOS

TIPOS = ("risco", "linha", "seta", "simbolo", "texto")
VERSAO = 1
LIMITE_DESFAZER = 100


def arquivo_anotacoes(pasta=None):
    return os.path.join(pasta or pasta_mapa(), "anotacoes.json")


def nova(tipo, pontos, cor, largura=1.0, **extras):
    a = {"id": uuid.uuid4().hex, "tipo": tipo, "pontos": [[float(x), float(y)] for x, y in pontos],
         "cor": cor, "largura": float(largura), "semente": random.randrange(1, 2 ** 31)}
    a.update(extras)
    return a


def valida(a):
    """Confere uma marcação lida do arquivo; devolve uma cópia limpa ou None (descartada)."""
    if not isinstance(a, dict) or a.get("tipo") not in TIPOS:
        return None
    try:
        pontos = [[float(p[0]), float(p[1])] for p in a.get("pontos", [])]
    except (TypeError, ValueError, IndexError):
        return None
    if not pontos:
        return None
    limpa = dict(a)
    limpa["pontos"] = pontos
    limpa.setdefault("id", uuid.uuid4().hex)
    limpa.setdefault("cor", "#3a2817")
    limpa.setdefault("semente", 1)
    try:
        limpa["largura"] = float(limpa.get("largura", 1.0))
        if "tamanho" in limpa:
            limpa["tamanho"] = float(limpa["tamanho"])
    except (TypeError, ValueError):
        return None
    if a["tipo"] == "texto":
        if not str(limpa.get("texto", "")).strip():
            return None
        limpa.setdefault("tamanho", 20.0)
    if a["tipo"] == "simbolo":
        if limpa.get("simbolo") not in SIMBOLOS:
            limpa["simbolo"] = "x"
        limpa.setdefault("tamanho", 40.0)
    return limpa


def carregar(pasta=None):
    """Lista de marcações (as inválidas são ignoradas). Arquivo ilegível: tenta a gravação anterior."""
    caminho = arquivo_anotacoes(pasta)
    for arq in (caminho, caminho.replace(".json", ".anterior.json")):
        try:
            with open(arq, encoding="utf-8") as f:
                bruto = json.load(f)
        except FileNotFoundError:
            continue
        except (OSError, ValueError) as e:
            print("Erro ao ler as marcações do mapa:", e)
            continue
        lista = bruto.get("anotacoes", []) if isinstance(bruto, dict) else []
        return [v for v in (valida(a) for a in lista) if v]
    return []


def salvar(anotacoes, pasta=None):
    caminho = arquivo_anotacoes(pasta)
    tmp = caminho + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump({"versao": VERSAO, "anotacoes": anotacoes}, f, ensure_ascii=False)
    if os.path.exists(caminho):
        os.replace(caminho, caminho.replace(".json", ".anterior.json"))
    os.replace(tmp, caminho)


class Historico:
    """Desfazer/refazer por fotografias da lista inteira (as listas são pequenas)."""

    def __init__(self, limite=LIMITE_DESFAZER):
        self.limite = limite
        self._antes, self._depois = [], []

    def registrar(self, estado):
        """Guarda o estado ANTES de uma mudança."""
        self._antes.append(copy.deepcopy(estado))
        del self._antes[:-self.limite]
        self._depois.clear()

    def desfazer(self, atual):
        if not self._antes:
            return None
        self._depois.append(copy.deepcopy(atual))
        return self._antes.pop()

    def refazer(self, atual):
        if not self._depois:
            return None
        self._antes.append(copy.deepcopy(atual))
        return self._depois.pop()

    @property
    def pode_desfazer(self):
        return bool(self._antes)

    @property
    def pode_refazer(self):
        return bool(self._depois)
