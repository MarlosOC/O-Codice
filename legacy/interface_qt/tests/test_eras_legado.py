"""O editor do Tomo (interface antiga) muda a entrada no lugar."""
import copy

from test_dados import JSON_ANTIGO, escrever_dados, ler_dados


def test_editar_no_tomo_preserva_os_campos_novos(appdata_temporario):
    """O editor do Tomo muda a entrada no lugar: era, assunto e histórico continuam lá."""
    import os
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    from codice.app import criar_aplicacao
    criar_aplicacao([])
    data = copy.deepcopy(JSON_ANTIGO)
    data["entries"][0].update(era=2, assunto="a2", historico=[{"em": "x", "antes": "a", "depois": "b"}])
    escrever_dados(data)
    from interface_qt.ui.editor import Editor
    from interface_qt.ui.janela import JanelaPrincipal
    j = JanelaPrincipal()
    try:
        ed = Editor(j, j.codice.entrada("a1"))
        ed.resumo.setPlainText("Cavaleiro exilado, agora de volta.")
        ed._salvar()
        e = next(x for x in ler_dados()["entries"] if x["id"] == "a1")
        assert e["summary"] == "Cavaleiro exilado, agora de volta."
        assert (e["era"], e["assunto"], e["historico"]) == (2, "a2", [{"em": "x", "antes": "a", "depois": "b"}])
    finally:
        j.teia.ativar(False)
        j.deleteLater()
