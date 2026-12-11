"""7B na interface: serviço semântico em segundo plano e Configurar Oráculo (Ollama simulado)."""
import os
import time

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

import pytest  # noqa: E402

pytest.importorskip("pymupdf")

from PySide6.QtCore import QCoreApplication  # noqa: E402
from PySide6.QtWidgets import QMessageBox  # noqa: E402

from codice import config, dados  # noqa: E402
from codice.biblioteca import indice  # noqa: E402
from codice.oraculo import vetores  # noqa: E402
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


@pytest.fixture
def falso():
    f = OllamaFalso()
    config.definir("ollama_endereco", f.endereco)
    yield f
    f.fechar()


@pytest.fixture
def janela(qapp, monkeypatch):
    dados.save_data({"title": "T", "entries": [
        {"id": "mir", "name": "Mirt", "category": "personagem", "summary": "Lorde mascarado de Águas Profundas.",
         "tags": [], "related": [], "log": [{"session": "Sessão 1", "text": "Pagou a fiança do grupo."}]}]})
    monkeypatch.setattr(QMessageBox, "question", lambda *a, **k: QMessageBox.StandardButton.Yes)
    from interface_qt.ui.janela import JanelaPrincipal
    j = JanelaPrincipal()
    yield j
    j.semantico.encerrar()
    j.fila.encerrar()
    j.biblioteca.con.close()
    j.deleteLater()


def test_servico_indexa_campanha_e_gera_embeddings(janela, falso):
    janela.semantico.agora()
    con = indice.conectar()
    modelo = config.obter("modelo_embeddings")
    assert esperar(lambda: vetores.contagem(con, modelo) == (2, 2) and janela.semantico.tarefa is None)
    assert "em dia: 2 de 2" in janela.biblioteca.estado_semantico.text()
    # uma mudança nos dados chega ao índice sozinha (com o atraso que junta mudanças seguidas)
    janela.codice.entrada("mir")["summary"] = "Agora governa Águas Profundas com mão de ferro."
    janela.codice.salvar()
    assert esperar(lambda: con.execute("SELECT COUNT(*) FROM campanha WHERE texto LIKE '%mão de ferro%'").fetchone()[0]
                   == 1 and vetores.contagem(con, modelo)[0] == 2, s=15)
    con.close()


def test_sem_ollama_o_estado_avisa(janela):
    janela.semantico.agora()
    assert esperar(lambda: janela.semantico.tarefa is None and janela.semantico.ultimo_estado.startswith("Índice semântico parado"))
    con = indice.conectar()
    assert con.execute("SELECT COUNT(*) FROM campanha").fetchone()[0] == 2   # as palavras foram indexadas mesmo assim
    con.close()


def test_configurar_oraculo(janela, falso):
    from interface_qt.ui.config_oraculo import ConfigurarOraculo
    dlg = ConfigurarOraculo(janela)
    assert "0.0-falso" in dlg.estado.text() and dlg.conversa.findText("qwen3.5:9b") >= 0
    falso.modelos = [m for m in falso.modelos if m["name"] != "qwen3.5:9b"]
    dlg.testar()
    assert "Ainda não instalado(s): qwen3.5:9b" in dlg.estado.text()
    dlg.baixar_recomendados()
    assert esperar(lambda: dlg._download is None)
    assert dlg.status_download.text() == "Modelos baixados." and "/api/pull" in [p for p, _ in falso.pedidos]
    dlg.contexto.setValue(8192)
    dlg.salvar()
    assert config.obter("contexto_tokens") == 8192


def test_trocar_modelo_de_embeddings_reindexa(janela, falso):
    janela.semantico.agora()
    con = indice.conectar()
    assert esperar(lambda: vetores.contagem(con, "qwen3-embedding:0.6b")[0] == 2 and janela.semantico.tarefa is None)
    from interface_qt.ui.config_oraculo import ConfigurarOraculo
    dlg = ConfigurarOraculo(janela)
    dlg.embeddings.setEditText("bge-m3")
    falso.modelos.append({"name": "bge-m3", "model": "bge-m3", "size": 1, "details": {}})
    dlg.salvar()                                   # avisa (question -> Sim) e reindexa
    assert config.obter("modelo_embeddings") == "bge-m3"
    assert esperar(lambda: vetores.modelos_em_uso(con) == ["bge-m3"] and vetores.contagem(con, "bge-m3")[0] == 2)
    con.close()


def test_endereco_remoto_e_recusado(janela, monkeypatch):
    from interface_qt.ui.config_oraculo import ConfigurarOraculo
    avisos = []
    dlg = ConfigurarOraculo(janela)
    dlg.endereco.setText("http://servidor-remoto.com:11434")
    monkeypatch.setattr(QMessageBox, "warning", lambda *a, **k: avisos.append(a[2]))
    dlg.salvar()
    assert avisos and "localhost" in avisos[0]
    assert config.obter("ollama_endereco") != "http://servidor-remoto.com:11434"
