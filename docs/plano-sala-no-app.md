# Plano: a sala 3D dentro do Códice

A sala 3D (biblioteca e Observatório das Constelações) é hoje um protótipo web à parte
(`prototipos/sala-3d`). Ela lê dados de exemplo ou uma cópia dos dados, e o que se escreve fica
só no navegador. Este plano a leva para dentro do app Qt, trabalhando com os dados reais.

Branch: `sala-no-app` (a partir de `teia-observatorio`). Ao fim de cada fase: `pytest` e os testes
do protótipo, capturas das telas mexidas, CHANGELOG, commit, resumo. Depois, PARAR para aprovação.

## Decisões já tomadas (11/12/2026)

- **Onde roda**: numa aba dentro do app, com QtWebEngine. Sem navegador e sem servidor.
- **Teia do Destino**: o Observatório a substitui. A Teia 3D atual (moderngl) sai. A Teia 2D
  (QPainter) fica só como reserva, para quando não houver WebGL.
- **Eras**: cada entrada ganha um campo opcional `era`; sem ele, vale a Era I. O app guarda a era
  atual, e as entradas novas entram nela. Uma entrada pode mudar de era.
- **Capítulos**: o Tomo mostra uma ficha por assunto. A ficha mostra o estado do capítulo mais
  recente e lista os capítulos anteriores.

## Regras que continuam valendo

- O JSON só ganha campos opcionais, com valor padrão: um `codice_dados.json` de hoje abre sem
  conversão. Todo salvamento passa por `dados.save_data`, que guarda a versão anterior.
- Rede: a página não acessa nada fora do app. Os arquivos vêm de um esquema próprio
  (`codice://`), e toda requisição a outro endereço é recusada.
- Laços sugeridos só viram laços com a aprovação do usuário.
- Os testes usam APPDATA temporário e dados de exemplo, nunca os dados reais.
- A cópia dos dados do usuário (`public/usuario/`) nunca entra no build. Hoje o `vite build` a
  copia para `dist/usuario/`; isso precisa sair antes de tudo.

## Fase 1: a sala numa aba (feita em 11/12/2026)

> Resultado: a aba se chama "Scriptorium", é a primeira, e o app abre nela.
> - A convivência com a Teia em OpenGL foi resolvida com o Qt Quick em OpenGL; a ordem das fases
>   não muda.
> - O .exe foi de 57,9 para 178,9 MB. A janela aparece em 3,6 s (antes, 2,0 s), e a sala fica
>   pronta em 7,1 s.
> - O desempenho no app é o mesmo do Chrome no Observatório (3,5 ms de GPU com 500 estrelas).
>   Na biblioteca, o app gasta 0,8 ms a mais de GPU.
> - O interceptador do QtWebEngine não vê todo pedido. A regra de rede vale pelas trancas do
>   Chromium (DNS desligado e proxy fechado), testadas.
> - Detalhes no CHANGELOG do protótipo.


- **Dependência**: `PySide6-Addons` (QtWebEngine) passa a fazer parte do .exe.
- **Arquivos da sala**: o `vite build` gera os arquivos da página, e o app os serve pelo esquema
  `codice://`, via `tema.resource_path()`. Assim funciona no .exe.
  - Proposta: o build roda dentro do `build_exe.bat`, que passa a precisar do Node. Os arquivos
    gerados ficam fora do git (~14 MB a cada versão, num repositório público).
- **Bloqueio de rede**: um interceptador recusa qualquer endereço que não seja `codice://`.
- **Ponte Qt ⇄ página** (QWebChannel): por enquanto, a página só avisa que está pronta e
  informa o FPS. A sala ainda usa os dados de exemplo.
- **Convivência com a Teia atual**: `app.py` hoje define o OpenGL 3.3 core para o app inteiro,
  e isso pode atrapalhar o QtWebEngine. Primeiro testo com `AA_ShareOpenGLContexts`. Se não
  resolver, a fase 5 (que tira a Teia atual) vem antes da 2.
- **Sem WebGL 2**: a aba mostra um aviso discreto, no lugar de uma tela preta.
- **Autoteste**: `CODICE_AUTOTESTE` passa a conferir se a sala carregou e se há WebGL 2.
- **Medir, antes e depois**: tamanho do .exe, tempo de abertura, memória e FPS na aba. A
  referência é o protótipo no Chrome: 60 fps com 500 estrelas na qualidade Alta. O WebGL do
  QtWebEngine passa pelo ANGLE, e o cronômetro de GPU (`?gpu`) pode não existir nele.
- **Perguntar nesta fase**:
  - o nome da aba da sala;
  - se o app abre nela ou continua abrindo no Tomo.
- PARAR com as medidas e as capturas da aba.

## Fase 2: os dados reais, só leitura (feita em 11/12/2026)

> Resultado: no app, a sala mostra os dados do códice, lidos pela ponte, e acompanha cada
> salvamento sem recarregar a página.
> - Decidido nesta fase: a Era I se chama "Primeira Era". Até a fase 3, escrever nos livros e
>   decidir laços ficam desligados no app, com um aviso curto.
> - `codice/eras.py`: os campos opcionais e os capítulos, com paridade com o JS da sala.
> - Sincronia, com 1.793 inscrições: 5 ms quando só muda texto; ~100 ms quando surge ou some um
>   volume (as malhas da estante são refeitas). Com um livro aberto, a estante espera ele
>   fechar. A constelação se refaz com as estrelas onde estavam.
> - Ponto fraco, que já existia: salvar com 1.793 inscrições leva ~2,7 s, quase tudo para
>   refazer as fichas do Tomo. Isso também atrasa a sala ao abrir (7,0 s, contra 4,3 s com o
>   APPDATA vazio), porque os arquivos dela são servidos pela mesma thread. A fase 4 mexe no
>   Tomo e pode resolver.

