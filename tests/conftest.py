import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# O Scriptorium (QtWebEngine) fica desligado nos testes da interface: um Chromium por janela de
# teste seria lento, e na plataforma offscreen ele nem desenha. tests/test_sala.py o liga num
# processo à parte.
os.environ.setdefault("CODICE_SEM_SALA", "1")


@pytest.fixture(autouse=True)
def appdata_temporario(tmp_path, monkeypatch):
    """Todo teste roda com APPDATA numa pasta temporária: os dados reais nunca são tocados."""
    pasta = tmp_path / "appdata"
    pasta.mkdir()
    monkeypatch.setenv("APPDATA", str(pasta))
    # nenhum teste fala com o Ollama real por acidente: o padrão é uma porta fechada
    # (os testes do Oráculo usam o Ollama simulado; o de integração escolhe o real de propósito)
    from codice import config
    config.definir("ollama_endereco", "http://127.0.0.1:9")
    return pasta


def entrada(i, name, cat, summary="", log=(), related=(), aliases=None, **extra):
    e = {"id": i, "name": name, "category": cat, "summary": summary, "tags": [],
         "log": [{"session": s, "text": t} for s, t in log], "related": list(related)}
    if aliases is not None:
        e["aliases"] = aliases
    e.update(extra)
    return e
