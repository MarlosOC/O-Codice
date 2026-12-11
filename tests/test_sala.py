"""Scriptorium (a sala 3D no QtWebEngine): as regras puras de codice/sala/web.py e, num
subprocesso com a plataforma gráfica normal, a sala de verdade e as trancas de rede."""
import json
import os
import subprocess
import sys

import pytest

from codice.sala import web

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


# ---------------------------------------------------------------- endereços e arquivos
@pytest.fixture
def raiz(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<html></html>", encoding="utf-8")
    (tmp_path / "assets" / "main-abc.js").write_text("//", encoding="utf-8")
    (tmp_path / "assets" / "fonte com espaço.woff2").write_bytes(b"x")
    (tmp_path.parent / "segredo.json").write_text("{}", encoding="utf-8")
    return str(tmp_path)


def test_arquivo_do_endereco_acha_os_arquivos_da_sala(raiz):
    def rel(url):
        alvo = web.arquivo_do_endereco(raiz, url)
        return None if alvo is None else os.path.relpath(alvo, raiz).replace("\\", "/")
    assert rel("codice://sala/index.html?app") == "index.html"
    assert rel("codice://sala/") == "index.html"
    assert rel("codice://sala") == "index.html"
    assert rel("codice://sala/assets/main-abc.js#x") == "assets/main-abc.js"
    assert rel("codice://sala/assets/fonte%20com%20espa%C3%A7o.woff2") == "assets/fonte com espaço.woff2"
    assert rel("codice://sala/./assets//main-abc.js") == "assets/main-abc.js"


@pytest.mark.parametrize("url", [
    "codice://sala/../segredo.json",
    "codice://sala/assets/../../segredo.json",
    "codice://sala/%2e%2e/segredo.json",
    "codice://sala/..%5csegredo.json",
    "codice://sala/C:/Windows/win.ini",
    "codice://sala/nao-existe.js",
    "codice://sala/assets",                 # pasta, não arquivo
    "codice://outro/index.html",
    "https://sala/index.html",
    "file:///C:/Windows/win.ini",
])
def test_arquivo_do_endereco_recusa_o_que_nao_e_da_sala(raiz, url):
    assert web.arquivo_do_endereco(raiz, url) is None


def test_tipos_dos_arquivos():
    assert web.tipo_de("a/main.js") == "text/javascript"     # módulos ES exigem isto
    assert web.tipo_de("index.HTML") == "text/html"
    assert web.tipo_de("f.woff2") == "font/woff2"
    assert web.tipo_de("m.glb") == "model/gltf-binary"
    assert web.tipo_de("sem-extensao") == "application/octet-stream"


def test_so_enderecos_internos_e_navegacao_so_na_sala():
    for url in ("codice://sala/x.js", "data:image/png;base64,AA", "blob:codice://sala/1"):
        assert web.endereco_permitido(url)
    for url in ("http://127.0.0.1:11434/api", "https://exemplo.com/", "ws://localhost/", "file:///C:/x", "ftp://a/b"):
        assert not web.endereco_permitido(url)
    assert web.navegacao_permitida("codice://sala/index.html?app")
    for url in ("codice://outro/", "https://exemplo.com/", "data:text/html,oi", "about:blank"):
        assert not web.navegacao_permitida(url)


def test_flags_do_chromium_tem_as_trancas_sem_repetir():
    f = web.flags_do_chromium("")
    assert '"--host-resolver-rules=MAP * ~NOTFOUND"' in f
    assert "--proxy-server=127.0.0.1:9" in f and "--proxy-bypass-list=<-loopback>" in f
    g = web.flags_do_chromium("--disable-gpu-vsync --proxy-server=127.0.0.1:9")
    assert g.startswith("--disable-gpu-vsync") and g.count("--proxy-server") == 1


def test_endereco_inicial(monkeypatch):
    monkeypatch.delenv("CODICE_SALA_QUERY", raising=False)
    assert web.endereco_inicial() == "codice://sala/index.html?app"
    assert web.endereco_inicial("?observatorio&gpu") == "codice://sala/index.html?app&observatorio&gpu"
    monkeypatch.setenv("CODICE_SALA_QUERY", "estrelas=500")
    assert web.endereco_inicial() == "codice://sala/index.html?app&estrelas=500"


def test_sem_motor_a_aba_mostra_um_aviso():
    # nos testes o Scriptorium fica desligado (CODICE_SEM_SALA=1, conftest): a aba não quebra
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    from codice.app import criar_aplicacao
    criar_aplicacao([])
    from codice.sala.aba import AbaScriptorium
    aba = AbaScriptorium()
    assert aba.vista is None and "não está disponível" in aba.motivo
    aba.ativar(True)
    aba.encerrar()


# ---------------------------------------------------------------- de verdade (subprocesso)
def _rodar(script, *args, timeout=120):
    env = dict(os.environ)
    env.pop("QT_QPA_PLATFORM", None)
    env.pop("CODICE_SEM_SALA", None)
    r = subprocess.run([sys.executable, "-c", script, RAIZ, *args], capture_output=True, text=True,
                       encoding="utf-8", errors="replace", env=env, timeout=timeout)
    linhas = [l for l in r.stdout.splitlines() if l.startswith("{")]
    assert linhas, f"sem resultado (código {r.returncode}):\n{r.stdout[-2000:]}\n{r.stderr[-2000:]}"
    return json.loads(linhas[-1])


SCRIPT_REDE = r"""
import json, os, socket, sys, threading
sys.path.insert(0, sys.argv[1])
modo = sys.argv[2]
from codice.sala import motor, web
if modo == "controle":   # sem nenhuma tranca: prova que o teste enxergaria uma conexão
    web.TRANCAS_DE_REDE[:] = []
    web.endereco_permitido = lambda u: True
    web.navegacao_permitida = lambda u: True
motor.preparar_antes_do_qapp()
ok, motivo = motor.motor_disponivel()
if not ok:
    print(json.dumps({"pular": motivo})); sys.exit(0)
srv = socket.socket(); srv.bind(("127.0.0.1", 0)); srv.listen(); porta = srv.getsockname()[1]
conexoes = []
def aceitar():
    while True:
        try: c, _ = srv.accept()
        except OSError: return
        conexoes.append(1); c.close()
threading.Thread(target=aceitar, daemon=True).start()
from PySide6.QtCore import QTimer, QUrl, Qt
from PySide6.QtWidgets import QApplication
from PySide6.QtWebEngineWidgets import QWebEngineView
app = QApplication([])
v = QWebEngineView(); v.setAttribute(Qt.WidgetAttribute.WA_DontShowOnScreen)
p = motor.nova_pagina(v); v.setPage(p); v.resize(320, 240); v.show()
p.setHtml("<html><body>sala</body></html>", QUrl("codice://sala/"))
alvos = [f"http://127.0.0.1:{porta}/", f"http://localhost:{porta}/"]
passos = [lambda u=u: v.load(QUrl(u)) for u in alvos]
passos += [lambda: p.setHtml("<html></html>", QUrl("codice://sala/")),
           lambda: p.runJavaScript(f"fetch('http://127.0.0.1:{porta}/f', {{mode: 'no-cors'}}).catch(() => 0); new WebSocket('ws://127.0.0.1:{porta}/');"),
           lambda: p.runJavaScript(f"location.href = 'http://localhost:{porta}/nav'")]
for i, passo in enumerate(passos):
    QTimer.singleShot(800 + 1200 * i, passo)
def fim():
    print(json.dumps({"conexoes": len(conexoes), "url": p.url().toString()}))
    app.quit()
QTimer.singleShot(800 + 1200 * len(passos) + 1500, fim)
app.exec()
"""


def test_trancas_de_rede_nada_sai_da_sala():
    controle = _rodar(SCRIPT_REDE, "controle")
    if "pular" in controle:
        pytest.skip(controle["pular"])
    if controle["conexoes"] == 0:
        pytest.skip("neste ambiente nem o controle (sem trancas) conecta: o teste não provaria nada")
    trancado = _rodar(SCRIPT_REDE, "trancado")
    assert trancado["conexoes"] == 0
    assert not trancado["url"].startswith("http")


SCRIPT_SALA = r"""
import json, os, sys, tempfile
os.environ["APPDATA"] = tempfile.mkdtemp(prefix="codice_teste_sala_")
sys.path.insert(0, sys.argv[1])
from codice.sala import web
if not web.sala_disponivel():
    print(json.dumps({"pular": "a sala não foi gerada (npm run build:app)"})); sys.exit(0)
from codice.app import criar_aplicacao
app = criar_aplicacao([])
from codice.sala import motor
ok, motivo = motor.motor_disponivel()
if not ok:
    print(json.dumps({"pular": motivo})); sys.exit(0)
from PySide6.QtCore import QTimer, Qt
from codice.sala.aba import AbaScriptorium
aba = AbaScriptorium(); aba.setAttribute(Qt.WidgetAttribute.WA_DontShowOnScreen)
aba.resize(800, 450); aba.show()
rel = {}
def fim(motivo=None):
    rel.update(motivo=motivo or aba.motivo, erros=aba.ponte.erros, carregada=aba.carregada,
               pasta=os.path.isdir(os.path.join(os.environ["APPDATA"], "CodiceDaCampanha", "sala")))
    aba.encerrar()
    print(json.dumps(rel)); app.quit()
def pronta(info):
    rel["info"] = info
    aba.pagina.runJavaScript("JSON.stringify([innerWidth, innerHeight, !!window.__sala.pronta])", 0,
                             lambda r: (rel.__setitem__("tamanho", json.loads(r)), fim()))
aba.ponte.pronta.connect(pronta)
aba.ponte.sem_webgl.connect(lambda m: fim("sem WebGL 2: " + m))
QTimer.singleShot(90000, lambda: fim("tempo esgotado"))
app.exec()
"""


def test_a_sala_abre_no_app_e_avisa_pela_ponte():
    r = _rodar(SCRIPT_SALA, timeout=150)
    if "pular" in r:
        pytest.skip(r["pular"])
    if r["motivo"].startswith("sem WebGL 2"):
        pytest.skip(r["motivo"])
    assert r["motivo"] == "" and r["carregada"], r
    assert r["erros"] == []
    assert r["tamanho"] == [800, 450, True]
    assert r["info"]["versao"].startswith("WebGL 2.0") and r["info"]["gpu"]
    assert r["pasta"]                    # o perfil da página fica em %APPDATA%\CodiceDaCampanha\sala
