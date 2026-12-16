# Sala 3D — o que mudou

## O livro do Acervo, o pergaminho e os peões; adaga, sombras e nome (16/12/2026)

- Três modelos novos do Tripo (HD v3.5, 2K, PBR, sem luz pintada): livro do Acervo (38 x 30 cm),
  pergaminho com lacre (32 cm) e peão (4 cm). Saíram os peões, os cubos e o cilindro em código.
- Arrumação (`CONFIG.mesa.objetos`, conferida em `tests/mesa.test.mjs`): o livro foi para a esquerda,
  fora do mapa, girado 10°; o pergaminho, para trás do mapa, junto da parede; a adaga voltou a ficar
  cravada no mapa (3 cm de lâmina, 5° de inclinação), no canto perto da parede.
- Tokens: só enfeite, o clique passa por eles e chega ao mapa. Os lugares das 2 bandeiras e das 2
  pedras com runa estão marcados e ficam vazios até os modelos existirem (`bandeira`, `pedraRuna`).
- A faixa escura no mapa eram as sombras dos três peões antigos à luz da vela: tinham 6,5 cm, a chama
  é baixa e eles estavam quase em fila com ela. Os novos são menores e ficam fora de fila.
- Sombra da vela: a folga (viés) afastava a sombra uns 3 cm da base das peças pequenas, que pareciam
  flutuar. Câmera de sombra a partir de 10 cm (era 3) e viés de -0,0003 (era -0,001).
- Castiçal: o prato não projeta mais sombra à luz da própria vela; no lugar do círculo preto, um
  escurecido suave na madeira, que some quando ele é erguido. Uma tampa invisível dentro do tampo
  segura a luz que passava pelo encaixe da perna da mesa (antes, o prato a escondia).
- O app agora se chama "O Códice" em toda parte, e o arquivo é `O-Codice.exe`.

## Mesa, cadeira, baú, castiçal e adaga de verdade (16/12/2026)

- As cinco peças feitas em código deram lugar a modelos gerados no Tripo Studio (HD v3.5, 2K,
  PBR, sem luz pintada) a partir de `referencias/modelos/*.jpeg`. Ficam em `public/models/`
  (3,4 a 3,8 MB cada, 18,1 MB ao todo) e entram por `CONFIG.modelos`; `null` volta à peça em código.
- `ferramentas/converter-modelos.mjs`: original → texturas KTX2 (cor e ORM em ETC1S, normais em
  UASTC) com a geometria em Meshopt. O transcodificador do Basis vai no build (`public/basis/`).
- Medidas: mesa de 2,37 x 1,03 m com o tampo a 0,78 m; baú de 0,82 x 0,52 m de altura, no vão de
  0,58 m embaixo dela; cadeira de 1,05 m; prato do castiçal de 18 cm; adaga de 38 cm.
- O castiçal saiu de cima do canto do mapa e fica ao lado dele; a adaga, antes cravada no mapa,
  fica cravada no tampo, entre o mapa e a parede.
- Chama: além da luz e do brilho, partículas (línguas de fogo e fagulhas) calculadas no shader.
- Sombras: todas as peças projetam e recebem. À luz da própria vela, só o prato do castiçal faz
  sombra (a cera, colada na chama, taparia tudo). O viés da sombra da vela caiu de -0,003 para
  -0,001: a luz vazava entre o prato e a mesa.
- O metal dos modelos reflete o mesmo ambiente dos livros (sem isso, ficava preto longe da luz).

## Observatório: a soleira dos arcos não cintila mais (13/12/2026)

- O piso redondo entra um pouco sob os arcos, onde o chão dos vãos, dos nichos e dos corredores
  fica no mesmo plano (y = 0). Com a câmera em movimento, os dois disputavam o pixel e a soleira
  cintilava em listras (z-fighting). O piso agora é empurrado para trás na profundidade
  (`polygonOffset`) e sempre perde ali.
- Conferido no app com a mesma pose, com e sem o ajuste: as listras das soleiras somem.
- Os livros das bancadas dos nichos: as páginas ficavam rentes à capa na borda, no mesmo plano
  da face lateral, e cintilavam. Agora passam 2 mm, como já passavam na frente.
- Uma busca por faces de malhas diferentes no mesmo plano, viradas para o mesmo lado e sobrepostas,
  não acha mais nada visível no Observatório (sobram faces sob o piso, que a câmera não vê).

## A versão antiga aposentada (13/12/2026)

- Saíram do projeto: `legacy/` (o app Tkinter e a interface Qt de abas, com os testes),
  `tests/test_paridade_legado.py`, o .exe antigo, o `build/` dele e o `LEIA-ME-EXE.txt`. Tudo
  num zip em `Documentos\Codice-backups\codice-legado-2026-12-13.zip` e no histórico do git.
- O `moderngl` saiu do `requirements-dev.txt`.
- `tests/teia.test.mjs` compara com o Python só as arestas e os tipos: a física da Teia é só a
  do JavaScript.
- O .exe do dia a dia é `dist\Códex.exe`, com atalhos na Área de Trabalho e no Menu Iniciar.

## Fechamento da interface só com as salas (branch `interface-salas` → `main`)

- Conferido no .exe novo: autoteste com dados, PDFs e mapa de exemplo e com uma cópia dos dados
  reais. A sala fica pronta em ~4–5 s; na primeira vez, com o perfil do navegador vazio, ~6,8 s.
- O autoteste espera a folha do leitor terminar de entrar antes de capturar `leitor.png` (antes,
  a página saía translúcida na captura, no meio do esmaecer).
- A referência do visual Arcano Luminoso entrou no projeto: `referencias/ui/arcano.png`.

## Fase 2 — a tela de abertura (branch `interface-salas`)

Enquanto a cena e os dados carregam, o emblema do Códice se desenha como uma constelação.

- **O emblema** (`src/abertura/emblema.json`): o desenho de `referencias/logo/emblema.jpeg`
  transformado em 41 estrelas (x, y, tamanho, categoria) e 60 ligações, mais os três anéis e os
  brilhos. É editável à mão; a ordem das estrelas no arquivo é a ordem em que surgem.
- **A animação** (`src/abertura/`):
  1. Céu escuro com estrelas muito sutis.
  2. As estrelas surgem uma a uma nas cores das categorias. Fios finos de luz as ligam, com os
     pulsos ciano da Teia.
  3. Os fios acendem em dourado e o emblema brilha. "O Códice" (Cinzel) e "crônicas do reino"
     (itálico) surgem abaixo.
  4. As estrelas se desfazem em poeira. As partículas voam até a poeira do feixe de luar da
     biblioteca (`window.__sala.pontosDaPoeira`), e a sala aparece.
- **Tempo**:
  - O emblema fica completo em 3,6 s. O desfazer começa assim que a sala está pronta e dura 1,1 s.
  - Se a sala demorar, a constelação continua "respirando", com pulsos.
  - Clique ou tecla pula: o desfazer rápido (0,4 s) começa assim que a sala estiver pronta.
  - Limite de segurança: 25 s.
- **Sem travar**: o desenho roda num Worker (OffscreenCanvas). Ele continua liso enquanto a página
  monta a cena; se o Worker falhar, o mesmo desenho roda na página.
- **Movimento reduzido** (`prefers-reduced-motion`): o emblema aparece inteiro, sem pulsos nem
  partículas, e some num esmaecer.
- **Onde não aparece**: com `?semabertura`, `?t=`, `?observatorio` e nas ferramentas automáticas
  (Playwright; ali, `?abertura` a liga); `?abertura=video` é o modo quadro a quadro do vídeo.
- **Ferramentas**:
  - `ferramentas/video_abertura.py` grava `capturas/abertura.mp4` e `.gif` no app, quadro a
    quadro, com `QWidget.grab()`.
  - O autoteste espera a abertura sair e registra os tempos dela em `autoteste.json` (`abertura`).
- **Custo** (dados de exemplo): a sala fica pronta ~0,3 s mais tarde (4,5 → 4,8 s). A abertura
  some ~1,2 s depois da sala pronta.
- Ajustes em `CONFIG.abertura`; a cor do luar é a variável `--arc-luar` do tema.

## Arcano Luminoso — o kit de interface e o menu de pausa (branch `interface-salas`)

Todos os botões, menus, rótulos, painéis e diálogos por cima das duas salas trocaram o couro e o
pergaminho pelo visual "Arcano Luminoso": vidro escuro desfocado, filetes de ouro e a runa ciano
(o tom dos pulsos da Teia) no hover e no foco.

- **Tema** (`src/ui/tema-arcano.css`): um arquivo só com as variáveis de cor, fonte e movimento.
  Fontes no projeto (OFL), para funcionar sem internet: Cinzel (rótulos em maiúsculas),
  Cormorant Garamond (nomes e textos; normal e itálico) e Inter (detalhes). `estilo.css` foi
  reescrito só com as variáveis.
- **Componentes** (`src/ui/componentes.js` e `.css`):
  - o filete: ornamento de ouro com um losango (ciano dentro do dourado);
  - ItemDeMenu: as linhas crescem dos lados no hover e no foco;
  - Botao: normal, principal (ouro), ícone redondo, leve e perigo, com borda dupla;
  - DialogoDeConfirmacao: Recusar e Aprovar;
  - BarraDoLivro: navegação por ícones, "página xii de xii", losango, Sair e Confirmar alterações.
  - A EtiquetaDeObjeto (o losango pulsa no objeto; um fio leva à placa com a categoria e o nome)
    e a Busca (lupa ciano, sublinhado que brilha, ponto na cor da categoria) estão em `interface.js`.
- **Menu de pausa** (Esc):
  - Visual: "O Códice" / "o tempo está suspenso", entre filetes. A sala fica desfocada e escura
    atrás e desenha só 4 quadros por segundo.
  - Teclado: setas e Enter; Esc volta um nível.
  - Itens: Configurações (qualidade e tela cheia, mais nome, eras e OCR); Ajuda (as teclas e o
    guia); Sair (pergunta antes se houver algo escrito e não confirmado).
