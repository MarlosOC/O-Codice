"""Fluxos da interface Qt, rodando sem janela (QT_QPA_PLATFORM=offscreen)."""
import json
import os

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

import pytest  # noqa: E402
from PySide6.QtWidgets import QMessageBox  # noqa: E402

from codice import dados  # noqa: E402

from test_dados import JSON_ANTIGO  # noqa: E402


@pytest.fixture(scope="session")
def qapp():
    from codice.app import criar_aplicacao
    return criar_aplicacao([])


@pytest.fixture
def janela(qapp, monkeypatch):
    with open(dados.data_file(), "w", encoding="utf-8") as f:
        json.dump(JSON_ANTIGO, f, ensure_ascii=False)
    monkeypatch.setattr(QMessageBox, "question", lambda *a, **k: QMessageBox.StandardButton.Yes)
    monkeypatch.setattr(QMessageBox, "information", lambda *a, **k: None)
    from interface_qt.ui.janela import JanelaPrincipal
    j = JanelaPrincipal()
    yield j
    j.teia.ativar(False)
    j.deleteLater()


def processar_exclusoes():
    """Apaga de fato os widgets marcados com deleteLater (sem laço de eventos nos testes)."""
    from PySide6.QtCore import QCoreApplication, QEvent
    QCoreApplication.sendPostedEvents(None, QEvent.Type.DeferredDelete.value)


def salvo():
    with open(dados.data_file(), encoding="utf-8") as f:
        return json.load(f)


def visiveis(j):
    return [c.entrada["name"] for c in j.tomo.cards if not c.isHidden()]


def test_abre_json_antigo_sem_conversao(janela):
    assert janela.windowTitle() == "Crônicas de Valdoria"
    assert visiveis(janela) == ["Aldric", "Fortaleza de Ébano"]
    assert salvo() == JSON_ANTIGO  # abrir não reescreve nada


def test_filtro_e_busca(janela):
    janela.definir_filtro("local")
    assert visiveis(janela) == ["Fortaleza de Ébano"]
    assert janela.tomo.titulo.text() == "Locais"
    janela.definir_filtro("todos")
    janela.barra.busca.setText("taverna")
    assert visiveis(janela) == ["Aldric"]
    janela.barra.busca.setText("nada disso")
    assert visiveis(janela) == [] and not janela.tomo.vazio.isHidden()


def test_nova_entrada_com_lacos(janela):
    from interface_qt.ui.editor import Editor
    ed = Editor(janela, None)
    ed.nome.setText("Brina")
    ed.apelidos.setText("A Ruiva, a ruiva, Lâmina")
    ed.registro.setPlainText("Entrou para a guarda.")
    ed.sessao.setText("Sessão 3")
    l1 = ed.adicionar_linha()
    l1.tipo.setCurrentIndex(l1.tipo.findData("aliado"))
    l1.alvo.setEditText("Aldric · Personagens")
    l2 = ed.adicionar_linha()
    l2.tipo.setCurrentIndex(l2.tipo.findData("reside"))
    l2.alvo.setEditText("fortaleza de ébano")           # nome digitado, sem categoria
    l3 = ed.adicionar_linha()
    l3.alvo.setEditText("Dorn")                          # não cadastrado
    assert l3.categoria.isVisibleTo(ed) and not l1.categoria.isVisibleTo(ed)
    l3.categoria.setCurrentIndex(l3.categoria.findData("faccao"))
    ed.adicionar_linha()                                  # linha vazia é ignorada
    ed._salvar()

    brina = next(e for e in salvo()["entries"] if e["name"] == "Brina")
    assert brina["aliases"] == ["A Ruiva", "Lâmina"]
    assert brina["related"] == [
        {"name": "Aldric", "category": "personagem", "type": "aliado"},
        {"name": "Fortaleza de Ébano", "category": "local", "type": "reside"},
        {"name": "Dorn", "category": "faccao", "type": "ligado"},
    ]
    assert brina["log"] == [{"session": "Sessão 3", "text": "Entrou para a guarda."}]
    assert len(dados.list_versions()) == 1               # passou pelo histórico de versões
    assert "Brina" in visiveis(janela)


