"""'Segundo os livros': resumir uma entrada a partir de trechos dos livros, com fontes.

Fluxo: os trechos escolhidos pelo usuário ganham rótulos (T1, T2…); o modelo responde num JSON
Schema fixo, citando esses rótulos; o código valida (descarta o que cita fonte inexistente, marca
cópias literais) e, depois da aprovação item a item, grava tudo numa camada separada "canon" da
entrada — nunca no resumo nem na crônica da campanha. Funções puras, sem Qt.
"""

import datetime
import json
import re

from ..modelo import CAT_KEYS, CATEGORIES, RELATION_KEYS, RELATION_TYPES, category
from ..texto import normalize_text

CHARS_POR_TOKEN = 3.2          # estimativa conservadora para PT/EN
RESERVA_TOKENS = 3500          # instruções + resposta
MIN_PALAVRAS_COPIA = 12        # tantas palavras seguidas iguais à fonte = cópia literal


class RespostaInvalida(Exception):
    pass


# ---------------------------------------------------------------------------
# Trechos -> rótulos e orçamento de contexto
# ---------------------------------------------------------------------------

def rotular(itens):
    """Dá a cada trecho um rótulo curto (T1, T2…) que o modelo usa para citar."""
    return [dict(it, rotulo=f"T{i + 1}") for i, it in enumerate(itens)]


def caber_no_contexto(itens, contexto_tokens):
    """Mantém os trechos (na ordem) que cabem no contexto. Devolve (cabem, cortados)."""
    limite = max(2000, int((contexto_tokens - RESERVA_TOKENS) * CHARS_POR_TOKEN))
    usados, total = [], 0
    for it in itens:
        if total + len(it["texto"]) > limite and usados:
            break
        usados.append(it)
        total += len(it["texto"])
    return usados, itens[len(usados):]


def descrever_fonte(it):
    p = it["pag_ini"] if it["pag_ini"] == it["pag_fim"] else f"{it['pag_ini']}–{it['pag_fim']}"
    return f"{it['sigla']}, p. {p}"


# ---------------------------------------------------------------------------
# Esquema e mensagens
# ---------------------------------------------------------------------------

def esquema():
    fonte = {"type": "string", "description": "rótulo do trecho, ex: T3"}
    return {
        "type": "object",
        "properties": {
            "insuficiente": {"type": "boolean"},
            "resumo": {"type": "string"},
            "fontes_resumo": {"type": "array", "items": fonte},
            "fatos": {"type": "array", "items": {
                "type": "object",
                "properties": {"texto": {"type": "string"}, "fontes": {"type": "array", "items": fonte}},
                "required": ["texto", "fontes"]}},
            "tags": {"type": "array", "items": {"type": "string"}},
            "apelidos": {"type": "array", "items": {"type": "string"}},
            "lacos": {"type": "array", "items": {
                "type": "object",
                "properties": {"nome": {"type": "string"},
                               "categoria": {"type": "string", "enum": CAT_KEYS},
                               "tipo": {"type": "string", "enum": RELATION_KEYS},
                               "fonte": fonte},
                "required": ["nome", "categoria", "tipo", "fonte"]}},
        },
        "required": ["insuficiente", "resumo", "fontes_resumo", "fatos", "tags", "apelidos", "lacos"],
    }


