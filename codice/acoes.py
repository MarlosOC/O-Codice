"""O que a sala pede ao códice (lógica pura, sem Qt; testada em tests/test_acoes.py).

A página manda, pela ponte, o que o usuário fez: capítulos escritos ou corrigidos nos livros,
a folha de um capítulo (apelidos, tags, laços, folha de PJ, sessões), a exclusão de um
capítulo, a decisão sobre um laço sugerido, uma importação, o nome do códice e as eras. Cada
função valida o que chegou e altera `data` no lugar; quem chama salva (Codice.salvar, que passa
por dados.save_data e guarda a versão anterior).

Nada de campos novos obrigatórios: só os opcionais já descritos em eras.py (`era`, `assunto`,
`historico`, `eras`, `era_atual`).
"""

from . import dados, eras
from .deteccao import chave_sugestao_livro, merge_relation
from .modelo import CAT_MAP, DEFAULT_CATEGORY, PJ_CATEGORY, rel_type
from .pj import CAMPOS_TEXTO, limpar_filiacao
from .texto import normalize_text


class AcaoInvalida(ValueError):
    """O pedido da página não pode ser atendido (a mensagem vai para o usuário)."""


def _texto(v):
    return v if isinstance(v, str) else ""


def _linha(v):
    return " ".join(_texto(v).split())


def _entrada(data, entrada_id):
    for e in data.get("entries", []):
        if e.get("id") == entrada_id and entrada_id:
            return e
    raise AcaoInvalida("Esta inscrição não existe mais.")


def _log(valor):
    out = []
    for item in valor if isinstance(valor, list) else []:
        if isinstance(item, dict):
            out.append({"session": _texto(item.get("session")).strip(), "text": _texto(item.get("text"))})
    return out


def _historico(valor):
    out = []
    for passo in valor if isinstance(valor, list) else []:
        if isinstance(passo, dict) and isinstance(passo.get("em"), str):
            out.append({"em": passo["em"], "antes": _texto(passo.get("antes")), "depois": _texto(passo.get("depois"))})
    return out


# ---------------------------------------------------------------------------
# Capítulos escritos e corrigidos nos livros
# ---------------------------------------------------------------------------

def aplicar_capitulos(data, itens):
    """itens: [{"era": n, "entrada": {...}}], o que a sala confirmou num livro.

    - Capítulo que já existe (mesmo id): mudam só o resumo, a crônica e o histórico de
      correções (o resto da entrada fica como está).
    - Capítulo novo: uma entrada com categoria, nome, crônica e datas; `assunto` só se ele
      apontar para uma inscrição que existe; `era` só fora da Primeira Era.

    Devolve {"corrigidos": n, "novos": [ids]}."""
    if not isinstance(itens, list):
        raise AcaoInvalida("Pedido inválido.")
    entradas = data.setdefault("entries", [])
    por_id = {e.get("id"): e for e in entradas if e.get("id")}
    assuntos = {eras.assunto_de(e) for e in entradas if e.get("id")}
    corrigidos, novos = 0, []
    for item in itens:
        if not isinstance(item, dict) or not isinstance(item.get("entrada"), dict):
            continue
        e = item["entrada"]
        existente = por_id.get(e.get("id"))
        if existente is not None:
            existente["summary"] = _texto(e.get("summary"))
            existente["log"] = _log(e.get("log"))
            historico = _historico(e.get("historico"))
            if historico:
                existente["historico"] = historico
            existente["updatedAt"] = _texto(e.get("updatedAt")) or dados.now_iso()
            corrigidos += 1
            continue
        nome = _linha(e.get("name"))
        if not nome:
            raise AcaoInvalida("Um capítulo novo precisa de um assunto.")
        categoria = e.get("category") if e.get("category") in CAT_MAP else DEFAULT_CATEGORY
        novo_id = e.get("id") if isinstance(e.get("id"), str) and e.get("id").strip() else dados.new_id()
        while novo_id in por_id:
            novo_id = dados.new_id()
        agora = dados.now_iso()
        nova = {
            "id": novo_id, "category": categoria, "name": nome,
            "summary": _texto(e.get("summary")), "tags": [], "aliases": [], "related": [],
            "log": _log(e.get("log")),
            "createdAt": _texto(e.get("createdAt")) or agora,
            "updatedAt": _texto(e.get("updatedAt")) or agora,
        }
        if e.get("assunto") in assuntos:
            nova["assunto"] = e["assunto"]
        era = eras.numero_de_era(item.get("era"))
        if era != eras.ERA_PADRAO:
            nova["era"] = era
        entradas.append(nova)
        por_id[novo_id] = nova
        assuntos.add(eras.assunto_de(nova))
        novos.append(novo_id)
    return {"corrigidos": corrigidos, "novos": novos}


