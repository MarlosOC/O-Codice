// O Acervo (o livro fechado sobre a mesa): os PDFs dos livros de RPG. A lista (capa, sigla,
// idioma, estado da indexação), adicionar (o seletor do Windows, depois a confirmação de título,
// sigla e idioma), pausar/continuar/reindexar, remover, e o leitor: a página desenhada pelo app
// (codice://sala/_acervo/pagina/<id>/<n>.png), com zoom, busca no livro e o trecho destacado.
import { criarFolio, el, botao, entradaTexto, linhaDeAviso } from './folio.js';
import { chamar, ouvir, noApp, AVISO_SO_NO_APP } from './app.js';
import { perguntar } from './escrever.js';

const ZOOM_MIN = 0.4, ZOOM_MAX = 4;
const ROTULO_ACAO = { pausar: 'Pausar', continuar: 'Continuar', reindexar: 'Reindexar' };

export function criarAcervo({ aviso, aoFechar = null }) {
  // ---------------------------------------------------------------- lista
  const folio = criarFolio({ classe: 'acervo', lado: 'direita', largura: 560, titulo: 'O Acervo', subtitulo: 'os livros da campanha', aoFechar: () => aoFechar?.() });
  const estadoOcr = el('p', 'folio-dica');
  const busca = entradaTexto('', 'Buscar em todos os livros (Enter)…');
  const lista = el('div', 'acervo-lista');
  const avisoLinha = linhaDeAviso();
  let livros = [];
  let idiomas = null;
  let examinados = null; // PDFs escolhidos, esperando a confirmação

  ouvir('acervoMudou', (r) => {
    livros = r?.livros || [];
    estadoOcr.textContent = r?.ocr?.mensagem || '';
    estadoOcr.classList.toggle('erro', r?.ocr && !r.ocr.disponivel);
    if (folio.aberto && !examinados && !busca.value.trim()) desenharLista();
  });
  ouvir('livrosExaminados', (r) => {
    examinados = r;
    if (!folio.aberto) folio.abrir();
    desenharConfirmacao();
  });
  ouvir('tarefa', (t) => {
    if (t?.tipo === 'exame' && t.estado === 'andamento') avisoLinha.mostrar(`Examinando ${t.nome}… (${t.atual + 1} de ${t.total})`);
    else if (t?.tipo === 'exame' && t.estado === 'erro') avisoLinha.mostrar(t.erro, true);
    else if (t?.tipo === 'copia' && t.estado === 'andamento') avisoLinha.mostrar(`Copiando ${t.nome}… (${t.atual + 1} de ${t.total})`);
    else if (t?.tipo === 'copia' && t.estado === 'pronto') {
      avisoLinha.mostrar(`${t.livros} livro(s) no Acervo; a indexação segue em segundo plano.`);
    } else if (t?.tipo === 'copia' && t.estado === 'erro') avisoLinha.mostrar(t.erro, true);
  });

  async function carregar() {
    const r = await chamar('livrosDoAcervo');
    if (r?.foraDoApp) {
      livros = [];
      estadoOcr.textContent = '';
      return false;
    }
    livros = r?.livros || [];
    estadoOcr.textContent = r?.ocr?.mensagem || '';
    estadoOcr.classList.toggle('erro', r?.ocr && !r.ocr.disponivel);
    return true;
  }

  function desenharLista() {
    folio.titulo('O Acervo', livros.length ? `${livros.length} ${livros.length === 1 ? 'livro' : 'livros'} da campanha` : 'os livros da campanha');
    lista.replaceChildren();
    if (!noApp) lista.append(el('p', 'acervo-vazio', AVISO_SO_NO_APP));
    else if (!livros.length) {
      lista.append(el('p', 'acervo-vazio-titulo', 'Estantes vazias'), el('p', 'acervo-vazio', 'Adicione os PDFs dos seus livros de RPG para ler e buscar neles.'));
    }
    for (const lv of livros) {
      const item = el('article', 'acervo-livro');
      const capa = el('div', 'acervo-capa');
      if (lv.capa) {
        const img = el('img');
        img.alt = '';
        img.src = `codice://sala/_acervo/capa/${lv.id}.png`;
        capa.append(img);
      }
      const meio = el('div', 'acervo-meio');
      const ler = el('button', 'acervo-titulo', lv.titulo);
      ler.type = 'button';
      ler.title = 'Ler';
      ler.addEventListener('click', () => leitor.abrir(lv.id, 1));
      const meta = el('div', 'acervo-meta');
      meta.append(el('span', 'acervo-sigla', lv.sigla), el('span', '', lv.idioma), el('span', '', `${lv.paginas} ${lv.paginas === 1 ? 'página' : 'páginas'}`));
      const estado = el('div', lv.erro ? 'acervo-estado erro' : 'acervo-estado', lv.estado);
      meio.append(ler, meta, estado);
      if (lv.progresso !== null && lv.progresso !== undefined) {
        const barra = el('div', 'acervo-progresso');
        const cheio = el('div');
        cheio.style.width = `${Math.round(lv.progresso * 100)}%`;
        barra.append(cheio);
        meio.append(barra);
      }
      const acoes = el('div', 'acervo-acoes');
      acoes.append(
        botao('Ler', () => leitor.abrir(lv.id, 1), 'primario'),
        botao(ROTULO_ACAO[lv.acao] || lv.acao, async () => {
          const r = await chamar('acaoLivro', { id: lv.id, acao: lv.acao });
          if (!r?.ok) avisoLinha.mostrar(r?.erro, true);
        }, 'leve'),
        botao('Remover', () => remover(lv), 'perigo leve')
      );
      item.append(capa, meio, acoes);
      lista.append(item);
    }
    folio.mostrar([estadoOcr, el('div', 'folio-linha', botao('+ Adicionar livros', adicionar, 'primario'), busca), avisoLinha, lista]);
  }

  async function remover(lv) {
    const sim = await perguntar({
      titulo: 'Remover livro',
      texto: `Remover "${lv.titulo}" do Acervo? A cópia do PDF na pasta do Códice e o índice dele serão apagados (o arquivo original, de onde você o adicionou, não é tocado).`,
      sim: 'Remover',
      nao: 'Cancelar',
    });
    if (!sim) return;
    const r = await chamar('removerLivro', lv.id);
    if (!r?.ok) avisoLinha.mostrar(r?.erro, true);
  }

  async function adicionar() {
    if (!noApp) return avisoLinha.mostrar(AVISO_SO_NO_APP, true);
    const r = await chamar('adicionarLivros');
    if (r?.ok) avisoLinha.mostrar(`Examinando ${r.quantos} PDF(s)…`);
    else if (!r?.cancelado) avisoLinha.mostrar(r?.erro, true);
  }

  // confirmação: título, sigla (usada nas citações) e idioma de cada PDF escolhido
  async function desenharConfirmacao() {
    if (!idiomas) {
      const r = await chamar('idiomas');
      idiomas = Array.isArray(r) ? r : [];
    }
    folio.titulo('Adicionar livros', 'confira o título, a sigla e o idioma de cada um');
    const linhas = [];
    const nos = [el('p', 'folio-texto', 'A sigla curta é usada nas citações (ex: FRCS). Os PDFs são copiados para a pasta de dados do Códice e indexados em segundo plano.')];
    if (examinados.avisos?.length) nos.push(el('p', 'folio-dica erro', examinados.avisos.join('\n')));
    for (const lv of examinados.livros || []) {
      const item = el('article', 'acervo-livro');
      const capa = el('div', 'acervo-capa');
      const img = el('img');
      img.alt = '';
      img.src = lv.capa;
      capa.append(img);
      const titulo = entradaTexto(lv.titulo);
      const sigla = entradaTexto(lv.sigla);
      sigla.classList.add('curta');
      const idioma = el('select', 'folio-escolher');
      for (const i of idiomas) {
        const o = el('option', '', i.nome);
        o.value = i.chave;
        idioma.append(o);
      }
      idioma.value = lv.idioma;
      const meio = el('div', 'acervo-meio');
      meio.append(titulo, el('div', 'folio-linha', sigla, idioma, el('span', 'folio-dica', `${lv.paginas} páginas · ${lv.arquivo}`)));
      item.append(capa, meio);
      nos.push(item);
      linhas.push({ hash: lv.hash, titulo, sigla, idioma });
    }
    if (!linhas.length) nos.push(el('p', 'acervo-vazio', 'Nenhum livro novo.'));
    nos.push(avisoLinha);
    const cancelar = botao('Cancelar', () => {
      examinados = null;
      desenharLista();
    }, 'leve');
    const confirmar = botao('Adicionar', async () => {
      confirmar.disabled = true;
      const r = await chamar('registrarLivros', { livros: linhas.map((l) => ({ hash: l.hash, titulo: l.titulo.value, sigla: l.sigla.value, idioma: l.idioma.value })) });
      confirmar.disabled = false;
      if (!r?.ok) return avisoLinha.mostrar(r?.erro, true);
      examinados = null;
      avisoLinha.mostrar('Copiando os livros…');
      await carregar();
      desenharLista();
    }, 'primario');
    confirmar.disabled = !linhas.length;
    folio.mostrar(nos, [cancelar, el('span', 'folio-espaco'), confirmar]);
  }

  // busca em todos os livros (o mesmo índice do Ctrl+K, com mais resultados à vista)
  busca.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return;
    const termo = busca.value.trim();
    if (!termo) return desenharLista();
    const r = await chamar('buscarNosLivros', termo);
    const achados = Array.isArray(r) ? r : [];
    lista.replaceChildren(el('p', 'folio-dica', `${achados.length} trecho(s) para "${termo}": clique para abrir no livro`));
    for (const a of achados) lista.append(itemDeTrecho(a, () => leitor.abrir(a.livro, a.pagina, { destaque: termoDoDestaque(a, termo), ate: a.ate })));
    if (!achados.length) lista.append(el('p', 'acervo-vazio', 'Nada encontrado nos livros indexados.'));
  });
  busca.addEventListener('input', () => {
    if (!busca.value.trim()) desenharLista();
  });

  // ---------------------------------------------------------------- leitor
  const leitor = criarLeitorPdf({ aviso });

  return {
    get aberto() {
      return folio.aberto;
    },
    async abrir() {
      examinados = null;
      busca.value = '';
      avisoLinha.mostrar('');
      await carregar();
      desenharLista();
      folio.abrir();
    },
    fechar: () => folio.fechar(),
    leitor,
    /** abre o livro do Acervo na página (de qualquer lugar: busca, citação, laço dos livros) */
    ler: (id, pagina = 1, opcoes = {}) => leitor.abrir(id, pagina, opcoes),
  };
}

