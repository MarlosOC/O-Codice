# Sala 3D — protótipo da tela inicial do Códice

Protótipo SEPARADO do app (não lê nem altera os dados do Códice). Vite + three.js,
tudo instalado pelo npm: roda sem internet.

## Rodar
```
cd prototipos\sala-3d
npm install          # só na primeira vez
npm run dev          # abre em http://localhost:5173
```

## Parâmetros na URL
| parâmetro | efeito |
|---|---|
| `?depurar` | contador de FPS, tempo por quadro, draw calls (também com **F2**) |
| `?referencia` ou `?referencia=0.3` | sobrepõe a arte oficial (`referencias/sala-v1.1.jpg`) com a opacidade dada |
| `?t=3` | congela o tempo (vela, ciano, poeira) — capturas reprodutíveis |
| `?claro` | luz forte para inspecionar a geometria |
| `?cam=1.05,1.45,2.3&alvo=-1.05,1.33,-3&fov=50` | experimenta outra câmera sem editar o config |
| `?ordem=coluna-esquerda-primeiro` | outra ordem das eras nas prateleiras (também `de-baixo-para-cima`) |
| `?estresse` | as 12 eras cheias (252 volumes), para medir desempenho |
| `?arrumacao=padrao` | apaga a arrumação feita à mão (grupos de tema arrastados) |
| `?procedural` | volta às texturas desenhadas em código (para comparar com as CC0) |
| `?parallax=0` | desliga o relevo da pedra (`?parallax=2` dobra a profundidade) |
| `?msaa=0` | desliga o antisserrilhado (o padrão vem do nível de qualidade: 4, 2 ou 0 amostras; também 8) |
| `?qualidade=media` | abre num nível de qualidade (`alta`, `media`, `baixa`) sem guardar a escolha |
| `?gpu` | mede o tempo de GPU de cada passe do pós-processamento (`window.__sala.gpu`) |
| `?modelo=bau:modelos/bau.glb` | experimenta um modelo glTF no lugar de uma peça (pode repetir) |
| `?imagem=tapete:caminho.jpg` | experimenta uma imagem no tapete ou no mapa (`mapa:`) |
| `?observatorio` | abre direto no Observatório das Constelações (a Teia), sem passar pela biblioteca |
| `?observatorio&referencia` | sobrepõe a arte do observatório (`referencias/teia/teia-conceito.jpeg`) |
| `?semvolume` / `?semleve` / `?sembloom` / `?semfoco` / `?semraios` / `?semcor` | no observatório, desliga o ar inteiro (feixe e névoas), só a névoa leve, o bloom, a profundidade de campo, os raios da abertura ou a correção de cor, para depurar |
| `?dados=usuario` | os livros e a constelação usam a cópia dos dados do app em `public/usuario/codice_dados.json` (fora do git), como uma era só; o que se escreve nos livros não é salvo |
| `?estrelas=500` | a constelação com uma campanha fictícia de 500 entradas (para medir o desempenho) |
| `?era=3` | a constelação abre nessa era (sem ele: a última vista, ou a última era) |
| `?semabertura` | abre sem a tela de abertura (a constelação do emblema). Ela também fica desligada com `?t=`, `?observatorio` e no Playwright (ali, `?abertura` a liga) |
| `?abertura=video` | a abertura quadro a quadro, comandada por `window.__abertura.desenharEm(t)` (usado por `ferramentas/video_abertura.py`) |
| `?aberturaSemWorker` | desenha a abertura na própria página, sem o Worker (para comparar) |
| `?pendentes=depois` | entra no observatório sem a carta dos laços pendentes (para as capturas) |

