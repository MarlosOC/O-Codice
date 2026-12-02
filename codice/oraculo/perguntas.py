"""Oráculo: perguntas livres respondidas SÓ com base nos trechos recuperados (campanha e livros).

O modelo cita os trechos por rótulos curtos (C1, C2… da campanha; L1, L2… dos livros). O código
troca cada rótulo por uma citação legível e clicável — [Campanha: Mirt, Sessão 3] ou [CST, p. 7] —
e some com rótulos que não foram enviados (citação inventada). Funções puras, sem Qt.
"""

import html
import re

from ..deteccao import _mention_terms
from ..texto import normalize_text
from .segundo_os_livros import CHARS_POR_TOKEN

MAX_TROCAS_HISTORICO = 4       # últimas perguntas e respostas mandadas junto, para o contexto
RESERVA_TOKENS = 3000
NAO_ENCONTREI = ("Não encontrei nada sobre isso na sua campanha nem nos livros da biblioteca. "
                 "Tente outras palavras, inclua o nome de uma entrada, ou confira se os livros já foram indexados.")


def rotular(itens):
    """Rótulos C1.. (campanha) e L1.. (livros), na ordem de relevância."""
    nc = nl = 0
    saida = []
    for it in itens:
        if it["origem"] == "campanha":
            nc += 1
            saida.append(dict(it, rotulo=f"C{nc}"))
        else:
            nl += 1
            saida.append(dict(it, rotulo=f"L{nl}"))
    return saida


def citacao_legivel(it):
    if it["origem"] == "livro":
        p = it["pag_ini"] if it["pag_ini"] == it["pag_fim"] else f"{it['pag_ini']}–{it['pag_fim']}"
        return f"{it['sigla']}, p. {p}"
    detalhe = it.get("sessao") or {"resumo": "resumo", "cronica": "crônica", "historia": "história",
                                   "canon": "segundo os livros"}.get(it.get("tipo"), it.get("tipo", ""))
    return f"Campanha: {it['nome']}, {detalhe}"


def caber(itens, contexto_tokens, historico_chars=0):
    limite = max(2000, int((contexto_tokens - RESERVA_TOKENS) * CHARS_POR_TOKEN) - historico_chars)
    usados, total = [], 0
    for it in itens:
        if total + len(it["texto"]) > limite and usados:
            break
        usados.append(it)
        total += len(it["texto"])
    return usados


def _termos_no_texto(termos, texto):
    """[(termo, ids)] dos termos normalizados que aparecem no texto como palavra inteira, maiores primeiro."""
    texto = " ".join(normalize_text(texto).split())
    return [(t, termos[t]) for t in sorted(termos, key=len, reverse=True)
            if re.search(r"(?<!\w)" + re.escape(t) + r"(?!\w)", texto)]


def entradas_citadas(data, pergunta):
    """Entradas da campanha mencionadas na pergunta (pelo nome ou apelido), para expandir a busca."""
    entradas = [e for e in data.get("entries", []) if e.get("id")]
    achadas = []
    for _, ids in _termos_no_texto(_mention_terms(entradas), pergunta):
        for eid in ids:
            if eid not in achadas:
                achadas.append(eid)
    por_id = {e["id"]: e for e in entradas}
    return [por_id[i] for i in achadas]


def glossario(data, itens_rotulados):
    """Entradas da campanha citadas nos trechos dos LIVROS (pelo nome ou apelido), para o modelo usar o
    nome da campanha em vez de traduzir: [(nome da entrada, [outros nomes dela que aparecem nos livros])]."""
    entradas = [e for e in data.get("entries", []) if e.get("id")]
    texto = "\n".join(it["texto"] for it in itens_rotulados if it["origem"] == "livro")
    vistos = {t for t, _ in _termos_no_texto(_mention_terms(entradas), texto)}
    saida = []
    for e in entradas:
        nomes = [n for n in [e.get("name", "")] + list(e.get("aliases") or [])
                 if " ".join(normalize_text(n).split()) in vistos]
        if nomes:
            saida.append((e["name"], [n for n in nomes if n != e["name"]]))
    return saida