/** O termo em destaque de um trecho achado ("[harpistas]"), ou a própria consulta. */
export function termoDoDestaque(a, consulta) {
  const m = /\[([^\]]+)\]/.exec(a?.destaque || '');
  return m ? m[1] : consulta;
}

/** Um trecho dos livros (Acervo e Ctrl+K): sigla, páginas, seção e o texto com os termos em destaque. */
export function itemDeTrecho(a, aoEscolher) {
  const item = el('button', 'acervo-trecho');
  item.type = 'button';
  const paginas = a.pagina === a.ate ? `p. ${a.pagina}` : `p. ${a.pagina}–${a.ate}`;
  const cab = el('div', 'acervo-trecho-cab');
  cab.append(el('span', 'acervo-sigla', a.sigla), el('span', '', paginas), el('span', 'folio-dica', a.secao || ''));
  item.append(cab, textoComDestaque(a.destaque));
  item.addEventListener('click', aoEscolher);
  return item;
}

export function textoComDestaque(texto) {
  const p = el('p', 'acervo-trecho-texto');
  for (const [i, parte] of String(texto || '').split(/\[([^\]]+)\]/).entries()) p.append(i % 2 ? el('b', '', parte) : document.createTextNode(parte));
  return p;
}

// ---------------------------------------------------------------- leitor de PDF
function criarLeitorPdf({ aviso }) {
  let livro = null; // { id, titulo, paginas }
  let pagina = 1;
  let zoom = 1;
  let ajustar = true;
  let tamanho = [612, 792]; // da página atual, em pontos do PDF
  let destaques = []; // [{ pagina, rects }]
  let resultados = []; // [[pagina, rect]]
  let atualResultado = -1;
  let pedido = 0;

  const folio = criarFolio({
    classe: 'leitor-pdf',
    largura: 1400,
    titulo: '',
    fundoFecha: false,
    teclas(e) {
      if (e.target === campoBusca || e.target === campoPagina) return false;
      if (e.key === 'PageDown' || e.key === 'ArrowRight') return ir(pagina + 1), true;
      if (e.key === 'PageUp' || e.key === 'ArrowLeft') return ir(pagina - 1), true;
      if (e.key === 'Home') return ir(1), true;
      if (e.key === 'End') return ir(livro?.paginas || 1), true;
      if (e.key === '+' || e.key === '=') return definirZoom(zoom * 1.2), true;
      if (e.key === '-') return definirZoom(zoom / 1.2), true;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        campoBusca.focus();
        campoBusca.select();
        return true;
      }
      return false;
    },
  });
  const barra = el('div', 'leitor-barra');
  const campoPagina = el('input', 'folio-entrada curta');
  campoPagina.type = 'number';
  campoPagina.min = '1';
  const totalPaginas = el('span', 'folio-dica');
  const campoBusca = entradaTexto('', 'Buscar neste livro… (Ctrl+F)');
  const estadoBusca = el('span', 'folio-dica');
  barra.append(
    botao('◀', () => ir(pagina - 1), 'leve', 'Página anterior (PgUp)'),
    campoPagina,
    totalPaginas,
    botao('▶', () => ir(pagina + 1), 'leve', 'Próxima página (PgDn)'),
    el('span', 'folio-sep'),
    botao('−', () => definirZoom(zoom / 1.2), 'leve', 'Afastar (−)'),
    botao('+', () => definirZoom(zoom * 1.2), 'leve', 'Aproximar (+)'),
    botao('Ajustar à largura', () => {
      ajustar = true;
      desenhar(null, true);
    }, 'leve'),
    el('span', 'folio-sep'),
    campoBusca,
    botao('▲', () => irResultado(-1), 'leve', 'Ocorrência anterior'),
    botao('▼', () => irResultado(1), 'leve', 'Próxima ocorrência'),
    estadoBusca
  );
  const area = el('div', 'leitor-area');
  const quadro = el('div', 'leitor-quadro');
  const img = el('img', 'leitor-pagina');
  img.alt = '';
  const marcas = el('div', 'leitor-marcas');
  quadro.append(img, marcas);
  area.append(quadro);
  const nota = el('div', 'folio-dica');

  campoPagina.addEventListener('change', () => ir(parseInt(campoPagina.value, 10) || 1));
  campoBusca.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (resultados.length && campoBusca.value.trim() === campoBusca.dataset.feita) irResultado(e.shiftKey ? -1 : 1);
      else buscar();
    }
  });
  ouvir('buscaNoLivro', (r) => {
    if (!livro || r?.id !== livro.id || r.termo !== campoBusca.dataset.feita) return;
    if (r.andamento) estadoBusca.textContent = `buscando… ${r.andamento[0]}/${r.andamento[1]}`;
    else if (r.achados) {
      resultados = r.achados;
      atualResultado = -1;
      if (!resultados.length) {
        estadoBusca.textContent = 'nada encontrado';
        desenharMarcas();
      } else irResultado(1);
    }
  });
  // a janela mudou de tamanho: a página se ajusta e fica no mesmo ponto da leitura
  new ResizeObserver(() => ajustar && livro && desenhar(null, true)).observe(area);

  function buscar() {
    const termo = campoBusca.value.trim();
    campoBusca.dataset.feita = termo;
    resultados = [];
    atualResultado = -1;
    estadoBusca.textContent = termo ? 'buscando…' : '';
    desenharMarcas();
    if (termo) chamar('buscarNoLivro', { id: livro.id, termo });
  }
  function irResultado(passo) {
    if (!resultados.length) return;
    atualResultado = (atualResultado + passo + resultados.length) % resultados.length;
    estadoBusca.textContent = `${atualResultado + 1} de ${resultados.length}`;
    const [p, r] = resultados[atualResultado];
    ir(p, { rolarPara: r });
  }

  function definirZoom(z) {
    ajustar = false;
    zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
    desenhar(null, true); // o zoom não perde o ponto da leitura
  }

  async function ir(p, { rolarPara = null, destaque = null, ate = null } = {}) {
    if (!livro) return;
    p = Math.max(1, Math.min(livro.paginas, p));
    const meu = ++pedido;
    const r = await chamar('paginaDoLivro', { id: livro.id, pagina: p, texto: destaque, ate });
    if (meu !== pedido) return;
    if (!r?.ok) {
      nota.textContent = r?.erro || 'Não consegui abrir esta página.';
      return;
    }
    pagina = r.pagina;
    tamanho = r.tamanho;
    if (destaque) {
      destaques = r.destaques.length ? [{ pagina, rects: r.destaques }] : [];
      nota.textContent = r.destaques.length ? '' : 'O trecho citado está nesta página (não deu para destacá-lo exatamente).';
      rolarPara = r.destaques[0] || rolarPara;
    } else nota.textContent = '';
    campoPagina.value = String(pagina);
    desenhar(rolarPara);
  }

  // rolarPara: [x, y] da página (pontos) a mostrar; manter: fica no mesmo ponto (proporcional)
  function desenhar(rolarPara = null, manter = false) {
    if (!livro) return;
    const proporcao = area.scrollHeight > 0 ? area.scrollTop / area.scrollHeight : 0;
    if (ajustar) zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, (area.clientWidth - 32) / tamanho[0]));
    const dpr = window.devicePixelRatio || 1;
    const escala = Math.round(zoom * dpr * 100) / 100;
    const w = tamanho[0] * zoom, h = tamanho[1] * zoom;
    quadro.style.width = `${w}px`;
    quadro.style.height = `${h}px`;
    const src = `codice://sala/_acervo/pagina/${livro.id}/${pagina}.png?escala=${escala}`;
    if (img.getAttribute('src') !== src) img.src = src;
    desenharMarcas();
    if (rolarPara) area.scrollTop = Math.max(0, rolarPara[1] * zoom - 120);
    else area.scrollTop = manter ? proporcao * area.scrollHeight : 0;
  }

  function desenharMarcas() {
    marcas.replaceChildren();
    const caixa = (r, classe) => {
      const m = el('div', classe);
      m.style.left = `${r[0] * zoom - 1}px`;
      m.style.top = `${r[1] * zoom - 1}px`;
      m.style.width = `${(r[2] - r[0]) * zoom + 2}px`;
      m.style.height = `${(r[3] - r[1]) * zoom + 2}px`;
      marcas.append(m);
    };
    for (const d of destaques) if (d.pagina === pagina) d.rects.forEach((r) => caixa(r, 'leitor-destaque'));
    resultados.forEach(([p, r], i) => p === pagina && caixa(r, i === atualResultado ? 'leitor-resultado atual' : 'leitor-resultado'));
  }

  return {
    get aberto() {
      return folio.aberto;
    },
    get pagina() {
      return pagina;
    },
    get livro() {
      return livro;
    },
    /** opcoes: { destaque (texto a destacar na página), ate (procura até esta página) } */
    async abrir(id, p = 1, { destaque = null, ate = null } = {}) {
      const r = await chamar('livrosDoAcervo');
      if (r?.foraDoApp) return aviso?.(AVISO_SO_NO_APP);
      const lv = (r?.livros || []).find((x) => x.id === id);
      if (!lv) return aviso?.('Este livro não está mais no Acervo');
      if (livro?.id !== id) {
        resultados = [];
        campoBusca.value = '';
        campoBusca.dataset.feita = '';
        estadoBusca.textContent = '';
      }
      livro = { id, titulo: lv.titulo, paginas: lv.paginas };
      destaques = [];
      totalPaginas.textContent = `de ${lv.paginas}`;
      campoPagina.max = String(lv.paginas);
      folio.titulo(lv.titulo, `${lv.sigla} · ${lv.idioma}`);
      folio.mostrar([barra, nota, area]);
      folio.abrir();
      ajustar = true;
      await ir(p, { destaque, ate });
    },
    fechar: () => folio.fechar(),
  };
}
