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

## Controles
| ação | efeito |
|---|---|
| passar o mouse | brilho suave e nome do objeto |
| **Espaço** (segurado) | destaca todos os pontos interativos |
| clicar num livro | painel provisório com título, volume e capítulos |
| clicar na mesa, no livro do Acervo, na passagem ou no baú | painel provisório |
| clicar e segurar o castiçal | leva a vela diante da estante; ao soltar, ela volta |
| arrastar um livro | move o grupo do tema dentro da era (salvo no navegador) |
| **Ctrl+K** | busca (tolera acentos e pequenos erros); Enter leva até o livro |
| **Esc** | fecha o painel / volta à vista inicial |
| roda do mouse | zoom suave na direção do cursor; afastando, volta à vista inicial |
| **L** (depuração) | liga/desliga "há laços pendentes" (o ciano crepita como um raio) |
| **F2** (depuração) | contador de FPS |

## Dados e testes
- `data/exemplo.json`: eras com entradas no formato do app. A era 1 tem as entradas reais
  (copiadas uma vez); as outras são fictícias. Refazer: `node ferramentas/gerar-exemplo.mjs`.
- `src/acervo.js`: regras da estante (capítulo = entrada, volume por tema, até 200 capítulos,
  tamanhos por tema, ordem dos temas e das eras, reordenação à mão), sem three.js.
- `src/busca.js`: busca tolerante (acentos, maiúsculas, letras trocadas/faltando), sem DOM.
- Testes das duas: `npm test`.

## Capturas
```
npm run capturas                                # todas, em capturas/fase1-*.png
node ferramentas/capturas.mjs --prefixo fase2   # outro prefixo
node ferramentas/capturas.mjs --cenas inicial,comparacao
```
Gera a vista inicial, os dois extremos da paralaxe, a sobreposição com a arte, um lado a lado
(`*-comparacao.png`) e mede o FPS em 1920×1080 com pixel ratio 1 e 2.

`node ferramentas/calibrar-camera.mjs [fov]` recalcula a câmera a partir de pontos medidos na arte
e retroprojeta janela, mesa, cadeira e passagem (foi assim que a composição foi alinhada).

## Onde ajustar
- `src/config.js` — TODAS as medidas (metros), cores, intensidades, câmera, pós-processamento.
- `src/materiais.js` — ponto único das texturas (madeira, pedra, tapete, mapa).
- `src/acervo.js` (TEMAS) — tamanho, cor do couro e texto de lombada de cada tema.
- Um módulo por parte: `sala`, `estante`, `livros` + `lombadas`, `mesa`, `luzes`, `particulas`,
  `camera`, `pos`, `depuracao`.

## Eixos
x: da parede da janela (esquerda) para a da passagem (direita) · y: altura · z: da estante
(fundo, negativo) para a câmera.