## Controles
| ação | efeito |
|---|---|
| passar o mouse | brilho suave e nome do objeto |
| **Espaço** (segurado) | destaca todos os pontos interativos |
| clicar num livro | ele sai da estante, vai até a mesa e abre na última página escrita (leitura) |
| na leitura: botões, **← →**, **PageUp/PageDown**, **Home/End** | página anterior, próxima, primeira, última |
| na leitura: clicar na página em branco (ou abaixo do último capítulo) | capítulo novo: escolher o assunto (um do livro ou novo) e escrever |
| na leitura: clicar num capítulo | corrigir o texto (as palavras removidas saem riscadas; as novas, à mão) |
| na leitura: De perto (ou **Z**) | câmera acima do livro; a **roda** aproxima na direção do cursor e **arrastar** move a vista; Livro inteiro (Z ou Esc) volta |
| na leitura: Confirmar | salva o capítulo novo e as correções (no navegador) |
| na leitura: **Esc** ou Sair | fecha o livro e o devolve à estante, pelo mesmo caminho (com algo não confirmado, pergunta antes); escrevendo, o primeiro Esc só para de escrever |
| Restaurar exemplo (canto inferior direito) | apaga o que foi escrito nos livros e as decisões sobre laços, e volta aos dados de exemplo |
| clicar na mesa, no livro do Acervo, na passagem ou no baú | painel provisório |
| clicar na passagem ciano | a câmera atravessa a porta até o Observatório das Constelações |
| no observatório: arrastar | gira a câmera em volta da constelação |
| no observatório: roda do mouse | aproxima e afasta (com limites que mantêm a sala à vista) |
| no observatório: clicar numa estrela | a câmera voa até ela, os fios dela viram raios ciano e o resto apaga; o painel mostra o resumo e os laços por tipo (clicar num nome vai até essa estrela) |
| no observatório: Abrir no livro | volta à biblioteca e abre o livro no capítulo mais recente do assunto |
| no observatório: **Ctrl+K** | busca uma estrela; as achadas brilham e mostram o nome, Enter voa até a primeira |
| no observatório: I, II, III… (barra) | troca a era da constelação |
| Qualidade: Alta · Média · Baixa (canto de baixo da biblioteca; barra do observatório) | troca o nível de qualidade das duas salas na hora; fica guardado no navegador |
| no observatório: **Esc** | solta a estrela escolhida; sem escolhida, volta à biblioteca |
| no observatório: Voltar à biblioteca ou clicar no arco ciano da entrada | volta à biblioteca pelo mesmo caminho |
| passagem ciano crepitando | há laços sugeridos: ao entrar, uma carta pede Confirmar, Recusar ou Decidir depois, um de cada vez; os confirmados são tecidos na constelação |
| clicar e segurar o castiçal | ergue o castiçal; ele segue o cursor e a roda o leva até os livros; ao soltar, ele volta |
| arrastar um livro | move o grupo do tema dentro da era (salvo no navegador) |
| **Ctrl+K** | busca (tolera acentos e pequenos erros); Enter leva até o livro |
| **Esc** | fecha o painel ou a leitura / volta à vista inicial |
| roda do mouse | zoom suave na direção do cursor; afastando, volta à vista inicial |
| **L** (depuração) | liga/desliga o crepitar da passagem à mão |
| **F2** (depuração) | contador de FPS |

## Dados e testes
- `data/exemplo.json`: eras com entradas fictícias no formato do app. A era 1
  (`ferramentas/primeira-era-ficticia.json`) tem poucas entradas completas, com laços,
  crônica e ficha de jogador. Refazer: `node ferramentas/gerar-exemplo.mjs`. Com
  `--real <codice_dados.json>`, a era 1 recebe as entradas reais do app, só para olhar no
  computador: o repositório é público, não faça commit disso.
- `src/acervo.js`: regras da estante (capítulo = entrada, volume por tema, até 200 capítulos,
  tamanhos por tema, ordem dos temas e das eras, reordenação à mão), sem three.js.
- `src/busca.js`: busca tolerante (acentos, maiúsculas, letras trocadas/faltando), sem DOM.
- `src/escrita.js`: escrever e corrigir capítulos, sem DOM: comparação palavra a palavra,
  histórico (`historico`, campo opcional), rasuras, capítulo novo (`assunto`, campo opcional) e
  o que fica salvo no navegador (`codice-sala3d:escrita`). `src/rasura.js`: o rabisco da rasura.
- `src/modelos.js`: troca de peças por modelos glTF.
- A Teia: uma constelação por era, uma estrela por assunto (os capítulos de um assunto somam os
  laços). As eras 2 a 8 do exemplo têm laços fictícios e alguns laços sugeridos plantados (13
  pendentes ao todo). `src/teia-dados.js` monta a teia, o painel e as decisões, sem DOM;
  `src/lacos-pendentes.js` guarda as decisões no navegador (`codice-sala3d:lacos`, ou
  `codice-sala3d:lacos:usuario` com `?dados=usuario`). A detecção (menções e sessões em
  comum) é a do app, com teste de paridade com o Python dele.
