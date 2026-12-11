# Instalar o Códice da Campanha do zero (computador formatado)

Guia para reinstalar tudo num Windows 10/11 recém-formatado: o programa, os seus dados, o
Oráculo (Ollama + modelos) e o OCR (Tesseract). Leve uns 30–60 minutos.

---

## 0. ANTES de formatar — o que guardar

O formatador apaga o disco **C:**. Os seus dados do Códice ficam no C:, então:

| O quê | Onde está hoje | O que fazer |
|---|---|---|
| **Seus dados** (campanha, histórico de versões, biblioteca de PDFs, configurações) | `%APPDATA%\CodiceDaCampanha` (C:) | Compacte a pasta num `codice_dados_AAAA-MM-DD.zip` e **guarde fora do computador** (nuvem ou HD externo) |
| **O projeto** (código, documentos, histórico do git) | a pasta onde você o clonou | Está no GitHub; se tiver mudanças sem commit, compacte a pasta também |
| **Modelos do Ollama** (~7 GB) | a pasta de `OLLAMA_MODELS` (ex.: `D:\Ollama\modelos`) | Se estiverem em outro disco, **não precisam de backup** quando você formata só o C: |
| Livros em PDF que você adicionou | dentro do zip dos dados (`biblioteca\livros`) | — |

> Se for formatar **também o D:**, copie `D:\Ollama\modelos` para um HD externo ou deixe para baixar de
> novo (é só clicar em "Baixar modelos recomendados" no app, ~7 GB).

Uma cópia extra, de dentro do próprio app: **Exportar backup → marcar "Incluir também os livros"**
gera um `.zip` com a campanha e os PDFs.

---

## 1. Programas básicos

Abra o **PowerShell** (botão Iniciar → digite "PowerShell") e rode, um de cada vez:

```powershell
winget install --id Git.Git -e
winget install --id Python.Python.3.12 -e
```

- O **Python tem que ser o 3.12** (o moderngl, usado nos testes da Teia antiga, ainda não tem versão para o 3.14).
- Feche e abra o PowerShell de novo depois de instalar, para ele achar o `git` e o `py`.
- Confira: `py -3.12 --version` deve mostrar `Python 3.12.x`.

---

## 2. Baixar o projeto do GitHub

```powershell
git clone https://github.com/<usuario>/O-Codice.git codice
cd codice
```

Troque `<usuario>` pelo dono do repositório (o endereço aparece no botão **Code** da página do
GitHub). Clone numa pasta sua, por exemplo a Área de Trabalho.

---

## 3. Restaurar os seus dados

1. Traga para o computador o `codice_dados_AAAA-MM-DD.zip` que você guardou.
2. Aperte **Win + R**, digite `%APPDATA%` e Enter: abre a pasta `AppData\Roaming`.
3. Descompacte o zip **ali dentro**, de forma que fique assim:

```
%APPDATA%\CodiceDaCampanha\codice_dados.json
%APPDATA%\CodiceDaCampanha\versoes\...
%APPDATA%\CodiceDaCampanha\biblioteca\...
%APPDATA%\CodiceDaCampanha\config.json
```

(O zip já tem a pasta `CodiceDaCampanha` dentro — basta "Extrair aqui" em `%APPDATA%`.)

---

## 4. Gerar o programa (.exe)

Na pasta do projeto, dê dois cliques em **`build_exe.bat`**. Ele:

1. cria o ambiente Python isolado (`.venv`) com o Python 3.12;
2. instala as dependências (PySide6, numpy, PyMuPDF, PyInstaller…) e gera a sala 3D (Node.js);
3. roda os testes — se algum falhar, o `.exe` não é gerado;
4. gera **`dist\CodiceDaCampanha.exe`** (~179 MB).

Leva uns 5 minutos na primeira vez. Depois, **renomeie o arquivo para `Códex.exe`** (é o nome usado
no dia a dia), mova-o para onde quiser e crie um atalho na Área de Trabalho (botão direito → Enviar
para → Área de trabalho). Na primeira vez, o SmartScreen avisa "editor desconhecido": **Mais
informações → Executar assim mesmo**.

Abra o Códex: a sua campanha deve aparecer como antes.

---

## 5. Oráculo (Ollama + modelos) — opcional

O Oráculo roda os modelos de linguagem no seu computador. Por enquanto ele está fora da
interface (pausado na troca para as salas 3D): o código continua no app, e esta seção vale
para quando ele voltar.

### 5.1 Instalar o Ollama no D: (o C: é pequeno)

No PowerShell:

```powershell
# os modelos ficam no D: (e, se o D: não foi formatado, eles JÁ estão lá: nada a baixar)
[Environment]::SetEnvironmentVariable("OLLAMA_MODELS", "D:\Ollama\modelos", "User")
$env:OLLAMA_MODELS = "D:\Ollama\modelos"
winget install --id Ollama.Ollama -e --location "D:\Ollama"
```

