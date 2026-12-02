"""Índice da biblioteca em SQLite: catálogo de livros, status de cada página (para retomar a
indexação de onde parou), trechos e busca por palavras com FTS5 (sem diferenciar acentos).

Cada thread abre a sua própria conexão (conectar()); o modo WAL deixa a interface ler enquanto
a indexação escreve.
"""

import json
import os
import re
import sqlite3

from .. import dados
from ..texto import normalize_text

VERSAO_ESQUEMA = 1

ESQUEMA = """
CREATE TABLE IF NOT EXISTS meta (chave TEXT PRIMARY KEY, valor TEXT);
CREATE TABLE IF NOT EXISTS livros (
    id TEXT PRIMARY KEY,            -- início do sha256 do arquivo (evita duplicatas)
    titulo TEXT NOT NULL,
    sigla TEXT NOT NULL,
    idioma TEXT NOT NULL,           -- "pt" ou "en"
    arquivo TEXT NOT NULL,          -- nome do PDF dentro de biblioteca/livros
    nome_original TEXT,
    paginas INTEGER NOT NULL,
    adicionado_em TEXT,
    status TEXT NOT NULL DEFAULT 'pendente',   -- pendente | indexando | indexado | cancelado | erro
    analise TEXT,                   -- JSON: cabeçalhos/rodapés repetidos e estilo das fontes
    sem_texto INTEGER NOT NULL DEFAULT 0,
    com_ocr INTEGER NOT NULL DEFAULT 0,
    erro TEXT
);
CREATE TABLE IF NOT EXISTS paginas (
    livro_id TEXT NOT NULL,
    num INTEGER NOT NULL,           -- 1 = primeira página
    status TEXT NOT NULL DEFAULT 'pendente',   -- pendente | texto | ocr | sem_texto
    elementos TEXT,                 -- JSON da extração (títulos e parágrafos)
    PRIMARY KEY (livro_id, num)
);
CREATE TABLE IF NOT EXISTS trechos (
    id INTEGER PRIMARY KEY,
    livro_id TEXT NOT NULL,
    ordem INTEGER NOT NULL,
    pag_ini INTEGER NOT NULL,
    pag_fim INTEGER NOT NULL,
    caminho TEXT NOT NULL DEFAULT '',
    idioma TEXT NOT NULL,
    texto TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS trechos_livro ON trechos(livro_id, ordem);
CREATE VIRTUAL TABLE IF NOT EXISTS trechos_fts USING fts5(
    texto, caminho, content='trechos', content_rowid='id',
    tokenize='unicode61 remove_diacritics 2'
);
CREATE TRIGGER IF NOT EXISTS trechos_ai AFTER INSERT ON trechos BEGIN
    INSERT INTO trechos_fts(rowid, texto, caminho) VALUES (new.id, new.texto, new.caminho);
END;
CREATE TRIGGER IF NOT EXISTS trechos_ad AFTER DELETE ON trechos BEGIN
    INSERT INTO trechos_fts(trechos_fts, rowid, texto, caminho) VALUES ('delete', old.id, old.texto, old.caminho);
END;

-- Textos da campanha (resumos, crônicas, histórias de PJ, camada canônica), para a busca
-- híbrida e o Oráculo. Cópia derivada dos dados: sincronizada por hash, fora do histórico.
CREATE TABLE IF NOT EXISTS campanha (
    id INTEGER PRIMARY KEY,
    chave TEXT NOT NULL UNIQUE,     -- entrada:tipo:n
    entrada_id TEXT NOT NULL,
    tipo TEXT NOT NULL,             -- resumo | cronica | historia | canon
    sessao TEXT NOT NULL DEFAULT '',
    nome TEXT NOT NULL,
    texto TEXT NOT NULL,
    hash TEXT NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS campanha_fts USING fts5(
    texto, nome, content='campanha', content_rowid='id', tokenize='unicode61 remove_diacritics 2'
);
CREATE TRIGGER IF NOT EXISTS campanha_ai AFTER INSERT ON campanha BEGIN
    INSERT INTO campanha_fts(rowid, texto, nome) VALUES (new.id, new.texto, new.nome);
END;
CREATE TRIGGER IF NOT EXISTS campanha_ad AFTER DELETE ON campanha BEGIN
    INSERT INTO campanha_fts(campanha_fts, rowid, texto, nome) VALUES ('delete', old.id, old.texto, old.nome);
END;

-- Embeddings (índice semântico): um vetor por trecho de livro ou texto da campanha.
CREATE TABLE IF NOT EXISTS vetores (
    origem TEXT NOT NULL,           -- livro | campanha
    ref INTEGER NOT NULL,           -- trechos.id ou campanha.id
    modelo TEXT NOT NULL,
    dim INTEGER NOT NULL,
    vetor BLOB NOT NULL,            -- float16, normalizado
    PRIMARY KEY (origem, ref)
);
CREATE TRIGGER IF NOT EXISTS trechos_ad_vetor AFTER DELETE ON trechos BEGIN
    DELETE FROM vetores WHERE origem = 'livro' AND ref = old.id;
END;
CREATE TRIGGER IF NOT EXISTS campanha_ad_vetor AFTER DELETE ON campanha BEGIN
    DELETE FROM vetores WHERE origem = 'campanha' AND ref = old.id;
END;
"""


