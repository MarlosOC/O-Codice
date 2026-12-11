"""Os dados de exemplo da sala (prototipos/sala-3d/data/exemplo.json, oito eras fictícias) no
formato do app, gravados em codice_dados.json de um APPDATA (SEMPRE temporário):

- "eras": as oito eras, cada entrada com o campo `era` e a lista `eras` (nomes) na raiz;
- "uma-era": só a Terceira Era (787 inscrições), sem nenhum campo novo, como os dados reais de
  hoje (que ainda não têm eras): tudo cai na Primeira Era.

    .venv\\Scripts\\python ferramentas\\exemplo_da_sala.py <APPDATA temporário> [eras|uma-era]

Usado pelas ferramentas de medida e de captura do Scriptorium.
"""

import json
import os
import sys
import tempfile

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXEMPLO = os.path.join(RAIZ, "prototipos", "sala-3d", "data", "exemplo.json")
MODOS = ("eras", "uma-era")


def dados_de_exemplo(modo="eras"):
    with open(EXEMPLO, encoding="utf-8") as f:
        exemplo = json.load(f)
    if modo == "uma-era":
        era = next(e for e in exemplo["eras"] if e["numero"] == 3)
        return {"title": "Crônicas de Exemplo", "entries": [dict(x) for x in era["entradas"]]}
    if modo != "eras":
        raise ValueError(f"modo desconhecido: {modo}")
    entradas = []
    for era in exemplo["eras"]:
        for x in era["entradas"]:
            x = dict(x)
            if era["numero"] != 1:
                x["era"] = era["numero"]   # sem o campo, vale a Era I
            entradas.append(x)
    return {
        "title": "Crônicas de Exemplo",
        "eras": [{"numero": e["numero"], "nome": e["nome"]} for e in exemplo["eras"]],
        "era_atual": max(e["numero"] for e in exemplo["eras"]),
        "entries": entradas,
    }


def gravar(appdata, modo="eras"):
    """Grava em <appdata>/CodiceDaCampanha/codice_dados.json. Só aceita uma pasta dentro da
    pasta temporária do sistema: nunca o APPDATA de verdade."""
    tmp = os.path.normcase(os.path.realpath(tempfile.gettempdir()))
    alvo = os.path.normcase(os.path.realpath(appdata))
    if os.path.commonpath([tmp, alvo]) != tmp or alvo == tmp:
        raise RuntimeError(f"use um APPDATA temporário (dentro de {tmp}), nunca o de verdade")
    pasta = os.path.join(appdata, "CodiceDaCampanha")
    os.makedirs(pasta, exist_ok=True)
    caminho = os.path.join(pasta, "codice_dados.json")
    with open(caminho, "w", encoding="utf-8") as f:
        json.dump(dados_de_exemplo(modo), f, ensure_ascii=False, indent=2)
    return caminho


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    print(gravar(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "eras"))