- **Rótulos diretos**:
  - "Confirmar" passou a "Confirmar alterações" (livro) e a "Aprovar" (laços sugeridos).
  - "Arrancar o capítulo" passou a "Excluir capítulo".
- **Laços sugeridos**: cada laço é um DialogoDeConfirmacao ("Dois novos fios tremulam na Teia."),
  ainda um por vez, com o tipo, a direção e as fontes, como antes.
- Ao fechar uma folha, o foco não fica num botão escondido: o Esc volta a abrir o menu.
- Na última dupla, a barra do livro não conta a página em branco ("página iv de iv").

## Interface só com as salas, fase 1 — a troca da interface (branch `interface-salas`)

Plano: `docs/plano-interface-salas.md` (o inventário da fase 0 e as 10 decisões). O app abre
direto na biblioteca; a interface Qt antiga foi para `legacy/interface_qt/`, sem apagar nada.

- **A janela é só a moldura da cena** (`codice/sala/janela.py`):
  - A barra de título do Windows e a sala por dentro; nada de menus, barra lateral nem abas.
  - F11 alterna a tela cheia (também com o foco dentro da página). Também em Configurações.
- **Escrever nos livros grava de verdade** (no app, pela ponte):
  - Capítulos escritos e corrigidos vão para `codice_dados.json` (`acoes.aplicar_capitulos`),
    com versão no histórico. O texto novo volta para o livro aberto.
  - A era atual ganha um livro em branco de cada tema, para começar um assunto novo.
  - O formulário de nova entrada saiu: o registro é feito só pelos livros.
- **A folha do capítulo** (botão "Folha" na barra do livro aberto; uma folha de pergaminho ao lado):
  - Nome, outros nomes, tags, a sessão de cada registro e os laços (tipo e inscrição, com nomes
    ainda não cadastrados). Os laços declarados em outras inscrições aparecem, só para ler.
  - A folha de personagem dos PJs (raça, classe, terra natal, história, filiações).
  - "Segundo os livros" (a camada `canon`), só para ler; cada citação abre o PDF na página.
  - "Arrancar o capítulo" (excluir), com confirmação.
  - Salvar uma folha sem mudar nada não muda o JSON: um laço antigo sem tipo continua sem tipo,
    e um campo que a entrada não tinha só entra se ganhou conteúdo.
- **O livro sobre a mesa é o Acervo** (`src/acervo-pdf.js`):
  - Os PDFs com capa, estado da indexação e progresso; adicionar (seletor do Windows, depois
    título, sigla e idioma), pausar/continuar/reindexar, remover, buscar em todos.
  - O leitor por cima da sala escurecida: página, zoom, ajustar à largura, busca no livro com
    as ocorrências destacadas. As páginas são desenhadas pelo PyMuPDF no app
    (`codice://sala/_acervo/...`). O zoom e o tamanho da janela não perdem o ponto da leitura.
- **O pergaminho da mesa abre o mapa**: a câmera desce até ele e o mapa Qt (com todas as
  ferramentas) abre por cima da cena. Esc ou "← Voltar à sala" volta; Ctrl+K volta e abre a busca.
  Sem mapa importado, o "Voltar" e o Esc também funcionam (antes a barra inteira ficava desligada).
- **O baú** (debaixo da mesa): cópia de segurança (.zip, com ou sem os PDFs), o histórico de
  versões com "Restaurar" e "Abrir a pasta dos dados". A câmera vai até ele pelo lado oposto ao
  da cadeira.
- **Ctrl+K** busca nas inscrições e, abaixo, "Nos livros do Acervo" (trechos dos PDFs; um clique
  abre o leitor na página).
- **Laços sugeridos**: no Observatório, aprovar ou recusar grava nos dados (`acoes.decidir_laco`;
  a recusa vai para `dismissed_suggestions`). A fonte de um laço vindo dos livros abre o PDF.
- **Menu de pausa (Esc na vista inicial)**: Continuar, Importar sessão (o JSON de sempre, entra na
  era atual), Configurações (qualidade gráfica, tela cheia, nome do códice, eras — nome, era
  atual, começar uma nova —, pasta do Tesseract), Ajuda (reescrita para as salas) e Sair.
  O seletor de qualidade saiu dos cantos das duas salas.
- **Sem aceleração de vídeo** (SwiftShader, llvmpipe): a sala passa para a qualidade baixa e avisa.
- **Oráculo pausado**: fora da interface, com o código mantido; o serviço de embeddings não roda.
- **Python**:
  - `codice/acoes.py` (puro): tudo o que a página pede, validado.
  - `codice/sala/ponte.py` reescrita: slots de dados, configurações, baú, Acervo e janela; tudo em
    texto JSON. `codice/sala/acervo.py`: lista, páginas (3 documentos abertos no máximo), busca.
  - `codice/sala/aba.py` virou `cena.py`. Salvar ficou bem mais rápido sem o Tomo: 187 ms com
    1.793 inscrições (antes ~2,7 s).
  - Foram para `legacy/interface_qt/`: `codice/ui/` (janela, barra lateral, Tomo, ficha, editor,
    laços sugeridos, versões, importação, ajuda, biblioteca, leitor, Oráculo), `codice/teia/` e
    os testes deles (`legacy/interface_qt/tests`, 46, rodam à parte). `abrir.py` abre a
    interface antiga.
  - O .exe não leva mais o moderngl (178,6 MB). O autoteste confere a sala, as folhas de pausa,
    baú e Acervo, o leitor de PDF e o mapa.
- **Ferramentas**: `capturas_scriptorium.py` → `capturas_sala.py` (folha, pausa, Configurações,
  busca, baú, Acervo, mesa e mapa); `medir_scriptorium.py` → `medir_sala.py`.
- **Capturas**: `capturas/app3-eras-*` e `capturas/app3-uma-era-*`.
- **Conferido com uma cópia dos dados reais** (cópia de segurança feita antes, ao lado da pasta
  de dados): o .exe abre a sala em ~3 s, sem erros de JavaScript; salvar todas as folhas sem
  mudar nada deixa as inscrições iguais.
- **Testes**: 226 no Python, mais 1 pulado (novos: `test_acoes.py`, `test_ponte.py`; `test_sala.py`
  grava pela página; o mapa abre e fecha sobre a sala). 121 no protótipo.

## Scriptorium, fase 2 — os dados reais, só leitura (branch `sala-no-app`)

Plano: `docs/plano-sala-no-app.md`. No app, a sala deixa o exemplo e mostra o códice.

- **Os dados chegam pela ponte**:
  - Ao abrir, a página pede o JSON de `codice_dados.json` ao app (`Ponte.lerDados`).
  - A cada salvamento, o app manda os dados novos (`dadosMudaram`). Salvamentos seguidos viram
    um envio só (150 ms).
  - No app, o exemplo nem é carregado: ele virou um pedaço separado do build. Fora do app
    continuam o exemplo e `?dados=usuario`.
- **Eras** (`src/dados-usuario.js`, `erasDosDados`; no app, `codice/eras.py`):
  - Campos opcionais: `era` na entrada (sem ele, a Era I) e, na raiz, `eras` (nomes) e
    `era_atual`.
  - Uma era sem nome vira "Primeira Era", "Segunda Era"… (decidido com o usuário).
  - Um arquivo de hoje, sem nenhum desses campos, abre como uma era só, sem conversão.
  - Teste de paridade com o Python (`tests/eras.test.mjs`): as eras, as entradas de cada uma,
    os capítulos de cada assunto, o mais recente e o resumo.
- **A sala acompanha o Tomo sem recarregar a página**:
  - As eras são trocadas no lugar: todos os módulos guardam a mesma lista.
  - Os volumes que continuam na estante recebem o texto novo no próprio objeto.
  - Se um volume surge ou some, as malhas da estante são refeitas no mesmo grupo
    (`livros.refazer`).
  - Com um livro aberto, a estante espera ele fechar; durante o arrasto de um grupo, também.
  - A busca, o livro em foco e o painel de um volume acompanham.
  - A constelação se refaz com as estrelas onde estavam: `criarConstelacao` aceita as posições da
    anterior, e a física começa morna. Isso também vale ao trocar de era e voltar. A estrela
    escolhida continua escolhida.
  - Fora do Observatório, a constelação só se refaz na próxima entrada.
- **Só leitura no app, até a fase 3** (decidido com o usuário):
  - Clicar na página de um livro mostra "Só leitura, por enquanto: escrever nos livros chega na
    próxima etapa", sem cursor de texto nem a dica de novo capítulo.
  - Os laços pendentes não são pedidos ao entrar no Observatório. Um aviso diz para decidir em
    "Laços sugeridos", na barra do app. A porta continua crepitando.
- **Quanto custa** (1.793 inscrições, no app):
  - Uma mudança só de texto leva 5 ms na página; um volume que surge ou some, ~100 ms.
  - Salvar no app leva ~2,7 s, quase tudo nas fichas do Tomo. Isso já existia, mas agora também
    atrasa a sala ao abrir: 7,0 s, contra 4,3 s com o APPDATA vazio. Os arquivos da sala são
    servidos pela thread que monta o Tomo.
- **Ferramentas**:
  - `ferramentas/exemplo_da_sala.py` grava o exemplo no formato do app. O modo `eras` traz as
    oito eras; o modo `uma-era` traz 787 inscrições sem eras, como os dados reais de hoje. Ele
    só aceita uma pasta dentro da pasta temporária do sistema.
  - `capturas_scriptorium.py --modo` e as medidas passam a usá-lo.
  - O autoteste registra as eras e os livros que a sala recebeu.
- **Capturas**: `capturas/app2-eras-*` (estante, livro com o aviso, Observatório com o aviso,
  volume novo criado pelo app, Tomo) e `capturas/app2-uma-era-*`.
- **Testes**:
  - 247 no Python, mais 1 pulado: 25 novos em `tests/test_eras.py` e 1 em `test_sala.py`.
  - Em `test_sala.py`, a sala no app lê os dados, divide em eras, ganha um volume novo, recebe
    um texto novo no volume que já existia e espera o livro fechar. No Observatório, uma estrela
    nova aparece e a escolhida continua escolhida.
  - No protótipo, 121 testes (4 novos, em `eras.test.mjs`).

