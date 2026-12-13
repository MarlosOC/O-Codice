# A interface só com as salas

Pedido (11/12/2026): substituir 100% da interface antiga pelas salas 3D. O app abre direto na
biblioteca. A camada de dados em Python fica intacta. Branch `interface-salas`.

Fases, cada uma termina com uma PARADA para aprovação:
- **0. Inventário.** Cada função da interface antiga e onde ela passa a morar.
- **1. Troca da interface.** O app abre na biblioteca, sem barra lateral, abas nem janelas
  antigas. A janela é só a moldura da cena, e F11 põe em tela cheia. O código antigo vai para
  `legacy/`.
- **2. Tela de abertura.** A constelação do emblema, com vídeo ou GIF para aprovação.

Este plano substitui as fases 3 a 6 de `docs/plano-sala-no-app.md`. Escrever de verdade nos
livros (a antiga fase 3) passa a fazer parte da fase 1 daqui, porque o formulário de nova
entrada sai.

## Andamento

- **Fase 0 (inventário): feita.** As 10 decisões abaixo foram aprovadas como recomendadas.
- **Fase 1 (troca da interface): aprovada** (com o kit Arcano Luminoso e o menu de pausa).
- **Fase 2 (tela de abertura): aprovada**, para refinar mais adiante. Vídeo em
  `prototipos/sala-3d/capturas/abertura.mp4` (e `.gif`); o que mudou está no CHANGELOG
  (`prototipos/sala-3d/CHANGELOG.md`).
- **Fechamento (13/12/2026): feito.** Testes (226 no Python, mais 1 pulado; 125 no protótipo),
  .exe novo (179,6 MB), autoteste com PDFs e mapa de exemplo e, depois, com uma cópia dos dados
  reais (sem erros de JavaScript; o JSON não muda). A sala fica pronta em ~4–5 s (~6,8 s na
  primeira vez, com o perfil vazio). A branch foi juntada à `main`.
- **A versão antiga aposentada (13/12/2026):** `legacy/` e o .exe antigo saíram do projeto
  (zip em `Documentos\Codice-backups\codice-legado-2026-12-13.zip`; continuam no histórico do git).

## Fase 0: inventário

Legenda da situação:
- **✔** já existe na sala.
- **◐** existe no protótipo, mas falta ligar aos dados do app (hoje a sala só lê).
- **✚** a fazer.
- **?** sem lugar definido: decisão do usuário.

### Janela e barra lateral (`ui/janela.py`, `ui/barra_lateral.py`)

| Função antiga | Vai para | Situação |
|---|---|---|
| Abas Scriptorium, Tomo, Teia, Biblioteca, Oráculo, Mapa | Somem. A cena ocupa a janela inteira | ✚ |
| Título do códice; duplo clique renomeia | Configurações → nome do códice. O título da janela acompanha | ✚ |
| Subtítulo "crônicas do reino" | Tela de abertura | ✚ |
| Busca da barra (filtra o Tomo e a Teia) | Ctrl+K, de qualquer lugar | ◐ já busca inscrições na biblioteca e no Observatório |
| Filtro por categoria, com contagens | A estante: cada tema tem seus volumes. O painel do volume mostra "N de 200 capítulos" | ✔ |
| + Nova entrada | Os livros: escrever na página em branco | ◐ |
| ↓ Importar sessão | Menu de pausa | ✚ |
| ✧ Laços sugeridos (N) | Porta ciano (crepita) e Observatório | ◐ |
| ⇪ Exportar backup (.json, ou .zip com os PDFs) | Baú | ✚ |
| 🕐 Histórico de versões (restaurar) | Baú | ✚ |
| ⌂ Abrir pasta dos dados | Baú | ✚ |
| ? Ajuda (Guia do Escriba) | Menu de pausa, com o texto reescrito para as salas | ✚ |
| Ao fechar: salva os dados e o mapa e devolve à fila o livro em indexação | Sair (pausa) e o × da janela | ✔ (mantido) |
| Ícone e tamanho mínimo da janela | Moldura | ✔ |

### Tomo e ficha (`ui/tomo.py`, `ui/ficha.py`)

| Função antiga | Vai para | Situação |
|---|---|---|
| Lista de cards (nome, categoria, resumo, tags) | Estante: volumes e capítulos | ✔ |
| Clique abre a ficha | Abrir o livro no capítulo (pela estante ou pelo Ctrl+K) | ✔ |
| Resumo e crônica | O texto do capítulo | ✔ |
| Tags | — | **?** |
| Laços nos dois sentidos, clicáveis | Painel da estrela no Observatório, com "Abrir no livro" | ✔ (uma era por vez) |
| Folha de personagem (PJ) | — | **?** |
| "Segundo os livros" (a camada `canon`, com citações que abrem o PDF) | — | **?** |
| Editar | Corrigir no próprio livro (rasuras) | ◐ |
| Excluir | — | **?** |
| Buscar nos livros | Oráculo (pausado) | pausado |

### Editor: Nova Inscrição e Reescrever Inscrição (`ui/editor.py`)