def test_editar_preserva_lacos_e_mostra_inversos(janela):
    from interface_qt.ui.editor import Editor
    forte = janela.codice.entrada("a2")
    ed = Editor(janela, forte)
    from PySide6.QtWidgets import QLabel
    assert "ligado a: Aldric" in [l.text() for l in ed.findChildren(QLabel)]
    ed._salvar()
    aldric = janela.codice.entrada("a1")
    ed = Editor(janela, aldric)
    assert [ln.valor() for ln in ed.linhas] == [{"name": "Fortaleza de Ébano", "category": "local", "type": "ligado"}]
    ed.linhas[0].tipo.setCurrentIndex(ed.linhas[0].tipo.findData("governa"))
    ed._salvar()
    assert salvo()["entries"][0]["related"] == [{"name": "Fortaleza de Ébano", "category": "local", "type": "governa"}]


def test_importacao(janela):
    from interface_qt.ui.importacao import Importacao
    imp = Importacao(janela)
    imp.caixa.setPlainText("{oops")
    imp._importar()
    assert "JSON inválido" in imp.resultado.text()
    imp.caixa.setPlainText(json.dumps([{"category": "item", "name": "Coroa", "aliases": ["Cinzas"],
                                        "related": [{"name": "Aldric", "category": "personagem", "type": "possui"}]}]))
    imp._importar()
    assert imp.resultado.text() == "1 criada(s), 0 atualizada(s)."
    assert "Coroa" in visiveis(janela)
    assert next(e for e in salvo()["entries"] if e["name"] == "Coroa")["aliases"] == ["Cinzas"]


def test_sugestoes_aprovar_invertido_e_recusar(janela):
    from interface_qt.ui.sugestoes import CardSugestao, Sugestoes
    c = janela.codice
    c.data["entries"].append({"id": "a3", "category": "personagem", "name": "Brina", "summary": "Irmã de Aldric.",
                              "tags": [], "related": [], "log": []})
    c.data["entries"].append({"id": "a4", "category": "lore", "name": "Lenda", "summary": "Fala de Brina.",
                              "tags": [], "related": [], "log": []})
    c.salvar()
    assert janela.barra.botao_sugestoes.text().endswith("(2)")
    jan = Sugestoes(janela)
    cards = jan.findChildren(CardSugestao)
    card = next(k for k in cards if {k.a, k.b} == {"a3", "a1"})
    assert (card.a, card.b) == ("a3", "a1")               # quem mencionou fica à esquerda
    card._inverter()
    card.combo.setCurrentIndex(card.combo.findData("familia"))
    card._aprovar()
    assert c.entrada("a1")["related"][-1] == {"name": "Brina", "category": "personagem", "type": "familia"}
    assert janela.barra.botao_sugestoes.text().endswith("(1)")

    processar_exclusoes()
    card = jan.findChildren(CardSugestao)[0]
    assert {card.a, card.b} == {"a4", "a3"}
    card._recusar()
    assert salvo()["dismissed_suggestions"] == [["a3", "a4"]]
    assert janela.barra.botao_sugestoes.text().endswith("(0)")
    jan.done(0)


def test_restaurar_versao_e_excluir(janela):
    from interface_qt.ui.versoes import Versoes
    janela.excluir_entrada(janela.codice.entrada("a2"))
    assert visiveis(janela) == ["Aldric"]
    caminho = dados.list_versions()[0][0]
    Versoes(janela)._restaurar(caminho, "agora")
    assert visiveis(janela) == ["Aldric", "Fortaleza de Ébano"]
    assert len(dados.list_versions()) == 2                # o estado sem a Fortaleza também ficou guardado


def test_renomear(janela, monkeypatch):
    from PySide6.QtWidgets import QInputDialog
    monkeypatch.setattr(QInputDialog, "getText", lambda *a, **k: ("Novo Nome", True))
    janela.renomear_codice()
    assert janela.windowTitle() == "Novo Nome" and salvo()["title"] == "Novo Nome"


