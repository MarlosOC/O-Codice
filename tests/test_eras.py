"""Eras e capítulos: campos opcionais, valores padrão e a ida e volta pelo arquivo."""
import copy
import json

import pytest

from codice import dados, eras

from test_dados import JSON_ANTIGO, escrever_dados, ler_dados


def entrada(id_, **extra):
    return {"id": id_, "category": "personagem", "name": id_.title(), "summary": "", "tags": [],
            "related": [], "log": [], **extra}


# ---- valores padrão

def test_json_antigo_tem_os_padroes_sem_conversao():
    data = copy.deepcopy(JSON_ANTIGO)
    assert eras.eras_de(data) == [{"numero": 1, "nome": "Primeira Era"}]
    assert eras.era_atual(data) == 1
    for e in data["entries"]:
        assert eras.era_de(e) == 1
        assert eras.assunto_de(e) == e["id"]
        assert eras.historico_de(e) == []
    assert data == JSON_ANTIGO  # só leitura: nada foi acrescentado


def test_json_antigo_abre_e_salva_sem_perder_nada(appdata_temporario):
    escrever_dados(JSON_ANTIGO)
    data = dados.load_data()
    assert data == JSON_ANTIGO
    assert dados.save_data(data)
    assert ler_dados() == JSON_ANTIGO  # nenhum campo novo foi gravado


def test_campos_novos_sobrevivem_a_ida_e_volta(appdata_temporario):
    data = copy.deepcopy(JSON_ANTIGO)
    data["eras"] = [{"numero": 1, "nome": "Era do Gelo"}, {"numero": 2, "nome": "Era das Cinzas"}]
    data["era_atual"] = 2
    data["entries"][0]["historico"] = [{"em": "2026-12-11T10:00:00Z", "antes": "a", "depois": "b"}]
    data["entries"].append(entrada("a3", era=2, assunto="a1", createdAt="2026-02-01T10:00:00"))
    escrever_dados(data)
    lido = dados.load_data()
    assert dados.save_data(lido)
    assert ler_dados() == data
    assert eras.era_atual(lido) == 2
    assert [e["nome"] for e in eras.eras_de(lido)] == ["Era do Gelo", "Era das Cinzas"]


@pytest.mark.parametrize("valor, esperado", [
    (None, 1), (1, 1), (3, 3), (2.0, 2), (0, 1), (-2, 1), (2.5, 1), ("2", 1), (True, 1), (False, 1),
    ([2], 1), ({"n": 2}, 1),
])
def test_numero_de_era(valor, esperado):
    assert eras.era_de({"id": "x", "era": valor}) == esperado


def test_nomes_padrao():
    assert eras.nome_padrao(1) == "Primeira Era"
    assert eras.nome_padrao(7) == "Sétima Era"
    assert eras.nome_padrao(12) == "Décima Segunda Era"
    assert eras.nome_padrao(13) == "Era XIII"


def test_eras_da_lista_das_entradas_e_a_atual():
    data = {
        "eras": [{"numero": 3, "nome": "  Terceira, a das Cinzas "}, {"numero": 3, "nome": "repetida"},
                 {"numero": "x"}, "lixo", {"numero": 5}, {"numero": 6, "nome": 7}],
        "era_atual": 4,
        "entries": [entrada("a", era=2), entrada("b"), {"era": 9}, "lixo"],
    }
    assert eras.eras_de(data) == [
        {"numero": 1, "nome": "Primeira Era"},            # usada pela entrada "b"
        {"numero": 2, "nome": "Segunda Era"},             # usada pela entrada "a", fora da lista
        {"numero": 3, "nome": "Terceira, a das Cinzas"},  # o primeiro nome vale
        {"numero": 4, "nome": "Quarta Era"},              # a atual
        {"numero": 5, "nome": "Quinta Era"},              # na lista, sem nome
        {"numero": 6, "nome": "Sexta Era"},               # nome que não é texto
    ]                                                     # a entrada sem id (era 9) não conta


