# Licenças dos recursos de terceiros

## Texturas (`assets/texturas/`)

Todas vêm do **Poly Haven** (https://polyhaven.com) e estão sob **CC0 1.0 Universal**
(domínio público: uso livre, inclusive comercial, sem exigência de crédito —
https://creativecommons.org/publicdomain/zero/1.0/). O crédito aos autores fica aqui por cortesia.

Baixadas em 02/12/2026 (JPG; cor, normal map no padrão OpenGL e "arm" = oclusão/rugosidade/metal)
e recodificadas com qualidade um pouco menor para deixar o repositório mais leve. Nenhuma outra
alteração nas imagens: o tom é ajustado no material (`CONFIG.materiais`).

| pasta | nome no Poly Haven | página | autores | resolução | uso na sala |
|---|---|---|---|---|---|
| `stone_wall` | Stone Wall | https://polyhaven.com/a/stone_wall | Charlotte Baglioni (foto), Dario Barresi (processamento) | 2K | paredes de pedra (também o mapa de altura, `_disp`) |
| `monastery_stone_floor` | Monastery Stone Floor | https://polyhaven.com/a/monastery_stone_floor | Amal Kumar | 2K | chão de lajes (também o mapa de altura, `_disp`) |
| `weathered_planks` | Weathered Planks | https://polyhaven.com/a/weathered_planks | Dimitrios Savva (foto), Dario Barresi (processamento) | 1K | forro e fundo da estante |
| `rough_wood` | Rough Wood | https://polyhaven.com/a/rough_wood | Rob Tuytel | 1K | vigas, poste e estrutura da estante |
| `wood_table_worn` | Wood Table Worn | https://polyhaven.com/a/wood_table_worn | Dimitrios Savva (foto), Rico Cilliers (processamento) | 1K | mesa, cadeira e baú |
| `fabric_leather_02` | Fabric Leather 02 | https://polyhaven.com/a/fabric_leather_02 | Rob Tuytel | 2K | couro dos livros (tingido por tema no material) |

Para o Observatório das Constelações (a Teia), baixadas em 10/12/2026, só cor, normal e "arm"
(o relevo por paralaxe não é usado lá), e recodificadas como as outras:

| pasta | nome no Poly Haven | página | autores | resolução | uso no observatório |
|---|---|---|---|---|---|
| `medieval_blocks_03` | Medieval Blocks 03 | https://polyhaven.com/a/medieval_blocks_03 | Rob Tuytel | 2K | paredes, nichos, cúpula e o entulho da abertura |
| `rock_surface` | Rock Surface | https://polyhaven.com/a/rock_surface | Amal Kumar | 2K | pedra lisa (pilares, molduras, cornijas, nervuras, sacadas, balaústres, escada) e o piso com a rosa dos ventos |

`fabric_leather_02` (baixada em 06/12/2026) foi a única alterada além da recompressão: a foto tinha
uma emenda vertical (colunas 805 a 812 de 2048). As colunas foram reordenadas (820 até o fim,
depois 0 a 800), o que tira a emenda e deixa a imagem com 2029 × 2048 px. A cor é neutralizada e
tingida no shader (`src/livros.js`), com a cor de cada tema em `src/acervo.js`.

## Emblemas (`public/emblemas/`)

Os ícones das categorias e os ornamentos são os do próprio app (`assets/svg/` na raiz do
repositório), copiados sem alteração por `ferramentas/copiar-emblemas.mjs`.

## Fontes (`public/fonts/`)

- **Cinzel** (Natanael Gama) e **IM Fell English** (Igino Marini) — SIL Open Font License 1.1;
  textos completos em `public/fonts/OFL-Cinzel.txt` e `public/fonts/OFL-IMFellEnglish.txt`.
  O itálico da IM Fell English (`IMFellEnglish-Italic.ttf`, usado nas páginas do livro aberto)
  é a mesma família e licença, copiado de `assets/fonts/imfellenglish/IMFeENit28P.ttf` do app.
- **Italianno** (Robert Leuschke, TypeSETit) — SIL Open Font License 1.1, texto completo em
  `public/fonts/OFL-Italianno.txt`. É a letra à mão das correções no livro aberto.

## Arquivos de teste (`tests/modelos/`, `tests/imagens/`)

Gerados por `ferramentas/gerar-arquivos-de-troca.mjs` (feitos para este projeto).

## Modelos 3D (`public/models/`)

`mesa.glb`, `cadeira.glb`, `bau.glb`, `castical.glb` e `adaga.glb` (15/12/2026), `livro-acervo.glb`, `pergaminho.glb`
e `peao.glb` (16/12/2026): gerados no **Tripo Studio** na conta do autor do projeto, a partir das imagens de `referencias/modelos/`.

## Transcodificador Basis (`public/basis/`)

`basis_transcoder.js` e `.wasm`, do **Basis Universal** (Binomial LLC), copiados do three.js 0.187:
licença Apache 2.0 (https://github.com/BinomialLLC/basis_universal/blob/master/LICENSE).
