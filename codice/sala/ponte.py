"""A ponte entre a página da sala e o app (QWebChannel).

Tudo viaja como texto JSON: assim o PySide não converte nada pelo caminho (um dict viraria
QVariantMap, e quem recebe ganharia uma cópia; ver CLAUDE.md). Os sinais usam `str` ou `object`.

Os slots que mudam os dados respondem {"ok": true, ...} ou {"ok": false, "erro": "..."}; a
mudança em si passa por codice/acoes.py (validação) e Codice.salvar (dados.save_data, com a
versão anterior no histórico). A página recebe os dados novos por `dadosMudaram`.
"""

import datetime
import json
import os

from PySide6.QtCore import QFile, QIODevice, QObject, QTimer, Signal, Slot

from .. import acoes, config, dados, eras
from ..modelo import titulo_visivel


def _ler(texto):
    try:
        v = json.loads(texto) if texto else {}
    except (TypeError, ValueError):
        return {}
    return v if isinstance(v, dict) else {}


def _json(valor):
    return json.dumps(valor, ensure_ascii=False)


def _ok(**extra):
    return _json({"ok": True, **extra})


def _erro(msg):
    return _json({"ok": False, "erro": str(msg)})


class Ponte(QObject):
    """Registrada no canal como "ponte". A página chama os slots; o app ouve os sinais.

    codice: o estado compartilhado (ui/estado.Codice); fila: a fila de indexação dos PDFs;
    janela: quem abre o mapa, os seletores de arquivo e a tela cheia (sala/janela.py). Sem
    eles (testes, protótipo), os slots respondem com um erro legível."""

    # do app para a página (todos em texto JSON)
    dadosMudaram = Signal(str)      # noqa: N815  os dados do códice (codice_dados.json)
    acervoMudou = Signal(str)       # noqa: N815  a lista de livros do Acervo
    livrosExaminados = Signal(str)  # noqa: N815  PDFs escolhidos, prontos para confirmar
    buscaNoLivro = Signal(str)      # noqa: N815  ocorrências de um termo num livro
    tarefa = Signal(str)            # andamento de algo demorado (backup com os livros, cópia)
    mapaFechou = Signal()           # noqa: N815  o mapa da mesa fechou: a câmera volta
    abrirBusca = Signal()           # noqa: N815  Ctrl+K com o mapa aberto: a sala abre a busca

    pronta = Signal(object)      # {"webgl2", "gpu", "quadros"...}: a sala desenhou os primeiros quadros
    sem_webgl = Signal(str)      # a página não conseguiu um contexto WebGL 2
    medida = Signal(object)      # resultado de uma medição de quadros (medirQuadros)
    erro = Signal(str)           # erro de JavaScript não tratado

    def __init__(self, parent=None, dados=None, codice=None, fila=None, janela=None):
        """dados: função que devolve o dicionário do códice (sem `codice`, só leitura)."""
        super().__init__(parent)
        self.codice = codice
        self._dados = dados or ((lambda: codice.data) if codice is not None else None)
        self.fila = fila
        self.janela = janela
        self.leituras = 0         # quantas vezes a página leu os dados (testes)
        self.envios = 0           # quantas vezes o app mandou dados novos
        self.info = {}
        self.ultima_medida = None
        self.erros = []
        self._paginas = None      # acervo.Paginas, criado no primeiro uso
        self._busca = None        # busca em andamento num livro (Tarefa)
        self._exames = {}         # PDFs examinados, esperando a confirmação (hash -> exame)
        self._con = None
        self._acervo_timer = QTimer(self)
        self._acervo_timer.setSingleShot(True)
        self._acervo_timer.setInterval(250)   # o progresso da indexação chega muitas vezes
        self._acervo_timer.timeout.connect(self.enviar_acervo)
        if fila is not None:
            # (a fila emite na thread da interface; QTimer.start(int) não pode receber os argumentos)
            fila.mudou.connect(lambda *_: self._acervo_timer.start())
            fila.progresso.connect(lambda *_: self._acervo_timer.start())
            fila.erro.connect(lambda *_: self._acervo_timer.start())

    # ------------------------------------------------------------------ dados do códice
    @Slot(result=str)
    def lerDados(self):
        """A página pede os dados ao abrir (o texto JSON, ou "null")."""
        self.leituras += 1
        return texto_dos_dados(self._dados() if self._dados else None)

    def enviar_dados(self):
        """Avisa a página de que os dados mudaram (ela refaz a estante e a constelação)."""
        self.envios += 1
        self.dadosMudaram.emit(texto_dos_dados(self._dados() if self._dados else None))

    def _mudar(self, funcao):
        """Roda funcao(data) e salva; devolve a resposta JSON."""
        if self.codice is None:
            return _erro("A sala está sem os dados do app.")
        try:
            r = funcao(self.codice.data)
        except acoes.AcaoInvalida as e:
            return _erro(e)
        if not self.codice.salvar():
            return _erro("Não consegui salvar os dados. Veja se a pasta dos dados está acessível.")
        return _ok(**(r if isinstance(r, dict) else {}))

    @Slot(str, result=str)
    def salvarCapitulos(self, texto):
        """{"itens": [{"era", "entrada"}]}: capítulos escritos ou corrigidos num livro."""
        itens = _ler(texto).get("itens")
        return self._mudar(lambda d: acoes.aplicar_capitulos(d, itens))

    @Slot(str, result=str)
    def salvarFolha(self, texto):
        """{"id", "campos": {...}}: a folha de um capítulo."""
        p = _ler(texto)
        return self._mudar(lambda d: acoes.atualizar_folha(d, p.get("id"), p.get("campos")) and None)

    @Slot(str, result=str)
    def excluirEntrada(self, entrada_id):
        return self._mudar(lambda d: acoes.excluir_entrada(d, entrada_id) and None)

    @Slot(str, result=str)
    def decidirLaco(self, texto):
        """{"chave": [...], "aprovar": {a, name, category, type} | null}."""
        p = _ler(texto)
        return self._mudar(lambda d: acoes.decidir_laco(d, p.get("chave"), p.get("aprovar")))

    @Slot(str, result=str)
    def importarSessao(self, texto):
        return self._mudar(lambda d: {"resumo": acoes.importar_sessao(d, texto)})

    # ------------------------------------------------------------------ configurações
    @Slot(result=str)
    def lerConfiguracoes(self):
        from ..biblioteca import ocr
        d = self._dados() if self._dados else {}
        d = d if isinstance(d, dict) else {}
        pasta = config.obter("tesseract_dir") or ""
        e = ocr.estado_ocr(pasta or None)
        return _json({
            "titulo": titulo_visivel(d),
            "eras": eras.eras_de(d), "eraAtual": eras.era_atual(d),
            "ocr": {"pasta": pasta, "mensagem": e["mensagem"], "disponivel": bool(e["disponivel"])},
            "telaCheia": bool(self.janela is not None and self.janela.isFullScreen()),
        })

    @Slot(str, result=str)
    def definirTitulo(self, titulo):
        r = self._mudar(lambda d: acoes.definir_titulo(d, titulo))
        if self.janela is not None and self.codice is not None:
            self.janela.setWindowTitle(self.codice.titulo)
        return r

    @Slot(str, result=str)
    def definirEras(self, texto):
        """{"nomes": {número: nome}, "atual": n}."""
        p = _ler(texto)
        return self._mudar(lambda d: acoes.definir_eras(d, p.get("nomes"), p.get("atual")))

    @Slot(str, result=str)
    def novaEra(self, nome):
        return self._mudar(lambda d: {"numero": acoes.nova_era(d, nome)})

    @Slot(str, result=str)
    def definirPastaOcr(self, pasta):
        config.definir("tesseract_dir", (pasta or "").strip() or None)
        self._acervo_timer.start()
        return self.lerConfiguracoes()

    @Slot(result=str)
    def escolherPastaOcr(self):
        """Seletor de pasta do Windows; devolve as configurações (com a pasta nova, se houve)."""
        if self.janela is None:
            return _erro("Só no app.")
        from PySide6.QtWidgets import QFileDialog
        atual = config.obter("tesseract_dir") or r"C:\Program Files"
        pasta = QFileDialog.getExistingDirectory(self.janela, "Pasta do Tesseract", atual)
        if pasta:
            return self.definirPastaOcr(pasta)
        return self.lerConfiguracoes()

    # ------------------------------------------------------------------ baú
    @Slot(result=str)
    def versoes(self):
        lista = []
        for caminho, dt in dados.list_versions():
            lista.append({"arquivo": os.path.basename(caminho), "quando": dt.strftime("%d/%m/%Y às %H:%M:%S"),
                          "entradas": dados.version_entry_count(caminho)})
        return _json({"maximo": dados.MAX_VERSIONS, "versoes": lista})

    @Slot(str, result=str)
    def restaurarVersao(self, arquivo):
        """arquivo: o nome (versao_....json) de uma das versões guardadas."""
        caminhos = {os.path.basename(c): c for c, _ in dados.list_versions()}
        if arquivo not in caminhos:
            return _erro("Esta versão não existe mais.")
        if self.codice is None:
            return _erro("A sala está sem os dados do app.")
        try:
            restaurado = dados.restore_version(caminhos[arquivo])
        except Exception as e:  # noqa: BLE001  (arquivo ilegível: a mensagem vai para o usuário)
            return _erro(f"Não consegui restaurar essa versão: {e}")
        if not self.codice.substituir(restaurado):
            return _erro("Não consegui salvar os dados restaurados.")
        if self.janela is not None:
            self.janela.setWindowTitle(self.codice.titulo)
        return _ok()

    @Slot(str, result=str)
    def exportarBackup(self, texto):
        """{"livros": bool}: pergunta onde salvar (seletor do Windows) e exporta. Com os livros,
        o .zip é feito em segundo plano; o andamento chega pelo sinal `tarefa`."""
        if self.janela is None or self.codice is None:
            return _erro("Só no app.")
        from PySide6.QtWidgets import QFileDialog
        com_livros = bool(_ler(texto).get("livros"))
        hoje = datetime.date.today().isoformat()
        if com_livros:
            caminho, _ = QFileDialog.getSaveFileName(self.janela, "Exportar backup", f"codice_backup_{hoje}.zip", "ZIP (*.zip)")
        else:
            caminho, _ = QFileDialog.getSaveFileName(self.janela, "Exportar backup", f"codice_backup_{hoje}.json", "JSON (*.json)")
        if not caminho:
            return _json({"ok": False, "cancelado": True})
        return self.exportar_para(caminho, com_livros)

    def exportar_para(self, caminho, com_livros):
        if not com_livros:
            try:
                dados.export_backup(self.codice.data, caminho)
            except Exception as e:  # noqa: BLE001
                return _erro(f"Não consegui salvar o backup: {e}")
            return _ok(caminho=caminho)
        from ..biblioteca.backup import exportar_zip
        from ..ui.tarefas import rodar
        copia = json.loads(json.dumps(self.codice.data))
        avisar = lambda **v: self.tarefa.emit(_json({"tipo": "backup", **v}))   # noqa: E731
        rodar(lambda cancelar, progresso: exportar_zip(copia, caminho, cancelar, progresso),
              ao_progresso=lambda a, t: avisar(estado="andamento", atual=a, total=t),
              ao_concluir=lambda n: avisar(estado="pronto", caminho=caminho, livros=n),
              ao_falhar=lambda msg: avisar(estado="erro", erro=f"Não consegui salvar o backup: {msg}"))
        return _ok(caminho=caminho, emAndamento=True)

    @Slot(result=str)
    def abrirPastaDados(self):
        try:
            os.startfile(dados.data_dir())  # Windows
        except Exception:  # noqa: BLE001
            return _erro(f"Seus dados estão em: {dados.data_file()}")
        return _ok()

    # ------------------------------------------------------------------ Acervo (PDFs)
    def _conexao(self):
        from ..biblioteca import indice
        if self._con is None:
            self._con = indice.conectar()
        return self._con

    def paginas(self):
        if self._paginas is None:
            from .acervo import Paginas
            self._paginas = Paginas()
        return self._paginas

    def _lista_do_acervo(self):
        from ..biblioteca import ocr
        from .acervo import livros_para_a_sala
        e = ocr.estado_ocr(config.obter("tesseract_dir"))
        livros = livros_para_a_sala(self._conexao(), self.fila) if self.fila is not None else []
        return {"livros": livros, "ocr": {"mensagem": e["mensagem"], "disponivel": bool(e["disponivel"])}}

    @Slot(result=str)
    def livrosDoAcervo(self):
        return _json(self._lista_do_acervo())

    def enviar_acervo(self, *_):
        self.acervoMudou.emit(_json(self._lista_do_acervo()))

    @Slot(result=str)
    def adicionarLivros(self):
        """Seletor de PDFs do Windows; o exame (capa, título, sigla, idioma) roda em segundo plano
        e chega pelo sinal `livrosExaminados`."""
        if self.janela is None or self.fila is None:
            return _erro("Só no app.")
        from PySide6.QtWidgets import QFileDialog
        caminhos, _ = QFileDialog.getOpenFileNames(self.janela, "Adicionar livros", "", "PDF (*.pdf)")
        if not caminhos:
            return _json({"ok": False, "cancelado": True})
        self.examinar(caminhos)
        return _ok(quantos=len(caminhos))

    def examinar(self, caminhos):
        import base64

        from ..biblioteca import armazem, indice
        from ..ui.tarefas import rodar
        livros = indice.livros(self._conexao())
        siglas = {lv["sigla"] for lv in livros}
        existentes = {lv["id"] for lv in livros}
        self._exames = {}

        def trabalho(cancelar, progresso):
            exames, avisos, vistos = [], [], set()
            for i, c in enumerate(caminhos):
                if cancelar():
                    return None
                progresso(i, os.path.basename(c))
                try:
                    ex = armazem.examinar_pdf(c, siglas)
                except Exception as e:  # noqa: BLE001
                    avisos.append(f"{os.path.basename(c)}: não consegui abrir ({e}).")
                    continue
                if ex["hash"] in existentes or ex["hash"] in vistos:
                    avisos.append(f"{os.path.basename(c)}: este livro já está no Acervo.")
                    continue
                vistos.add(ex["hash"])
                siglas.add(ex["sigla"])
                exames.append(ex)
            return exames, avisos

        def pronto(r):
            if r is None:
                return
            exames, avisos = r
            self._exames = {ex["hash"]: ex for ex in exames}
            self.livrosExaminados.emit(_json({
                "avisos": avisos,
                "livros": [{"hash": ex["hash"], "arquivo": os.path.basename(ex["origem"]), "titulo": ex["titulo"],
                            "sigla": ex["sigla"], "idioma": ex["idioma"], "paginas": ex["paginas"],
                            "capa": "data:image/png;base64," + base64.b64encode(ex["capa_png"]).decode()}
                           for ex in exames]}))

        avisar = lambda **v: self.tarefa.emit(_json({"tipo": "exame", **v}))   # noqa: E731
        return rodar(trabalho, ao_progresso=lambda i, nome: avisar(estado="andamento", atual=i, total=len(caminhos), nome=nome),
                     ao_concluir=pronto,
                     ao_falhar=lambda msg: avisar(estado="erro", erro=msg))

    @Slot(result=str)
    def idiomas(self):
        from ..biblioteca.idioma import IDIOMAS
        return _json([{"chave": k, "nome": v} for k, v in IDIOMAS.items()])

    @Slot(str, result=str)
    def registrarLivros(self, texto):
        """{"livros": [{"hash", "titulo", "sigla", "idioma"}]}: copia os PDFs examinados para o
        Acervo (em segundo plano) e põe todos na fila de indexação."""
        import re

        from ..biblioteca import armazem, indice
        from ..ui.tarefas import rodar
        if self.fila is None:
            return _erro("Só no app.")
        escolhas = []
        for item in _ler(texto).get("livros") or []:
            ex = self._exames.get(item.get("hash")) if isinstance(item, dict) else None
            if ex is None:
                continue
            titulo = " ".join(str(item.get("titulo") or "").split()) or ex["titulo"]
            sigla = re.sub(r"\s+", "", str(item.get("sigla") or "")).upper() or ex["sigla"]
            idioma = item.get("idioma") if isinstance(item.get("idioma"), str) else ex["idioma"]
            escolhas.append((ex, titulo, sigla, idioma))
        if not escolhas:
            return _erro("Nenhum livro para adicionar.")
        self._exames = {}

        def trabalho(cancelar, progresso):
            con = indice.conectar()
            novos = []
            try:
                for i, (ex, titulo, sigla, idioma) in enumerate(escolhas):
                    if cancelar():
                        break
                    progresso(i, titulo)
                    lid = armazem.adicionar(con, ex, titulo, sigla, idioma)
                    if lid:
                        novos.append(lid)
            finally:
                con.close()
            return novos

        def pronto(novos):
            for lid in novos:
                self.fila.enfileirar(lid)
            self.tarefa.emit(_json({"tipo": "copia", "estado": "pronto", "livros": len(novos)}))
            self.enviar_acervo()

        avisar = lambda **v: self.tarefa.emit(_json({"tipo": "copia", **v}))   # noqa: E731
        rodar(trabalho, ao_progresso=lambda i, t: avisar(estado="andamento", atual=i, total=len(escolhas), nome=t),
              ao_concluir=pronto, ao_falhar=lambda msg: avisar(estado="erro", erro=msg))
        return _ok(quantos=len(escolhas))

    @Slot(str, result=str)
    def acaoLivro(self, texto):
        """{"id", "acao": "pausar" | "continuar" | "reindexar"}."""
        from ..biblioteca import indice
        p = _ler(texto)
        lid, acao = p.get("id"), p.get("acao")
        if self.fila is None or not indice.livro(self._conexao(), lid):
            return _erro("Este livro não está mais no Acervo.")
        if acao == "pausar":
            self.fila.cancelar(lid)
        elif acao == "continuar":
            self.fila.enfileirar(lid)
        elif acao == "reindexar":
            indice.zerar_indexacao(self._conexao(), lid)
            self.fila.enfileirar(lid)
        else:
            return _erro("Ação desconhecida.")
        self.enviar_acervo()
        return _ok()

    @Slot(str, result=str)
    def removerLivro(self, livro_id):
        """Tira o livro do Acervo (a cópia do PDF e o índice; o arquivo original fica)."""
        from ..biblioteca import indice
        if self.fila is None or not indice.livro(self._conexao(), livro_id):
            return _erro("Este livro não está mais no Acervo.")
        self.fila.cancelar(livro_id)
        self._remover_quando_parar(livro_id)
        return _ok()

    def _remover_quando_parar(self, livro_id):
        from ..biblioteca import armazem
        if self.fila.indexando(livro_id):   # espera a indexação parar antes de apagar
            QTimer.singleShot(300, lambda: self._remover_quando_parar(livro_id))
            return
        self.paginas().fechar(livro_id)
        armazem.remover(self._conexao(), livro_id)
        self.enviar_acervo()

    @Slot(str, result=str)
    def buscarNosLivros(self, termo):
        """Trechos de todos os livros indexados (FTS5), para a busca (Ctrl+K)."""
        from ..biblioteca import indice
        termo = (termo or "").strip()
        if len(termo) < 2:
            return _json([])
        try:
            achados = indice.buscar(self._conexao(), termo, limite=12)
        except Exception:  # noqa: BLE001  (consulta que o FTS5 não entende: nada achado)
            return _json([])
        livros = {lv["id"]: lv for lv in indice.livros(self._conexao())}
        saida = []
        for a in achados:
            lv = livros.get(a["livro_id"])
            if lv:
                saida.append({"livro": lv["id"], "sigla": lv["sigla"], "titulo": lv["titulo"],
                              "pagina": a["pag_ini"], "ate": a["pag_fim"], "secao": a["caminho"],
                              "destaque": a["destaque"]})
        return _json(saida)

    @Slot(str, result=str)
    def paginaDoLivro(self, texto):
        """{"id", "pagina", "texto"?, "ate"?}: tamanho da página (pontos) e, com texto, onde
        ele está (procurado da página até "ate", para trechos que cruzam páginas)."""
        p = _ler(texto)
        lid, n = p.get("id"), p.get("pagina")
        if not isinstance(n, int):
            return _erro("Página inválida.")
        destaques = []
        if p.get("texto"):
            ate = p.get("ate") if isinstance(p.get("ate"), int) and p.get("ate") > n else n
            for k in range(n, ate + 1):
                destaques = self.paginas().achar(lid, k, p["texto"])
                if destaques:
                    n = k
                    break
        tam = self.paginas().tamanho(lid, n)
        if tam is None:
            return _erro("Esta página não existe.")
        return _ok(pagina=n, tamanho=tam, destaques=destaques)

    @Slot(str, result=str)
    def buscarNoLivro(self, texto):
        """{"id", "termo"}: todas as ocorrências, em segundo plano (sinal `buscaNoLivro`)."""
        from ..biblioteca import armazem, indice
        from ..ui.tarefas import rodar
        from .acervo import buscar_no_livro
        p = _ler(texto)
        if self._busca is not None:
            self._busca.cancelar()
            self._busca = None
        lv = indice.livro(self._conexao(), p.get("id"))
        termo = (p.get("termo") or "").strip()
        if not lv or not termo:
            return _erro("Nada a buscar.")
        caminho = armazem.caminho_pdf(lv)
        lid = lv["id"]

        def pronto(r):
            if r is not None:
                self.buscaNoLivro.emit(_json({"id": lid, "termo": termo, "achados": r}))

        self._busca = rodar(lambda c, pr: buscar_no_livro(caminho, termo, c, pr),
                            ao_progresso=lambda a, t: self.buscaNoLivro.emit(_json({"id": lid, "termo": termo,
                                                                                     "andamento": [a, t]})),
                            ao_concluir=pronto)
        return _ok()

    # ------------------------------------------------------------------ janela
    @Slot()
    def abrirMapa(self):
        if self.janela is not None:
            self.janela.abrir_mapa()

    @Slot()
    def alternarTelaCheia(self):
        if self.janela is not None:
            self.janela.alternar_tela_cheia()

    @Slot()
    def sair(self):
        if self.janela is not None:
            QTimer.singleShot(0, self.janela.close)

    # ------------------------------------------------------------------ avisos da página
    @Slot(str)
    def avisarPronta(self, texto):
        self.info = _ler(texto)
        self.pronta.emit(self.info)

    @Slot(str)
    def avisarSemWebgl(self, motivo):
        self.sem_webgl.emit(motivo or "")

    @Slot(str)
    def informarMedida(self, texto):
        self.ultima_medida = _ler(texto)
        self.medida.emit(self.ultima_medida)

    @Slot(str)
    def informarErro(self, texto):
        self.erros.append(texto)
        print("Sala (JS):", texto)
        self.erro.emit(texto)

    def encerrar(self):
        self._acervo_timer.stop()
        if self._busca is not None:
            self._busca.cancelar()
        if self._paginas is not None:
            self._paginas.fechar()
        if self._con is not None:
            self._con.close()
            self._con = None


def texto_dos_dados(data):
    """Os dados como a página os recebe: o mesmo JSON de codice_dados.json."""
    if not isinstance(data, dict):
        return "null"
    return json.dumps(data, ensure_ascii=False)


def script_do_canal():
    """O qwebchannel.js que vem com o Qt (recurso :/qtwebchannel/qwebchannel.js)."""
    import PySide6.QtWebChannel  # noqa: F401  (registra o recurso)
    f = QFile(":/qtwebchannel/qwebchannel.js")
    if not f.open(QIODevice.OpenModeFlag.ReadOnly):
        raise RuntimeError("qwebchannel.js não encontrado nos recursos do Qt")
    try:
        return bytes(f.readAll()).decode("utf-8")
    finally:
        f.close()
