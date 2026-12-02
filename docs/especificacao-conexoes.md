# Especificação: conexões (tipos de relação e laços sugeridos)

> Texto integral do pedido original (versão Tkinter). Na migração para Qt vale a
> intenção deste documento; onde o pedido da migração contradisser este texto, vale
> o pedido da migração.
>
> Decisões tomadas com o usuário durante a implementação em Tkinter:
> - Na Teia, uma linha só por par, na cor do primeiro tipo específico declarado
>   (qualquer um que não seja "ligado").
> - Na janela de sugestões, um botão "⇄ inverter" troca A e B; aprovar salva o laço em A.
> - No editor de laços, o seletor de categoria só aparece quando o nome digitado não é de
>   nenhuma entrada cadastrada.
> - No editor da entrada B, os laços declarados em outras entradas apontando para B aparecem
>   numa lista só de leitura.

Quero tornar as conexões do Códice da Campanha mais ricas. NÃO recrie o projeto: edite o
codice.py existente de forma incremental. Tudo deve rodar localmente, sem IA e sem internet.

## Antes de começar
- Crie uma cópia de segurança (codice_backup.py, ou um commit se o projeto usar git).
- Leia o codice.py inteiro. Se a estética medieval já tiver sido aplicada, siga as mesmas
  constantes de cor e fonte em tudo que criar.
- Para TESTAR, nunca use meus dados reais: rode o app com a variável de ambiente APPDATA
  apontando para uma pasta temporária, com dados de exemplo criados por você.
- Se precisar tomar alguma decisão criativa ou funcional que não esteja definida aqui,
  me pergunte antes.

## O que NÃO pode mudar
- Local dos dados, histórico de versões, busca, física 3D e câmera da Teia.
- Dados antigos precisam continuar carregando: todo campo novo é opcional, com valor padrão.

## 1. Tipos de relação
Cada item de "related" ganha um campo opcional "type". Sem tipo = "ligado" (genérico).
Defina os tipos numa constante no topo do arquivo, para eu poder editar depois:

| chave      | rótulo (A → B) | rótulo inverso (B → A) | grupo      |
|------------|----------------|------------------------|------------|
| ligado     | ligado a       | ligado a               | neutro     |
| aliado     | aliado de      | aliado de              | afeto      |
| familia    | família de     | família de             | afeto      |
| inimigo    | inimigo de     | inimigo de             | hostil     |
| membro     | membro de      | tem como membro        | hierarquia |
| lidera     | lidera         | liderado por           | hierarquia |
| governa    | governa        | governado por          | hierarquia |
| reside     | reside em      | abriga                 | lugar      |
| localizado | localizado em  | contém                 | lugar      |
| ocorreu    | ocorreu em     | palco de               | lugar      |
| possui     | possui         | pertence a             | posse      |
| participou | participou de  | contou com             | evento     |

- Cores das linhas na Teia, por grupo (sobre o fundo escuro): neutro #8a8170,
  afeto #6fa787, hostil #c9584a, hierarquia #7c8fc9, lugar #5fa3a3, posse #b98652,
  evento #c97b84. Quando um nó está selecionado, as linhas dele ficam mais grossas e
  brilhantes na própria cor do tipo, e as demais esmaecem, como já acontece hoje.
- Adicione uma pequena legenda dos grupos no painel lateral da Teia (estado sem seleção).
- Relações aparecem nos DOIS lados: a ficha de B mostra a relação declarada em A usando o
  rótulo inverso (ex: na ficha de Águas Profundas, "abriga: Larethiel"). Na ficha e no painel
  da Teia, agrupe os laços por tipo.

### Editor de laços (janela de nova entrada / edição)
- Substitua o campo de texto livre "nome:categoria" por uma lista de linhas, cada uma com:
  Combobox de tipo, Combobox da entrada alvo (com autocompletar a partir das entradas
  existentes, mostrando nome e categoria) e um botão para remover a linha.
  Um botão "+ adicionar laço" cria uma linha nova.
- Continue permitindo apontar para nomes ainda não cadastrados (escolhendo a categoria),
  como hoje, para não perder essa flexibilidade.
- Adicione também um campo opcional "Outros nomes" (apelidos, títulos, separados por
  vírgula), salvo como "aliases" na entrada. Ele é usado pela detecção de menções.

### Importação
- Aceite "type" opcional em cada item de "related" (tipo desconhecido vira "ligado") e
  "aliases" opcional em cada entrada. Ao mesclar com uma entrada existente, se o laço já
  existe como "ligado" e chega com um tipo específico, atualize para o tipo específico.
  Una os aliases sem duplicar.
- Atualize o esquema mostrado na janela de importação, o texto de ajuda e o LEIA-ME-EXE.txt.

## 2. Laços sugeridos (nunca criados sozinhos, sempre aprovados por mim)
Escreva a lógica de detecção como funções puras, separadas da interface, para poderem ser
testadas sem abrir janela.

### Detecção de menções
- Para cada entrada A, procure no resumo e no histórico os nomes e aliases de todas as outras
  entradas. Ignore maiúsculas e acentos, exija correspondência de palavra inteira e ignore
  nomes/aliases com menos de 3 letras, para evitar falsos positivos.
- Cada menção encontrada vira uma sugestão A ↔ B, com a evidência: um trecho de ~80
  caracteres ao redor da menção e a sessão daquele registro, se houver.

### Coocorrência por sessão
- Agrupe os registros do histórico pelo rótulo de sessão, normalizado (minúsculas, sem
  acentos, espaços colapsados; "Sessão 12" e "sessao 12" contam como a mesma).
- Pares de entradas que aparecem juntos em pelo menos 2 sessões (limite numa constante)
  viram sugestão, com a contagem e a lista de sessões como evidência.

### Regras comuns
- Não sugira pares que já estão conectados (em qualquer direção) nem a própria entrada.
- Se o mesmo par vier das duas fontes, mostre como uma sugestão só, com as duas evidências.
- Sugestões recusadas ficam salvas numa chave nova de nível superior no JSON
  ("dismissed_suggestions") para não reaparecerem.

### Interface
- Novo botão na barra lateral: "Laços sugeridos (N)", com N atualizado sempre que os dados
  mudarem.
- A janela lista cada sugestão com: A ↔ B (nomes e categorias), origem (menção, coocorrência
  ou ambas), evidência, um Combobox de tipo (padrão "ligado") e os botões Aprovar e Recusar.
- Aprovar adiciona o laço à entrada A e salva normalmente, passando pelo histórico de versões.
- Sugestões pendentes NÃO aparecem na Teia; só laços aprovados.

## 3. Verificação
- Teste as funções de detecção com casos que incluam acentos, maiúsculas, apelidos, nomes
  curtos, nomes dentro de outras palavras (não deve casar) e sessões com rótulos escritos de
  formas diferentes.
- Abra um JSON no formato antigo (sem "type" nem "aliases") e confirme que carrega sem erro.
- Rode o app com dados de teste e passe por: editor de laços, ficha (laços nos dois lados),
  Teia (cores, legenda, seleção), janela de sugestões (aprovar e recusar) e importação.
- Gere o .exe com o build_exe.bat e confirme que abre.
- No fim, me mostre um resumo do que mudou em cada parte do código.