## Scriptorium, fase 1 — a sala numa aba do app (branch `sala-no-app`)

Plano: `docs/plano-sala-no-app.md`. A sala ainda mostra os dados de exemplo; os dados reais
entram na fase 2.

- **Aba "Scriptorium"**, a primeira do app: o app abre nela. É um QWebEngineView
  (`codice/sala/`) com o build desta pasta (`npm run build:app` → `assets/sala/`, fora do git).
- **Sem servidor e sem rede**:
  - Os arquivos vêm do esquema próprio `codice://sala/...`, lidos direto do pacote.
  - A página só navega dentro da sala e não abre janelas.
  - O Chromium roda sem DNS e com um proxy numa porta fechada, além do interceptador. O
    interceptador sozinho não bastava: navegações e pedidos http da página passavam direto por
    ele.
  - `tests/test_sala.py` prova com uma porta local que escuta. Sem trancas, ela recebe a
    conexão; com elas, nada chega.
- **A ponte com o app** (QWebChannel; `src/app.js` do lado da página, com `?app`):
  - A sala avisa quando ficou pronta, com a placa e o WebGL usados.
  - Ela repassa os erros de JavaScript e responde às medições (`__sala.medirQuadros`).
  - Sem WebGL 2, ela avisa, e a aba mostra um aviso discreto no lugar da tela preta.
- **A Teia em OpenGL e a sala na mesma janela**:
  - Sem ajuste, a página ficava com tamanho 0×0 e a tela preta.
  - Resolvido com contextos OpenGL compartilhados e o Qt Quick, que o QWebEngineView usa por
    dentro, também em OpenGL. Assim a ordem das fases do plano não muda.
- **A sala pausa sozinha** quando a aba fica oculta (o navegador avisa por `visibilitychange`)
  e volta a desenhar ao voltar.
- **O build não leva mais `public/usuario/`** (a cópia dos dados reais). Antes, o `vite build`
  a copiava para `dist/usuario/`.
- **Desempenho no app** (sem vsync, 1600×900, pixel ratio 1, RTX 3060), comparado com o Chrome
  no mesmo tamanho:

  | cena | GPU no app | GPU no Chrome | FPS no app | FPS no Chrome |
  |---|---|---|---|---|
  | biblioteca | 3,3 ms | 2,5 ms | 309 | 364 |
  | era II (102 estrelas) | 3,4 ms | 3,4 ms | 293 | 289 |
  | 500 estrelas | 3,5 ms | 3,5 ms | 288 | 273 |
  | 500 estrelas, girando | 3,5 ms | 3,4 ms | 254 | 281 |
  | 500 estrelas, uma escolhida | 4,2 ms | 4,2 ms | 238 | 227 |
  | era III (787 estrelas) | 3,5 ms | 3,5 ms | 319 | 282 |

  Com o vsync, a sala fica em 59 quadros por segundo na aba.
- **O .exe** (medido pelo autoteste, com dados vazios):

  | | antes | agora |
  |---|---|---|
  | tamanho | 57,9 MB | 178,9 MB |
  | janela aparece | 2,0 s | 3,6 s |
  | sala pronta | — | 7,1 s |
  | memória | ~180 MB | ~510 MB no app + ~260 MB no Chromium |

  - O `.spec` passa a podar as DLLs Qt6 de que nada depende (`podar_qt`): eram 94 DLLs, trazidas
    pelos módulos QML do QtWebEngine.
  - Ficam de fora as ferramentas de desenvolvedor do Chromium e os arquivos `.debug`. Dos
    idiomas do Chromium, só pt-BR e en-US entram.
  - Com isso, o .exe caiu de 201 para 179 MB.
- **Autoteste**: agora espera o Scriptorium e registra se ele abriu, com que placa, em quanto
  tempo, a memória e os erros de JavaScript. Também captura `scriptorium.png`.
- **Ferramentas novas**:
  - `ferramentas/medir_scriptorium.py`: mede no app, nas mesmas cenas do medidor do Chrome.
  - `ferramentas/medir_abertura.py`: mede o tempo até a janela, contando a extração do arquivo
    único.
  - `ferramentas/capturas_scriptorium.py`: as capturas `capturas/app1-*`.
  - `medir-fps-observatorio.mjs` ganhou `--tamanho` e a cena `biblioteca`.
- **`build_exe.bat`**: passa a exigir o Node e gera a sala (`npm ci`, `npm test`, `build:app`)
  antes do .exe.
- **Testes**: 221 no Python, mais 1 pulado (18 novos em `test_sala.py`), e 117 no protótipo (2 novos em
  `app.test.mjs`).

## Teia, fase 4 — pós-processamento e qualidade (branch `teia-observatorio`)

- **Um pós-processamento novo para o Observatório** (`src/obs-pos.js`). Os passes rodam um a
  um, sem o EffectComposer: assim a profundidade da cena fica legível até o fim, e cada passe
  pode ser medido. A ordem: cena → ar → foco → brilho → raios → acabamento.
- **Bloom seletivo** (`src/obs-brilho.js`): só brilham as estrelas, os fios, os pulsos, os raios
  ciano, as estrelas fortes do céu e o luar. As chamas e o arco ciano têm um halo fraco. A pedra
  e o latão nunca brilham.
  - Cada material marca no alfa a fração da sua luz que pode se espalhar (`marcarBrilho`).
  - O luar entra pelo volume do ar (o feixe e a névoa que ele acende), com peso próprio.
  - Fonte em meia resolução e seis níveis de redução e ampliação (filtros de 13 amostras e em
    tenda); a força é normalizada pela soma dos níveis.
- **Profundidade de campo na estrela escolhida** (`src/obs-foco.js`): bokeh numa espiral de
  ângulo áureo, em meia resolução.
  - Ficam nítidas a escolhida e as vizinhas: a faixa vai da vizinha mais perto à mais longe.
    A sala ao fundo e as estrelas muito à frente se desfazem em discos de luz.
  - As estrelas e os fios não escrevem profundidade. Um passe barato grava a distância deles
    (1/d, mistura MAX); sem ele, a própria estrela escolhida saía desfocada.
  - Entra e sai em ~0,3 s e acompanha o voo da câmera. Sem estrela escolhida, fica desligada,
    e não custa nada.
- **Raios de luz saindo da abertura da cúpula** (`src/obs-raios.js`): o céu da abertura, em 1/4
  da resolução, borrado radialmente a partir do ponto da tela para onde o luar aponta. Os raios
  somem quando esse ponto fica de lado ou atrás da câmera.
- **Névoa volumétrica leve na sala inteira**, no mesmo passe do feixe. O ar brilha em volta da
  constelação, das tochas e da estrela escolhida (um halo ciano). É uma conta fechada para
  fontes pontuais (um arco-tangente), sem marcha de raios.
- **Acabamento**: exposição e ACES, depois a correção de cor. As sombras puxam para o azul-frio
  e o que é quente (as tochas) fica mais quente. A vinheta e o grão são os da biblioteca.
- **Níveis de qualidade** (`src/qualidade.js`, `CONFIG.qualidade`), valendo para as duas salas:
  - **Alta**: pixel ratio até 1,5, MSAA 4, todos os efeitos.
  - **Média**: pixel ratio até 1,25, MSAA 2, sombras com a metade do tamanho e refeitas a cada
    2 quadros, 60% das amostras do ar, bloom com 5 níveis, foco e raios com menos amostras,
    60% da poeira.
  - **Baixa**: pixel ratio 1, sem MSAA, sombras refeitas a cada 4 quadros, o ar em 1/4 da
    resolução, sem foco e sem raios, 35% da poeira.
  - O seletor (Qualidade: Alta · Média · Baixa) fica discreto no canto de baixo da biblioteca e
    na barra do Observatório. Vale na hora, sem recarregar, e fica guardado no navegador
    (`codice-sala3d:qualidade`); `?qualidade=media` abre num nível sem guardar.
  - Na biblioteca, o nível muda o pixel ratio, o MSAA, as sombras e as amostras do feixe; a
    imagem na alta é a mesma de antes.
- **Medir**:
  - `?gpu` liga um cronômetro de GPU por passe (`src/cronometro-gpu.js`, com
    EXT_disjoint_timer_query_webgl2).
  - `ferramentas/medir-fps-observatorio.mjs` mede sem o vsync, com o tempo de GPU de cada passe.
- **Desempenho**: tempo de GPU por quadro, mediana, na RTX 3060, a 1920×1080. A meta é 16,7 ms
  (60 quadros por segundo).

  | cena | antes | alta | média | baixa |
  |---|---|---|---|---|
  | 500 estrelas, parado | 5,6 ms | 5,0 ms | 4,9 ms | 3,5 ms |
  | 500 estrelas, girando | 5,8 ms | 5,0 ms | | |
  | 500 estrelas, uma escolhida | 6,4 ms | 6,0 ms (foco 0,5) | 5,6 ms | 3,8 ms |
  | 787 estrelas | 5,6 ms | 5,0 ms | | |
  | 500 estrelas numa tela de pixel ratio 2 | 19,4 ms | 10,0 ms | 6,5 ms | 3,5 ms |

  - Mesmo com os efeitos novos, a alta ficou mais leve que antes. Um único passe final faz o
    trabalho do OutputPass e da vinheta, e o bloom novo é mais barato (0,14 ms contra 0,42 ms).
  - Antes, numa tela de pixel ratio 2 (como um 4K com escala de 200%), o Observatório já passava
    dos 16,7 ms. Agora a alta desenha a até 1,5 vez a resolução, e fica em 10 ms. Esta tela
    (1080p a 100%) não muda.
  - Dentro da cena (3,5 ms), o que pesa é a geometria da sala (~1,4 ms), a sombra do luar
    (~0,6 ms) e as luzes das tochas (~0,3 ms).
- **Testes**: 115. Os novos (`tests/qualidade.test.mjs`) cobrem os níveis, a escolha guardada, as
  sombras a cada N quadros, o círculo de desfoque, a faixa nítida e a posição do luar na tela.
