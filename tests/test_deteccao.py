from codice import deteccao as d
from codice.modelo import rel_type

from conftest import entrada as E


# ---- normalização

def test_normalizacao():
    assert d.normalize_text("ÁGUAS Profundas") == "aguas profundas"
    assert d.normalize_session("  Sessão   12 ") == d.normalize_session("sessao 12") == "sessao 12"


# ---- menções

ENTS = [
    E("lar", "Larethiel", "personagem", summary="Elfa que vive em ÁGUAS PROFUNDAS desde a guerra.",
      log=[("Sessão 1", "Ela encontrou o Velho Corvo na taverna.")]),
    E("agu", "Águas Profundas", "local", summary="Cidade portuária."),
    E("cor", "Mestre Corvin", "personagem", aliases=["Velho Corvo", "Al"]),
    E("rei", "Rei", "personagem", summary="O monarca."),
    E("al", "Al", "personagem"),
    E("ord", "Ordem", "faccao", summary="Guardiões da coordenação."),
    E("x", "Xan", "personagem", summary="Inimigo da ordem e do reino."),
]


def pares(mencoes):
    return {(m["source"], m["target"]) for m in mencoes}


def test_mencao_ignora_acentos_e_maiusculas():
    assert ("lar", "agu") in pares(d.find_mentions(ENTS))


def test_mencao_por_apelido_guarda_a_sessao():
    ms = [m for m in d.find_mentions(ENTS) if (m["source"], m["target"]) == ("lar", "cor")]
    assert [m["session"] for m in ms] == ["Sessão 1"]


def test_trecho_preserva_o_texto_original():
    m = next(m for m in d.find_mentions(ENTS) if (m["source"], m["target"]) == ("lar", "agu"))
    assert "ÁGUAS PROFUNDAS" in m["snippet"] and len(m["snippet"]) <= 100


def test_nomes_curtos_sao_ignorados():
    assert not any(t == "al" for _, t in pares(d.find_mentions(ENTS)))


def test_so_palavra_inteira():
    p = pares(d.find_mentions(ENTS))
    assert ("x", "ord") in p                 # "ordem" inteira casa
    assert ("x", "rei") not in p             # "Rei" dentro de "reino" não
    assert ("ord", "ord") not in p           # "Ordem" dentro de "coordenação" não
    assert not any(s == t for s, t in p)     # nunca a própria entrada


def test_trecho_de_texto_longo_tem_cerca_de_80_caracteres():
    longo = E("lg", "Longo", "lore", summary=("a " * 100) + "Larethiel" + (" b" * 100))
    m = next(m for m in d.find_mentions([longo, ENTS[0]]) if m["source"] == "lg")
    assert m["snippet"].startswith("…") and m["snippet"].endswith("…")
    assert 60 <= len(m["snippet"]) <= 100


# ---- coocorrência

def test_coocorrencia_com_rotulos_escritos_diferente():
    co = [
        E("a", "Aldric", "personagem", log=[("Sessão 1", "x"), ("sessao 2", "y"), ("Sessão 3", "z")]),
        E("b", "Brina", "personagem", log=[("SESSÃO 1", "x"), ("Sessão  2", "y")]),
        E("d", "Dorn", "personagem", log=[("Sessão 1", "x"), ("", "sem sessão"), ("", "outra")]),
    ]
    got = {(x["a"], x["b"]): x["sessions"] for x in d.find_cooccurrences(co)}
    assert len(got[("a", "b")]) == 2
    assert ("a", "d") not in got and ("b", "d") not in got   # uma sessão só não basta
    assert len(d.find_cooccurrences(co, min_sessions=1)) == 3


# ---- sugestões combinadas

def dados_sugestoes():
    return {"entries": [
        E("a", "Aldric", "personagem", summary="Amigo de Brina.", log=[("Sessão 1", "x"), ("Sessão 2", "y")]),
        E("b", "Brina", "personagem", log=[("sessão 1", "x"), ("SESSAO 2", "y")]),
        E("d", "Dorn", "personagem", summary="Conhece Aldric.", log=[("Sessão 1", "x"), ("Sessão 2", "y")],
          related=[{"name": "Aldric", "category": "personagem"}]),
    ]}


def test_sugestoes_juntam_fontes_e_ignoram_pares_ligados():
    keys = {s["key"]: s for s in d.compute_suggestions(dados_sugestoes())}
    assert keys[("a", "b")]["origin"] == "ambas"
    assert keys[("a", "b")]["a"] == "a"                       # em menção, A é quem citou
    assert ("a", "d") not in keys                              # já ligados (em qualquer direção)
    assert keys[("b", "d")]["origin"] == "coocorrência"


