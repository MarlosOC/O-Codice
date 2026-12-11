"""Tema medieval: cores, fontes, QSS central, texturas e ícones SVG.

Toda cor e toda fonte da interface sai daqui. O QSS é montado em qss() depois que as
fontes foram carregadas (os nomes reais das famílias só são conhecidos nessa hora).
"""

import os
import sys

from PySide6.QtCore import QByteArray, QRectF, Qt
from PySide6.QtGui import QColor, QFont, QFontDatabase, QIcon, QPainter, QPixmap
from PySide6.QtSvg import QSvgRenderer

from .modelo import category

# ---------------------------------------------------------------------------
# Cores (docs/especificacao-estetica.md)
# ---------------------------------------------------------------------------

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

# Teia do Destino: o fundo continua escuro, como um espelho de vidência
TEIA_FUNDO = "#16110d"
TEIA_APAGADO = "#3a2e24"
TEIA_TEXTO = TEXTO_COURO
TEIA_TEXTO_FRACO = "#7d6a52"

# Scriptorium: a sala 3D (o fundo antes de a página desenhar, e os avisos sobre ele)
SALA_FUNDO = "#050403"
SALA_TEXTO = TEXTO_COURO_SUAVE

# Mapa: a mesa escura em volta da imagem e as tintas das marcações
MAPA_FUNDO = "#1c130e"
MAPA_TINTAS = [
    ("Sépia", "#3a2817"),
    ("Nanquim", "#141010"),
    ("Lacre", "#8b2a1f"),
    ("Anil", "#24406e"),
    ("Musgo", "#34522b"),
]

ICONE_CATEGORIA_PX = 18

# ---------------------------------------------------------------------------
# Caminhos
# ---------------------------------------------------------------------------

def resource_path(rel):
    """Caminho de um recurso embutido — funciona rodando o .py ou o .exe do PyInstaller."""
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    return os.path.join(base, rel)


def asset(*partes):
    return resource_path(os.path.join("assets", *partes))


def _url(caminho):
    """Caminho para usar dentro do QSS (barras normais, entre aspas)."""
    return '"' + caminho.replace("\\", "/") + '"'


# ---------------------------------------------------------------------------
# Fontes
# ---------------------------------------------------------------------------

FONTE_TITULO = "Georgia"   # Cinzel: títulos, abas, rótulos de bloco
FONTE_TEXTO = "Georgia"    # IM Fell English: nomes, resumos, crônicas
FONTE_UI = "Segoe UI"      # botões, campos, tags
FONTE_MONO = "Consolas"    # caixa de JSON
FONTES_CARREGADAS = False


def carregar_fontes():
    """Registra as fontes de assets/fonts no Qt e descobre o nome real das famílias.
    Se alguma não carregar, cai para Georgia sem quebrar nada. Retorna (título, texto)."""
    global FONTE_TITULO, FONTE_TEXTO, FONTES_CARREGADAS
    familias = set()
    for raiz, _, arquivos in os.walk(asset("fonts")):
        for nome in arquivos:
            if nome.lower().endswith((".ttf", ".otf")):
                fid = QFontDatabase.addApplicationFont(os.path.join(raiz, nome))
                if fid >= 0:
                    familias.update(QFontDatabase.applicationFontFamilies(fid))

    def escolher(*candidatas):
        por_nome = {f.lower(): f for f in familias}
        for c in candidatas:
            if c.lower() in por_nome:
                return por_nome[c.lower()]
        return "Georgia"

    FONTE_TITULO = escolher("Cinzel")
    FONTE_TEXTO = escolher("IM FELL English", "IM Fell English")
    FONTES_CARREGADAS = FONTE_TITULO != "Georgia" and FONTE_TEXTO != "Georgia"
    return FONTE_TITULO, FONTE_TEXTO


def fonte_titulo(pt, negrito=True):
    f = QFont(FONTE_TITULO)
    f.setPointSizeF(pt)
    f.setWeight(QFont.Weight.Bold if negrito else QFont.Weight.Normal)
    return f


def fonte_texto(pt, italico=False):
    f = QFont(FONTE_TEXTO)
    f.setPointSizeF(pt)
    f.setItalic(italico)
    return f


def fonte_ui(pt=10, negrito=False):
    f = QFont(FONTE_UI)
    f.setPointSizeF(pt)
    f.setWeight(QFont.Weight.Bold if negrito else QFont.Weight.Normal)
    return f