- **Capturas** (`capturas-observatorio.mjs`) com três cenas novas:
  - `pos`: as quatro vistas e `teia4-antes-depois.png`, a mesma câmera na fase 3 e agora;
  - `qualidade`: os três níveis, trocados pelo seletor, e a biblioteca com o seletor;
  - `foco`: o vídeo `teia4-foco.mp4`/`.gif`.
- Depuração: `?semleve`, `?semfoco`, `?semraios` e `?semcor`, além de `?semvolume` e
  `?sembloom`.

## Teia, fase 3 — a interação (branch `teia-observatorio`)

- **Uma constelação por era, uma estrela por assunto.** Os capítulos de um mesmo assunto
  somam os laços numa estrela só.
  - Um seletor discreto em numerais romanos, na barra de baixo, troca a era; a constelação
    some e reaparece.
  - A era abre na última vista (guardada no navegador) ou na última era; `?era=N` escolhe.
  - Com `?dados=usuario`, a cópia dos dados do app vira o conteúdo dos livros como uma era só,
    lida pelo navegador. Nesse modo o que se escreve nos livros não é salvo, e as decisões
    sobre laços ficam numa chave à parte (`codice-sala3d:lacos:usuario`).
- **Câmera**: arrastar gira, a roda aproxima e afasta dentro dos limites.
- **Escolher uma estrela** (`src/obs-teia.js`):
  - O clique é decidido pela projeção na tela: 16 px em volta da estrela, ou o tamanho dela.
  - A câmera voa até a estrela em 1,5 s e passa a girar em volta dela.
  - Os fios dela viram raios ciano, com até 6 pulsos; o resto da constelação apaga.
  - Os anéis que ficam entre a câmera e a estrela se dissolvem e escurecem.
  - Um painel de pergaminho mostra o nome, a categoria na cor de tinta do app, o resumo e os
    laços agrupados por tipo. Clicar num nome voa até essa estrela.
  - **Abrir no livro** volta à biblioteca e abre o volume no capítulo mais recente do assunto.
  - **Esc** solta a estrela; sem estrela escolhida, volta à biblioteca.
- **Nomes**: só na estrela escolhida e na que está sob o mouse, nas vizinhas da escolhida, nas
  achadas pela busca (**Ctrl+K**) e, sem escolhida, nas até 10 estrelas a menos de 2,4 m da
  câmera.
- **Laços pendentes**:
  - A detecção do app (menções no texto e sessões em comum) foi portada para
    `src/deteccao.js`, com teste de paridade com o Python do app.
  - A passagem ciano da biblioteca crepita enquanto houver laços pendentes. A contagem é feita
    era por era, nos momentos ociosos do navegador.
  - Ao entrar no observatório, uma carta de pergaminho mostra os laços um de cada vez, os da era
    atual primeiro, com a origem, os trechos e as sessões.
  - Cada laço pode ser **confirmado** (com o tipo escolhido, ou invertido), **recusado** ou
    deixado para **decidir depois**.
  - Decisões guardadas no navegador (`codice-sala3d:lacos`); "Restaurar exemplo" também as
    apaga.
  - Os confirmados são tecidos de uma ponta à outra como raios ciano. Enquanto se acalmam
    (5 s), os outros fios recuam. Depois a física volta a trabalhar e a constelação se
    rearruma. Se a era atual não ganhou nenhum, a constelação passa para a era que ganhou.
- **Dados de exemplo**: as eras 2 a 8 ganharam laços fictícios tipados (sem mudar nomes, ids
  nem datas) e alguns laços sugeridos plantados em citações e sessões.
  - São 13 pendentes ao todo: 6 na era I, 3 na II, 1 na VII e 3 na VIII.
  - Fios por era: I 5, II 124, III 928, IV 16, V 904, VI 242, VII 11, VIII 11.
- **Desempenho** (1920×1080, com vsync): 60 quadros por segundo com 102, 500 e 787 estrelas,
  organizando, parado, girando e com uma estrela escolhida. A física tem um teto de 3,5 ms por
  quadro.
- **Testes**: 107. Os novos cobrem menções, coocorrência e a mescla de laços, e comparam as
  sugestões e os laços de uma entrada com o Python do app.
- **Capturas**: há duas cenas novas, `selecao` e `confirmacao`, com fotos e vídeo.
  - O `fps` também mede com 787 estrelas e com uma estrela escolhida.
  - As outras cenas da constelação usam a era II sem a carta dos laços
    (`?pendentes=depois&era=2`).
  - Os vídeos e GIFs agora são mais leves: crf 27 e GIF a 8 quadros por segundo em 480 px.

## Teia, fase 2 — a constelação (branch `teia-observatorio`)

- **Estrelas** (`src/constelacao.js`): cada entrada é uma estrela na cor da sua categoria (as
  cores do app, um pouco mais vivas).
  - Cada estrela tem núcleo brilhante, halo suave e uma cruz fina de difração.
  - O tamanho cresce com a raiz do número de laços, entre 0,82 e 1,55 vezes o padrão. Estrelas
    de PJ são 1,4 vez maiores.
  - Cada estrela cintila no seu próprio ritmo.
  - Longe da câmera, a estrela não encolhe abaixo de alguns pixels: ela esmaece.
- **Fios**: um por par de entradas ligadas, com 1 px de largura, numa luz azul-fria com um
  pouco da cor do grupo do tipo de laço. O lado da nuvem mais longe da câmera fica mais
  transparente.
- **Pulsos**: no máximo três de cada vez, a cada 0,7 a 2,4 s. Cada pulso é um brilho curto,
  como um cometa, que percorre um fio, e a estrela de chegada dá um clarão.
- **A física** (`src/teia-fisica.js`) é a do app (`codice/teia/fisica.py`), com as mesmas
  constantes, mas sem o limite de posição.
  - Com mais de umas 20 entradas, esse limite achatava quase todas as estrelas contra as faces
    de um cubo e deixava os fios longos. Sem ele, o fio médio cai de 0,56 para 0,40 do raio da
    nuvem com 90 estrelas, e de 0,86 para 0,29 com 500.
  - A nuvem é ajustada ao espaço dentro dos anéis: o centro pela mediana, para as poucas
    estrelas soltas não a puxarem, e o raio pelo quantil 0,9. As mais afastadas são comprimidas
    suavemente.
  - No fim, o passo máximo esfria até zero e a nuvem para devagar; leva uns 6,5 s depois que
    o observatório aparece.
  - Assentada, a nuvem respira: expande e recolhe de leve, e cada estrela oscila alguns
    centímetros.
- **Poeira cintilante** (`src/obs-poeira.js`): 7.000 grãos animados só no shader.
  - Os grãos giram devagar em volta do eixo da câmara, sobem ou descem e oscilam.
  - Acendem no feixe de luar, mais olhando contra a luz, e perto da constelação.
  - De vez em quando um grão reluz.
- **Dados**:
  - `src/modelo.js` e `src/deteccao.js` portam do app as categorias, os tipos e grupos de laço,
    os laços derivados dos PJs e as arestas da Teia (`graph_edges`).
  - `src/teia-exemplo.js` gera uma campanha fictícia no formato do app, com 90 entradas em
    regiões, facções com líderes, eventos com participantes, itens, lore e PJs.
  - `?dados=usuario` usa a cópia dos dados reais em `public/usuario/codice_dados.json`, fora do
    git. Hoje ela tem 9 entradas e 3 fios.
  - `?estrelas=500` gera uma campanha de 500 entradas.
- **Desempenho** (1920×1080, com vsync): 60 quadros por segundo com 90 e com 500 estrelas,
  parado, girando e enquanto a física roda. A constelação e a poeira somam 3 draw calls. A
  física de 500 estrelas leva ~0,7 ms por passo, com 3 passos por quadro, e para depois de
  assentar.
- **Testes**: `tests/teia.test.mjs` tem 10 testes.
  - Eles cobrem os tipos e cores, as arestas, os PJs, a física, a reconstrução do grafo, o
    exemplo e as contas da constelação.
  - Um teste de **paridade com o Python do app** roda `graph_edges` e 25 passos de
    `fisica.passo` no `.venv` do app e compara com o JS. Sem o `.venv`, ele é pulado.
  - São 102 testes no total.
- **Capturas**: há três cenas novas em `capturas-observatorio.mjs`:
  - `constelacao`, em 1920×1080;
  - `pulsos`;
  - `organizando`, o vídeo `teia2-organizando.mp4`/`.gif`.

  O `fps` também mede com 500 estrelas. As capturas com os dados reais vão para
  `capturas-reais/`, que está no `.gitignore`.

## Teia, fase 1 — a sala do Observatório das Constelações (branch `teia-observatorio`)

A Teia do Destino vai virar o Observatório das Constelações, a sala atrás da passagem ciano da
biblioteca. Esta fase faz só a sala e a passagem; a constelação (estrelas, fios e pulsos) vem na
fase 2. A Teia do app Qt não foi mexida.

- **A passagem** (`src/travessia.js`):
  - Clicar na passagem ciano leva a câmera pelo corredor e através do brilho, sem corte. Um véu
    ciano cobre a troca de cena, e a câmera sai de um arco do térreo, de frente para a escada do
    fundo, e para no enquadramento da arte.
  - A volta faz o mesmo caminho ao contrário, até a vista inicial da biblioteca. Ela é feita por
    Esc, pelo botão "Voltar à biblioteca" (na barra de baixo, com as dicas) ou pelo clique no
    arco ciano da entrada, que mostra o nome ao passar o mouse.
  - O observatório é montado em segundo plano depois que a biblioteca fica pronta, com cena,
    luzes, câmera e pós-processamento próprios. `?observatorio` abre direto nele.
- **A câmara circular** (`src/observatorio.js`, medidas em `CONFIG.observatorio`):
  - Doze vãos de pedra entre pilares. São dez nichos com bancada, a entrada e a escadaria ao
    fundo, num túnel com uma arandela.
  - No andar de cima, galerias com balaustrada e duas sacadas.
  - Arandelas com tochas de luz quente e fraca, que tremulam.
  - Nos nichos: esferas armilares, globos celestes, pergaminhos e livros.
