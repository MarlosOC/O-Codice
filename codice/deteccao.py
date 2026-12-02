"""Laços: relações nos dois sentidos, mesclagem e laços sugeridos (menções e
coocorrência por sessão). Funções puras, sem Qt — testadas em tests/test_deteccao.py."""

import itertools
import re

from .modelo import (COOCCURRENCE_MIN_SESSIONS, DEFAULT_RELATION, MENTION_MIN_LETTERS,
                     MENTION_SNIPPET_CHARS, RELATION_KEYS, RELATION_MAP, rel_type)
from .pj import derived_links, is_pj, pj_de
from .texto import natural_key as _natural_key
from .texto import normalize_session, normalize_text  # noqa: F401 (reexportadas)


def pair_key(id1, id2):
    return tuple(sorted((id1, id2)))


def _entry_index(entries):
    """(nome em minúsculas, categoria) -> entrada, como find_entry (o primeiro vence)."""
    index = {}
    for e in entries:
        index.setdefault(((e.get("name") or "").strip().lower(), e.get("category")), e)
    return index


def _resolve(index, rel):
    return index.get(((rel.get("name") or "").strip().lower(), rel.get("category")))


def merge_relation(related, new_rel):
    """Acrescenta um laço {name, category, type} à lista sem duplicar.
    Se o laço já existe como "ligado" e chega com um tipo específico, o tipo é
    atualizado. Retorna True se a lista mudou."""
    name = (new_rel.get("name") or "").strip()
    if not name:
        return False
    cat = new_rel.get("category")
    t = rel_type(new_rel)
    same = [r for r in related
            if (r.get("name") or "").strip().lower() == name.lower() and r.get("category") == cat]
    if any(rel_type(r) == t for r in same):
        return False
    if same and t == DEFAULT_RELATION:
        return False  # já existe com tipo específico; "ligado" não acrescenta nada
    for r in same:
        if rel_type(r) == DEFAULT_RELATION:
            r["type"] = t
            return True
    related.append({"name": name, "category": cat, "type": t})
    return True


def relations_of(entries, entry):
    """Todos os laços de uma entrada, nos dois sentidos, ordenados por tipo.
    Os declarados nela usam o rótulo direto; os declarados em outras entradas que
    apontam para ela usam o rótulo inverso. Cada item:
    {type, label, direction ("out"/"in"), other (entrada ou None), name, category}."""
    index = _entry_index(entries)
    result, seen = [], set()

    def add(t, label, direction, other, name, category):
        key = (label, other["id"] if other else (name.strip().lower(), category))
        if key not in seen:
            seen.add(key)
            result.append({"type": t, "label": label, "direction": direction,
                           "other": other, "name": name, "category": category})

    for r in entry.get("related", []):
        if not isinstance(r, dict) or not r.get("name"):
            continue
        target = _resolve(index, r)
        if target is entry:
            continue
        t = rel_type(r)
        add(t, RELATION_MAP[t]["label"], "out", target,
            target["name"] if target else r["name"], r.get("category"))

    for other in entries:
        if other is entry:
            continue
        for r in other.get("related", []):
            if isinstance(r, dict) and _resolve(index, r) is entry:
                t = rel_type(r)
                add(t, RELATION_MAP[t]["inverse"], "in", other, other["name"], other["category"])

    # laços derivados dos PJs (terra natal e filiações), nunca gravados em "related"
    def add_derivado(d, direction, other, name, category):
        n = len(result)
        if d["encerrada"]:
            label = ("ex-membro de" if direction == "out" else "teve como membro") +                 (f" ({d['periodo']})" if d["periodo"] else "")
        else:
            label = RELATION_MAP[d["type"]]["label" if direction == "out" else "inverse"]
        add(d["type"], label, direction, other, name, category)
        if len(result) > n:
            result[-1].update(derivado=True, encerrada=d["encerrada"])

    for d in derived_links(entry):
        target = _resolve(index, d)
        if target is not entry:
            add_derivado(d, "out", target, target["name"] if target else d["name"], d["category"])
    for other in entries:
        if other is not entry and is_pj(other):
            for d in derived_links(other):
                if _resolve(index, d) is entry:
                    add_derivado(d, "in", other, other["name"], other["category"])

    result.sort(key=lambda x: (RELATION_KEYS.index(x["type"]), x["direction"] == "in",
                               x.get("encerrada", False)))
    return result


def group_relations(rels):
    """[(rótulo, [laços...]), ...] na ordem em que os rótulos aparecem."""
    groups = {}
    for r in rels:
        groups.setdefault(r["label"], []).append(r)
    return list(groups.items())


