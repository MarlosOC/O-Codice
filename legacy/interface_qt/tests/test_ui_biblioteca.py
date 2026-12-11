"""Biblioteca na interface (sem janela): adicionar, indexar em segundo plano, leitor, backup."""
import json
import os
import time
import zipfile

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

import pytest  # noqa: E402

pymupdf = pytest.importorskip("pymupdf")

from PySide6.QtCore import QCoreApplication  # noqa: E402
from PySide6.QtWidgets import QMessageBox  # noqa: E402

import pdfs_exemplo as px  # noqa: E402
from codice import dados  # noqa: E402
from codice.biblioteca import armazem, backup, indice  # noqa: E402


@pytest.fixture(scope="module")
def qapp():
    from codice.app import criar_aplicacao
    return criar_aplicacao([])


def esperar(condicao, segundos=30):
    fim = time.time() + segundos
    while time.time() < fim:
        QCoreApplication.processEvents()
        if condicao():
            return True
        time.sleep(0.02)
    return False


@pytest.fixture
def janela(qapp, monkeypatch, tmp_path):
    dados.save_data({"title": "Teste", "entries": []})
    monkeypatch.setattr(QMessageBox, "question", lambda *a, **k: QMessageBox.StandardButton.Yes)
    monkeypatch.setattr(QMessageBox, "information", lambda *a, **k: None)
    from interface_qt.ui.janela import JanelaPrincipal
    j = JanelaPrincipal()
    yield j
    j.fila.encerrar()
    for leitor in list(j._leitores.values()):
        leitor.close()
    j.teia.ativar(False)
    j.biblioteca.con.close()
    j.deleteLater()


def adicionar_e_indexar(janela, *caminhos):
    aba = janela.biblioteca
    escolhas = []
    for c in caminhos:
        ex = armazem.examinar_pdf(c)
        escolhas.append((ex, ex["titulo"], ex["sigla"], ex["idioma"]))
    aba.registrar(escolhas)
    ids = [e[0]["hash"] for e in escolhas]
    assert esperar(lambda: all((indice.livro(aba.con, i) or {}).get("status") == "indexado" for i in ids)), \
        [indice.livro(aba.con, i) for i in ids]
    esperar(lambda: janela.fila.atual is None)
    return ids


def test_adicionar_indexar_e_mostrar(janela, tmp_path):
    lid, = adicionar_e_indexar(janela, px.livro_pt(str(tmp_path / "pt.pdf")))
    aba = janela.biblioteca
    card = aba.cards[lid]
    assert card.status.text() == "indexado" and card.acao.text() == "Reindexar"
    assert not card.barra.isVisibleTo(card)
    assert "1 livro" in aba.meta.text()
    # busca em todos os livros
    aba.busca.setText("aguas profundas")
    aba.buscar()
    assert "trecho(s)" in aba.meta.text() and "aguas profundas" in aba.meta.text()


def test_leitor_abre_na_pagina_com_destaque_e_busca(janela, tmp_path):
    lid, = adicionar_e_indexar(janela, px.livro_pt(str(tmp_path / "pt.pdf")))
    leitor = janela.abrir_leitor(lid, 5, destaque="Os Harpistas mantêm agentes discretos")
    assert leitor.pagina == 5 and leitor.destaques and leitor.destaques[0][0] == 5
    assert janela.abrir_leitor(lid, 2) is leitor                 # o mesmo livro reaproveita a janela
    assert leitor.pagina == 2 and not leitor.destaques
    leitor.campo_busca.setText("Bocejante")
    leitor.buscar()
    assert esperar(lambda: leitor.resultados)
    assert {p for p, _ in leitor.resultados} >= {1, 2}
    pagina_antes = leitor.pagina
    leitor.ir_resultado(+1)
    assert leitor.rotulo_busca.text().startswith("2 de")
    leitor.definir_zoom(2.0)
    assert leitor.zoom == 2.0 and not leitor.ajustar_largura
    assert pagina_antes >= 1


def test_trecho_que_cruza_paginas_abre_onde_esta_o_destaque(janela, tmp_path):
    lid, = adicionar_e_indexar(janela, px.livro_pt(str(tmp_path / "pt.pdf")))
    leitor = janela.abrir_leitor(lid, 1, destaque="(página 4, parágrafo 2)", ate_pagina=5)
    assert leitor.pagina == 4


def test_pausar_continuar_e_remover(janela, tmp_path):
    aba = janela.biblioteca
    lid, = adicionar_e_indexar(janela, px.livro_en(str(tmp_path / "en.pdf")))
    lv = indice.livro(aba.con, lid)
    caminho = armazem.caminho_pdf(lv)
    aba.reindexar(lv)
    assert esperar(lambda: indice.livro(aba.con, lid)["status"] == "indexado")
    esperar(lambda: janela.fila.atual is None)
    janela.abrir_leitor(lid)
    aba.remover(indice.livro(aba.con, lid))
    assert esperar(lambda: indice.livro(aba.con, lid) is None)
    assert not os.path.exists(caminho) and lid not in janela._leitores


def test_encerrar_deixa_o_livro_pendente_para_retomar(qapp, tmp_path):
    from codice.ui.fila_indexacao import FilaIndexacao
    con = indice.conectar()
    ex = armazem.examinar_pdf(px.livro_pt(str(tmp_path / "pt.pdf"), paginas=40))
    lid = armazem.adicionar(con, ex, "Grande", "GR", "pt")
    fila = FilaIndexacao()
    fila.enfileirar(lid)
    assert esperar(lambda: fila.ultimo_progresso.get(lid))      # começou
    fila.encerrar()
    assert indice.livro(con, lid)["status"] in ("pendente", "indexado")
    if indice.livro(con, lid)["status"] == "pendente":
        fila2 = FilaIndexacao()
        fila2.retomar_pendentes()
        assert esperar(lambda: indice.livro(con, lid)["status"] == "indexado")
        esperar(lambda: fila2.atual is None)
    con.close()


def test_backup_zip_com_livros(tmp_path):
    con = indice.conectar()
    ex = armazem.examinar_pdf(px.livro_en(str(tmp_path / "en.pdf")))
    lid = armazem.adicionar(con, ex, "City", "CST", "en")
    con.close()
    data = {"title": "Campanha", "entries": [{"id": "x", "name": "Alguém", "category": "personagem"}]}
    destino = tmp_path / "backup.zip"
    assert backup.exportar_zip(data, str(destino)) == 1
    with zipfile.ZipFile(destino) as z:
        nomes = set(z.namelist())
        assert {"codice_dados.json", "biblioteca/livros.json", f"biblioteca/livros/{lid}.pdf"} <= nomes
        assert json.loads(z.read("codice_dados.json")) == data
        assert json.loads(z.read("biblioteca/livros.json"))[0]["sigla"] == "CST"
        assert not any("indice" in n for n in nomes)                  # o índice fica de fora
    assert backup.exportar_zip(data, str(tmp_path / "cancelado.zip"), cancelar=lambda: True) is None
    assert not (tmp_path / "cancelado.zip").exists()


def test_biblioteca_fora_do_historico_de_versoes(janela, tmp_path):
    adicionar_e_indexar(janela, px.livro_en(str(tmp_path / "en.pdf")))
    janela.codice.salvar()
    janela.codice.salvar()
    for caminho, _ in dados.list_versions():
        assert "biblioteca" not in json.dumps(dados.load_version(caminho))
    assert os.path.isdir(os.path.join(dados.data_dir(), "biblioteca", "livros"))
