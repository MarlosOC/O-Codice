"""Cliente mínimo da API do Ollama (só biblioteca padrão: urllib + json).

Só aceita endereços desta máquina (localhost / 127.0.0.1 / ::1): o app não fala com nenhum
outro servidor. As respostas em streaming chegam como linhas de JSON.
"""

import json
import urllib.error
import urllib.parse
import urllib.request

from .. import config

HOSTS_LOCAIS = {"localhost", "127.0.0.1", "::1", "[::1]"}

# sem proxy: a conexão vai direto ao Ollama local, nunca por outro servidor
_ABRIR = urllib.request.build_opener(urllib.request.ProxyHandler({})).open

COMO_INSTALAR = (
    "O Oráculo usa o Ollama, que roda os modelos de linguagem no seu próprio computador. "
    "Instale-o em ollama.com/download (Windows), deixe-o aberto e, em \"Configurar Oráculo\", "
    "clique em \"Baixar modelos recomendados\"."
)


class OllamaErro(Exception):
    """Falha ao falar com o Ollama, com uma mensagem pronta para mostrar."""


class OllamaIndisponivel(OllamaErro):
    pass


def validar_endereco(endereco):
    """Normaliza o endereço e recusa qualquer host que não seja esta máquina."""
    endereco = (endereco or "").strip().rstrip("/")
    if "://" not in endereco:
        endereco = "http://" + endereco
    partes = urllib.parse.urlsplit(endereco)
    if partes.scheme not in ("http", "https"):
        raise OllamaErro("O endereço do Ollama precisa começar com http://")
    if (partes.hostname or "").lower() not in HOSTS_LOCAIS:
        raise OllamaErro("Por segurança, o Códice só conversa com um Ollama rodando neste computador "
                         "(localhost). Use, por exemplo, http://localhost:11434")
    return f"{partes.scheme}://{partes.netloc}"


class Cliente:
    def __init__(self, endereco=None, timeout=600):
        self.endereco = validar_endereco(endereco or config.obter("ollama_endereco"))
        self.timeout = timeout

    # ---- transporte
    def _requisicao(self, caminho, corpo=None, metodo=None, timeout=None):
        dados = json.dumps(corpo).encode("utf-8") if corpo is not None else None
        req = urllib.request.Request(self.endereco + caminho, data=dados, method=metodo or ("POST" if dados else "GET"),
                                     headers={"Content-Type": "application/json"})
        try:
            return _ABRIR(req, timeout=timeout or self.timeout)
        except urllib.error.HTTPError as e:
            try:
                detalhe = json.loads(e.read().decode("utf-8")).get("error", "")
            except Exception:
                detalhe = ""
            if e.code == 404 and "not found" in detalhe:
                raise OllamaErro(f"Modelo não encontrado no Ollama: {detalhe}. Baixe-o em \"Configurar Oráculo\".")
            raise OllamaErro(f"O Ollama respondeu com erro {e.code}: {detalhe or e.reason}")
        except (urllib.error.URLError, ConnectionError, TimeoutError, OSError) as e:
            raise OllamaIndisponivel(f"Não consegui falar com o Ollama em {self.endereco} ({getattr(e, 'reason', e)}). "
                                     + COMO_INSTALAR)

    def _json(self, caminho, corpo=None, timeout=None):
        with self._requisicao(caminho, corpo, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))

    def _linhas(self, caminho, corpo, cancelar=lambda: False):
        """Itera as linhas JSON de uma resposta em streaming (para no meio se cancelar())."""
        with self._requisicao(caminho, corpo) as r:
            for linha in r:
                if cancelar():
                    return
                linha = linha.strip()
                if not linha:
                    continue
                dado = json.loads(linha.decode("utf-8"))
                if dado.get("error"):
                    raise OllamaErro(f"Erro do Ollama: {dado['error']}")
                yield dado

    # ---- API
    def versao(self, timeout=4):
        return self._json("/api/version", timeout=timeout).get("version", "?")

    def modelos(self):
        """[{"nome", "tamanho_gb", "familia"}] dos modelos instalados."""
        out = []
        for m in self._json("/api/tags", timeout=15).get("models", []):
            out.append({"nome": m.get("name") or m.get("model"),
                        "tamanho_gb": round((m.get("size") or 0) / 1e9, 1),
                        "familia": (m.get("details") or {}).get("family", "")})
        return sorted(out, key=lambda m: m["nome"])

    def baixar(self, modelo, progresso=lambda status, feito, total: None, cancelar=lambda: False):
        """Baixa um modelo (/api/pull), avisando o progresso. Devolve True se terminou."""
        for d in self._linhas("/api/pull", {"model": modelo, "stream": True}, cancelar):
            progresso(d.get("status", ""), d.get("completed") or 0, d.get("total") or 0)
            if d.get("status") == "success":
                return True
        return False

    def embeddings(self, textos, modelo=None):
        """Vetores (listas de float) para cada texto, na mesma ordem."""
        if not textos:
            return []
        corpo = {"model": modelo or config.obter("modelo_embeddings"), "input": list(textos), "truncate": True,
                 "keep_alive": config.obter("manter_carregado")}
        vetores = self._json("/api/embed", corpo).get("embeddings")
        if not vetores or len(vetores) != len(textos):
            raise OllamaErro("O Ollama não devolveu os embeddings esperados (o modelo é de embeddings?).")
        return vetores

    def conversar(self, mensagens, modelo=None, formato=None, temperatura=None, contexto=None,
                  cancelar=lambda: False):
        """Conversa em streaming: gera os pedaços de texto da resposta conforme chegam.
        formato: um JSON Schema (saída estruturada) ou None (texto livre)."""
        corpo = {
            "model": modelo or config.obter("modelo_conversa"),
            "messages": mensagens,
            "stream": True,
            "think": False,     # sem "pensamento": resposta direta (e o JSON não vem misturado)
            "keep_alive": config.obter("manter_carregado"),
            "options": {"temperature": config.obter("temperatura") if temperatura is None else temperatura,
                        "num_ctx": int(contexto or config.obter("contexto_tokens"))},
        }
        if formato is not None:
            corpo["format"] = formato
        for d in self._linhas("/api/chat", corpo, cancelar):
            pedaco = (d.get("message") or {}).get("content", "")
            if pedaco:
                yield pedaco
            if d.get("done"):
                return

    def conversar_tudo(self, mensagens, **kw):
        return "".join(self.conversar(mensagens, **kw))


def estado(endereco=None):
    """{"ok": bool, "versao", "mensagem", "modelos": [...]} — para a tela de configurações."""
    try:
        c = Cliente(endereco)
        v = c.versao()
        modelos = c.modelos()
        return {"ok": True, "versao": v, "modelos": modelos,
                "mensagem": f"Ollama {v} respondendo em {c.endereco} · {len(modelos)} modelo(s) instalado(s)"}
    except OllamaErro as e:
        return {"ok": False, "versao": None, "modelos": [], "mensagem": str(e)}


def modelo_instalado(nome, modelos):
    """O nome bate com algum instalado? ("qwen3.5:9b" ou "qwen3.5" = "qwen3.5:latest")."""
    nomes = {m["nome"] for m in modelos}
    return nome in nomes or (":" not in nome and f"{nome}:latest" in nomes)