def pasta_biblioteca():
    d = os.path.join(dados.data_dir(), "biblioteca")
    os.makedirs(os.path.join(d, "livros"), exist_ok=True)
    os.makedirs(os.path.join(d, "capas"), exist_ok=True)
    return d


def arquivo_indice():
    return os.path.join(pasta_biblioteca(), "indice.sqlite3")


def conectar(caminho=None):
    con = sqlite3.connect(caminho or arquivo_indice(), timeout=30)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("PRAGMA foreign_keys=ON")
    con.executescript(ESQUEMA)
    con.execute("INSERT OR IGNORE INTO meta(chave, valor) VALUES ('versao', ?)", (str(VERSAO_ESQUEMA),))
    con.commit()
    return con


# ---------------------------------------------------------------------------
# Livros
# ---------------------------------------------------------------------------

def livros(con):
    return [dict(r) for r in con.execute("SELECT * FROM livros ORDER BY titulo COLLATE NOCASE")]


def livro(con, livro_id):
    r = con.execute("SELECT * FROM livros WHERE id = ?", (livro_id,)).fetchone()
    return dict(r) if r else None


def inserir_livro(con, registro):
    campos = ("id", "titulo", "sigla", "idioma", "arquivo", "nome_original", "paginas", "adicionado_em")
    con.execute(f"INSERT INTO livros({', '.join(campos)}) VALUES ({', '.join('?' * len(campos))})",
                [registro[c] for c in campos])
    con.executemany("INSERT INTO paginas(livro_id, num) VALUES (?, ?)",
                    [(registro["id"], n) for n in range(1, registro["paginas"] + 1)])
    con.commit()


def atualizar_livro(con, livro_id, **campos):
    if not campos:
        return
    con.execute(f"UPDATE livros SET {', '.join(f'{k} = ?' for k in campos)} WHERE id = ?",
                [*campos.values(), livro_id])
    con.commit()


def apagar_livro(con, livro_id):
    con.execute("DELETE FROM trechos WHERE livro_id = ?", (livro_id,))
    con.execute("DELETE FROM paginas WHERE livro_id = ?", (livro_id,))
    con.execute("DELETE FROM livros WHERE id = ?", (livro_id,))
    con.commit()


def zerar_indexacao(con, livro_id):
    """Reindexar: tudo volta a "pendente" (a análise do documento também é refeita)."""
    con.execute("DELETE FROM trechos WHERE livro_id = ?", (livro_id,))
    con.execute("UPDATE paginas SET status = 'pendente', elementos = NULL WHERE livro_id = ?", (livro_id,))
    con.execute("UPDATE livros SET status = 'pendente', analise = NULL, sem_texto = 0, com_ocr = 0, "
                "erro = NULL WHERE id = ?", (livro_id,))
    con.commit()


