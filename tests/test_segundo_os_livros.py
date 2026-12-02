"""7C: 'Segundo os livros' — rótulos, contexto, JSON, validação de citações, aprovação."""
import copy
import json

import pytest

from codice import deteccao
from codice.oraculo import segundo_os_livros as sol

from conftest import entrada as E

TRECHOS = [
    {"livro_id": "L1", "sigla": "CST", "pag_ini": 3, "pag_fim": 3, "caminho": "Chapter 1",
     "texto": "Waterdeep is the greatest city of the Sword Coast, ruled by the Masked Lords whose identities are secret."},
    {"livro_id": "L1", "sigla": "CST", "pag_ini": 7, "pag_fim": 8, "caminho": "Wards",
     "texto": "The Yawning Portal is a famous tavern built over a well that leads into Undermountain."},
]


def rotulados():
    return sol.rotular(copy.deepcopy(TRECHOS))


def resposta(**kw):
    base = {"insuficiente": False, "resumo": "Águas Profundas é a maior cidade da Costa da Espada.",
            "fontes_resumo": ["T1"], "fatos": [], "tags": [], "apelidos": [], "lacos": []}
    base.update(kw)
    return base


def test_rotulos_e_orcamento_de_contexto():
    r = rotulados()
    assert [t["rotulo"] for t in r] == ["T1", "T2"] and sol.descrever_fonte(r[1]) == "CST, p. 7–8"
    grandes = [dict(TRECHOS[0], texto="x" * 3000) for _ in range(30)]
    cabem, cortados = sol.caber_no_contexto(grandes, 16384)
    assert 10 <= len(cabem) <= 15 and len(cabem) + len(cortados) == 30
    cabem, _ = sol.caber_no_contexto(grandes, 2048)
    assert len(cabem) == 1                                  # pelo menos um trecho sempre vai


def test_mensagens_pedem_portugues_e_so_os_trechos():
    msgs = sol.mensagens(E("w", "Águas Profundas", "local", summary="Cidade"), rotulados())
    sistema, usuario = msgs[0]["content"], msgs[1]["content"]
    assert "SOMENTE os trechos" in sistema and "português" in sistema and "próprias palavras" in sistema
    assert "[T1] (CST, p. 3 — Chapter 1)" in usuario and "[T2] (CST, p. 7–8" in usuario
    esquema = sol.esquema()
    assert set(esquema["required"]) == {"insuficiente", "resumo", "fontes_resumo", "fatos", "tags", "apelidos", "lacos"}
    assert "natural" in esquema["properties"]["lacos"]["items"]["properties"]["tipo"]["enum"]


def test_interpretar_json_tolerante_e_invalido():
    assert sol.interpretar('{"a": 1}') == {"a": 1}
    assert sol.interpretar('Aqui está:\n```json\n{"a": 2}\n```') == {"a": 2}
    for ruim in ("", "não sei", "{quebrado", "[1, 2]"):
        with pytest.raises(sol.RespostaInvalida):
            sol.interpretar(ruim)


def test_validacao_descarta_fontes_inventadas():
    obj = resposta(
        fontes_resumo=["T1", "T9"],
        fatos=[{"texto": "É governada por lordes mascarados.", "fontes": ["T1"]},
               {"texto": "Fato com fonte inventada.", "fontes": ["T1", "T42"]},
               {"texto": "Fato sem fonte.", "fontes": []},
               "lixo"],
        tags=["cidade", "Cidade", " "], apelidos=["Waterdeep", "waterdeep"],
        lacos=[{"nome": "Portal Bocejante", "categoria": "local", "tipo": "localizado", "fonte": "T2"},
               {"nome": "Inventado", "categoria": "local", "tipo": "governa", "fonte": "T7"},
               {"nome": "Montanha Profunda", "categoria": "dragao", "tipo": "voa", "fonte": "T2"}])
    res, descartados = sol.validar(obj, rotulados())
    assert res["fontes_resumo"] == ["T1"]
    assert [f["texto"] for f in res["fatos"]] == ["É governada por lordes mascarados."]
    assert res["tags"] == ["cidade"] and res["apelidos"] == ["Waterdeep"]
    assert [(l["nome"], l["categoria"], l["tipo"]) for l in res["lacos"]] == [
        ("Portal Bocejante", "local", "localizado"), ("Montanha Profunda", "personagem", "ligado")]
    assert len(descartados) == 4 and any("T42" in d for d in descartados) and any("T7" in d for d in descartados)


def test_copia_literal_e_marcada():
    copiado = "ruled by the Masked Lords whose identities are secret and the greatest city of the Sword Coast"
    obj = resposta(resumo="Waterdeep is the greatest city of the Sword Coast, ruled by the Masked Lords whose identities.",
                   fatos=[{"texto": copiado, "fontes": ["T1"]}, {"texto": "Tem lordes secretos.", "fontes": ["T1"]}])
    res, _ = sol.validar(obj, rotulados())
    assert res["resumo_copiado"] is True
    assert [f["copiado"] for f in res["fatos"]] == [False, False] or res["fatos"][1]["copiado"] is False
    assert sol.copiado("Waterdeep is the greatest city of the Sword Coast, ruled by the", [TRECHOS[0]["texto"]])
    assert not sol.copiado("Águas Profundas é uma grande cidade governada em segredo.", [TRECHOS[0]["texto"]])


def test_insuficiente_esvazia_o_resto():
    res, _ = sol.validar(resposta(insuficiente=True, fatos=[{"texto": "x", "fontes": ["T1"]}], tags=["a"]), rotulados())
    assert res["insuficiente"] and res["fatos"] == [] and res["tags"] == []


