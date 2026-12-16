# O Códice

App de desktop (Windows) para registrar o mundo de uma campanha de RPG: personagens, locais,
eventos, facções, itens e lore, com laços entre eles e uma "Teia do Destino" 3D. A interface é
uma sala 3D (a biblioteca e o Observatório), num QtWebEngine.
Distribuído como um único .exe (PyInstaller, `--onefile --noconsole`).

## Histórico
A interface foi migrada de Tkinter para Qt (PySide6) na branch `migracao-qt`. Em dezembro de 2026
(branch `interface-salas`, plano em `docs/plano-interface-salas.md`) a interface Qt de barra
lateral e abas (Tomo, ficha, editor, Teia em OpenGL, Biblioteca, Oráculo) foi trocada pelas
salas 3D. O Oráculo está pausado: o código fica em `codice/oraculo/`, fora da interface.

A versão antiga (o app Tkinter, a interface Qt de abas, o .exe antigo) foi aposentada em
13/12/2026 (commit "remove versão legada"). Ela continua no histórico do git e num zip em
`Documentos\Codice-backups\codice-legado-2026-12-13.zip` (no computador do usuário).

Especificações de referência (escritas para Tkinter; vale a intenção):
- `docs/especificacao-estetica.md` — couro + pergaminho, fontes Cinzel / IM Fell English, textos temáticos.
- `docs/especificacao-conexoes.md` — tipos de relação, laços nos dois lados, laços sugeridos.

## Ambiente
- Python 3.12 num venv local: `.venv` (a versão testada).
  Criar: `py -3.12 -m venv .venv` e `.venv\Scripts\python -m pip install -r requirements-dev.txt`.