def test_entradas_por_era_na_ordem_do_arquivo():
    data = {"entries": [entrada("a", era=2), entrada("b"), entrada("c", era=2), entrada("d", era=1)]}
    r = eras.entradas_por_era(data)
    assert [(e["numero"], e["nome"], [x["id"] for x in e["entradas"]]) for e in r] == [
        (1, "Primeira Era", ["b", "d"]), (2, "Segunda Era", ["a", "c"])]


def test_sem_entradas_ha_a_primeira_era():
    assert eras.entradas_por_era({"entries": []}) == [{"numero": 1, "nome": "Primeira Era", "entradas": []}]


# ---- capítulos

def test_capitulos_por_assunto_em_ordem_de_criacao():
    a1 = entrada("g1", name="Guthos", createdAt="2026-01-03")
    a2 = entrada("g2", name="Guthos", assunto="g1", createdAt="2026-01-01")   # criado antes, no arquivo depois
    b = entrada("b", createdAt="2026-01-02")
    a3 = entrada("g3", name="Guthos", assunto="g1", createdAt="2026-01-05", summary="  ")
    a4 = entrada("g4", name="Guthos", assunto="g1", updatedAt="2026-01-04", summary="O mais novo com resumo.")
    caps = eras.capitulos_por_assunto([a1, b, a2, a3, a4, {"sem": "id"}])
    assert list(caps) == ["g1", "b"]
    assert [e["id"] for e in caps["g1"]] == ["g2", "g1", "g4", "g3"]
    assert eras.capitulo_mais_recente(caps["g1"])["id"] == "g3"
    assert eras.resumo_do_assunto(caps["g1"]) == "O mais novo com resumo."
    assert eras.resumo_do_assunto(caps["b"]) == ""
    assert eras.capitulo_mais_recente([]) is None


def test_capitulos_sem_data_ficam_na_ordem_do_arquivo():
    caps = eras.capitulos_por_assunto([entrada("x"), entrada("y", assunto="x"), entrada("z", assunto="x")])
    assert [e["id"] for e in caps["x"]] == ["x", "y", "z"]


def test_assunto_vazio_vale_o_id():
    assert eras.assunto_de(entrada("x", assunto="")) == "x"
    assert eras.assunto_de(entrada("x", assunto=None)) == "x"


def test_historico_que_nao_e_lista():
    assert eras.historico_de(entrada("x", historico="texto")) == []
    assert eras.historico_de(entrada("x", historico=[{"em": "1"}])) == [{"em": "1"}]


def test_editar_no_tomo_preserva_os_campos_novos(appdata_temporario):
    """O editor do Tomo muda a entrada no lugar: era, assunto e histórico continuam lá."""
    import os
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    from codice.app import criar_aplicacao
    criar_aplicacao([])
    data = copy.deepcopy(JSON_ANTIGO)
    data["entries"][0].update(era=2, assunto="a2", historico=[{"em": "x", "antes": "a", "depois": "b"}])
    escrever_dados(data)
    from codice.ui.editor import Editor
    from codice.ui.janela import JanelaPrincipal
    j = JanelaPrincipal()
    try:
        ed = Editor(j, j.codice.entrada("a1"))
        ed.resumo.setPlainText("Cavaleiro exilado, agora de volta.")
        ed._salvar()
        e = next(x for x in ler_dados()["entries"] if x["id"] == "a1")
        assert e["summary"] == "Cavaleiro exilado, agora de volta."
        assert (e["era"], e["assunto"], e["historico"]) == (2, "a2", [{"em": "x", "antes": "a", "depois": "b"}])
    finally:
        j.teia.ativar(False)
        j.deleteLater()


def test_json_do_exemplo_da_sala_pela_ida_e_volta(appdata_temporario):
    """Os campos que a sala escreve (era, assunto, historico) não confundem o carregamento."""
    data = {"title": "T", "entries": [entrada("a", era=3, assunto="b", historico=[])], "era_atual": 3}
    escrever_dados(data)
    assert json.loads(json.dumps(dados.load_data())) == data