Confira se ele está rodando: o ícone do Ollama aparece perto do relógio. Teste:

```powershell
D:\Ollama\ollama.exe list
```

Deve listar `qwen3.5:9b` e `qwen3-embedding:0.6b`. Se não listar (D: formatado), baixe:

```powershell
D:\Ollama\ollama.exe pull qwen3.5:9b
D:\Ollama\ollama.exe pull qwen3-embedding:0.6b
```

(ou, no app: Biblioteca → **Configurar Oráculo** → **Baixar modelos recomendados**).

### 5.2 Conferir no app

Biblioteca → **Configurar Oráculo** → **Testar conexão**: deve aparecer "Ollama … respondendo em
http://localhost:11434 · 2 modelo(s) instalado(s)". O índice semântico (a busca por significado) é
reconstruído sozinho em segundo plano.

> Requisito: placa de vídeo com 8 GB ou mais. Sem placa, funciona, mas bem
> mais devagar.

---

## 6. OCR de livros escaneados (Tesseract) — opcional

**Jeito mais simples (com janela):** baixe o instalador da UB Mannheim em
<https://github.com/UB-Mannheim/tesseract/wiki>, e na instalação, em **"Additional language data
(download)"**, marque **Portuguese**.

**Pelo PowerShell:**

```powershell
winget install --id UB-Mannheim.TesseractOCR -e
```

Esse caminho instala só o inglês. Para o português, baixe
<https://github.com/tesseract-ocr/tessdata/raw/main/por.traineddata> e copie o arquivo para
`C:\Program Files\Tesseract-OCR\tessdata\` (o Windows vai pedir permissão de administrador).

No app: Biblioteca → **Configurar OCR** deve mostrar "OCR disponível (eng, por)". Livros com páginas
escaneadas que foram indexados sem OCR: clique em **Reindexar**.

---

## 6½. Atalho: pedir ao Claude Code para instalar o Oráculo e o OCR

Depois dos passos 1 a 4 (Git, Python, projeto, dados e .exe), abra a pasta do projeto no VS Code
com o Claude Code e cole o pedido abaixo:

```text
Acabei de formatar o computador e reinstalar o Códice seguindo o INSTALACAO.md (passos 1 a 4 já
feitos). Leia o CLAUDE.md e o INSTALACAO.md e faça os passos 5 (Ollama) e 6 (Tesseract) por mim:

1. Ollama no D: (o C: é pequeno): verifique se D:\Ollama\modelos ainda existe. Defina a variável
   de usuário OLLAMA_MODELS=D:\Ollama\modelos ANTES de instalar e instale com
   `winget install --id Ollama.Ollama -e --location "D:\Ollama"`. Se o winget não aceitar a pasta,
   me diga antes de instalar em outro lugar.
2. Confira com `ollama list` se qwen3.5:9b e qwen3-embedding:0.6b aparecem. Se faltar algum,
   baixe com `ollama pull` (são ~7 GB; me avise antes).
3. Tesseract com português: instale o UB-Mannheim.TesseractOCR pelo winget e, se faltar o
   por.traineddata em C:\Program Files\Tesseract-OCR\tessdata, baixe do repositório oficial
   tesseract-ocr/tessdata (vai pedir permissão de administrador).
4. Teste tudo SEM usar os meus dados reais: rode o autoteste do .exe com APPDATA numa pasta
   temporária, com CODICE_AUTOTESTE_PDFS (PDFs de exemplo gerados pelos testes) e
   CODICE_AUTOTESTE_ORACULO=1, e me mostre se o OCR e o Oráculo responderam.
5. Não abra nem altere %APPDATA%\CodiceDaCampanha. Se precisar decidir algo que não está aqui,
   me pergunte antes.
```

Os downloads desse pedido (instaladores e modelos) são os únicos acessos à internet. O Códice
em si continua conversando só com o Ollama em localhost.

---

## 7. Checklist final

- [ ] O Códice abre na biblioteca e os livros da estante mostram a sua campanha.
- [ ] O Observatório (a porta ciano) mostra a Teia.
- [ ] No baú (debaixo da mesa): as versões antigas aparecem.
- [ ] No livro sobre a mesa (o Acervo): os PDFs aparecem (se a busca não achar nada, Reindexar).
- [ ] Esc → Configurações → OCR: "OCR disponível (eng, por)".

---

## 8. Continuar o desenvolvimento (Claude Code)

Abra a pasta do projeto no VS Code com o Claude Code. O arquivo **`CLAUDE.md`** explica a
arquitetura e as regras (inclusive: testes nunca com os dados reais). Comandos úteis:

```powershell
.venv\Scripts\python main.py          # abrir pelo código-fonte
.venv\Scripts\python -m pytest        # rodar os testes
```

Documentos de referência: `docs\especificacao-estetica.md`, `docs\especificacao-conexoes.md`,
`LEIA-ME-EXE.txt`.