def mensagens(entrada, itens_rotulados):
    cat = category(entrada.get("category"))
    tipos = "; ".join(f'{t["key"]} = "{t["label"]}"' for t in RELATION_TYPES)
    categorias = "; ".join(f'{c["key"]} = {c["label"]}' for c in CATEGORIES)
    apelidos = ", ".join(entrada.get("aliases") or []) or "nenhum"
    sistema = (
        "Você ajuda um mestre de RPG a registrar o que os livros oficiais dizem sobre uma entrada da campanha.\n"
        "Regras:\n"
        "1. Use SOMENTE os trechos fornecidos. Não use conhecimento próprio nem invente nada.\n"
        "2. Escreva SEMPRE em português do Brasil, mesmo que os trechos estejam em inglês.\n"
        "3. Escreva com as suas próprias palavras: não copie frases nem parágrafos dos trechos.\n"
        "4. Cite as fontes pelos rótulos dos trechos (T1, T2…). Em cada fato, ponha SÓ o trecho que diz "
        "aquilo (normalmente um só), não todos.\n"
        "5. Se os trechos não descrevem esta entrada, responda \"insuficiente\": true e deixe o resto vazio.\n"
        "6. resumo: 2 a 4 frases sobre a entrada. fatos: afirmações curtas e verificáveis.\n"
        "7. tags: poucas palavras-chave em português. apelidos: outros nomes ou títulos da entrada que "
        "aparecem nos trechos (inclusive o nome em inglês).\n"
        f"8. lacos: outras entidades citadas nos trechos e sua relação COM a entrada. Tipos: {tipos}. "
        f"Categorias: {categorias}.\n"
        "Responda apenas com o JSON pedido."
    )
    blocos = [f"[{it['rotulo']}] ({descrever_fonte(it)}{' — ' + it['caminho'] if it.get('caminho') else ''})\n"
              f"{it['texto']}" for it in itens_rotulados]
    usuario = (f"Entrada: {entrada.get('name')} ({cat['label']}). Outros nomes conhecidos: {apelidos}.\n"
               f"Resumo na campanha (só para identificar a entrada, não é fonte): {entrada.get('summary') or '—'}\n\n"
               "Trechos dos livros:\n\n" + "\n\n".join(blocos))
    return [{"role": "system", "content": sistema}, {"role": "user", "content": usuario}]


# ---------------------------------------------------------------------------
# Resposta -> resultado validado
# ---------------------------------------------------------------------------

def interpretar(texto):
    """JSON da resposta (tolerante a texto em volta). Levanta RespostaInvalida."""
    texto = (texto or "").strip()
    try:
        obj = json.loads(texto)
    except ValueError:
        m = re.search(r"\{.*\}", texto, re.S)
        if not m:
            raise RespostaInvalida("o modelo não devolveu JSON")
        try:
            obj = json.loads(m.group(0))
        except ValueError as e:
            raise RespostaInvalida(f"JSON inválido ({e})")
    if not isinstance(obj, dict):
        raise RespostaInvalida("o JSON não é um objeto")
    return obj


def _lista(v):
    return v if isinstance(v, list) else []


def _texto(v):
    return " ".join(str(v).split()) if isinstance(v, (str, int, float)) else ""


def _ngramas(texto, n):
    palavras = re.findall(r"\w+", normalize_text(texto))
    return {tuple(palavras[i:i + n]) for i in range(len(palavras) - n + 1)}


def copiado(texto, fontes_textos, n=MIN_PALAVRAS_COPIA):
    """True se o texto repete n palavras seguidas de alguma fonte (cópia literal)."""
    alvo = _ngramas(texto, n)
    return bool(alvo) and any(alvo & _ngramas(f, n) for f in fontes_textos)


def rotulos_citados(valor):
    """Rótulos citados num valor do modelo: aceita "T1", "[T1]", "t1" e "T1, T2" juntos."""
    if isinstance(valor, list):
        return [r for v in valor for r in rotulos_citados(v)]
    return [f"T{n}" for n in re.findall(r"[Tt]\s*(\d+)", str(valor or ""))]


