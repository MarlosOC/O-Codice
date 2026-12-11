"""Teia em OpenGL: fallback para 2D e renderização de verdade (num subprocesso com a
plataforma gráfica normal; pulado se o computador não tiver OpenGL 3.3)."""
import json
import os
import subprocess
import sys

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

# a raiz do repositório (este arquivo está em legacy/interface_qt/tests)
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))


@pytest.fixture(scope="module")
def qapp():
    from codice.app import criar_aplicacao
    return criar_aplicacao([])


def test_sem_opengl_cai_na_teia_2d_com_aviso(qapp):
    from interface_qt.teia.aba import AVISO_2D, AbaTeia
    from codice.ui.estado import Codice
    aba = AbaTeia(Codice({"title": "t", "entries": []}), usar_opengl=False)
    assert not aba.usando_opengl and aba.vista.aviso == AVISO_2D


def test_falha_do_opengl_em_execucao_troca_para_2d(qapp):
    from interface_qt.teia.aba import AbaTeia
    from codice.ui.estado import Codice
    dados = {"title": "t", "entries": [{"id": "a", "name": "A", "category": "local", "related": []}]}
    aba = AbaTeia(Codice(dados), usar_opengl=True)
    assert aba.usando_opengl
    aba.ativar(True)
    aba.vista.falhou.emit("driver de teste")          # como se o initializeGL tivesse falhado
    assert not aba.usando_opengl and aba.motivo_2d == "driver de teste"
    assert aba.vista._timer.isActive() and aba.grafo.ids == ["a"]
    aba.ativar(False)


SCRIPT_GL = r"""
import json, os, sys
sys.path.insert(0, sys.argv[1])
sys.path.append(os.path.join(sys.argv[1], "legacy"))
from codice.app import criar_aplicacao
app = criar_aplicacao([])
from interface_qt.teia.gl import TeiaGL, opengl_disponivel
ok, motivo = opengl_disponivel()
if not ok:
    print(json.dumps({"pular": motivo})); sys.exit(0)
from PySide6.QtCore import Qt
from interface_qt.teia.fisica import Grafo
g = Grafo()
ents = [{"id": "a", "name": "Aldric", "category": "personagem"}, {"id": "b", "name": "Brina", "category": "jogador"}]
g.reconstruir(ents, [("a", "b")], {("a", "b"): "aliado"})
g.pos[:] = [[-80, 0, 0], [80, 0, 0]]
v = TeiaGL(g)
v.setAttribute(Qt.WidgetAttribute.WA_DontShowOnScreen)
v.resize(400, 300)
v.show()
v.definir_dados({e["id"]: e for e in ents})
v.camera.yaw = v.camera.pitch = 0.0
v.selecionar("a")
img = v.grabFramebuffer()
fundo = img.pixelColor(5, 5)
centro_a = max(img.pixelColor(x, 150).lightness() for x in range(90, 140))
out = {"ctx": v.ctx is not None, "fundo": [fundo.red(), fundo.green(), fundo.blue()],
       "brilho_no": centro_a, "nomes": len(v._tela), "tempo_ms": list(v.tempos_ms)}
print(json.dumps(out))
"""


def test_renderiza_em_opengl_de_verdade():
    env = dict(os.environ)
    env.pop("QT_QPA_PLATFORM", None)   # plataforma normal do Windows, sem mostrar janela
    r = subprocess.run([sys.executable, "-c", SCRIPT_GL, RAIZ], capture_output=True, text=True,
                       env=env, timeout=120)
    linhas = [l for l in r.stdout.splitlines() if l.startswith("{")]
    assert linhas, r.stdout + r.stderr
    res = json.loads(linhas[-1])
    if "pular" in res:
        pytest.skip("sem OpenGL 3.3: " + res["pular"])
    assert res["ctx"]
    assert all(c < 40 for c in res["fundo"])           # fundo escuro quente (com vinheta)
    assert res["brilho_no"] > 200                       # o nó brilha (núcleo + bloom)
    assert res["nomes"] == 2 and res["tempo_ms"]
