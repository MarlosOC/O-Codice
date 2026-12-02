"""Normalização de texto usada pela detecção de laços, pela importação e pelos PJs."""

import re
import unicodedata


def normalize_text(s):
    """Minúsculas e sem acentos ("Águas" -> "aguas")."""
    decomposed = unicodedata.normalize("NFKD", s or "")
    return "".join(c for c in decomposed if not unicodedata.combining(c)).lower()


def normalize_session(label):
    """Rótulo de sessão normalizado: "Sessão  12" e "sessao 12" viram "sessao 12"."""
    return " ".join(normalize_text(label).split())


def natural_key(s):
    """Chave de ordenação "natural": "Sessão 2" vem antes de "Sessão 10"."""
    return [int(p) if p.isdigit() else p for p in re.split(r"(\d+)", normalize_text(s))]