SISTEMA = (
    "Você é o Oráculo do Códice, que ajuda um mestre de RPG a consultar a própria campanha e os livros "
    "do cenário. Regras:\n"
    "1. Responda SEMPRE em português do Brasil, mesmo que os trechos estejam em inglês.\n"
    "2. Use SOMENTE os trechos fornecidos nesta mensagem. Não use conhecimento próprio.\n"
    "3. Depois de cada afirmação, cite o(s) trecho(s) que a sustentam pelos rótulos entre colchetes, "
    "como [C2] ou [L1]. Os C são da campanha do mestre; os L são dos livros.\n"
    "4. Se a campanha e os livros divergirem, a CAMPANHA prevalece: diga primeiro o que vale na campanha e "
    "aponte a diferença, por exemplo: \"Na sua campanha, ... [C1]. Segundo o livro, ... [L2].\"\n"
    "5. Se os trechos não respondem à pergunta, diga claramente que não encontrou essa informação, sem "
    "inventar nem completar com suposições.\n"
    "6. Seja direto: respostas curtas, em parágrafos simples, sem repetir os trechos palavra por palavra.\n"
    "7. Nomes próprios dos livros (pessoas, lugares, grupos, títulos): toda vez que um deles aparecer, "
    "escreva o nome em português seguido do original em inglês entre parênteses, por exemplo: "
    "Lordes Mascarados (Masked Lords). Se o nome estiver na lista \"Nomes da campanha\", use o nome da "
    "campanha antes dos parênteses, em vez de traduzir. Nomes iguais nas duas línguas (como Mirt) ficam "
    "sem parênteses. Não invente palavras: se não souber traduzir um nome, use só o original."
)


def mensagens(pergunta, itens_rotulados, historico=(), glossario=()):
    """historico: [(pergunta, resposta_em_texto)] das trocas anteriores (só as últimas entram).
    glossario: [(nome na campanha, [nomes nos livros])], de glossario()."""
    msgs = [{"role": "system", "content": SISTEMA}]
    for p, r in list(historico)[-MAX_TROCAS_HISTORICO:]:
        msgs.append({"role": "user", "content": p})
        msgs.append({"role": "assistant", "content": r})
    blocos = []
    for it in itens_rotulados:
        cab = f"[{it['rotulo']}] ({citacao_legivel(it)}"
        if it["origem"] == "livro" and it.get("caminho"):
            cab += f" — {it['caminho']}"
        blocos.append(cab + ")\n" + it["texto"])
    nomes = ""
    if glossario:
        linhas = [f"- {nome}" + (f" (nos livros: {', '.join(orig)})" if orig else "") for nome, orig in glossario]
        nomes = "Nomes da campanha (use estes nomes na resposta):\n" + "\n".join(linhas) + "\n\n"
    msgs.append({"role": "user", "content": nomes + "Trechos disponíveis:\n\n" + "\n\n".join(blocos) +
                 f"\n\nPergunta: {pergunta}"})
    return msgs


ROTULO = re.compile(r"\[\s*([CLcl]\s*\d+(?:\s*[,;]\s*[CLcl]\s*\d+)*)\s*\]")


def rotulos_da_resposta(texto):
    return [re.sub(r"\s", "", r).upper() for grupo in ROTULO.findall(texto) for r in re.split(r"[,;]", grupo)]


def texto_simples(texto, itens_rotulados):
    """A resposta com as citações legíveis (para o histórico e para copiar)."""
    por = {it["rotulo"]: it for it in itens_rotulados}

    def trocar(m):
        rots = [re.sub(r"\s", "", r).upper() for r in re.split(r"[,;]", m.group(1))]
        ok = [f"[{citacao_legivel(por[r])}]" for r in rots if r in por]
        return " ".join(ok)
    return re.sub(r"\s+([.,;:])", r"\1", ROTULO.sub(trocar, texto))


def html_resposta(texto, itens_rotulados):
    """HTML da resposta: parágrafos e citações como links (livro:<id>:<página> / entrada:<id>).
    Rótulos que não estavam entre os trechos enviados somem (citação inventada)."""
    por = {it["rotulo"]: it for it in itens_rotulados}
    partes, pos = [], 0
    for m in ROTULO.finditer(texto):
        partes.append(html.escape(texto[pos:m.start()]))
        rots = [re.sub(r"\s", "", r).upper() for r in re.split(r"[,;]", m.group(1))]
        links = []
        for r in rots:
            it = por.get(r)
            if not it:
                continue
            href = f"livro:{it['livro_id']}:{it['pag_ini']}" if it["origem"] == "livro" else f"entrada:{it['entrada_id']}"
            classe = "livro" if it["origem"] == "livro" else "campanha"
            links.append(f'<a class="{classe}" href="{href}">[{html.escape(citacao_legivel(it))}]</a>')
        partes.append(" ".join(links))
        pos = m.end()
    partes.append(html.escape(texto[pos:]))
    corpo = "".join(partes)
    corpo = re.sub(r"\s+([.,;:])", r"\1", corpo)
    paragrafos = [p.strip() for p in re.split(r"\n\s*\n", corpo) if p.strip()]
    return "".join(f"<p>{p.replace(chr(10), '<br>')}</p>" for p in paragrafos)


def citacoes_inventadas(texto, itens_rotulados):
    validos = {it["rotulo"] for it in itens_rotulados}
    return [r for r in rotulos_da_resposta(texto) if r not in validos]