- **`dados.py`**: os campos opcionais novos, cada um com seu padrão.
  - Nas entradas: `era` (1), `assunto` (o id da própria entrada), `historico` (lista vazia).
  - Na raiz: `eras` (só a Era I) e `era_atual` (1).
  - Testes: um JSON antigo abre sem conversão e é salvo sem perder nada.
- **Capítulos**, em funções puras de Python: os capítulos de cada assunto, em ordem, e o estado
  atual (o capítulo mais recente). Um teste de paridade compara com `acervo.js` e `escrita.js`.
- **A sala passa a ler os dados reais pela ponte**. No app, `?dados=usuario` e o exemplo saem de
  cena. No protótipo solto, continuam como estão.
- **Sincronia**: o que muda no Tomo chega à sala, que reorganiza a estante e a constelação sem
  recarregar a página.
- PARAR com capturas da sala com dados de exemplo, que imitam os reais.

## Fase 3: escrever de verdade

- **Gravação**: escrever e confirmar no livro grava nos dados, por `dados.save_data`, com versão
  no histórico.
  - Os capítulos novos entram na era atual.
  - As correções guardam o `historico`, de onde saem as rasuras.
- **A página nunca grava sozinha**. Ela manda à ponte o que mudou, com os ids. O Python acha a
  entrada pelo id (como `JanelaPrincipal._original`), aplica a mudança e salva.
- **Laços do Observatório**:
  - Confirmar grava o laço nos dois lados, como em "Laços sugeridos".
  - Recusar grava em `dismissed_suggestions`, e o laço some também da tela do app.
  - Os laços vindos dos livros (`sugestoes_livros`) entram no mesmo fluxo.
- **O que não é dado da campanha** fica no armazenamento da própria página, num perfil do
  QtWebEngine em `%APPDATA%\CodiceDaCampanha\sala\`: arrumação da estante, era vista e
  qualidade.
- **Abrir no livro**: da ficha do Tomo, leva a sala ao capítulo mais recente do assunto.
- PARAR com o vídeo de uma escrita e de uma confirmação de laço, e o arquivo de dados antes e
  depois.

## Fase 4: eras e capítulos no Tomo

- **Eras**: criar, renomear e escolher a era atual, e mudar uma entrada de era pela ficha.
- **Tomo**: uma ficha por assunto, com o estado do capítulo mais recente e os capítulos
  anteriores em ordem.
- **Busca**: `dados.entry_matches` não muda. O agrupamento acontece depois, sobre os resultados:
  um assunto aparece se algum capítulo dele bate com a busca.
- **Importação**: `find_entry` acha pelo nome e pela categoria. Com vários capítulos de um mesmo
  assunto, ela precisa escolher o capítulo mais recente.
- **Perguntar nesta fase**:
  - onde fica o controle das eras;
  - se a "Nova Inscrição" sobre um assunto que já existe abre um capítulo novo ou edita o atual.
- PARAR com as capturas do Tomo e da ficha.

## Fase 5: o Observatório vira a Teia do Destino

- **A aba "Teia do Destino"** mostra a mesma página da sala, já no Observatório. É uma página só,
  com uma vista só, para não dobrar a memória nem o WebGL.
- **O que sai**:
  - `teia/gl.py`, `shaders.py`, `camera.py` e `painel.py`, se só a Teia 3D os usar;
  - o formato OpenGL de `app.py`;
  - o `moderngl`, de `requirements.txt` e do `.spec`.
- **O que fica**: `teia2d.py`, `interacao.py` e `fisica.py`, como reserva sem WebGL. A física
  continua com o teste de paridade com o JS.
- **Autoteste e `CODICE_TEIA_2D`** passam a valer para a nova Teia.
- PARAR com as capturas da Teia nova e da reserva 2D.

## Fase 6: empacotamento

- **`empacotamento/codice.spec`**:
  - o QtWebEngine, com `QtWebEngineProcess.exe` e os recursos;
  - só os idiomas pt-BR e en;
  - as exclusões comentadas, como já são as do Qt e do numpy.
- **`build_exe.bat`**: `npm ci`, `vite build`, os testes (`pytest` e `npm test`) e o .exe. Se o
  .exe em `dist\` estiver aberto, gerar em `dist_novo`.
- **Medidas finais**: tamanho, tempo de abertura (hoje 3–4 s) e FPS no .exe. Se o tempo de
  abertura pesar, avaliar formas de cortar.
- **Documentação**: CLAUDE.md e INSTALACAO.md, com a nova arquitetura e as regras da sala.
- PARAR com as medidas.

## Riscos conhecidos

- **Tamanho e abertura**: o .exe deve passar de ~55 MB para ~150 MB. Como é um arquivo só, tudo é
  extraído a cada vez que o app abre. Estimo de 6 a 8 s; a fase 1 mede.
- **FPS no QtWebEngine**: o WebGL do QtWebEngine pode ficar abaixo do Chrome. Nesse caso, os
  níveis de qualidade já existentes são a primeira saída.
- **Duas fontes de verdade**: o Tomo e a sala podem mexer na mesma entrada. A regra é que só o
  Python grava, sempre pelo id, e a sala recebe o estado novo a cada salvamento.
