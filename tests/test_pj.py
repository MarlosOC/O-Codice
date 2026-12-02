import copy

from codice import dados, deteccao, pj

from conftest import entrada as E


def pj_exemplo():
    return E("p1", "Thorin", "jogador", summary="Guerreiro anão.",
             log=[("Sessão 1", "Chegou a Águas Profundas.")],
             pj={"raca": "Anão", "classe": "Guerreiro", "nascimento": "Mithral Hall",
                 "historia": "Criado nas forjas, jurou vingança contra Xanathar.",
                 "filiacoes": [
                     {"name": "Harpistas", "category": "faccao", "desde": "Sessão 2", "ate": "", "nota": "recrutado"},
                     {"name": "Zhentarim", "category": "faccao", "desde": "Sessão 3", "ate": "Sessão 9", "nota": ""},
                     {"name": "Ordem Fantasma", "desde": "Sessão 4"},   # não cadastrada, sem categoria
                 ]})


def mundo():
    return [
        pj_exemplo(),
        E("mh", "Mithral Hall", "local"),
        E("ha", "Harpistas", "faccao"),
        E("zh", "Zhentarim", "faccao"),
        E("xa", "Xanathar", "personagem"),
    ]


def test_pj_de_preenche_padroes_e_limpa():
    assert pj.pj_de({"name": "x"}) == {"raca": "", "classe": "", "nascimento": "", "historia": "", "filiacoes": []}
    f = pj.pj_de(pj_exemplo())["filiacoes"][2]
    assert f == {"name": "Ordem Fantasma", "category": "faccao", "desde": "Sessão 4", "ate": "", "nota": ""}
    assert pj.pj_de({"pj": {"filiacoes": [{"name": "  "}, "lixo"]}})["filiacoes"] == []


def test_periodo():
    assert pj.periodo({"desde": "Sessão 3", "ate": "Sessão 9"}) == "sessões 3 a 9"
    assert pj.periodo({"desde": "sessao 3", "ate": "Sessão 9"}) == "sessões 3 a 9"
    assert pj.periodo({"desde": "Prólogo", "ate": "Sessão 9"}) == "Prólogo a Sessão 9"
    assert pj.periodo({"desde": "", "ate": "Sessão 9"}) == "até Sessão 9"
    assert pj.periodo({"desde": "Sessão 2", "ate": ""}) == "desde Sessão 2"


def test_lacos_derivados_so_para_pj():
    links = pj.derived_links(pj_exemplo())
    assert [(l["name"], l["type"], l["encerrada"]) for l in links] == [
        ("Mithral Hall", "natural", False), ("Harpistas", "membro", False),
        ("Zhentarim", "membro", True), ("Ordem Fantasma", "membro", False)]
    nao_pj = pj_exemplo()
    nao_pj["category"] = "personagem"
    assert pj.derived_links(nao_pj) == []


def test_ficha_do_pj_mostra_derivados():
    w = mundo()
    got = [(r["label"], r["name"], r["other"] is not None) for r in deteccao.relations_of(w, w[0])]
    assert got == [
        ("membro de", "Harpistas", True),
        ("membro de", "Ordem Fantasma", False),
        ("ex-membro de (sessões 3 a 9)", "Zhentarim", True),
        ("natural de", "Mithral Hall", True),
    ]


def test_outro_lado_ve_o_inverso():
    w = mundo()
    def rotulos(e):
        return [(r["label"], r["name"]) for r in deteccao.relations_of(w, e)]
    assert rotulos(w[1]) == [("terra natal de", "Thorin")]
    assert rotulos(w[2]) == [("tem como membro", "Thorin")]
    assert rotulos(w[3]) == [("teve como membro (sessões 3 a 9)", "Thorin")]


def test_laco_declarado_e_derivado_iguais_aparecem_uma_vez():
    w = mundo()
    w[0]["related"] = [{"name": "Harpistas", "category": "faccao", "type": "membro"}]
    assert sum(1 for r in deteccao.relations_of(w, w[0]) if r["name"] == "Harpistas") == 1


