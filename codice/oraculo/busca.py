"""Busca híbrida: palavras (FTS5) + significado (embeddings), combinadas por reciprocal rank
fusion (RRF). A consulta é expandida com o nome e os apelidos da entrada (cada um vira uma
busca a mais), para achar trechos em outro idioma ou que citam a entrada por outro nome.

Sem Ollama, cai para a busca só por palavras — e avisa.
"""

from .. import config
from ..biblioteca import indice
from . import campanha
from .ollama import OllamaErro
from .vetores import Matriz

RRF_K = 60
_matriz = Matriz()


def rrf(listas, k=RRF_K):
    """Funde listas ordenadas de chaves: nota = soma de 1 / (k + posição). Devolve [(chave, nota)]."""
    notas = {}
    for lista in listas:
        for pos, chave in enumerate(lista):
            notas[chave] = notas.get(chave, 0.0) + 1.0 / (k + pos + 1)
    return sorted(notas.items(), key=lambda kv: -kv[1])


def _materializar(con, chave, nota):
    origem, ref = chave
    if origem == "livro":
        r = con.execute("SELECT t.*, l.sigla, l.titulo FROM trechos t JOIN livros l ON l.id = t.livro_id "
                        "WHERE t.id = ?", (ref,)).fetchone()
    else:
        r = con.execute("SELECT * FROM campanha WHERE id = ?", (ref,)).fetchone()
    if r is None:
        return None
    item = dict(r)
    item.update(origem=origem, ref=ref, nota=nota)
    return item


def buscar(con, consulta, cliente=None, expansoes=(), fontes=("livros", "campanha"), livros_ids=None, k=12,
           por_lista=30):
    """Devolve (itens, aviso). Cada item: origem ("livro"/"campanha"), ref, texto, nota e os
    campos da origem (livro: livro_id, sigla, pag_ini, pag_fim, caminho; campanha: entrada_id,
    nome, tipo, sessao). aviso explica quando a parte semântica não pôde ser usada."""
    termos = [t for t in [consulta, *expansoes] if t and t.strip()]
    termos = list(dict.fromkeys(termos))
    listas = []
    for t in termos:
        if "livros" in fontes:
            listas.append([("livro", r["id"]) for r in indice.buscar(con, t, livros_ids, limite=por_lista)])
        if "campanha" in fontes:
            listas.append([("campanha", r["id"]) for r in campanha.buscar_fts(con, t, limite=por_lista)])

    aviso = ""
    if cliente is not None:
        modelo = config.obter("modelo_embeddings")
        try:
            _matriz.atualizar(con, modelo)
            if len(_matriz.ids):
                prefixo = config.prefixo_consulta(modelo)
                vetores = cliente.embeddings([prefixo + t for t in termos], modelo)
                origens = tuple(o for o, f in (("livro", "livros"), ("campanha", "campanha")) if f in fontes)
                for v in vetores:
                    listas.append([(o, r) for o, r, _ in _matriz.buscar(v, por_lista, origens, livros_ids)])
            else:
                aviso = "O índice semântico ainda está vazio: busca só por palavras."
        except OllamaErro as e:
            aviso = "Busca só por palavras (Ollama indisponível): " + str(e).split(". ")[0] + "."
    else:
        aviso = "Busca só por palavras."

    itens = []
    for chave, nota in rrf(listas)[:k]:
        item = _materializar(con, chave, nota)
        if item:
            itens.append(item)
    return itens, aviso


def citacao(item):
    """Texto curto da fonte: "[FRCS, p. 45]" ou "[Campanha: Mirt, Sessão 3]"."""
    if item["origem"] == "livro":
        p = item["pag_ini"] if item["pag_ini"] == item["pag_fim"] else f"{item['pag_ini']}–{item['pag_fim']}"
        return f"[{item['sigla']}, p. {p}]"
    detalhe = item["sessao"] or campanha.rotulo_tipo(item["tipo"])
    return f"[Campanha: {item['nome']}, {detalhe}]"