def test_aplicar_grava_camada_canon_sem_tocar_na_campanha():
    e = E("w", "Águas Profundas", "local", summary="Resumo da campanha.", log=[("Sessão 1", "Chegamos.")],
          aliases=["Cidade do Esplendor"])
    e["tags"] = ["cidade"]
    original_log = copy.deepcopy(e["log"])
    r = rotulados()
    res, _ = sol.validar(resposta(
        fatos=[{"texto": "Governada pelos Lordes Mascarados.", "fontes": ["T1"]},
               {"texto": "Tem uma taverna famosa.", "fontes": ["T2"]}],
        tags=["Cidade", "costa da espada"], apelidos=["Waterdeep", "Águas Profundas"],
        lacos=[{"nome": "Portal Bocejante", "categoria": "local", "tipo": "contém", "fonte": "T2"}]), r)
    aprovado = {"resultado": res, "resumo": True, "fatos": [0], "tags": ["costa da espada"],
                "apelidos": ["Waterdeep", "Águas Profundas"], "lacos": [0]}
    lacos = sol.aplicar(e, aprovado, r, "qwen3.5:9b", agora="2026-10-02T12:00:00")
    assert e["summary"] == "Resumo da campanha." and e["log"] == original_log      # campanha intacta
    canon = e["canon"]
    assert canon["resumo"].startswith("Águas Profundas é a maior") and canon["modelo"] == "qwen3.5:9b"
    assert canon["fontes_resumo"] == [{"livro_id": "L1", "sigla": "CST", "pagina": 3, "pagina_fim": 3}]
    assert canon["fatos"] == [{"texto": "Governada pelos Lordes Mascarados.",
                               "fontes": [{"livro_id": "L1", "sigla": "CST", "pagina": 3, "pagina_fim": 3}]}]
    assert e["aliases"] == ["Cidade do Esplendor", "Waterdeep"]           # o próprio nome não vira apelido
    assert e["tags"] == ["cidade", "costa da espada"]
    assert lacos == [{"a": "w", "nome": "Portal Bocejante", "categoria": "local", "tipo": "ligado",
                      "fonte": {"livro_id": "L1", "sigla": "CST", "pagina": 7, "pagina_fim": 8}}]
    # aprovar de novo não duplica fatos
    sol.aplicar(e, aprovado, r, "qwen3.5:9b")
    assert len(e["canon"]["fatos"]) == 1


def test_lacos_dos_livros_viram_sugestoes():
    data = {"entries": [E("w", "Águas Profundas", "local"), E("p", "Portal Bocejante", "local")],
            "sugestoes_livros": [
                {"a": "w", "nome": "Portal Bocejante", "categoria": "local", "tipo": "localizado", "fonte": {"sigla": "CST", "pagina": 7}},
                {"a": "w", "nome": "Lordes Mascarados", "categoria": "faccao", "tipo": "governa", "fonte": {}},
                {"a": "w", "nome": "Portal Bocejante", "categoria": "local", "tipo": "localizado"},     # repetida
                {"a": "naoexiste", "nome": "X", "categoria": "local"}]}
    sug = [s for s in deteccao.compute_suggestions(data) if s["origin"] == "livros"]
    assert [(s["b"], s["b_nome"], s["tipo"]) for s in sug] == [
        ("p", "Portal Bocejante", "localizado"), (None, "Lordes Mascarados", "governa")]
    data["dismissed_suggestions"] = [list(sug[1]["key"])]
    data["entries"][0]["related"] = [{"name": "Portal Bocejante", "category": "local", "type": "contém"}]
    assert [s for s in deteccao.compute_suggestions(data) if s["origin"] == "livros"] == []


def test_dados_antigos_sem_as_chaves_novas():
    data = {"entries": [E("w", "Águas Profundas", "local", summary="Cidade grande.")]}
    assert deteccao.compute_suggestions(data) == []
    assert json.loads(json.dumps(data)) == data


def test_citacoes_com_colchetes_e_juntas():
    """Regressão (modelo real): o qwen3.5 cita "[T1]" — do jeito que os rótulos aparecem no prompt."""
    assert sol.rotulos_citados(["[T1]", "t2", "T3, T4", "[T 5]"]) == ["T1", "T2", "T3", "T4", "T5"]
    obj = resposta(fontes_resumo=["[T1]"], fatos=[{"texto": "Tem taverna.", "fontes": ["[T2]"]},
                                                  {"texto": "Inventado.", "fontes": ["[T9]"]}],
                   lacos=[{"nome": "Portal Bocejante", "categoria": "local", "tipo": "contém", "fonte": "[T2]"}])
    res, descartados = sol.validar(obj, rotulados())
    assert res["fontes_resumo"] == ["T1"] and [f["fontes"] for f in res["fatos"]] == [["T2"]]
    assert res["lacos"][0]["fonte"] == "T2" and len(descartados) == 1


def test_refinar_citacoes_preguicosas():
    """Regressão (modelo real): cada fato citava todos os trechos."""
    from ollama_falso import vetor
    r = rotulados()
    res = {"fatos": [{"texto": "Waterdeep é governada pelos lordes mascarados.", "fontes": ["T1", "T2"]},
                     {"texto": "O Yawning Portal é uma taverna sobre um poço.", "fontes": ["T1", "T2"]},
                     {"texto": "Fato de uma fonte só.", "fontes": ["T2"]}]}
    sol.refinar_fontes(res, r, lambda textos: [vetor(t) for t in textos])
    assert [f["fontes"] for f in res["fatos"]] == [["T1"], ["T2"], ["T2"]]
    assert sol.candidatos_do_modelo({"candidatos": ["Waterdeep", "waterdeep", " ", "A", "B", "C"]}) == ["Waterdeep", "A", "B"]
