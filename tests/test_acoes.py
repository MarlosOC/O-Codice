"""O que a sala pede ao códice (codice/acoes.py): capítulos, folha, exclusão, laços, importação
e eras. Tudo com dados de exemplo; o conftest aponta o APPDATA para uma pasta temporária."""

import copy
import json

import pytest

from codice import acoes, dados, deteccao, eras


def exemplo():
    return {
        "title": "Teste",
        "entries": [
            {"id": "a1", "category": "personagem", "name": "Guthos", "summary": "Um anão.", "tags": ["anão"],
             "aliases": [], "related": [], "log": [{"session": "Sessão 1", "text": "Chegou a Phandalin."}],
             "createdAt": "2026-01-01T10:00:00", "updatedAt": "2026-01-01T10:00:00"},
            {"id": "l1", "category": "local", "name": "Phandalin", "summary": "", "tags": [], "related": [],
             "log": [], "createdAt": "2026-01-01T09:00:00", "updatedAt": "2026-01-01T09:00:00"},
            {"id": "j1", "category": "jogador", "name": "Mira", "summary": "", "tags": [], "related": [],
             "log": [], "createdAt": "2026-01-02T09:00:00", "updatedAt": "2026-01-02T09:00:00"},
        ],
    }


# ---- capítulos
def test_correcao_muda_so_o_texto_e_o_historico():
    d = exemplo()
    e = copy.deepcopy(d["entries"][0])
    e.update(summary="Um anão ferreiro.", name="OUTRO", tags=["x"],
             historico=[{"em": "2026-02-01T00:00:00Z", "antes": "a", "depois": "b"}], updatedAt="2026-02-01T00:00:00Z")
    r = acoes.aplicar_capitulos(d, [{"era": 1, "entrada": e}])
    g = d["entries"][0]
    assert r == {"corrigidos": 1, "novos": []}
    assert g["summary"] == "Um anão ferreiro."
    assert g["name"] == "Guthos" and g["tags"] == ["anão"]          # o resto não muda
    assert g["historico"][0]["depois"] == "b"
    assert g["updatedAt"] == "2026-02-01T00:00:00Z"


def test_capitulo_novo_com_assunto_e_era():
    d = exemplo()
    nova = {"id": "n1", "category": "personagem", "name": "Guthos", "assunto": "a1",
            "log": [{"session": "11/12/2026", "text": "Voltou."}], "createdAt": "2026-12-11T10:00:00Z"}
    r = acoes.aplicar_capitulos(d, [{"era": 3, "entrada": nova}])
    assert r["novos"] == ["n1"]
    n = d["entries"][-1]
    assert n["assunto"] == "a1" and n["era"] == 3
    assert n["log"] == [{"session": "11/12/2026", "text": "Voltou."}]
    assert n["tags"] == [] and n["related"] == [] and n["aliases"] == []
    assert eras.capitulos_por_assunto(d["entries"])["a1"][-1]["id"] == "n1"


def test_capitulo_novo_na_primeira_era_nao_ganha_campo_era():
    d = exemplo()
    acoes.aplicar_capitulos(d, [{"era": 1, "entrada": {"id": "n2", "category": "local", "name": "Neverwinter"}}])
    assert "era" not in d["entries"][-1] and "assunto" not in d["entries"][-1]


def test_capitulo_novo_valida_o_que_chega():
    d = exemplo()
    acoes.aplicar_capitulos(d, [{"era": 1, "entrada": {"id": "a1", "category": "nada", "name": "X"}}])  # id repetido: é correção
    assert len(d["entries"]) == 3
    acoes.aplicar_capitulos(d, [{"era": "dois", "entrada": {"id": "", "category": "nada", "name": "  Novo  ",
                                                            "assunto": "inexistente", "log": "x"}}])
    n = d["entries"][-1]
    assert n["id"] and n["category"] == "personagem" and n["name"] == "Novo"
    assert "assunto" not in n and "era" not in n and n["log"] == []
    with pytest.raises(acoes.AcaoInvalida):
        acoes.aplicar_capitulos(d, [{"era": 1, "entrada": {"id": "z", "category": "local", "name": "  "}}])


