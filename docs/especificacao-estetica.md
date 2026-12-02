# Especificação: estética medieval

> Texto integral do pedido original (versão Tkinter). Na migração para Qt vale a
> intenção deste documento; onde o pedido da migração contradisser este texto, vale
> o pedido da migração.

Quero aplicar uma estética de fantasia medieval ao Códice da Campanha. NÃO recrie o projeto:
edite o codice.py existente de forma incremental e preserve tudo que já funciona.

## Antes de começar
- Crie uma cópia de segurança (codice_backup.py, ou um commit se o projeto usar git).
- Leia o codice.py inteiro para entender a estrutura atual (constantes de cor/fonte no topo,
  barra lateral, abas Lista e Rede, janelas de detalhe/edição/importação/histórico/ajuda).
- Se precisar tomar alguma decisão criativa que não esteja definida aqui, me pergunte antes.

## O que NÃO pode mudar
- Formato do JSON, local dos dados (%APPDATA%\CodiceDaCampanha), histórico de versões,
  esquema de importação, lógica de busca, física 3D e controles de câmera da rede.

## 1. Ambientação: moldura em couro escuro + conteúdo em pergaminho
Centralize todas as cores em constantes no topo do arquivo, substituindo as atuais:

Couro (barra lateral, barra de abas, faixas de título das janelas):
  COURO #2a1913 | COURO_CLARO #3b2419 (hover/item ativo) | COURO_BORDA #5a3a26
  OURO #c19a49 (destaques, botão primário) | OURO_FOSCO #8f7136
  TEXTO_COURO #ecdcb8 | TEXTO_COURO_SUAVE #b59f7a

Pergaminho (área de conteúdo, cards, janelas, campos):
  PERGAMINHO #efe2c4 (fundo) | PERGAMINHO_CARTAO #f7edd6 (cards e campos de texto)
  PERGAMINHO_BORDA #c8b083 | TINTA #3a2817 (texto) | TINTA_SUAVE #6e5a40
  TINTA_FRACA #9a8664 | LACRE #8b2a1f (excluir, erros)

- As cores de categoria atuais ficam para a Teia 3D. Crie variantes mais escuras ("tinta")
  para uso sobre pergaminho (faixa lateral dos cards, rótulo de categoria), com bom contraste:
  personagem #9a4552, local #3f7a57, evento #9a7420, faccao #4a5f9e, item #8a5a2b, lore #6c4a9a.
- A área do canvas da Teia 3D continua ESCURA (fundo #16110d, como um espelho de vidência),
  para o brilho dos nós continuar funcionando. O painel lateral da Teia fica em pergaminho.
- Barra de abas (ttk.Notebook): fundo em couro, abas inativas em couro com texto dourado,
  aba selecionada em pergaminho com texto em tinta.
- Janelas (Toplevel): corpo em pergaminho, com uma faixa superior em couro contendo o título
  em dourado.
- Cards: fundo PERGAMINHO_CARTAO, borda fina PERGAMINHO_BORDA, faixa lateral na cor "tinta"
  da categoria.
- Ornamentos discretos com caracteres Unicode (⚜ ❦ ✦) em divisórias da barra lateral e sob os
  títulos de seção. Sem texturas de imagem nesta etapa.
- Estilize scrollbars (ttk) e a lista suspensa do Combobox para combinar com o tema.
- Garanta contraste legível em todo texto (TINTA_FRACA só para metadados pequenos).

## 2. Tipografia medieval embutida
- Baixe do repositório google/fonts no GitHub (licença OFL) as fontes Cinzel (pasta ofl/cinzel)
  e IM Fell English (pasta ofl/imfellenglish), prefira arquivos estáticos se houver, e salve em
  uma pasta fonts/ no projeto junto com o OFL.txt.
- Carregue as fontes de forma privada no Windows via ctypes, ANTES de criar a janela Tk:
  gdi32.AddFontResourceExW(caminho, FR_PRIVATE=0x10, 0).
- Crie um helper resource_path() que use sys._MEIPASS quando rodar como .exe do PyInstaller.
- As constantes de fonte hoje são tuplas no nível do módulo: refatore para resolver a família
  depois que a janela existir, conferindo em tkinter.font.families() o nome real registrado.
  Se a fonte não carregar, use Georgia / Palatino Linotype como fallback, sem quebrar o app.
- Uso: Cinzel em títulos (nome do códice, abas, títulos de seção e de janelas, rótulos de bloco);
  IM Fell English em nomes de entradas, resumos e textos de crônica. Botões, campos de entrada,
  tags e a caixa de JSON continuam em Segoe UI/Consolas, para manter legibilidade.
- Atualize o build_exe.bat adicionando --add-data "fonts;fonts" ao comando do PyInstaller.

## 3. Textos temáticos (nível leve: só títulos e abas; botões continuam diretos)
- Subtítulo da barra lateral: "arquivo vivo do mundo" → "crônicas do reino"
- Aba "Lista" → "Tomo" | Aba "Rede de Conexões" → "Teia do Destino"
- Título de seção "Tudo" → "O Códice Completo" (nomes das categorias não mudam)
- Estado vazio "Nada por aqui ainda" → "Páginas em branco"
- Na ficha: rótulo "histórico" → "crônica" | "relacionados" → "laços"
- Painel da Teia: "rede de conexões" → "teia do destino" | "conectado a N" → "N laços"
- Títulos de janela: "Nova entrada" → "Nova Inscrição" | "Editar entrada" → "Reescrever
  Inscrição" | "Importar sessão" → "Crônica da Sessão" | "Histórico de versões" → "Arquivo de
  Versões" | "Ajuda" → "Guia do Escriba"
- Botões, mensagens de confirmação e caixas nativas do Windows mantêm o texto atual.
- Atualize o texto da janela de ajuda e o LEIA-ME-EXE.txt onde citarem os nomes antigos das abas.

## 4. Verificação
- Rode python codice.py e passe por todas as telas: barra lateral, Tomo (com e sem entradas),
  Teia do Destino (girar, zoom, selecionar nó), ficha, edição, importação, arquivo de versões
  e ajuda. Confirme que as fontes embutidas carregaram e que nada ficou ilegível.
- Gere o .exe com o build_exe.bat atualizado e confirme que ele abre com as fontes corretas.
- No fim, me mostre um resumo do que mudou em cada parte do código.