- Testes: `npm test`.

## Trocar texturas, imagens e modelos (Fase 4)
- **Madeira e pedra**: texturas CC0 do Poly Haven em `assets/texturas/<nome>/` (fonte, autores e
  licença em `assets/LICENCAS.md`). Escala, giro do veio, tom, saturação e relevo de cada
  material em `CONFIG.materiais`. Para usar outra textura: nova pasta com
  `<nome>_diff.jpg`, `<nome>_nor_gl.jpg`, `<nome>_arm.jpg` e o nome no config.
- **Tapete e mapa**: ponha `tapete.jpg` e `mapa.jpg` em `public/usuario/` (instruções no
  `LEIA-ME.txt` da pasta). Sem eles, ficam os desenhados em código.
- **Modelos glTF**: ponha o `.glb` em `public/modelos/` e indique a peça em `CONFIG.modelos`
  (mesa, cadeira, baú, castiçal, livro do Acervo, adaga, rolo, peão, bandeira, pedra com runa). Convenções no `LEIA-ME.txt`
  da pasta. O modelo herda posição, nome e interações da peça.
- **Modelos da sala** (mesa, cadeira, baú, castiçal, adaga, livro do Acervo, pergaminho, peão): os `.glb` de `public/models/`, no git.
  Os originais do Tripo ficam em `referencias/modelos/originais/` (fora do git); para refazer,
  `node ferramentas/converter-modelos.mjs [bau mesa ...]` (texturas em KTX2, geometria em Meshopt).
- Arquivo que falta ou falha não trava a sala: volta a peça/textura feita em código.

## Capturas
```
npm run capturas                                # todas, em capturas/fase1-*.png
node ferramentas/capturas.mjs --prefixo fase2   # outro prefixo
node ferramentas/capturas.mjs --cenas inicial,comparacao
```
Gera a vista inicial, os dois extremos da paralaxe, a sobreposição com a arte, um lado a lado
(`*-comparacao.png`), a estante de perto, as interações, os materiais de perto com o antes/depois
(`*-antes-depois.png`), os pontos de troca (`*-trocas*.png`, com os arquivos de teste de
`ferramentas/gerar-arquivos-de-troca.mjs`) e mede o FPS em 1920×1080 com pixel ratio 1 e 2.

A cena `livros` (`--cenas livros`) tira os close-ups dos livros: o conjunto, a lombada, a capa
(também com a luz clara) e de cima.

A cena `leitura` (`--cenas leitura`) fotografa cada momento da leitura (sair da estante, viagem,
abrir folheando, ler, virar, fechar, voltar) e grava um vídeo do caminho todo:
`*-leitura.mp4` e `*-leitura.gif` com o ffmpeg (no PATH ou em `FFMPEG=caminho`); sem ele, fica o
`.webm` do Playwright.

A cena `perto` (`--cenas perto`) fotografa a vista de perto: de cima, aproximada pela roda e
arrastada.

A cena `escrita` (`--cenas escrita`) escreve um capítulo novo, corrige outro duas vezes (rasura
e rasura da correção), sai com uma alteração pendente, recarrega, reabre e restaura o exemplo;
fotos `*-escrita-*.png`, a página corrigida em alta resolução e o vídeo `*-escrita.mp4`/`.gif`.

`node ferramentas/medir-fps.mjs [--rotulo antes]` mede o FPS sem o limite do vsync (para comparar
versões: com o limite, tudo que cabe em 16 ms marca 60).

`node ferramentas/medir-fps-observatorio.mjs [--rotulo antes] [--query qualidade=media] [--cenas 500]
[--dpr 1,2]` faz o mesmo no Observatório (era II, 500 estrelas paradas, girando e com uma escolhida,
787 estrelas) e mostra o tempo de GPU de cada passe (`?gpu`), que é o número para comparar: o
intervalo entre quadros pela CPU oscila.

