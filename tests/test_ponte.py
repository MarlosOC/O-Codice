"""A ponte da sala (codice/sala/ponte.py), sem abrir a página: cada slot recebe e devolve texto
JSON, grava pelo Codice (dados.save_data, com versão) e recusa pedidos inválidos sem salvar."""
import json
import os

import pytest

from codice import dados
from test_dados import ler_dados

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")


@pytest.fixture
def ponte(appdata_temporario):
    from codice.app import criar_aplicacao
    criar_aplicacao([])
    from codice.sala.ponte import Ponte
    from codice.ui.estado import Codice

    def ent(id_, cat, nome, **extra):
        return {"id": id_, "category": cat, "name": nome, "summary": "", "tags": [], "related": [],
                "log": [], "createdAt": f"2026-01-01T10:00:0{len(id_)}", **extra}
    codice = Codice({"title": "Teste", "entries": [ent("a1", "personagem", "Aldric"), ent("a2", "local", "Forte Cinzento")]})
    codice.salvar()
    p = Ponte(codice=codice)
    yield p
    p.encerrar()


def chamar(slot, valor=None):
    texto = slot() if valor is None else slot(valor if isinstance(valor, str) else json.dumps(valor))
    return json.loads(texto)


def test_le_os_dados_e_conta(ponte):
    d = json.loads(ponte.lerDados())
    assert [e["id"] for e in d["entries"]] == ["a1", "a2"] and ponte.leituras == 1


def test_capitulos_escritos_vao_para_o_arquivo_com_versao(ponte):
    antes = len(dados.list_versions())
    r = chamar(ponte.salvarCapitulos, {"itens": [
        {"era": 1, "entrada": {"id": "a1", "summary": "Cavaleiro exilado.", "log": [{"session": "S1", "text": "Voltou."}]}},
        {"era": 2, "entrada": {"id": "novo1", "category": "item", "name": "Lâmina", "summary": "Uma espada."}},
    ]})
    assert r["ok"] and r["corrigidos"] == 1 and r["novos"] == ["novo1"]
    salvo = {e["id"]: e for e in ler_dados()["entries"]}
    assert salvo["a1"]["summary"] == "Cavaleiro exilado." and salvo["a1"]["name"] == "Aldric"
    assert salvo["novo1"]["era"] == 2 and salvo["novo1"]["category"] == "item"
    assert len(dados.list_versions()) == antes + 1


def test_folha_invalida_nao_salva(ponte):
    antes = len(dados.list_versions())
    r = chamar(ponte.salvarFolha, {"id": "a1", "campos": {"name": "  "}})
    assert r == {"ok": False, "erro": r["erro"]} and r["erro"]
    r = chamar(ponte.salvarFolha, {"id": "nao-existe", "campos": {"name": "X"}})
    assert not r["ok"]
    assert len(dados.list_versions()) == antes


def test_folha_grava_apelidos_tags_e_lacos(ponte):
    r = chamar(ponte.salvarFolha, {"id": "a1", "campos": {
        "name": "Aldric", "aliases": ["o Exilado", "o Exilado"], "tags": ["cavaleiro"],
        "related": [{"name": "Forte Cinzento", "category": "local", "type": "reside"}]}})
    assert r["ok"]
    e = next(x for x in ler_dados()["entries"] if x["id"] == "a1")
    assert e["aliases"] == ["o Exilado"] and e["tags"] == ["cavaleiro"]
    assert e["related"] == [{"name": "Forte Cinzento", "category": "local", "type": "reside"}]


def test_arrancar_o_capitulo(ponte):
    assert chamar(ponte.excluirEntrada, "a2")["ok"]
    assert [e["id"] for e in ler_dados()["entries"]] == ["a1"]
    assert not chamar(ponte.excluirEntrada, "a2")["ok"]


def test_decidir_laco_aprova_e_recusa(ponte):
    r = chamar(ponte.decidirLaco, {"chave": ["a1", "a2"], "aprovar": {"a": "a1", "name": "Forte Cinzento", "category": "local", "type": "reside"}})
    assert r["ok"]
    assert next(x for x in ler_dados()["entries"] if x["id"] == "a1")["related"][0]["name"] == "Forte Cinzento"
    assert chamar(ponte.decidirLaco, {"chave": ["a2", "a1"], "aprovar": None})["ok"]
    assert ["a2", "a1"] in ler_dados()["dismissed_suggestions"]
    assert not chamar(ponte.decidirLaco, {"chave": "x"})["ok"]


def test_importar_sessao(ponte):
    texto = json.dumps([{"name": "Brina", "category": "personagem", "summary": "Batedora."}])
    r = chamar(ponte.importarSessao, texto)
    assert r["ok"] and "1" in r["resumo"]
    assert any(e["name"] == "Brina" for e in ler_dados()["entries"])
    assert not chamar(ponte.importarSessao, "não é json")["ok"]


def test_nome_e_eras(ponte):
    assert chamar(ponte.definirTitulo, "Crônicas de Teste")["ok"]
    assert chamar(ponte.novaEra, "Era das Cinzas") == {"ok": True, "numero": 2}
    cfg = chamar(ponte.lerConfiguracoes)
    assert cfg["titulo"] == "Crônicas de Teste" and cfg["eraAtual"] == 2
    assert [(e["numero"], e["nome"]) for e in cfg["eras"]] == [(1, "Primeira Era"), (2, "Era das Cinzas")]
    assert chamar(ponte.definirEras, {"nomes": {"1": "Era do Alvorecer"}, "atual": 1})["ok"]
    cfg = chamar(ponte.lerConfiguracoes)
    assert cfg["eraAtual"] == 1 and cfg["eras"][0]["nome"] == "Era do Alvorecer"
    assert [e["numero"] for e in cfg["eras"]] == [1, 2]   # a era vazia continua lá


def test_versoes_e_restaurar(ponte):
    chamar(ponte.excluirEntrada, "a2")
    v = chamar(ponte.versoes)
    assert v["maximo"] == dados.MAX_VERSIONS and v["versoes"]
    # a versão mais recente guarda o estado de antes da exclusão
    assert chamar(ponte.restaurarVersao, v["versoes"][0]["arquivo"])["ok"]
    assert [e["id"] for e in ler_dados()["entries"]] == ["a1", "a2"]
    assert not chamar(ponte.restaurarVersao, "..\\codice_dados.json")["ok"]


def test_sem_os_dados_do_app_responde_com_erro(appdata_temporario):
    from codice.app import criar_aplicacao
    criar_aplicacao([])
    from codice.sala.ponte import Ponte
    p = Ponte()
    assert p.lerDados() == "null"
    assert not chamar(p.salvarFolha, {"id": "a1", "campos": {"name": "X"}})["ok"]