def graph_edges(entries):
    """Arestas da Teia: uma por par de entradas cadastradas, com a cor do primeiro
    tipo específico declarado (qualquer um que não seja "ligado").
    Retorna ([(id1, id2), ...], {(id1, id2): tipo})."""
    index = _entry_index(entries)
    edges, types = [], {}
    for e in entries:
        ativos = [d for d in derived_links(e) if not d["encerrada"]]  # ex-membro não vira linha
        for rel in list(e.get("related", [])) + ativos:
            if not isinstance(rel, dict):
                continue
            target = _resolve(index, rel)
            if target and target["id"] != e["id"]:
                pair = pair_key(e["id"], target["id"])
                if pair not in types:
                    edges.append(pair)
                if types.get(pair, DEFAULT_RELATION) == DEFAULT_RELATION:
                    types[pair] = rel_type(rel)
    return edges, types


def _normalize_with_map(text):
    """Texto normalizado + para cada caractere dele, a posição no texto original."""
    out, positions = [], []
    for i, ch in enumerate(text):
        for c in normalize_text(ch):
            out.append(c)
            positions.append(i)
    return "".join(out), positions


def _snippet(text, start, end, width=MENTION_SNIPPET_CHARS):
    """Trecho de ~width caracteres em volta de text[start:end]."""
    pad = max(10, (width - (end - start)) // 2)
    s, e = max(0, start - pad), min(len(text), end + pad)
    piece = " ".join(text[s:e].split())
    return ("…" if s > 0 else "") + piece + ("…" if e < len(text) else "")


def _mention_terms(entries):
    """termo normalizado (nome ou apelido) -> {ids das entradas que ele nomeia}."""
    terms = {}
    for e in entries:
        for t in [e.get("name", "")] + list(e.get("aliases") or []):
            n = " ".join(normalize_text(t).split())
            if sum(ch.isalpha() for ch in n) >= MENTION_MIN_LETTERS:
                terms.setdefault(n, set()).add(e["id"])
    return terms


def mention_texts(entry):
    """Textos de uma entrada em que se procuram menções: [(texto, sessão), ...]."""
    texts = [(entry.get("summary") or "", "")]
    if is_pj(entry) and pj_de(entry)["historia"]:
        texts.append((pj_de(entry)["historia"], ""))
    texts += [(l.get("text") or "", l.get("session") or "")
              for l in entry.get("log", []) if isinstance(l, dict)]
    return texts


def find_mentions(entries):
    """Procura, nos textos de cada entrada A, nomes e apelidos das outras entradas
    (sem diferenciar maiúsculas/acentos, só palavra inteira).
    Retorna [{source, target, snippet, session}, ...]."""
    terms = _mention_terms(entries)
    if not terms:
        return []
    alternatives = [r"\s+".join(re.escape(w) for w in t.split())
                    for t in sorted(terms, key=len, reverse=True)]
    pattern = re.compile(r"(?<!\w)(" + "|".join(alternatives) + r")(?!\w)")

    found = []
    for a in entries:
        for text, session in mention_texts(a):
            if not text:
                continue
            norm, positions = _normalize_with_map(text)
            for m in pattern.finditer(norm):
                term = " ".join(m.group(1).split())
                for b_id in terms.get(term, ()):
                    if b_id == a["id"]:
                        continue
                    found.append({
                        "source": a["id"], "target": b_id, "session": session,
                        "snippet": _snippet(text, positions[m.start()], positions[m.end() - 1] + 1),
                    })
    return found


def find_cooccurrences(entries, min_sessions=COOCCURRENCE_MIN_SESSIONS):
    """Pares de entradas que têm registros no histórico em pelo menos
    min_sessions sessões em comum. Retorna [{a, b, sessions: [rótulos]}, ...]."""
    sessions = {}  # rótulo normalizado -> (rótulo como escrito da 1ª vez, {ids})
    for e in entries:
        for l in e.get("log", []):
            if not isinstance(l, dict):
                continue
            norm = normalize_session(l.get("session") or "")
            if norm:
                label, ids = sessions.setdefault(norm, (" ".join(l["session"].split()), set()))
                ids.add(e["id"])

    pairs = {}
    for label, ids in sessions.values():
        for a, b in itertools.combinations(sorted(ids), 2):
            pairs.setdefault((a, b), []).append(label)
    return [{"a": a, "b": b, "sessions": sorted(labels, key=_natural_key)}
            for (a, b), labels in pairs.items() if len(labels) >= min_sessions]


def connected_pairs(entries):
    """Pares de ids já ligados por algum laço, em qualquer direção."""
    index = _entry_index(entries)
    pairs = set()
    for e in entries:
        for r in list(e.get("related", [])) + derived_links(e):
            if isinstance(r, dict):
                target = _resolve(index, r)
                if target and target["id"] != e["id"]:
                    pairs.add(pair_key(e["id"], target["id"]))
    return pairs


def compute_suggestions(data):
    """Junta menções e coocorrências numa lista de sugestões, descartando pares
    já conectados, a própria entrada e as sugestões recusadas. Cada sugestão:
    {key, a, b, origin ("menção"/"coocorrência"/"ambas"), mentions, sessions}.
    Em menções, "a" é a entrada cujo texto citou "b"."""
    entries = [e for e in data.get("entries", []) if e.get("id")]
    by_id = {e["id"]: e for e in entries}
    skip = connected_pairs(entries)
    skip |= {pair_key(*p) for p in data.get("dismissed_suggestions", [])
             if isinstance(p, (list, tuple)) and len(p) == 2}

    suggestions = {}

    def get(a, b):
        key = pair_key(a, b)
        if key not in suggestions:
            suggestions[key] = {"key": key, "a": a, "b": b, "mentions": [], "sessions": []}
        return suggestions[key]

    for m in find_mentions(entries):
        if pair_key(m["source"], m["target"]) not in skip:
            get(m["source"], m["target"])["mentions"].append(m)

    for c in find_cooccurrences(entries):
        if pair_key(c["a"], c["b"]) in skip:
            continue
        a, b = sorted((c["a"], c["b"]), key=lambda i: normalize_text(by_id[i]["name"]))
        get(a, b)["sessions"] = c["sessions"]

    for s in suggestions.values():
        s["origin"] = ("ambas" if s["mentions"] and s["sessions"]
                       else "menção" if s["mentions"] else "coocorrência")
    order = {"ambas": 0, "menção": 1, "coocorrência": 2}
    resultado = sorted(suggestions.values(),
                       key=lambda s: (order[s["origin"]], -(len(s["mentions"]) + len(s["sessions"])),
                                      normalize_text(by_id[s["a"]]["name"]), normalize_text(by_id[s["b"]]["name"])))
    return resultado + sugestoes_dos_livros(data, entries, by_id)


def chave_sugestao_livro(a_id, nome, categoria):
    return ("livros", a_id, " ".join(normalize_text(nome).split()), categoria)


def sugestoes_dos_livros(data, entries=None, by_id=None):
    """Laços aprovados em "Segundo os livros", ainda pendentes (data["sugestoes_livros"]).
    O alvo pode ser uma entrada cadastrada (b = id) ou só um nome (b = None)."""
    entries = entries if entries is not None else [e for e in data.get("entries", []) if e.get("id")]
    by_id = by_id if by_id is not None else {e["id"]: e for e in entries}
    index = _entry_index(entries)
    ligados = connected_pairs(entries)
    dispensadas = {tuple(p) for p in data.get("dismissed_suggestions", [])
                   if isinstance(p, (list, tuple)) and len(p) == 4}
    saida, vistas = [], set()
    for i, s in enumerate(data.get("sugestoes_livros") or []):
        if not isinstance(s, dict) or s.get("a") not in by_id or not (s.get("nome") or "").strip():
            continue
        chave = chave_sugestao_livro(s["a"], s["nome"], s.get("categoria"))
        if chave in dispensadas or chave in vistas:
            continue
        alvo = _resolve(index, {"name": s["nome"], "category": s.get("categoria")})
        if alvo is not None and (alvo["id"] == s["a"] or pair_key(s["a"], alvo["id"]) in ligados):
            continue
        ja = any(isinstance(r, dict) and (r.get("name") or "").strip().lower() == s["nome"].strip().lower()
                 and r.get("category") == s.get("categoria") for r in by_id[s["a"]].get("related", []))
        if ja:
            continue
        vistas.add(chave)
        saida.append({"key": chave, "a": s["a"], "b": alvo["id"] if alvo else None,
                      "b_nome": alvo["name"] if alvo else s["nome"].strip(), "b_categoria": s.get("categoria"),
                      "origin": "livros", "tipo": s.get("type") or s.get("tipo"), "fonte": s.get("fonte") or {},
                      "mentions": [], "sessions": [], "indice": i})
    return saida
