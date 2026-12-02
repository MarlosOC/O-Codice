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

## Fontes (`public/fonts/`)

- **Cinzel** (Natanael Gama) e **IM Fell English** (Igino Marini) — SIL Open Font License 1.1;
  textos completos em `public/fonts/OFL-Cinzel.txt` e `public/fonts/OFL-IMFellEnglish.txt`.

## Arquivos de teste (`tests/modelos/`, `tests/imagens/`)

Gerados por `ferramentas/gerar-arquivos-de-troca.mjs` (feitos para este projeto).