- **A cúpula** tem nervuras e uma abertura rompida para o céu. A borda irregular sai de uma
  única conta (`src/obs-forma.js`, JS e GLSL). Com ela são feitos a malha, a espessura partida
  da casca, o entulho, as nervuras que se quebram na abertura e o luar. O céu (`src/ceu.js`) tem
  três camadas de estrelas e a Via Láctea com faixas de poeira.
- **O luar** entra pela abertura com sombra e aparece como feixe no ar. A névoa baixa junto ao
  chão também é feita no pós-processamento (`src/obs-volume.js`), em meia resolução e com a
  mesma junção do feixe da biblioteca. A névoa é acesa pelo luar e pelas tochas.
- **O piso** tem lajes em anéis concêntricos e uma rosa dos ventos gravada: círculos, estrela de
  16 pontas, medalhões e uma faixa de runas.
- **Os três anéis de latão** (`src/aneis.js`):
  - giram devagar, cada um em seu eixo, com uma frase em futhark antigo vazada no metal
    (`src/runas.js` translitera o português);
  - refletem a própria sala (um mapa de ambiente capturado do centro);
  - não participam do clique, então nunca vão bloquear as estrelas.
- **Pedra sem UV**: os materiais (`src/obs-materiais.js`) projetam a textura pelos três eixos
  (triplanar), o que serve para arcos e cúpula curvos. Há duas texturas CC0 novas do Poly Haven,
  `medieval_blocks_03` e `rock_surface`, com os créditos em `assets/LICENCAS.md`.
- **Câmera do observatório** (`src/obs-camera.js`): arrastar gira em volta do centro e a roda
  aproxima. Há limites de distância, altura e raio para a sala continuar à vista.
- **Desempenho** (1920×1080, com vsync): 60 quadros por segundo, parado e girando (mediana de
  16,7 ms, p95 de 16,8 ms). São 87 draw calls e 288 mil triângulos, porque a geometria é unida por
  material.
- **Capturas**: `ferramentas/capturas-observatorio.mjs` gera:
  - a comparação lado a lado com a arte e a sobreposição;
  - a órbita e os detalhes;
  - a passagem nos dois sentidos, em fotos e em vídeo (`teia1-travessia.mp4` e `.gif`);
  - o FPS.
- **Testes**: `tests/observatorio.test.mjs` tem 8 testes: vãos, pilares, cúpula, borda da
  abertura, luar, lajes, as 24 runas e a transliteração. São 92 testes no total.
- **Pequenas mudanças na biblioteca**:
  - as interações pausam durante a passagem;
  - a roda da câmera é ignorada quando a câmera está inativa;
  - `materialJuncao` (`src/volume.js`), `VinhetaGrao` (`src/pos.js`) e `urlTextura`
    (`src/materiais.js`) passam a ser exportados para o observatório usar.

## Livros, fase 3 — escrever e corrigir (branch `livros`)

- **Escrever direto na página 3D** (`src/escrever.js`). Um campo de texto invisível recebe as
  teclas (acentos, seleção, Ctrl+Z, Home/End). A cada mudança, o livro é repaginado e só as
  páginas que mudaram são redesenhadas. O cursor pisca na página, e a seleção aparece com o
  fundo dourado.
