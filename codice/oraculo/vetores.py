"""Índice semântico: embeddings de todos os trechos (livros e campanha), guardados no SQLite em
float16 e consultados com numpy (similaridade de cosseno = produto escalar de vetores normalizados).

Trocar o modelo de embeddings invalida todos os vetores: é preciso reindexar.
"""

import numpy as np

from ..biblioteca.trechos import previa  # noqa: F401 (reexportada para quem monta textos)
from .campanha import texto_para_embedding

LOTE = 32


def normalizar(v):
    v = np.asarray(v, dtype=np.float32)
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.where(n == 0, 1, n)


def texto_trecho_livro(linha):
    return (linha["caminho"] + "\n" if linha["caminho"] else "") + linha["texto"]


def pendentes(con, modelo, limite=LOTE):
    """Até `limite` textos ainda sem vetor deste modelo: [(origem, ref, texto)]."""
    out = []
    for r in con.execute(
            "SELECT t.id, t.caminho, t.texto FROM trechos t LEFT JOIN vetores v "
            "ON v.origem = 'livro' AND v.ref = t.id AND v.modelo = ? WHERE v.ref IS NULL LIMIT ?", (modelo, limite)):
        out.append(("livro", r["id"], texto_trecho_livro(r)))
    if len(out) < limite:
        for r in con.execute(
                "SELECT c.* FROM campanha c LEFT JOIN vetores v "
                "ON v.origem = 'campanha' AND v.ref = c.id AND v.modelo = ? WHERE v.ref IS NULL LIMIT ?",
                (modelo, limite - len(out))):
            out.append(("campanha", r["id"], texto_para_embedding(dict(r))))
    return out


def gravar(con, itens, vetores, modelo):
    mat = normalizar(vetores).astype(np.float16)
    con.executemany("INSERT OR REPLACE INTO vetores(origem, ref, modelo, dim, vetor) VALUES (?, ?, ?, ?, ?)",
                    [(o, ref, modelo, mat.shape[1], mat[i].tobytes()) for i, (o, ref, _) in enumerate(itens)])
    con.commit()


def contagem(con, modelo):
    """(com vetor deste modelo, total de textos indexáveis)."""
    total = con.execute("SELECT (SELECT COUNT(*) FROM trechos) + (SELECT COUNT(*) FROM campanha)").fetchone()[0]
    feitos = con.execute("SELECT COUNT(*) FROM vetores WHERE modelo = ?", (modelo,)).fetchone()[0]
    return feitos, total


def modelos_em_uso(con):
    return [r[0] for r in con.execute("SELECT DISTINCT modelo FROM vetores")]


def apagar_todos(con):
    con.execute("DELETE FROM vetores")
    con.commit()


def vetorizar_pendentes(con, cliente, modelo, cancelar=lambda: False, progresso=lambda feitos, total: None):
    """Gera embeddings para tudo o que falta, em lotes. Devolve quantos foram feitos."""
    feitos = 0
    while not cancelar():
        itens = pendentes(con, modelo)
        if not itens:
            break
        vetores = cliente.embeddings([t for _, _, t in itens], modelo)
        gravar(con, itens, vetores, modelo)
        feitos += len(itens)
        progresso(*contagem(con, modelo))
    return feitos


class Matriz:
    """Vetores carregados na memória (float16) para a consulta. Recarrega quando o índice muda."""

    def __init__(self):
        self.chave = None
        self.ids = []          # [(origem, ref)]
        self.livros = np.array([], dtype=object)
        self.mat = np.zeros((0, 0), dtype=np.float16)

    def atualizar(self, con, modelo):
        chave = (modelo,) + tuple(con.execute(
            "SELECT COUNT(*), COALESCE(SUM(ref), 0) FROM vetores WHERE modelo = ?", (modelo,)).fetchone())
        if chave == self.chave:
            return
        linhas = con.execute(
            "SELECT v.origem, v.ref, v.dim, v.vetor, t.livro_id FROM vetores v "
            "LEFT JOIN trechos t ON v.origem = 'livro' AND t.id = v.ref WHERE v.modelo = ?", (modelo,)).fetchall()
        self.ids = [(r["origem"], r["ref"]) for r in linhas]
        self.livros = np.array([r["livro_id"] for r in linhas], dtype=object)
        if linhas:
            self.mat = np.vstack([np.frombuffer(r["vetor"], dtype=np.float16) for r in linhas])
        else:
            self.mat = np.zeros((0, 0), dtype=np.float16)
        self.chave = chave

    def buscar(self, consulta_vetor, k=30, origens=("livro", "campanha"), livros_ids=None):
        """[(origem, ref, similaridade)] dos k mais parecidos."""
        if not len(self.ids):
            return []
        q = normalizar(consulta_vetor).astype(np.float32)
        if q.shape[-1] != self.mat.shape[1]:
            return []
        notas = self.mat.astype(np.float32) @ q
        mascara = np.array([o in origens for o, _ in self.ids])
        if livros_ids is not None:
            mascara &= np.array([o != "livro" or lid in set(livros_ids) for (o, _), lid in zip(self.ids, self.livros)])
        notas = np.where(mascara, notas, -np.inf)
        melhores = np.argsort(-notas)[:k]
        return [(*self.ids[i], float(notas[i])) for i in melhores if np.isfinite(notas[i])]
