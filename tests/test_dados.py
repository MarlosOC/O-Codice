import json
import os

import pytest

from codice import dados

# Arquivo no formato da versão Tkinter antiga: sem "type", "aliases" nem "dismissed_suggestions"
JSON_ANTIGO = {
    "title": "Crônicas de Valdoria",
    "entries": [
        {"id": "a1", "category": "personagem", "name": "Aldric", "summary": "Cavaleiro exilado.",
         "tags": ["nobre"], "related": [{"name": "Fortaleza de Ébano", "category": "local"}],
         "log": [{"session": "Sessão 1", "text": "Chegou à taverna."}],
         "createdAt": "2026-01-01T10:00:00", "updatedAt": "2026-01-01T10:00:00"},
        {"id": "a2", "category": "local", "name": "Fortaleza de Ébano", "summary": "",
         "tags": [], "related": [], "log": []},
    ],
}


def escrever_dados(data):
    with open(dados.data_file(), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def ler_dados():
    with open(dados.data_file(), encoding="utf-8") as f:
        return json.load(f)


# ---- pasta de dados

def test_pasta_de_dados_fica_em_appdata(appdata_temporario):
    assert dados.data_dir() == os.path.join(str(appdata_temporario), "CodiceDaCampanha")
    assert dados.data_file().endswith(os.path.join("CodiceDaCampanha", "codice_dados.json"))
    assert dados.versions_dir().endswith(os.path.join("CodiceDaCampanha", "versoes"))


# ---- carregar

def test_carrega_json_antigo_sem_conversao():
    escrever_dados(JSON_ANTIGO)
    data = dados.load_data()
    assert data == JSON_ANTIGO  # nada é convertido nem acrescentado ao carregar


def test_sem_arquivo_comeca_vazio():
    assert dados.load_data() == {"title": "O Códice", "entries": []}


def test_arquivo_corrompido_comeca_vazio():
    with open(dados.data_file(), "w", encoding="utf-8") as f:
        f.write("{isto não é json")
    assert dados.load_data()["entries"] == []


def test_json_sem_entries_e_ignorado():
    escrever_dados({"title": "x"})
    assert dados.load_data()["entries"] == []


# ---- salvar e versões

def test_salvar_guarda_o_estado_anterior_como_versao():
    escrever_dados(JSON_ANTIGO)
    novo = json.loads(json.dumps(JSON_ANTIGO))
    novo["title"] = "Renomeado"
    assert dados.save_data(novo)

    assert ler_dados()["title"] == "Renomeado"
    versoes = dados.list_versions()
    assert len(versoes) == 1
    assert dados.load_version(versoes[0][0])["title"] == "Crônicas de Valdoria"
    assert dados.version_entry_count(versoes[0][0]) == 2


def test_primeiro_salvamento_nao_cria_versao():
    dados.save_data(dados.empty_data())
    assert dados.list_versions() == []


def test_salvar_sem_snapshot():
    escrever_dados(JSON_ANTIGO)
    dados.save_data(JSON_ANTIGO, snapshot=False)
    assert dados.list_versions() == []


def test_salva_utf8_legivel():
    data = dados.empty_data()
    data["title"] = "Águas Profundas"
    dados.save_data(data)
    with open(dados.data_file(), encoding="utf-8") as f:
        assert "Águas Profundas" in f.read()  # ensure_ascii=False, como antes


def test_versoes_mais_recente_primeiro_e_limite(monkeypatch):
    monkeypatch.setattr(dados, "MAX_VERSIONS", 3)
    data = dados.empty_data()
    for i in range(6):
        data["title"] = f"t{i}"
        dados.save_data(data)
    versoes = dados.list_versions()
    assert len(versoes) == 3
    titulos = [dados.load_version(p)["title"] for p, _ in versoes]
    assert titulos == ["t4", "t3", "t2"]  # a mais recente primeiro


def test_restaurar_versao_preserva_o_estado_atual():
    escrever_dados(JSON_ANTIGO)
    atual = json.loads(json.dumps(JSON_ANTIGO))
    atual["entries"] = []
    dados.save_data(atual)  # versão 1 = JSON_ANTIGO

    caminho_antigo = dados.list_versions()[0][0]
    restaurado = dados.restore_version(caminho_antigo)
    assert len(restaurado["entries"]) == 2
    dados.save_data(restaurado)  # o estado pré-restauração vira versão

    assert len(ler_dados()["entries"]) == 2
    titulos = [len(dados.load_version(p)["entries"]) for p, _ in dados.list_versions()]
    assert sorted(titulos) == [0, 2]  # nada se perdeu


def test_restaurar_versao_invalida(tmp_path):
    ruim = tmp_path / "versao_ruim.json"
    ruim.write_text(json.dumps([1, 2, 3]), encoding="utf-8")
    with pytest.raises(ValueError):
        dados.restore_version(str(ruim))


def test_exportar_backup(tmp_path):
    destino = tmp_path / "backup.json"
    dados.export_backup(JSON_ANTIGO, str(destino))
    assert json.loads(destino.read_text(encoding="utf-8")) == JSON_ANTIGO


# ---- busca (não pode mudar)

def test_busca_procura_nome_resumo_tags_e_historico():
    e = JSON_ANTIGO["entries"][0]
    assert dados.entry_matches(e, "aldric")
    assert dados.entry_matches(e, "EXILADO")
    assert dados.entry_matches(e, "nobre")
    assert dados.entry_matches(e, "sessão 1")
    assert dados.entry_matches(e, "taverna")
    assert dados.entry_matches(e, "")
    assert not dados.entry_matches(e, "dragão")


def test_find_entry_ignora_maiusculas_e_espacos():
    assert dados.find_entry(JSON_ANTIGO["entries"], "  aldric ", "personagem")["id"] == "a1"
    assert dados.find_entry(JSON_ANTIGO["entries"], "Aldric", "local") is None


# ---- importação

def test_parse_import_text():
    assert dados.parse_import_text('[{"name": "x"}]') == [{"name": "x"}]
    assert dados.parse_import_text('{"entries": [{"name": "x"}]}') == [{"name": "x"}]
    for ruim, trecho in [("", "Cole um JSON"), ("{oops", "JSON inválido"), ('"texto"', "formato inesperado")]:
        with pytest.raises(ValueError, match=trecho):
            dados.parse_import_text(ruim)


def test_importacao_cria_atualiza_e_ignora():
    data = json.loads(json.dumps(JSON_ANTIGO))
    itens = [
        {"category": "personagem", "name": "aldric", "summary": "Agora rei.", "tags": ["rei", "nobre"],
         "session": "Sessão 2", "log": "Foi coroado.", "aliases": ["O Exilado", "o exilado"],
         "related": [{"name": "Fortaleza de Ébano", "category": "local", "type": "governa"},
                     {"name": "Brina", "category": "nao-existe", "type": "inventado"}]},
        {"category": "lore", "name": "Profecia", "summary": "Três luas.", "aliases": "Lua Tripla, Profecia Antiga",
         "related": [{"name": "Aldric", "category": "personagem", "type": "ligado"},
                     {"name": "Aldric", "category": "personagem", "type": "ligado"}]},
        {"category": "dragao", "name": "Inválido"},
        {"name": "Sem categoria"},
        "não é objeto",
    ]
    assert dados.import_items(data, itens) == (1, 1, 3)

    aldric = data["entries"][0]
    assert aldric["summary"] == "Agora rei."                      # resumo substituído
    assert aldric["tags"] == ["nobre", "rei"]                      # tags unidas sem duplicar
    assert aldric["log"][-1] == {"session": "Sessão 2", "text": "Foi coroado."}
    assert aldric["aliases"] == ["O Exilado"]                      # aliases sem duplicar
    assert aldric["related"][0] == {"name": "Fortaleza de Ébano", "category": "local", "type": "governa"}
    assert aldric["related"][1] == {"name": "Brina", "category": "personagem", "type": "ligado"}
    assert len(aldric["related"]) == 2                              # "ligado" virou "governa"
    assert "updatedAt" in aldric

    profecia = data["entries"][-1]
    assert profecia["aliases"] == ["Lua Tripla", "Profecia Antiga"]
    assert profecia["related"] == [{"name": "Aldric", "category": "personagem", "type": "ligado"}]
    assert profecia["log"] == [] and profecia["id"] and profecia["createdAt"]

    assert dados.import_summary(1, 1, 3) == "1 criada(s), 1 atualizada(s), 3 ignorada(s) por dados incompletos."
    assert dados.import_summary(2, 0, 0) == "2 criada(s), 0 atualizada(s)."


def test_importacao_sem_resumo_nao_apaga_o_existente():
    data = json.loads(json.dumps(JSON_ANTIGO))
    dados.import_items(data, [{"category": "personagem", "name": "Aldric", "summary": ""}])
    assert data["entries"][0]["summary"] == "Cavaleiro exilado."


def test_importacao_aceita_tipo_natural():
    data = json.loads(json.dumps(JSON_ANTIGO))
    dados.import_items(data, [{"category": "personagem", "name": "Aldric",
                               "related": [{"name": "Fortaleza de Ébano", "category": "local", "type": "natural"}]}])
    assert data["entries"][0]["related"] == [{"name": "Fortaleza de Ébano", "category": "local", "type": "natural"}]


def test_nome_padrao_antigo_aparece_como_o_codice():
    """Dados antigos guardam "Códice da Campanha": a interface mostra "O Códice" e o dado fica."""
    from codice.modelo import titulo_visivel
    data = {"title": "Códice da Campanha", "entries": []}
    assert titulo_visivel(data) == "O Códice"
    assert data["title"] == "Códice da Campanha"
    assert titulo_visivel({}) == titulo_visivel({"title": " "}) == "O Códice"
    assert titulo_visivel({"title": "Crônicas de Valdoria"}) == "Crônicas de Valdoria"
