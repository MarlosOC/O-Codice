# Códice da Campanha

App de desktop (Windows) para registrar o mundo de uma campanha de RPG: personagens, locais,
eventos, facções, itens e lore, com laços entre eles e uma "Teia do Destino" 3D.
Distribuído como um único .exe (PyInstaller, `--onefile --noconsole`).

## Histórico
A interface foi migrada de Tkinter para Qt (PySide6) na branch `migracao-qt`. O app Tkinter
fica em `legacy/codice.py`, só como referência de comportamento: `tests/test_paridade_legado.py`
compara a lógica nova com a dele.

Especificações de referência (escritas para Tkinter; vale a intenção):
- `docs/especificacao-estetica.md` — couro + pergaminho, fontes Cinzel / IM Fell English, textos temáticos.
- `docs/especificacao-conexoes.md` — tipos de relação, laços nos dois lados, laços sugeridos.

## Ambiente
- Python 3.12 num venv local: `.venv` (o moderngl não tem wheel para 3.14 no Windows).
  Criar: `py -3.12 -m venv .venv` e `.venv\Scripts\python -m pip install -r requirements-dev.txt`.
- `requirements.txt`: só o que vai no .exe (PySide6-Essentials, PySide6-Addons/QtWebEngine, moderngl,
  numpy, PyMuPDF). Node.js: gera a sala 3D (`npm run build:app` em `prototipos/sala-3d`).
  `requirements-dev.txt`: Pillow (gerar texturas), pytest, PyInstaller.
- Rodar: `.venv\Scripts\python main.py`. Testes: `.venv\Scripts\python -m pytest`.

## Arquitetura (pacote `codice/`)
- `modelo.py` — categorias, tipos de relação, grupos e limites das sugestões. Dados puros, editáveis.
- `dados.py` — pasta de dados, carregar/salvar, histórico de versões, busca, importação. Sem Qt.
- `deteccao.py` — laços nos dois sentidos, mesclagem de laços, arestas da Teia, sugestões
  (menções e coocorrência). Sem Qt.
- `eras.py` — eras e capítulos: campos opcionais `era`, `assunto`, `historico` (entrada) e
  `eras`, `era_atual` (raiz), sempre lidos com padrão (Era I, "Primeira Era"); capítulos de um
  assunto em ordem de criação. Sem Qt. Paridade com o JS da sala em `tests/eras.test.mjs`.
- `tema.py` — cores, fontes, QSS central, caminhos de assets e ícones SVG.
- `ui/` — janela principal, barra lateral, Tomo, ficha, diálogos.
- `teia/` — Teia do Destino: física (numpy), câmera, renderização.
- `assets/` — fontes, texturas (geradas por `ferramentas/gerar_texturas.py`), SVGs.
- `main.py` — ponto de entrada. `Abrir Codice (Qt).bat` abre pelo código-fonte, sem console.
- `empacotamento/codice.spec` — receita do PyInstaller (exclusões de Qt/numpy comentadas);
  `build_exe.bat` cria o .venv, roda os testes e gera `dist\CodiceDaCampanha.exe`.
- `codice/autoteste.py` — com `CODICE_AUTOTESTE=<pasta>` (e APPDATA temporário!), o app/.exe
  confere fontes, texturas, ícones e a Teia, grava `autoteste.json` + capturas e fecha sem salvar.
  Opcionais: `CODICE_AUTOTESTE_PDFS=<pasta>` (adiciona e indexa PDFs de exemplo, busca, abre o
  leitor) e `CODICE_AUTOTESTE_ORACULO=1` (embeddings + uma pergunta, se o Ollama responder).
  `CODICE_SEM_OCR=1` faz o app agir como se o Tesseract não estivesse instalado.
