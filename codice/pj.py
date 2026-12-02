"""Personagens de Jogadores: o objeto opcional "pj" de uma entrada e os laços que ele gera.

Os laços de um PJ (terra natal e filiações) são DERIVADOS: calculados a partir do "pj"
a cada vez, nunca gravados em "related". Funções puras, sem Qt.
"""

from .modelo import CAT_MAP, PJ_CATEGORY, PJ_FILIACAO_CATEGORIA_PADRAO
from .texto import natural_key, normalize_session, normalize_text

CAMPOS_TEXTO = ("raca", "classe", "nascimento", "historia")


def is_pj(entry):
    return isinstance(entry, dict) and entry.get("category") == PJ_CATEGORY


def pj_de(entry):
    """O "pj" de uma entrada com todos os campos (vazios quando ausentes)."""
    bruto = entry.get("pj") if isinstance(entry, dict) else None
    bruto = bruto if isinstance(bruto, dict) else {}
    pj = {c: str(bruto.get(c) or "").strip() for c in CAMPOS_TEXTO}
    pj["filiacoes"] = [limpar_filiacao(f) for f in bruto.get("filiacoes") or [] if isinstance(f, dict)]
    pj["filiacoes"] = [f for f in pj["filiacoes"] if f["name"]]
    return pj


def limpar_filiacao(f):
    cat = f.get("category")
    return {
        "name": " ".join(str(f.get("name") or "").split()),
        "category": cat if cat in CAT_MAP else PJ_FILIACAO_CATEGORIA_PADRAO,
        "desde": str(f.get("desde") or "").strip(),
        "ate": str(f.get("ate") or "").strip(),
        "nota": str(f.get("nota") or "").strip(),
    }


def filiacao_ativa(f):
    return not f.get("ate")


def periodo(f):
    """Texto do período de uma filiação: "sessões 3 a 9", "desde Sessão 3", "até Sessão 9"."""
    desde, ate = f.get("desde"), f.get("ate")
    if desde and ate:
        return f"sessões {_sem_prefixo(desde)} a {_sem_prefixo(ate)}" if _mesmo_prefixo(desde, ate) \
            else f"{desde} a {ate}"
    if ate:
        return f"até {ate}"
    if desde:
        return f"desde {desde}"
    return ""


def _sem_prefixo(rotulo):
    partes = rotulo.split()
    return partes[-1] if len(partes) > 1 and partes[-1][:1].isdigit() else rotulo


def _mesmo_prefixo(a, b):
    pa, pb = a.split(), b.split()
    return (len(pa) > 1 and len(pb) > 1 and pa[-1][:1].isdigit() and pb[-1][:1].isdigit()
            and normalize_text(" ".join(pa[:-1])) == normalize_text(" ".join(pb[:-1])))


def derived_links(entry):
    """Laços derivados de um PJ: [{name, category, type, encerrada, periodo}].
    - nascimento -> "natural" (natural de / terra natal de)
    - filiação ativa -> "membro" (membro de / tem como membro)
    - filiação encerrada -> "membro" com encerrada=True (só na ficha, não na Teia)"""
    if not is_pj(entry):
        return []
    pj = pj_de(entry)
    links = []
    if pj["nascimento"]:
        links.append({"name": pj["nascimento"], "category": "local", "type": "natural",
                      "encerrada": False, "periodo": ""})
    for f in pj["filiacoes"]:
        links.append({"name": f["name"], "category": f["category"], "type": "membro",
                      "encerrada": not filiacao_ativa(f), "periodo": periodo(f)})
    return links


def _chave_filiacao(f):
    return (normalize_text(f["name"]), f["category"], normalize_session(f["desde"]))


def merge_pj(existente, novo):
    """Mescla um "pj" importado num existente (devolve o resultado, sem alterar os
    argumentos). Campos vazios não apagam os existentes; filiações se somam sem duplicar
    (mesmo alvo + mesmo "desde" = mesma filiação, que só tem campos vazios preenchidos)."""
    base = pj_de({"pj": existente})
    chegou = pj_de({"pj": novo})
    for c in CAMPOS_TEXTO:
        if chegou[c]:
            base[c] = chegou[c]
    por_chave = {_chave_filiacao(f): f for f in base["filiacoes"]}
    for f in chegou["filiacoes"]:
        atual = por_chave.get(_chave_filiacao(f))
        if atual is None:
            base["filiacoes"].append(f)
            por_chave[_chave_filiacao(f)] = f
        else:
            for c in ("ate", "nota"):
                if f[c] and not atual[c]:
                    atual[c] = f[c]
    return base


def valores_usados(entries, campo):
    """Valores já usados num campo de texto dos PJs (para autocompletar), sem repetir."""
    vistos, out = set(), []
    for e in entries:
        if is_pj(e):
            v = pj_de(e)[campo]
            if v and normalize_text(v) not in vistos:
                vistos.add(normalize_text(v))
                out.append(v)
    return sorted(out, key=normalize_text)


def sessoes_conhecidas(entries):
    """Rótulos de sessão já usados no códice (históricos e filiações), sem repetir,
    em ordem natural ("Sessão 2" antes de "Sessão 10")."""
    rotulos = {}
    for e in entries:
        for l in e.get("log", []):
            if isinstance(l, dict) and (l.get("session") or "").strip():
                rotulos.setdefault(normalize_session(l["session"]), " ".join(l["session"].split()))
        if is_pj(e):
            for f in pj_de(e)["filiacoes"]:
                for c in ("desde", "ate"):
                    if f[c]:
                        rotulos.setdefault(normalize_session(f[c]), f[c])
    return sorted(rotulos.values(), key=natural_key)


def ultima_sessao(entries):
    sessoes = sessoes_conhecidas(entries)
    return sessoes[-1] if sessoes else ""