# ---------------------------------------------------------------------------
# Ícones SVG (assets/svg, desenhados com fill="currentColor")
# ---------------------------------------------------------------------------

_svg_texto = {}
_pixmaps = {}


def svg_pixmap(nome, cor, px, dpr=2.0):
    """Renderiza assets/svg/<nome>.svg na cor pedida, com px pixels lógicos."""
    chave = (nome, QColor(cor).name(QColor.HexArgb), px, dpr)
    if chave in _pixmaps:
        return _pixmaps[chave]
    if nome not in _svg_texto:
        with open(asset("svg", nome + ".svg"), encoding="utf-8") as f:
            _svg_texto[nome] = f.read()
    c = QColor(cor)
    svg = _svg_texto[nome].replace("currentColor", c.name())
    if c.alpha() < 255:
        svg = svg.replace("<svg ", f'<svg opacity="{c.alphaF():.3f}" ', 1)
    renderer = QSvgRenderer(QByteArray(svg.encode("utf-8")))
    lado = max(1, round(px * dpr))
    pix = QPixmap(lado, lado)
    pix.fill(Qt.GlobalColor.transparent)
    p = QPainter(pix)
    p.setRenderHint(QPainter.RenderHint.Antialiasing)
    renderer.render(p, QRectF(0, 0, lado, lado))
    p.end()
    pix.setDevicePixelRatio(dpr)
    _pixmaps[chave] = pix
    return pix


def icone_categoria(chave, sobre_escuro=False, px=ICONE_CATEGORIA_PX):
    """Ícone da categoria: cor viva sobre couro/Teia, cor "tinta" sobre pergaminho."""
    cat = category(chave)
    return svg_pixmap("cat_" + cat["key"], cat["color"] if sobre_escuro else cat["ink"], px)


def qicon_categoria(chave, sobre_escuro=False, px=ICONE_CATEGORIA_PX):
    return QIcon(icone_categoria(chave, sobre_escuro, px))


# ---------------------------------------------------------------------------
# Texturas
# ---------------------------------------------------------------------------

_texturas = {}


def textura(nome):
    if nome not in _texturas:
        _texturas[nome] = QPixmap(asset("texturas", nome + ".png"))
    return _texturas[nome]


# ---------------------------------------------------------------------------
# QSS central
# ---------------------------------------------------------------------------

