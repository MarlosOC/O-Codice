"""Dados do Códice: pasta de dados, carregar/salvar, histórico de versões, busca e
importação. Sem Qt — tudo aqui é testável com pytest.

O formato do JSON e o local dos dados são os mesmos da versão Tkinter:
%APPDATA%\\CodiceDaCampanha\\codice_dados.json, com versões em versoes/.
"""

import datetime
import json
import os
import shutil
import uuid

from .modelo import APP_TITLE_DEFAULT, CAT_MAP, DEFAULT_CATEGORY, rel_type
from .deteccao import merge_relation, normalize_text
from .pj import is_pj, merge_pj, pj_de

MAX_VERSIONS = 30


# ---------------------------------------------------------------------------
# Caminhos — resolvidos a cada chamada, a partir da variável APPDATA
# ---------------------------------------------------------------------------

def data_dir():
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


def data_file():
    return os.path.join(data_dir(), "codice_dados.json")


def versions_dir():
    return os.path.join(data_dir(), "versoes")


# ---------------------------------------------------------------------------
# Carregar / salvar / versões
# ---------------------------------------------------------------------------

def empty_data():
    return {"title": APP_TITLE_DEFAULT, "entries": []}


def load_data():
    path = data_file()
    if os.path.exists(path):
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict) and "entries" in data:
                return data
        except Exception as e:
            print("Erro ao carregar dados:", e)
    return empty_data()


def _snapshot_current_file():
    """Copia o estado atual do arquivo de dados para versoes/ antes de
    sobrescrevê-lo, e descarta as versões mais antigas além do limite."""
    path = data_file()
    if not os.path.exists(path):
        return
    try:
        os.makedirs(versions_dir(), exist_ok=True)
        stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S_%f")[:-3]
        dest = os.path.join(versions_dir(), f"versao_{stamp}.json")
        shutil.copy2(path, dest)
        _prune_versions()
    except Exception as e:
        print("Erro ao criar versão:", e)


def _prune_versions():
    try:
        for path, _ in list_versions()[MAX_VERSIONS:]:
            os.remove(path)
    except Exception as e:
        print("Erro ao limpar versões antigas:", e)


def list_versions():
    """Retorna [(caminho, datetime), ...] das versões salvas, mais recente primeiro."""
    vdir = versions_dir()
    if not os.path.isdir(vdir):
        return []
    result = []
    for fname in os.listdir(vdir):
        if fname.startswith("versao_") and fname.endswith(".json"):
            path = os.path.join(vdir, fname)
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


def version_entry_count(path):
    """Quantidade de entradas numa versão salva, ou "?" se ela não puder ser lida."""
    try:
        return len(load_version(path).get("entries", []))
    except Exception:
        return "?"


def restore_version(path):
    """Lê uma versão salva e confere se ela é um códice válido. Quem chama salva o
    resultado com save_data — e é esse save que guarda o estado atual como versão,
    então nada se perde."""
    restored = load_version(path)
    if not isinstance(restored, dict) or "entries" not in restored:
        raise ValueError("arquivo de versão inválido")
    return restored


def save_data(data, snapshot=True):
    try:
        if snapshot:
            _snapshot_current_file()
        path = data_file()
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        shutil.move(tmp, path)
        return True
    except Exception as e:
        print("Erro ao salvar dados:", e)
        return False


def export_backup(data, path):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


# ---------------------------------------------------------------------------
# Entradas e busca
# ---------------------------------------------------------------------------

def new_id():
    return uuid.uuid4().hex[:10]


def now_iso():
    return datetime.datetime.now().isoformat()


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
        pj_de(entry)["historia"] if is_pj(entry) else "",   # a história do PJ também entra na busca
    ]).lower()
    return q in hay


# ---------------------------------------------------------------------------
# Importação
# ---------------------------------------------------------------------------

def parse_import_text(raw):
    """Interpreta o texto colado na janela de importação. Aceita uma lista de itens
    ou um objeto com "entries". Levanta ValueError com uma mensagem legível."""
    raw = (raw or "").strip()
    if not raw:
        raise ValueError("Cole um JSON antes de importar.")
    try:
        parsed = json.loads(raw)
    except Exception as e:
        raise ValueError(f"JSON inválido: {e}")
    if isinstance(parsed, dict):
        parsed = parsed.get("entries", [])
    if not isinstance(parsed, list):
        raise ValueError("JSON inválido: formato inesperado")
    return parsed


def _clean_aliases(raw):
    if isinstance(raw, str):
        raw = raw.split(",")
    if not isinstance(raw, list):
        return []
    return [" ".join(str(a).split()) for a in raw if str(a).strip()]


def import_items(data, items):
    """Mescla os itens importados em data["entries"] (alterando data).
    Entradas com o mesmo nome + categoria de uma existente são atualizadas (o resumo é
    substituído e o novo trecho vira um item no histórico); as demais são criadas.
    Retorna (criadas, atualizadas, ignoradas)."""
    created = updated = skipped = 0
    for item in items:
        if not isinstance(item, dict) or not item.get("name") or item.get("category") not in CAT_MAP:
            skipped += 1
            continue
        existing = find_entry(data["entries"], item["name"], item["category"])
        tags = item.get("tags") or []
        aliases = _clean_aliases(item.get("aliases") or [])
        related_raw = item.get("related") or []
        related = [{"name": r["name"],
                    "category": r["category"] if r.get("category") in CAT_MAP else DEFAULT_CATEGORY,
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
            if is_pj(existing) and isinstance(item.get("pj"), dict):
                existing["pj"] = merge_pj(existing.get("pj"), item["pj"])
            existing["updatedAt"] = now_iso()
            updated += 1
        else:
            new_related = []
            for r in related:
                merge_relation(new_related, r)
            extra = {}
            if is_pj(item) and isinstance(item.get("pj"), dict):
                extra["pj"] = merge_pj({}, item["pj"])
            data["entries"].append({
                "id": new_id(), "category": item["category"], "name": item["name"],
                "summary": item.get("summary", ""), "tags": tags, "aliases": aliases,
                "related": new_related,
                "log": [{"session": item.get("session", ""), "text": item["log"]}] if item.get("log") else [],
                "createdAt": now_iso(),
                "updatedAt": now_iso(),
                **extra,
            })
            created += 1
    return created, updated, skipped


def import_summary(created, updated, skipped):
    msg = f"{created} criada(s), {updated} atualizada(s)"
    if skipped:
        msg += f", {skipped} ignorada(s) por dados incompletos"
    return msg + "."