def validar(obj, itens_rotulados):
    """Limpa e valida o resultado do modelo. Descarta fatos, laços (e fontes) que citam rótulos
    que não foram enviados. Devolve (resultado, descartados[texto do motivo])."""
    por_rotulo = {it["rotulo"]: it for it in itens_rotulados}
    descartados = []

    def fontes_validas(lista, onde):
        boas, ruins = [], []
        for f in rotulos_citados(_lista(lista) or lista):
            (boas if f in por_rotulo else ruins).append(f)
        if ruins:
            descartados.append(f"{onde}: fonte inexistente {', '.join(ruins)}")
        return list(dict.fromkeys(boas)), bool(ruins)

    resultado = {"insuficiente": bool(obj.get("insuficiente")), "resumo": _texto(obj.get("resumo")),
                 "fontes_resumo": [], "fatos": [], "tags": [], "apelidos": [], "lacos": []}
    resultado["fontes_resumo"], _ = fontes_validas(obj.get("fontes_resumo"), "resumo")
    textos_fonte = [it["texto"] for it in itens_rotulados]

    for f in _lista(obj.get("fatos")):
        if not isinstance(f, dict) or not _texto(f.get("texto")):
            continue
        fontes, citou_inexistente = fontes_validas(f.get("fontes"), f"fato \"{_texto(f.get('texto'))[:50]}\"")
        if citou_inexistente or not fontes:
            if not citou_inexistente:
                descartados.append(f"fato sem fonte: \"{_texto(f.get('texto'))[:50]}\"")
            continue
        resultado["fatos"].append({"texto": _texto(f["texto"]), "fontes": fontes,
                                   "copiado": copiado(f["texto"], [por_rotulo[r]["texto"] for r in fontes])})

    for campo in ("tags", "apelidos"):
        vistos = set()
        for v in _lista(obj.get(campo)):
            t = _texto(v)
            if t and normalize_text(t) not in vistos:
                vistos.add(normalize_text(t))
                resultado[campo].append(t)

    for l in _lista(obj.get("lacos")):
        if not isinstance(l, dict) or not _texto(l.get("nome")):
            continue
        citadas = rotulos_citados(l.get("fonte"))
        fonte = citadas[0] if citadas else _texto(l.get("fonte"))
        if fonte not in por_rotulo:
            descartados.append(f"laço com \"{_texto(l.get('nome'))}\": fonte inexistente {fonte or '(vazia)'}")
            continue
        cat = l.get("categoria") if l.get("categoria") in CAT_KEYS else CAT_KEYS[0]
        tipo = l.get("tipo") if l.get("tipo") in RELATION_KEYS else "ligado"
        resultado["lacos"].append({"nome": _texto(l["nome"]), "categoria": cat, "tipo": tipo, "fonte": fonte})

    resultado["resumo_copiado"] = copiado(resultado["resumo"], textos_fonte)
    if resultado["insuficiente"]:
        resultado.update(fatos=[], lacos=[], tags=[], apelidos=[])
    return resultado, descartados


def refinar_fontes(resultado, itens_rotulados, embeddings, margem=0.06, minimo=0.25):
    """Corta citações "preguiçosas" (o modelo às vezes cita todos os trechos em todo fato):
    compara, por embeddings, cada fato com os trechos que ele cita e mantém só os mais parecidos.
    embeddings(textos) -> vetores. Altera e devolve o resultado."""
    import numpy as np
    fatos = [f for f in resultado["fatos"] if len(f["fontes"]) > 1]
    if not fatos:
        return resultado
    por_rotulo = {it["rotulo"]: i for i, it in enumerate(itens_rotulados)}

    def norm(m):
        m = np.asarray(m, dtype=np.float32)
        return m / np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)

    v_trechos = norm(embeddings([it["texto"] for it in itens_rotulados]))
    v_fatos = norm(embeddings([f["texto"] for f in fatos]))
    for f, vf in zip(fatos, v_fatos):
        notas = {r: float(v_trechos[por_rotulo[r]] @ vf) for r in f["fontes"]}
        melhor = max(notas.values())
        f["fontes"] = [r for r in f["fontes"] if notas[r] >= max(melhor - margem, minimo)] or \
            [max(notas, key=notas.get)]
    return resultado


# ---------------------------------------------------------------------------
# Aprovação -> dados da campanha
# ---------------------------------------------------------------------------

def fonte_gravada(it):
    """Como uma fonte fica guardada na entrada (independente dos ids do índice)."""
    return {"livro_id": it["livro_id"], "sigla": it["sigla"], "pagina": it["pag_ini"], "pagina_fim": it["pag_fim"]}


