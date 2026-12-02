"""Compara a lógica nova com a do codice.py da versão Tkinter, sobre os mesmos dados."""
import copy
import importlib.util
import os
import random

import pytest

from codice import dados, deteccao

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CANDIDATOS = [os.path.join(RAIZ, "legacy", "codice.py"), os.path.join(RAIZ, "codice.py")]


@pytest.fixture
def legado():
    caminho = next((c for c in CANDIDATOS if os.path.exists(c)), None)
    if caminho is None:
        pytest.skip("codice.py legado não encontrado")
    spec = importlib.util.spec_from_file_location("codice_legado", caminho)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)  # usa o APPDATA temporário do conftest
    return mod


NOMES = ["Aldric", "Brina", "Águas Profundas", "Mirt", "Ordem da Rosa", "Coroa de Cinzas",
         "Halaster", "Velho Lobo", "Rei", "Xan", "Dorn", "Larethiel"]
CATS = ["personagem", "local", "evento", "faccao", "item", "lore"]
TIPOS = [None, "ligado", "aliado", "reside", "membro", "inventado"]
SESSOES = ["Sessão 1", "sessao 1", "SESSÃO 2", "Sessão  2", "Sessão 3", "", "sessão 10"]


def dados_aleatorios(seed):
    rnd = random.Random(seed)
    entries = []
    for i, nome in enumerate(NOMES):
        texto = " ".join(rnd.choice(NOMES + ["o", "e", "reino", "coordenação"]) for _ in range(8))
        rel = []
        for _ in range(rnd.randint(0, 3)):
            r = {"name": rnd.choice(NOMES), "category": rnd.choice(CATS)}
            t = rnd.choice(TIPOS)
            if t:
                r["type"] = t
            rel.append(r)
        e = {"id": f"id{i}", "name": nome, "category": rnd.choice(CATS), "summary": texto,
             "tags": [], "related": rel,
             "log": [{"session": rnd.choice(SESSOES), "text": rnd.choice(NOMES)} for _ in range(rnd.randint(0, 4))]}
        if rnd.random() < 0.4:
            e["aliases"] = [rnd.choice(["Velho Corvo", "Al", "A Rosa", "Rei Sombrio"])]
        entries.append(e)
    return {"title": "t", "entries": entries}


@pytest.mark.parametrize("seed", range(25))
def test_sugestoes_e_lacos_iguais_ao_legado(legado, seed):
    data = dados_aleatorios(seed)
    assert deteccao.compute_suggestions(copy.deepcopy(data)) == legado.compute_suggestions(copy.deepcopy(data))
    for e in data["entries"]:
        novo = deteccao.relations_of(data["entries"], e)
        velho = legado.relations_of(data["entries"], e)
        assert novo == velho


@pytest.mark.parametrize("seed", range(10))
def test_busca_igual_ao_legado(legado, seed):
    data = dados_aleatorios(seed)
    for e in data["entries"]:
        for q in ["aldric", "sessão 1", "REINO", "", "xyz"]:
            assert dados.entry_matches(e, q) == legado.entry_matches(e, q)
