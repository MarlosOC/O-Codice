"""7D: Oráculo — rótulos, citações, histórico, divergência campanha x livros (lógica pura)."""
from codice.oraculo import perguntas as pg

from conftest import entrada as E

ITENS = [
    {"origem": "campanha", "ref": 1, "entrada_id": "w", "nome": "Águas Profundas", "tipo": "resumo", "sessao": "",
     "texto": "Na nossa campanha, a cidade é governada por um rei."},
    {"origem": "livro", "ref": 9, "livro_id": "L1", "sigla": "CST", "pag_ini": 3, "pag_fim": 4, "caminho": "Cap. 1",
     "texto": "Waterdeep is ruled by the Masked Lords."},
    {"origem": "campanha", "ref": 2, "entrada_id": "m", "nome": "Mirt", "tipo": "cronica", "sessao": "Sessão 3",
     "texto": "Mirt pagou a fiança."},
]


def test_rotulos_e_citacoes_legiveis():
    r = pg.rotular(ITENS)
    assert [x["rotulo"] for x in r] == ["C1", "L1", "C2"]
    assert pg.citacao_legivel(r[0]) == "Campanha: Águas Profundas, resumo"
    assert pg.citacao_legivel(r[1]) == "CST, p. 3–4"
    assert pg.citacao_legivel(r[2]) == "Campanha: Mirt, Sessão 3"


def test_mensagens_regras_e_historico():
    r = pg.rotular(ITENS)
    hist = [(f"p{i}", f"r{i}") for i in range(7)]
    msgs = pg.mensagens("Quem governa?", r, hist)
    sistema = msgs[0]["content"]
    assert "CAMPANHA prevalece" in sistema and "Na sua campanha" in sistema and "não encontrou" in sistema
    assert "português" in sistema and "SOMENTE os trechos" in sistema
    assert [m["content"] for m in msgs[1:-1]] == ["p3", "r3", "p4", "r4", "p5", "r5", "p6", "r6"]   # só as últimas 4
    ultimo = msgs[-1]["content"]
    assert "[C1] (Campanha: Águas Profundas, resumo)" in ultimo and "[L1] (CST, p. 3–4 — Cap. 1)" in ultimo
    assert ultimo.endswith("Pergunta: Quem governa?")


def test_html_com_links_e_citacao_inventada_removida():
    r = pg.rotular(ITENS)
    texto = ("Na sua campanha, a cidade tem um rei [C1]. Segundo o livro, os Lordes Mascarados governam [L1, C9].\n\n"
             "Mirt pagou a fiança [ c2 ] [L7].")
    h = pg.html_resposta(texto, r)
    assert 'href="entrada:w"' in h and 'href="livro:L1:3"' in h and 'href="entrada:m"' in h
    assert "[Campanha: Águas Profundas, resumo]" in h and "[CST, p. 3–4]" in h
    assert "C9" not in h and "L7" not in h and h.count("<p>") == 2
    assert pg.citacoes_inventadas(texto, r) == ["C9", "L7"]
    simples = pg.texto_simples(texto, r)
    assert "[Campanha: Mirt, Sessão 3]" in simples and "[L1" not in simples and "C9" not in simples


def test_html_escapa_texto_do_modelo():
    h = pg.html_resposta("<script>alert(1)</script> & cia [C1]", pg.rotular(ITENS))
    assert "<script>" not in h and "&lt;script&gt;" in h and "&amp; cia" in h


def test_entradas_citadas_na_pergunta():
    data = {"entries": [E("w", "Águas Profundas", "local", aliases=["Waterdeep"]), E("m", "Mirt", "personagem"),
                        E("r", "Rei", "personagem")]}
    assert [e["id"] for e in pg.entradas_citadas(data, "Quem governa AGUAS PROFUNDAS hoje?")] == ["w"]
    assert [e["id"] for e in pg.entradas_citadas(data, "O que o velho Mirt fez em Waterdeep?")] == ["w", "m"]
    assert pg.entradas_citadas(data, "Qual o reino mais antigo?") == []      # "Rei" dentro de "reino" não


def test_glossario_com_nomes_da_campanha_vistos_nos_livros():
    data = {"entries": [E("lm", "Lordes Mascarados", "faccao", aliases=["Masked Lords", "Os Mascarados"]),
                        E("w", "Águas Profundas", "local", aliases=["Waterdeep"]),
                        E("m", "Mirt", "personagem"),           # só num trecho da campanha: fica de fora
                        E("z", "Zhentarim", "faccao")]}         # não aparece em trecho nenhum
    g = pg.glossario(data, pg.rotular(ITENS))
    assert g == [("Lordes Mascarados", ["Masked Lords"]), ("Águas Profundas", ["Waterdeep"])]
    livro_pt = [dict(ITENS[1], texto="Os Lordes Mascarados se reúnem em segredo.")]
    assert pg.glossario(data, pg.rotular(livro_pt)) == [("Lordes Mascarados", [])]
    assert pg.glossario({"entries": []}, pg.rotular(ITENS)) == []


def test_mensagens_com_glossario_e_regra_dos_nomes():
    r = pg.rotular(ITENS)
    sistema = pg.mensagens("Quem governa?", r)[0]["content"]
    assert "Lordes Mascarados (Masked Lords)" in sistema and "Nomes da campanha" in sistema
    assert "Não invente palavras" in sistema
    assert "Nomes da campanha (use" not in pg.mensagens("Quem governa?", r)[-1]["content"]   # sem glossário
    ultimo = pg.mensagens("Quem governa?", r, (), [("Lordes Mascarados", ["Masked Lords"]), ("Mirt", [])])[-1]["content"]
    assert ultimo.startswith("Nomes da campanha (use estes nomes na resposta):\n"
                             "- Lordes Mascarados (nos livros: Masked Lords)\n- Mirt\n\nTrechos disponíveis:")


def test_caber_respeita_o_historico():
    grandes = [dict(ITENS[1], texto="x" * 4000) for _ in range(20)]
    assert len(pg.caber(grandes, 16384)) > len(pg.caber(grandes, 16384, historico_chars=20000))
    assert len(pg.caber(grandes, 2048)) == 1