def aplicar(entrada, aprovado, itens_rotulados, modelo, agora=None):
    """Grava o que foi aprovado: camada "canon" (resumo e fatos com fontes, modelo, data);
    apelidos e tags nos campos normais. Devolve os laços aprovados (para virar sugestões).
    aprovado: {"resumo": bool, "fatos": [índices], "tags": [...], "apelidos": [...], "lacos": [índices]}
    e "resultado" (o dicionário validado)."""
    res = aprovado["resultado"]
    por_rotulo = {it["rotulo"]: it for it in itens_rotulados}
    agora = agora or datetime.datetime.now().isoformat(timespec="seconds")
    canon = entrada.get("canon") if isinstance(entrada.get("canon"), dict) else {}
    mudou = False
    if aprovado.get("resumo") and res["resumo"]:
        canon["resumo"] = res["resumo"]
        canon["fontes_resumo"] = [fonte_gravada(por_rotulo[r]) for r in res["fontes_resumo"] if r in por_rotulo]
        mudou = True
    fatos = list(canon.get("fatos") or [])
    conhecidos = {normalize_text(f.get("texto", "")) for f in fatos}
    for i in aprovado.get("fatos", []):
        f = res["fatos"][i]
        if normalize_text(f["texto"]) not in conhecidos:
            fatos.append({"texto": f["texto"], "fontes": [fonte_gravada(por_rotulo[r]) for r in f["fontes"]]})
            conhecidos.add(normalize_text(f["texto"]))
            mudou = True
    if mudou:
        canon["fatos"] = fatos
        canon["modelo"] = modelo
        canon["data"] = agora
        entrada["canon"] = canon

    def unir(campo, novos):
        atuais = list(entrada.get(campo) or [])
        vistos = {normalize_text(x) for x in atuais}
        for n in novos:
            if normalize_text(n) not in vistos and normalize_text(n) != normalize_text(entrada.get("name", "")):
                atuais.append(n)
                vistos.add(normalize_text(n))
        entrada[campo] = atuais

    unir("aliases", aprovado.get("apelidos", []))
    unir("tags", aprovado.get("tags", []))
    lacos = []
    for i in aprovado.get("lacos", []):
        l = res["lacos"][i]
        lacos.append({"a": entrada["id"], "nome": l["nome"], "categoria": l["categoria"], "tipo": l["tipo"],
                      "fonte": fonte_gravada(por_rotulo[l["fonte"]])})
    return lacos


# ---------------------------------------------------------------------------
# Nome em outro idioma
# ---------------------------------------------------------------------------

def esquema_nome():
    return {"type": "object",
            "properties": {"candidatos": {"type": "array", "items": {"type": "string"}, "maxItems": 3}},
            "required": ["candidatos"]}


def candidatos_do_modelo(obj):
    """Candidatos de nome (sem repetir, sem vazios), na ordem do modelo."""
    vistos, out = set(), []
    for c in obj.get("candidatos") or []:
        c = " ".join(str(c).split())
        if c and normalize_text(c) not in vistos:
            vistos.add(normalize_text(c))
            out.append(c)
    return out[:3]


def mensagens_nome(entrada, idioma):
    lingua = {"en": "inglês", "pt": "português"}.get(idioma, idioma)
    cat = category(entrada.get("category"))
    return [
        {"role": "system", "content": "Você conhece cenários oficiais de RPG (como Forgotten Realms). Responda só com o JSON pedido."},
        {"role": "user", "content": (
            f"Na campanha, há a entrada \"{entrada.get('name')}\" ({cat['label']}). "
            f"Resumo: {entrada.get('summary') or '—'}\n"
            f"Os livros brasileiros de RPG traduzem os nomes do cenário (por exemplo, \"Costa da Espada\" "
            f"é \"Sword Coast\" nos livros originais). Liste até 3 candidatos para o nome desta entrada em "
            f"{lingua}, como aparece nos livros oficiais, do mais provável ao menos provável.")},
    ]