Observatório: `node ferramentas/capturas-observatorio.mjs [--prefixo teia1] [--cenas ...]`
(padrão: `capturas/teia1-*`). Cenas: `comparacao` (lado a lado com a arte e a sobreposição),
`orbita` (quatro ângulos), `detalhes` (nicho, sacada, escada, rosa dos ventos, anéis, tocha,
abertura), `travessia` (fotos da ida e da volta e o vídeo `*-travessia.mp4`/`.gif`), `fps`
(1920×1080, parado e girando), `pos` (quatro vistas do pós-processamento; com `--antes <pasta de
uma versão antiga do protótipo>` monta `*-antes-depois.png`), `qualidade` (os três níveis pelo
seletor e a biblioteca) e `foco` (vídeo da profundidade de campo).
Cenas da constelação: `constelacao` (1920×1080: a vista da arte, o centro, de perto, de lado e
com 500 estrelas), `pulsos` (seis fotos de perto) e `organizando` (o vídeo
`*-organizando.mp4`/`.gif`: a constelação se arrumando, os pulsos e a respiração). O `fps`
também mede com 500 e 787 estrelas e com uma estrela escolhida.
Cenas da interação: `selecao` (passar o mouse, escolher, ir à vizinha pelo painel, buscar, nomes
de perto, abrir no livro; fotos e o vídeo `*-selecao.mp4`/`.gif`) e `confirmacao` (da
biblioteca: a passagem crepitando, a carta dos laços, os fios tecidos e a constelação
rearrumada; fotos e o vídeo `*-confirmacao.mp4`/`.gif`). Com os dados reais, use `--query dados=usuario --saida
capturas-reais` (a pasta fica fora do git).

`node ferramentas/calibrar-camera.mjs [fov]` recalcula a câmera a partir de pontos medidos na arte
e retroprojeta janela, mesa, cadeira e passagem (foi assim que a composição foi alinhada).

## Onde ajustar
- `src/config.js` — TODAS as medidas (metros), cores, intensidades, câmera, pós-processamento.
- `src/materiais.js` — ponto único das texturas (madeira, pedra, tapete, mapa); ajustes no config.
- `src/acervo.js` (TEMAS) — tamanho, cor do couro, cor do desgaste, emblema e título de lombada
  de cada tema.
- Livros: `src/livro-geometria.js` (a forma, feita em código: lombada curva com nervuras,
  capas, miolo com bordas irregulares; com testes), `src/decoracao-livros.js` (douração e
  gravação a seco desenhadas em canvas: lombadas, capas com o emblema, numerais romanos) e
  `src/livros.js` (instâncias por tema, o shader do couro e do papel, a escolha pelo clique).
  Ajustes em `CONFIG.livros` (couro, variação entre exemplares, desgaste, ouro, papel).
  Os emblemas ficam em `public/emblemas/` (copiados de `assets/svg/` do app por
  `node ferramentas/copiar-emblemas.mjs`; um teste confere se estão iguais).
- Leitura (livro aberto na mesa): `src/leitura.js` (o caminho: sair da estante, levar, abrir,
  folhear, voltar; a câmera e os botões), `src/livro-aberto.js` (o livro aberto em 3D: capas,
  pilhas cuja espessura mostra o quanto se leu, folhas que viram, guarda, fita),
  `src/folha.js` (a curva das páginas junto ao vinco e a folha virando; com testes),
  `src/paginacao.js` (capítulos em páginas: títulos "Nome - I", capitular, parágrafos
  justificados, página em branco no fim; com testes), `src/paginas.js` (o papel envelhecido e
  o texto, desenhados em canvas: letra à mão, rasuras, cursor e seleção) e `src/desfoque.js`
  (o fundo desfocado, com o livro em foco). Escrever e corrigir: `src/escrever.js` (cliques
  nas páginas, campo invisível, caixa do assunto, confirmar, perguntar ao sair).
  Ajustes em `CONFIG.leitura` (lugar na mesa, câmera, tempos, papel, margens, tinta, tinta e
  tamanho da letra à mão, cor da seleção, fita, desfoque).
- Um módulo por parte: `sala`, `estante`, `livros`, `mesa`, `luzes`, `particulas`,
  `camera`, `pos`, `depuracao`.
- Feixe de luar: `src/feixe.js` (onde o luar alcança: janela, nicho, caixilho; JS + GLSL, com
  testes) e `src/volume.js` (o volume no ar, um passe de pós-processamento em meia resolução).
  Ajustes em `CONFIG.luzes.feixe` (densidade, borda suave, espalhamento) e `CONFIG.poeira`.
- Névoa ciano da passagem: `src/nevoa.js` (a forma; JS + GLSL, com testes), somada no mesmo passe
  de `src/volume.js`. Ajustes em `CONFIG.luzes.ciano.nevoa`.
