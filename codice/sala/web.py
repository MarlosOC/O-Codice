"""Regras puras do Scriptorium (sem Qt): de onde vêm os arquivos da página, com que tipo, e
quais endereços a página pode pedir.

A sala 3D é uma página web (o build do protótipo, em assets/sala). O app a serve por um
esquema próprio, codice://sala/..., direto dos arquivos do pacote: sem servidor e sem rede.
Qualquer outro endereço é recusado (REGRA DE REDE do CLAUDE.md).
"""

import os
import posixpath
from urllib.parse import unquote, urlsplit

ESQUEMA = "codice"
HOST = "sala"
PAGINA = f"{ESQUEMA}://{HOST}/index.html?app"

# Esquemas internos do próprio navegador que não saem do computador.
ESQUEMAS_INTERNOS = {ESQUEMA, "data", "blob", "about", "qrc"}

TIPOS = {
    ".html": "text/html",
    ".js": "text/javascript",        # módulos ES exigem um tipo de JavaScript
    ".mjs": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".glb": "model/gltf-binary",
    ".gltf": "model/gltf+json",
    ".bin": "application/octet-stream",
    ".txt": "text/plain",
    ".wasm": "application/wasm",
    ".hdr": "application/octet-stream",
    ".ktx2": "image/ktx2",
}


def tipo_de(caminho):
    return TIPOS.get(os.path.splitext(caminho)[1].lower(), "application/octet-stream")


def arquivo_do_endereco(raiz, url):
    """O arquivo dentro de `raiz` para um endereço codice://sala/..., ou None (outro host,
    caminho que tenta sair da pasta, arquivo inexistente). A busca (?app) e o fragmento não
    contam."""
    partes = urlsplit(url)
    if partes.scheme != ESQUEMA or partes.netloc != HOST:
        return None
    caminho = unquote(partes.path or "/")
    if "\x00" in caminho or "\\" in caminho:
        return None
    caminho = posixpath.normpath("/" + caminho.lstrip("/"))
    if caminho == "/":
        caminho = "/index.html"
    partes_caminho = [p for p in caminho.split("/") if p]
    if any(p in (".", "..") or ":" in p for p in partes_caminho):
        return None
    raiz = os.path.abspath(raiz)
    alvo = os.path.abspath(os.path.join(raiz, *partes_caminho))
    if os.path.commonpath([raiz, alvo]) != raiz or not os.path.isfile(alvo):
        return None
    return alvo


# Endereços que não são arquivos do build: o app os gera na hora (capa e páginas dos PDFs do
# Acervo, desenhadas pelo PyMuPDF). codice://sala/_acervo/capa/<id>.png e
# codice://sala/_acervo/pagina/<id>/<n>.png?escala=1.5
PREFIXO_ACERVO = "/_acervo/"
ESCALA_MIN, ESCALA_MAX = 0.25, 4.0


def rota_do_acervo(url):
    """("capa", id), ("pagina", id, n, escala) ou None (não é do Acervo, ou é inválido). O id é
    o hash do livro (letras e números)."""
    partes = urlsplit(url)
    if partes.scheme != ESQUEMA or partes.netloc != HOST:
        return None
    caminho = unquote(partes.path or "")
    if not caminho.startswith(PREFIXO_ACERVO):
        return None
    pedacos = caminho[len(PREFIXO_ACERVO):].split("/")
    valido = lambda t: t.isascii() and t.isalnum() and len(t) <= 128   # noqa: E731
    if len(pedacos) == 2 and pedacos[0] == "capa" and pedacos[1].endswith(".png") and valido(pedacos[1][:-4]):
        return ("capa", pedacos[1][:-4])
    if len(pedacos) == 3 and pedacos[0] == "pagina" and valido(pedacos[1]) and pedacos[2].endswith(".png"):
        n = pedacos[2][:-4]
        if not n.isdigit() or int(n) < 1:
            return None
        escala = 1.0
        for par in (partes.query or "").split("&"):
            if par.startswith("escala="):
                try:
                    escala = float(par[7:])
                except ValueError:
                    return None
        if not (escala == escala) or escala in (float("inf"), float("-inf")):
            return None
        return ("pagina", pedacos[1], int(n), max(ESCALA_MIN, min(ESCALA_MAX, escala)))
    return None


def endereco_inicial(extra=None):
    """A página da sala; CODICE_SALA_QUERY (para medir e testar) acrescenta parâmetros, como
    "observatorio&estrelas=500&gpu"."""
    if extra is None:
        extra = os.environ.get("CODICE_SALA_QUERY", "")
    extra = extra.strip().lstrip("?&")
    return PAGINA + ("&" + extra if extra else "")


def endereco_permitido(url):
    """A página só pode pedir os próprios arquivos (codice://) e dados internos (data:,
    blob:). Nada de http(s), ws, file, ftp."""
    return urlsplit(url).scheme.lower() in ESQUEMAS_INTERNOS


def navegacao_permitida(url):
    """A página só navega dentro da própria sala (nem data:, nem about:)."""
    return urlsplit(url).scheme.lower() == ESQUEMA and urlsplit(url).netloc == HOST


# Trancas de rede do Chromium embutido, além do interceptador (que não vê todo pedido: na
# prática, navegações e pedidos http(s) da página passam direto por ele):
# - todo nome de host vira "não encontrado": nenhuma consulta de DNS sai;
# - todo pedido http(s)/ws vai para um proxy numa porta fechada, inclusive endereços numéricos
#   e o próprio computador (sem a exceção implícita do loopback);
# - sem os serviços de fundo do Chromium (atualização de componentes, relatórios, sincronia).
TRANCAS_DE_REDE = [
    "--host-resolver-rules=MAP * ~NOTFOUND",
    "--proxy-server=127.0.0.1:9",
    "--proxy-bypass-list=<-loopback>",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-domain-reliability",
    "--no-pings",
    "--disable-sync",
]


def flags_do_chromium(existentes=""):
    """As flags do Chromium com as trancas de rede (sem repetir as que já estão)."""
    partes = [existentes.strip()] if existentes.strip() else []
    for f in TRANCAS_DE_REDE:
        chave = f.split("=", 1)[0]
        if chave not in existentes:
            partes.append(f'"{f}"' if " " in f else f)
    return " ".join(partes)


def pasta_da_sala():
    """Onde está o build da sala (no .exe, dentro de sys._MEIPASS)."""
    from ..tema import asset
    return asset("sala")


def sala_disponivel(raiz=None):
    return os.path.isfile(os.path.join(raiz or pasta_da_sala(), "index.html"))
