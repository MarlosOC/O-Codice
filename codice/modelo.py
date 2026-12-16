"""Modelo do Códice: categorias, tipos de relação e seus grupos.

Tudo aqui é dado puro (sem Qt), para poder ser editado à mão e usado nos testes.
"""

APP_TITLE_DEFAULT = "O Códice"
# nome padrão até dezembro de 2026: continua gravado em dados antigos, mas não aparece mais
TITULOS_ANTIGOS = ("Códice da Campanha",)


def titulo_visivel(data):
    """O nome do códice como aparece na interface. Não muda os dados."""
    titulo = (data.get("title") or "").strip()
    return APP_TITLE_DEFAULT if not titulo or titulo in TITULOS_ANTIGOS else titulo


# "color" é a cor viva, usada sobre fundo escuro (Teia, barra lateral);
# "ink" é a variante escura ("tinta"), usada sobre pergaminho.
CATEGORIES = [
    {"key": "personagem", "label": "Personagens", "color": "#c97b84", "ink": "#9a4552"},
    {"key": "jogador", "label": "Personagens de Jogadores", "color": "#5ccfe6", "ink": "#1d6676"},
    {"key": "local", "label": "Locais", "color": "#6fa787", "ink": "#3f7a57"},
    {"key": "evento", "label": "Eventos", "color": "#c7a24c", "ink": "#9a7420"},
    {"key": "faccao", "label": "Facções", "color": "#7c8fc9", "ink": "#4a5f9e"},
    {"key": "item", "label": "Itens", "color": "#b98652", "ink": "#8a5a2b"},
    {"key": "lore", "label": "Lore", "color": "#9c7bc9", "ink": "#6c4a9a"},
]
CAT_MAP = {c["key"]: c for c in CATEGORIES}
CAT_KEYS = [c["key"] for c in CATEGORIES]
DEFAULT_CATEGORY = "personagem"

# Tipos de laço. Cada item de "related" pode ter um "type" com uma destas chaves;
# sem tipo (ou com tipo desconhecido) vale "ligado". "label" é lido de quem declarou
# o laço (A → B); "inverse" é como ele aparece na ficha do outro lado (B → A).
RELATION_TYPES = [
    {"key": "ligado",     "label": "ligado a",      "inverse": "ligado a",        "group": "neutro"},
    {"key": "aliado",     "label": "aliado de",     "inverse": "aliado de",       "group": "afeto"},
    {"key": "familia",    "label": "família de",    "inverse": "família de",      "group": "afeto"},
    {"key": "inimigo",    "label": "inimigo de",    "inverse": "inimigo de",      "group": "hostil"},
    {"key": "membro",     "label": "membro de",     "inverse": "tem como membro", "group": "hierarquia"},
    {"key": "lidera",     "label": "lidera",        "inverse": "liderado por",    "group": "hierarquia"},
    {"key": "governa",    "label": "governa",       "inverse": "governado por",   "group": "hierarquia"},
    {"key": "reside",     "label": "reside em",     "inverse": "abriga",          "group": "lugar"},
    {"key": "natural",    "label": "natural de",    "inverse": "terra natal de",  "group": "lugar"},
    {"key": "localizado", "label": "localizado em", "inverse": "contém",          "group": "lugar"},
    {"key": "ocorreu",    "label": "ocorreu em",    "inverse": "palco de",        "group": "lugar"},
    {"key": "possui",     "label": "possui",        "inverse": "pertence a",      "group": "posse"},
    {"key": "participou", "label": "participou de", "inverse": "contou com",      "group": "evento"},
]
DEFAULT_RELATION = "ligado"

# Grupos de laço e a cor da linha na Teia (sobre o fundo escuro)
RELATION_GROUPS = [
    {"key": "neutro",     "label": "neutro",     "color": "#8a8170"},
    {"key": "afeto",      "label": "afeto",      "color": "#6fa787"},
    {"key": "hostil",     "label": "hostil",     "color": "#c9584a"},
    {"key": "hierarquia", "label": "hierarquia", "color": "#7c8fc9"},
    {"key": "lugar",      "label": "lugar",      "color": "#5fa3a3"},
    {"key": "posse",      "label": "posse",      "color": "#b98652"},
    {"key": "evento",     "label": "evento",     "color": "#c97b84"},
]
RELATION_MAP = {t["key"]: t for t in RELATION_TYPES}
RELATION_KEYS = [t["key"] for t in RELATION_TYPES]
GROUP_MAP = {g["key"]: g for g in RELATION_GROUPS}

# Laços sugeridos
MENTION_MIN_LETTERS = 3          # nomes/apelidos mais curtos que isso não geram menção
MENTION_SNIPPET_CHARS = 80       # tamanho aproximado do trecho mostrado como evidência
COOCCURRENCE_MIN_SESSIONS = 2    # sessões em comum para sugerir um par


# Personagens de Jogadores: os campos próprios ficam no objeto opcional "pj" da entrada:
#   {"raca", "classe", "nascimento" (nome de um Local), "historia",
#    "filiacoes": [{"name", "category", "desde", "ate", "nota"}]}
# Raça e classe são texto livre; estas listas só alimentam o autocompletar.
PJ_CATEGORY = "jogador"
PJ_FILIACAO_CATEGORIA_PADRAO = "faccao"
RACAS_PADRAO = ["Anão", "Elfo", "Gnomo", "Halfling", "Humano", "Meio-Elfo", "Meio-Orc"]
CLASSES_PADRAO = ["Bárbaro", "Bardo", "Clérigo", "Druida", "Feiticeiro", "Guerreiro", "Ladino",
                  "Mago", "Monge", "Paladino", "Ranger"]
PJ_ESCALA_NO = 1.4   # nós de PJ ficam maiores na Teia


def category(key):
    """Categoria pela chave; chave desconhecida cai na categoria padrão."""
    return CAT_MAP.get(key) or CAT_MAP[DEFAULT_CATEGORY]


def rel_type(rel):
    """Chave do tipo de um item de "related"; sem tipo ou desconhecido = "ligado"."""
    t = rel.get("type") if isinstance(rel, dict) else None
    return t if t in RELATION_MAP else DEFAULT_RELATION


def relation_color(type_key):
    return GROUP_MAP[RELATION_MAP[type_key]["group"]]["color"]