def contagem_paginas(con, livro_id):
    """{"pendente": n, "texto": n, "ocr": n, "sem_texto": n}"""
    out = {"pendente": 0, "texto": 0, "ocr": 0, "sem_texto": 0}
    for r in con.execute("SELECT status, COUNT(*) c FROM paginas WHERE livro_id = ? GROUP BY status", (livro_id,)):
        out[r["status"]] = r["c"]
    return out


def paginas_pendentes(con, livro_id):
    return [r["num"] for r in con.execute(
        "SELECT num FROM paginas WHERE livro_id = ? AND status = 'pendente' ORDER BY num", (livro_id,))]


def gravar_pagina(con, livro_id, num, status, elementos):
    con.execute("UPDATE paginas SET status = ?, elementos = ? WHERE livro_id = ? AND num = ?",
                (status, json.dumps(elementos, ensure_ascii=False), livro_id, num))
    con.commit()


def elementos_das_paginas(con, livro_id):
    return [(r["num"], json.loads(r["elementos"] or "[]")) for r in con.execute(
        "SELECT num, elementos FROM paginas WHERE livro_id = ? ORDER BY num", (livro_id,))]


def gravar_trechos(con, livro_id, trechos):
    con.execute("DELETE FROM trechos WHERE livro_id = ?", (livro_id,))
    con.executemany(
        "INSERT INTO trechos(livro_id, ordem, pag_ini, pag_fim, caminho, idioma, texto) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [(livro_id, i, t["pag_ini"], t["pag_fim"], t["caminho"], t["idioma"], t["texto"])
         for i, t in enumerate(trechos)])
    con.commit()


def trechos_do_livro(con, livro_id):
    return [dict(r) for r in con.execute(
        "SELECT * FROM trechos WHERE livro_id = ? ORDER BY ordem", (livro_id,))]


# ---------------------------------------------------------------------------
# Busca por palavras (FTS5)
# ---------------------------------------------------------------------------

def _termos(consulta):
    return [t for t in re.findall(r"\w+", normalize_text(consulta)) if len(t) > 1 or t.isdigit()]


def consulta_fts(consulta, modo="e"):
    """Monta a expressão FTS5: termos entre aspas (sem operadores do usuário), unidos por
    AND ("e") ou OR ("ou"). Último termo com prefixo (busca enquanto digita)."""
    termos = _termos(consulta)
    if not termos:
        return ""
    partes = [f'"{t}"' for t in termos[:-1]] + [f'"{termos[-1]}"*']
    return (" OR " if modo == "ou" else " ").join(partes)


def buscar(con, consulta, livros_ids=None, limite=20):
    """Trechos que casam com a consulta, do mais relevante para o menos (BM25).
    Primeiro exige todos os termos; se nada aparecer, aceita qualquer um."""
    for modo in ("e", "ou"):
        expr = consulta_fts(consulta, modo)
        if not expr:
            return []
        sql = ("SELECT t.id, t.livro_id, t.pag_ini, t.pag_fim, t.caminho, t.idioma, t.texto, "
               "bm25(trechos_fts) AS pontos, "
               "snippet(trechos_fts, 0, '[', ']', '…', 18) AS destaque "
               "FROM trechos_fts JOIN trechos t ON t.id = trechos_fts.rowid "
               "WHERE trechos_fts MATCH ?")
        params = [expr]
        if livros_ids:
            sql += f" AND t.livro_id IN ({', '.join('?' * len(livros_ids))})"
            params += list(livros_ids)
        sql += " ORDER BY pontos LIMIT ?"
        params.append(limite)
        linhas = [dict(r) for r in con.execute(sql, params)]
        if linhas or len(_termos(consulta)) == 1:
            return linhas
    return []