def test_sugestao_recusada_nao_reaparece():
    data = dados_sugestoes()
    data["dismissed_suggestions"] = [["b", "a"]]
    assert ("a", "b") not in {s["key"] for s in d.compute_suggestions(data)}


def test_json_antigo_sem_sugestoes_espurias():
    old = {"entries": [
        E("1", "Zed", "personagem", summary="Amigo de Yara", related=[{"name": "Yara", "category": "personagem"}]),
        E("2", "Yara", "personagem"),
    ]}
    assert d.compute_suggestions(old) == []
    assert d.relations_of(old["entries"], old["entries"][1])[0]["label"] == "ligado a"


# ---- tipos e mesclagem

def test_tipo_padrao():
    assert rel_type({"name": "x"}) == "ligado"
    assert rel_type({"type": "??"}) == "ligado"


def test_mesclagem_de_lacos():
    rel = [{"name": "Brina", "category": "personagem"}]
    assert d.merge_relation(rel, {"name": "brina", "category": "personagem", "type": "aliado"})
    assert rel[0]["type"] == "aliado"                                    # ligado -> específico
    assert not d.merge_relation(rel, {"name": "Brina", "category": "personagem"})
    assert d.merge_relation(rel, {"name": "Brina", "category": "personagem", "type": "familia"})
    assert len(rel) == 2                                                  # outro tipo específico
    assert not d.merge_relation(rel, {"name": "Brina", "category": "personagem", "type": "familia"})
    assert not d.merge_relation(rel, {"name": "  ", "category": "personagem"})


# ---- laços nos dois sentidos

def mundo():
    return [
        E("l", "Larethiel", "personagem", related=[{"name": "Águas Profundas", "category": "local", "type": "reside"},
                                                  {"name": "Fantasma", "category": "personagem"}]),
        E("w", "Águas Profundas", "local"),
        E("m", "Mirt", "personagem", related=[{"name": "Larethiel", "category": "personagem", "type": "aliado"}]),
    ]


def test_lado_inverso_na_ficha_de_b():
    w = mundo()
    assert [(r["label"], r["name"]) for r in d.relations_of(w, w[1])] == [("abriga", "Larethiel")]


def test_lacos_ordenados_por_tipo():
    w = mundo()
    got = [(r["label"], r["name"], r["other"] is None) for r in d.relations_of(w, w[0])]
    assert got == [("ligado a", "Fantasma", True), ("aliado de", "Mirt", False),
                   ("reside em", "Águas Profundas", False)]


def test_laco_simetrico_aparece_uma_vez():
    w = mundo()
    w[0]["related"].append({"name": "Mirt", "category": "personagem", "type": "aliado"})
    assert sum(1 for r in d.relations_of(w, w[0]) if r["name"] == "Mirt") == 1


def test_agrupar_por_rotulo():
    w = mundo()
    grupos = d.group_relations(d.relations_of(w, w[0]))
    assert [g for g, _ in grupos] == ["ligado a", "aliado de", "reside em"]


def test_arestas_da_teia_usam_o_primeiro_tipo_especifico():
    w = mundo()
    w[1]["related"] = [{"name": "Larethiel", "category": "personagem"}]  # "ligado" do outro lado
    edges, types = d.graph_edges(w)
    assert sorted(edges) == [("l", "m"), ("l", "w")]                     # Fantasma não é cadastrado
    assert types[("l", "w")] == "reside" and types[("l", "m")] == "aliado"


# ---- Fase 4: tipo "natural de" e regras da especificação de conexões

def test_tipo_natural_de_na_tabela():
    from codice.modelo import RELATION_MAP, relation_color, GROUP_MAP
    t = RELATION_MAP["natural"]
    assert (t["label"], t["inverse"], t["group"]) == ("natural de", "terra natal de", "lugar")
    assert relation_color("natural") == GROUP_MAP["lugar"]["color"] == "#5fa3a3"


def test_natural_de_declarado_a_mao_aparece_nos_dois_lados():
    w = [E("a", "Lia", "personagem", related=[{"name": "Evereska", "category": "local", "type": "natural"}]),
         E("b", "Evereska", "local")]
    assert [(r["label"], r["name"]) for r in d.relations_of(w, w[1])] == [("terra natal de", "Lia")]


def test_sugestoes_pendentes_nao_viram_arestas():
    data = dados_sugestoes()
    pendentes = {s["key"] for s in d.compute_suggestions(data)}
    edges, _ = d.graph_edges(data["entries"])
    assert pendentes and not (pendentes & set(edges))
