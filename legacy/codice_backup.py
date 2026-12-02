#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Códice da Campanha — arquivo vivo do seu mundo de RPG.

Programa de desktop (Tkinter, biblioteca padrão do Python — nada de navegador,
nada de instalação extra). Os dados ficam salvos em 'codice_dados.json', na
mesma pasta deste arquivo. Copie esse .json para onde quiser como backup.
"""

import tkinter as tk
from tkinter import ttk, filedialog, messagebox, simpledialog
from tkinter.scrolledtext import ScrolledText
import json
import os
import math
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

CATEGORIES = [
    {"key": "personagem", "label": "Personagens", "color": "#c97b84"},
    {"key": "local", "label": "Locais", "color": "#6fa787"},
    {"key": "evento", "label": "Eventos", "color": "#c7a24c"},
    {"key": "faccao", "label": "Facções", "color": "#7c8fc9"},
    {"key": "item", "label": "Itens", "color": "#b98652"},
    {"key": "lore", "label": "Lore", "color": "#9c7bc9"},
]
CAT_MAP = {c["key"]: c for c in CATEGORIES}
CAT_KEYS = [c["key"] for c in CATEGORIES]

BG = "#14161f"
SURFACE = "#1b1e2b"
SURFACE_RAISED = "#242840"
BORDER = "#33374d"
TEXT = "#ece7db"
TEXT_MUTED = "#a39dae"
TEXT_FAINT = "#6a6580"
GOLD = "#c7a24c"
DANGER = "#c96a5c"
DIM = "#3a3d52"

FONT_UI = ("Segoe UI", 10)
FONT_UI_BOLD = ("Segoe UI", 10, "bold")
FONT_SMALL = ("Segoe UI", 8)
FONT_SMALL_BOLD = ("Segoe UI", 8, "bold")
FONT_SERIF = ("Georgia", 13)
FONT_SERIF_BOLD = ("Georgia", 13, "bold")
FONT_SERIF_BIG = ("Georgia", 20, "bold")
FONT_SERIF_MED = ("Georgia", 16, "bold")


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
# Aplicação principal
# ---------------------------------------------------------------------------

class CodiceApp(tk.Tk):
    def __init__(self):
        super().__init__()
        self.data = load_data()
        self.current_filter = "todos"
        self.search_var = tk.StringVar()
        self.search_var.trace_add("write", lambda *a: self.on_search_changed())

        self.title(self.data.get("title", APP_TITLE_DEFAULT))
        self.geometry("1220x780")
        self.minsize(920, 600)
        self.configure(bg=BG)

        # Estado do grafo 3D (rede de conexões)
        self.node_positions = {}   # id -> [x, y, z]  (espaço do mundo, origem no centro)
        self.node_entries = {}     # id -> entry (cache rápido pro render)
        self.graph_edges = []      # [(id1, id2), ...]  — apenas dados, não itens de canvas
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
        self._build_sidebar()

        right = tk.Frame(self, bg=BG)
        right.pack(side="left", fill="both", expand=True)

        style = ttk.Style(self)
        try:
            style.theme_use("clam")
        except Exception:
            pass
        style.configure("TNotebook", background=BG, borderwidth=0)
        style.configure("TNotebook.Tab", background=SURFACE, foreground=TEXT_MUTED,
                         padding=(16, 8), font=FONT_UI)
        style.map("TNotebook.Tab",
                  background=[("selected", BG)],
                  foreground=[("selected", TEXT)])
        style.configure("TCombobox", fieldbackground=BG, background=SURFACE, foreground=TEXT,
                         arrowcolor=TEXT_MUTED, bordercolor=BORDER)
        style.map("TCombobox", fieldbackground=[("readonly", BG)], foreground=[("readonly", TEXT)])

        self.notebook = ttk.Notebook(right)
        self.notebook.pack(fill="both", expand=True)

        self.lista_tab = tk.Frame(self.notebook, bg=BG)
        self.rede_tab = tk.Frame(self.notebook, bg=BG)
        self.notebook.add(self.lista_tab, text="Lista")
        self.notebook.add(self.rede_tab, text="Rede de Conexões")
        self.notebook.bind("<<NotebookTabChanged>>", self.on_tab_changed)

        self._build_lista_tab()
        self._build_rede_tab()

    # ------------------------------------------------------------------
    # Sidebar
    # ------------------------------------------------------------------
    def _build_sidebar(self):
        sb = tk.Frame(self, bg=SURFACE, width=220)
        sb.pack(side="left", fill="y")
        sb.pack_propagate(False)

        top = tk.Frame(sb, bg=SURFACE)
        top.pack(fill="x", padx=16, pady=(22, 16))

        self.title_label = tk.Label(top, text=self.data.get("title", APP_TITLE_DEFAULT),
                                     bg=SURFACE, fg=TEXT, font=FONT_SERIF_MED,
                                     anchor="w", justify="left", wraplength=185, cursor="hand2")
        self.title_label.pack(fill="x")
        self.title_label.bind("<Double-Button-1>", self.rename_codex)

        tk.Label(top, text="arquivo vivo do mundo", bg=SURFACE, fg=TEXT_FAINT,
                 font=FONT_SMALL, anchor="w").pack(fill="x", pady=(2, 0))

        tk.Frame(sb, bg=BORDER, height=1).pack(fill="x", padx=14, pady=6)

        # busca
        search_frame = tk.Frame(sb, bg=SURFACE)
        search_frame.pack(fill="x", padx=14, pady=(6, 10))
        entry = tk.Entry(search_frame, textvariable=self.search_var, bg=BG, fg=TEXT,
                          insertbackground=TEXT, relief="flat", font=FONT_UI)
        entry.insert(0, "")
        entry.pack(fill="x", ipady=5)
        entry.bind("<FocusIn>", lambda e: None)
        self._search_placeholder(entry)

        # navegação por categoria
        self.nav_frame = tk.Frame(sb, bg=SURFACE)
        self.nav_frame.pack(fill="x", padx=8)
        self.nav_labels = {}
        self._build_nav_items()

        # ações
        actions = tk.Frame(sb, bg=SURFACE)
        actions.pack(side="bottom", fill="x", padx=14, pady=16)

        def make_btn(parent, text, cmd, primary=False):
            b = tk.Button(parent, text=text, command=cmd, relief="flat",
                          bg=GOLD if primary else SURFACE, fg="#1a1608" if primary else TEXT_MUTED,
                          activebackground=GOLD if primary else SURFACE_RAISED,
                          activeforeground="#1a1608" if primary else TEXT,
                          font=FONT_UI_BOLD if primary else FONT_UI,
                          bd=1 if not primary else 0,
                          highlightbackground=BORDER, highlightthickness=1 if not primary else 0,
                          anchor="w", padx=10, pady=7, cursor="hand2")
            b.pack(fill="x", pady=3)
            return b

        make_btn(actions, "+  Nova entrada", self.open_new_entry_dialog, primary=True)
        make_btn(actions, "↓  Importar sessão", self.open_import_dialog)
        make_btn(actions, "⇪  Exportar backup", self.export_backup)
        make_btn(actions, "🕐  Histórico de versões", self.open_version_history)
        make_btn(actions, "⌂  Abrir pasta dos dados", self.open_data_folder)
        make_btn(actions, "?  Ajuda", self.open_help)

    def _search_placeholder(self, entry_widget):
        placeholder = "Buscar por nome, tag, texto..."
        self._search_placeholder_text = placeholder  # set before inserting, so the trace below sees it
        entry_widget.insert(0, placeholder)
        entry_widget.config(fg=TEXT_FAINT)

        def on_focus_in(e):
            if entry_widget.get() == placeholder:
                entry_widget.delete(0, "end")
                entry_widget.config(fg=TEXT)

        def on_focus_out(e):
            if not entry_widget.get():
                entry_widget.insert(0, placeholder)
                entry_widget.config(fg=TEXT_FAINT)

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
            row = tk.Frame(self.nav_frame, bg=SURFACE)
            row.pack(fill="x", pady=1)

            active = self.current_filter == it["key"]
            row_bg = SURFACE_RAISED if active else SURFACE
            row.configure(bg=row_bg)

            dot_color = it["color"] or TEXT_FAINT
            dot = tk.Canvas(row, width=8, height=8, bg=row_bg, highlightthickness=0)
            dot.create_oval(1, 1, 8, 8, fill=dot_color, outline="")
            dot.pack(side="left", padx=(10, 8), pady=8)

            lbl = tk.Label(row, text=it["label"], bg=row_bg,
                            fg=TEXT if active else TEXT_MUTED, font=FONT_UI, anchor="w")
            lbl.pack(side="left", fill="x", expand=True, pady=8)

            cnt = tk.Label(row, text=str(count), bg=row_bg, fg=TEXT_FAINT, font=FONT_SMALL)
            cnt.pack(side="right", padx=10)

            for widget in (row, dot, lbl, cnt):
                widget.bind("<Button-1>", lambda e, k=it["key"]: self.set_filter(k))
                widget.configure(cursor="hand2")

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
        header = tk.Frame(self.lista_tab, bg=BG)
        header.pack(fill="x", padx=26, pady=(22, 4))
        self.lista_title = tk.Label(header, text="Tudo", bg=BG, fg=TEXT, font=FONT_SERIF_BIG, anchor="w")
        self.lista_title.pack(anchor="w")
        self.lista_meta = tk.Label(header, text="", bg=BG, fg=TEXT_FAINT, font=FONT_SMALL, anchor="w")
        self.lista_meta.pack(anchor="w", pady=(2, 10))

        container = tk.Frame(self.lista_tab, bg=BG)
        container.pack(fill="both", expand=True, padx=26, pady=(0, 20))

        self.lista_canvas = tk.Canvas(container, bg=BG, highlightthickness=0)
        vscroll = tk.Scrollbar(container, orient="vertical", command=self.lista_canvas.yview)
        self.lista_inner = tk.Frame(self.lista_canvas, bg=BG)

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

        label = "Tudo" if self.current_filter == "todos" else CAT_MAP[self.current_filter]["label"]
        self.lista_title.config(text=label)

        search = getattr(self, "current_search", "")
        entries = [e for e in self.data["entries"]
                   if (self.current_filter == "todos" or e["category"] == self.current_filter)
                   and entry_matches(e, search)]
        entries.sort(key=lambda e: e.get("name", "").lower())

        self.lista_meta.config(text=f"{len(entries)} {'entrada' if len(entries) == 1 else 'entradas'}")

        if not entries:
            empty = tk.Frame(self.lista_inner, bg=BG, highlightbackground=BORDER, highlightthickness=1)
            empty.pack(fill="x", pady=30, padx=2)
            tk.Label(empty, text="Nada por aqui ainda", bg=BG, fg=TEXT, font=FONT_SERIF,
                     pady=6).pack()
            tk.Label(empty, text="Crie uma entrada ou importe as anotações da sua sessão.",
                     bg=BG, fg=TEXT_MUTED, font=FONT_UI).pack(pady=(0, 14))
            return

        for e in entries:
            self._make_card(self.lista_inner, e)

    def _make_card(self, parent, entry):
        cat = CAT_MAP[entry["category"]]
        outer = tk.Frame(parent, bg=SURFACE, cursor="hand2")
        outer.pack(fill="x", pady=4)

        stripe = tk.Frame(outer, bg=cat["color"], width=3)
        stripe.pack(side="left", fill="y")

        body = tk.Frame(outer, bg=SURFACE)
        body.pack(side="left", fill="both", expand=True, padx=(12, 12), pady=10)

        top_row = tk.Frame(body, bg=SURFACE)
        top_row.pack(fill="x")
        tk.Label(top_row, text=entry["name"], bg=SURFACE, fg=TEXT, font=FONT_SERIF_BOLD,
                  anchor="w").pack(side="left")
        tk.Label(top_row, text=cat["label"].lower(), bg=SURFACE, fg=cat["color"], font=FONT_SMALL
                  ).pack(side="right")

        if entry.get("summary"):
            tk.Label(body, text=entry["summary"], bg=SURFACE, fg=TEXT_MUTED, font=FONT_UI,
                      anchor="w", justify="left", wraplength=760).pack(fill="x", pady=(3, 0))

        tags = entry.get("tags", [])
        if tags:
            tag_row = tk.Frame(body, bg=SURFACE)
            tag_row.pack(fill="x", pady=(8, 0))
            for t in tags[:6]:
                tk.Label(tag_row, text=t, bg=SURFACE, fg=TEXT_FAINT, font=FONT_SMALL,
                          highlightbackground=BORDER, highlightthickness=1, padx=7, pady=2
                          ).pack(side="left", padx=(0, 5))

        for w in (outer, body, top_row, stripe):
            w.bind("<Button-1>", lambda e, en=entry: self.open_entry_detail(en))
        for child in body.winfo_children():
            child.bind("<Button-1>", lambda e, en=entry: self.open_entry_detail(en))

    # ------------------------------------------------------------------
    # Aba Rede de Conexões
    # ------------------------------------------------------------------
    def _build_rede_tab(self):
        wrap = tk.Frame(self.rede_tab, bg=BG)
        wrap.pack(fill="both", expand=True)

        self.rede_canvas = tk.Canvas(wrap, bg=BG, highlightthickness=0)
        self.rede_canvas.pack(side="left", fill="both", expand=True)

        self.rede_panel = tk.Frame(wrap, bg=SURFACE, width=260)
        self.rede_panel.pack(side="right", fill="y")
        self.rede_panel.pack_propagate(False)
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
        tk.Label(self.rede_panel, text="rede de conexões", bg=SURFACE, fg=TEXT_FAINT,
                  font=FONT_SMALL, anchor="w").pack(fill="x", padx=18, pady=(22, 6), anchor="w")
        tk.Label(self.rede_panel,
                  text="Clique num nó para ver os detalhes e destacar suas conexões.\n\n"
                       "Arraste o espaço vazio para girar a estrutura em 3D — os nós continuam "
                       "se ajustando sozinhos. Use a roda do mouse para aproximar/afastar.",
                  bg=SURFACE, fg=TEXT_MUTED, font=FONT_UI, wraplength=220, justify="left", anchor="w"
                  ).pack(fill="x", padx=18)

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

        # arestas: resolve "related" (nome+categoria) para ids existentes
        edges = []
        seen_pairs = set()
        for e in entries:
            for rel in e.get("related", []):
                target = find_entry(entries, rel.get("name"), rel.get("category"))
                if target and target["id"] != e["id"]:
                    pair = tuple(sorted([e["id"], target["id"]]))
                    if pair not in seen_pairs:
                        seen_pairs.add(pair)
                        edges.append(pair)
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
        tk.Label(self.rede_panel, text=cat["label"].lower(), bg=SURFACE, fg=cat["color"],
                  font=FONT_SMALL, anchor="w").pack(fill="x", pady=(20, 4), **pad)
        tk.Label(self.rede_panel, text=entry["name"], bg=SURFACE, fg=TEXT, font=FONT_SERIF_MED,
                  anchor="w", justify="left", wraplength=220).pack(fill="x", **pad)
        if entry.get("summary"):
            tk.Label(self.rede_panel, text=entry["summary"], bg=SURFACE, fg=TEXT_MUTED, font=FONT_UI,
                      anchor="w", justify="left", wraplength=220).pack(fill="x", pady=(8, 0), **pad)

        connected = self._connected_names(node_id)
        if connected:
            tk.Label(self.rede_panel, text=f"conectado a {len(connected)}", bg=SURFACE, fg=TEXT_FAINT,
                      font=FONT_SMALL, anchor="w").pack(fill="x", pady=(16, 4), **pad)
            for nm, ck in connected[:10]:
                tk.Label(self.rede_panel, text="●  " + nm, bg=SURFACE, fg=TEXT_MUTED,
                          font=FONT_UI, anchor="w").pack(fill="x", **pad)

        tk.Button(self.rede_panel, text="Abrir ficha completa", relief="flat", bg=GOLD, fg="#1a1608",
                  font=FONT_UI_BOLD, command=lambda: self.open_entry_detail(entry), cursor="hand2"
                  ).pack(fill="x", padx=18, pady=(20, 8))

        self._render_rede_3d()

    def _connected_names(self, node_id):
        result = []
        for (id1, id2) in self.graph_edges:
            other = None
            if id1 == node_id:
                other = id2
            elif id2 == node_id:
                other = id1
            if other and other in self.node_entries:
                oe = self.node_entries[other]
                result.append((oe["name"], oe["category"]))
        return result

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
                if self.selected_id:
                    hot = id1 == self.selected_id or id2 == self.selected_id
                    color = self._blend(GOLD, BG, depth_t * 0.3) if hot else self._blend(DIM, BG, depth_t * 0.6)
                    width = 2.2 if hot else 1
                else:
                    ok1 = entry_matches(self.node_entries.get(id1, {}), search)
                    ok2 = entry_matches(self.node_entries.get(id2, {}), search)
                    base = BORDER if (ok1 and ok2) else DIM
                    color = self._blend(base, BG, depth_t * 0.55)
                    width = 1.2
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

                core_color = cat["color"] if emphasize else self._blend(DIM, BG, 0.2)
                core_color = self._blend(core_color, BG, depth_t * 0.35)

                if emphasize:  # halo "mágico" — anéis concêntricos esmaecendo pro fundo
                    canvas.create_oval(sx - r * 2.3, sy - r * 2.3, sx + r * 2.3, sy + r * 2.3,
                                        fill=self._blend(cat["color"], BG, 0.86), outline="")
                    canvas.create_oval(sx - r * 1.6, sy - r * 1.6, sx + r * 1.6, sy + r * 1.6,
                                        fill=self._blend(cat["color"], BG, 0.62), outline="")

                canvas.create_oval(sx - r, sy - r, sx + r, sy + r, fill=core_color, outline=BG,
                                    width=3 if node_id == self.selected_id else 2)
                if node_id == self.selected_id:
                    canvas.create_oval(sx - r - 2, sy - r - 2, sx + r + 2, sy + r + 2,
                                        outline=GOLD, width=2)

                if r > 9:
                    initials = "".join([p[0] for p in entry["name"].split()[:2]]).upper() or "?"
                    canvas.create_text(sx, sy, text=initials, fill="#1a1608",
                                        font=("Segoe UI", max(6, int(r * 0.55)), "bold"))
                if r > 7:
                    label_color = TEXT if emphasize else self._blend(TEXT_FAINT, BG, depth_t * 0.5)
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
        win = tk.Toplevel(self, bg=BG)
        win.title(entry["name"])
        win.geometry("480x600")
        win.configure(bg=BG)

        cat = CAT_MAP[entry["category"]]

        top = tk.Frame(win, bg=BG)
        top.pack(fill="x", padx=24, pady=(20, 0))
        tk.Label(top, text=cat["label"].lower(), bg=BG, fg=cat["color"], font=FONT_SMALL,
                  anchor="w").pack(anchor="w")
        tk.Label(top, text=entry["name"], bg=BG, fg=TEXT, font=FONT_SERIF_BIG,
                  anchor="w", justify="left", wraplength=420).pack(anchor="w", pady=(2, 8))

        if entry.get("summary"):
            tk.Label(top, text=entry["summary"], bg=BG, fg=TEXT_MUTED, font=FONT_UI,
                      anchor="w", justify="left", wraplength=420).pack(anchor="w", pady=(0, 8))

        tags = entry.get("tags", [])
        if tags:
            tag_row = tk.Frame(top, bg=BG)
            tag_row.pack(anchor="w", pady=(0, 10))
            for t in tags:
                tk.Label(tag_row, text=t, bg=BG, fg=TEXT_FAINT, font=FONT_SMALL,
                          highlightbackground=BORDER, highlightthickness=1, padx=7, pady=2
                          ).pack(side="left", padx=(0, 5), pady=2)

        btn_row = tk.Frame(win, bg=BG)
        btn_row.pack(fill="x", padx=24, pady=(0, 10))
        tk.Button(btn_row, text="Editar", relief="flat", bg=SURFACE, fg=TEXT_MUTED, font=FONT_UI,
                  command=lambda: (win.destroy(), self.open_edit_dialog(entry)), cursor="hand2",
                  highlightbackground=BORDER, highlightthickness=1, padx=10, pady=5
                  ).pack(side="left", padx=(0, 8))
        tk.Button(btn_row, text="Excluir", relief="flat", bg=SURFACE, fg=DANGER, font=FONT_UI,
                  command=lambda: self.delete_entry(entry, win), cursor="hand2",
                  highlightbackground=BORDER, highlightthickness=1, padx=10, pady=5
                  ).pack(side="left")

        body = tk.Frame(win, bg=BG)
        body_canvas = tk.Canvas(body, bg=BG, highlightthickness=0)
        vscroll = tk.Scrollbar(body, orient="vertical", command=body_canvas.yview)
        inner = tk.Frame(body_canvas, bg=BG)
        inner.bind("<Configure>", lambda e: body_canvas.configure(scrollregion=body_canvas.bbox("all")))
        win_id = body_canvas.create_window((0, 0), window=inner, anchor="nw")
        body_canvas.bind("<Configure>", lambda e: body_canvas.itemconfig(win_id, width=e.width))
        body_canvas.configure(yscrollcommand=vscroll.set)
        body.pack(fill="both", expand=True, padx=24, pady=(0, 20))
        body_canvas.pack(side="left", fill="both", expand=True)
        vscroll.pack(side="right", fill="y")

        related = entry.get("related", [])
        if related:
            tk.Label(inner, text="relacionados", bg=BG, fg=TEXT_FAINT, font=FONT_SMALL,
                      anchor="w").pack(fill="x", pady=(4, 6))
            rel_wrap = tk.Frame(inner, bg=BG)
            rel_wrap.pack(fill="x", pady=(0, 14))
            for r in related:
                target = find_entry(self.data["entries"], r.get("name"), r.get("category"))
                if target:
                    chip = tk.Label(rel_wrap, text=r["name"], bg=BG, fg=TEXT_MUTED, font=FONT_UI,
                                      highlightbackground=BORDER, highlightthickness=1, padx=9, pady=4,
                                      cursor="hand2")
                    chip.bind("<Button-1>", lambda e, t=target: (win.destroy(), self.open_entry_detail(t)))
                else:
                    chip = tk.Label(rel_wrap, text=r["name"] + " (não registrado)", bg=BG, fg=TEXT_FAINT,
                                      font=FONT_UI, highlightbackground=BORDER, highlightthickness=1,
                                      padx=9, pady=4)
                chip.pack(side="left", padx=(0, 6), pady=3)

        log = entry.get("log", [])
        if log:
            tk.Label(inner, text="histórico", bg=BG, fg=TEXT_FAINT, font=FONT_SMALL,
                      anchor="w").pack(fill="x", pady=(4, 6))
            for item in reversed(log):
                item_frame = tk.Frame(inner, bg=BG)
                item_frame.pack(fill="x", pady=(0, 10))
                if item.get("session"):
                    tk.Label(item_frame, text=item["session"], bg=BG, fg=GOLD, font=FONT_SMALL_BOLD,
                              anchor="w").pack(fill="x")
                tk.Label(item_frame, text=item.get("text", ""), bg=BG, fg=TEXT, font=FONT_UI,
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
        win = tk.Toplevel(self, bg=SURFACE)
        win.title("Nova entrada" if is_new else "Editar entrada")
        win.geometry("460x680")
        win.configure(bg=SURFACE)
        win.transient(self)
        win.grab_set()

        pad = dict(padx=22)

        def field_label(text):
            tk.Label(win, text=text, bg=SURFACE, fg=TEXT_FAINT, font=FONT_SMALL, anchor="w").pack(
                fill="x", **pad, pady=(12, 3))

        tk.Label(win, text="Nova entrada" if is_new else "Editar entrada", bg=SURFACE, fg=TEXT,
                  font=FONT_SERIF_MED, anchor="w").pack(fill="x", **pad, pady=(20, 4))

        field_label("Categoria")
        cat_var = tk.StringVar(value=entry["category"] if entry else CAT_KEYS[0])
        cat_display = {c["key"]: c["label"] for c in CATEGORIES}
        cat_combo = ttk.Combobox(win, state="readonly", values=[c["label"] for c in CATEGORIES], font=FONT_UI)
        cat_combo.set(cat_display[cat_var.get()])
        cat_combo.pack(fill="x", **pad)

        field_label("Nome")
        name_entry = tk.Entry(win, bg=BG, fg=TEXT, insertbackground=TEXT, relief="flat", font=FONT_UI)
        if entry:
            name_entry.insert(0, entry["name"])
        name_entry.pack(fill="x", **pad, ipady=5)

        field_label("Resumo (estado atual)")
        summary_text = tk.Text(win, height=3, bg=BG, fg=TEXT, insertbackground=TEXT, relief="flat", font=FONT_UI, wrap="word")
        if entry:
            summary_text.insert("1.0", entry.get("summary", ""))
        summary_text.pack(fill="x", **pad)

        field_label("Tags (separadas por vírgula)")
        tags_entry = tk.Entry(win, bg=BG, fg=TEXT, insertbackground=TEXT, relief="flat", font=FONT_UI)
        if entry:
            tags_entry.insert(0, ", ".join(entry.get("tags", [])))
        tags_entry.pack(fill="x", **pad, ipady=5)

        field_label("Sessão/data (opcional, para o novo registro abaixo)")
        session_entry = tk.Entry(win, bg=BG, fg=TEXT, insertbackground=TEXT, relief="flat", font=FONT_UI)
        session_entry.pack(fill="x", **pad, ipady=5)

        field_label("Primeiro registro do histórico" if is_new else "Adicionar novo registro ao histórico (opcional)")
        log_text = tk.Text(win, height=3, bg=BG, fg=TEXT, insertbackground=TEXT, relief="flat", font=FONT_UI, wrap="word")
        log_text.pack(fill="x", **pad)

        field_label(f"Relacionados — formato: nome:categoria, nome:categoria  (categorias: {'/'.join(CAT_KEYS)})")
        related_entry = tk.Entry(win, bg=BG, fg=TEXT, insertbackground=TEXT, relief="flat", font=FONT_UI)
        if entry:
            related_entry.insert(0, ", ".join(f'{r["name"]}:{r["category"]}' for r in entry.get("related", [])))
        related_entry.pack(fill="x", **pad, ipady=5)

        btn_row = tk.Frame(win, bg=SURFACE)
        btn_row.pack(fill="x", **pad, pady=20)

        def on_save():
            name = name_entry.get().strip()
            if not name:
                messagebox.showwarning("Faltou o nome", "Dê um nome para a entrada.", parent=win)
                return
            label_to_key = {c["label"]: c["key"] for c in CATEGORIES}
            category = label_to_key.get(cat_combo.get(), CAT_KEYS[0])
            summary = summary_text.get("1.0", "end").strip()
            tags = [t.strip() for t in tags_entry.get().split(",") if t.strip()]
            session_label = session_entry.get().strip()
            log_content = log_text.get("1.0", "end").strip()

            related = []
            for chunk in related_entry.get().split(","):
                chunk = chunk.strip()
                if not chunk:
                    continue
                if ":" in chunk:
                    rn, rc = chunk.split(":", 1)
                    rn, rc = rn.strip(), rc.strip()
                else:
                    rn, rc = chunk, "personagem"
                if rc not in CAT_MAP:
                    rc = "personagem"
                related.append({"name": rn, "category": rc})

            if is_new:
                new_entry = {
                    "id": new_id(), "category": category, "name": name, "summary": summary,
                    "tags": tags, "related": related,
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
                entry["related"] = related
                entry["updatedAt"] = datetime.datetime.now().isoformat()
                if log_content:
                    entry.setdefault("log", []).append({"session": session_label, "text": log_content})

            save_data(self.data)
            win.destroy()
            self.refresh_all()

        tk.Button(btn_row, text="Cancelar", relief="flat", bg=SURFACE, fg=TEXT_MUTED, font=FONT_UI,
                  command=win.destroy, cursor="hand2", highlightbackground=BORDER, highlightthickness=1,
                  padx=14, pady=7).pack(side="right", padx=(8, 0))
        tk.Button(btn_row, text="Salvar", relief="flat", bg=GOLD, fg="#1a1608", font=FONT_UI_BOLD,
                  command=on_save, cursor="hand2", padx=14, pady=7).pack(side="right")

    # ------------------------------------------------------------------
    # Importar
    # ------------------------------------------------------------------
    def open_import_dialog(self):
        win = tk.Toplevel(self, bg=SURFACE)
        win.title("Importar sessão")
        win.geometry("560x640")
        win.configure(bg=SURFACE)
        win.transient(self)
        win.grab_set()

        pad = dict(padx=22)
        tk.Label(win, text="Importar sessão", bg=SURFACE, fg=TEXT, font=FONT_SERIF_MED,
                  anchor="w").pack(fill="x", **pad, pady=(20, 6))
        tk.Label(win, text="Cole aqui o JSON gerado pelo Claude a partir das suas anotações. "
                            "Entradas com o mesmo nome + categoria de uma já existente são atualizadas "
                            "(o resumo é substituído e o novo trecho vira um item no histórico); "
                            "as demais são criadas.",
                  bg=SURFACE, fg=TEXT_MUTED, font=FONT_UI, anchor="w", justify="left", wraplength=510
                  ).pack(fill="x", **pad, pady=(0, 10))

        schema = ('[{\n'
                   '  "category": "personagem | local | evento | faccao | item | lore",\n'
                   '  "name": "string",\n'
                   '  "summary": "string (opcional)",\n'
                   '  "tags": ["string", ...] (opcional),\n'
                   '  "session": "string (opcional, ex: Sessão 12)",\n'
                   '  "log": "o que aconteceu nesta sessão (opcional)",\n'
                   '  "related": [{"name": "string", "category": "string"}] (opcional)\n'
                   '}]')
        schema_box = tk.Text(win, height=9, bg=BG, fg=TEXT_MUTED, relief="flat", font=("Consolas", 9), wrap="word")
        schema_box.insert("1.0", schema)
        schema_box.config(state="disabled")
        schema_box.pack(fill="x", **pad)

        tk.Label(win, text="Cole o JSON aqui:", bg=SURFACE, fg=TEXT_FAINT, font=FONT_SMALL,
                  anchor="w").pack(fill="x", **pad, pady=(14, 4))
        paste_box = ScrolledText(win, height=10, bg=BG, fg=TEXT, insertbackground=TEXT, relief="flat", font=FONT_UI, wrap="word")
        paste_box.pack(fill="both", expand=True, **pad)

        result_label = tk.Label(win, text="", bg=SURFACE, fg=TEXT_MUTED, font=FONT_UI, anchor="w",
                                  justify="left", wraplength=510)
        result_label.pack(fill="x", **pad, pady=(8, 0))

        btn_row = tk.Frame(win, bg=SURFACE)
        btn_row.pack(fill="x", **pad, pady=16)

        def do_import():
            raw = paste_box.get("1.0", "end").strip()
            if not raw:
                result_label.config(text="Cole um JSON antes de importar.", fg=DANGER)
                return
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, dict):
                    parsed = parsed.get("entries", [])
                if not isinstance(parsed, list):
                    raise ValueError("formato inesperado")
            except Exception as e:
                result_label.config(text=f"JSON inválido: {e}", fg=DANGER)
                return

            created = updated = skipped = 0
            for item in parsed:
                if not isinstance(item, dict) or not item.get("name") or item.get("category") not in CAT_MAP:
                    skipped += 1
                    continue
                existing = find_entry(self.data["entries"], item["name"], item["category"])
                tags = item.get("tags") or []
                related_raw = item.get("related") or []
                related = [{"name": r["name"], "category": r["category"] if r.get("category") in CAT_MAP else "personagem"}
                           for r in related_raw if r.get("name")]

                if existing:
                    if item.get("summary"):
                        existing["summary"] = item["summary"]
                    if tags:
                        existing["tags"] = list(dict.fromkeys(existing.get("tags", []) + tags))
                    if related:
                        seen = {(r["name"].lower(), r["category"]) for r in existing.get("related", [])}
                        for r in related:
                            key = (r["name"].lower(), r["category"])
                            if key not in seen:
                                existing.setdefault("related", []).append(r)
                                seen.add(key)
                    if item.get("log"):
                        existing.setdefault("log", []).append({"session": item.get("session", ""), "text": item["log"]})
                    existing["updatedAt"] = datetime.datetime.now().isoformat()
                    updated += 1
                else:
                    self.data["entries"].append({
                        "id": new_id(), "category": item["category"], "name": item["name"],
                        "summary": item.get("summary", ""), "tags": tags, "related": related,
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
            result_label.config(text=msg + ".", fg=TEXT)
            paste_box.delete("1.0", "end")

        tk.Button(btn_row, text="Fechar", relief="flat", bg=SURFACE, fg=TEXT_MUTED, font=FONT_UI,
                  command=win.destroy, cursor="hand2", highlightbackground=BORDER, highlightthickness=1,
                  padx=14, pady=7).pack(side="right", padx=(8, 0))
        tk.Button(btn_row, text="Importar", relief="flat", bg=GOLD, fg="#1a1608", font=FONT_UI_BOLD,
                  command=do_import, cursor="hand2", padx=14, pady=7).pack(side="right")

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

        win = tk.Toplevel(self, bg=SURFACE)
        win.title("Histórico de versões")
        win.geometry("480x560")
        win.configure(bg=SURFACE)
        win.transient(self)
        win.grab_set()

        pad = dict(padx=22)
        tk.Label(win, text="Histórico de versões", bg=SURFACE, fg=TEXT, font=FONT_SERIF_MED,
                  anchor="w").pack(fill="x", **pad, pady=(20, 6))
        tk.Label(win, text="Toda vez que você salva algo, o estado anterior é guardado aqui "
                            f"automaticamente (até {MAX_VERSIONS} versões). Restaurar uma versão "
                            "antiga não apaga o estado atual — ele também vira uma versão, então "
                            "nada se perde.",
                  bg=SURFACE, fg=TEXT_MUTED, font=FONT_UI, anchor="w", justify="left", wraplength=430
                  ).pack(fill="x", **pad, pady=(0, 14))

        list_container = tk.Frame(win, bg=SURFACE)
        list_container.pack(fill="both", expand=True, **pad)

        canvas = tk.Canvas(list_container, bg=SURFACE, highlightthickness=0)
        vscroll = tk.Scrollbar(list_container, orient="vertical", command=canvas.yview)
        inner = tk.Frame(canvas, bg=SURFACE)
        inner.bind("<Configure>", lambda e: canvas.configure(scrollregion=canvas.bbox("all")))
        win_id = canvas.create_window((0, 0), window=inner, anchor="nw")
        canvas.bind("<Configure>", lambda e: canvas.itemconfig(win_id, width=e.width))
        canvas.configure(yscrollcommand=vscroll.set)
        canvas.pack(side="left", fill="both", expand=True)
        vscroll.pack(side="right", fill="y")

        if not versions:
            tk.Label(inner, text="Ainda não há versões antigas — elas aparecem aqui conforme "
                                   "você for salvando alterações.",
                      bg=SURFACE, fg=TEXT_FAINT, font=FONT_UI, anchor="w", justify="left",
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
            row = tk.Frame(inner, bg=SURFACE_RAISED, highlightbackground=BORDER, highlightthickness=1)
            row.pack(fill="x", pady=4)
            text_col = tk.Frame(row, bg=SURFACE_RAISED)
            text_col.pack(side="left", fill="both", expand=True, padx=12, pady=9)
            tk.Label(text_col, text=dt_label, bg=SURFACE_RAISED, fg=TEXT, font=FONT_UI_BOLD,
                      anchor="w").pack(fill="x")
            tk.Label(text_col, text=f"{count} entradas", bg=SURFACE_RAISED, fg=TEXT_FAINT,
                      font=FONT_SMALL, anchor="w").pack(fill="x")
            tk.Button(row, text="Restaurar", relief="flat", bg=GOLD, fg="#1a1608", font=FONT_UI,
                      command=lambda p=path, lbl=dt_label: do_restore(p, lbl), cursor="hand2",
                      padx=10, pady=5).pack(side="right", padx=12)

        def _wheel(e):
            canvas.yview_scroll(int(-1 * (e.delta / 120)), "units")
        canvas.bind("<Enter>", lambda e: canvas.bind_all("<MouseWheel>", _wheel))
        canvas.bind("<Leave>", lambda e: canvas.unbind_all("<MouseWheel>"))

        tk.Button(win, text="Fechar", relief="flat", bg=SURFACE, fg=TEXT_MUTED, font=FONT_UI,
                  command=win.destroy, cursor="hand2", highlightbackground=BORDER, highlightthickness=1,
                  padx=14, pady=7).pack(**pad, pady=14, anchor="e")

    def open_data_folder(self):
        try:
            os.startfile(DATA_DIR)  # Windows
        except Exception:
            messagebox.showinfo("Pasta dos dados", f"Seus dados estão em:\n{DATA_FILE}", parent=self)

    def open_help(self):
        win = tk.Toplevel(self, bg=SURFACE)
        win.title("Ajuda")
        win.geometry("480x520")
        win.configure(bg=SURFACE)
        text = (
            "COMO USAR O CÓDICE\n\n"
            "• Lista: navegue por categoria na barra lateral, busque por nome, tag ou "
            "trecho do histórico. Clique numa entrada para abrir a ficha completa.\n\n"
            "• Rede de Conexões: cada entrada vira um nó em 3D, colorido por categoria, "
            "flutuando e se ajustando sozinho. As linhas vêm do campo \"relacionados\" de "
            "cada entrada. Arraste o espaço vazio para girar a câmera, use a roda do mouse "
            "para aproximar/afastar, e clique num nó para destacar suas conexões e ver um "
            "resumo.\n\n"
            "• Nova entrada: preencha categoria, nome, resumo e, opcionalmente, o "
            "primeiro registro do histórico e os relacionados.\n\n"
            "• Importar sessão: depois de cada sessão, cole suas anotações no chat com "
            "o Claude e peça para extrair os dados. Cole o JSON retornado aqui — "
            "entradas existentes são atualizadas (ganham um novo item no histórico), "
            "as novas são criadas.\n\n"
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
        tk.Label(win, text=text, bg=SURFACE, fg=TEXT_MUTED, font=FONT_UI, justify="left",
                  wraplength=430, anchor="nw").pack(fill="both", expand=True, padx=22, pady=20)

    # ------------------------------------------------------------------
    def refresh_all(self):
        self._build_nav_items()
        self.refresh_lista()
        if self.notebook.index(self.notebook.select()) == 1:
            self.rebuild_rede_graph()

    def on_close(self):
        save_data(self.data)
        self.stop_physics()
        self.destroy()


if __name__ == "__main__":
    app = CodiceApp()
    app.mainloop()
