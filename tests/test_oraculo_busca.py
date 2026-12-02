"""7B: cliente do Ollama (simulado), índice semântico, campanha no índice e busca híbrida."""
import json
import os
import socket

import pytest

pytest.importorskip("pymupdf")

import pdfs_exemplo as px  # noqa: E402
from codice import config  # noqa: E402
from codice.biblioteca import armazem, indexador, indice  # noqa: E402
from codice.oraculo import busca, campanha, ollama, vetores  # noqa: E402
from ollama_falso import OllamaFalso  # noqa: E402

SEM_OCR = {"disponivel": False, "tessdata": None, "idiomas": [], "mensagem": ""}


@pytest.fixture
def falso():
    f = OllamaFalso()
    config.definir("ollama_endereco", f.endereco)
    yield f
    f.fechar()


@pytest.fixture
def con(tmp_path):
    c = indice.conectar()
    for criar in (px.livro_en, px.livro_pt):
        caminho = criar(str(tmp_path / f"{criar.__name__}.pdf"))
        ex = armazem.examinar_pdf(caminho)
        lid = armazem.adicionar(c, ex, ex["titulo"], ex["sigla"], ex["idioma"])
        indexador.indexar_livro(c, lid, estado_ocr=SEM_OCR)
    yield c
    c.close()


CAMPANHA = {"title": "t", "entries": [
    {"id": "mir", "name": "Mirt", "category": "personagem", "summary": "Lorde mascarado e mercenário.",
     "aliases": ["Velho Lobo"], "log": [{"session": "Sessão 2", "text": "Recebeu o grupo na mansão."}]},
    {"id": "tho", "name": "Thorin", "category": "jogador", "summary": "Guerreiro anão.",
     "pj": {"historia": "Jurou vingança contra os goblins da estrada."}},
]}


# ---- endereço e cliente

def test_so_aceita_ollama_local():
    assert ollama.validar_endereco("localhost:11434") == "http://localhost:11434"
    assert ollama.validar_endereco("http://127.0.0.1:11434/") == "http://127.0.0.1:11434"
    for ruim in ("http://example.com:11434", "http://192.168.0.5:11434", "https://ollama.com", "ftp://localhost"):
        with pytest.raises(ollama.OllamaErro):
            ollama.validar_endereco(ruim)


def test_cliente_com_ollama_simulado(falso):
    c = ollama.Cliente()
    assert c.versao() == "0.0-falso"
    assert [m["nome"] for m in c.modelos()] == ["qwen3-embedding:0.6b", "qwen3.5:9b"]
    progresso = []
    assert c.baixar("bge-m3", lambda s, f, t: progresso.append((s, f, t)))
    assert ("downloading", 100, 100) in progresso and ollama.modelo_instalado("bge-m3", c.modelos())
    assert len(c.embeddings(["a", "b"])) == 2
    falso.resposta_chat = lambda corpo: "Olá, aventureiro! " * 3
    pedacos = list(c.conversar([{"role": "user", "content": "oi"}], formato={"type": "object"}))
    assert len(pedacos) > 3 and "".join(pedacos).startswith("Olá, aventureiro!")
    rota, corpo = falso.pedidos[-1]
    assert rota == "/api/chat" and corpo["format"] == {"type": "object"} and corpo["think"] is False
    assert corpo["options"]["num_ctx"] == config.obter("contexto_tokens") and corpo["model"] == "qwen3.5:9b"


def test_cancelar_streaming(falso):
    falso.resposta_chat = lambda corpo: "x" * 500
    vistos = []
    for p in ollama.Cliente().conversar([{"role": "user", "content": "oi"}], cancelar=lambda: len(vistos) >= 3):
        vistos.append(p)
    assert len(vistos) == 3


def test_modelo_ausente_e_ollama_desligado(falso):
    with pytest.raises(ollama.OllamaErro, match="não encontrado"):
        ollama.Cliente().embeddings(["x"], "modelo-que-nao-existe")
    porta_livre = socket.socket()
    porta_livre.bind(("127.0.0.1", 0))
    porta = porta_livre.getsockname()[1]
    porta_livre.close()
    e = ollama.estado(f"http://127.0.0.1:{porta}")
    assert not e["ok"] and "ollama.com/download" in e["mensagem"]


def test_padroes_configuraveis():
    assert config.obter("modelo_conversa") == "qwen3.5:9b"
    config.definir("modelo_conversa", "gemma4:12b")
    assert config.obter("modelo_conversa") == "gemma4:12b"
    assert config.prefixo_consulta("qwen3-embedding:0.6b").startswith("Instruct:")
    assert config.prefixo_consulta("bge-m3") == ""


# ---- campanha no índice

def test_campanha_sincroniza_de_forma_incremental(con):
    assert campanha.sincronizar(con, CAMPANHA) == (4, 0)       # resumos, crônica, história do PJ
    assert campanha.sincronizar(con, CAMPANHA) == (0, 0)       # nada mudou
    mudado = json.loads(json.dumps(CAMPANHA))
    mudado["entries"][0]["summary"] = "Agora é Lorde aberto de Águas Profundas."
    del mudado["entries"][1]
    assert campanha.sincronizar(con, mudado) == (1, 3)
    assert [r["nome"] for r in campanha.buscar_fts(con, "aguas profundas")] == ["Mirt"]