# ---------------------------------------------------------------------------
# A folha de um capítulo (o que só o formulário antigo tinha)
# ---------------------------------------------------------------------------

def _lista_sem_repetir(valores, chave=normalize_text):
    out, vistos = [], set()
    if isinstance(valores, str):
        valores = valores.split(",")
    for v in valores if isinstance(valores, list) else []:
        v = _linha(v)
        if v and chave(v) not in vistos:
            vistos.add(chave(v))
            out.append(v)
    return out


def _lacos(valor, antigos=()):
    """Os laços da folha, sem repetir. Um laço que já existia igual (mesmo nome, categoria e
    tipo, contando a falta de tipo como "ligado") volta como estava: salvar a folha sem mexer
    nele não acrescenta campos."""
    lacos = []
    for r in valor if isinstance(valor, list) else []:
        if not isinstance(r, dict) or not _linha(r.get("name")):
            continue
        merge_relation(lacos, {"name": _linha(r.get("name")),
                               "category": r.get("category") if r.get("category") in CAT_MAP else DEFAULT_CATEGORY,
                               "type": r.get("type")})
    iguais = {}
    for r in antigos if isinstance(antigos, list) else []:
        if isinstance(r, dict):
            iguais.setdefault((_linha(r.get("name")), r.get("category"), rel_type(r)), r)
    return [dict(iguais.get((r["name"], r["category"], r["type"]), r)) for r in lacos]


def _pj(valor):
    valor = valor if isinstance(valor, dict) else {}
    pj = {c: _texto(valor.get(c)).strip() for c in CAMPOS_TEXTO}
    pj["filiacoes"] = [f for f in (limpar_filiacao(f) for f in valor.get("filiacoes") or [] if isinstance(f, dict))
                       if f["name"]]
    return pj


def _definir(e, chave, valor, vazio=None):
    if chave in e or not (not valor if vazio is None else vazio):
        e[chave] = valor


def atualizar_folha(data, entrada_id, campos):
    """Grava a folha de um capítulo. campos (todos opcionais): name, aliases, tags, related,
    pj (só para Personagens de Jogadores) e sessoes ({índice do registro: rótulo})."""
    e = _entrada(data, entrada_id)
    if not isinstance(campos, dict):
        raise AcaoInvalida("Pedido inválido.")
    if "name" in campos:
        nome = _linha(campos["name"])
        if not nome:
            raise AcaoInvalida("Dê um nome para a inscrição.")
        e["name"] = nome
    # um campo que a entrada não tinha só entra se ganhou conteúdo (um JSON antigo continua igual)
    if "aliases" in campos:
        _definir(e, "aliases", _lista_sem_repetir(campos["aliases"]))
    if "tags" in campos:
        _definir(e, "tags", _lista_sem_repetir(campos["tags"], chave=lambda t: t.lower()))
    if "related" in campos:
        _definir(e, "related", _lacos(campos["related"], e.get("related")))
    if "pj" in campos and e.get("category") == PJ_CATEGORY:
        pj = _pj(campos["pj"])
        _definir(e, "pj", pj, vazio=not any(pj[c] for c in CAMPOS_TEXTO) and not pj["filiacoes"])
    sessoes = campos.get("sessoes")
    if isinstance(sessoes, dict):
        log = e.get("log") if isinstance(e.get("log"), list) else []
        for i, rotulo in sessoes.items():
            try:
                i = int(i)
            except (TypeError, ValueError):
                continue
            if 0 <= i < len(log) and isinstance(log[i], dict):
                log[i]["session"] = _linha(rotulo)
    e["updatedAt"] = dados.now_iso()
    return e


def excluir_entrada(data, entrada_id):
    """Tira a inscrição dos dados (o estado anterior fica no histórico de versões, ao salvar).
    Devolve a inscrição tirada."""
    e = _entrada(data, entrada_id)
    data["entries"] = [x for x in data["entries"] if x is not e]
    return e