- O .exe tem ~179 MB (o Chromium do QtWebEngine responde por ~120; o PyMuPDF por ~20): a janela
  aparece em ~3,6 s e a sala fica pronta em ~7 s. O `.spec` poda as DLLs Qt6 sem uso (`podar_qt`). Se o .exe em `dist\`
  estiver aberto (o usuário usa!), gere em outra pasta (`--distpath dist_novo`) — nunca feche o
  app do usuário.

Regras:
- NUNCA declare sinais Qt como `Signal(dict)` ou `Signal(list)`: o PySide converte o valor
  (dict vira QVariantMap) e quem recebe ganha uma CÓPIA — editar a cópia não muda os dados.
  Use `Signal(object)` ou passe o `id`. A janela principal também resolve a entrada pelo id
  (`JanelaPrincipal._original`) antes de abrir ficha, editar ou excluir.
- Lógica sem interface fica em funções puras (`modelo`, `dados`, `deteccao`, física da Teia),
  sempre com testes em `tests/`.
- Toda cor, fonte e QSS vem de `tema.py`; não espalhe cores literais pelos widgets.
- Caminhos de assets sempre via `tema.resource_path()` (funciona no .exe, via `sys._MEIPASS`).

## Biblioteca (livros em PDF)
- `codice/biblioteca/`: `extracao.py` (colunas, cabeçalhos/rodapés repetidos, títulos por fonte),
  `trechos.py` (por seção ou página, ~2.000–3.000 caracteres, sobreposição ~200), `indice.py`
  (SQLite + FTS5 sem acentos; status por página para retomar), `ocr.py` (OCR do PyMuPDF, que só
  precisa da pasta tessdata do Tesseract), `armazem.py` (cópia, hash, capa), `indexador.py`,
  `backup.py` (.zip com os livros). Lógica pura, testada com PDFs gerados em `tests/pdfs_exemplo.py`.
- PDFs, capas e índice ficam em `%APPDATA%\CodiceDaCampanha\biblioteca\` — NUNCA no .exe, NUNCA
  no histórico de versões. Configurações locais (Tesseract, Ollama) em `config.json` (`codice/config.py`).
- Tudo que demora roda em segundo plano: `ui/tarefas.py` (`rodar()`; os retornos chegam na thread
  da interface por um QObject-ponte — não ligue sinais de threads a lambdas soltas) e
  `ui/fila_indexacao.py` (um livro por vez; ao fechar o app, o livro volta a "pendente").
- Cada thread abre a sua conexão SQLite (`indice.conectar()`); o PyMuPDF também não é seguro entre
  threads: abra um documento por thread.
- Para testar a Biblioteca: SEMPRE PDFs de exemplo gerados pelos testes, nunca os livros do usuário.

## Oráculo (modelo de linguagem local, via Ollama)
- REGRA DE REDE: a única conexão permitida é com o Ollama em localhost. `oraculo/ollama.py`
  recusa qualquer outro host e não usa proxy. Nada de outras chamadas à internet.
- Padrões configuráveis em `config.PADROES` (escolhidos com o usuário: `qwen3.5:9b` para conversa,
  `qwen3-embedding:0.6b` para embeddings, contexto 16384) — nada fixo no código que os usa.
- `oraculo/busca.py`: busca híbrida (FTS5 + embeddings) por RRF, expandida com nome e apelidos.
  `oraculo/vetores.py`: embeddings em float16 no SQLite; trocar o modelo exige reindexar.
  `oraculo/campanha.py`: textos da campanha no índice (sincronizado por hash, em segundo plano
  por `ui/servico_semantico.py`).
- `oraculo/segundo_os_livros.py` (7C) e `oraculo/perguntas.py` (7D): o modelo cita rótulos (T1 /
  C1, L1); o código valida (descarta fonte inexistente, aceita "[T1]"), refina citações por
  embeddings, marca cópia literal e trata JSON inválido sem travar. O aprovado vai para a camada
  `canon` da entrada (nunca sobrescreve resumo nem crônica); laços dos livros esperam em
  `sugestoes_livros` (chave nova, opcional) até serem aprovados em "Laços sugeridos".
- Testes: `tests/ollama_falso.py` é um Ollama simulado (servidor HTTP local, embeddings que
  aproximam sinônimos PT/EN). O `conftest` aponta o Ollama para uma porta fechada por padrão;
  o teste de integração com o Ollama real só roda se ele estiver no ar com o modelo instalado.
- Vale testar com o modelo REAL antes de entregar: ele mostrou problemas que o simulado não mostra
  (citações com colchetes, citações "preguiçosas", nome em inglês errado).
- O Ollama pode ficar em outro disco: a pasta dos modelos vem da variável OLLAMA_MODELS
  (ver INSTALACAO.md, passo 5).

## Teia do Destino
- `teia/gl.py`: QOpenGLWidget + moderngl, OpenGL 3.3 core (o formato é definido em `app.py`
  ANTES do QApplication). Física e projeção na CPU (numpy, `teia/fisica.py` e `teia/camera.py`),
  desenho na GPU (quadriláteros instanciados, mistura aditiva), bloom em meia resolução,
  composição no framebuffer do Qt via `ctx.detect_framebuffer(self.defaultFramebufferObject())`
  a cada quadro. Nomes por cima com QPainter.
- Antes do QPainter, `_liberar_estado_para_qpainter()` desfaz o estado do moderngl
  (VAO/programa/texturas e GL_UNPACK_ALIGNMENT=4 — sem isso o texto sai embaralhado).
- Sem OpenGL 3.3, `teia/aba.py` usa `teia/teia2d.py` (QPainter) com um aviso discreto; o mesmo
  acontece se o OpenGL falhar depois de aberto (sinal `falhou`). As duas compartilham
  `teia/interacao.py`.
- Variáveis úteis: `CODICE_TEIA_2D=1` força a Teia 2D; `CODICE_FPS=1` mostra o tempo por quadro.
- `QWidget.grab()` da janela não mostra os nomes da Teia OpenGL; para conferir, use
  `grabFramebuffer()` do widget ou uma captura real da tela.

## Scriptorium (aba da sala 3D; plano em `docs/plano-sala-no-app.md`)
- A sala 3D (biblioteca + Observatório) é o build de `prototipos/sala-3d` (`npm run build:app` →
  `assets/sala/`, fora do git), aberto num QWebEngineView (`codice/sala/`): `web.py` (regras puras:
  arquivo de cada endereço `codice://sala/...`, tipos, trancas de rede), `motor.py` (esquema,
  perfil em `%APPDATA%\CodiceDaCampanha\sala\`, página que só navega na sala), `ponte.py`
  (QWebChannel; tudo em texto JSON), `aba.py`. Do lado da página: `src/app.js` (`?app`).
- `motor.preparar_antes_do_qapp()` roda ANTES do QApplication (esquema, AA_ShareOpenGLContexts e o
  Qt Quick em OpenGL — sem isso, com a Teia em QOpenGLWidget na mesma janela, a página fica com
  innerWidth 0 e a tela preta).
- REDE: além do interceptador (que NÃO vê navegações nem pedidos http da página), o Chromium roda
  com DNS desligado (`--host-resolver-rules`) e proxy numa porta fechada; `tests/test_sala.py`
  prova com uma porta local que escuta (e um controle sem trancas).
- Nos testes, `CODICE_SEM_SALA=1` (conftest) desliga o Scriptorium; `test_sala.py` liga num
  subprocesso. `CODICE_SALA_QUERY` acrescenta parâmetros à página (ex.: `observatorio&gpu`).
- Medir: `ferramentas/medir_scriptorium.py` (no app, sem vsync) contra
  `medir-fps-observatorio.mjs --tamanho 1600x900 --dpr 1 --cenas biblioteca,500` (Chrome);
  `ferramentas/medir_abertura.py <exe>` (tempo até a janela, com a extração do arquivo único).
- DADOS: a página lê o códice pela ponte ao abrir (`Ponte.lerDados`, o JSON de
  `codice_dados.json`) e recebe o novo a cada `Codice.mudou` (`dadosMudaram`, salvamentos seguidos
  viram um envio só). `src/dados-usuario.js` divide em eras (mesmas regras de `eras.py`). A sala
  troca as eras NO LUGAR (todos os módulos guardam a mesma lista): os volumes que continuam
  recebem o texto novo no próprio objeto; se um volume surge ou some, as malhas são refeitas;
  com um livro aberto, a estante espera ele fechar. A constelação se refaz com as estrelas onde
  estavam. Por enquanto a sala SÓ LÊ no app (`somenteLeitura`): escrever e decidir laços chegam
  na fase 3. Fora do app (protótipo solto) continuam o exemplo e `?dados=usuario`.
- Dados de exemplo no formato do app: `ferramentas/exemplo_da_sala.py <APPDATA temporário>
  [eras|uma-era]` (recusa pasta fora da pasta temporária); as ferramentas de medida e de
  captura o usam.
- Capturas: `ferramentas/capturas_scriptorium.py --modo eras|uma-era`. `QWidget.grab()` da
  janela mostra a sala; NUNCA capture a tela (pega o que estiver por cima, inclusive o que o
  usuário estiver fazendo).

## Mapa (aba "Mapa")
- `codice/mapa/`: `blocos.py` (a imagem é lida UMA vez na importação e cortada em blocos JPEG de
  512 px, numa pirâmide de níveis; a vista só lê os blocos visíveis, em segundo plano),
  `rascunho.py` (geometria pura do traço "à mão": retas que tremem e envergam, espessura variável,
  segunda passada, símbolos), `anotacoes.py` (formato, gravação, desfazer), `pintura.py` (QPainter;
  texto com letras levemente tortas), `vista.py` (zoom, ferramentas), `aba.py` (barra e importação).
- Imagem em blocos e marcações em `%APPDATA%\CodiceDaCampanha\mapa\` (`mapa.json`, `blocos/`,
  `anotacoes.json` + `anotacoes.anterior.json`) — fora de `codice_dados.json`, do histórico de
  versões e do .exe. Coordenadas, espessuras e tamanhos das marcações em px do mapa (nível 0).
- Uma marcação nunca é alterada no lugar: troca-se o dict (o cache de desenho é por identidade).
- O mapa do usuário tem 18607 x 10517 px (375 MB em PNG): a importação leva ~11 s. O .exe precisa
  do plugin `qjpeg` (liberado em `empacotamento/codice.spec`).

## Regras que não podem ser quebradas
- Dados em `%APPDATA%\CodiceDaCampanha\codice_dados.json`, versões em `versoes/` (até 30).
  Todo salvamento passa por `dados.save_data`, que guarda o estado anterior como versão.
- Formato do JSON: só adições OPCIONAIS, com valor padrão. Um JSON antigo (sem `type`,
  `aliases`, `dismissed_suggestions`, `pj`…) tem que abrir sem conversão.
- O esquema de importação só ganha campos opcionais. A busca (`dados.entry_matches`) não muda,
  exceto por pedido explícito.
- Laços sugeridos nunca são criados sozinhos: sempre aprovados pelo usuário.

## Testes — NUNCA com os dados reais
- Testes e execuções manuais SEMPRE com `APPDATA` apontando para uma pasta temporária, com
  dados de exemplo criados para o teste. O `tests/conftest.py` faz isso automaticamente
  (fixture autouse); scripts de teste da interface devem definir `APPDATA` ANTES de importar
  `codice`.
- `tests/test_ui.py` exercita os fluxos da interface sem abrir janela (`QT_QPA_PLATFORM=offscreen`).
  Widgets removidos com `deleteLater` só somem depois de processar os eventos pendentes.
- Para conferir o visual, capture as telas com `QWidget.grab()` num script que define `APPDATA`
  numa pasta temporária, cria dados de exemplo e abre cada janela.
- Ao fim de cada etapa: rodar `pytest`, conferir as telas mexidas e fazer commit.
- As texturas são geradas por `ferramentas/gerar_texturas.py` (determinístico) e versionadas em
  `assets/texturas/`; para mudar uma textura, mude o script e rode de novo.

## Convenções
- Textos da interface em português do Brasil. Títulos temáticos ("Tomo", "Teia do Destino",
  "Nova Inscrição"…); botões e mensagens continuam diretos.
- Decisões criativas ou funcionais não especificadas: perguntar ao usuário antes.
