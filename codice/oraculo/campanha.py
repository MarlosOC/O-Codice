"""Textos da campanha no índice de busca: resumos, crônicas, histórias de PJ e a camada canônica
("Segundo os livros"). Sincronização incremental por hash: só o que mudou é regravado (e, depois,
recebe embeddings novos)."""

import hashlib

from ..biblioteca.trechos import _partir
from ..modelo import category
from ..pj import is_pj, pj_de

TIPOS = {"resumo": "resumo", "cronica": "crônica", "historia": "história", "canon": "segundo os livros"}


def documentos(data):
    """[{chave, entrada_id, tipo, sessao, nome, texto}] de todas as entradas."""
    docs = []
    for e in data.get("entries", []):
        eid, nome = e.get("id"), (e.get("name") or "").strip()
        if not eid or not nome:
            continue

        def add(tipo, n, texto, sessao=""):
            texto = " ".join((texto or "").split())
            for i, pedaco in enumerate(_partir(texto) if texto else []):
                docs.append({"chave": f"{eid}:{tipo}:{n}:{i}", "entrada_id": eid, "tipo": tipo,
                             "sessao": sessao or "", "nome": nome, "texto": pedaco})

        add("resumo", 0, e.get("summary"))
        for n, l in enumerate(e.get("log", [])):
            if isinstance(l, dict):
                add("cronica", n, l.get("text"), l.get("session") or "")
        if is_pj(e):
            add("historia", 0, pj_de(e)["historia"])
        canon = e.get("canon") if isinstance(e.get("canon"), dict) else {}
        if canon.get("resumo"):
            add("canon", 0, canon["resumo"])
        for n, f in enumerate(canon.get("fatos") or []):
            if isinstance(f, dict):
                add("canon", n + 1, f.get("texto"))
    return docs


def texto_para_embedding(doc):
    """Com o nome e a categoria na frente: "Mirt (personagem, crônica — Sessão 2): ..."."""
    extra = TIPOS.get(doc["tipo"], doc["tipo"]) + (f" — {doc['sessao']}" if doc["sessao"] else "")
    return f"{doc['nome']} ({extra}): {doc['texto']}"


def _hash(doc):
    return hashlib.sha1(f"{doc['nome']}\x00{doc['sessao']}\x00{doc['texto']}".encode("utf-8")).hexdigest()


def sincronizar(con, data):
    """Deixa a tabela campanha igual aos dados. Devolve (inseridos, removidos)."""
    novos = {d["chave"]: d for d in documentos(data)}
    atuais = {r["chave"]: r["hash"] for r in con.execute("SELECT chave, hash FROM campanha")}
    remover = [c for c, h in atuais.items() if c not in novos or _hash(novos[c]) != h]
    inserir = [d for c, d in novos.items() if c not in atuais or c in remover]
    con.executemany("DELETE FROM campanha WHERE chave = ?", [(c,) for c in remover])
    con.executemany(
        "INSERT INTO campanha(chave, entrada_id, tipo, sessao, nome, texto, hash) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [(d["chave"], d["entrada_id"], d["tipo"], d["sessao"], d["nome"], d["texto"], _hash(d)) for d in inserir])
    con.commit()
    return len(inserir), len(remover)


def buscar_fts(con, consulta, limite=20):
    from ..biblioteca.indice import consulta_fts, _termos
    for modo in ("e", "ou"):
        expr = consulta_fts(consulta, modo)
        if not expr:
            return []
        linhas = [dict(r) for r in con.execute(
            "SELECT c.id, c.entrada_id, c.tipo, c.sessao, c.nome, c.texto, bm25(campanha_fts) AS pontos "
            "FROM campanha_fts JOIN campanha c ON c.id = campanha_fts.rowid "
            "WHERE campanha_fts MATCH ? ORDER BY pontos LIMIT ?", (expr, limite))]
        if linhas or len(_termos(consulta)) == 1:
            return linhas
    return []


def rotulo_tipo(tipo):
    return TIPOS.get(tipo, tipo)


def rotulo_entrada(con_dados, entrada_id):
    e = next((e for e in con_dados.get("entries", []) if e.get("id") == entrada_id), None)
    return f"{e['name']} ({category(e.get('category'))['label'].lower()})" if e else "?"