- Luz geral: exposição em `CONFIG.render.exposicao`, luz ambiente em `CONFIG.luzes.ambiente` e o
  rebote do luar (o ponto onde o feixe bate no chão, `pontoDoRebote` em `src/feixe.js`) em
  `CONFIG.luzes.rebote`. O rebote é quem clareia a estante e o forro; a ambiente fica baixa para
  os cantos continuarem escuros.
- Observatório das Constelações (a Teia), uma cena à parte, montada em segundo plano depois que
  a biblioteca fica pronta. Ajustes em `CONFIG.observatorio` (vãos, nichos, sacadas, escada,
  cúpula e abertura, piso, materiais, anéis e suas frases, câmera, luzes, névoa, feixe, céu).
  - `src/obs-forma.js`: a geometria de referência, sem three.js (vãos, pilares, a cúpula, a borda
    rompida da abertura, por onde o luar entra, e as lajes do piso; JS + GLSL, com testes).
  - `src/observatorio.js`: a sala (paredes com arcos e nichos, sacadas com balaustrada, escada,
    pilares, cúpula nervurada com a abertura, arandelas, objetos dos nichos).
  - `src/obs-materiais.js`: pedra triplanar (sem UV) e o piso com as juntas e a rosa dos ventos
    gravada. `src/runas.js`: o futhark antigo e a transliteração do português (com testes).
  - `src/aneis.js`: os três anéis de latão com as runas vazadas (não bloqueiam cliques).
  - `src/ceu.js` (estrelas e Via Láctea), `src/obs-luzes.js` (luar, tochas, ciano da entrada),
    `src/obs-volume.js` (feixe de luar, névoa baixa e a névoa leve da sala, em meia resolução).
  - O pós-processamento (`src/obs-pos.js`, ajustes em `CONFIG.observatorio.pos`): os passes em
    ordem, sem o EffectComposer; `src/obs-brilho.js` (bloom seletivo: a máscara no alfa,
    `marcarBrilho`), `src/obs-foco.js` (profundidade de campo na estrela escolhida, com a
    distância da constelação num passe à parte), `src/obs-raios.js` (raios da abertura) e o
    acabamento (ACES, correção de cor, vinheta e grão) no próprio `obs-pos.js`.
- A tela de abertura (`src/abertura/`, ajustes em `CONFIG.abertura`): `emblema.json` (as
  estrelas e as ligações do emblema), `desenho.js` (a linha do tempo e o desenho em canvas 2D,
  com testes), `trabalhador.js` (o Worker que desenha num OffscreenCanvas) e `abertura.js` (a
  camada, o título, o pular e o aviso de "pronta", que leva os pontos da poeira do luar).
- Níveis de qualidade (as duas salas): `CONFIG.qualidade` e `src/qualidade.js` (com testes);
  o seletor é `criarSeletorQualidade` em `src/interface.js`. `src/cronometro-gpu.js` mede a GPU
  com `?gpu`.
  - `src/obs-camera.js` (órbita com limites e o voo até uma estrela) e `src/travessia.js` (a
    passagem entre as salas, nos dois sentidos, e os controles do observatório).
  - `src/obs-teia.js`: a interação com a constelação (escolher, painel de pergaminho, nomes,
    busca, seletor de eras, a carta dos laços pendentes). Ajustes em
    `CONFIG.observatorio.constelacao.selecao`, `.nomes` e `.tecer`.
  - A constelação (`CONFIG.observatorio.constelacao`): `src/constelacao.js` (estrelas, fios e
    pulsos, instanciados; a leitura dos dados), `src/constelacao-forma.js` (tamanho das estrelas,
    física para metros, respiração; com testes), `src/teia-fisica.js` (a física do app),
    `src/teia-dados.js` (as entradas viram estrelas e fios),
    `src/deteccao.js` e `src/modelo.js` (os laços, as categorias e os tipos do app) e
    `src/teia-exemplo.js` (a campanha fictícia de `?estrelas=N`). `tests/teia.test.mjs` compara os laços e a
    física com o Python do app quando o `.venv` dele existe.
  - `src/obs-poeira.js`: a poeira cintilante, calculada na GPU (`CONFIG.observatorio.poeira`).

## Eixos
x: da parede da janela (esquerda) para a da passagem (direita) · y: altura · z: da estante
(fundo, negativo) para a câmera.