| Campo antigo | Vai para | Situação |
|---|---|---|
| Categoria | O livro onde se escreve | ✔ |
| Nome | O assunto novo, escolhido ao começar o capítulo | ✔ |
| Resumo e primeiro registro | O texto do capítulo | ✔ |
| Sessão/data do registro | Hoje é automática (a data de hoje). Não há como escrever "Sessão 12" | **?** |
| Outros nomes (apelidos) | — | **?** |
| Tags | — | **?** |
| Laços manuais (tipo + alvo, até para um nome ainda não cadastrado) | — | **?** |
| Laços declarados em outras entradas (só leitura) | Painel do Observatório | ✔ |
| Folha de PJ: raça, classe, terra natal, história e filiações (desde, até, nota, Encerrar) | — | **?** |

### Teia do Destino (`teia/`)

| Função antiga | Vai para | Situação |
|---|---|---|
| Constelação 3D, clique no nó, painel, "Abrir ficha completa" | Observatório, com "Abrir no livro" | ✔ |
| A busca destaca os nós | Ctrl+K no Observatório | ✔ |
| Teia 2D quando o computador não tem OpenGL 3.3 | — | **?** (a sala precisa de WebGL) |

### Laços sugeridos (`ui/sugestoes.py`)

| Função antiga | Vai para | Situação |
|---|---|---|
| Aprovar com tipo, inverter a direção, recusar | Carta de laços pendentes, ao entrar no Observatório | ◐ hoje grava só no navegador |
| Trechos das menções e sessões em comum | A mesma carta | ✔ |
| Fonte de um laço vindo dos livros, que abre o PDF na página | A carta abre o livro no Acervo | ✚ |

### Biblioteca de PDFs (`ui/biblioteca.py`, `ui/leitor.py`)

| Função antiga | Vai para | Situação |
|---|---|---|
| Lista de livros: capa, título, sigla, idioma, páginas, estado da indexação | O livro sobre a mesa (Acervo) | ✚ |
| + Adicionar livros: seletor de arquivos e tabela com título, sigla e idioma | Acervo | ✚ |
| Leitor: página, ◀ ▶, zoom, ajustar à largura, buscar no livro, PgUp/PgDn, Ctrl+F | Acervo | ✚ **?** (forma de ler) |
| Pausar, continuar e reindexar a indexação | Acervo | ✚ |
| Remover livro | Acervo | ✚ |
| Buscar em todos os livros | — | **?** (no Ctrl+K ou só no Acervo) |
| Estado do OCR | Acervo e Configurações | ✚ |
| Configurar OCR (pasta do Tesseract) | Configurações | ✚ |
| Configurar Oráculo e estado dos embeddings | Oráculo (pausado) | pausado |
| Indexação em segundo plano, retomada ao abrir | Sem interface | ✔ (mantida) |

### Oráculo (`ui/oraculo.py`, `ui/config_oraculo.py`, `ui/segundo_os_livros.py`)

Tudo fica pausado, com o código mantido: a aba de perguntas, a configuração do Ollama, "Buscar
nos livros" e "Segundo os livros". **?** Falta decidir o serviço que gera embeddings em segundo
plano (`ui/servico_semantico.py`).

### Mapa (`mapa/aba.py`, `mapa/vista.py`)

| Função antiga | Vai para | Situação |
|---|---|---|
| Escolher a imagem do mapa (a primeira vez) e trocar a imagem | A mesa com o pergaminho | ✚ |
| Ferramentas: selecionar (V), risco (R), linha (L), seta (S), texto (T), símbolo (M), borracha (B) | Mesa | ✚ **?** (forma de abrir) |
| Símbolos, 6 tintas, espessura do traço, tamanho do texto | Mesa | ✚ |
| Desfazer e refazer (Ctrl+Z/Ctrl+Y), apagar a selecionada (Delete) | Mesa | ✚ |
| Zoom +, − e 0; Espaço para arrastar | Mesa | ✚ |
| Apagar todas as marcações | Mesa | ✚ |

### O que a sala já tem e muda de lugar

| Hoje na sala | Vai para |
|---|---|
| Seletor de qualidade (Alta, Média, Baixa) fixo no canto | Configurações |
| Esc: fecha o painel, solta o foco, volta a câmera | Continua. Quando não há nada para fechar, o Esc abre a pausa |
| Tecla de depuração dos laços pendentes | Sai do app (fica só no protótipo) |
| Dica de teclas no rodapé | Fica, com "Esc pausa" |
| Painéis provisórios da mesa, do Acervo e do baú ("Aqui se abrirá…") | Trocados pelas funções de verdade |

### Menu de pausa (Esc)

- Continuar.
- Importar sessão.
- Configurações:
  - qualidade gráfica;
  - nome do códice;
  - OCR (pasta do Tesseract e estado);
  - tela cheia (o mesmo que o F11);
  - talvez a era atual (ver as decisões abaixo).
- Ajuda.
- Sair.

### O que ficou sem lugar: decisões do usuário

1. **Os campos que só o formulário tinha:** apelidos, tags, laços manuais, folha de PJ e a sessão
   do registro.
2. **Excluir uma inscrição.**
3. **"Segundo os livros":** a camada `canon` que já está nos dados, gerada pelo Oráculo.
4. **Ler os PDFs do Acervo.**
5. **Abrir o mapa da mesa.**
6. **Buscar em todos os PDFs.**
7. **A era atual:** escolher a era, dar nome e começar uma nova.
8. **Sem WebGL:** o que fazer quando o computador não roda a sala.
9. **O serviço de embeddings** enquanto o Oráculo está pausado.
10. **A moldura da janela:** com ou sem a barra de título do Windows.