- **Capítulo novo**:
  - Clicar na página em branco depois da última escrita (ela diz "Clique aqui para inscrever
    um novo capítulo") ou abaixo do último capítulo abre uma caixa pequena acima do livro.
  - Nela se escolhe o assunto: um do livro (autocompletar com a busca tolerante,
    "capítulo seguinte") ou um novo ("assunto novo").
  - O numeral é automático: um capítulo de "Breelta Vorma" já existente sai "Breelta Vorma - II".
  - O texto sai impresso (IM Fell English), com capitular. Se o capítulo couber na página
    anterior, o livro vira até ela enquanto se escreve.
  - Num volume cheio (ou que não é o último do tema), a página em branco avisa que os
    próximos capítulos vão no seguinte, e não se escreve nele.
- **Correção**:
  - Clicar num capítulo põe o cursor na letra clicada (no título ou na capitular, no começo).
  - Enquanto se corrige, a página já mostra o resultado: as palavras que saem aparecem
    riscadas e as novas, à mão. O que se escreve e se desfaz antes de confirmar não deixa
    marca, porque só conta a diferença entre o texto salvo e o novo.
- **Letra à mão**: Italianno, na tinta azul-escura de outra pena (`CONFIG.leitura.pagina.mao`).
- **Rasura** (`src/rasura.js`): ziguezague fechado que vai e quase sempre volta sobre a área
  exata da palavra, com espessura e inclinação variáveis e às vezes um traço por cima. A
  semente vem do capítulo, do passo do histórico e da palavra, então a rasura reabre sempre
  igual. Uma correção à mão que muda de novo também é riscada.
- **Confirmar** salva o capítulo novo e as correções (de vários capítulos de uma vez). Sem nada
  a confirmar, o botão fica desligado. Ao lado do título aparece "Escrevendo: …",
  "Corrigindo: …" ou "Alterações por confirmar".
- **Sair** (ou Esc) com alterações não confirmadas pergunta se deve descartá-las, numa caixa de
  couro ("Continuar escrevendo" / "Descartar e sair"). Dentro do texto, o primeiro Esc só para
  de escrever.
- **Dados** (`src/escrita.js`, lógica pura):
  - Um capítulo novo é uma entrada no formato do app. O texto vai num registro da crônica,
    com a sessão de hoje. O campo opcional `assunto` (id da entrada do assunto) só existe
    quando o assunto já existia. O `createdAt` fica logo depois do último capítulo do tema.
  - Uma correção muda o resumo e a crônica (cada divisa entre as partes acompanha a palavra
    em que estava) e acrescenta um passo ao campo opcional `historico`:
    `[{ em, antes, depois }]`, com os textos inteiros. O primeiro `antes` é o original.
  - As rasuras saem do histórico. Comparação palavra a palavra (LCS), com as removidas antes
    das novas num trecho trocado.
- **Salvo no navegador** (`localStorage`, chave `codice-sala3d:escrita`), como a arrumação.
  `main.js` aplica o que foi salvo sobre `data/exemplo.json`: as corrigidas no lugar, as
  novas no fim da era.
  - **Restaurar exemplo** (canto inferior direito, só quando há algo salvo) pergunta antes,
    apaga e recarrega.
  - A busca (Ctrl+K) passa a achar os capítulos novos.
  - No `?estresse`, nada é salvo.
- **Testes**: `tests/escrita.test.mjs` (13 testes):
  - palavras e posições, comparação, partes do capítulo;
  - correção e histórico, divisas entre resumo e crônica;
  - rasuras e sementes, edição pendente sem marca;
  - cursor, seleção, capítulo novo, o que fica salvo no navegador;
  - o rabisco.

  A paginação ganhou 5 testes: numeral por assunto e rascunho, larguras da letra à mão,
  cursor e seleção na capitular, blocos com rasuras. São 84 testes no total.
- **Corrigido no caminho**:
  - O campo invisível tinha 1 px de largura e quebrava o texto a cada letra; End e Home iam
    para essas "linhas". Agora ele não quebra (`wrap="off"`), e End/Home vão ao fim e ao
    começo do parágrafo.
  - Repaginar refazia as texturas de todas as páginas, e cada tecla custava ~80 ms num volume
    de 200 capítulos. Agora `definirPaginacao` compara página a página e só redesenha as
    que mudaram (em geral uma): 16,7 ms por quadro na mediana enquanto se digita.
  - A primeira rasura era leve demais, e a palavra continuava legível. Agora o ziguezague é
    mais fechado, mais grosso e de ida e volta.
  - Com um livro aberto, o aviso curto sobe acima da barra de leitura, e as teclas da sala
    (rodapé) somem.
- **Capitular menor**:
  - A primeira letra ocupava três linhas e, nos capítulos de uma ou duas linhas, ficava
    desproporcional. Agora tem 1,6 linha de altura (`CONFIG.leitura.pagina.capitularLinhas`,
    que pode ser fracionário). O alto dela fica no alto das maiúsculas da 1ª linha, e o texto
    ao lado recua duas linhas.
  - Com 2, a base cai na base da 2ª linha.
  - Como os capítulos ocupam menos espaço, os livros de exemplo têm menos páginas. A cena
    `escrita` passou a achar a página em branco e o capítulo corrigido pelo conteúdo.
  - Comparação em `livros3-capitular-antes-depois.png`: 3 linhas (antes) e 2 no alto; 1,6
    (a escolhida) e 1,4 embaixo.
- **Cursor da adaga de serpente** (`assets/cursor-adaga/`, conforme o `LEIA-ME.txt`):
  - em toda a sala vale a adaga normal; sobre o que se clica, a de olhos acesos (objetos e
    livros da cena, botões, itens das listas, Restaurar exemplo);
  - a ponta da lâmina (1, 1) é o ponto do clique; 48 px, e 96 px nas telas com escala de
    200% (`image-set`);
  - continuam como eram a mão de segurar e arrastar (castiçal, livros, vista de perto) e a
    barra de texto nos campos e nas páginas do livro aberto, onde se escreve;
  - as regras estão em `src/estilo.css`, e o Vite leva as imagens para o build.
- **De perto** (botão na barra de leitura, ou Z):
  - A câmera vai para cima do livro, quase na vertical (86°), mostrando as duas páginas.
    A roda aproxima até ~9 cm do papel, mantendo parado o ponto sob o cursor, e arrastar
    leva a vista junto com o papel, sem sair de cima do livro.
  - Escrever, corrigir e virar as páginas continuam valendo. Um clique só conta ao soltar,
    se não houve arrasto.
  - O botão vira "Livro inteiro". Esc volta primeiro ao livro inteiro e só depois sai do livro.
  - De perto, o texto não balança com o mouse.
  - Ajustes em `CONFIG.leitura.perto`.
  - A altura do papel sob a câmera vem do livro aberto (`pontoSob`, que testa também as folhas
    de cima das pilhas). Sem isso, a câmera descia até a base das páginas e o plano de corte
    da câmera cortava a pilha.
  - Na barra, os rótulos não quebram mais de linha.
  - Cena de capturas `perto` (`livros3-perto-*.png`).
- **Página da direita mais plana**:
  - As folhas subiam 6 mm acima da pilha junto ao vinco e desciam de novo até a borda da
    frente. Na direita, a pilha grossa enquanto se lê, isso parecia um volume embaixo das
    páginas.
  - Agora cada lado tem a sua altura (`CONFIG.leitura.arcoPaginas`): 0,6 mm na direita, e a
    esquerda continua com 6 mm.
  - Antes e depois em `livros3-pagina-direita-antes-depois.png`.
- **Limites conhecidos**:
  - ↑ e ↓ andam pelos parágrafos do campo invisível, não pelas linhas da página.
  - Um volume que se enche escrevendo só ganha o seguinte na estante depois de recarregar.
- **Capturas**:
  - a cena nova `escrita` tira as fotos `livros3-escrita-*.png`: página em branco, assunto,
    capítulo novo, seleção, correção por confirmar, rasura, rasura da correção, pergunta ao
    sair, botão e pergunta de restaurar, reaberto;
  - `livros3-escrita-pagina.png` é a página corrigida em alta resolução, conferida igual
    depois de recarregar;
  - também grava `livros3-escrita.mp4` e `.gif`;
  - `livros3-amostras-letra.png` mostra as amostras das fontes à mão.

## Livros, fase 2 — abrir um livro (branch `livros`)

- **O caminho** (`src/leitura.js`). Clicar num livro (sem arrastar) faz o caminho todo:
  - o livro sai da estante e é levado até a mesa num arco, com a câmera atrás dele;
  - na mesa, ele se deita e a capa abre;
  - as páginas passam depressa até a última página escrita. São no máximo 10 viradas
    visíveis; num livro longo, cada uma leva um maço de folhas.
  - **Sair** (ou Esc) faz o caminho ao contrário: folheia de volta, fecha, leva o livro à
    estante e devolve a câmera à vista de antes, com o zoom que havia.
- **Botões** numa barra de couro: primeira, anterior, próxima, última, Confirmar (desligado
  até a fase 3) e Sair. Também pelo teclado: ← →, PageUp/PageDown, Home/End e Esc. O
  indicador mostra "Páginas X e Y de N".
- **O livro aberto em 3D** (`src/livro-aberto.js`), com o mesmo couro e as mesmas peças do
  livro da estante:
  - capa que gira na dobradiça e lombada que se curva;
  - guarda colada na capa e fita marcadora de seda que cai do pé;
  - duas pilhas de folhas. A espessura de cada uma mostra o quanto do volume já foi lido.
- **Páginas curvas** (`src/folha.js`, 7 testes):
  - as folhas sobem do vinco numa curva que se alarga com a espessura da pilha;
  - a folha que vira enrola a borda no começo e assenta na outra pilha.
- **Paginação** (`src/paginacao.js`, 11 testes):
  - cada capítulo é uma entrada, com o resumo seguido da crônica;
  - capítulos correm pelas páginas e cada um começa com o título "Nome - I";
  - capitular vermelha de três linhas e parágrafos justificados com recuo;
  - subtítulos em itálico e uma página em branco depois da última escrita.
- **Papel e texto** (`src/paginas.js`), desenhados em canvas com IM Fell English (regular e
  itálico):
  - papel envelhecido com manchas, fibras, bordas tostadas, mofo e a sombra do vinco;
  - o texto com um tremor leve de tinta.
  As páginas que só passam ao folhear saem em resolução menor. As texturas ficam num cache com
  as 28 últimas.
- **Fundo desfocado** (`src/desfoque.js`, um passe a mais no pós-processamento):
  - o livro fica nítido e o resto desfoca conforme a distância até a caixa do livro;
  - só a profundidade não bastaria, porque vista de cima a mesa está à mesma distância que o
    livro;
  - fora da leitura o passe fica desligado.
- Os capítulos levam a crônica (`acervo.js`, campo `cronica`), para as páginas.
- O lugar do livro na mesa (`CONFIG.leitura.naMesa`) fica longe do livro do Acervo.
- **Corrigido no caminho**:
  - O desfoque às vezes pegava o livro também. O EffectComposer alterna os dois alvos de um
    quadro para o outro, e o passe lia a profundidade do alvo errado. Agora lê a do alvo em
    que a cena acabou de ser desenhada.
  - A vela, baixa e longe, bate de raspão nas páginas. A subida do vinco ficava sem luz, com
    um corte duro. Agora as normais das páginas deitadas são puxadas para cima, como faria o
    papel de verdade (`Folha.forma`, `achatar`).
  - Uma folha é uma superfície aberta e se sombrearia sozinha. Por isso as folhas que viram
    projetam sombra e não a recebem; as deitadas recebem e não projetam (quem projeta é o
    corpo da pilha).
- **Capturas**:
  - a cena nova `leitura` tira as fotos `livros2-leitura-*.png` e grava
    `livros2-leitura.mp4` e `.gif` (com o ffmpeg);
  - na cena `interacoes`, o clique no livro tira `*-leitura.png` em vez do painel.
- **Desempenho**: 60 FPS com vsync durante a leitura, já na primeira virada. Sem vsync
  (`medir-fps.mjs`), a sala ficou igual à fase 1 medida na mesma hora: 152 FPS @1x e 98
  @2x antes, 152 e 99 depois.

## Livros, fase 1 — materiais (branch `livros`)

- **Forma feita em código** (`src/livro-geometria.js`), uma por tema e instanciada:
  - lombada arredondada com cinco nervuras em relevo e coifas no alto e no pé;
  - capas com espessura de tábua, quinas levemente arredondadas e a sobra além do miolo;
  - miolo com a frente côncava e bordas irregulares nas folhas.
  Testes conferem medidas, painéis entre as nervuras, normais e determinismo (5 testes).
- **Tamanhos novos** (escolhidos pela imagem `referencias/livros/livros-1.jpg`):
  - personagens, jogadores e facções médios e iguais;
  - locais o mais alto e um pouco mais largo;
  - lore um pouco maior que os médios e o mais grosso;
  - eventos e itens menores e mais finos.
  A ordem "tamanho" passou a ser locais, lore, facções, personagens, jogadores, eventos, itens.
- **Couro** (`src/livros.js`):
  - foto CC0 de couro (Poly Haven, Fabric Leather 02) com o grão em relevo;
  - tingido pela cor de cada tema, tirada das referências `referencias/livros/<tipo>.jpg`.
- **Desgaste**: nas quinas, bordas, nervuras e lombada o couro clareia para um tom próprio de
  cada tema (`desgaste` em `TEMAS`). As manchas são irregulares, em duas escalas.
- **Douração** desenhada em canvas (`src/decoracao-livros.js`) e aplicada como folha de ouro
  em relevo, com falhas de uso. A gravação a seco (sem ouro) fica afundada no couro.
  - Lombada: título em IM Fell English, em painéis horizontais. Os longos vão em duas
    linhas com hífen.
  - Também na lombada: "ERA" e "VOL." com o numeral romano de cada volume (um atlas de
    numerais, escolhido por instância).
  - Ainda na lombada: filetes duplos junto às nervuras, ornamento de losango com flor-de-lis
    e fileira de pontos nas pontas.
  - Capas: moldura dupla com cantoneiras. Na frente vai o emblema da categoria, o mesmo
    ícone do app (`public/emblemas/`, cópia de `assets/svg/`). Atrás, uma flor-de-lis
    pequena.
- **Papel**: bordas amareladas, com folhas visíveis, cadernos e sujeira mais forte perto das
  bordas.
- **Variação sutil entre exemplares**: brilho, tom, posição do grão e intensidade do desgaste.
  É sorteada pelo id do volume, por isso é a mesma a cada abertura.
- **Leve**:
  - uma `InstancedMesh` por tema;
  - o clique escolhe o livro por caixas invisíveis, todas numa só `InstancedMesh`;
  - as decorações são três atlas (lombadas, capas, numerais).
- **Sombras pelas caixas**: o livro detalhado (~5.000 triângulos) não projeta sombra. Quem
  projeta são as mesmas caixas do clique, que só escrevem no mapa de sombra.
  - A sombra é desenhada 7 vezes por quadro (luar e as 6 faces da vela). Com a geometria
    completa, a estante cheia passava de 10 milhões de triângulos por quadro.
  - A diferença no desenho fica só no arredondado da lombada, que o mapa de sombra não
    chega a mostrar.
- **FPS sem vsync** (`node ferramentas/medir-fps.mjs`, RTX 3060, 1920×1080). As duas versões
  foram medidas na mesma hora, porque a medida varia de uma rodada para outra:

  | cena | antes (caixas) | depois |
  |---|---|---|
  | inicial @1x | 306 | 283 |
  | inicial @2x | 103 | 99 |
  | estante cheia (252 volumes) @2x | 100 | 100 |
  | estante de perto @2x | 137 | 128 |
  | cheia de perto @2x | 156 | 125 |

  - Com vsync, todas as cenas ficam firmes em 60.
  - Na estante cheia @2x, a medida de `npm run capturas` marca 56 a 58. Ela começa logo
    depois de a sala abrir, e o primeiro segundo ainda envia texturas e atlas para a GPU.
  - Amostrada por 10 s, a estante cheia fica em 60 do segundo quadro de medida em diante.
- **Rótulo em Eventos** (decidido com o usuário): o ouro sobre o couro mostarda se lia mal na
  luz clara. O título de Eventos agora fica numa etiqueta de couro escuro, com filete de ouro.
  - A etiqueta vem do campo opcional `etiqueta` em `TEMAS`.
  - Ela é desenhada no canal alfa do atlas das lombadas.
- `src/lombadas.js` saiu: as lombadas agora fazem parte do material do livro.
- Testes: 47 no total. Os novos cobrem a geometria, a cópia dos emblemas e os tamanhos e a ordem dos temas.
- Capturas: `livros1-*`. Os close-ups ficam em `livros1-livros-*`: conjunto, lombada, capa,
  capa com luz clara e de cima.

## Visual — luz geral e tom mais perto da arte

- A sala tinha metade do brilho da arte. O forro e as vigas ficavam quase pretos, e a estante
  e o chão mal se liam. A parede da janela puxava para o vermelho, porque a vela a tingia
  inteira de laranja.
- Medição por região, comparando com a arte (brilho médio de 0 a 255). Cada região foi marcada
  na sua própria imagem, porque a câmera não tem o mesmo enquadramento:

  | região | arte | antes | agora |
  |---|---|---|---|
  | quadro todo | 45 | 24 | 48 |
  | estante | 36 | 18 | 46 |
  | parede da janela | 39 | 25 | 49 |
  | alto da parede (canto) | 29 | 15 | 33 |
  | forro | 23 | 3 | 18 |
  | chão (quase todo tapete) | 64 | 24 | 61 |

- **Rebote do luar**: uma luz nova, fria e sem sombra, no ponto onde o feixe bate no chão diante
  da estante (calculado pela janela e pela direção do luar; se a janela mudar, ele acompanha).
  Ela clareia a estante de baixo, a cadeira e o forro, e enfraquece com a distância.
- **Luz ambiente** mais baixa e neutra (era azulada): os cantos longe da janela ficam na
  penumbra, como na arte, em vez de a sala inteira clarear por igual.
- **Exposição** de 1,35 para 1,6.
- **Vela**: o alcance caiu de 6 m para 3,5 m. Ela continua aquecendo a mesa e a parede perto
  do castiçal, mas a pedra voltou ao cinza (na arte o azul é o canal mais fraco, sem o
  vermelho de antes).
- **Feixe de luar** um pouco mais denso (1,1 para 1,5), para não perder destaque na sala mais clara.
- Conta do ponto de pouso em `src/feixe.js` (`pontoDoRebote`), com 2 testes (40 no total).
  Ajustes em `CONFIG.luzes.rebote`.
- Desempenho igual: 60 FPS em 1920×1080 com pixel ratio 1 e 2, também com a estante cheia.
- Capturas: `visual6-*`.

**Ainda para depois**
- O tapete, um retângulo bege liso, agora salta aos olhos; na arte ele é escuro e ornamentado.
- A estante da arte tem pergaminhos e papéis soltos entre os livros.

## Visual — a luz ciano sai da passagem sem linha marcada

- Dava para ver uma linha reta onde a luz começava, na soleira. Eram três causas somadas:
  - o brilho diante da porta era uma folha vertical, cortada em linha reta no chão;
  - o piso da passagem usava a pedra da parede, bem mais clara que as lajes da sala;
  - a luz ficava dentro do vão e acendia o batente por igual, até a quina.
- Agora o brilho é névoa no ar, calculada como o feixe de luar (mesmo passe, meia resolução).
  Ela nasce no fundo do corredor, enfraquece até a porta, sai um pouco para a sala e some, com
  novelos lentos e um reforço rente ao chão.
- As lajes da sala continuam pela soleira e pelo corredor, sem emenda.
- A luz foi para o corredor, e o batente escurece em direção à sala. O fundo do corredor se
  dissolve na névoa, sem contorno de retângulo.
- A névoa e o luar não serrilham mais a borda dos objetos à frente deles.
- O clarão dos "laços pendentes" foi reajustado para compensar a nova posição da luz.
- Forma da névoa em `src/nevoa.js`, com testes que conferem que não há degrau em nenhuma
  direção (38 no total). Ajustes em `CONFIG.luzes.ciano.nevoa`.

## Interação — o castiçal se ergue no lugar e vai com o zoom

- Antes, ao segurar o castiçal, ele ia para um plano fixo diante da estante, a 1,2 m de onde
  estava. Para um cursor sobre a mesa, o ponto naquele plano ficava abaixo do tampo, e o
  castiçal saltava para fora da mesa e para baixo dela.
- Agora, ao segurar, ele só se ergue 15 cm, no mesmo lugar. Continua acompanhando o cursor,
  mas à mesma distância da câmera em que foi pego, e com o ponto pego sob a mão (sem salto).
- Para levá-lo até os livros: suba o cursor e use a roda. O zoom anda com a câmera e leva o
  castiçal junto; o zoom mira o que está atrás dele, não o próprio castiçal.
- Limites: nunca abaixo da altura do tampo, nem dentro das paredes ou da estante. Ao bater
  num limite, ele recua pelo raio do cursor (mais perto da câmera) em vez de escorregar para
  o lado. Ao soltar, volta ao lugar no papel, mais devagar se estiver longe.
- Ele se prende à câmera sem a paralaxe, porque o leve giro que segue o mouse o fazia
  escorregar 8 cm só de segurar.
- Conta em `src/apoios.js` (`velaNaMao`), com teste (35 no total). Ajustes em
  `CONFIG.interacao.vela`. Capturas: `*-vela-erguida`, `*-vela-na-mao`, `*-vela-de-volta`.

## Física — teias presas de verdade, castiçal sobre o mapa

**Teias de aranha**
- Eram quadrados com uma imagem de teia, girados em diagonal. A maior atravessava o canto da
  estante e terminava no ar.
- Agora são feitas de fios, cada teia presa em três pontos de superfícies reais. Entre os
  pontos de apoio correm fios quase esticados, com uma leve barriga; os raios saem do centro
  até eles, e a espiral tem falhas e espaçamento irregular, como teia velha. Os fios soltos
  caem na vertical.
  - Canto superior direito: quina da viga com a parede, canto de cima da estante e parede,
    acima da verga da passagem.
  - Junto ao teto: canto entre parede e forro, lateral da última viga e parede.
  - No pé: lateral da estante, quina do batente e chão.
- Um teste confere que nenhum fio da teia de cima entra na estante nem na viga.
- Fios finos e bem discretos (o cursor e o zoom continuam passando por eles).

**Castiçal e mapa**
- O castiçal ficava no canto do mapa, onde o pergaminho se ergue, com a base na altura do
  tampo; a borda levantada do papel atravessava a base.
- Agora o castiçal assenta sobre o papel, e o papel fica preso rente à mesa embaixo dele, como
  sob um peso. O rolo também prende o papel. Rolo e peões se apoiam na superfície do mapa.
- A conta da superfície do mapa fica em `src/apoios.js`, com testes (34 no total).

## Visual — poeira mais discreta e menos serrilhado

- Poeira da janela com metade do brilho.
- Serrilhado: a cena passa pelo pós-processamento numa textura própria, que não tinha
  antisserrilhado (o do renderer só valia para a tela final e não fazia efeito). Agora essa
  textura tem MSAA de 4 amostras (`CONFIG.render.msaa`; `?msaa=0` para comparar): bordas da
  mesa, da cadeira, das prateleiras e dos livros ficam lisas.
- O feixe de luar, calculado em meia resolução, vazava em degraus sobre a borda dos objetos à
  frente dele, como o encosto da cadeira. A junção agora respeita a profundidade, e o feixe
  fica atrás do objeto.
- Custo do MSAA em 4K: cerca de 1,3 ms por quadro (medido sem o limite de 60 FPS: ~100 FPS com
  ele, ~115 sem).

## Visual — luar, ciano e relevo da pedra

**Feixe de luar**
- O feixe deixou de ser um prisma luminoso e virou luz de verdade no ar. Para cada ponto da
  tela, o programa percorre o raio de visão e soma a luz onde o luar alcança. Isso resulta em:
  - uma réstia suave que começa na janela e vai até onde bate no chão ou na estante;
  - bordas que se abrem com a distância;
  - a sombra do caixilho dentro do feixe;
  - a parte cortada pela boca do nicho, porque a luz passa primeiro pela vidraça e depois pelo nicho.
- Mais claro olhando contra a luz, com uma variação lenta e discreta na densidade do ar.
- Calculado em meia resolução (o feixe é muito suave; não se perde nada visível).

**Poeira**
- Grãos menores e mais espaçados (650, antes 1.000), que só aparecem dentro da luz. Um grão que
  deriva para fora da réstia apaga, como na luz de verdade. De vez em quando um deles cintila.

**Luz ciano**
- Os pontinhos de ciano na parede da frente sumiram. Eram a luz de dentro da passagem atravessando
  a parede por trás e acendendo os relevos da textura. A luz que vem de trás de uma superfície
  agora não acende mais o relevo dela (vale para todas as luzes).
- A luz principal foi mais para dentro da passagem: o batente clareia por igual e mais forte.
  Um segundo ponto, fraco, diante da abertura dá o reflexo suave no chão, na quina da parede e
  na coluna da estante. Os dois acompanham o raio dos "laços pendentes".

**Relevo da pedra (parallax)**
- Paredes e chão usam o mapa de altura das texturas (parallax occlusion mapping). Em ângulo
  rasante, as pedras escondem as juntas e parecem saltar da parede, sem geometria a mais.
- Profundidade em `CONFIG.materiais` (7 cm na parede, 2 cm no chão). `?parallax=0` desliga,
  para comparar.

**Desempenho**
- Feixe e relevo custam juntos cerca de 1,3 ms por quadro em 4K (pixel ratio 2), medidos sem o
  limite de 60 FPS.
- Na medição com vsync, a versão anterior também caiu abaixo de 60 FPS na mesma hora (a máquina
  estava mais ocupada). Comparadas lado a lado, a nova fica 2 a 3 FPS abaixo dela em 4K.
- Em 1920×1080 com pixel ratio 1, segue em 60.
- 30 testes (`npm test`), 4 deles do feixe.

## Fase 4 — materiais

**Texturas de verdade**
- Pedra, chão e madeira agora são fotos tratadas do Poly Haven, de uso livre (CC0), guardadas
  no projeto (`assets/texturas/`), sem depender de internet:
  - paredes: pedra irregular ("Stone Wall");
  - chão: lajes ("Monastery Stone Floor");
  - forro e fundo da estante: tábuas gastas ("Weathered Planks");
  - vigas, poste e estrutura da estante: madeira bruta rachada ("Rough Wood");
  - mesa, cadeira e baú: madeira de mesa gasta ("Wood Table Worn").
- Cada uma tem cor, relevo (normal map) e rugosidade, então a pedra ganha volume quando o luar
  e a vela batem de lado. As fotos foram acinzentadas no material (sem editar as imagens) para
  ficar no tom da arte: a pedra vinha bege e a mesa avermelhada.
- Fonte, autores e licença de cada uma em `assets/LICENCAS.md`.
- As texturas antigas, desenhadas em código, ficaram como reserva: se uma imagem faltar, a peça
  usa a antiga sem travar. `?procedural` na URL mostra a sala com elas, para comparar
  (`capturas/fase4-antes-depois.png`).

**Pontos de troca**
- Tapete e mapa: basta pôr `tapete.jpg` e `mapa.jpg` em `public/usuario/`. Há um ajuste de brilho
  para o mapa, porque um pergaminho claro junto da vela estoura no brilho.
- Modelos glTF: mesa, cadeira, baú, castiçal, livro do Acervo, adaga e rolo podem virar modelos
  do usuário (arquivo em `public/modelos/`, indicado em `src/config.js`). O modelo entra no
  lugar da peça e mantém o nome, a posição e as interações. No castiçal, a luz e a chama vão
  para a ponta do pavio informada.
- As duas pastas têm um `LEIA-ME.txt` com as medidas e convenções.
- Conferido com arquivos de teste (`capturas/fase4-trocas.png`):
  - uma caixa vermelha no lugar do baú, que continua mostrando "Backup e histórico" ao passar o mouse;
  - um tapete e um mapa reconhecíveis no lugar dos desenhados em código.

**Técnico**
- O carregador de glTF só é baixado quando há modelo configurado.
- A sala espera as texturas antes de aparecer, para não se ver a troca.
- O desempenho se mantém: 60 FPS em 1920×1080 com pixel ratio 1 e 2, também com a estante cheia.
- 26 testes (`npm test`).

**Ainda para depois**
- A luz geral: a arte deixa a estante e o chão mais claros que o protótipo.
- O livro do Acervo e as peças da mesa ainda são formas simples, à espera de modelos.

## Fase 3 — interações

**Pontos interativos**
- Passar o mouse sobre um livro, a mesa com o mapa, o livro do Acervo, o castiçal, a passagem
  ou o baú acende um brilho suave e mostra o nome do objeto. Segurar **Espaço** destaca todos
  de uma vez (com os nomes dos objetos; os livros ganham um brilho leve).
- Clicar abre um painel provisório: no livro, o título, a era, quantos capítulos tem e a lista
  deles; na mesa, "Mapa da campanha"; no livro fechado, "Acervo"; na passagem, "Teia do
  Destino"; no baú, "Backup e histórico". Esc fecha. O visual definitivo vem depois.
- Tecla de depuração **L**: liga o estado "há laços pendentes" — de tempos em tempos a luz
  ciano crepita como um raio (dois a quatro estalos rápidos que clareiam a sala).

**Castiçal**
- Clicar e segurar pega a vela: ela acompanha o mouse diante da estante, iluminando os livros,
  e inclina um pouco com o movimento. Ao soltar, volta ao lugar num arco curto.

**Busca (Ctrl+K)**
- Um menu de couro e dourado no alto da tela. Tolera acentos, maiúsculas e pequenos erros
  ("pahndalim" acha Phandalin) e mostra as entradas mais próximas enquanto se digita; também
  acha pelos apelidos. Setas escolhem, Enter confirma.
- Ao escolher, a câmera se aproxima da estante, o volume certo desliza para fora com um brilho
  dourado e o nome da entrada aparece sobre ele. Esc (ou rolar para trás) volta à vista inicial.

**Arrumação à mão (decidido na Fase 2)**
- Arrastar um livro move o grupo inteiro do tema dentro da sua era; ao soltar, os grupos se
  reorganizam com uma transição. Fica salvo no navegador (`?arrumacao=padrao` desfaz).

**Técnico**
- Lógica da busca em `src/busca.js` e da reordenação em `src/acervo.js`, com testes (23 no
  total, `npm test`). O destaque dos livros é por instância (continua uma malha só por atlas).
- 60 FPS mantidos em 1920×1080 com pixel ratio 2, inclusive com a estante cheia.

## Fase 2 — a estante gerada por dados

**Antes da fase (ajustes pedidos)**
- Zoom com a roda do mouse: a câmera desliza na direção do ponto sob o cursor, de forma
  contínua (sem degraus) e chega bem perto da estante; afastando, volta exatamente à vista inicial.
- A poeira se espalha por todo o feixe de luar (antes se acumulava perto da janela).

**Os dados**
- `data/exemplo.json` com 8 eras e 1.793 entradas. A Primeira Era tem as 9 entradas reais do
  app (copiadas, no mesmo formato); da Segunda à Oitava são fictícias, com quantidades
  variadas — a Terceira tem 430 personagens e 215 locais, a Quinta 410 eventos — para testar
  volumes que enchem. As eras 9 a 12 ficam vazias.

**As regras**
- Cada entrada é um capítulo. Cada tema de cada era tem seus volumes; um volume leva até 200
  capítulos, em ordem de criação, e a entrada 201 abre o volume seguinte.
- Dentro da era, os volumes ficam agrupados por tema. A primeira ordem (do maior para o menor)
  formava uma "escada" estranha; o padrão passou a ser alternado — Lore, Personagens, Locais,
  Eventos, Facções, Jogadores, Itens — e há outras ordens prontas para comparar
  (`?temas=tamanho|alternado|vale|arco`, comparação em `capturas/comparacao-ordem-temas.png`).
  Decidido com o usuário: na Fase 3, os grupos de tema poderão ser arrastados à mão em cada era.
- Tamanho fixo por tema (o volume não engrossa): Lore o maior; Locais; Facções com tamanho
  próprio, entre Locais e Personagens; Personagens e Jogadores iguais; Eventos e Itens os menores.
- As eras ocupam as metades de prateleira linha a linha (era 1 no alto à esquerda, era 2 no
  alto à direita…). A ordem é uma configuração (`estante.ordemEras` em `src/config.js`), com
  outras duas prontas para testar pela URL.
- Essas regras ficam em `src/acervo.js`, separadas do 3D, com 10 testes (`npm test`).

**Os livros**
- Couro na cor de cada categoria do app, escurecida para parecer envelhecida, com nervuras,
  filetes dourados e, na lombada, a era no alto, o tema em letras empilhadas (fonte Cinzel, a
  mesma do app) e o volume embaixo. O dourado é metálico e reflete a luz.
- As lombadas são desenhadas em canvas e reunidas em um atlas; todos os livros de um atlas
  são uma única malha instanciada. Com as 12 eras cheias (252 volumes) a sala segue a
  60 FPS em 1920×1080 com pixel ratio 2.

## Fase 1 — estrutura, câmera e luz

**A sala**
- Cômodo de castelo montado com formas simples: paredes e chão de pedra, forro de tábuas com
  vigas correndo em profundidade, poste de madeira no canto esquerdo.
- Estante na parede do fundo, dividida ao meio por um montante, com seis níveis de cada lado
  (as 12 metades de nível já estão mapeadas para receber as eras na Fase 2). Os livros ainda
  são provisórios (caixas de cores variadas, desenhadas de uma vez só, para não pesar).
- Parede esquerda: janela estreita em arco, dentro de um nicho na pedra, com vidro fosco claro.
- Mesa rústica sob a janela, com o mapa em pergaminho, peões, a adaga cravada, um pergaminho
  enrolado, o castiçal com a vela acesa no canto oposto e o livro do Acervo à esquerda do mapa
  (fica na beirada do quadro, como na arte). Cadeira de espaldar alto na frente da mesa e baú
  com cintas de ferro embaixo dela.
- Parede direita: passagem de verga reta para a sala da Teia, com brilho ciano lá dentro.
- Tapete envelhecido no chão e teias de aranha no canto superior direito (e uma no pé da parede).

**Câmera**
- Posição e direção calculadas a partir da arte oficial (`ferramentas/calibrar-camera.mjs`):
  um pouco à direita do centro, na altura dos olhos, olhando em diagonal para a esquerda.
- A arte tem uma perspectiva que nenhuma câmera real reproduz por inteiro (a estante parece
  quase de frente, mas a parede esquerda foge muito). Fixei uma lente de 50° e alinhei a estante;
  janela, mesa, cadeira e passagem foram posicionadas pelos pontos da arte.
- Paralaxe leve: a câmera gira até 2° para os lados e 1° para cima/baixo seguindo o mouse.
- Ajuste pedido depois da primeira revisão: a câmera foi mais para a direita e passou a olhar
  mais para o canto entre a parede esquerda e a do fundo. Para a passagem ciano continuar no
  quadro, a câmera recuou 60 cm e a passagem foi para o fundo da parede direita, junto à estante.
- A câmera aceita ajustes pela URL para experimentar sem editar nada
  (`?cam=x,y,z&alvo=x,y,z&fov=graus`).

**Luz**
- Luar: entra só pela janela, frio, com sombra; feixe visível (volume aditivo que esmaece nas
  pontas e nas bordas) e poeira fina flutuando dentro dele.
- Vela: luz quente tremulando, com rajadas ocasionais, sombra própria e chama com brilho.
- Ciano: luz cintilante dentro da passagem, que acende a pedra do batente.
- Uma luz ambiente fria e fraca, para a sala ficar legível na penumbra, como na arte.
- Pós-processamento: tone mapping ACES, brilho (bloom) sutil só na chama e no ciano,
  vinheta e grão discreto.

**Técnico**
- Vite + three.js 0.187 pelo npm (nada de CDN). Medidas, cores e intensidades em `src/config.js`.
- Pixel ratio limitado a 2; sombras suaves; a renderização pausa quando a janela fica oculta.
- Modo de depuração com FPS (`?depurar` ou F2). Medido: 60 FPS estáveis em 1920×1080 com pixel
  ratio 1 e 2 (RTX 3060, limitado pelo vsync).
- Capturas com Playwright em `capturas/` (vista inicial, paralaxe, sobreposição e comparação
  lado a lado com a arte).

**Ainda provisório (próximas fases)**
- Livros da estante (Fase 2), interações (Fase 3), texturas de madeira e pedra (Fase 4: a pedra
  procedural atual ainda parece tijolo regular).
