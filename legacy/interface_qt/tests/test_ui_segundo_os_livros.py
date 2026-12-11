"""7C na interface, com Ollama simulado e PDFs de exemplo."""
import json
import os
import time

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

import pytest  # noqa: E402

pytest.importorskip("pymupdf")

from PySide6.QtCore import QCoreApplication  # noqa: E402
from PySide6.QtWidgets import QLabel, QMessageBox  # noqa: E402

import pdfs_exemplo as px  # noqa: E402
from codice import config, dados  # noqa: E402
from codice.biblioteca import armazem, indexador, indice  # noqa: E402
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
    props = (corpo.get("format") or {}).get("properties", {})
    if "candidatos" in props:
        return json.dumps({"candidatos": ["Deep Waters", "Waterdeep"]})
    return json.dumps({
        "insuficiente": False,
        "resumo": "Águas Profundas é a maior cidade da Costa da Espada, governada em segredo.",
        "fontes_resumo": ["T1"],
        "fatos": [{"texto": "Os governantes usam máscaras.", "fontes": ["T1"]},
                  {"texto": "Fato inventado.", "fontes": ["T99"]}],
        "tags": ["cidade"], "apelidos": ["Cidade do Esplendor"],
        "lacos": [{"nome": "Portal Bocejante", "categoria": "local", "tipo": "localizado", "fonte": "T1"}],
    })


@pytest.fixture
def ambiente(qapp, monkeypatch, tmp_path):
    falso = OllamaFalso()
    falso.resposta_chat = resposta_falsa
    config.definir("ollama_endereco", falso.endereco)
    con = indice.conectar()
    ex = armazem.examinar_pdf(px.livro_en(str(tmp_path / "city.pdf")))
    lid = armazem.adicionar(con, ex, "City of Splendors", "CST", "en")
    indexador.indexar_livro(con, lid, estado_ocr={"disponivel": False, "tessdata": None, "idiomas": []})
    con.close()
    dados.save_data({"title": "T", "entries": [
        {"id": "w", "name": "Águas Profundas", "category": "local", "summary": "Nossa cidade base.",
         "tags": [], "related": [], "log": [{"session": "Sessão 1", "text": "Chegamos de barco."}]}]})
    monkeypatch.setattr(QMessageBox, "information", lambda *a, **k: None)
    monkeypatch.setattr(QMessageBox, "question", lambda *a, **k: QMessageBox.StandardButton.Yes)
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


