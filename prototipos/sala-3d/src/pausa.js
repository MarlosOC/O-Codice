// Menu de pausa (Esc na biblioteca, quando não há nada a fechar): Continuar, Importar sessão,
// Configurações (qualidade, nome do códice, eras, OCR, tela cheia), Ajuda e Sair. O que mexe
// nos dados vai pela ponte (app.js: chamar) e volta pelos dados novos.
import { criarFolio, el, botao, campo, entradaTexto, linhaDeAviso } from './folio.js';
import { chamar, noApp, AVISO_SO_NO_APP } from './app.js';
import { NIVEIS } from './qualidade.js';
import { CONFIG } from './config.js';
import { CATEGORIAS, TIPOS_LACO } from './modelo.js';
import { romano } from './acervo.js';

// o modelo do JSON da importação (o mesmo de codice/dados.py: import_items)
export const ESQUEMA_IMPORTACAO = `[{
  "category": "${CATEGORIAS.map((c) => c.chave).join(' | ')}",
  "name": "string",
  "summary": "string (opcional)",
  "tags": ["string", ...] (opcional),
  "aliases": ["apelido", "título", ...] (opcional),
  "session": "string (opcional, ex: Sessão 12)",
  "log": "o que aconteceu nesta sessão (opcional)",
  "related": [{"name": "string", "category": "string",
               "type": "tipo (opcional)"}] (opcional),
  "pj": {  (opcional, só para a categoria jogador)
    "raca": "string", "classe": "string",
    "nascimento": "nome de um local", "historia": "string",
    "filiacoes": [{"name": "string", "category": "string",
                   "desde": "Sessão 3", "ate": "Sessão 9 (vazio = ativa)",
                   "nota": "string"}]
  }
}]
tipos: ${TIPOS_LACO.map((t) => t.chave).join(' | ')}`;

const AJUDA = [
  ['A biblioteca', 'Cada tema da campanha tem seus livros na estante, era por era: Personagens, Personagens de Jogadores, Locais, Eventos, Facções, Itens e Lore. Passe o mouse para ler as lombadas; arraste um livro para mudar o grupo de lugar. Clique num livro para levá-lo à mesa e abri-lo.'],
  ['Escrever', 'Com o livro aberto, clique na página em branco (ou abaixo do último capítulo) para inscrever um capítulo novo: escolha um assunto do livro, para continuar a história dele, ou digite um nome novo. Clique num capítulo para corrigi-lo: o que sai fica riscado e o que entra aparece à mão. "Confirmar" grava tudo; cada gravação guarda a versão anterior no baú.'],
  ['A folha do capítulo', 'No livro aberto, "Folha" mostra o que não cabe na página: outros nomes (apelidos e títulos), tags, a sessão de cada registro, os laços com outras inscrições e, para os Personagens de Jogadores, a folha de personagem (raça, classe, terra natal, história e filiações). É ali também que se arranca um capítulo do livro.'],
  ['Buscar', 'Ctrl+K, de qualquer lugar: as inscrições da campanha e, abaixo, os trechos dos livros do Acervo. Escolha uma inscrição e o livro dela sai da estante; escolha um trecho e o livro do Acervo abre na página.'],
  ['A Teia do Destino', 'A passagem de luz ciano leva ao Observatório: cada inscrição é uma estrela, e os laços entre elas, fios de luz. Quando a passagem crepita, há laços sugeridos esperando: o Observatório os mostra um a um, para você aprovar (com o tipo e a direção) ou recusar. Nada é ligado sem você.'],
  ['A mesa', 'O pergaminho aberto é o mapa da campanha: clique nele para desenhar, escrever e pôr símbolos (Esc volta). O livro fechado é o Acervo, com os PDFs dos seus livros de RPG: adicione, leia, busque. O baú, embaixo da mesa, guarda as cópias de segurança e o histórico de versões.'],
  ['Importar sessão', 'Depois de cada sessão, cole suas anotações no chat com o Claude e peça para extrair os dados no modelo de "Importar sessão" (neste menu). Inscrições que já existem ganham um registro novo na crônica; as novas entram na era atual.'],
  ['Eras', 'Em Configurações, dê nome às eras, escolha a era atual (onde a estante mostra os livros em branco de cada tema) ou comece uma nova.'],
  ['OCR', 'Páginas escaneadas (sem texto selecionável) são lidas pelo Tesseract, se ele estiver instalado: baixe o instalador para Windows da UB Mannheim e, na instalação, marque "Portuguese" em "Additional language data". Depois confira o estado em Configurações e reindexe os livros escaneados no Acervo.'],
  ['Seus dados', 'Tudo fica salvo sozinho na pasta de dados do Windows, e continua lá mesmo se você reinstalar o programa. O baú abre a pasta, exporta uma cópia (com ou sem os PDFs) e restaura uma versão anterior: nada se perde, porque o estado atual também vira uma versão antes de ser substituído.'],
  ['Teclas', 'Esc: voltar e, na biblioteca, este menu · F11: tela cheia · Ctrl+K: buscar · Espaço: destacar os livros · roda do mouse: aproximar.'],
];