def qss():
    couro = _url(asset("texturas", "couro.png"))
    folha = _url(asset("texturas", "folha.png"))
    seta = _url(asset("svg", "seta_baixo.svg"))
    return f"""
* {{
    font-family: "{FONTE_UI}";
    font-size: 10pt;
    color: {TINTA};
}}
QToolTip {{
    background: {PERGAMINHO_CARTAO}; color: {TINTA};
    border: 1px solid {PERGAMINHO_BORDA}; padding: 4px 6px;
}}

/* ---------- moldura em couro ---------- */
QMainWindow, #moldura, #barraLateral, #faixaTitulo {{
    background-color: {COURO};
    background-image: url({couro});
}}
#barraLateral {{ border-right: 1px solid {COURO_BORDA}; }}
#faixaTitulo {{ border-bottom: 2px solid {OURO_FOSCO}; }}
#barraLateral QLabel, #faixaTitulo QLabel {{ color: {TEXTO_COURO}; background: transparent; }}
#barraLateral QLabel#tituloCodice {{ color: {OURO}; font-family: "{FONTE_TITULO}"; font-size: 15pt; font-weight: bold; }}
#barraLateral QLabel#subtituloCodice {{ color: {TEXTO_COURO_SUAVE}; font-family: "{FONTE_TEXTO}"; font-size: 12pt; font-style: italic; }}
#faixaTitulo QLabel#tituloJanela {{ color: {OURO}; font-family: "{FONTE_TITULO}"; font-size: 14pt; font-weight: bold; }}
#faixaTitulo QLabel#nomeFicha {{ color: {OURO}; font-family: "{FONTE_TEXTO}"; font-size: 22pt; }}

/* busca */
#busca {{
    background: {PERGAMINHO_CARTAO}; color: {TINTA};
    border: 1px solid {COURO_BORDA}; padding: 5px 6px;
    selection-background-color: {OURO}; selection-color: {COURO};
}}
#busca:focus {{ border: 1px solid {OURO}; }}

/* itens de navegação por categoria */
#itemNav {{ background: transparent; border-left: 2px solid transparent; }}
#itemNav:hover {{ background: rgba(255, 220, 170, 0.06); }}
#itemNav[ativo="true"] {{ background: {COURO_CLARO}; border-left: 2px solid {OURO}; }}
#itemNav QLabel#rotuloNav {{ color: {TEXTO_COURO_SUAVE}; }}
#itemNav[ativo="true"] QLabel#rotuloNav, #itemNav:hover QLabel#rotuloNav {{ color: {TEXTO_COURO}; }}
#itemNav QLabel#contagemNav {{ color: {TEXTO_COURO_SUAVE}; font-size: 8pt; }}

/* botões da barra lateral */
#acaoLateral {{
    background: transparent; color: {TEXTO_COURO_SUAVE}; text-align: left;
    border: 1px solid {COURO_BORDA}; padding: 6px 10px;
}}
#acaoLateral:hover {{ background: {COURO_CLARO}; color: {TEXTO_COURO}; }}
#acaoLateral:pressed {{ background: {COURO_BORDA}; }}
#acaoLateralPrimaria {{
    background: {OURO}; color: {COURO}; text-align: left; font-weight: bold;
    border: none; padding: 7px 10px;
}}
#acaoLateralPrimaria:hover {{ background: #cfa956; }}
#acaoLateralPrimaria:pressed {{ background: {OURO_FOSCO}; }}

/* ---------- abas ---------- */
QTabWidget::pane {{ border: none; background: transparent; }}
QTabWidget::tab-bar {{ left: 10px; }}
QTabBar {{ background: transparent; }}
QTabBar::tab {{
    background: transparent; color: {OURO};
    font-family: "{FONTE_TITULO}"; font-size: 10pt; font-weight: bold;
    border: 1px solid {COURO_BORDA}; border-bottom: none;
    padding: 8px 22px; margin-top: 8px; margin-right: 2px;
    border-top-left-radius: 3px; border-top-right-radius: 3px;
}}
QTabBar::tab:hover:!selected {{ background: {COURO_CLARO}; }}
QTabBar::tab:selected {{
    background: {PERGAMINHO}; color: {TINTA};
    border-color: {PERGAMINHO_BORDA}; margin-top: 5px;
}}

/* ---------- pergaminho ---------- */
#tituloSecao {{ color: {TINTA}; font-family: "{FONTE_TITULO}"; font-size: 19pt; font-weight: bold; background: transparent; }}
#tituloVazio {{ color: {TINTA}; font-family: "{FONTE_TITULO}"; font-size: 12pt; font-weight: bold; }}
#rotuloBloco {{ color: {TINTA_SUAVE}; font-family: "{FONTE_TITULO}"; font-size: 8pt; font-weight: bold; }}
#meta {{ color: {TINTA_FRACA}; font-size: 8pt; }}
#textoSuave {{ color: {TINTA_SUAVE}; }}
#rotuloCampo {{ color: {TINTA_SUAVE}; font-size: 8pt; }}
#nomeCard {{ color: {TINTA}; font-family: "{FONTE_TEXTO}"; font-size: 15pt; }}
#nomePainel {{ color: {TINTA}; font-family: "{FONTE_TEXTO}"; font-size: 18pt; }}
#resumo {{ color: {TINTA_SUAVE}; font-family: "{FONTE_TEXTO}"; font-size: 12pt; }}
#textoCronica {{ color: {TINTA}; font-family: "{FONTE_TEXTO}"; font-size: 12pt; }}
#sessaoCronica {{ color: {TINTA_SUAVE}; font-family: "{FONTE_TITULO}"; font-size: 8pt; font-weight: bold; }}
#rotuloGrupo {{ color: {TINTA_SUAVE}; font-size: 8pt; font-weight: bold; }}
#erro {{ color: {LACRE}; }}

QLabel {{ background: transparent; }}
QScrollArea, QScrollArea > QWidget > QWidget#conteudoRolavel {{ background: transparent; border: none; }}

/* folha avulsa (cards) — 9-slice */
#folha {{
    border-image: url({folha}) 20 20 20 20 round round;
    border-width: 10px;
}}
QFrame#filiacao {{ background: rgba(247, 237, 214, 0.6); border: 1px solid {PERGAMINHO_BORDA}; }}
/* camada "Segundo os livros": distinta da campanha */
QFrame#canon {{
    background: rgba(90, 58, 38, 0.07); border: 1px solid {PERGAMINHO_BORDA};
    border-left: 3px solid {OURO_FOSCO}; border-radius: 2px;
}}
#tituloCanon {{ color: {OURO_FOSCO}; font-family: "{FONTE_TITULO}"; font-size: 10pt; font-weight: bold; }}
#textoCanon {{ color: {TINTA}; font-family: "{FONTE_TEXTO}"; font-size: 12pt; font-style: italic; }}
#citacao {{
    background: transparent; color: {OURO_FOSCO}; font-size: 8pt; font-weight: bold;
    border: 1px solid {OURO_FOSCO}; border-radius: 2px; padding: 0px 5px;
}}
#citacao:hover {{ background: {PERGAMINHO_CARTAO}; color: {LACRE}; border-color: {LACRE}; }}
QToolButton#recolher {{ background: transparent; border: none; color: {OURO_FOSCO}; font-weight: bold; padding: 2px 0; }}
QToolButton#recolher:hover {{ color: {LACRE}; }}
QToolButton#menuLivros {{
    background: {PERGAMINHO_CARTAO}; color: {TINTA}; border: 1px solid {PERGAMINHO_BORDA}; padding: 4px 10px;
}}
QToolButton#menuLivros:disabled {{ color: {TINTA_FRACA}; }}
QMenu {{ background: {PERGAMINHO_CARTAO}; color: {TINTA}; border: 1px solid {PERGAMINHO_BORDA}; }}
QMenu::item {{ padding: 5px 22px 5px 24px; }}
QMenu::item:selected {{ background: {OURO}; color: {COURO}; }}
QMenu::separator {{ height: 1px; background: {PERGAMINHO_BORDA}; margin: 3px 6px; }}
#chip {{
    background: {PERGAMINHO}; color: {TINTA_SUAVE}; font-size: 8pt;
    border: 1px solid {PERGAMINHO_BORDA}; padding: 1px 7px;
}}
#chipLaco {{
    background: {PERGAMINHO_CARTAO}; color: {TINTA};
    border: 1px solid {PERGAMINHO_BORDA}; padding: 4px 9px;
}}
#chipLaco[clicavel="true"]:hover {{ background: #fbf4e3; border-color: {OURO_FOSCO}; }}
#chipLaco[orfao="true"] {{ background: transparent; color: {TINTA_SUAVE}; }}

/* campos */
QLineEdit, QPlainTextEdit, QTextEdit {{
    background: {PERGAMINHO_CARTAO}; color: {TINTA};
    border: 1px solid {PERGAMINHO_BORDA}; padding: 4px 5px;
    selection-background-color: {OURO}; selection-color: {COURO};
}}
QLineEdit:focus, QPlainTextEdit:focus, QTextEdit:focus {{ border: 1px solid {OURO_FOSCO}; }}
QPlainTextEdit#caixaJson {{ font-family: "{FONTE_MONO}"; font-size: 9pt; color: {TINTA_SUAVE}; }}

QComboBox {{
    background: {PERGAMINHO_CARTAO}; color: {TINTA};
    border: 1px solid {PERGAMINHO_BORDA}; padding: 4px 6px; min-height: 18px;
    selection-background-color: {OURO}; selection-color: {COURO};
}}
QComboBox:focus, QComboBox:on {{ border: 1px solid {OURO_FOSCO}; }}
QComboBox::drop-down {{ border: none; width: 20px; }}
QComboBox::down-arrow {{ image: url({seta}); width: 10px; height: 10px; }}
QComboBox QAbstractItemView, QListView#popupCompletar {{
    background: {PERGAMINHO_CARTAO}; color: {TINTA};
    border: 1px solid {PERGAMINHO_BORDA}; outline: none;
    selection-background-color: {OURO}; selection-color: {COURO};
}}

/* botões sobre pergaminho */
QPushButton {{
    background: {PERGAMINHO_CARTAO}; color: {TINTA};
    border: 1px solid {PERGAMINHO_BORDA}; padding: 5px 12px;
}}
QPushButton:hover {{ background: #fbf4e3; border-color: {OURO_FOSCO}; }}
QPushButton:pressed {{ background: {PERGAMINHO}; }}
QPushButton#primario {{ background: {OURO}; color: {COURO}; font-weight: bold; border: 1px solid {OURO_FOSCO}; }}
QPushButton#primario:hover {{ background: #cfa956; }}
QPushButton#primario:pressed {{ background: {OURO_FOSCO}; }}
QPushButton#perigo {{ color: {LACRE}; }}
QPushButton#perigo:hover {{ border-color: {LACRE}; }}
QPushButton#removerLaco {{ color: {LACRE}; padding: 0; font-size: 13pt; }}
QPushButton#removerLaco:hover {{ border-color: {LACRE}; }}

/* barras de rolagem em tons de pergaminho */
QScrollBar:vertical {{ background: transparent; width: 11px; margin: 0; }}
QScrollBar::handle:vertical {{ background: {PERGAMINHO_BORDA}; min-height: 28px; border-radius: 4px; margin: 1px 2px; }}
QScrollBar::handle:vertical:hover {{ background: {OURO_FOSCO}; }}
QScrollBar::add-line, QScrollBar::sub-line {{ height: 0; width: 0; }}
QScrollBar::add-page, QScrollBar::sub-page {{ background: transparent; }}
QScrollBar:horizontal {{ background: transparent; height: 11px; }}
QScrollBar::handle:horizontal {{ background: {PERGAMINHO_BORDA}; min-width: 28px; border-radius: 4px; margin: 2px 1px; }}

QMessageBox, QInputDialog, QFileDialog, QProgressDialog {{ background: {PERGAMINHO}; }}

/* barra de progresso (indexação) */
QProgressBar {{ background: {PERGAMINHO}; border: 1px solid {PERGAMINHO_BORDA}; border-radius: 3px; }}
QProgressBar::chunk {{ background: {OURO}; border-radius: 2px; }}

/* tabela (adicionar livros) */
QTableView {{
    background: {PERGAMINHO_CARTAO}; color: {TINTA}; gridline-color: {PERGAMINHO_BORDA};
    border: 1px solid {PERGAMINHO_BORDA};
    selection-background-color: #ead9b0; selection-color: {TINTA};
}}
QHeaderView::section {{
    background: {COURO}; color: {OURO}; border: none; border-right: 1px solid {COURO_BORDA};
    padding: 5px 8px; font-family: "{FONTE_TITULO}"; font-size: 8pt; font-weight: bold;
}}
QTableView QLineEdit {{ padding: 1px 3px; }}

/* aba Mapa */
#barraMapa {{ border-bottom: 1px solid {PERGAMINHO_BORDA}; }}
QToolButton#ferramentaMapa, QToolButton#corMapa {{
    background: transparent; border: 1px solid transparent; border-radius: 3px; padding: 3px;
}}
QToolButton#ferramentaMapa:hover, QToolButton#corMapa:hover {{ background: {PERGAMINHO_CARTAO}; border-color: {PERGAMINHO_BORDA}; }}
QToolButton#ferramentaMapa:checked, QToolButton#corMapa:checked {{ background: #e3cf9f; border-color: {OURO_FOSCO}; }}
QToolButton#ferramentaMapa:disabled {{ color: {TINTA_FRACA}; }}
QToolButton#acaoMapa {{
    background: {PERGAMINHO_CARTAO}; color: {TINTA}; border: 1px solid {PERGAMINHO_BORDA}; padding: 4px 9px;
}}
QToolButton#acaoMapa:hover {{ background: #fbf4e3; border-color: {OURO_FOSCO}; }}
QToolButton#acaoMapa:disabled {{ color: {TINTA_FRACA}; }}
QToolButton#acaoMapa::menu-indicator {{ image: none; }}
#separadorMapa {{ background: {PERGAMINHO_BORDA}; }}
#zoomMapa {{ background: rgba(247, 237, 214, 0.93); border: 1px solid {PERGAMINHO_BORDA}; border-radius: 3px; }}
#zoomMapa QToolButton {{ background: transparent; border: none; padding: 3px 8px; font-size: 11pt; font-weight: bold; color: {TINTA}; }}
#zoomMapa QToolButton:hover {{ background: {PERGAMINHO_CARTAO}; color: {LACRE}; }}
#zoomMapa QLabel {{ color: {TINTA_SUAVE}; font-size: 9pt; min-width: 44px; }}
#dicaMapa {{ background: rgba(28, 19, 14, 0.72); color: {TEXTO_COURO}; padding: 4px 9px; border-radius: 3px; font-size: 9pt; }}

QCheckBox {{ color: {TINTA}; spacing: 8px; }}
QCheckBox::indicator {{ width: 15px; height: 15px; border: 1px solid {PERGAMINHO_BORDA}; background: {PERGAMINHO_CARTAO}; }}
QCheckBox::indicator:checked {{ background: {OURO}; border-color: {OURO_FOSCO}; }}
QSpinBox {{
    background: {PERGAMINHO_CARTAO}; color: {TINTA}; border: 1px solid {PERGAMINHO_BORDA}; padding: 3px 4px;
}}
"""