def test_fluxo_completo(ambiente):
    janela, falso, lid = ambiente
    from interface_qt.ui.segundo_os_livros import BuscarNosLivros
    entrada = janela.codice.entrada("w")
    versoes_antes = len(dados.list_versions())
    dlg = BuscarNosLivros(janela, entrada)

    # 1. o nome não aparece no livro em inglês: candidatos do modelo conferidos nos livros
    assert esperar(lambda: dlg.caixa_nome.count() > 0)
    textos = [w.text() for w in dlg.findChildren(QLabel)]
    assert "Deep Waters — não aparece nos livros" in textos
    assert any(t.startswith("Waterdeep — ") and "trecho" in t for t in textos)
    assert dlg.campo_nome.text() == "Waterdeep"                 # o que aparece nos livros vem escolhido
    dlg._usar_nome(dlg.campo_nome.text(), aprovar=True)
    assert janela.codice.entrada("w")["aliases"] == ["Waterdeep"]

    # 2. trechos recuperados, com caixas de seleção
    assert esperar(lambda: dlg.itens and dlg.tarefa is None)
    assert all(i["origem"] == "livro" for i in dlg.itens) and len(dlg.marcas) == len(dlg.itens)
    if len(dlg.marcas) > 1:
        dlg.marcas[-1].setChecked(False)            # descarta um trecho irrelevante

    # 3. geração com saída estruturada
    dlg.gerar()
    assert esperar(lambda: dlg.resultado is not None and dlg.tarefa is None)
    rota, corpo = [p for p in falso.pedidos if p[0] == "/api/chat"][-1]
    assert corpo["format"]["required"] and corpo["options"]["temperature"] <= 0.3
    assert len(corpo["messages"][1]["content"].split("[T")) - 1 == sum(m.isChecked() for m in dlg.marcas)
    assert [f["texto"] for f in dlg.resultado["fatos"]] == ["Os governantes usam máscaras."]   # T99 caiu

    # 4. revisão e aprovação item a item
    assert dlg.pilha.currentIndex() == 1
    dlg.marcas_rev["tags"][0].setChecked(False)
    dlg.aprovar()
    e = janela.codice.entrada("w")
    assert e["summary"] == "Nossa cidade base." and e["log"][0]["text"] == "Chegamos de barco."
    assert e["canon"]["resumo"].startswith("Águas Profundas é a maior") and len(e["canon"]["fatos"]) == 1
    assert e["canon"]["fatos"][0]["fontes"][0]["sigla"] == "CST"
    assert e["aliases"] == ["Waterdeep", "Cidade do Esplendor"] and e["tags"] == []
    salvo = json.load(open(dados.data_file(), encoding="utf-8"))
    assert salvo["sugestoes_livros"][0]["nome"] == "Portal Bocejante"
    assert len(dados.list_versions()) > versoes_antes                        # passou pelo histórico

    # 5. o laço espera em "Laços sugeridos", com origem livros
    from interface_qt.ui.sugestoes import CardSugestao, Sugestoes
    sug = Sugestoes(janela)
    card = next(c for c in sug.findChildren(CardSugestao) if c.sugestao["origin"] == "livros")
    assert card.b is None and card.tipo == "localizado"
    card._aprovar()
    e = janela.codice.entrada("w")
    assert {"name": "Portal Bocejante", "category": "local", "type": "localizado"} in e["related"]
    assert janela.codice.data["sugestoes_livros"] == []
    sug.done(0)

    # 6. a ficha mostra "Segundo os livros", com citação clicável
    from interface_qt.ui.ficha import Ficha
    from codice.ui.widgets import Chip
    ficha = Ficha(janela, e)
    textos = [l.text() for l in ficha.findChildren(QLabel)]
    assert "Segundo os livros" in textos and any(t.startswith("resumido por qwen3.5:9b") for t in textos)
    citacao = next(c for c in ficha.findChildren(Chip) if c.objectName() == "citacao")
    assert citacao.text().startswith("CST, p. ")
    citacao.clicado.emit()
    assert lid in janela._leitores
    ficha.close()


def test_sem_livros_indexados_avisa(qapp, monkeypatch):
    dados.save_data({"title": "T", "entries": [{"id": "x", "name": "X", "category": "local"}]})
    from interface_qt.ui.janela import JanelaPrincipal
    from interface_qt.ui.segundo_os_livros import BuscarNosLivros
    j = JanelaPrincipal()
    dlg = BuscarNosLivros(j, j.codice.entrada("x"))
    assert "Ainda não há livros indexados" in dlg.estado.text() and not dlg.botao_gerar.isEnabled()
    dlg.done(0)
    j.semantico.encerrar()
    j.fila.encerrar()
    j.biblioteca.con.close()


def test_resposta_invalida_nao_trava(ambiente):
    janela, falso, lid = ambiente
    from interface_qt.ui.segundo_os_livros import BuscarNosLivros
    janela.codice.entrada("w")["aliases"] = ["Waterdeep"]       # pula a pergunta do nome
    dlg = BuscarNosLivros(janela, janela.codice.entrada("w"))
    assert esperar(lambda: dlg.itens and dlg.tarefa is None)
    falso.resposta_chat = lambda corpo: "desculpe, não consigo {"
    dlg.gerar()
    assert esperar(lambda: dlg.tarefa is None and "não deu para ler" in dlg.estado.text())
    assert dlg.pilha.currentIndex() == 0 and dlg.botao_gerar.isEnabled()
    dlg.done(0)