- `requirements.txt`: só o que vai no .exe (PySide6-Essentials, PySide6-Addons/QtWebEngine,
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
- `acoes.py` — o que a sala pede ao códice (capítulos escritos nos livros, folha do capítulo,
  arrancar, decidir laço, importar, nome, eras), validado e aplicado em `data`. Sem Qt.
- `tema.py` — cores, fontes, QSS central, caminhos de assets e ícones SVG.
- `sala/` — a interface: a janela, a cena (QtWebEngine) e a ponte com a página (ver "A sala").
- `ui/` — o que sobrou da interface Qt e a sala usa: `estado.py` (Codice: os dados e o sinal
  `mudou`), `tarefas.py`, `fila_indexacao.py`, `widgets.py` (o mapa). `servico_semantico.py`
  fica parado com o Oráculo.
- `assets/` — fontes, texturas (geradas por `ferramentas/gerar_texturas.py`), SVGs.
- `main.py` — ponto de entrada (abre a sala). `Abrir Codice (Qt).bat` abre pelo código-fonte, sem console.
- `empacotamento/codice.spec` — receita do PyInstaller (exclusões de Qt/numpy comentadas);
  `build_exe.bat` cria o .venv, roda os testes e gera `dist\O-Codice.exe`.
- `codice/autoteste.py` — com `CODICE_AUTOTESTE=<pasta>` (e APPDATA temporário!), o app/.exe
  confere fontes, texturas, ícones e a sala (dados recebidos, folhas de pausa, baú e Acervo),
  grava `autoteste.json` + capturas e fecha sem salvar. Opcionais: `CODICE_AUTOTESTE_PDFS=<pasta>`
  (adiciona e indexa PDFs de exemplo, busca, abre o leitor da sala), `CODICE_AUTOTESTE_MAPA=<imagem>`
  e `CODICE_AUTOTESTE_ORACULO=1` (embeddings + uma pergunta, se o Ollama responder).
  `CODICE_SEM_OCR=1` faz o app agir como se o Tesseract não estivesse instalado.
- O .exe tem ~179 MB (o Chromium do QtWebEngine responde por ~120; o PyMuPDF por ~20): a janela
  aparece em ~1 s e a sala fica pronta em ~3–5 s. O `.spec` poda as DLLs Qt6 sem uso (`podar_qt`). O .exe do dia a dia
  é `dist\O-Codice.exe` (atalho "O Códice" na Área de Trabalho). O build grava nesse mesmo arquivo:
  para testar, gere em outra pasta (`--distpath`) e troque o do dia a dia só com o pedido do
  usuário. Nunca feche o app do usuário.
- NOME: na interface, sempre "O Códice" (`modelo.titulo_visivel`). Dados antigos guardam o título
  "Códice da Campanha": ele é traduzido ao mostrar, sem mudar o JSON. A pasta de dados continua
  `%APPDATA%\CodiceDaCampanha` e nunca muda de nome.

Regras:
- NUNCA declare sinais Qt como `Signal(dict)` ou `Signal(list)`: o PySide converte o valor
  (dict vira QVariantMap) e quem recebe ganha uma CÓPIA — editar a cópia não muda os dados.
  Use `Signal(object)` ou passe o `id`. A ponte da sala passa tudo como texto JSON e as ações
  acham a entrada pelo id.
- Lógica sem interface fica em funções puras (`modelo`, `dados`, `deteccao`, `acoes`, `eras`),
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
- Mora no Observatório (a porta ciano da biblioteca), em JavaScript: `prototipos/sala-3d/src/`
  (`teia-fisica.js`, `obs-teia.js`, `constelacao.js`). As arestas e os tipos seguem
  `deteccao.graph_edges`; `tests/teia.test.mjs` compara as arestas com o Python. A física é só a
  do JavaScript (a Teia antiga, em Python, foi aposentada).

## A sala (a interface; plano em `docs/plano-interface-salas.md`)
- O app abre direto na biblioteca. A janela (`sala/janela.py`, `JanelaSala`) é só a moldura: a
  barra de título do Windows e a cena (`sala/cena.py`, `CenaDaSala`: o QWebEngineView), sem
  menus nem abas. F11 (atalho da aplicação, vale com o foco na página) põe em tela cheia.
- A sala 3D (biblioteca + Observatório) é o build de `prototipos/sala-3d` (`npm run build:app` →
  `assets/sala/`, fora do git). `codice/sala/`: `web.py` (regras puras: arquivo de cada endereço
  `codice://sala/...`, tipos, trancas de rede, rotas do Acervo), `motor.py` (esquema, perfil em
  `%APPDATA%\CodiceDaCampanha\sala\`, página que só navega na sala; serve as capas e páginas dos
  PDFs, desenhadas pelo PyMuPDF em `codice://sala/_acervo/...`), `ponte.py` (QWebChannel; tudo em
  texto JSON; os slots respondem `{"ok": true, ...}` ou `{"ok": false, "erro"}`), `acervo.py`
  (lista dos livros, páginas, busca num livro). Do lado da página: `src/app.js` (`?app`,
  `chamar(slot, valor)` e `ouvir(sinal, fn)`).
- Onde mora cada função: os livros da estante (escrever e corrigir capítulos; botão "Folha":
  apelidos, tags, laços, sessões, folha de PJ, "Segundo os livros" e "Excluir capítulo"), o
  livro sobre a mesa (Acervo de PDFs e o leitor), o pergaminho da mesa (o mapa, em Qt, por cima
  da cena; Esc ou "Voltar à sala" volta), o baú (backup, versões, pasta dos dados), a porta ciano
  (Observatório e laços sugeridos), Ctrl+K (busca nas inscrições e nos PDFs) e Esc na vista
  inicial (menu de pausa: Continuar, Importar sessão, Configurações — qualidade, tela cheia, nome
  do códice, eras, OCR —, Ajuda, Sair). Módulos: `folio.js` (folhas por cima da cena, pilha de
  camadas: a de cima recebe o Esc), `pausa.js`, `bau.js`, `acervo-pdf.js`, `folha-capitulo.js`.
- VISUAL "Arcano Luminoso" (toda a interface em DOM das duas salas): `src/ui/tema-arcano.css` tem
  TODAS as cores e fontes (variáveis `--arc-*`: vidro escuro com blur, ouro, a runa ciano do hover
  e do foco, cores das categorias; Cinzel nos rótulos, Cormorant Garamond nos nomes e textos,
  Inter nos detalhes, em `public/fonts`, OFL, sem internet). `estilo.css` e `ui/componentes.css`
  só usam as variáveis: nada de cor ou fonte solta. `ui/componentes.js`: filete (o ornamento),
  ItemDeMenu, Botao (normal, principal, ícone, leve, perigo), DialogoDeConfirmacao (`confirmar`,
  Promise; `escrever.perguntar` usa), BarraDoLivro; a EtiquetaDeObjeto (rótulos) e a Busca moram
  em `interface.js`. Sempre `<button>`, foco igual ao hover, aria-label nos botões só de ícone.
  Rótulos de botões diretos (Confirmar alterações, Aprovar, Recusar, Sair, Excluir capítulo).
  Menu de pausa: setas e Enter, Esc volta um nível; a sala fica desfocada (`body.em-pausa`) e o
  quadro cai para 4 por segundo (`main.js`). O `backdrop-filter` funciona no QtWebEngine
  (`ferramentas/capturas_sala.py` fotografa a busca com e sem ele).
- `motor.preparar_antes_do_qapp()` roda ANTES do QApplication (esquema, AA_ShareOpenGLContexts e o
  Qt Quick em OpenGL; veio do tempo em que a Teia em QOpenGLWidget dividia a janela — sem isso, a
  página ficava com innerWidth 0 e a tela preta. Mudar exige testar de novo).
- REDE: além do interceptador (que NÃO vê navegações nem pedidos http da página), o Chromium roda
  com DNS desligado (`--host-resolver-rules`) e proxy numa porta fechada; `tests/test_sala.py`
  prova com uma porta local que escuta (e um controle sem trancas).
- Nos testes, `CODICE_SEM_SALA=1` (conftest) desliga a sala; `test_sala.py` liga num subprocesso.
  `CODICE_SALA_QUERY` acrescenta parâmetros à página (ex.: `observatorio&gpu`). `tests/test_ponte.py`
  testa os slots sem abrir a página.
- ABERTURA (`src/abertura/`, carregada antes de `main.js`): a constelação do emblema
  (`emblema.json`, editável) desenhada num Worker (OffscreenCanvas) enquanto a cena carrega; o
  desfazer começa quando `window.__sala.pronta` e voa até `__sala.pontosDaPoeira()`. Estado em
  `window.__abertura`. Desligada com `?semabertura`, `?t=`, `?observatorio` e no Playwright
  (ali, `?abertura` a liga). Vídeo: `ferramentas/video_abertura.py` (`?abertura=video`, quadro a
  quadro, `QWidget.grab()`). O autoteste espera ela sair e grava os tempos (`abertura`).
- MODELOS: mesa, cadeira, baú, castiçal, adaga, livro do Acervo, pergaminho e tokens são `.glb` (`public/models/`, KTX2 + Meshopt),
  trocados por `src/modelos.js` a partir de `CONFIG.modelos` (escala, `apoio`, `chama`, sombra);
  `mesa.js` ainda cria as peças em código (nome, posição e reserva se o arquivo falhar).
  Converter: `ferramentas/converter-modelos.mjs`, dos originais em `referencias/modelos/originais/`
  (fora do git). Gerar no Tripo gasta créditos do usuário: só com o pedido dele.
- Medir: `ferramentas/medir_sala.py` (no app, sem vsync) contra
  `medir-fps-observatorio.mjs --tamanho 1600x900 --dpr 1 --cenas biblioteca,500` (Chrome);
  `ferramentas/medir_abertura.py <exe>` (tempo até a janela, com a extração do arquivo único).
- DADOS: a página lê o códice pela ponte ao abrir (`Ponte.lerDados`) e recebe o novo a cada
  `Codice.mudou` (`dadosMudaram`, salvamentos seguidos viram um envio só). `src/dados-usuario.js`
  divide em eras (mesmas regras de `eras.py`); a era atual ganha um livro em branco de cada tema.
  A sala troca as eras NO LUGAR (todos os módulos guardam a mesma lista): os volumes que continuam
  recebem o texto novo no próprio objeto (também o livro aberto); se um volume surge ou some, as
  malhas são refeitas quando o livro fechar. A constelação se refaz com as estrelas onde estavam.
  O que a página grava passa por `acoes.py` e `Codice.salvar` (`dados.save_data`, com versão).
  Um campo que a entrada não tinha só entra se ganhou conteúdo (salvar uma folha sem mudar nada
  não muda o JSON). Fora do app (protótipo solto) continuam o exemplo e `?dados=usuario` (só leitura).
- Dados de exemplo no formato do app: `ferramentas/exemplo_da_sala.py <APPDATA temporário>
  [eras|uma-era]` (recusa pasta fora da pasta temporária); as ferramentas de medida e de
  captura o usam.
- Capturas: `ferramentas/capturas_sala.py --modo eras|uma-era`. `QWidget.grab()` da janela mostra
  a sala; NUNCA capture a tela (pega o que estiver por cima, inclusive o que o usuário estiver
  fazendo).

## Mapa (o pergaminho da mesa)
- `codice/mapa/`: `blocos.py` (a imagem é lida UMA vez na importação e cortada em blocos JPEG de
  512 px, numa pirâmide de níveis; a vista só lê os blocos visíveis, em segundo plano),
  `rascunho.py` (geometria pura do traço "à mão": retas que tremem e envergam, espessura variável,
  segunda passada, símbolos), `anotacoes.py` (formato, gravação, desfazer), `pintura.py` (QPainter;
  texto com letras levemente tortas), `vista.py` (zoom, ferramentas), `aba.py` (barra e importação;
  com `ao_voltar`, o botão "← Voltar à sala"). A janela da sala o abre por cima da cena
  (`JanelaSala.abrir_mapa`); Esc sem nada selecionado volta, e Ctrl+K volta e abre a busca.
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
- `tests/test_ponte.py` e `tests/test_acoes.py` exercitam o que a sala grava, sem abrir a página;
  `tests/test_sala.py` abre a sala de verdade num subprocesso. Widgets removidos com
  `deleteLater` só somem depois de processar os eventos pendentes.
- Para conferir o visual, capture as telas com `QWidget.grab()` num script que define `APPDATA`
  numa pasta temporária, cria dados de exemplo e abre cada janela.
- Ao fim de cada etapa: rodar `pytest`, conferir as telas mexidas e fazer commit.
- As texturas são geradas por `ferramentas/gerar_texturas.py` (determinístico) e versionadas em
  `assets/texturas/`; para mudar uma textura, mude o script e rode de novo.

## Convenções
- Textos da interface em português do Brasil. Títulos temáticos ("O Baú", "O Acervo", "Teia do
  Destino"…); botões e mensagens continuam diretos ("Excluir capítulo", "Aprovar").
- Decisões criativas ou funcionais não especificadas: perguntar ao usuário antes.
