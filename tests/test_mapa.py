"""Mapa: contas da pirâmide de blocos, traço à mão, marcações e a aba (sem janela)."""
import json
import math
import os

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

import pytest  # noqa: E402

from codice.mapa import anotacoes as anot  # noqa: E402
from codice.mapa import blocos, rascunho  # noqa: E402


# ---------------------------------------------------------------------------
# Pirâmide de blocos
# ---------------------------------------------------------------------------

def test_niveis_do_mapa_grande():
    tam = blocos.niveis(18607, 10517)
    assert tam[0] == (18607, 10517)
    assert max(tam[-1]) <= blocos.LADO
    assert max(tam[-2]) > blocos.LADO
    assert tam[1] == (9304, 5259)


def test_nivel_para_escala():
    assert blocos.nivel_para_escala(2.0, 7) == 0
    assert blocos.nivel_para_escala(1.0, 7) == 0
    assert blocos.nivel_para_escala(0.6, 7) == 0     # ainda precisa da resolução cheia
    assert blocos.nivel_para_escala(0.5, 7) == 1
    assert blocos.nivel_para_escala(0.26, 7) == 1
    assert blocos.nivel_para_escala(0.001, 7) == 6   # nunca passa do último nível


def test_blocos_visiveis():
    # nível 0 de um mapa 2000x1000: grade 4x2
    vis = blocos.blocos_visiveis((2000, 1000), 600, 100, 1100, 700, 1)
    assert vis == [(1, 0), (2, 0), (1, 1), (2, 1)]
    # fora do mapa não pede blocos inexistentes
    assert all(0 <= bx < 4 and 0 <= by < 2 for bx, by in blocos.blocos_visiveis((2000, 1000), -500, -500, 9000, 9000, 1))


@pytest.fixture(scope="module")
def qapp():
    from codice.app import criar_aplicacao
    return criar_aplicacao([])