# ---- folha
def test_folha_grava_apelidos_tags_lacos_e_sessoes():
    d = exemplo()
    acoes.atualizar_folha(d, "a1", {
        "name": " Guthos  Barba-de-Ferro ",
        "aliases": "o Ferreiro, O ferreiro, Barba",
        "tags": ["anão", "Anão", " forja "],
        "related": [{"name": "Phandalin", "category": "local", "type": "reside"},
                    {"name": "Phandalin", "category": "local", "type": "ligado"},
                    {"name": "", "category": "local"},
                    {"name": "Lugar Novo", "category": "??"}],
        "sessoes": {"0": "Sessão 2", "9": "fora"},
    })
    g = d["entries"][0]
    assert g["name"] == "Guthos Barba-de-Ferro"
    assert g["aliases"] == ["o Ferreiro", "Barba"]
    assert g["tags"] == ["anão", "forja"]
    assert g["related"] == [{"name": "Phandalin", "category": "local", "type": "reside"},
                            {"name": "Lugar Novo", "category": "personagem", "type": "ligado"}]
    assert g["log"][0]["session"] == "Sessão 2"
    with pytest.raises(acoes.AcaoInvalida):
        acoes.atualizar_folha(d, "a1", {"name": "  "})
    with pytest.raises(acoes.AcaoInvalida):
        acoes.atualizar_folha(d, "nao-existe", {})


def test_folha_de_pj_so_em_personagem_de_jogador():
    d = exemplo()
    pj = {"raca": " Elfa ", "classe": "Maga", "nascimento": "Phandalin", "historia": "",
          "filiacoes": [{"name": "Harpistas", "category": "faccao", "desde": "Sessão 3"}, {"name": ""}]}
    acoes.atualizar_folha(d, "j1", {"pj": pj})
    acoes.atualizar_folha(d, "a1", {"pj": pj})
    assert d["entries"][2]["pj"]["raca"] == "Elfa"
    assert d["entries"][2]["pj"]["filiacoes"] == [{"name": "Harpistas", "category": "faccao", "desde": "Sessão 3",
                                                   "ate": "", "nota": ""}]
    assert "pj" not in d["entries"][0]


def test_excluir():
    d = exemplo()
    acoes.excluir_entrada(d, "l1")
    assert [e["id"] for e in d["entries"]] == ["a1", "j1"]
    with pytest.raises(acoes.AcaoInvalida):
        acoes.excluir_entrada(d, "l1")


# ---- laços
def test_aprovar_e_recusar_lacos():
    d = exemplo()
    d["entries"][0]["log"].append({"session": "Sessão 2", "text": "Foi de novo a Phandalin."})
    sug = deteccao.compute_suggestions(d)
    assert [s["key"] for s in sug] == [deteccao.pair_key("a1", "l1")]
    acoes.decidir_laco(d, list(sug[0]["key"]), {"a": "a1", "name": "Phandalin", "category": "local", "type": "reside"})
    assert d["entries"][0]["related"] == [{"name": "Phandalin", "category": "local", "type": "reside"}]
    assert deteccao.compute_suggestions(d) == []

    d2 = exemplo()
    d2["entries"][0]["summary"] = "Um anão de Phandalin."
    acoes.decidir_laco(d2, ["a1", "l1"], None)
    acoes.decidir_laco(d2, ["a1", "l1"], None)   # repetir não duplica
    assert d2["dismissed_suggestions"] == [["a1", "l1"]]
    assert deteccao.compute_suggestions(d2) == []
    with pytest.raises(acoes.AcaoInvalida):
        acoes.decidir_laco(d2, "a1", None)


def test_sugestao_dos_livros_sai_dos_pendentes():
    d = exemplo()
    d["sugestoes_livros"] = [{"a": "a1", "nome": "Mina Perdida", "categoria": "local", "type": "ligado"}]
    s = deteccao.sugestoes_dos_livros(d)[0]
    acoes.decidir_laco(d, list(s["key"]), {"a": "a1", "name": "Mina Perdida", "category": "local", "type": "ligado"})
    assert d["sugestoes_livros"] == []
    assert d["entries"][0]["related"][0]["name"] == "Mina Perdida"

    d = exemplo()
    d["sugestoes_livros"] = [{"a": "a1", "nome": "Mina Perdida", "categoria": "local"}]
    s = deteccao.sugestoes_dos_livros(d)[0]
    acoes.decidir_laco(d, list(s["key"]), None)
    assert d["sugestoes_livros"] == [] and d["dismissed_suggestions"] == [list(s["key"])]


