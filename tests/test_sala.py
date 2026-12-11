"""A sala 3D no QtWebEngine (a interface do app): as regras puras de codice/sala/web.py e, num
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


def test_sem_motor_a_cena_mostra_um_aviso():
    # nos testes a sala fica desligada (CODICE_SEM_SALA=1, conftest): a cena não quebra
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    from codice.app import criar_aplicacao
    criar_aplicacao([])
    from codice.sala.cena import CenaDaSala
    cena = CenaDaSala()
    assert cena.vista is None and cena.ponte is None and "não está disponível" in cena.motivo
    cena.focar()
    cena.encerrar()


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
from codice.sala.cena import CenaDaSala
from codice.ui.estado import Codice
def ent(id_, cat, nome, **extra):
    return {"id": id_, "category": cat, "name": nome, "summary": "", "tags": [], "related": [], "log": [],
            "createdAt": "2026-01-01T10:00:%02d" % len(id_), **extra}
# dados de exemplo: duas eras (a I sem o campo "era"), um assunto com dois capítulos
codice = Codice({"title": "Teste", "eras": [{"numero": 2, "nome": "Era das Cinzas"}], "entries": [
    ent("a1", "personagem", "Aldric"), ent("a2", "local", "Forte"),
    ent("b1", "personagem", "Guthos", era=2), ent("b22", "personagem", "Guthos", era=2, assunto="b1")]})
aba = CenaDaSala(codice); aba.setAttribute(Qt.WidgetAttribute.WA_DontShowOnScreen)
aba.resize(800, 450); aba.show()
rel = {}
ESTADO = '''JSON.stringify({
  eras: window.__sala.eras.map((e) => [e.numero, e.nome, e.entradas.map((x) => x.id)]),
  volumes: window.__sala.arrumacao.livros.map((l) => l.volume.id).sort(),
  malhas: window.__sala.livros.total,
  resumo: window.__sala.livros.pecasDe('1-personagem-1').livro.volume.capitulos[0].resumo,
  leitura: window.__sala.somenteLeitura, sinc: window.__sala.sincronizacoes })'''
def fim(motivo=None):
    rel.update(motivo=motivo or aba.motivo, erros=aba.ponte.erros, carregada=aba.carregada,
               leituras=aba.ponte.leituras, envios=aba.ponte.envios,
               pasta=os.path.isdir(os.path.join(os.environ["APPDATA"], "CodiceDaCampanha", "sala")))
    aba.encerrar()
    print(json.dumps(rel)); app.quit()
def estado(chave, depois):
    aba.pagina.runJavaScript(ESTADO, 0, lambda r: (rel.__setitem__(chave, json.loads(r)), depois()))
def esperar_sinc(n, depois, k=0):
    aba.pagina.runJavaScript("window.__sala.sincronizacoes", 0, lambda v: depois() if (v or 0) >= n or k > 200
                             else QTimer.singleShot(50, lambda: esperar_sinc(n, depois, k + 1)))
def esperar_js(cond, depois, k=0):
    aba.pagina.runJavaScript(f"!!({cond})", 0, lambda ok: depois() if ok or k > 600
                             else QTimer.singleShot(50, lambda: esperar_js(cond, depois, k + 1)))
def mudar_texto():
    # só o texto muda (nenhum volume surge): o volume é atualizado no lugar, sem refazer as malhas
    codice.entrada("a1")["summary"] = "Cavaleiro exilado."
    codice.salvar()
    esperar_sinc(2, lambda: estado("texto", abrir_livro))
def abrir_livro():
    aba.pagina.runJavaScript("window.__sala.interacoes.leitura.abrir('1-personagem-1')")
    esperar_js("window.__sala.interacoes.leitura.fase === 'lendo'", mudar_com_livro)
def mudar_com_livro():
    # com o livro aberto, o texto salvo entra no próprio livro (a estante refaz as malhas só depois)
    codice.entrada("a1")["summary"] = "De volta ao forte."
    codice.salvar()
    esperar_sinc(3, lambda: estado("com_livro", fechar_livro))
def fechar_livro():
    aba.pagina.runJavaScript("window.__sala.interacoes.leitura.sair()")
    esperar_js("!window.__sala.interacoes.leitura.ativa", lambda: estado("livro_fechado", gravar_pela_pagina))
def gravar_pela_pagina():
    # a página grava (como a folha do capítulo faz): o arquivo muda e os dados novos voltam a ela
    aba.pagina.runJavaScript("window.__sala.chamar('salvarFolha', { id: 'a2', campos: { name: 'Forte Velho', tags: ['ruína'] } })"
                             ".then((r) => (window.__resposta = JSON.stringify(r)))")
    esperar_js("window.__resposta", lambda: aba.pagina.runJavaScript("window.__resposta", 0, gravou))
def gravou(r):
    rel["resposta"] = json.loads(r)
    salvo = json.load(open(os.path.join(os.environ["APPDATA"], "CodiceDaCampanha", "codice_dados.json"), encoding="utf-8"))
    rel["gravado"] = next(([e["name"], e["tags"]] for e in salvo["entries"] if e["id"] == "a2"), None)
    esperar_sinc(4, lambda: aba.pagina.runJavaScript(
        "JSON.stringify(window.__sala.eras[0].entradas.find((e) => e.id === 'a2').name)", 0,
        lambda n: (rel.__setitem__("nome_na_sala", json.loads(n)), fim())))
def mudar_volumes():
    # dois salvamentos seguidos viram um envio só; o item na Era das Cinzas abre um volume novo
    codice.entradas.append(ent("c1", "item", "Lâmina", era=2))
    codice.salvar()
    codice.salvar()
    esperar_sinc(1, lambda: estado("volume_novo", mudar_texto))
def pronta(info):
    rel["info"] = info
    aba.pagina.runJavaScript("JSON.stringify([innerWidth, innerHeight, !!window.__sala.pronta])", 0,
                             lambda r: (rel.__setitem__("tamanho", json.loads(r)), estado("inicio", mudar_volumes)))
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

    # os dados do códice chegam pela ponte (uma leitura ao abrir), divididos em eras
    assert r["leituras"] == 1
    ini = r["inicio"]
    assert ini["eras"] == [[1, "Primeira Era", ["a1", "a2"]], [2, "Era das Cinzas", ["b1", "b22"]]]
    # a era atual (a I) tem um livro de cada tema, mesmo em branco, para escrever nele
    em_branco = sorted(f"1-{t}-1" for t in ("lore", "local", "faccao", "personagem", "jogador", "evento", "item"))
    assert ini["volumes"] == em_branco + ["2-personagem-1"]
    assert ini["malhas"] == 8 and ini["leitura"] is False and ini["sinc"] == 0   # no app, a sala grava
    # um volume novo: as malhas são refeitas; dois salvamentos seguidos, um envio
    novo = r["volume_novo"]
    assert novo["volumes"] == em_branco + ["2-item-1", "2-personagem-1"]
    assert novo["malhas"] == 9 and novo["eras"][1][2] == ["b1", "b22", "c1"]
    # só o texto: o mesmo volume, com o resumo novo
    assert r["texto"]["resumo"] == "Cavaleiro exilado." and r["texto"]["malhas"] == 9
    # com o livro aberto, o texto novo entra nele (o que se grava nos livros volta por aqui)
    assert r["com_livro"]["resumo"] == "De volta ao forte." and r["com_livro"]["sinc"] == 3
    assert r["livro_fechado"]["resumo"] == "De volta ao forte."
    # o que a página grava vai para o arquivo (pela ponte) e volta para a sala
    assert r["resposta"] == {"ok": True}
    assert r["gravado"] == ["Forte Velho", ["ruína"]]
    assert r["nome_na_sala"] == "Forte Velho"
    assert r["envios"] == 4


SCRIPT_OBSERVATORIO = r"""
import json, os, sys, tempfile
os.environ["APPDATA"] = tempfile.mkdtemp(prefix="codice_teste_sala_")
os.environ["CODICE_SALA_QUERY"] = "observatorio"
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
from codice.sala.cena import CenaDaSala
from codice.ui.estado import Codice
nomes = ["Aldric", "Brina", "Caeli", "Doran", "Elric", "Fenna"]
def ent(i, nome):
    laco = [{"name": nomes[i - 1], "category": "personagem"}] if i else []
    return {"id": f"p{i}", "category": "personagem", "name": nome, "summary": "", "tags": [],
            "related": laco, "log": [], "createdAt": f"2026-01-01T10:00:0{i}"}