def _imagem_exemplo(caminho, w=1300, h=700):
    from PySide6.QtGui import QColor, QImage, QPainter
    img = QImage(w, h, QImage.Format.Format_ARGB32)
    img.fill(QColor(0, 0, 0, 0))                     # transparente: deve virar papel nos blocos
    p = QPainter(img)
    p.fillRect(0, 0, w // 2, h, QColor("#4a7a50"))
    p.fillRect(w // 2, 0, w - w // 2, h // 2, QColor("#305a8a"))
    p.end()
    assert img.save(str(caminho))
    return w, h


def test_gerar_piramide(qapp, tmp_path):
    from PySide6.QtGui import QColor, QImage
    origem = tmp_path / "mapa.png"
    w, h = _imagem_exemplo(origem)
    info = blocos.gerar_piramide(str(origem))
    assert (info["largura"], info["altura"]) == (w, h)
    assert info == blocos.carregar_info()
    pasta = blocos.pasta_blocos()
    for k, (wk, hk) in enumerate(info["niveis"]):
        cols, lins = blocos.grade(wk, hk)
        for by in range(lins):
            for bx in range(cols):
                img = QImage(blocos.caminho_bloco(pasta, k, bx, by))
                assert not img.isNull()
                assert img.width() == min(blocos.LADO, wk - bx * blocos.LADO)
    # a parte transparente vira a cor do papel
    canto = QImage(blocos.caminho_bloco(pasta, 0, 2, 1)).pixelColor(100, 100)
    papel = QColor("#efe2c4")
    assert abs(canto.red() - papel.red()) < 8 and abs(canto.blue() - papel.blue()) < 8
    assert not os.path.exists(os.path.join(blocos.pasta_mapa(), "blocos_novo"))


def test_gerar_piramide_cancelada_mantem_o_mapa_antigo(qapp, tmp_path):
    origem = tmp_path / "mapa.png"
    _imagem_exemplo(origem)
    antigo = blocos.gerar_piramide(str(origem))
    outra = tmp_path / "outro.png"
    _imagem_exemplo(outra, 900, 900)
    assert blocos.gerar_piramide(str(outra), cancelar=lambda: True) is None
    assert blocos.carregar_info() == antigo


def test_imagem_invalida(qapp, tmp_path):
    ruim = tmp_path / "ruim.png"
    ruim.write_bytes(b"isto nao e uma imagem")
    with pytest.raises(ValueError):
        blocos.gerar_piramide(str(ruim))
    assert blocos.carregar_info() is None


# ---------------------------------------------------------------------------
# Traço à mão
# ---------------------------------------------------------------------------

def test_tracos_sao_deterministicos():
    a = {"tipo": "linha", "pontos": [[0, 0], [100, 30]], "largura": 3, "semente": 42}
    assert rascunho.poligonos(a) == rascunho.poligonos(dict(a))
    b = dict(a, semente=43)
    assert rascunho.poligonos(a) != rascunho.poligonos(b)


def test_reta_tremida_fica_perto_da_reta():
    import random
    pts = rascunho.reta_tremida((0, 0), (200, 0), random.Random(1), 4)
    assert math.dist(pts[0], (0, 0)) < 4 and math.dist(pts[-1], (200, 0)) < 4
    assert max(abs(y) for _, y in pts) <= 8
    assert len(pts) > 6                      # curva, não um segmento só


def test_contorno_envolve_o_caminho_e_afina_nas_pontas():
    import random
    caminho = [(x, 0.0) for x in range(0, 101, 5)]
    poli = rascunho.contorno(caminho, 6, random.Random(3))
    x0, y0, x1, y1 = rascunho.caixa(poli)
    assert x0 < 0 and x1 > 100               # pontas arredondadas passam do caminho
    assert 2 < y1 < 5 and -5 < y0 < -2       # meia espessura, com a "pressão" variando
    # perto das pontas, o traço é mais fino que no meio
    meio = max(abs(y) for x, y in poli if 45 < x < 55)
    ponta = max(abs(y) for x, y in poli if 4 < x < 6)
    assert ponta < meio


def test_ponto_isolado_vira_bolinha():
    import random
    poli = rascunho.contorno([(10, 10)], 4, random.Random(1))
    assert all(abs(math.dist(p, (10, 10)) - 2) < 1e-6 for p in poli)


def test_seta_tem_ponta():
    a = {"tipo": "seta", "pontos": [[0, 0], [200, 0]], "largura": 3, "semente": 5}
    tracos = rascunho.tracos(a)
    assert len(tracos) == 3                  # corpo + duas farpas
    for farpa in tracos[1:]:
        assert farpa[-1][0] < 200            # as farpas voltam para trás da ponta


def test_todos_os_simbolos_desenham():
    for nome in rascunho.SIMBOLOS:
        a = {"tipo": "simbolo", "pontos": [[50, 50]], "simbolo": nome, "tamanho": 40, "largura": 2, "semente": 1}
        polis = rascunho.poligonos(a)
        assert polis
        x0, y0, x1, y1 = rascunho.caixa([p for poli, _ in polis for p in poli])
        assert 20 < x0 < 50 < x1 < 80 and 20 < y0 < 50 < y1 < 80


def test_suavizar_mantem_as_pontas():
    bruto = [(0, 0), (0.1, 0), (5, 5), (10, 0), (10.05, 0.02)]
    s = rascunho.suavizar(bruto, 1.0)
    assert s[0] == (0, 0) and s[-1] == (10.05, 0.02)


# ---------------------------------------------------------------------------
# Marcações: arquivo e desfazer
# ---------------------------------------------------------------------------

def test_salvar_e_carregar():
    a = anot.nova("risco", [(1, 2), (3, 4)], "#3a2817", 2.5)
    t = anot.nova("texto", [(10, 10)], "#8b2a1f", texto="Porto Velho", tamanho=80)
    anot.salvar([a, t])
    assert anot.carregar() == [a, t]
    anot.salvar([a])                         # a gravação anterior fica guardada
    with open(anot.arquivo_anotacoes().replace(".json", ".anterior.json"), encoding="utf-8") as f:
        assert len(json.load(f)["anotacoes"]) == 2


def test_carregar_ignora_lixo_e_usa_a_anterior():
    anot.salvar([anot.nova("linha", [(0, 0), (5, 5)], "#000000")])
    anot.salvar([anot.nova("linha", [(0, 0), (9, 9)], "#000000")])
    with open(anot.arquivo_anotacoes(), "w", encoding="utf-8") as f:
        f.write("{corrompido")
    lista = anot.carregar()
    assert len(lista) == 1 and lista[0]["pontos"][1] == [5.0, 5.0]
    with open(anot.arquivo_anotacoes(), "w", encoding="utf-8") as f:
        json.dump({"anotacoes": [{"tipo": "nada"}, {"tipo": "texto", "pontos": [[1, 1]], "texto": " "},
                                 {"tipo": "simbolo", "pontos": [[1, 1]], "simbolo": "dragao"}]}, f)
    lista = anot.carregar()
    assert [a["tipo"] for a in lista] == ["simbolo"] and lista[0]["simbolo"] == "x"


def test_historico():
    h = anot.Historico(limite=3)
    estado = []
    for i in range(5):
        h.registrar(estado)
        estado = estado + [i]
    assert h.desfazer(estado) == [0, 1, 2, 3]
    assert h.refazer([0, 1, 2, 3]) == [0, 1, 2, 3, 4]
    for _ in range(3):
        estado = h.desfazer(estado)
    assert estado == [0, 1] and h.desfazer(estado) is None   # só guarda 3 passos


# ---------------------------------------------------------------------------
# Aba (sem janela)
# ---------------------------------------------------------------------------

@pytest.fixture
def aba(qapp, tmp_path):
    origem = tmp_path / "mapa.png"
    _imagem_exemplo(origem, 3000, 1800)
    blocos.gerar_piramide(str(origem))
    from codice.mapa.aba import AbaMapa
    a = AbaMapa()
    a.resize(1000, 700)
    a.show()
    a.ativar(True)
    yield a
    a.close()
    a.deleteLater()


def _arrastar(vista, pontos, botao=None, mod=None):
    from PySide6.QtCore import QPointF, Qt
    from PySide6.QtGui import QMouseEvent
    from PySide6.QtWidgets import QApplication
    botao = botao or Qt.MouseButton.LeftButton
    mod = mod or Qt.KeyboardModifier.NoModifier

    def ev(tipo, p, botoes):
        return QMouseEvent(tipo, QPointF(*p), QPointF(*p), botao, botoes, mod)

    QApplication.sendEvent(vista, ev(QMouseEvent.Type.MouseButtonPress, pontos[0], botao))
    for p in pontos[1:]:
        QApplication.sendEvent(vista, ev(QMouseEvent.Type.MouseMove, p, botao))
    QApplication.sendEvent(vista, ev(QMouseEvent.Type.MouseButtonRelease, pontos[-1], Qt.MouseButton.NoButton))


def test_aba_abre_o_mapa_e_ajusta(aba):
    v = aba.vista
    assert aba.pilha.currentWidget() is v
    v.ajustar()
    assert v.escala == pytest.approx(min(v.width() / 3000, v.height() / 1800) * 0.96)
    v.esperar_blocos()
    assert v.grab().toImage().pixelColor(v.width() // 2 - 20, v.height() // 2).green() > 100


def test_desenhar_desfazer_e_salvar(aba):
    v = aba.vista
    aba.escolher_ferramenta("risco")
    _arrastar(v, [(100 + i * 10, 200 + (i % 3) * 8) for i in range(20)])
    assert len(v.anotacoes) == 1 and v.anotacoes[0]["tipo"] == "risco"
    aba.escolher_ferramenta("seta")
    _arrastar(v, [(300, 300), (350, 320), (420, 330)])
    aba.escolher_ferramenta("linha")
    _arrastar(v, [(300, 400), (301, 401)])             # curta demais: não vira linha
    assert [a["tipo"] for a in v.anotacoes] == ["risco", "seta"]
    # a espessura é guardada em px do mapa: acompanha o zoom
    assert v.anotacoes[0]["largura"] == pytest.approx(aba.espessura.value() / v.escala)
    v.desfazer()
    assert [a["tipo"] for a in v.anotacoes] == ["risco"]
    v.refazer()
    aba.salvar_agora()
    assert [a["tipo"] for a in anot.carregar()] == ["risco", "seta"]


def test_simbolo_selecionar_mover_e_apagar(aba):
    v = aba.vista
    aba.escolher_ferramenta("simbolo")
    aba.combo_simbolo.setCurrentIndex(aba.combo_simbolo.findData("castelo"))
    aba._simbolo_escolhido(aba.combo_simbolo.currentIndex())
    _arrastar(v, [(400, 300)])
    s = v.anotacoes[-1]
    assert s["simbolo"] == "castelo"
    x0, y0 = s["pontos"][0]
    aba.escolher_ferramenta("selecionar")
    _arrastar(v, [(400, 300), (420, 310), (450, 340)])
    movido = v.anotacoes[-1]
    assert movido["pontos"][0][0] == pytest.approx(x0 + 50 / v.escala)
    assert v.selecionada == movido["id"]
    # trocar a cor com a marcação selecionada recolore a marcação
    lacre = tema_cor("Lacre")
    aba.botoes_cor[lacre].click()
    assert v.anotacoes[-1]["cor"] == lacre
    aba.escolher_ferramenta("borracha")
    _arrastar(v, [(450, 340)])
    assert v.anotacoes == []
    v.desfazer()
    assert len(v.anotacoes) == 1


def tema_cor(nome):
    from codice import tema
    return dict(tema.MAPA_TINTAS)[nome]


def test_texto_com_tamanho(aba):
    from PySide6.QtCore import Qt
    from PySide6.QtTest import QTest
    v = aba.vista
    aba.escolher_ferramenta("texto")
    aba.tamanho_texto.setValue(30)
    _arrastar(v, [(200, 150)])
    assert v.editando_texto()
    QTest.keyClicks(v._editor, "Ponte dos Reis")
    aba.tamanho_texto.setValue(48)                     # muda o tamanho enquanto escreve
    QTest.keyClick(v._editor, Qt.Key.Key_Return)
    assert not v.editando_texto()
    t = v.anotacoes[-1]
    assert t["texto"] == "Ponte dos Reis"
    assert t["tamanho"] == pytest.approx(48 / v.escala)
    # o texto continua do mesmo tamanho no mapa quando o zoom muda; a barra mostra o tamanho na tela
    aba.escolher_ferramenta("selecionar")
    _arrastar(v, [(210, 160)])
    assert v.selecionada == t["id"]
    v.zoom(2.0, None)
    assert aba.tamanho_texto.value() == round(t["tamanho"] * v.escala)
    aba.tamanho_texto.setValue(40)
    assert v.anotacoes[-1]["tamanho"] == pytest.approx(40 / v.escala)


def test_zoom_tem_limites(aba):
    v = aba.vista
    for _ in range(60):
        v.zoom(1.5)
    assert v.escala == pytest.approx(4.0)
    for _ in range(60):
        v.zoom(0.5)
    assert v.escala == pytest.approx(v.escala_minima())


def test_o_mapa_abre_por_cima_da_sala_e_volta(qapp):
    """A janela é só a sala; o mapa da mesa abre por cima dela e o Esc (ou "Voltar") fecha."""
    from PySide6.QtCore import Qt
    from PySide6.QtGui import QKeyEvent
    from PySide6.QtCore import QEvent
    from PySide6.QtWidgets import QAbstractButton, QTabWidget
    from codice.sala.janela import JanelaSala
    j = JanelaSala()
    try:
        assert not j.findChildren(QTabWidget)            # nada de abas
        assert j.menuBar().actions() == []                # nem menus do Windows
        assert not j.mapa_aberto
        j.abrir_mapa()
        assert j.mapa_aberto and j.mapa.pilha.currentWidget() is j.mapa.vazio   # sem mapa: o convite
        assert j.mapa.findChild(QAbstractButton, "voltarMapa") is not None
        j.mapa.vista.keyPressEvent(QKeyEvent(QEvent.Type.KeyPress, Qt.Key.Key_Escape, Qt.KeyboardModifier.NoModifier))
        assert not j.mapa_aberto
        j.abrir_mapa()
        botao = j.mapa.findChild(QAbstractButton, "voltarMapa")
        assert botao.isEnabled()                          # sem mapa, as ferramentas param; o voltar não
        botao.click()
        assert not j.mapa_aberto
        j.abrir_mapa()                                    # sem mapa, o Esc no convite também volta
        j.mapa.keyPressEvent(QKeyEvent(QEvent.Type.KeyPress, Qt.Key.Key_Escape, Qt.KeyboardModifier.NoModifier))
        assert not j.mapa_aberto
    finally:
        j.close()
        j.deleteLater()