# ---- importação, título, eras
def test_importar_sessao_vai_para_a_era_atual():
    d = exemplo()
    d["era_atual"] = 2
    texto = json.dumps([{"category": "local", "name": "Neverwinter", "log": "Viagem."},
                        {"category": "personagem", "name": "Guthos", "log": "Lutou."}])
    resumo = acoes.importar_sessao(d, texto)
    assert resumo.startswith("1 criada(s), 1 atualizada(s)")
    nova = next(e for e in d["entries"] if e["name"] == "Neverwinter")
    assert nova["era"] == 2
    assert "era" not in d["entries"][0]          # a atualizada fica onde estava
    with pytest.raises(acoes.AcaoInvalida):
        acoes.importar_sessao(d, "não é json")


def test_titulo_e_eras():
    d = exemplo()
    acoes.definir_titulo(d, "  Crônicas  de Faerûn ")
    assert d["title"] == "Crônicas de Faerûn"
    with pytest.raises(acoes.AcaoInvalida):
        acoes.definir_titulo(d, " ")

    acoes.definir_eras(d, {"1": "Primeira Era"})       # o nome padrão não precisa ser gravado
    assert "eras" not in d
    assert acoes.nova_era(d, "Era das Cinzas") == 2
    assert eras.eras_de(d) == [{"numero": 1, "nome": "Primeira Era"}, {"numero": 2, "nome": "Era das Cinzas"}]
    assert eras.era_atual(d) == 2
    acoes.definir_eras(d, {"1": "Era do Amanhecer", "2": ""}, atual=1)
    assert eras.eras_de(d) == [{"numero": 1, "nome": "Era do Amanhecer"}, {"numero": 2, "nome": "Segunda Era"}]
    assert eras.era_atual(d) == 1
    with pytest.raises(acoes.AcaoInvalida):
        acoes.definir_eras(d, atual=7)


def test_um_json_antigo_salvo_pelas_acoes_continua_abrindo():
    d = exemplo()
    acoes.aplicar_capitulos(d, [{"era": 1, "entrada": {"id": "n", "category": "local", "name": "Waterdeep"}}])
    dados.save_data(d)
    lido = dados.load_data()
    assert [e["id"] for e in lido["entries"]] == ["a1", "l1", "j1", "n"]


def test_folha_salva_sem_mudar_nada_nao_mexe_nos_lacos():
    """Um laço antigo sem "type" continua sem ele quando a folha é salva como está."""
    data = {"entries": [{"id": "a", "category": "personagem", "name": "Aldric", "tags": [], "aliases": [],
                         "related": [{"name": "Forte", "category": "local"},
                                     {"name": "Brina", "category": "personagem", "type": "aliado"}]}]}
    antes = [dict(r) for r in data["entries"][0]["related"]]
    acoes.atualizar_folha(data, "a", {"name": "Aldric", "related": [
        {"name": "Forte", "category": "local", "type": "ligado"},
        {"name": "Brina", "category": "personagem", "type": "aliado"}]})
    assert data["entries"][0]["related"] == antes
    # mudar o tipo grava o tipo novo
    acoes.atualizar_folha(data, "a", {"related": [{"name": "Forte", "category": "local", "type": "reside"}]})
    assert data["entries"][0]["related"] == [{"name": "Forte", "category": "local", "type": "reside"}]


def test_folha_nao_acrescenta_campos_vazios_a_um_json_antigo():
    data = {"entries": [{"id": "a", "category": "jogador", "name": "Brina"}]}
    acoes.atualizar_folha(data, "a", {"name": "Brina", "aliases": [], "tags": [], "related": [],
                                      "pj": {"raca": "", "classe": "", "filiacoes": []}})
    assert set(data["entries"][0]) == {"id", "category", "name", "updatedAt"}
    acoes.atualizar_folha(data, "a", {"aliases": ["a Batedora"]})
    assert data["entries"][0]["aliases"] == ["a Batedora"]