codice = Codice({"title": "Teste", "entries": [ent(i, n) for i, n in enumerate(nomes)]})
aba = CenaDaSala(codice); aba.setAttribute(Qt.WidgetAttribute.WA_DontShowOnScreen)
aba.resize(800, 450); aba.show()
rel = {}
ESTADO = '''(() => { const c = window.__sala.observatorio.obs.teia.constelacao;
  return JSON.stringify({ n: c.n, ids: c.nos.map((x) => x.id),
    escolhida: c.escolhida >= 0 ? c.nos[c.escolhida].id : null, sinc: window.__sala.sincronizacoes }); })()'''
def fim(motivo=None):
    rel.update(motivo=motivo or aba.motivo, erros=aba.ponte.erros)
    aba.encerrar()
    print(json.dumps(rel)); app.quit()
def esperar_js(cond, depois, k=0):
    aba.pagina.runJavaScript(f"!!({cond})", 0, lambda ok: depois() if ok or k > 600
                             else QTimer.singleShot(50, lambda: esperar_js(cond, depois, k + 1)))
def estado(chave, depois):
    aba.pagina.runJavaScript(ESTADO, 0, lambda r: (rel.__setitem__(chave, json.loads(r)), depois()))
def escolher():
    o = "window.__sala.observatorio.obs"
    aba.pagina.runJavaScript(f"{o}.teia.escolher({o}.constelacao.indiceDe('p2'))")
    estado("inicio", inscrever)
def inscrever():
    codice.entradas.append(ent(6, "Gwyn"))     # ligada a Fenna
    codice.salvar()
    esperar_js("window.__sala.sincronizacoes >= 1", lambda: QTimer.singleShot(300, lambda: estado("depois", fim)))
aba.ponte.pronta.connect(lambda info: esperar_js("window.__sala.observatorio.obs?.constelacao", escolher))
aba.ponte.sem_webgl.connect(lambda m: fim("sem WebGL 2: " + m))
QTimer.singleShot(90000, lambda: fim("tempo esgotado"))
app.exec()
"""


def test_no_observatorio_a_constelacao_acompanha_os_dados():
    r = _rodar(SCRIPT_OBSERVATORIO, timeout=150)
    if "pular" in r:
        pytest.skip(r["pular"])
    if r["motivo"].startswith("sem WebGL 2"):
        pytest.skip(r["motivo"])
    assert r["motivo"] == "" and r["erros"] == [], r
    assert r["inicio"]["n"] == 6 and r["inicio"]["escolhida"] == "p2"
    # a estrela nova aparece na hora, sem recarregar a página, e a escolhida continua escolhida
    assert r["depois"]["n"] == 7 and "p6" in r["depois"]["ids"]
    assert r["depois"]["escolhida"] == "p2" and r["depois"]["sinc"] == 1