def test_camada_canonica_entra_no_indice(con):
    d = json.loads(json.dumps(CAMPANHA))
    d["entries"][0]["canon"] = {"resumo": "Segundo o livro, Mirt é um dos Lordes.", "fatos": [{"texto": "Foi mercenário."}]}
    campanha.sincronizar(con, d)
    tipos = [r["tipo"] for r in con.execute("SELECT tipo FROM campanha WHERE entrada_id = 'mir'")]
    assert tipos.count("canon") == 2


# ---- índice semântico

def test_vetorizar_e_buscar_por_significado(con, falso):
    campanha.sincronizar(con, CAMPANHA)
    modelo = config.obter("modelo_embeddings")
    feitos, total = vetores.contagem(con, modelo)
    assert feitos == 0 and total > 0
    assert vetores.vetorizar_pendentes(con, ollama.Cliente(), modelo) == total
    assert vetores.contagem(con, modelo) == (total, total)
    m = vetores.Matriz()
    m.atualizar(con, modelo)
    origem, ref, nota = m.buscar(ollama.Cliente().embeddings(["Quem governa Águas Profundas?"])[0], k=1)[0]
    texto = con.execute("SELECT texto FROM trechos WHERE id = ?", (ref,)).fetchone()[0] if origem == "livro" else ""
    assert origem == "livro" and ("Waterdeep" in texto or "Águas Profundas" in texto)
    # vetores ficam em float16
    blob = con.execute("SELECT vetor, dim FROM vetores LIMIT 1").fetchone()
    assert len(blob[0]) == blob[1] * 2


def test_reindexar_livro_apaga_vetores_antigos(con, falso):
    modelo = config.obter("modelo_embeddings")
    vetores.vetorizar_pendentes(con, ollama.Cliente(), modelo)
    lid = indice.livros(con)[0]["id"]
    indice.zerar_indexacao(con, lid)
    feitos, total = vetores.contagem(con, modelo)
    assert feitos == total          # os vetores do livro zerado saíram junto com os trechos
    assert vetores.modelos_em_uso(con) == [modelo]


# ---- busca híbrida

def test_rrf():
    fundido = busca.rrf([["a", "b", "c"], ["b", "c"], ["c"]])
    assert [k for k, _ in fundido] == ["c", "b", "a"]


def test_pergunta_em_portugues_acha_trecho_em_ingles(con, falso):
    vetores.vetorizar_pendentes(con, ollama.Cliente(), config.obter("modelo_embeddings"))
    en = next(lv for lv in indice.livros(con) if lv["idioma"] == "en")
    itens, aviso = busca.buscar(con, "quem são os senhores mascarados", ollama.Cliente(), livros_ids=[en["id"]])
    assert aviso == "" and itens
    assert itens[0]["origem"] == "livro" and "Masked Lords" in itens[0]["texto"]
    so_palavras, aviso2 = busca.buscar(con, "quem são os senhores mascarados", None, livros_ids=[en["id"]])
    assert so_palavras == [] and "só por palavras" in aviso2   # sem semântica, o inglês não aparece


def test_expansao_com_apelidos_e_fontes(con, falso):
    campanha.sincronizar(con, CAMPANHA)
    vetores.vetorizar_pendentes(con, ollama.Cliente(), config.obter("modelo_embeddings"))
    itens, _ = busca.buscar(con, "Mirt", ollama.Cliente(), expansoes=["Velho Lobo"], fontes=("campanha",))
    assert itens and all(i["origem"] == "campanha" for i in itens) and itens[0]["nome"] == "Mirt"
    assert busca.citacao(itens[0]).startswith("[Campanha: Mirt,")
    livros, _ = busca.buscar(con, "Waterdeep", ollama.Cliente(), fontes=("livros",), k=3)
    assert all(i["origem"] == "livro" for i in livros)
    assert busca.citacao(livros[0]).startswith(f"[{livros[0]['sigla']}, p. ")


def test_sem_ollama_busca_so_por_palavras(con):
    config.definir("ollama_endereco", "http://127.0.0.1:9")
    itens, aviso = busca.buscar(con, "Harpistas", ollama.Cliente())
    assert itens and "só por palavras" in aviso                 # índice semântico ainda vazio
    con.execute("INSERT INTO vetores VALUES ('livro', 1, ?, 2, ?)", (config.obter("modelo_embeddings"), bytes(4)))
    itens, aviso = busca.buscar(con, "Harpistas", ollama.Cliente())
    assert itens and "Ollama indisponível" in aviso              # com índice, mas sem Ollama


# ---- integração com o Ollama de verdade (opcional)

def _ollama_real():
    try:
        e = ollama.estado("http://localhost:11434")
        return e["ok"] and ollama.modelo_instalado(config.PADROES["modelo_embeddings"], e["modelos"])
    except Exception:
        return False


@pytest.mark.skipif(not _ollama_real(), reason="Ollama real (com o modelo de embeddings) não disponível")
def test_integracao_ollama_real_entre_idiomas(con):
    config.definir("ollama_endereco", "http://localhost:11434")
    cliente = ollama.Cliente()
    modelo = config.obter("modelo_embeddings")
    vetores.vetorizar_pendentes(con, cliente, modelo)
    en = next(lv for lv in indice.livros(con) if lv["idioma"] == "en")
    itens, aviso = busca.buscar(con, "Qual taverna tem um poço para a masmorra?", cliente,
                                livros_ids=[en["id"]], k=3)
    assert aviso == "" and any("Yawning Portal" in i["texto"] for i in itens)