def test_teia_e_painel(janela):
    janela.abas.setCurrentWidget(janela.teia)
    teia = janela.teia
    assert teia.grafo.ids == ["a1", "a2"] and teia.grafo.pares == [("a1", "a2")]
    teia.vista.selecionar("a1")
    from PySide6.QtWidgets import QLabel
    textos = [l.text() for l in teia.painel.findChildren(QLabel)]
    assert "Aldric" in textos and "1 laço" in textos
    teia.vista.selecionar(None)
    assert "teia do destino" in [l.text() for l in teia.painel.findChildren(QLabel)]
    janela.abas.setCurrentWidget(janela.tomo)
    assert not teia.vista._timer.isActive()


def test_ficha_lacos_dois_lados(janela):
    from interface_qt.ui.ficha import Ficha
    from codice.ui.widgets import Chip
    f = Ficha(janela, janela.codice.entrada("a2"))
    assert [c.text() for c in f.findChildren(Chip)] == ["Aldric"]
    f.close()


def test_editor_de_pj(janela, monkeypatch):
    from PySide6.QtWidgets import QInputDialog
    from interface_qt.ui.editor import Editor
    c = janela.codice
    c.data["entries"].append({"id": "f1", "category": "faccao", "name": "Harpistas", "summary": "",
                              "tags": [], "related": [], "log": [{"session": "Sessão 7", "text": "x"}]})
    ed = Editor(janela, None)
    assert ed.secao_pj.isHidden()                                   # só aparece para PJ
    ed.categoria.setCurrentIndex(ed.categoria.findData("jogador"))
    assert not ed.secao_pj.isHidden()
    ed.nome.setText("Thorin")
    s = ed.secao_pj
    assert s.raca.findText("Anão") >= 0 and s.classe.findText("Ranger") >= 0   # sugestões de D&D 3.5
    s.raca.setEditText("Anão")
    s.classe.setEditText("Guerreiro")
    s.nascimento.setEditText("Fortaleza de Ébano")                   # local cadastrado
    s.historia.setPlainText("Criado nas forjas.")
    f1 = s.adicionar()
    f1.campo_alvo.alvo.setEditText("harpistas")
    f1.desde.setText("Sessão 2")
    f2 = s.adicionar()
    f2.campo_alvo.alvo.setEditText("Zhentarim")                     # não cadastrada: categoria padrão facção
    assert f2.campo_alvo.categoria.currentData() == "faccao"
    f2.desde.setText("Sessão 3")
    monkeypatch.setattr(QInputDialog, "getText", lambda *a, **k: (k.get("text", "") or "?", True))
    f2._encerrar()                                                   # sugere a sessão mais recente
    assert f2.ate.text() == "Sessão 7"
    s.adicionar()                                                    # filiação vazia é ignorada
    ed._salvar()

    thorin = next(e for e in salvo()["entries"] if e["name"] == "Thorin")
    assert thorin["pj"] == {
        "raca": "Anão", "classe": "Guerreiro", "nascimento": "Fortaleza de Ébano", "historia": "Criado nas forjas.",
        "filiacoes": [
            {"name": "Harpistas", "category": "faccao", "desde": "Sessão 2", "ate": "", "nota": ""},
            {"name": "Zhentarim", "category": "faccao", "desde": "Sessão 3", "ate": "Sessão 7", "nota": ""},
        ]}
    assert thorin["related"] == []                                   # laços derivados não vão para "related"

    # trocar a categoria não apaga o "pj" que já existia
    ed = Editor(janela, c.entrada(thorin["id"]))
    assert ed.secao_pj.raca.currentText() == "Anão" and len(ed.secao_pj.filiacoes) == 2
    ed.categoria.setCurrentIndex(ed.categoria.findData("personagem"))
    ed._salvar()
    assert next(e for e in salvo()["entries"] if e["name"] == "Thorin")["pj"]["raca"] == "Anão"


