"""Configurações locais do app (caminho do Tesseract, Ollama...), em config.json na pasta de
dados. Não fazem parte da campanha: não entram no histórico de versões nem no backup."""

import json
import os

from . import dados


def arquivo_config():
    return os.path.join(dados.data_dir(), "config.json")


def carregar():
    try:
        with open(arquivo_config(), encoding="utf-8") as f:
            cfg = json.load(f)
        return cfg if isinstance(cfg, dict) else {}
    except (OSError, ValueError):
        return {}


# Padrões do Oráculo (Ollama). Valem enquanto o usuário não mudar nas configurações.
# Modelos escolhidos em 02/10/2026 para uma RTX 3060 de 12 GB: conversa multilíngue que
# segue instruções e gera JSON, e embeddings multilíngues pequenos (PT acha trechos em EN).
PADROES = {
    "ollama_endereco": "http://localhost:11434",
    "modelo_conversa": "qwen3.5:9b",
    "modelo_embeddings": "qwen3-embedding:0.6b",
    "contexto_tokens": 16384,          # num_ctx: cabe na placa junto com os dois modelos
    "temperatura": 0.2,
    "manter_carregado": "15m",         # keep_alive do Ollama
}

# Instrução recomendada pela Qwen para a CONSULTA (os documentos vão sem prefixo).
PREFIXO_CONSULTA = {
    "qwen3-embedding": "Instruct: Given a question about a tabletop RPG setting, retrieve passages "
                       "that answer it\nQuery: ",
}


def obter(chave, padrao=None):
    cfg = carregar()
    if chave in cfg and cfg[chave] not in (None, ""):
        return cfg[chave]
    return PADROES.get(chave, padrao) if padrao is None else padrao


def prefixo_consulta(modelo):
    for nome, prefixo in PREFIXO_CONSULTA.items():
        if modelo and modelo.split(":")[0] == nome:
            return prefixo
    return ""


def definir(chave, valor):
    cfg = carregar()
    cfg[chave] = valor
    tmp = arquivo_config() + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)
    os.replace(tmp, arquivo_config())
