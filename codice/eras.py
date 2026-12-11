"""Eras e capítulos (lógica pura, sem Qt; testada em tests/test_eras.py e, contra o JS da sala,
em prototipos/sala-3d/tests/eras.test.mjs).

Campos OPCIONAIS do JSON (um arquivo antigo, sem nenhum deles, abre sem conversão):
- na entrada: `era` (número da era, a partir de 1; sem ele, vale a Era I), `assunto` (o id da
  primeira entrada do assunto: "Guthos - I" e "Guthos - II" são capítulos do mesmo assunto;
  sem ele, a entrada é o próprio assunto) e `historico` (as correções feitas no livro);
- na raiz: `eras` ([{"numero", "nome"}]; sem ela, só a Primeira Era) e `era_atual` (1).

Nada aqui altera os dados: são só leituras com valor padrão. O mesmo vale do lado da página
(`erasDosDados` em prototipos/sala-3d/src/dados-usuario.js e `teia-dados.js`).
"""

ERA_PADRAO = 1

ORDINAIS = ("Primeira", "Segunda", "Terceira", "Quarta", "Quinta", "Sexta", "Sétima", "Oitava",
            "Nona", "Décima", "Décima Primeira", "Décima Segunda")


def _romano(n):
    tabela = ((1000, "M"), (900, "CM"), (500, "D"), (400, "CD"), (100, "C"), (90, "XC"),
              (50, "L"), (40, "XL"), (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I"))
    s = ""
    for v, r in tabela:
        while n >= v:
            s += r
            n -= v
    return s


def nome_padrao(numero):
    """Nome de uma era sem nome nos dados: "Primeira Era", "Segunda Era"…"""
    if 1 <= numero <= len(ORDINAIS):
        return f"{ORDINAIS[numero - 1]} Era"
    return f"Era {_romano(numero)}"


def numero_de_era(valor, padrao=ERA_PADRAO):
    """Um número de era válido (inteiro a partir de 1), ou o padrão. 2.0 vale como 2 (o JSON
    não distingue); texto, booleano e frações não valem."""
    if isinstance(valor, bool):
        return padrao
    if isinstance(valor, float) and valor.is_integer():
        valor = int(valor)
    if isinstance(valor, int) and valor >= 1:
        return valor
    return padrao


def era_de(entrada):
    return numero_de_era(entrada.get("era"))


def assunto_de(entrada):
    """O assunto da entrada: o mesmo para todos os capítulos de "Guthos"."""
    return entrada.get("assunto") or entrada.get("id")


def historico_de(entrada):
    h = entrada.get("historico")
    return h if isinstance(h, list) else []


def era_atual(data):
    return numero_de_era(data.get("era_atual"))


def eras_de(data):
    """As eras do códice, em ordem: [{"numero", "nome"}]. Entram as da lista `eras`, as que
    alguma entrada usa e a era atual (sem nada disso, só a Primeira Era). Uma era sem nome
    (ou fora da lista) leva o nome padrão."""
    nomes = {}
    lista = data.get("eras")
    if isinstance(lista, list):
        for e in lista:
            if not isinstance(e, dict):
                continue
            n = numero_de_era(e.get("numero"), padrao=None)
            if n is None or n in nomes:
                continue
            nome = e.get("nome")
            nomes[n] = nome.strip() if isinstance(nome, str) else ""
    numeros = set(nomes) | {era_atual(data)}
    for e in data.get("entries") or []:
        if isinstance(e, dict) and e.get("id"):
            numeros.add(era_de(e))
    return [{"numero": n, "nome": nomes.get(n) or nome_padrao(n)} for n in sorted(numeros)]


def entradas_por_era(data):
    """As eras com as suas entradas (na ordem do arquivo): [{"numero", "nome", "entradas"}]."""
    eras = eras_de(data)
    por_numero = {e["numero"]: {**e, "entradas": []} for e in eras}
    for e in data.get("entries") or []:
        if isinstance(e, dict) and e.get("id"):
            por_numero[era_de(e)]["entradas"].append(e)
    return [por_numero[e["numero"]] for e in eras]


# ---------------------------------------------------------------------------
# Capítulos
# ---------------------------------------------------------------------------

def quando(entrada):
    """Momento de criação (o que ordena os capítulos)."""
    return entrada.get("createdAt") or entrada.get("updatedAt") or ""


def capitulos_por_assunto(entradas):
    """{assunto: [capítulos, do mais antigo ao mais recente]}, na ordem em que cada assunto
    aparece pela primeira vez. A ordem é a de criação; a do arquivo desempata."""
    grupos = {}
    for e in entradas:
        if isinstance(e, dict) and e.get("id"):
            grupos.setdefault(assunto_de(e), []).append(e)
    return {k: sorted(v, key=quando) for k, v in grupos.items()}


def capitulo_mais_recente(capitulos):
    """O estado atual do assunto: o capítulo mais recente."""
    return capitulos[-1] if capitulos else None


def resumo_do_assunto(capitulos):
    """O resumo do capítulo mais recente que tiver um."""
    for e in reversed(capitulos):
        r = str(e.get("summary") or "").strip()
        if r:
            return r
    return ""