export function criarPausa({ qualidade, aviso, aoAbrir = null, aoFechar = null }) {
  const folio = criarFolio({
    classe: 'pausa',
    largura: 440,
    titulo: 'O Códice',
    aoFechar: () => aoFechar?.(),
  });
  const avisoLinha = linhaDeAviso();

  function menu() {
    folio.titulo('O Códice', 'crônicas do reino');
    folio.folha.classList.remove('largo');
    const lista = el('nav', 'pausa-menu');
    const itens = [
      ['Continuar', () => folio.fechar()],
      ['Importar sessão', importar],
      ['Configurações', configuracoes],
      ['Ajuda', ajuda],
      ['Sair', sair],
    ];
    for (const [t, fn] of itens) lista.append(botao(t, fn, 'pausa-item'));
    folio.mostrar([lista]);
  }

  function voltar() {
    return botao('← Voltar', menu, 'leve');
  }

  // ---------------------------------------------------------------- importar sessão
  function importar() {
    folio.titulo('Importar sessão', 'a crônica da sessão, extraída das suas anotações');
    folio.folha.classList.add('largo');
    const texto = el('p', 'folio-texto', 'Cole aqui o JSON gerado pelo Claude a partir das suas anotações. Inscrições com o mesmo nome e categoria de uma já existente são atualizadas (o resumo é substituído e o trecho novo vira um registro da crônica); as demais são criadas, na era atual.');
    const modelo = el('pre', 'folio-modelo', ESQUEMA_IMPORTACAO);
    const caixa = el('textarea', 'folio-area');
    caixa.rows = 8;
    caixa.spellcheck = false;
    caixa.placeholder = 'Cole o JSON aqui…';
    avisoLinha.mostrar('');
    const ir = botao('Importar', async () => {
      if (!noApp) return avisoLinha.mostrar(AVISO_SO_NO_APP, true);
      ir.disabled = true;
      const r = await chamar('importarSessao', caixa.value);
      ir.disabled = false;
      if (r?.ok) {
        avisoLinha.mostrar(r.resumo);
        caixa.value = '';
      } else avisoLinha.mostrar(r?.erro || 'Não consegui importar.', true);
    }, 'primario');
    folio.mostrar([texto, modelo, campo('JSON da sessão', caixa), avisoLinha], [voltar(), el('span', 'folio-espaco'), ir]);
    caixa.focus();
  }

  // ---------------------------------------------------------------- configurações
  async function configuracoes() {
    folio.titulo('Configurações', '');
    folio.folha.classList.add('largo');
    const cfg = noApp ? await chamar('lerConfiguracoes') : null;
    const blocos = [];
    const secao = (titulo, ...nos) => {
      const s = el('section', 'folio-secao');
      s.append(el('h3', 'folio-secao-titulo', titulo), ...nos);
      blocos.push(s);
      return s;
    };

    // qualidade gráfica
    const niveis = el('div', 'folio-escolha');
    const marcar = () => [...niveis.children].forEach((b) => b.classList.toggle('ativo', b.dataset.nivel === qualidade.nivel));
    for (const n of NIVEIS) {
      const b = botao(CONFIG.qualidade.niveis[n].nome, () => {
        qualidade.definir(n);
        marcar();
      }, 'leve');
      b.dataset.nivel = n;
      niveis.append(b);
    }
    marcar();
    secao('Qualidade da imagem', niveis, el('p', 'folio-dica', 'Baixe para aliviar o computador. Vale na hora, nas duas salas.'));

    // tela cheia
    secao('Tela', botao('Tela cheia (F11)', async () => {
      const r = await chamar('alternarTelaCheia');
      if (r?.foraDoApp) aviso?.(AVISO_SO_NO_APP);
    }, 'leve'));

    if (!cfg) {
      blocos.push(el('p', 'folio-dica', 'O nome do códice, as eras e o OCR ficam nos dados do app: só aparecem dentro dele.'));
      folio.mostrar(blocos, [voltar()]);
      return;
    }

    // nome do códice
    const nome = entradaTexto(cfg.titulo);
    const avisoNome = linhaDeAviso();
    secao('Nome do códice', el('div', 'folio-linha', nome, botao('Salvar', async () => {
      const r = await chamar('definirTitulo', nome.value);
      avisoNome.mostrar(r?.ok ? 'Nome guardado.' : r?.erro, !r?.ok);
    }, 'primario')), avisoNome);

    // eras
    const linhasEras = el('div', 'folio-eras');
    const nomesEras = new Map();
    let atual = cfg.eraAtual;
    for (const e of cfg.eras) {
      const l = el('label', 'folio-era');
      const r = el('input');
      r.type = 'radio';
      r.name = 'era-atual';
      r.checked = e.numero === atual;
      r.title = 'Era atual';
      r.addEventListener('change', () => (atual = e.numero));
      const n = entradaTexto(e.nome);
      nomesEras.set(e.numero, n);
      l.append(r, el('span', 'folio-era-num', romano(e.numero)), n);
      linhasEras.append(l);
    }
    const avisoEras = linhaDeAviso();
    const novaNome = entradaTexto('', 'Nome da nova era (opcional)');
    secao(
      'Eras',
      el('p', 'folio-dica', 'A era marcada é a atual: nela a estante mostra um livro em branco de cada tema, e as sessões importadas entram nela.'),
      linhasEras,
      el('div', 'folio-linha', botao('Salvar as eras', async () => {
        const nomes = Object.fromEntries([...nomesEras].map(([k, v]) => [k, v.value]));
        const r = await chamar('definirEras', { nomes, atual });
        avisoEras.mostrar(r?.ok ? 'Eras guardadas.' : r?.erro, !r?.ok);
      }, 'primario')),
      el('div', 'folio-linha', novaNome, botao('Começar uma nova era', async () => {
        const r = await chamar('novaEra', novaNome.value);
        if (r?.ok) {
          aviso?.(`A era ${romano(r.numero)} começou`);
          configuracoes();
        } else avisoEras.mostrar(r?.erro, true);
      })),
      avisoEras
    );

    // OCR
    const pasta = entradaTexto(cfg.ocr.pasta, 'ex: C:\\Program Files\\Tesseract-OCR  (em branco = automático)');
    const estado = el('p', cfg.ocr.disponivel ? 'folio-dica' : 'folio-dica erro', cfg.ocr.mensagem);
    const mostrarOcr = (c) => {
      if (!c?.ocr) return;
      pasta.value = c.ocr.pasta;
      estado.textContent = c.ocr.mensagem;
      estado.classList.toggle('erro', !c.ocr.disponivel);
    };
    secao(
      'OCR (Tesseract)',
      el('p', 'folio-dica', 'Lê as páginas escaneadas dos livros do Acervo. Depois de instalar, reindexe os livros escaneados.'),
      el('div', 'folio-linha', pasta, botao('Procurar…', async () => mostrarOcr(await chamar('escolherPastaOcr')), 'leve'),
        botao('Salvar', async () => mostrarOcr(await chamar('definirPastaOcr', pasta.value)), 'primario')),
      estado
    );
    folio.mostrar(blocos, [voltar()]);
  }

  // ---------------------------------------------------------------- ajuda
  function ajuda() {
    folio.titulo('Guia do Escriba', 'como usar o Códice');
    folio.folha.classList.add('largo');
    const nos = AJUDA.map(([t, p]) => {
      const s = el('section', 'folio-secao');
      s.append(el('h3', 'folio-secao-titulo', t), el('p', 'folio-texto', p));
      return s;
    });
    folio.mostrar(nos, [voltar()]);
  }

  function sair() {
    if (!noApp) {
      aviso?.(AVISO_SO_NO_APP);
      return;
    }
    chamar('sair');
  }

  return {
    get aberta() {
      return folio.aberto;
    },
    abrir() {
      menu();
      folio.abrir();
      aoAbrir?.();
    },
    fechar: () => folio.fechar(),
    // testes e capturas
    mostrar(qual) {
      if (!folio.aberto) folio.abrir();
      ({ menu, importar, configuracoes, ajuda })[qual]?.();
    },
  };
}