def test_teia_so_tem_derivados_ativos():
    w = mundo()
    edges, types = deteccao.graph_edges(w)
    assert sorted(edges) == [("ha", "p1"), ("mh", "p1")]   # Zhentarim (encerrada) e não cadastrada ficam fora
    assert types[("mh", "p1")] == "natural" and types[("ha", "p1")] == "membro"


def test_derivados_contam_como_ligados_para_sugestoes():
    w = mundo()
    w[2]["summary"] = "Thorin é um dos nossos."
    w[3]["summary"] = "Thorin nos traiu."
    data = {"entries": w}
    keys = {s["key"] for s in deteccao.compute_suggestions(data)}
    assert ("ha", "p1") not in keys and ("p1", "zh") not in keys


def test_historia_do_pj_gera_mencoes_e_entra_na_busca():
    w = mundo()
    sug = {s["key"]: s for s in deteccao.compute_suggestions({"entries": w})}
    s = sug[("p1", "xa")]
    assert s["a"] == "p1" and "vingança contra Xanathar" in s["mentions"][0]["snippet"]
    assert dados.entry_matches(w[0], "FORJAS")
    assert not dados.entry_matches(w[0], "forjas de ferro")
    nao_pj = copy.deepcopy(w[0])
    nao_pj["category"] = "personagem"
    assert not dados.entry_matches(nao_pj, "forjas")


def test_merge_pj_nao_apaga_e_soma_filiacoes():
    existente = pj_exemplo()["pj"]
    novo = {"raca": "", "classe": "Guerreiro/Clérigo", "historia": "",
            "filiacoes": [
                {"name": "harpistas", "category": "faccao", "desde": "sessao 2", "ate": "Sessão 12", "nota": "outra"},
                {"name": "Zhentarim", "category": "faccao", "desde": "Sessão 15"},
                {"name": "Zhentarim", "category": "faccao", "desde": "Sessão 15"},
            ]}
    m = pj.merge_pj(existente, novo)
    assert m["raca"] == "Anão" and m["historia"].startswith("Criado")       # vazios não apagam
    assert m["classe"] == "Guerreiro/Clérigo"
    harp = m["filiacoes"][0]
    assert harp["ate"] == "Sessão 12" and harp["nota"] == "recrutado"       # só preencheu o vazio
    assert [f["desde"] for f in m["filiacoes"] if f["name"] == "Zhentarim"] == ["Sessão 3", "Sessão 15"]
    assert len(m["filiacoes"]) == 4
    assert existente["filiacoes"][0]["ate"] == ""                           # não altera o original


def test_importacao_com_pj():
    data = {"title": "t", "entries": [pj_exemplo()]}
    itens = [
        {"category": "jogador", "name": "Thorin", "pj": {"classe": "Paladino", "filiacoes": [
            {"name": "Harpistas", "category": "faccao", "desde": "Sessão 2", "ate": "Sessão 5"}]}},
        {"category": "jogador", "name": "Lia", "pj": {"raca": "Elfo", "nascimento": "Evereska"}},
        {"category": "personagem", "name": "NPC", "pj": {"raca": "Elfo"}},   # pj só vale para jogador
    ]
    assert dados.import_items(data, itens) == (2, 1, 0)
    thorin, lia, npc = data["entries"]
    assert thorin["pj"]["classe"] == "Paladino" and thorin["pj"]["raca"] == "Anão"
    assert thorin["pj"]["filiacoes"][0]["ate"] == "Sessão 5"
    assert lia["pj"]["nascimento"] == "Evereska" and lia["pj"]["filiacoes"] == []
    assert "pj" not in npc


def test_autocompletar_e_sessoes():
    w = mundo() + [E("p2", "Lia", "jogador", pj={"raca": "elfo", "classe": "Mago"}),
                   E("p3", "Bo", "jogador", pj={"raca": "Anão"})]
    assert pj.valores_usados(w, "raca") == ["Anão", "elfo"]
    assert pj.sessoes_conhecidas(w) == ["Sessão 1", "Sessão 2", "Sessão 3", "Sessão 4", "Sessão 9"]
    assert pj.ultima_sessao(w) == "Sessão 9"
    assert pj.ultima_sessao([]) == ""
