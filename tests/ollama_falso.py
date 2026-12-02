"""Ollama simulado para os testes: um servidor HTTP local com /api/version, /api/tags,
/api/pull, /api/embed e /api/chat. Embeddings determinísticos: palavras sinônimas em
português e inglês caem no mesmo "conceito", então a busca entre idiomas pode ser testada."""

import hashlib
import json
import math
import re
import threading
import unicodedata
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DIM = 64
CONCEITOS = [
    {"waterdeep", "aguas", "profundas"},
    {"zhentarim", "zhents"},
    {"harpers", "harpistas", "harpista"},
    {"goblin", "goblins"},
    {"dragon", "dragons", "dragao", "dragoes", "dragoes"},
    {"tavern", "taverna", "yawning", "bocejante", "portal"},
    {"lords", "lordes", "masked", "mascarados", "ruled", "governa", "governada", "governam", "rule"},
    {"undermountain", "montanha"},
]


def _norm(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s.lower()) if not unicodedata.combining(c))


def vetor(texto):
    v = [0.0] * DIM
    for p in re.findall(r"[a-z]+", _norm(texto)):
        for i, c in enumerate(CONCEITOS):
            if p in c:
                v[i] += 3.0
                break
        else:
            if len(p) > 3:
                v[10 + int(hashlib.md5(p.encode()).hexdigest(), 16) % (DIM - 10)] += 0.3
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return [x / n for x in v]


class OllamaFalso:
    def __init__(self):
        self.modelos = [{"name": "qwen3.5:9b", "model": "qwen3.5:9b", "size": 6_600_000_000, "details": {"family": "qwen35"}},
                        {"name": "qwen3-embedding:0.6b", "model": "qwen3-embedding:0.6b", "size": 639_000_000,
                         "details": {"family": "qwen3"}}]
        self.resposta_chat = lambda corpo: "Resposta simulada."   # pode ser trocada nos testes
        self.pedidos = []                                          # (rota, corpo) recebidos
        self.servidor = ThreadingHTTPServer(("127.0.0.1", 0), self._handler())
        self.servidor.handle_error = lambda *a: None   # cliente que cancela no meio do streaming
        self.endereco = f"http://127.0.0.1:{self.servidor.server_address[1]}"
        threading.Thread(target=self.servidor.serve_forever, daemon=True).start()

    def fechar(self):
        self.servidor.shutdown()
        self.servidor.server_close()

    def _handler(self):
        falso = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def _enviar(self, obj, status=200):
                dados = json.dumps(obj).encode()
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(dados)))
                self.end_headers()
                self.wfile.write(dados)

            def _stream(self, objs):
                self.send_response(200)
                self.send_header("Content-Type", "application/x-ndjson")
                self.end_headers()
                for o in objs:
                    self.wfile.write((json.dumps(o) + "\n").encode())
                    self.wfile.flush()

            def do_GET(self):
                falso.pedidos.append((self.path, None))
                if self.path == "/api/version":
                    self._enviar({"version": "0.0-falso"})
                elif self.path == "/api/tags":
                    self._enviar({"models": falso.modelos})
                else:
                    self._enviar({"error": "rota desconhecida"}, 404)

            def do_POST(self):
                corpo = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
                falso.pedidos.append((self.path, corpo))
                if self.path == "/api/embed":
                    if corpo["model"] not in {m["name"] for m in falso.modelos}:
                        return self._enviar({"error": f"model '{corpo['model']}' not found"}, 404)
                    self._enviar({"embeddings": [vetor(t) for t in corpo["input"]]})
                elif self.path == "/api/pull":
                    nome = corpo["model"]
                    self._stream([{"status": "pulling manifest"},
                                  {"status": "downloading", "total": 100, "completed": 50},
                                  {"status": "downloading", "total": 100, "completed": 100},
                                  {"status": "success"}])
                    falso.modelos.append({"name": nome, "model": nome, "size": 1, "details": {}})
                elif self.path == "/api/chat":
                    texto = falso.resposta_chat(corpo)
                    pedacos = [texto[i:i + 7] for i in range(0, len(texto), 7)] or [""]
                    self._stream([{"message": {"role": "assistant", "content": p}, "done": False} for p in pedacos]
                                 + [{"message": {"role": "assistant", "content": ""}, "done": True}])
                else:
                    self._enviar({"error": "rota desconhecida"}, 404)

        return H