def test_ficha_de_pj(janela):
    from PySide6.QtWidgets import QLabel
    from interface_qt.ui.ficha import Ficha
    from codice.ui.widgets import Chip
    c = janela.codice
    c.data["entries"].append({
        "id": "p1", "category": "jogador", "name": "Thorin", "summary": "", "tags": [], "related": [], "log": [],
        "pj": {"raca": "Anão", "classe": "Guerreiro", "nascimento": "Fortaleza de Ébano", "historia": "Forjas.",
               "filiacoes": [{"name": "Zhentarim", "category": "faccao", "desde": "Sessão 3", "ate": "Sessão 9"}]}})
    c.salvar()
    f = Ficha(janela, c.entrada("p1"))
    textos = [l.text() for l in f.findChildren(QLabel)]
    for esperado in ("folha de personagem", "Anão", "Guerreiro", "natural de", "ex-membro de", "(sessões 3 a 9)", "Forjas."):
        assert esperado in textos, esperado
    assert [ch.text() for ch in f.findChildren(Chip)] == ["Fortaleza de Ébano", "Zhentarim (não registrado)"]
    assert "laços" not in textos                                    # derivados do PJ ficam só na folha
    f.close()
    forte = Ficha(janela, c.entrada("a2"))
    assert "terra natal de" in [l.text() for l in forte.findChildren(QLabel)]
    forte.close()
    janela.abas.setCurrentWidget(janela.teia)
    assert ("a2", "p1") in janela.teia.grafo.pares and janela.teia.grafo.escala[janela.teia.grafo.indice["p1"]] == 1.4
    janela.abas.setCurrentWidget(janela.tomo)


def test_tipos_no_editor_e_legenda_da_teia(janela):
    from PySide6.QtWidgets import QLabel
    from codice.modelo import RELATION_GROUPS, RELATION_TYPES
    from interface_qt.ui.editor import combo_tipos
    cb = combo_tipos()
    assert [cb.itemText(i) for i in range(cb.count())] == [t["label"] for t in RELATION_TYPES]
    assert cb.findText("natural de") >= 0 and cb.currentText() == "ligado a"
    textos = [l.text() for l in janela.teia.painel.findChildren(QLabel)]
    assert all(g["label"] in textos for g in RELATION_GROUPS)
    assert "Personagens de Jogadores" in textos


def test_editar_pelo_card_do_tomo_altera_a_entrada_de_verdade(janela, monkeypatch):
    """Regressão: Signal(dict) entregava uma CÓPIA da entrada; a edição ia para a cópia
    e o salvamento gravava o arquivo sem mudança nenhuma."""
    from interface_qt.ui.editor import Editor
    from interface_qt.ui.ficha import Ficha
    abertas = {}
    monkeypatch.setattr(Ficha, "show", lambda self: abertas.setdefault("ficha", self))
    monkeypatch.setattr(Editor, "exec", lambda self: abertas.setdefault("editor", self))

    card = next(c for c in janela.tomo.cards if c.entrada["name"] == "Aldric")
    card.clicado.emit()                                    # clique no card do Tomo
    ficha = abertas["ficha"]
    assert ficha.entrada is janela.codice.entrada("a1")    # a mesma entrada, não uma cópia
    ficha._editar()                                        # botão Editar da ficha
    ed = abertas["editor"]
    ed.nome.setText("Aldric, o Rei")
    ed.categoria.setCurrentIndex(ed.categoria.findData("jogador"))
    ed.secao_pj.raca.setEditText("Humano")
    ed._salvar()
    e = next(e for e in salvo()["entries"] if e["id"] == "a1")
    assert (e["name"], e["category"], e["pj"]["raca"]) == ("Aldric, o Rei", "jogador", "Humano")


def test_abrir_ficha_pela_teia_entrega_a_entrada_de_verdade(janela, monkeypatch):
    from interface_qt.ui.ficha import Ficha
    abertas = {}
    monkeypatch.setattr(Ficha, "show", lambda self: abertas.setdefault("ficha", self))
    janela.abas.setCurrentWidget(janela.teia)
    janela.teia.vista.selecionar("a1")
    janela.teia.painel.abrir_ficha.emit(janela.codice.entrada("a1"))   # botão "Abrir ficha completa"
    assert abertas.pop("ficha").entrada is janela.codice.entrada("a1")
    janela.teia.vista.abrir.emit("a1")                                 # duplo clique no nó
    assert abertas.pop("ficha").entrada is janela.codice.entrada("a1")
    janela.abas.setCurrentWidget(janela.tomo)