# ---------------------------------------------------------------------------
# Laços sugeridos
# ---------------------------------------------------------------------------

def decidir_laco(data, chave, aprovar=None):
    """Decide uma sugestão (como "Laços sugeridos" do app antigo).

    chave: a da sugestão ([a, b] para menções e sessões em comum; ["livros", a, nome,
    categoria] para as dos livros). aprovar: {a, name, category, type} grava o laço na entrada
    "a"; None recusa (a chave vai para dismissed_suggestions e não volta). As sugestões dos
    livros saem da lista de pendentes nos dois casos."""
    if not isinstance(chave, (list, tuple)) or len(chave) not in (2, 4):
        raise AcaoInvalida("Sugestão inválida.")
    chave = list(chave)
    if isinstance(aprovar, dict):
        a = _entrada(data, aprovar.get("a"))
        nome = _linha(aprovar.get("name"))
        if not nome:
            raise AcaoInvalida("Sugestão inválida.")
        categoria = aprovar.get("category") if aprovar.get("category") in CAT_MAP else DEFAULT_CATEGORY
        if merge_relation(a.setdefault("related", []), {"name": nome, "category": categoria, "type": aprovar.get("type")}):
            a["updatedAt"] = dados.now_iso()
    else:
        descartadas = data.setdefault("dismissed_suggestions", [])
        if chave not in [list(p) for p in descartadas if isinstance(p, (list, tuple))]:
            descartadas.append(chave)
    if len(chave) == 4 and chave[0] == "livros":
        alvo = tuple(chave)
        data["sugestoes_livros"] = [
            s for s in data.get("sugestoes_livros") or []
            if not (isinstance(s, dict)
                    and chave_sugestao_livro(s.get("a"), s.get("nome") or "", s.get("categoria")) == alvo)]


# ---------------------------------------------------------------------------
# Importar sessão, nome do códice, eras
# ---------------------------------------------------------------------------

def importar_sessao(data, texto):
    """Importa o JSON de uma sessão (dados.parse_import_text e import_items, sem mudança). As
    inscrições criadas vão para a era atual. Devolve o resumo ("2 criada(s), …")."""
    try:
        itens = dados.parse_import_text(texto)
    except ValueError as e:
        raise AcaoInvalida(str(e)) from e
    antes = {e.get("id") for e in data.get("entries", [])}
    criadas, atualizadas, ignoradas = dados.import_items(data, itens)
    atual = eras.era_atual(data)
    if atual != eras.ERA_PADRAO:
        for e in data["entries"]:
            if e.get("id") not in antes:
                e["era"] = atual
    return dados.import_summary(criadas, atualizadas, ignoradas)


def definir_titulo(data, titulo):
    titulo = _linha(titulo)
    if not titulo:
        raise AcaoInvalida("Dê um nome ao códice.")
    data["title"] = titulo


def definir_eras(data, nomes=None, atual=None):
    """nomes: {número: nome} (vazio = o nome padrão); atual: a era onde entram as inscrições
    importadas e onde a estante mostra os volumes em branco."""
    existentes = {e["numero"]: e["nome"] for e in eras.eras_de(data)}
    usadas = {eras.era_de(e) for e in data.get("entries", []) if e.get("id")}
    if isinstance(nomes, dict):
        lista = []
        for numero in sorted(existentes):
            nome = nomes.get(str(numero), nomes.get(numero))
            nome = (_linha(nome) if nome is not None else existentes[numero]) or eras.nome_padrao(numero)
            # uma era sem inscrições só continua existindo se estiver na lista
            if nome != eras.nome_padrao(numero) or numero not in usadas:
                lista.append({"numero": numero, "nome": nome})
        if lista or "eras" in data:
            data["eras"] = lista
    if atual is not None:
        n = eras.numero_de_era(atual, padrao=None)
        if n is None or n not in existentes:
            raise AcaoInvalida("Era inválida.")
        data["era_atual"] = n


def nova_era(data, nome=""):
    """Começa a era seguinte à última e a torna a atual. Devolve o número dela."""
    numero = max(e["numero"] for e in eras.eras_de(data)) + 1
    nome = _linha(nome) or eras.nome_padrao(numero)
    lista = data.get("eras") if isinstance(data.get("eras"), list) else []
    data["eras"] = lista + [{"numero": numero, "nome": nome}]   # sem inscrições, só existe na lista
    data["era_atual"] = numero
    return numero
