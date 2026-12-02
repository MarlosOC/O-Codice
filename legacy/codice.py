#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Códice da Campanha — arquivo vivo do seu mundo de RPG.

Programa de desktop (Tkinter, biblioteca padrão do Python — nada de navegador,
nada de instalação extra). Os dados ficam salvos em 'codice_dados.json', na
mesma pasta deste arquivo. Copie esse .json para onde quiser como backup.
"""

import tkinter as tk
import tkinter.font as tkfont
from tkinter import ttk, filedialog, messagebox, simpledialog
import json
import os
import re
import sys
import math
import itertools
import unicodedata
import random
import uuid
import datetime
import shutil

# ---------------------------------------------------------------------------
# Configuração e dados
# ---------------------------------------------------------------------------

APP_TITLE_DEFAULT = "Códice da Campanha"

def _resolve_data_dir():
    """Pasta de dados do usuário (funciona também quando o programa está
    instalado em Arquivos de Programas, onde o usuário normalmente não
    pode escrever)."""
    appdata = os.getenv("APPDATA")  # Windows: C:\Users\<você>\AppData\Roaming
    if appdata:
        d = os.path.join(appdata, "CodiceDaCampanha")
    else:
        d = os.path.join(os.path.expanduser("~"), ".codice_da_campanha")
    os.makedirs(d, exist_ok=True)
    return d


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = _resolve_data_dir()
DATA_FILE = os.path.join(DATA_DIR, "codice_dados.json")
VERSIONS_DIR = os.path.join(DATA_DIR, "versoes")
MAX_VERSIONS = 30

# "color" é a cor viva, usada sobre fundo escuro (Teia 3D, barra lateral);
# "ink" é a variante escura ("tinta"), usada sobre pergaminho.
CATEGORIES = [
    {"key": "personagem", "label": "Personagens", "color": "#c97b84", "ink": "#9a4552"},
    {"key": "local", "label": "Locais", "color": "#6fa787", "ink": "#3f7a57"},
    {"key": "evento", "label": "Eventos", "color": "#c7a24c", "ink": "#9a7420"},
    {"key": "faccao", "label": "Facções", "color": "#7c8fc9", "ink": "#4a5f9e"},
    {"key": "item", "label": "Itens", "color": "#b98652", "ink": "#8a5a2b"},
    {"key": "lore", "label": "Lore", "color": "#9c7bc9", "ink": "#6c4a9a"},
]
CAT_MAP = {c["key"]: c for c in CATEGORIES}
CAT_KEYS = [c["key"] for c in CATEGORIES]

# Tipos de laço. Cada item de "related" pode ter um "type" com uma destas chaves;
# sem tipo (ou com tipo desconhecido) vale "ligado". "label" é lido de quem declarou
# o laço (A → B); "inverse" é como ele aparece na ficha do outro lado (B → A).
RELATION_TYPES = [
    {"key": "ligado",     "label": "ligado a",      "inverse": "ligado a",       "group": "neutro"},
    {"key": "aliado",     "label": "aliado de",     "inverse": "aliado de",      "group": "afeto"},
    {"key": "familia",    "label": "família de",    "inverse": "família de",     "group": "afeto"},
    {"key": "inimigo",    "label": "inimigo de",    "inverse": "inimigo de",     "group": "hostil"},
    {"key": "membro",     "label": "membro de",     "inverse": "tem como membro", "group": "hierarquia"},
    {"key": "lidera",     "label": "lidera",        "inverse": "liderado por",   "group": "hierarquia"},
    {"key": "governa",    "label": "governa",       "inverse": "governado por",  "group": "hierarquia"},
    {"key": "reside",     "label": "reside em",     "inverse": "abriga",         "group": "lugar"},
    {"key": "localizado", "label": "localizado em", "inverse": "contém",         "group": "lugar"},
    {"key": "ocorreu",    "label": "ocorreu em",    "inverse": "palco de",       "group": "lugar"},
    {"key": "possui",     "label": "possui",        "inverse": "pertence a",     "group": "posse"},
    {"key": "participou", "label": "participou de", "inverse": "contou com",     "group": "evento"},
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

# Couro: barra lateral, barra de abas, faixas de título das janelas
COURO = "#2a1913"
COURO_CLARO = "#3b2419"        # hover / item ativo
COURO_BORDA = "#5a3a26"
OURO = "#c19a49"               # destaques, botão primário
OURO_FOSCO = "#8f7136"
TEXTO_COURO = "#ecdcb8"
TEXTO_COURO_SUAVE = "#b59f7a"

# Pergaminho: área de conteúdo, cards, janelas, campos
PERGAMINHO = "#efe2c4"
PERGAMINHO_CARTAO = "#f7edd6"
PERGAMINHO_BORDA = "#c8b083"
TINTA = "#3a2817"
TINTA_SUAVE = "#6e5a40"
TINTA_FRACA = "#9a8664"        # só para metadados pequenos
LACRE = "#8b2a1f"              # excluir, erros

# Teia do Destino: o canvas continua escuro, como um espelho de vidência
TEIA_FUNDO = "#16110d"
TEIA_LINHA = "#4a3a2c"
TEIA_APAGADO = "#3a2e24"
TEIA_TEXTO = TEXTO_COURO
TEIA_TEXTO_FRACO = "#7d6a52"

FONT_UI = ("Segoe UI", 10)
FONT_UI_BOLD = ("Segoe UI", 10, "bold")
FONT_SMALL = ("Segoe UI", 8)
FONT_SMALL_BOLD = ("Segoe UI", 8, "bold")
FONT_MONO = ("Consolas", 9)

# Fontes temáticas: a família real só é conhecida depois que a janela Tk existe
# (ver _init_fonts). Até lá, valem estes valores de reserva.
FONTE_TITULO = "Georgia"   # Cinzel: títulos, abas, rótulos de bloco
FONTE_TEXTO = "Georgia"    # IM Fell English: nomes, resumos, crônicas
FONT_TITULO_GRANDE = (FONTE_TITULO, 19, "bold")
FONT_TITULO_MEDIO = (FONTE_TITULO, 15, "bold")
FONT_TITULO_JANELA = (FONTE_TITULO, 14, "bold")
FONT_TITULO_PEQUENO = (FONTE_TITULO, 12, "bold")
FONT_ABA = (FONTE_TITULO, 10, "bold")
FONT_ROTULO = (FONTE_TITULO, 8, "bold")
FONT_NOME_GRANDE = (FONTE_TEXTO, 22)
FONT_NOME_MEDIO = (FONTE_TEXTO, 18)
FONT_NOME = (FONTE_TEXTO, 15)
FONT_TEXTO = (FONTE_TEXTO, 12)
FONT_TEXTO_ITALICO = (FONTE_TEXTO, 12, "italic")


def resource_path(rel):
    """Caminho de um recurso embutido — funciona rodando o .py ou o .exe do PyInstaller."""
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, rel)


def load_embedded_fonts():
    """Registra as fontes da pasta fonts/ só para este processo (Windows).
    Precisa rodar ANTES de criar a janela Tk."""
    if sys.platform != "win32":
        return
    try:
        import ctypes
        FR_PRIVATE = 0x10
        add_font = ctypes.windll.gdi32.AddFontResourceExW
        for root, _, files in os.walk(resource_path("fonts")):
            for fname in files:
                if fname.lower().endswith((".ttf", ".otf")):
                    add_font(os.path.join(root, fname), FR_PRIVATE, 0)
    except Exception as e:
        print("Erro ao carregar fontes embutidas:", e)


def _init_fonts(root):
    """Confere em tkinter.font.families() o nome real registrado de cada fonte
    e monta as constantes de fonte. Se a fonte não carregou, cai para
    Palatino Linotype / Georgia sem quebrar nada."""
    global FONTE_TITULO, FONTE_TEXTO
    global FONT_TITULO_GRANDE, FONT_TITULO_MEDIO, FONT_TITULO_JANELA, FONT_TITULO_PEQUENO
    global FONT_ABA, FONT_ROTULO
    global FONT_NOME_GRANDE, FONT_NOME_MEDIO, FONT_NOME, FONT_TEXTO, FONT_TEXTO_ITALICO

    available = {f.lower(): f for f in tkfont.families(root)}

    def pick(*candidates):
        for c in candidates:
            if c.lower() in available:
                return available[c.lower()]
        return "Georgia"

    FONTE_TITULO = pick("Cinzel", "Palatino Linotype", "Georgia")
    FONTE_TEXTO = pick("IM FELL English", "IM Fell English", "Georgia", "Palatino Linotype")

    FONT_TITULO_GRANDE = (FONTE_TITULO, 19, "bold")
    FONT_TITULO_MEDIO = (FONTE_TITULO, 15, "bold")
    FONT_TITULO_JANELA = (FONTE_TITULO, 14, "bold")
    FONT_TITULO_PEQUENO = (FONTE_TITULO, 12, "bold")
    FONT_ABA = (FONTE_TITULO, 10, "bold")
    FONT_ROTULO = (FONTE_TITULO, 8, "bold")
    FONT_NOME_GRANDE = (FONTE_TEXTO, 22)
    FONT_NOME_MEDIO = (FONTE_TEXTO, 18)
    FONT_NOME = (FONTE_TEXTO, 15)
    FONT_TEXTO = (FONTE_TEXTO, 12)
    FONT_TEXTO_ITALICO = (FONTE_TEXTO, 12, "italic")


def load_data():
    if os.path.exists(DATA_FILE):
        try:
            with open(DATA_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict) and "entries" in data:
                return data
        except Exception as e:
            print("Erro ao carregar dados:", e)
    return {"title": APP_TITLE_DEFAULT, "entries": []}


def _snapshot_current_file():
    """Copia o estado atual do arquivo de dados para versoes/ antes de
    sobrescrevê-lo, e descarta as versões mais antigas além do limite."""
    if not os.path.exists(DATA_FILE):
        return
    try:
        os.makedirs(VERSIONS_DIR, exist_ok=True)
        stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S_%f")[:-3]
        dest = os.path.join(VERSIONS_DIR, f"versao_{stamp}.json")
        shutil.copy2(DATA_FILE, dest)
        _prune_versions()
    except Exception as e:
        print("Erro ao criar versão:", e)


def _prune_versions():
    try:
        files = list_versions()
        for path, _ in files[MAX_VERSIONS:]:
            os.remove(path)
    except Exception as e:
        print("Erro ao limpar versões antigas:", e)


def list_versions():
    """Retorna [(caminho, datetime), ...] das versões salvas, mais recente primeiro."""
    if not os.path.isdir(VERSIONS_DIR):
        return []
    result = []
    for fname in os.listdir(VERSIONS_DIR):
        if fname.startswith("versao_") and fname.endswith(".json"):
            path = os.path.join(VERSIONS_DIR, fname)
            try:
                stamp = fname[len("versao_"):-len(".json")]
                dt = datetime.datetime.strptime(stamp, "%Y%m%d_%H%M%S_%f")
            except Exception:
                dt = datetime.datetime.fromtimestamp(os.path.getmtime(path))
            result.append((path, dt))
    result.sort(key=lambda x: x[1], reverse=True)
    return result


def load_version(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def save_data(data, snapshot=True):
    try:
        if snapshot:
            _snapshot_current_file()
        tmp = DATA_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        shutil.move(tmp, DATA_FILE)
        return True
    except Exception as e:
        print("Erro ao salvar dados:", e)
        return False


def new_id():
    return uuid.uuid4().hex[:10]


def find_entry(entries, name, category):
    n = (name or "").strip().lower()
    for e in entries:
        if e.get("category") == category and (e.get("name") or "").strip().lower() == n:
            return e
    return None


def entry_matches(entry, query):
    if not query:
        return True
    q = query.strip().lower()
    hay = " ".join([
        entry.get("name", ""),
        entry.get("summary", ""),
        " ".join(entry.get("tags", [])),
        " ".join((l.get("session", "") + " " + l.get("text", "")) for l in entry.get("log", [])),
    ]).lower()
    return q in hay


# ---------------------------------------------------------------------------
# Laços: tipos, relações nos dois sentidos e sugestões
# (funções puras, sem Tk — podem ser testadas sem abrir janela)
# ---------------------------------------------------------------------------

def rel_type(rel):
    """Chave do tipo de um item de "related"; sem tipo ou desconhecido = "ligado"."""
    t = rel.get("type") if isinstance(rel, dict) else None
    return t if t in RELATION_MAP else DEFAULT_RELATION


def relation_color(type_key):
    return GROUP_MAP[RELATION_MAP[type_key]["group"]]["color"]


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

    result.sort(key=lambda x: (RELATION_KEYS.index(x["type"]), x["direction"] == "in"))
    return result


def group_relations(rels):
    """[(rótulo, [laços...]), ...] na ordem em que os rótulos aparecem."""
    groups = {}
    for r in rels:
        groups.setdefault(r["label"], []).append(r)
    return list(groups.items())


def normalize_text(s):
    """Minúsculas e sem acentos ("Águas" -> "aguas")."""
    decomposed = unicodedata.normalize("NFKD", s or "")
    return "".join(c for c in decomposed if not unicodedata.combining(c)).lower()


def normalize_session(label):
    """Rótulo de sessão normalizado: "Sessão  12" e "sessao 12" viram "sessao 12"."""
    return " ".join(normalize_text(label).split())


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


def find_mentions(entries):
    """Procura, no resumo e no histórico de cada entrada A, nomes e apelidos das
    outras entradas (sem diferenciar maiúsculas/acentos, só palavra inteira).
    Retorna [{source, target, snippet, session}, ...]."""
    terms = _mention_terms(entries)
    if not terms:
        return []
    alternatives = [r"\s+".join(re.escape(w) for w in t.split())
                    for t in sorted(terms, key=len, reverse=True)]
    pattern = re.compile(r"(?<!\w)(" + "|".join(alternatives) + r")(?!\w)")

    found = []
    for a in entries:
        texts = [(a.get("summary") or "", "")]
        texts += [(l.get("text") or "", l.get("session") or "")
                  for l in a.get("log", []) if isinstance(l, dict)]
        for text, session in texts:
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


def _natural_key(s):
    return [int(p) if p.isdigit() else p for p in re.split(r"(\d+)", normalize_text(s))]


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
        for r in e.get("related", []):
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
    return sorted(suggestions.values(),
                  key=lambda s: (order[s["origin"]], -(len(s["mentions"]) + len(s["sessions"])),
                                 normalize_text(by_id[s["a"]]["name"]), normalize_text(by_id[s["b"]]["name"])))


# ---------------------------------------------------------------------------
# Aplicação principal
# ---------------------------------------------------------------------------

class CodiceApp(tk.Tk):
    def __init__(self):
        super().__init__()
        _init_fonts(self)
        self.data = load_data()
        self.current_filter = "todos"
        self.search_var = tk.StringVar()
        self.search_var.trace_add("write", lambda *a: self.on_search_changed())

        self.title(self.data.get("title", APP_TITLE_DEFAULT))
        self.geometry("1220x780")
        self.minsize(920, 600)
        self.configure(bg=COURO)

        # Estado do grafo 3D (rede de conexões)
        self.node_positions = {}   # id -> [x, y, z]  (espaço do mundo, origem no centro)
        self.node_entries = {}     # id -> entry (cache rápido pro render)
        self.graph_edges = []      # [(id1, id2), ...]  — apenas dados, não itens de canvas
        self.edge_types = {}       # (id1, id2) -> tipo do laço (cor da linha)
        self.suggestions = []      # laços sugeridos pendentes (ver compute_suggestions)
        self.node_screen = {}      # id -> (screen_x, screen_y, screen_radius, depth)  — última projeção
        self.selected_id = None
        self.physics_running = False

        # câmera orbital
        self.cam_yaw = 0.6     # radianos
        self.cam_pitch = -0.35
        self.cam_distance = 620.0
        self._drag_last = None
        self._drag_total = 0.0

        self._build_layout()
        self.refresh_all()

        self.protocol("WM_DELETE_WINDOW", self.on_close)

    # ------------------------------------------------------------------
    # Layout geral
    # ------------------------------------------------------------------
    def _build_layout(self):
        self._setup_styles()
        self._build_sidebar()

        right = tk.Frame(self, bg=COURO)
        right.pack(side="left", fill="both", expand=True)

        self.notebook = ttk.Notebook(right)
        self.notebook.pack(fill="both", expand=True)

        self.lista_tab = tk.Frame(self.notebook, bg=PERGAMINHO)
        self.rede_tab = tk.Frame(self.notebook, bg=PERGAMINHO)
        self.notebook.add(self.lista_tab, text="Tomo")
        self.notebook.add(self.rede_tab, text="Teia do Destino")
        self.notebook.bind("<<NotebookTabChanged>>", self.on_tab_changed)

        self._build_lista_tab()
        self._build_rede_tab()

    def _setup_styles(self):
        style = ttk.Style(self)
        try:
            style.theme_use("clam")
        except Exception:
            pass

        # barra de abas: couro; aba selecionada vira pergaminho
        style.configure("TNotebook", background=COURO, borderwidth=0,
                        bordercolor=COURO, lightcolor=COURO, darkcolor=COURO,
                        tabmargins=(8, 8, 0, 0))
        style.configure("TNotebook.Tab", background=COURO, foreground=OURO,
                        bordercolor=COURO_BORDA, lightcolor=COURO, darkcolor=COURO,
                        padding=(20, 8), font=FONT_ABA)
        style.map("TNotebook.Tab",
                  background=[("selected", PERGAMINHO), ("active", COURO_CLARO)],
                  foreground=[("selected", TINTA)],
                  lightcolor=[("selected", PERGAMINHO)],
                  bordercolor=[("selected", PERGAMINHO_BORDA)],
                  expand=[("selected", (0, 2, 0, 0))])

        # combobox + sua lista suspensa
        style.configure("TCombobox", fieldbackground=PERGAMINHO_CARTAO, background=PERGAMINHO,
                        foreground=TINTA, arrowcolor=TINTA_SUAVE, bordercolor=PERGAMINHO_BORDA,
                        lightcolor=PERGAMINHO_CARTAO, darkcolor=PERGAMINHO_CARTAO,
                        selectbackground=PERGAMINHO_CARTAO, selectforeground=TINTA, padding=4)
        style.map("TCombobox",
                  fieldbackground=[("readonly", PERGAMINHO_CARTAO)],
                  foreground=[("readonly", TINTA)],
                  background=[("active", PERGAMINHO_BORDA), ("pressed", PERGAMINHO_BORDA)],
                  bordercolor=[("focus", OURO_FOSCO)],
                  selectbackground=[("readonly", PERGAMINHO_CARTAO)],
                  selectforeground=[("readonly", TINTA)])
        self.option_add("*TCombobox*Listbox.background", PERGAMINHO_CARTAO)
        self.option_add("*TCombobox*Listbox.foreground", TINTA)
        self.option_add("*TCombobox*Listbox.selectBackground", OURO)
        self.option_add("*TCombobox*Listbox.selectForeground", COURO)
        self.option_add("*TCombobox*Listbox.font", FONT_UI)
        self.option_add("*TCombobox*Listbox.relief", "flat")

        # barras de rolagem em tons de pergaminho
        style.configure("Pergaminho.Vertical.TScrollbar", background=PERGAMINHO_BORDA,
                        troughcolor=PERGAMINHO, bordercolor=PERGAMINHO,
                        lightcolor=PERGAMINHO_BORDA, darkcolor=PERGAMINHO_BORDA,
                        arrowcolor=TINTA_SUAVE, gripcount=0, arrowsize=12)
        style.map("Pergaminho.Vertical.TScrollbar",
                  background=[("active", OURO_FOSCO), ("pressed", OURO_FOSCO)],
                  lightcolor=[("active", OURO_FOSCO)], darkcolor=[("active", OURO_FOSCO)],
                  arrowcolor=[("active", PERGAMINHO_CARTAO)])

    # ------------------------------------------------------------------
    # Peças visuais reutilizáveis
    # ------------------------------------------------------------------
    def _scrollbar(self, parent, command):
        return ttk.Scrollbar(parent, orient="vertical", command=command,
                             style="Pergaminho.Vertical.TScrollbar")

    def _scrollable(self, parent, bg=PERGAMINHO):
        """Área rolável (canvas + barra de pergaminho). Retorna (moldura, frame interno)."""
        wrap = tk.Frame(parent, bg=bg)
        canvas = tk.Canvas(wrap, bg=bg, highlightthickness=0)
        vscroll = self._scrollbar(wrap, canvas.yview)
        inner = tk.Frame(canvas, bg=bg)
        inner.bind("<Configure>", lambda e: canvas.configure(scrollregion=canvas.bbox("all")))
        win_id = canvas.create_window((0, 0), window=inner, anchor="nw")
        canvas.bind("<Configure>", lambda e: canvas.itemconfig(win_id, width=e.width))
        canvas.configure(yscrollcommand=vscroll.set)
        canvas.pack(side="left", fill="both", expand=True)
        vscroll.pack(side="right", fill="y")

        def _wheel(e):
            if inner.winfo_height() > canvas.winfo_height():
                canvas.yview_scroll(int(-1 * (e.delta / 120)), "units")

        def _leave(e):
            # o <Leave> também dispara ao entrar num filho; só solta a roda ao sair de verdade
            inside = wrap.winfo_containing(e.x_root, e.y_root)
            path = str(inside) if inside is not None else ""
            if path != str(wrap) and not path.startswith(str(wrap) + "."):
                canvas.unbind_all("<MouseWheel>")

        wrap.bind("<Enter>", lambda e: canvas.bind_all("<MouseWheel>", _wheel))
        wrap.bind("<Leave>", _leave)
        wrap.wheel = _wheel
        return wrap, inner

    def _guard_wheel(self, combo, scroll_wrap):
        """A roda do mouse sobre um Combobox troca o valor dele; dentro de uma área
        rolável, ela passa a rolar a área em vez disso."""
        combo.bind("<MouseWheel>", lambda e: (scroll_wrap.wheel(e), "break")[1])

    def _ornament(self, parent, glyph, bg, line_color, fg, width=None, padx=0, pady=0, side="top"):
        """Divisória com um ornamento no meio: ───── ⚜ ─────."""
        row = tk.Frame(parent, bg=bg, width=width or 1)
        if width:
            row.pack(side=side, anchor="w", padx=padx, pady=pady)
        else:
            row.pack(side=side, fill="x", padx=padx, pady=pady)
        row.grid_columnconfigure(0, weight=1)
        row.grid_columnconfigure(2, weight=1)
        tk.Frame(row, bg=line_color, height=1).grid(row=0, column=0, sticky="ew")
        tk.Label(row, text=glyph, bg=bg, fg=fg, font=("Segoe UI Symbol", 10)).grid(row=0, column=1, padx=8)
        tk.Frame(row, bg=line_color, height=1).grid(row=0, column=2, sticky="ew")
        if width:
            row.configure(height=20)
            row.grid_propagate(False)
            row.grid_rowconfigure(0, weight=1)
        return row

    def _section_ornament(self, parent, bg=PERGAMINHO):
        return self._ornament(parent, "❦", bg, PERGAMINHO_BORDA, OURO_FOSCO, width=170)

    def _window(self, title, geometry, modal=True):
        """Janela em pergaminho com faixa superior em couro e o título em dourado."""
        win = tk.Toplevel(self, bg=PERGAMINHO)
        win.title(title)
        win.geometry(geometry)
        win.configure(bg=PERGAMINHO)
        if modal:
            win.transient(self)
            win.grab_set()
        band = tk.Frame(win, bg=COURO)
        band.pack(fill="x")
        tk.Label(band, text=title, bg=COURO, fg=OURO, font=FONT_TITULO_JANELA,
                 anchor="w", padx=22, pady=12).pack(fill="x")
        tk.Frame(win, bg=OURO_FOSCO, height=2).pack(fill="x")
        return win

    def _button(self, parent, text, command, kind="secondary", bg=PERGAMINHO, **kw):
        """Botões sobre pergaminho: 'primary' (ouro), 'secondary' ou 'danger' (lacre)."""
        if kind == "primary":
            opts = dict(bg=OURO, fg=COURO, activebackground=OURO_FOSCO, activeforeground=COURO,
                        font=FONT_UI_BOLD, highlightthickness=0, bd=0)
        else:
            opts = dict(bg=PERGAMINHO_CARTAO, fg=LACRE if kind == "danger" else TINTA,
                        activebackground=PERGAMINHO, activeforeground=LACRE if kind == "danger" else TINTA,
                        font=FONT_UI, highlightbackground=PERGAMINHO_BORDA, highlightthickness=1, bd=0)
        opts.update(kw)
        return tk.Button(parent, text=text, command=command, relief="flat", cursor="hand2", **opts)

    def _field_style(self):
        """Opções comuns de tk.Entry / tk.Text sobre pergaminho."""
        return dict(bg=PERGAMINHO_CARTAO, fg=TINTA, insertbackground=TINTA, relief="flat",
                    font=FONT_UI, highlightthickness=1, highlightbackground=PERGAMINHO_BORDA,
                    highlightcolor=OURO_FOSCO, selectbackground=OURO, selectforeground=COURO)

    # ------------------------------------------------------------------
    # Sidebar
    # ------------------------------------------------------------------
    def _build_sidebar(self):
        sb = tk.Frame(self, bg=COURO, width=220)
        sb.pack(side="left", fill="y")
        sb.pack_propagate(False)
        # costura dourada separando a lateral do conteúdo
        tk.Frame(self, bg=COURO_BORDA, width=1).pack(side="left", fill="y")

        top = tk.Frame(sb, bg=COURO)
        top.pack(fill="x", padx=16, pady=(22, 10))

        self.title_label = tk.Label(top, text=self.data.get("title", APP_TITLE_DEFAULT),
                                     bg=COURO, fg=OURO, font=FONT_TITULO_MEDIO,
                                     anchor="w", justify="left", wraplength=185, cursor="hand2")
        self.title_label.pack(fill="x")
        self.title_label.bind("<Double-Button-1>", self.rename_codex)

        tk.Label(top, text="crônicas do reino", bg=COURO, fg=TEXTO_COURO_SUAVE,
                 font=FONT_TEXTO_ITALICO, anchor="w").pack(fill="x", pady=(2, 0))

        self._ornament(sb, "⚜", COURO, COURO_BORDA, OURO_FOSCO, padx=14, pady=6)

        # busca
        search_frame = tk.Frame(sb, bg=COURO)
        search_frame.pack(fill="x", padx=14, pady=(6, 10))
        entry = tk.Entry(search_frame, textvariable=self.search_var, bg=PERGAMINHO_CARTAO, fg=TINTA,
                          insertbackground=TINTA, relief="flat", font=FONT_UI,
                          highlightthickness=1, highlightbackground=COURO_BORDA, highlightcolor=OURO,
                          selectbackground=OURO, selectforeground=COURO)
        entry.insert(0, "")
        entry.pack(fill="x", ipady=5)
        entry.bind("<FocusIn>", lambda e: None)
        self._search_placeholder(entry)

        # navegação por categoria
        self.nav_frame = tk.Frame(sb, bg=COURO)
        self.nav_frame.pack(fill="x", padx=8)
        self.nav_labels = {}
        self._build_nav_items()

        # ações
        actions = tk.Frame(sb, bg=COURO)
        actions.pack(side="bottom", fill="x", padx=14, pady=(4, 14))

        def make_btn(parent, text, cmd, primary=False):
            b = tk.Button(parent, text=text, command=cmd, relief="flat",
                          bg=OURO if primary else COURO, fg=COURO if primary else TEXTO_COURO_SUAVE,
                          activebackground=OURO_FOSCO if primary else COURO_CLARO,
                          activeforeground=COURO if primary else TEXTO_COURO,
                          font=FONT_UI_BOLD if primary else FONT_UI,
                          bd=0,
                          highlightbackground=COURO_BORDA, highlightthickness=1 if not primary else 0,
                          anchor="w", padx=10, pady=5, cursor="hand2")
            b.pack(fill="x", pady=2)
            if not primary:
                b.bind("<Enter>", lambda e: b.configure(bg=COURO_CLARO, fg=TEXTO_COURO))
                b.bind("<Leave>", lambda e: b.configure(bg=COURO, fg=TEXTO_COURO_SUAVE))
            return b

        make_btn(actions, "+  Nova entrada", self.open_new_entry_dialog, primary=True)
        make_btn(actions, "↓  Importar sessão", self.open_import_dialog)
        self.suggest_btn = make_btn(actions, "✧  Laços sugeridos (0)", self.open_suggestions)
        make_btn(actions, "⇪  Exportar backup", self.export_backup)
        make_btn(actions, "🕐  Histórico de versões", self.open_version_history)
        make_btn(actions, "⌂  Abrir pasta dos dados", self.open_data_folder)
        make_btn(actions, "?  Ajuda", self.open_help)

        self._ornament(sb, "✦", COURO, COURO_BORDA, OURO_FOSCO, padx=14, side="bottom")

    def _search_placeholder(self, entry_widget):
        placeholder = "Buscar por nome, tag, texto..."
        self._search_placeholder_text = placeholder  # set before inserting, so the trace below sees it
        entry_widget.insert(0, placeholder)
        entry_widget.config(fg=TINTA_FRACA)

        def on_focus_in(e):
            if entry_widget.get() == placeholder:
                entry_widget.delete(0, "end")
                entry_widget.config(fg=TINTA)

        def on_focus_out(e):
            if not entry_widget.get():
                entry_widget.insert(0, placeholder)
                entry_widget.config(fg=TINTA_FRACA)

        entry_widget.bind("<FocusIn>", on_focus_in)
        entry_widget.bind("<FocusOut>", on_focus_out)

    def on_search_changed(self):
        val = self.search_var.get()
        if val == getattr(self, "_search_placeholder_text", None):
            val = ""
        self.current_search = val
        # a busca pode disparar antes do resto da interface existir (durante a
        # inicialização do placeholder) — nesse caso, não há nada a atualizar ainda.
        if not hasattr(self, "lista_title"):
            return
        self.refresh_lista()
        if hasattr(self, "rede_canvas"):
            self._render_rede_3d()

    def _build_nav_items(self):
        for w in self.nav_frame.winfo_children():
            w.destroy()
        items = [{"key": "todos", "label": "Todos", "color": None}] + CATEGORIES
        for it in items:
            count = len(self.data["entries"]) if it["key"] == "todos" else \
                len([e for e in self.data["entries"] if e["category"] == it["key"]])
            row = tk.Frame(self.nav_frame, bg=COURO)
            row.pack(fill="x", pady=1)

            active = self.current_filter == it["key"]
            row_bg = COURO_CLARO if active else COURO
            row.configure(bg=row_bg)

            # filete dourado marcando o item ativo
            mark = tk.Frame(row, bg=OURO if active else row_bg, width=2)
            mark.pack(side="left", fill="y")

            dot_color = it["color"] or OURO_FOSCO
            dot = tk.Canvas(row, width=8, height=8, bg=row_bg, highlightthickness=0)
            dot.create_oval(1, 1, 8, 8, fill=dot_color, outline="")
            dot.pack(side="left", padx=(8, 8), pady=6)

            lbl = tk.Label(row, text=it["label"], bg=row_bg,
                            fg=TEXTO_COURO if active else TEXTO_COURO_SUAVE, font=FONT_UI, anchor="w")
            lbl.pack(side="left", fill="x", expand=True, pady=6)

            cnt = tk.Label(row, text=str(count), bg=row_bg, fg=TEXTO_COURO_SUAVE, font=FONT_SMALL)
            cnt.pack(side="right", padx=10)

            def set_row_bg(color, widgets=(row, dot, lbl, cnt), mark=mark, active=active):
                for w in widgets:
                    w.configure(bg=color)
                if not active:
                    mark.configure(bg=color)

            for widget in (row, mark, dot, lbl, cnt):
                widget.bind("<Button-1>", lambda e, k=it["key"]: self.set_filter(k))
                widget.configure(cursor="hand2")
            if not active:
                def on_leave(e, r=row, f=set_row_bg):
                    inside = r.winfo_containing(e.x_root, e.y_root)
                    path = str(inside) if inside is not None else ""
                    if path != str(r) and not path.startswith(str(r) + "."):
                        f(COURO)
                row.bind("<Enter>", lambda e, f=set_row_bg: f(COURO_CLARO))
                row.bind("<Leave>", on_leave)

    def set_filter(self, key):
        self.current_filter = key
        self._build_nav_items()
        self.refresh_lista()

    def rename_codex(self, event=None):
        new_title = simpledialog.askstring("Renomear códice", "Novo título:",
                                            initialvalue=self.data.get("title", APP_TITLE_DEFAULT),
                                            parent=self)
        if new_title:
            self.data["title"] = new_title.strip()
            self.title_label.config(text=self.data["title"])
            self.title(self.data["title"])
            save_data(self.data)

    # ------------------------------------------------------------------
    # Aba Lista
    # ------------------------------------------------------------------
    def _build_lista_tab(self):
        header = tk.Frame(self.lista_tab, bg=PERGAMINHO)
        header.pack(fill="x", padx=26, pady=(22, 4))
        self.lista_title = tk.Label(header, text="O Códice Completo", bg=PERGAMINHO, fg=TINTA,
                                    font=FONT_TITULO_GRANDE, anchor="w")
        self.lista_title.pack(anchor="w")
        self._section_ornament(header)
        self.lista_meta = tk.Label(header, text="", bg=PERGAMINHO, fg=TINTA_FRACA, font=FONT_SMALL, anchor="w")
        self.lista_meta.pack(anchor="w", pady=(0, 10))

        container = tk.Frame(self.lista_tab, bg=PERGAMINHO)
        container.pack(fill="both", expand=True, padx=26, pady=(0, 20))

        self.lista_canvas = tk.Canvas(container, bg=PERGAMINHO, highlightthickness=0)
        vscroll = self._scrollbar(container, self.lista_canvas.yview)
        self.lista_inner = tk.Frame(self.lista_canvas, bg=PERGAMINHO)

        self.lista_inner.bind("<Configure>",
                               lambda e: self.lista_canvas.configure(scrollregion=self.lista_canvas.bbox("all")))
        self._lista_window = self.lista_canvas.create_window((0, 0), window=self.lista_inner, anchor="nw")
        self.lista_canvas.bind("<Configure>",
                                lambda e: self.lista_canvas.itemconfig(self._lista_window, width=e.width))
        self.lista_canvas.configure(yscrollcommand=vscroll.set)
        self.lista_canvas.pack(side="left", fill="both", expand=True)
        vscroll.pack(side="right", fill="y")

        def _wheel(e):
            self.lista_canvas.yview_scroll(int(-1 * (e.delta / 120)), "units")

        self.lista_canvas.bind("<Enter>", lambda e: self.lista_canvas.bind_all("<MouseWheel>", _wheel))
        self.lista_canvas.bind("<Leave>", lambda e: self.lista_canvas.unbind_all("<MouseWheel>"))

    def refresh_lista(self):
        for w in self.lista_inner.winfo_children():
            w.destroy()

        label = "O Códice Completo" if self.current_filter == "todos" else CAT_MAP[self.current_filter]["label"]
        self.lista_title.config(text=label)

        search = getattr(self, "current_search", "")
        entries = [e for e in self.data["entries"]
                   if (self.current_filter == "todos" or e["category"] == self.current_filter)
                   and entry_matches(e, search)]
        entries.sort(key=lambda e: e.get("name", "").lower())

        self.lista_meta.config(text=f"{len(entries)} {'entrada' if len(entries) == 1 else 'entradas'}")

        if not entries:
            empty = tk.Frame(self.lista_inner, bg=PERGAMINHO_CARTAO,
                             highlightbackground=PERGAMINHO_BORDA, highlightthickness=1)
            empty.pack(fill="x", pady=30, padx=2)
            tk.Label(empty, text="❦", bg=PERGAMINHO_CARTAO, fg=OURO_FOSCO,
                     font=("Segoe UI Symbol", 16)).pack(pady=(14, 0))
            tk.Label(empty, text="Páginas em branco", bg=PERGAMINHO_CARTAO, fg=TINTA,
                     font=FONT_TITULO_PEQUENO, pady=4).pack()
            tk.Label(empty, text="Crie uma entrada ou importe as anotações da sua sessão.",
                     bg=PERGAMINHO_CARTAO, fg=TINTA_SUAVE, font=FONT_UI).pack(pady=(0, 18))
            return

        for e in entries:
            self._make_card(self.lista_inner, e)

    def _make_card(self, parent, entry):
        cat = CAT_MAP[entry["category"]]
        outer = tk.Frame(parent, bg=PERGAMINHO_CARTAO, cursor="hand2",
                         highlightbackground=PERGAMINHO_BORDA, highlightthickness=1)
        outer.pack(fill="x", pady=4, padx=(0, 6))

        stripe = tk.Frame(outer, bg=cat["ink"], width=4)
        stripe.pack(side="left", fill="y")

        body = tk.Frame(outer, bg=PERGAMINHO_CARTAO)
        body.pack(side="left", fill="both", expand=True, padx=(12, 12), pady=10)

        top_row = tk.Frame(body, bg=PERGAMINHO_CARTAO)
        top_row.pack(fill="x")
        tk.Label(top_row, text=entry["name"], bg=PERGAMINHO_CARTAO, fg=TINTA, font=FONT_NOME,
                  anchor="w").pack(side="left")
        tk.Label(top_row, text=cat["label"].lower(), bg=PERGAMINHO_CARTAO, fg=cat["ink"], font=FONT_ROTULO
                  ).pack(side="right")

        if entry.get("summary"):
            tk.Label(body, text=entry["summary"], bg=PERGAMINHO_CARTAO, fg=TINTA_SUAVE, font=FONT_TEXTO,
                      anchor="w", justify="left", wraplength=760).pack(fill="x", pady=(2, 0))

        tags = entry.get("tags", [])
        if tags:
            tag_row = tk.Frame(body, bg=PERGAMINHO_CARTAO)
            tag_row.pack(fill="x", pady=(8, 0))
            for t in tags[:6]:
                tk.Label(tag_row, text=t, bg=PERGAMINHO, fg=TINTA_SUAVE, font=FONT_SMALL,
                          highlightbackground=PERGAMINHO_BORDA, highlightthickness=1, padx=7, pady=2
                          ).pack(side="left", padx=(0, 5))

        for w in (outer, body, top_row, stripe):
            w.bind("<Button-1>", lambda e, en=entry: self.open_entry_detail(en))
        for child in body.winfo_children():
            child.bind("<Button-1>", lambda e, en=entry: self.open_entry_detail(en))

    # ------------------------------------------------------------------
    # Aba Rede de Conexões
    # ------------------------------------------------------------------
    def _build_rede_tab(self):
        wrap = tk.Frame(self.rede_tab, bg=PERGAMINHO)
        wrap.pack(fill="both", expand=True)

        self.rede_canvas = tk.Canvas(wrap, bg=TEIA_FUNDO, highlightthickness=0)
        self.rede_canvas.pack(side="left", fill="both", expand=True)

        self.rede_panel = tk.Frame(wrap, bg=PERGAMINHO, width=260)
        self.rede_panel.pack(side="right", fill="y")
        self.rede_panel.pack_propagate(False)
        tk.Frame(wrap, bg=OURO_FOSCO, width=2).pack(side="right", fill="y")
        self._build_rede_panel_placeholder()

        self.rede_canvas.bind("<ButtonPress-1>", self._on_canvas_press)
        self.rede_canvas.bind("<B1-Motion>", self._on_canvas_drag)
        self.rede_canvas.bind("<ButtonRelease-1>", self._on_canvas_release)
        self.rede_canvas.bind("<MouseWheel>", self._on_canvas_zoom)   # Windows / macOS
        self.rede_canvas.bind("<Button-4>", self._on_canvas_zoom)     # Linux (scroll up)
        self.rede_canvas.bind("<Button-5>", self._on_canvas_zoom)     # Linux (scroll down)
        self.rede_canvas.bind("<Configure>", lambda e: self._render_rede_3d())

    def _build_rede_panel_placeholder(self):
        for w in self.rede_panel.winfo_children():
            w.destroy()
        tk.Label(self.rede_panel, text="teia do destino", bg=PERGAMINHO, fg=TINTA_SUAVE,
                  font=FONT_ROTULO, anchor="w").pack(fill="x", padx=18, pady=(22, 0), anchor="w")
        self._ornament(self.rede_panel, "❦", PERGAMINHO, PERGAMINHO_BORDA, OURO_FOSCO,
                       width=120, padx=18, pady=(0, 8))
        tk.Label(self.rede_panel,
                  text="Clique num nó para ver os detalhes e destacar suas conexões.\n\n"
                       "Arraste o espaço vazio para girar a estrutura em 3D — os nós continuam "
                       "se ajustando sozinhos. Use a roda do mouse para aproximar/afastar.",
                  bg=PERGAMINHO, fg=TINTA_SUAVE, font=FONT_UI, wraplength=220, justify="left", anchor="w"
                  ).pack(fill="x", padx=18)

        # legenda: cor da linha de cada grupo, desenhada sobre o fundo escuro da Teia
        tk.Label(self.rede_panel, text="laços", bg=PERGAMINHO, fg=TINTA_SUAVE,
                  font=FONT_ROTULO, anchor="w").pack(fill="x", padx=18, pady=(22, 4))
        legend = tk.Frame(self.rede_panel, bg=PERGAMINHO)
        legend.pack(fill="x", padx=18)
        for i, g in enumerate(RELATION_GROUPS):
            cell = tk.Frame(legend, bg=PERGAMINHO)
            cell.grid(row=i // 2, column=i % 2, sticky="w", padx=(0, 10), pady=2)
            swatch = tk.Canvas(cell, width=26, height=12, bg=TEIA_FUNDO, highlightthickness=0)
            swatch.create_line(4, 6, 22, 6, fill=g["color"], width=3)
            swatch.pack(side="left", padx=(0, 6))
            tk.Label(cell, text=g["label"], bg=PERGAMINHO, fg=TINTA, font=FONT_SMALL).pack(side="left")

    def rebuild_rede_graph(self):
        """Recalcula nós e arestas 3D a partir dos dados atuais, preservando posições existentes."""
        entries = self.data["entries"]
        self.node_entries = {e["id"]: e for e in entries}
        self.selected_id = None

        # posições 3D iniciais numa distribuição esférica (mantém quem já existia)
        for e in entries:
            if e["id"] not in self.node_positions:
                theta = random.uniform(0, 2 * math.pi)
                phi = math.acos(random.uniform(-1, 1))
                r = random.uniform(50, 220)
                x = r * math.sin(phi) * math.cos(theta)
                y = r * math.sin(phi) * math.sin(theta)
                z = r * math.cos(phi)
                self.node_positions[e["id"]] = [x, y, z]

        valid_ids = {e["id"] for e in entries}
        for old_id in list(self.node_positions.keys()):
            if old_id not in valid_ids:
                del self.node_positions[old_id]

        # arestas: resolve "related" (nome+categoria) para ids existentes.
        # Uma aresta por par; a cor vem do primeiro tipo específico declarado
        # (qualquer um que não seja "ligado").
        edges = []
        seen_pairs = set()
        self.edge_types = {}  # (id1, id2) -> chave do tipo usado na cor da linha
        for e in entries:
            for rel in e.get("related", []):
                target = find_entry(entries, rel.get("name"), rel.get("category"))
                if target and target["id"] != e["id"]:
                    pair = tuple(sorted([e["id"], target["id"]]))
                    if pair not in seen_pairs:
                        seen_pairs.add(pair)
                        edges.append(pair)
                    if self.edge_types.get(pair, DEFAULT_RELATION) == DEFAULT_RELATION:
                        self.edge_types[pair] = rel_type(rel)
        self.graph_edges = edges

        self._build_rede_panel_placeholder()
        self._render_rede_3d()

    # ---- interação: orbitar a câmera com arraste, zoom com a roda, clique para selecionar ----
    def _on_canvas_press(self, event):
        self._drag_last = (event.x, event.y)
        self._drag_total = 0.0

    def _on_canvas_drag(self, event):
        if self._drag_last is None:
            self._drag_last = (event.x, event.y)
            return
        lx, ly = self._drag_last
        dx, dy = event.x - lx, event.y - ly
        self._drag_total += abs(dx) + abs(dy)
        self._drag_last = (event.x, event.y)

        self.cam_yaw += dx * 0.012
        self.cam_pitch += dy * 0.012
        self.cam_pitch = max(-1.45, min(1.45, self.cam_pitch))
        self._render_rede_3d()

    def _on_canvas_release(self, event):
        if self._drag_total < 5:  # foi um clique, não um arraste
            self._pick_node(event.x, event.y)
        self._drag_last = None
        self._drag_total = 0.0

    def _on_canvas_zoom(self, event):
        delta = 0
        if getattr(event, "delta", 0):
            delta = event.delta
        elif getattr(event, "num", None) == 4:
            delta = 120
        elif getattr(event, "num", None) == 5:
            delta = -120
        self.cam_distance -= (delta / 120.0) * 40
        self.cam_distance = max(220.0, min(1600.0, self.cam_distance))
        self._render_rede_3d()

    def _pick_node(self, sx, sy):
        best_id, best_depth = None, None
        for node_id, (nx, ny, nr, depth) in self.node_screen.items():
            if math.hypot(sx - nx, sy - ny) <= max(nr, 10):
                if best_depth is None or depth < best_depth:
                    best_id, best_depth = node_id, depth
        self.select_node(best_id)

    def select_node(self, node_id):
        self.selected_id = node_id
        if node_id is None or node_id not in self.node_entries:
            self.selected_id = None
            self._build_rede_panel_placeholder()
            self._render_rede_3d()
            return

        entry = self.node_entries[node_id]
        cat = CAT_MAP[entry["category"]]

        for w in self.rede_panel.winfo_children():
            w.destroy()

        pad = dict(padx=18)
        tk.Label(self.rede_panel, text=cat["label"].lower(), bg=PERGAMINHO, fg=cat["ink"],
                  font=FONT_ROTULO, anchor="w").pack(fill="x", pady=(20, 4), **pad)
        tk.Label(self.rede_panel, text=entry["name"], bg=PERGAMINHO, fg=TINTA, font=FONT_NOME_MEDIO,
                  anchor="w", justify="left", wraplength=220).pack(fill="x", **pad)
        if entry.get("summary"):
            tk.Label(self.rede_panel, text=entry["summary"], bg=PERGAMINHO, fg=TINTA_SUAVE, font=FONT_TEXTO,
                      anchor="w", justify="left", wraplength=220).pack(fill="x", pady=(8, 0), **pad)

        # só laços com as duas pontas cadastradas, que são os que viram linha na Teia
        rels = [r for r in relations_of(self.data["entries"], entry) if r["other"]]
        if rels:
            n = len(rels)
            tk.Label(self.rede_panel, text=f"{n} {'laço' if n == 1 else 'laços'}", bg=PERGAMINHO,
                      fg=TINTA_SUAVE, font=FONT_ROTULO, anchor="w").pack(fill="x", pady=(16, 2), **pad)
            shown = 0
            for label, group in group_relations(rels):
                if shown >= 10:
                    break
                head = tk.Frame(self.rede_panel, bg=PERGAMINHO)
                head.pack(fill="x", pady=(6, 0), **pad)
                swatch = tk.Canvas(head, width=14, height=10, bg=TEIA_FUNDO, highlightthickness=0)
                swatch.create_line(2, 5, 12, 5, fill=relation_color(group[0]["type"]), width=3)
                swatch.pack(side="left", padx=(0, 6))
                tk.Label(head, text=label, bg=PERGAMINHO, fg=TINTA_SUAVE, font=FONT_SMALL_BOLD,
                          anchor="w").pack(side="left")
                for r in group[:10 - shown]:
                    row = tk.Frame(self.rede_panel, bg=PERGAMINHO)
                    row.pack(fill="x", padx=(38, 18))
                    tk.Label(row, text="●", bg=PERGAMINHO, fg=CAT_MAP[r["category"]]["ink"],
                              font=FONT_SMALL).pack(side="left", padx=(0, 6))
                    tk.Label(row, text=r["name"], bg=PERGAMINHO, fg=TINTA, font=FONT_UI, anchor="w"
                              ).pack(side="left", fill="x")
                    shown += 1
            if n > shown:
                tk.Label(self.rede_panel, text=f"… e mais {n - shown}", bg=PERGAMINHO, fg=TINTA_SUAVE,
                          font=FONT_SMALL, anchor="w").pack(fill="x", padx=(38, 18), pady=(2, 0))

        self._button(self.rede_panel, "Abrir ficha completa", lambda: self.open_entry_detail(entry),
                     kind="primary", pady=6).pack(fill="x", padx=18, pady=(20, 8))

        self._render_rede_3d()

    # ---- física 3D ----
    def start_physics(self):
        if not self.physics_running:
            self.physics_running = True
            self._physics_tick()

    def stop_physics(self):
        self.physics_running = False

    def _physics_tick(self):
        if not self.physics_running:
            return
        self._physics_step_3d()
        self._render_rede_3d()
        self.after(33, self._physics_tick)

    def _physics_step_3d(self):
        ids = list(self.node_positions.keys())
        n = len(ids)
        if n < 1:
            return

        forces = {i: [0.0, 0.0, 0.0] for i in ids}
        REPULSION_K = 70000.0
        SPRING_K = 0.015
        IDEAL_LEN = 150.0
        CENTER_K = 0.004

        for i in range(n):
            for j in range(i + 1, n):
                a, b = ids[i], ids[j]
                ax, ay, az = self.node_positions[a]
                bx, by, bz = self.node_positions[b]
                dx, dy, dz = ax - bx, ay - by, az - bz
                dist = math.sqrt(dx * dx + dy * dy + dz * dz) or 0.01
                dist = max(dist, 1.0)
                f = REPULSION_K / (dist * dist)
                fx, fy, fz = (dx / dist) * f, (dy / dist) * f, (dz / dist) * f
                forces[a][0] += fx; forces[a][1] += fy; forces[a][2] += fz
                forces[b][0] -= fx; forces[b][1] -= fy; forces[b][2] -= fz

        for (id1, id2) in self.graph_edges:
            if id1 not in self.node_positions or id2 not in self.node_positions:
                continue
            ax, ay, az = self.node_positions[id1]
            bx, by, bz = self.node_positions[id2]
            dx, dy, dz = bx - ax, by - ay, bz - az
            dist = math.sqrt(dx * dx + dy * dy + dz * dz) or 0.01
            f = SPRING_K * (dist - IDEAL_LEN)
            fx, fy, fz = (dx / dist) * f, (dy / dist) * f, (dz / dist) * f
            forces[id1][0] += fx; forces[id1][1] += fy; forces[id1][2] += fz
            forces[id2][0] -= fx; forces[id2][1] -= fy; forces[id2][2] -= fz

        for i in ids:
            x, y, z = self.node_positions[i]
            forces[i][0] += -x * CENTER_K
            forces[i][1] += -y * CENTER_K
            forces[i][2] += -z * CENTER_K

        MAXF = 16
        BOUND = 360
        for i in ids:
            x, y, z = self.node_positions[i]
            fx, fy, fz = forces[i]
            fx = max(-MAXF, min(MAXF, fx))
            fy = max(-MAXF, min(MAXF, fy))
            fz = max(-MAXF, min(MAXF, fz))
            x = max(-BOUND, min(BOUND, x + fx))
            y = max(-BOUND, min(BOUND, y + fy))
            z = max(-BOUND, min(BOUND, z + fz))
            self.node_positions[i] = [x, y, z]

    # ---- câmera / projeção / desenho ----
    def _project(self, pos, cx, cy):
        x, y, z = pos
        cos_y, sin_y = math.cos(self.cam_yaw), math.sin(self.cam_yaw)
        x1 = x * cos_y + z * sin_y
        z1 = -x * sin_y + z * cos_y
        y1 = y

        cos_p, sin_p = math.cos(self.cam_pitch), math.sin(self.cam_pitch)
        y2 = y1 * cos_p - z1 * sin_p
        z2 = y1 * sin_p + z1 * cos_p
        x2 = x1

        depth = max(z2 + self.cam_distance, 40.0)
        scale = self.cam_distance / depth
        return cx + x2 * scale, cy + y2 * scale, scale, depth

    def _blend(self, hex1, hex2, t):
        t = max(0.0, min(1.0, t))
        r1, g1, b1 = int(hex1[1:3], 16), int(hex1[3:5], 16), int(hex1[5:7], 16)
        r2, g2, b2 = int(hex2[1:3], 16), int(hex2[3:5], 16), int(hex2[5:7], 16)
        r = round(r1 + (r2 - r1) * t)
        g = round(g1 + (g2 - g1) * t)
        b = round(b1 + (b2 - b1) * t)
        return f"#{r:02x}{g:02x}{b:02x}"

    def _render_rede_3d(self):
        if not hasattr(self, "rede_canvas"):
            return
        canvas = self.rede_canvas
        canvas.delete("all")

        w = max(canvas.winfo_width(), 600)
        h = max(canvas.winfo_height(), 500)
        cx, cy = w / 2, h / 2

        search = getattr(self, "current_search", "")
        connected_ids = set()
        if self.selected_id:
            connected_ids.add(self.selected_id)
            for (id1, id2) in self.graph_edges:
                if id1 == self.selected_id:
                    connected_ids.add(id2)
                elif id2 == self.selected_id:
                    connected_ids.add(id1)

        projected = {}
        for node_id, pos in self.node_positions.items():
            sx, sy, scale, depth = self._project(pos, cx, cy)
            r = max(5, min(46, 16 * scale))
            projected[node_id] = (sx, sy, r, depth, scale)
        self.node_screen = {nid: (p[0], p[1], p[2], p[3]) for nid, p in projected.items()}

        draw_items = []
        for (id1, id2) in self.graph_edges:
            if id1 in projected and id2 in projected:
                depth_avg = (projected[id1][3] + projected[id2][3]) / 2
                draw_items.append(("edge", depth_avg, (id1, id2)))
        for node_id in projected:
            draw_items.append(("node", projected[node_id][3], node_id))
        draw_items.sort(key=lambda it: it[1], reverse=True)  # mais longe primeiro, mais perto por cima

        near_z = max(self.cam_distance - 360, 40)
        far_z = self.cam_distance + 360

        for kind, depth, payload in draw_items:
            depth_t = (depth - near_z) / max(far_z - near_z, 1.0)
            depth_t = max(0.0, min(1.0, depth_t))

            if kind == "edge":
                id1, id2 = payload
                x1, y1 = projected[id1][0], projected[id1][1]
                x2, y2 = projected[id2][0], projected[id2][1]
                type_color = relation_color(self.edge_types.get((id1, id2), DEFAULT_RELATION))
                if self.selected_id:
                    hot = id1 == self.selected_id or id2 == self.selected_id
                    color = (self._blend(type_color, TEIA_FUNDO, depth_t * 0.25) if hot
                             else self._blend(TEIA_APAGADO, TEIA_FUNDO, depth_t * 0.6))
                    width = 2.6 if hot else 1
                else:
                    ok1 = entry_matches(self.node_entries.get(id1, {}), search)
                    ok2 = entry_matches(self.node_entries.get(id2, {}), search)
                    if ok1 and ok2:  # na cor do tipo, um pouco contida para não ofuscar os nós
                        color = self._blend(type_color, TEIA_FUNDO, 0.15 + depth_t * 0.4)
                    else:
                        color = self._blend(TEIA_APAGADO, TEIA_FUNDO, depth_t * 0.55)
                    width = 1.6
                canvas.create_line(x1, y1, x2, y2, fill=color, width=width)
            else:
                node_id = payload
                entry = self.node_entries.get(node_id)
                if not entry:
                    continue
                sx, sy, r, _, scale = projected[node_id]
                cat = CAT_MAP[entry["category"]]
                matches = entry_matches(entry, search)
                emphasize = (node_id in connected_ids) if self.selected_id else matches

                core_color = cat["color"] if emphasize else self._blend(TEIA_APAGADO, TEIA_FUNDO, 0.2)
                core_color = self._blend(core_color, TEIA_FUNDO, depth_t * 0.35)

                if emphasize:  # halo "mágico" — anéis concêntricos esmaecendo pro fundo
                    canvas.create_oval(sx - r * 2.3, sy - r * 2.3, sx + r * 2.3, sy + r * 2.3,
                                        fill=self._blend(cat["color"], TEIA_FUNDO, 0.86), outline="")
                    canvas.create_oval(sx - r * 1.6, sy - r * 1.6, sx + r * 1.6, sy + r * 1.6,
                                        fill=self._blend(cat["color"], TEIA_FUNDO, 0.62), outline="")

                canvas.create_oval(sx - r, sy - r, sx + r, sy + r, fill=core_color, outline=TEIA_FUNDO,
                                    width=3 if node_id == self.selected_id else 2)
                if node_id == self.selected_id:
                    canvas.create_oval(sx - r - 2, sy - r - 2, sx + r + 2, sy + r + 2,
                                        outline=OURO, width=2)

                if r > 9:
                    initials = "".join([p[0] for p in entry["name"].split()[:2]]).upper() or "?"
                    canvas.create_text(sx, sy, text=initials, fill=COURO,
                                        font=("Segoe UI", max(6, int(r * 0.55)), "bold"))
                if r > 7:
                    label_color = (TEIA_TEXTO if emphasize
                                   else self._blend(TEIA_TEXTO_FRACO, TEIA_FUNDO, depth_t * 0.5))
                    canvas.create_text(sx, sy + r + 11, text=entry["name"], fill=label_color,
                                        font=("Segoe UI", max(7, int(8 * scale))))

    def on_tab_changed(self, event=None):
        current = self.notebook.index(self.notebook.select())
        if current == 1:  # aba Rede
            self.rebuild_rede_graph()
            self.start_physics()
        else:
            self.stop_physics()

    # ------------------------------------------------------------------
    # Detalhe de entrada
    # ------------------------------------------------------------------
    def open_entry_detail(self, entry):
        win = tk.Toplevel(self, bg=PERGAMINHO)
        win.title(entry["name"])
        win.geometry("480x620")
        win.configure(bg=PERGAMINHO)

        cat = CAT_MAP[entry["category"]]

        # faixa em couro: categoria (cor viva) + nome da entrada em dourado
        band = tk.Frame(win, bg=COURO)
        band.pack(fill="x")
        tk.Label(band, text=cat["label"].lower(), bg=COURO, fg=cat["color"], font=FONT_ROTULO,
                  anchor="w").pack(fill="x", padx=24, pady=(14, 0))
        tk.Label(band, text=entry["name"], bg=COURO, fg=OURO, font=FONT_NOME_GRANDE,
                  anchor="w", justify="left", wraplength=420).pack(fill="x", padx=24, pady=(0, 12))
        tk.Frame(win, bg=OURO_FOSCO, height=2).pack(fill="x")

        top = tk.Frame(win, bg=PERGAMINHO)
        top.pack(fill="x", padx=24, pady=(14, 0))

        if entry.get("summary"):
            tk.Label(top, text=entry["summary"], bg=PERGAMINHO, fg=TINTA, font=FONT_TEXTO,
                      anchor="w", justify="left", wraplength=420).pack(anchor="w", pady=(0, 8))

        tags = entry.get("tags", [])
        if tags:
            tag_row = tk.Frame(top, bg=PERGAMINHO)
            tag_row.pack(anchor="w", pady=(0, 10))
            for t in tags:
                tk.Label(tag_row, text=t, bg=PERGAMINHO_CARTAO, fg=TINTA_SUAVE, font=FONT_SMALL,
                          highlightbackground=PERGAMINHO_BORDA, highlightthickness=1, padx=7, pady=2
                          ).pack(side="left", padx=(0, 5), pady=2)

        btn_row = tk.Frame(win, bg=PERGAMINHO)
        btn_row.pack(fill="x", padx=24, pady=(0, 10))
        self._button(btn_row, "Editar", lambda: (win.destroy(), self.open_edit_dialog(entry)),
                     padx=10, pady=5).pack(side="left", padx=(0, 8))
        self._button(btn_row, "Excluir", lambda: self.delete_entry(entry, win), kind="danger",
                     padx=10, pady=5).pack(side="left")

        body = tk.Frame(win, bg=PERGAMINHO)
        body_canvas = tk.Canvas(body, bg=PERGAMINHO, highlightthickness=0)
        vscroll = self._scrollbar(body, body_canvas.yview)
        inner = tk.Frame(body_canvas, bg=PERGAMINHO)
        inner.bind("<Configure>", lambda e: body_canvas.configure(scrollregion=body_canvas.bbox("all")))
        win_id = body_canvas.create_window((0, 0), window=inner, anchor="nw")
        body_canvas.bind("<Configure>", lambda e: body_canvas.itemconfig(win_id, width=e.width))
        body_canvas.configure(yscrollcommand=vscroll.set)
        body.pack(fill="both", expand=True, padx=24, pady=(0, 20))
        body_canvas.pack(side="left", fill="both", expand=True)
        vscroll.pack(side="right", fill="y")

        def block_label(text):
            tk.Label(inner, text=text, bg=PERGAMINHO, fg=TINTA_SUAVE, font=FONT_ROTULO,
                      anchor="w").pack(fill="x", pady=(4, 0))
            self._section_ornament(inner).configure(width=110)
            tk.Frame(inner, bg=PERGAMINHO, height=4).pack()

        # laços nos dois sentidos, agrupados por tipo (ex: "abriga: Larethiel")
        rels = relations_of(self.data["entries"], entry)
        if rels:
            block_label("laços")
            for label, group in group_relations(rels):
                head = tk.Frame(inner, bg=PERGAMINHO)
                head.pack(fill="x", pady=(2, 0))
                swatch = tk.Canvas(head, width=14, height=10, bg=TEIA_FUNDO, highlightthickness=0)
                swatch.create_line(2, 5, 12, 5, fill=relation_color(group[0]["type"]), width=3)
                swatch.pack(side="left", padx=(0, 6))
                tk.Label(head, text=label, bg=PERGAMINHO, fg=TINTA_SUAVE, font=FONT_SMALL_BOLD,
                          anchor="w").pack(side="left")
                rel_wrap = tk.Frame(inner, bg=PERGAMINHO)
                rel_wrap.pack(fill="x", pady=(0, 8))
                for r in group:
                    target = r["other"]
                    if target:
                        chip = tk.Label(rel_wrap, text=r["name"], bg=PERGAMINHO_CARTAO, fg=TINTA, font=FONT_UI,
                                          highlightbackground=PERGAMINHO_BORDA, highlightthickness=1, padx=9, pady=4,
                                          cursor="hand2")
                        chip.bind("<Button-1>", lambda e, t=target: (win.destroy(), self.open_entry_detail(t)))
                    else:
                        chip = tk.Label(rel_wrap, text=r["name"] + " (não registrado)", bg=PERGAMINHO,
                                          fg=TINTA_SUAVE, font=FONT_UI, highlightbackground=PERGAMINHO_BORDA,
                                          highlightthickness=1, padx=9, pady=4)
                    chip.pack(side="left", padx=(0, 6), pady=3)
            tk.Frame(inner, bg=PERGAMINHO, height=6).pack()

        log = entry.get("log", [])
        if log:
            block_label("crônica")
            for item in reversed(log):
                item_frame = tk.Frame(inner, bg=PERGAMINHO)
                item_frame.pack(fill="x", pady=(0, 10))
                if item.get("session"):
                    tk.Label(item_frame, text=item["session"], bg=PERGAMINHO, fg=TINTA_SUAVE,
                              font=FONT_ROTULO, anchor="w").pack(fill="x")
                tk.Label(item_frame, text=item.get("text", ""), bg=PERGAMINHO, fg=TINTA, font=FONT_TEXTO,
                          anchor="w", justify="left", wraplength=420).pack(fill="x", pady=(2, 0))

    def delete_entry(self, entry, win=None):
        if messagebox.askyesno("Excluir", f'Excluir "{entry["name"]}" permanentemente?', parent=win or self):
            self.data["entries"] = [e for e in self.data["entries"] if e["id"] != entry["id"]]
            save_data(self.data)
            if win:
                win.destroy()
            self.refresh_all()

    # ------------------------------------------------------------------
    # Novo / editar
    # ------------------------------------------------------------------
    def open_new_entry_dialog(self):
        self.open_edit_dialog(None)

    def open_edit_dialog(self, entry):
        is_new = entry is None
        win = self._window("Nova Inscrição" if is_new else "Reescrever Inscrição", "560x780")
        field = self._field_style()

        # os botões ficam fixos embaixo; o formulário rola acima deles
        btn_row = tk.Frame(win, bg=PERGAMINHO)
        btn_row.pack(side="bottom", fill="x", padx=22, pady=16)
        form_wrap, form = self._scrollable(win)
        form_wrap.pack(fill="both", expand=True, padx=(22, 8), pady=(6, 0))
        pad = dict(padx=(0, 14))

        def field_label(text):
            tk.Label(form, text=text, bg=PERGAMINHO, fg=TINTA_SUAVE, font=FONT_SMALL, anchor="w",
                     justify="left", wraplength=470).pack(fill="x", **pad, pady=(12, 3))

        field_label("Categoria")
        cat_var = tk.StringVar(value=entry["category"] if entry else CAT_KEYS[0])
        cat_display = {c["key"]: c["label"] for c in CATEGORIES}
        label_to_key = {c["label"]: c["key"] for c in CATEGORIES}
        cat_combo = ttk.Combobox(form, state="readonly", values=[c["label"] for c in CATEGORIES], font=FONT_UI)
        cat_combo.set(cat_display[cat_var.get()])
        cat_combo.pack(fill="x", **pad)
        self._guard_wheel(cat_combo, form_wrap)

        field_label("Nome")
        name_entry = tk.Entry(form, **field)
        if entry:
            name_entry.insert(0, entry["name"])
        name_entry.pack(fill="x", **pad, ipady=5)

        field_label("Outros nomes (apelidos, títulos — separados por vírgula; usados para sugerir laços)")
        aliases_entry = tk.Entry(form, **field)
        if entry:
            aliases_entry.insert(0, ", ".join(entry.get("aliases") or []))
        aliases_entry.pack(fill="x", **pad, ipady=5)

        field_label("Resumo (estado atual)")
        summary_text = tk.Text(form, height=3, **field, wrap="word")
        if entry:
            summary_text.insert("1.0", entry.get("summary", ""))
        summary_text.pack(fill="x", **pad)

        field_label("Tags (separadas por vírgula)")
        tags_entry = tk.Entry(form, **field)
        if entry:
            tags_entry.insert(0, ", ".join(entry.get("tags", [])))
        tags_entry.pack(fill="x", **pad, ipady=5)

        field_label("Sessão/data (opcional, para o novo registro abaixo)")
        session_entry = tk.Entry(form, **field)
        session_entry.pack(fill="x", **pad, ipady=5)

        field_label("Primeiro registro do histórico" if is_new else "Adicionar novo registro ao histórico (opcional)")
        log_text = tk.Text(form, height=3, **field, wrap="word")
        log_text.pack(fill="x", **pad)

        # ---- editor de laços: tipo + entrada alvo (+ categoria, se não cadastrada) + remover
        field_label("Laços — escolha o tipo e a entrada (pode digitar um nome ainda não cadastrado)")
        others = sorted((e for e in self.data["entries"] if e is not entry),
                        key=lambda e: normalize_text(e["name"]))
        display = {f'{e["name"]} · {CAT_MAP[e["category"]]["label"]}': e for e in others}
        display_values = list(display)
        by_name = {}
        for e in others:
            by_name.setdefault(" ".join(normalize_text(e["name"]).split()), []).append(e)
        type_labels = [t["label"] for t in RELATION_TYPES]
        label_to_type = {t["label"]: t["key"] for t in RELATION_TYPES}

        def resolve_target(text):
            """Entrada cadastrada escolhida/digitada na linha, ou None se o nome é novo."""
            text = " ".join(text.split())
            if text in display:
                return display[text]
            matches = by_name.get(normalize_text(text), [])
            return matches[0] if len(matches) == 1 else None

        links_frame = tk.Frame(form, bg=PERGAMINHO)
        links_frame.pack(fill="x", **pad)
        rows = []
        nav_keys = {"BackSpace", "Delete", "Left", "Right", "Up", "Down", "Home", "End", "Tab",
                    "ISO_Left_Tab", "Return", "Escape", "Shift_L", "Shift_R", "Control_L", "Control_R"}

        def add_row(rel=None):
            row = tk.Frame(links_frame, bg=PERGAMINHO)
            row.pack(fill="x", pady=2)
            type_cb = ttk.Combobox(row, state="readonly", values=type_labels, width=14, font=FONT_UI)
            type_cb.set(RELATION_MAP[rel_type(rel) if rel else DEFAULT_RELATION]["label"])
            target_cb = ttk.Combobox(row, values=display_values, font=FONT_UI)
            cat_cb = ttk.Combobox(row, state="readonly", values=[c["label"] for c in CATEGORIES],
                                  width=11, font=FONT_UI)
            cat_cb.set(CAT_MAP["personagem"]["label"])
            row_data = {"frame": row, "type": type_cb, "target": target_cb, "cat": cat_cb}
            for cb in (type_cb, target_cb, cat_cb):
                self._guard_wheel(cb, form_wrap)

            def remove():
                row.destroy()
                rows.remove(row_data)

            remove_btn = self._button(row, "×", remove, kind="danger", padx=8, pady=1)
            remove_btn.pack(side="right")
            type_cb.pack(side="left")
            target_cb.pack(side="left", fill="x", expand=True, padx=6)

            def update_category():
                # a categoria só aparece quando o nome não é de nenhuma entrada cadastrada
                text = target_cb.get().strip()
                needs = bool(text) and resolve_target(text) is None
                if needs and not cat_cb.winfo_ismapped():
                    cat_cb.pack(side="right", padx=(0, 6), after=remove_btn)
                elif not needs and cat_cb.winfo_ismapped():
                    cat_cb.pack_forget()

            def on_key(e):
                if e.keysym not in nav_keys:
                    typed = target_cb.get()[:target_cb.index("insert")]
                    norm = normalize_text(typed).strip()
                    filtered = [v for v in display_values if norm in normalize_text(v)] if norm else []
                    target_cb["values"] = filtered or display_values
                    # autocompletar: completa com a primeira entrada que começa com o que foi digitado
                    if norm:
                        for v in display_values:
                            if normalize_text(v).startswith(normalize_text(typed)):
                                target_cb.set(v)
                                target_cb.icursor(len(typed))
                                target_cb.select_range(len(typed), "end")
                                break
                update_category()

            target_cb.bind("<KeyRelease>", on_key)
            target_cb.bind("<<ComboboxSelected>>", lambda e: (target_cb.configure(values=display_values),
                                                              update_category()))
            target_cb.bind("<FocusOut>", lambda e: update_category())

            if rel:
                target = find_entry(self.data["entries"], rel.get("name"), rel.get("category"))
                if target and target is not entry:
                    target_cb.set(f'{target["name"]} · {CAT_MAP[target["category"]]["label"]}')
                else:
                    target_cb.set(rel.get("name", ""))
                    cat_cb.set(CAT_MAP.get(rel.get("category"), CAT_MAP["personagem"])["label"])
                    if not cat_cb.winfo_ismapped():
                        cat_cb.pack(side="right", padx=(0, 6), after=remove_btn)
            rows.append(row_data)
            return row_data

        for rel in (entry.get("related", []) if entry else []):
            if isinstance(rel, dict) and rel.get("name"):
                add_row(rel)

        def add_and_focus():
            add_row()["target"].focus_set()
        self._button(form, "+ adicionar laço", add_and_focus, padx=10, pady=3
                     ).pack(anchor="w", pady=(6, 0))

        # laços declarados em outras entradas que apontam para esta (só leitura)
        if entry:
            incoming = [r for r in relations_of(self.data["entries"], entry) if r["direction"] == "in"]
            if incoming:
                field_label("Declarados em outras entradas (para mudar, edite a entrada de origem)")
                for r in incoming:
                    tk.Label(form, text=f'{r["label"]}: {r["name"]}', bg=PERGAMINHO, fg=TINTA_SUAVE,
                             font=FONT_UI, anchor="w").pack(fill="x", padx=(8, 14))

        tk.Frame(form, bg=PERGAMINHO, height=10).pack()

        def on_save():
            name = name_entry.get().strip()
            if not name:
                messagebox.showwarning("Faltou o nome", "Dê um nome para a entrada.", parent=win)
                return
            category = label_to_key.get(cat_combo.get(), CAT_KEYS[0])
            summary = summary_text.get("1.0", "end").strip()
            tags = [t.strip() for t in tags_entry.get().split(",") if t.strip()]
            aliases = []
            for a in aliases_entry.get().split(","):
                a = " ".join(a.split())
                if a and normalize_text(a) not in {normalize_text(x) for x in aliases}:
                    aliases.append(a)
            session_label = session_entry.get().strip()
            log_content = log_text.get("1.0", "end").strip()

            related = []
            for rd in rows:
                text = " ".join(rd["target"].get().split())
                if not text:
                    continue
                t = label_to_type.get(rd["type"].get(), DEFAULT_RELATION)
                target = resolve_target(text)
                if target:
                    rn, rc = target["name"], target["category"]
                else:
                    rn, rc = text, label_to_key.get(rd["cat"].get(), "personagem")
                merge_relation(related, {"name": rn, "category": rc, "type": t})

            if is_new:
                new_entry = {
                    "id": new_id(), "category": category, "name": name, "summary": summary,
                    "tags": tags, "aliases": aliases, "related": related,
                    "log": [{"session": session_label, "text": log_content}] if log_content else [],
                    "createdAt": datetime.datetime.now().isoformat(),
                    "updatedAt": datetime.datetime.now().isoformat(),
                }
                self.data["entries"].append(new_entry)
            else:
                entry["category"] = category
                entry["name"] = name
                entry["summary"] = summary
                entry["tags"] = tags
                entry["aliases"] = aliases
                entry["related"] = related
                entry["updatedAt"] = datetime.datetime.now().isoformat()
                if log_content:
                    entry.setdefault("log", []).append({"session": session_label, "text": log_content})

            save_data(self.data)
            win.destroy()
            self.refresh_all()

        self._button(btn_row, "Cancelar", win.destroy, padx=14, pady=7).pack(side="right", padx=(8, 0))
        self._button(btn_row, "Salvar", on_save, kind="primary", padx=14, pady=7).pack(side="right")

    # ------------------------------------------------------------------
    # Importar
    # ------------------------------------------------------------------
    def open_import_dialog(self):
        win = self._window("Crônica da Sessão", "560x780")

        pad = dict(padx=22)
        tk.Label(win, text="Cole aqui o JSON gerado pelo Claude a partir das suas anotações. "
                            "Entradas com o mesmo nome + categoria de uma já existente são atualizadas "
                            "(o resumo é substituído e o novo trecho vira um item no histórico); "
                            "as demais são criadas.",
                  bg=PERGAMINHO, fg=TINTA, font=FONT_UI, anchor="w", justify="left", wraplength=510
                  ).pack(fill="x", **pad, pady=(16, 10))

        schema = ('[{\n'
                   '  "category": "personagem | local | evento | faccao | item | lore",\n'
                   '  "name": "string",\n'
                   '  "summary": "string (opcional)",\n'
                   '  "tags": ["string", ...] (opcional),\n'
                   '  "aliases": ["apelido", "título", ...] (opcional),\n'
                   '  "session": "string (opcional, ex: Sessão 12)",\n'
                   '  "log": "o que aconteceu nesta sessão (opcional)",\n'
                   '  "related": [{"name": "string", "category": "string",\n'
                   '               "type": "tipo (opcional)"}] (opcional)\n'
                   '}]\n'
                   f'tipos: {" | ".join(RELATION_KEYS)}')
        field = self._field_style()
        schema_box = tk.Text(win, height=13, **dict(field, fg=TINTA_SUAVE, font=FONT_MONO), wrap="word")
        schema_box.insert("1.0", schema)
        schema_box.config(state="disabled")
        schema_box.pack(fill="x", **pad)

        tk.Label(win, text="Cole o JSON aqui:", bg=PERGAMINHO, fg=TINTA_SUAVE, font=FONT_SMALL,
                  anchor="w").pack(fill="x", **pad, pady=(14, 4))
        # os botões ficam embaixo e são empacotados antes, para nunca sumirem
        # quando a janela fica baixa — a caixa de colar ocupa o que sobrar
        btn_row = tk.Frame(win, bg=PERGAMINHO)
        result_label = tk.Label(win, text="", bg=PERGAMINHO, fg=TINTA, font=FONT_UI, anchor="w",
                                  justify="left", wraplength=510)
        btn_row.pack(side="bottom", fill="x", **pad, pady=16)
        result_label.pack(side="bottom", fill="x", **pad, pady=(8, 0))

        paste_wrap = tk.Frame(win, bg=PERGAMINHO)
        paste_wrap.pack(fill="both", expand=True, **pad)
        paste_box = tk.Text(paste_wrap, height=10, **field, wrap="word")
        paste_scroll = self._scrollbar(paste_wrap, paste_box.yview)
        paste_box.configure(yscrollcommand=paste_scroll.set)
        paste_scroll.pack(side="right", fill="y")
        paste_box.pack(side="left", fill="both", expand=True)

        def do_import():
            raw = paste_box.get("1.0", "end").strip()
            if not raw:
                result_label.config(text="Cole um JSON antes de importar.", fg=LACRE)
                return
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, dict):
                    parsed = parsed.get("entries", [])
                if not isinstance(parsed, list):
                    raise ValueError("formato inesperado")
            except Exception as e:
                result_label.config(text=f"JSON inválido: {e}", fg=LACRE)
                return

            created = updated = skipped = 0
            for item in parsed:
                if not isinstance(item, dict) or not item.get("name") or item.get("category") not in CAT_MAP:
                    skipped += 1
                    continue
                existing = find_entry(self.data["entries"], item["name"], item["category"])
                tags = item.get("tags") or []
                aliases_raw = item.get("aliases") or []
                if isinstance(aliases_raw, str):
                    aliases_raw = aliases_raw.split(",")
                aliases = [" ".join(str(a).split()) for a in aliases_raw if str(a).strip()]
                related_raw = item.get("related") or []
                related = [{"name": r["name"],
                            "category": r["category"] if r.get("category") in CAT_MAP else "personagem",
                            "type": rel_type(r)}  # tipo desconhecido vira "ligado"
                           for r in related_raw if isinstance(r, dict) and r.get("name")]

                if existing:
                    if item.get("summary"):
                        existing["summary"] = item["summary"]
                    if tags:
                        existing["tags"] = list(dict.fromkeys(existing.get("tags", []) + tags))
                    if aliases:
                        merged = list(existing.get("aliases") or [])
                        known = {normalize_text(a) for a in merged}
                        for a in aliases:
                            if normalize_text(a) not in known:
                                merged.append(a)
                                known.add(normalize_text(a))
                        existing["aliases"] = merged
                    for r in related:  # "ligado" que chega com tipo específico é atualizado
                        merge_relation(existing.setdefault("related", []), r)
                    if item.get("log"):
                        existing.setdefault("log", []).append({"session": item.get("session", ""), "text": item["log"]})
                    existing["updatedAt"] = datetime.datetime.now().isoformat()
                    updated += 1
                else:
                    new_related = []
                    for r in related:
                        merge_relation(new_related, r)
                    self.data["entries"].append({
                        "id": new_id(), "category": item["category"], "name": item["name"],
                        "summary": item.get("summary", ""), "tags": tags, "aliases": aliases,
                        "related": new_related,
                        "log": [{"session": item.get("session", ""), "text": item["log"]}] if item.get("log") else [],
                        "createdAt": datetime.datetime.now().isoformat(),
                        "updatedAt": datetime.datetime.now().isoformat(),
                    })
                    created += 1

            save_data(self.data)
            self.refresh_all()
            msg = f"{created} criada(s), {updated} atualizada(s)"
            if skipped:
                msg += f", {skipped} ignorada(s) por dados incompletos"
            result_label.config(text=msg + ".", fg=TINTA)
            paste_box.delete("1.0", "end")

        self._button(btn_row, "Fechar", win.destroy, padx=14, pady=7).pack(side="right", padx=(8, 0))
        self._button(btn_row, "Importar", do_import, kind="primary", padx=14, pady=7).pack(side="right")

    # ------------------------------------------------------------------
    # Backup / utilidades
    # ------------------------------------------------------------------
    def export_backup(self):
        default_name = f"codice_backup_{datetime.date.today().isoformat()}.json"
        path = filedialog.asksaveasfilename(defaultextension=".json", initialfile=default_name,
                                             filetypes=[("JSON", "*.json")], parent=self)
        if path:
            try:
                with open(path, "w", encoding="utf-8") as f:
                    json.dump(self.data, f, ensure_ascii=False, indent=2)
                messagebox.showinfo("Backup exportado", f"Backup salvo em:\n{path}", parent=self)
            except Exception as e:
                messagebox.showerror("Erro", f"Não consegui salvar o backup:\n{e}", parent=self)

    def open_version_history(self):
        versions = list_versions()

        win = self._window("Arquivo de Versões", "480x600")

        pad = dict(padx=22)
        tk.Label(win, text="Toda vez que você salva algo, o estado anterior é guardado aqui "
                            f"automaticamente (até {MAX_VERSIONS} versões). Restaurar uma versão "
                            "antiga não apaga o estado atual — ele também vira uma versão, então "
                            "nada se perde.",
                  bg=PERGAMINHO, fg=TINTA, font=FONT_UI, anchor="w", justify="left", wraplength=430
                  ).pack(fill="x", **pad, pady=(16, 14))

        # botão Fechar empacotado antes da lista, para ficar sempre visível
        self._button(win, "Fechar", win.destroy, padx=14, pady=7).pack(side="bottom", **pad, pady=14, anchor="e")

        list_container = tk.Frame(win, bg=PERGAMINHO)
        list_container.pack(fill="both", expand=True, **pad)

        canvas = tk.Canvas(list_container, bg=PERGAMINHO, highlightthickness=0)
        vscroll = self._scrollbar(list_container, canvas.yview)
        inner = tk.Frame(canvas, bg=PERGAMINHO)
        inner.bind("<Configure>", lambda e: canvas.configure(scrollregion=canvas.bbox("all")))
        win_id = canvas.create_window((0, 0), window=inner, anchor="nw")
        canvas.bind("<Configure>", lambda e: canvas.itemconfig(win_id, width=e.width))
        canvas.configure(yscrollcommand=vscroll.set)
        canvas.pack(side="left", fill="both", expand=True)
        vscroll.pack(side="right", fill="y")

        if not versions:
            tk.Label(inner, text="Ainda não há versões antigas — elas aparecem aqui conforme "
                                   "você for salvando alterações.",
                      bg=PERGAMINHO, fg=TINTA_SUAVE, font=FONT_UI, anchor="w", justify="left",
                      wraplength=400).pack(fill="x", pady=16)

        def do_restore(path, dt_label):
            if not messagebox.askyesno(
                "Restaurar versão",
                f"Restaurar o códice para como estava em {dt_label}?\n\n"
                "O estado atual será preservado como uma nova versão no histórico.",
                parent=win,
            ):
                return
            try:
                restored = load_version(path)
                if not isinstance(restored, dict) or "entries" not in restored:
                    raise ValueError("arquivo de versão inválido")
                self.data = restored
                save_data(self.data)  # isso já guarda o estado pré-restauração como versão
                self.refresh_all()
                win.destroy()
                messagebox.showinfo("Restaurado", f"Códice restaurado para {dt_label}.", parent=self)
            except Exception as e:
                messagebox.showerror("Erro", f"Não consegui restaurar essa versão:\n{e}", parent=win)

        for path, dt in versions:
            try:
                with open(path, "r", encoding="utf-8") as f:
                    snap = json.load(f)
                count = len(snap.get("entries", []))
            except Exception:
                count = "?"

            dt_label = dt.strftime("%d/%m/%Y às %H:%M:%S")
            row = tk.Frame(inner, bg=PERGAMINHO_CARTAO, highlightbackground=PERGAMINHO_BORDA,
                           highlightthickness=1)
            row.pack(fill="x", pady=4, padx=(0, 6))
            text_col = tk.Frame(row, bg=PERGAMINHO_CARTAO)
            text_col.pack(side="left", fill="both", expand=True, padx=12, pady=9)
            tk.Label(text_col, text=dt_label, bg=PERGAMINHO_CARTAO, fg=TINTA, font=FONT_UI_BOLD,
                      anchor="w").pack(fill="x")
            tk.Label(text_col, text=f"{count} entradas", bg=PERGAMINHO_CARTAO, fg=TINTA_FRACA,
                      font=FONT_SMALL, anchor="w").pack(fill="x")
            self._button(row, "Restaurar", lambda p=path, lbl=dt_label: do_restore(p, lbl),
                         kind="primary", font=FONT_UI, padx=10, pady=5).pack(side="right", padx=12)

        def _wheel(e):
            canvas.yview_scroll(int(-1 * (e.delta / 120)), "units")
        canvas.bind("<Enter>", lambda e: canvas.bind_all("<MouseWheel>", _wheel))
        canvas.bind("<Leave>", lambda e: canvas.unbind_all("<MouseWheel>"))

    # ------------------------------------------------------------------
    # Laços sugeridos
    # ------------------------------------------------------------------
    def refresh_suggestions_count(self):
        self.suggestions = compute_suggestions(self.data)
        if hasattr(self, "suggest_btn"):
            self.suggest_btn.config(text=f"✧  Laços sugeridos ({len(self.suggestions)})")
        if getattr(self, "_suggestions_render", None):  # janela de sugestões aberta
            self._suggestions_render()

    def open_suggestions(self):
        win = self._window("Laços Sugeridos", "660x740")
        pad = dict(padx=22)
        tk.Label(win, text="Laços encontrados por menções de nomes e apelidos nos resumos e "
                            "históricos, e por entradas que aparecem juntas em "
                            f"{COOCCURRENCE_MIN_SESSIONS} ou mais sessões. Nada é criado sem a sua "
                            "aprovação. Use \"inverter\" para trocar a direção antes de aprovar: o laço é "
                            "salvo na entrada da esquerda.",
                  bg=PERGAMINHO, fg=TINTA, font=FONT_UI, anchor="w", justify="left", wraplength=610
                  ).pack(fill="x", **pad, pady=(16, 10))

        self._button(win, "Fechar", win.destroy, padx=14, pady=7).pack(side="bottom", **pad, pady=14, anchor="e")
        list_wrap, inner = self._scrollable(win)
        list_wrap.pack(fill="both", expand=True, padx=(22, 8))

        type_labels = [t["label"] for t in RELATION_TYPES]
        label_to_type = {t["label"]: t["key"] for t in RELATION_TYPES}

        def approve(state, type_label):
            by_id = {e["id"]: e for e in self.data["entries"]}
            a, b = by_id.get(state["a"]), by_id.get(state["b"])
            if not a or not b:
                return
            rel = {"name": b["name"], "category": b["category"],
                   "type": label_to_type.get(type_label, DEFAULT_RELATION)}
            if merge_relation(a.setdefault("related", []), rel):
                a["updatedAt"] = datetime.datetime.now().isoformat()
                save_data(self.data)
            self.refresh_all()

        def dismiss(sugg):
            self.data.setdefault("dismissed_suggestions", []).append(list(sugg["key"]))
            save_data(self.data)
            self.refresh_all()

        def entry_label(parent, e):
            box = tk.Frame(parent, bg=PERGAMINHO_CARTAO)
            tk.Label(box, text=e["name"], bg=PERGAMINHO_CARTAO, fg=TINTA, font=FONT_NOME,
                     anchor="w", justify="left", wraplength=170).pack(anchor="w")
            tk.Label(box, text=CAT_MAP[e["category"]]["label"].lower(), bg=PERGAMINHO_CARTAO,
                     fg=CAT_MAP[e["category"]]["ink"], font=FONT_ROTULO, anchor="w").pack(anchor="w")
            return box

        def build_card(card, sugg, state):
            for w in card.winfo_children():
                w.destroy()
            by_id = {e["id"]: e for e in self.data["entries"]}
            a, b = by_id[state["a"]], by_id[state["b"]]

            # frase: A [tipo] B  ⇄
            sentence = tk.Frame(card, bg=PERGAMINHO_CARTAO)
            sentence.pack(fill="x", padx=14, pady=(10, 4))
            entry_label(sentence, a).grid(row=0, column=0, sticky="w")
            type_cb = ttk.Combobox(sentence, state="readonly", values=type_labels, width=14, font=FONT_UI)
            type_cb.set(state["type"])
            type_cb.bind("<<ComboboxSelected>>", lambda e: state.update(type=type_cb.get()))
            self._guard_wheel(type_cb, list_wrap)
            type_cb.grid(row=0, column=1, padx=12)
            entry_label(sentence, b).grid(row=0, column=2, sticky="w")

            def swap():
                state["a"], state["b"] = state["b"], state["a"]
                build_card(card, sugg, state)
            self._button(sentence, "⇄ inverter", swap, font=("Segoe UI Symbol", 9), padx=8, pady=1
                         ).grid(row=0, column=3, padx=(12, 0))
            sentence.grid_columnconfigure(2, weight=1)

            origin = {"menção": "menção no texto", "coocorrência": "coocorrência em sessões",
                      "ambas": "menção no texto + coocorrência em sessões"}[sugg["origin"]]
            tk.Label(card, text=f"origem: {origin}", bg=PERGAMINHO_CARTAO, fg=TINTA_SUAVE,
                     font=FONT_SMALL_BOLD, anchor="w").pack(fill="x", padx=14)

            # evidências
            for m in sugg["mentions"][:3]:
                src = by_id.get(m["source"], {}).get("name", "?")
                where = f"em {src}" + (f" · {m['session']}" if m["session"] else "")
                tk.Label(card, text=where, bg=PERGAMINHO_CARTAO, fg=TINTA_SUAVE, font=FONT_SMALL,
                         anchor="w").pack(fill="x", padx=14, pady=(4, 0))
                tk.Label(card, text=f"“{m['snippet']}”", bg=PERGAMINHO_CARTAO, fg=TINTA, font=FONT_TEXTO,
                         anchor="w", justify="left", wraplength=560).pack(fill="x", padx=(24, 14))
            extra = len(sugg["mentions"]) - 3
            if extra > 0:
                tk.Label(card, text=f"… e mais {extra} {'menção' if extra == 1 else 'menções'}",
                         bg=PERGAMINHO_CARTAO, fg=TINTA_SUAVE, font=FONT_SMALL, anchor="w"
                         ).pack(fill="x", padx=(24, 14))
            if sugg["sessions"]:
                n = len(sugg["sessions"])
                tk.Label(card, text=f"juntos em {n} sessões: " + ", ".join(sugg["sessions"]),
                         bg=PERGAMINHO_CARTAO, fg=TINTA, font=FONT_UI, anchor="w", justify="left",
                         wraplength=570).pack(fill="x", padx=14, pady=(4, 0))

            btns = tk.Frame(card, bg=PERGAMINHO_CARTAO)
            btns.pack(fill="x", padx=14, pady=(8, 10))
            self._button(btns, "Recusar", lambda: dismiss(sugg), padx=12, pady=4
                         ).pack(side="right", padx=(8, 0))
            self._button(btns, "Aprovar", lambda: approve(state, state["type"]), kind="primary",
                         padx=12, pady=4).pack(side="right")

        def render():
            for w in inner.winfo_children():
                w.destroy()
            if not self.suggestions:
                empty = tk.Frame(inner, bg=PERGAMINHO_CARTAO,
                                 highlightbackground=PERGAMINHO_BORDA, highlightthickness=1)
                empty.pack(fill="x", pady=20, padx=(0, 6))
                tk.Label(empty, text="❦", bg=PERGAMINHO_CARTAO, fg=OURO_FOSCO,
                         font=("Segoe UI Symbol", 16)).pack(pady=(14, 0))
                tk.Label(empty, text="Nenhum laço sugerido no momento", bg=PERGAMINHO_CARTAO, fg=TINTA,
                         font=FONT_TITULO_PEQUENO, pady=4).pack()
                tk.Label(empty, text="Novas sugestões aparecem conforme as crônicas citam outras entradas.",
                         bg=PERGAMINHO_CARTAO, fg=TINTA_SUAVE, font=FONT_UI).pack(pady=(0, 18))
                return
            for sugg in self.suggestions:
                card = tk.Frame(inner, bg=PERGAMINHO_CARTAO,
                                highlightbackground=PERGAMINHO_BORDA, highlightthickness=1)
                card.pack(fill="x", pady=4, padx=(0, 6))
                state = {"a": sugg["a"], "b": sugg["b"], "type": RELATION_MAP[DEFAULT_RELATION]["label"]}
                build_card(card, sugg, state)

        self._suggestions_render = render

        def on_destroy(e):
            if e.widget is win:
                self._suggestions_render = None
        win.bind("<Destroy>", on_destroy)
        render()

    def open_data_folder(self):
        try:
            os.startfile(DATA_DIR)  # Windows
        except Exception:
            messagebox.showinfo("Pasta dos dados", f"Seus dados estão em:\n{DATA_FILE}", parent=self)

    def open_help(self):
        win = self._window("Guia do Escriba", "520x680", modal=False)
        text = (
            "COMO USAR O CÓDICE\n\n"
            "• Tomo: navegue por categoria na barra lateral, busque por nome, tag ou "
            "trecho do histórico. Clique numa entrada para abrir a ficha completa.\n\n"
            "• Teia do Destino: cada entrada vira um nó em 3D, colorido por categoria, "
            "flutuando e se ajustando sozinho. As linhas são os laços entre as entradas, "
            "coloridas pelo grupo do tipo de laço (veja a legenda no painel lateral). "
            "Arraste o espaço vazio para girar a câmera, use a roda do mouse "
            "para aproximar/afastar, e clique num nó para destacar seus laços e ver um "
            "resumo.\n\n"
            "• Nova entrada: preencha categoria, nome, resumo e, opcionalmente, outros "
            "nomes (apelidos e títulos), o primeiro registro do histórico e os laços.\n\n"
            "• Laços: no editor, cada laço é uma linha com o tipo (aliado de, membro de, "
            "reside em, possui…) e a entrada alvo — comece a digitar para autocompletar. "
            "Se o nome ainda não está cadastrado, escolha a categoria dele. Um laço "
            "aparece nas duas fichas: se Larethiel \"reside em\" Águas Profundas, a ficha "
            "de Águas Profundas mostra \"abriga: Larethiel\".\n\n"
            "• Laços sugeridos: o Códice procura, nos resumos e históricos, nomes e "
            "outros nomes de outras entradas, e também entradas que aparecem juntas em "
            f"{COOCCURRENCE_MIN_SESSIONS} ou mais sessões. Nada é criado sozinho: abra "
            "\"Laços sugeridos\", escolha o tipo (\"inverter\" troca a direção) e aprove ou "
            "recuse. Sugestões recusadas não voltam a aparecer.\n\n"
            "• Importar sessão: depois de cada sessão, cole suas anotações no chat com "
            "o Claude e peça para extrair os dados. Cole o JSON retornado aqui — "
            "entradas existentes são atualizadas (ganham um novo item no histórico), "
            "as novas são criadas. Cada laço pode trazer um \"type\" e cada entrada, "
            "uma lista \"aliases\" (veja o modelo na janela de importação).\n\n"
            "• Seus dados ficam salvos automaticamente numa pasta de dados do "
            "Windows (veja em \"⌂ Abrir pasta dos dados\"), então continuam "
            "intactos mesmo se você desinstalar e reinstalar o programa. Use "
            "\"Exportar backup\" sempre que quiser guardar uma cópia extra.\n\n"
            "• Histórico de versões: toda vez que algo é salvo, o estado "
            "anterior fica guardado automaticamente. Se importar algo errado "
            "ou apagar sem querer, use \"🕐 Histórico de versões\" para "
            "voltar a um ponto anterior — nada se perde, porque o estado "
            "atual também vira uma versão antes de ser substituído."
        )
        wrap, inner = self._scrollable(win)
        wrap.pack(fill="both", expand=True, padx=(22, 8), pady=20)
        tk.Label(inner, text=text, bg=PERGAMINHO, fg=TINTA, font=FONT_UI, justify="left",
                  wraplength=450, anchor="nw").pack(fill="both", expand=True, padx=(0, 12))

    # ------------------------------------------------------------------
    def refresh_all(self):
        self._build_nav_items()
        self.refresh_lista()
        self.refresh_suggestions_count()
        if self.notebook.index(self.notebook.select()) == 1:
            self.rebuild_rede_graph()

    def on_close(self):
        save_data(self.data)
        self.stop_physics()
        self.destroy()


if __name__ == "__main__":
    load_embedded_fonts()  # antes de criar a janela Tk
    app = CodiceApp()
    app.mainloop()
