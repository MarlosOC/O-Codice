"""7D na interface: aba Oráculo com Ollama simulado e PDFs de exemplo."""
import os
import time

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

import pytest  # noqa: E402

pytest.importorskip("pymupdf")

from PySide6.QtCore import QCoreApplication  # noqa: E402

import pdfs_exemplo as px  # noqa: E402
from codice import config, dados  # noqa: E402
from codice.biblioteca import armazem, indexador, indice  # noqa: E402
from codice.oraculo import campanha  # noqa: E402
from ollama_falso import OllamaFalso  # noqa: E402


@pytest.fixture(scope="module")
def qapp():
    from codice.app import criar_aplicacao
    return criar_aplicacao([])


def esperar(cond, s=30):
    fim = time.time() + s
    while time.time() < fim:
        QCoreApplication.processEvents()
        if cond():
            return True
        time.sleep(0.02)
    return False


def resposta_falsa(corpo):
    ultimo = corpo["messages"][-1]["content"]
    rotulos = [r for r in ("C1", "L1", "L2") if f"[{r}]" in ultimo]
    return ("Na sua campanha, Águas Profundas tem um rei [C1]. Segundo o livro, os Lordes Mascarados "
            "governam [L1]. Também há isto [L99].") if rotulos else "Não encontrei essa informação."


@pytest.fixture
def ambiente(qapp, tmp_path):
    falso = OllamaFalso()
    falso.resposta_chat = resposta_falsa
    config.definir("ollama_endereco", falso.endereco)
    dados.save_data({"title": "T", "entries": [
        {"id": "w", "name": "Águas Profundas", "category": "local", "aliases": ["Waterdeep"],
         "summary": "Na nossa campanha, a cidade é governada por um rei.", "tags": [], "related": [], "log": []}]})
    con = indice.conectar()
    ex = armazem.examinar_pdf(px.livro_en(str(tmp_path / "city.pdf")))
    lid = armazem.adicionar(con, ex, "City", "CST", "en")
    indexador.indexar_livro(con, lid, estado_ocr={"disponivel": False, "tessdata": None, "idiomas": []})
    campanha.sincronizar(con, dados.load_data())
    con.close()
    from interface_qt.ui.janela import JanelaPrincipal
    j = JanelaPrincipal()
    yield j, falso, lid
    j.semantico.encerrar()
    j.fila.encerrar()
    for leitor in list(j._leitores.values()):
        leitor.close()
    j.biblioteca.con.close()
    j.deleteLater()
    falso.fechar()


def perguntar(aba, texto):
    from interface_qt.ui.oraculo import Resposta
    antes = len(aba.findChildren(Resposta))
    aba.campo.setPlainText(texto)
    aba.perguntar()
    assert esperar(lambda: aba.tarefa is None and len(aba.findChildren(Resposta)) > antes)
    return [r for r in aba.findChildren(Resposta) if r.isVisibleTo(aba) or True][-1]


def test_pergunta_com_citacoes_clicaveis(ambiente):
    janela, falso, lid = ambiente
    aba = janela.oraculo
    r = perguntar(aba, "Quem governa Águas Profundas?")
    html = r.corpo_resposta.text()
    assert 'href="entrada:w"' in html and f'href="livro:{lid}:' in html
    assert "[Campanha: Águas Profundas, resumo]" in html and "[CST, p. " in html
    assert "L99" not in html and "L99" in r.aviso.text()                    # citação inventada some
    assert r.botao_trechos.isVisibleTo(r) and not r.caixa_trechos.isVisibleTo(r)
    r.botao_trechos.setChecked(True)
    assert r.caixa_trechos.isVisibleTo(r) and r.botao_trechos.text().startswith("▾ trechos usados")
    # a expansão com o apelido "Waterdeep" levou os trechos do livro em inglês
    _, corpo = [p for p in falso.pedidos if p[0] == "/api/chat"][-1]
    assert "Waterdeep" in corpo["messages"][-1]["content"] and "[C1]" in corpo["messages"][-1]["content"]
    # links
    r.corpo_resposta.linkActivated.emit(f"livro:{lid}:1")
    assert lid in janela._leitores
    abertas = []
    janela.abrir_ficha = lambda e: abertas.append(e["id"])
    r.corpo_resposta.linkActivated.emit("entrada:w")
    assert abertas == ["w"]


def test_historico_filtro_e_limpar(ambiente):
    janela, falso, lid = ambiente
    aba = janela.oraculo
    perguntar(aba, "Quem governa Águas Profundas?")
    aba.fontes.setCurrentIndex(aba.fontes.findData("campanha"))
    assert not aba.botao_livros.isEnabled()
    perguntar(aba, "E o rei, quem é?")
    _, corpo = [p for p in falso.pedidos if p[0] == "/api/chat"][-1]
    msgs = corpo["messages"]
    assert msgs[1]["content"] == "Quem governa Águas Profundas?" and msgs[2]["role"] == "assistant"
    assert "[L" not in msgs[-1]["content"]                                   # só campanha
    assert len(aba.historico) == 2
    aba._definir_livros({"outro"})
    assert aba.botao_livros.text() == "Livros: 1 escolhido(s)"
    aba.limpar()
    assert aba.historico == [] and aba.vazio.isVisibleTo(aba)


def test_sem_trechos_diz_que_nao_encontrou(ambiente):
    janela, falso, lid = ambiente
    r = perguntar(janela.oraculo, "xyzzy plugh")
    assert "Não encontrei nada" in r.corpo_resposta.text()
    assert not [p for p in falso.pedidos if p[0] == "/api/chat"]             # nem chama o modelo


def test_parar_no_meio(ambiente):
    janela, falso, lid = ambiente
    falso.resposta_chat = lambda corpo: "Na sua campanha [C1]. " * 400
    aba = janela.oraculo
    aba.campo.setPlainText("Quem governa Águas Profundas?")
    aba.perguntar()
    assert esperar(lambda: aba.findChildren(type(aba).__mro__[0]) is not None and aba.tarefa is not None)
    from interface_qt.ui.oraculo import Resposta
    assert esperar(lambda: any(r.texto for r in aba.findChildren(Resposta)))
    aba.parar()
    assert esperar(lambda: aba.tarefa is None)
    r = aba.findChildren(Resposta)[-1]
    assert "interrompida" in r.aviso.text()


def test_sem_ollama(qapp):
    dados.save_data({"title": "T", "entries": []})
    from interface_qt.ui.janela import JanelaPrincipal
    j = JanelaPrincipal()
    r = perguntar(j.oraculo, "Quem governa?")
    assert "precisa do Ollama" in r.corpo_resposta.text() and "ollama.com/download" in r.corpo_resposta.text()
    j.semantico.encerrar()
    j.fila.encerrar()
    j.biblioteca.con.close()
