// Paginação do livro aberto (lógica pura, sem DOM nem three.js; testada em
// tests/paginacao.test.mjs).
//
// Regras (pedido da fase 2 dos livros):
// - os capítulos correm pelas páginas, um depois do outro (um capítulo pode começar no meio
//   de uma página e terminar na seguinte);
// - cada capítulo abre com o título "Nome - I" (o numeral conta os capítulos do mesmo assunto
//   no volume) e uma letra capitular (de duas linhas, CONFIG.leitura.pagina.capitularLinhas);
// - depois da última página escrita vem uma página em branco.
//
// A medida do texto vem de fora (medir(texto, estilo) -> largura em px), para a mesma conta
// servir ao canvas (paginas.js) e aos testes (medida falsa, monoespaçada).
// Estilos: 'texto', 'resumo' (itálico), 'titulo', 'subtitulo', 'capitular'.
import { romano } from './acervo.js';
import { QUEBRA, palavras as palavrasDoTexto, tokensComRasuras, marcarCursor, marcarSelecao } from './escrita.js';

// Texto de um registro em blocos: parágrafos separados por linha em branco; uma linha só,
// curta e sem pontuação final ("I. Do Princípio") vira subtítulo.
export function blocosDoTexto(texto, { maxSubtitulo = 48 } = {}) {
  const blocos = [];
  for (const bruto of String(texto || '').split(/\n\s*\n/)) {
    const linhas = bruto.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!linhas.length) continue;
    const t = linhas.join(' ').replace(/\s+/g, ' ');
    const subtitulo = linhas.length === 1 && t.length <= maxSubtitulo && !/[.!?;:,…»"”)]$/.test(t);
    blocos.push({ tipo: subtitulo ? 'subtitulo' : 'texto', texto: t });
  }
  return blocos;
}

// Blocos a partir das palavras de um capítulo com rasuras (escrita.tokensComRasuras): um por
// parágrafo; o primeiro é o resumo (se o capítulo tiver um). Um parágrafo curto, sem
// pontuação no fim e sem rasuras nem letra à mão vira subtítulo (menos o que está sendo
// escrito: o cursor está nele).
export function blocosDeTokens(D, { resumo = false, maxSubtitulo = 48 } = {}) {
  const pars = [[]];
  for (const t of D) {
    if (t.t === QUEBRA) {
      if (pars[pars.length - 1].length) pars.push([]);
    } else pars[pars.length - 1].push(t);
  }
  if (!pars[pars.length - 1].length) pars.pop();
  return pars.map((p, i) => {
    const texto = p.filter((t) => !t.riscada && !t.vazia).map((t) => t.t).join(' ');
    const limpo = p.every((t) => !t.riscada && !t.mao);
    const comCursor = p.some((t) => t.cursor !== undefined || t.cursorDepois);
    const ehResumo = resumo && i === 0;
    if (!ehResumo && limpo && !comCursor && texto && texto.length <= maxSubtitulo && !/[.!?;:,…»"”)]$/.test(texto)) {
      return { tipo: 'subtitulo', texto, palavras: p };
    }
    return { tipo: ehResumo ? 'resumo' : 'texto', palavras: p };
  });
}

// Capítulos de um volume (de acervo.volumesDaEra) no formato do livro: título com o numeral
// do assunto, o resumo em itálico e, em seguida, os textos da crônica. Um capítulo com
// histórico de correções mostra as rasuras.
// edicao (opcional), o que está sendo escrito:
//   { correcoes: Map(id -> { texto, cursor }) }: correções ainda não confirmadas (ou só
//   { id, texto, cursor }, uma);
//   { nova: { nome, assunto, texto, cursor } }: capítulo novo, no fim.
// cursor: posição no texto, ou null (sem cursor); selecao (opcional): [início, fim] no texto.
const marcar = (D, ed) => {
  if (ed.cursor === null || ed.cursor === undefined) return D;
  D = marcarCursor(D, ed.texto || '', ed.cursor);
  return ed.selecao ? marcarSelecao(D, ed.selecao[0], ed.selecao[1]) : D;
};
export function capitulosParaLivro(volume, edicao = null) {
  const porAssunto = new Map();
  const numeral = (chave) => {
    const n = (porAssunto.get(chave) || 0) + 1;
    porAssunto.set(chave, n);
    return romano(n);
  };
  const caps = (volume.capitulos || []).map((c) => {
    const chave = c.assunto || c.id;
    const titulo = `${c.nome} - ${numeral(chave)}`;
    const ed = edicao?.correcoes?.get?.(c.id) ?? (edicao?.id !== undefined && edicao.id === c.id ? edicao : null);
    if (c.entrada && (ed || c.entrada.historico?.length)) {
      let D = tokensComRasuras(c.entrada, { pendente: ed ? ed.texto : null });
      if (ed) D = marcar(D, ed);
      const blocos = blocosDeTokens(D, { resumo: !!String(c.entrada.summary || '').trim() });
      return { id: c.id, assunto: chave, numero: c.numero, titulo, blocos };
    }
    const blocos = [];
    if (c.resumo && c.resumo.trim()) blocos.push({ tipo: 'resumo', texto: c.resumo.trim().replace(/\s+/g, ' ') });
    for (const t of c.cronica || []) blocos.push(...blocosDoTexto(t));
    return { id: c.id, assunto: chave, numero: c.numero, titulo, blocos };
  });
  const nova = edicao?.nova;
  if (nova) {
    let D = palavrasDoTexto(nova.texto || '').map((t) => ({ ...t, mao: false, riscada: false }));
    D = marcar(D, nova);
    caps.push({ id: null, nova: true, assunto: nova.assunto || null, titulo: `${nova.nome} - ${numeral(nova.assunto || `nome:${nova.nome}`)}`, blocos: blocosDeTokens(D) });
  }
  return caps;
}

export const LAYOUT_PADRAO = {
  largura: 600, // px da área de texto
  linhas: 30, // linhas por página
  recuo: 28, // px do recuo da primeira linha de cada parágrafo
  linhasCapitular: 3,
  espacoCapitular: 8, // px entre a capitular e o texto
  minLinhasAposTitulo: 3, // o título não fica sozinho no pé da página
};

// Quebra uma lista de palavras em linhas, cada uma com a largura disponível dada por
// larguraDa(i) (i = índice da linha no parágrafo). Devolve [[palavras], ...], no máximo `max` linhas.
function quebrar(palavras, larguraDa, medir, estilo, max = Infinity) {
  const espaco = medir(' ', estilo);
  const medirP = (p) => (typeof p === 'string' ? medir(p, estilo) : medir(p.t, p.mao ? 'mao' : estilo));
  const linhas = [];
  let atual = [];
  let larg = 0;
  const fechar = () => {
    linhas.push(atual);
    atual = [];
    larg = 0;
  };
  for (const p of palavras) {
    if (linhas.length >= max) break;
    const w = medirP(p);
    const extra = atual.length ? espaco + w : w;
    if (atual.length && larg + extra > larguraDa(linhas.length)) {
      fechar();
      if (linhas.length >= max) return linhas;
    }
    larg += atual.length ? espaco + w : w;
    atual.push(p);
  }
  if (atual.length && linhas.length < max) fechar();
  return linhas;
}

// Corta as palavras maiores que `limite` em pedaços que cabem (raro: URLs, nomes enormes).
// Palavras são tokens { t, mao?, riscada?, ini?, cursor?, ... }: os pedaços guardam o resto.
function partirLongas(palavras, limite, medir, estilo) {
  const out = [];
  for (let p of palavras) {
    const est = p.mao ? 'mao' : estilo;
    while (medir(p.t, est) > limite && p.t.length > 1) {
      let k = p.t.length - 1;
      while (k > 1 && medir(p.t.slice(0, k), est) > limite) k--;
      const a = { ...p, t: p.t.slice(0, k) }, b = { ...p, t: p.t.slice(k) };
      delete a.cursorDepois;
      delete b.colada;
      if (p.ini !== undefined) {
        a.fim = p.ini + k;
        b.ini = p.ini + k;
      }
      if (p.sel) {
        const [s0, s1] = p.sel;
        if (s0 < k) a.sel = [s0, Math.min(s1, k)];
        else delete a.sel;
        if (s1 > k) b.sel = [Math.max(0, s0 - k), s1 - k];
        else delete b.sel;
      }
      if (p.cursor !== undefined) {
        if (p.cursor <= k) delete b.cursor;
        else {
          delete a.cursor;
          b.cursor = p.cursor - k;
        }
      }
      out.push(a);
      p = b;
    }
    out.push(p);
  }
  return out;
}

// Primeira letra (com a pontuação que vem antes dela, como aspas) para a capitular
export function separarCapitular(texto) {
  const m = /^([«"“'‘(\[]*)(\p{L}|\p{N})/u.exec(texto);
  if (!m) return { letra: '', resto: texto };
  return { letra: m[1] + m[2], resto: texto.slice(m[0].length) };
}

// Pagina os capítulos. Devolve:
//   paginas: [{ linhas: [...], capitulos: [índices dos capítulos que começam nela], branca? }]
//   inicioCapitulo: [índice da página onde começa cada capítulo]
//   escritas: quantas páginas têm texto (a seguinte, em branco, também está em paginas)
// Cada linha: { linha (0 = primeira da página), tipo: 'texto' | 'titulo' | 'subtitulo' |
//   'capitular', estilo, x (px a partir da margem), largura (px disponíveis), palavras
//   (texto), justificar (texto), texto (título, subtítulo, capitular), linhas (capitular),
//   capitulo (índice), tokens (texto: as palavras com marcas: mao, riscada, semente, ini,
//   cursor, cursorDepois, vazia) }
export function paginar(capitulos, layout, medir) {
  const L = { ...LAYOUT_PADRAO, ...layout };
  const paginas = [];
  const inicioCapitulo = [];
  let pagina = null;
  let linha = 0;
  let recuoCapAte = -1; // linhas desta página com recuo da capitular (até este índice, exclusivo)
  let larguraCap = 0;

  const novaPagina = () => {
    pagina = { linhas: [], capitulos: [] };
    paginas.push(pagina);
    linha = 0;
    recuoCapAte = -1;
  };
  const restam = () => L.linhas - linha;
  novaPagina();

  capitulos.forEach((cap, ic) => {
    // título: 1 linha em branco antes (se não estiver no alto da página), o título e 1 em branco
    // (depois de um capítulo curto, só abaixo da capitular dele)
    linha = Math.max(linha, recuoCapAte);
    const antes = linha > 0 ? 1 : 0;
    if (restam() < antes + 2 + L.minLinhasAposTitulo) novaPagina();
    linha += linha > 0 ? 1 : 0;
    pagina.capitulos.push(ic);
    inicioCapitulo.push(paginas.length - 1);
    pagina.linhas.push({ linha, tipo: 'titulo', estilo: 'titulo', texto: cap.titulo, capitulo: ic, x: 0, largura: L.largura });
    linha += 2;

    let primeiro = true;
    let aposSubtitulo = false;
    for (const bloco of cap.blocos) {
      if (bloco.tipo === 'subtitulo') {
        linha = Math.max(linha, recuoCapAte); // centrado: não ao lado da capitular
        const antesS = linha > 0 ? 1 : 0;
        if (restam() < antesS + 1 + 2) novaPagina();
        linha += linha > 0 ? 1 : 0;
        pagina.linhas.push({ linha, tipo: 'subtitulo', estilo: 'subtitulo', texto: bloco.texto, capitulo: ic, x: 0, largura: L.largura, tokens: bloco.palavras?.filter((t) => !t.vazia) });
        linha += 1;
        aposSubtitulo = true;
        continue;
      }
      const estilo = bloco.tipo === 'resumo' ? 'resumo' : 'texto';
      // palavras: do texto, ou já prontas (com rasuras, letra à mão, cursor)
      const toks = bloco.palavras ? bloco.palavras.map((t) => ({ ...t })) : String(bloco.texto).split(/\s+/).filter(Boolean).map((t) => ({ t }));
      let capitular = null;
      let capCursor = null; // cursor na capitular: 'antes' | 'depois'
      let capSel = false; // a capitular está na seleção
      let colada = false;
      const f = toks[0];
      if (primeiro && f && !f.mao && !f.riscada && !f.vazia) {
        const { letra, resto } = separarCapitular(f.t);
        if (letra) {
          capitular = letra;
          if (f.cursor === 0) capCursor = 'antes';
          if (resto) {
            // a palavra que perdeu a primeira letra para a capitular continua colada a ela
            const r = { ...f, t: resto };
            if (f.ini !== undefined) r.ini = f.ini + letra.length;
            if (f.sel) {
              if (f.sel[0] < letra.length) capSel = true;
              if (f.sel[1] > letra.length) r.sel = [Math.max(0, f.sel[0] - letra.length), f.sel[1] - letra.length];
              else delete r.sel;
            }
            if (f.cursor !== undefined) {
              if (f.cursor === 0) delete r.cursor;
              else r.cursor = Math.max(0, f.cursor - letra.length);
            }
            toks[0] = r;
            colada = true;
          } else {
            toks.shift();
            if (f.sel) capSel = true;
            if (f.cursor > 0) capCursor = 'depois';
            if (f.cursorDepois) capCursor = 'depois';
          }
        }
      }
      const comRecuo = !primeiro && !aposSubtitulo;
      primeiro = false;
      aposSubtitulo = false;

      if (capitular) {
        // a capitular precisa das suas linhas inteiras na mesma página
        if (restam() < L.linhasCapitular) novaPagina();
        larguraCap = medir(capitular, 'capitular') + L.espacoCapitular;
        recuoCapAte = linha + L.linhasCapitular;
        const cap = { linha, tipo: 'capitular', estilo: 'capitular', texto: capitular, linhas: L.linhasCapitular, capitulo: ic, x: 0, largura: larguraCap };
        if (capCursor) cap.cursor = capCursor;
        if (capSel) cap.sel = true;
        pagina.linhas.push(cap);
      }
      // (palavras enormes cortadas para caber até na linha mais estreita: recuo + capitular)
      const limite = L.largura - L.recuo - (capitular ? medir(capitular, 'capitular') + L.espacoCapitular : 0);
      const palavras = partirLongas(toks, limite, medir, estilo);

      // quebra linha a linha (a largura depende da página: recuo da capitular)
      let restantes = palavras;
      let iLinha = 0;
      while (restantes.length) {
        if (restam() < 1) novaPagina();
        const recuoCap = linha < recuoCapAte ? larguraCap : 0;
        const recuoPar = iLinha === 0 && comRecuo ? L.recuo : 0;
        const x = recuoCap + recuoPar;
        const largura = L.largura - x;
        const [primeira] = quebrar(restantes, () => largura, medir, estilo, 1);
        pagina.linhas.push({
          linha,
          tipo: 'texto',
          estilo,
          palavras: primeira.map((p) => p.t),
          tokens: primeira,
          x,
          largura,
          justificar: true,
          colada: iLinha === 0 && colada,
          capitulo: ic,
        });
        restantes = restantes.slice(primeira.length);
        linha += 1;
        iLinha += 1;
      }
      // última linha do parágrafo: sem justificar
      const ultima = pagina.linhas.at(-1);
      if (ultima?.tipo === 'texto') ultima.justificar = false;
      // parágrafo curto ao lado da capitular: o próximo continua recuado até ela acabar
    }
  });

  // sem capítulos: só a página em branco
  const escritas = capitulos.length ? paginas.length : 0;
  if (!capitulos.length) paginas.length = 0;
  paginas.push({ linhas: [], capitulos: [], branca: true });
  return { paginas, inicioCapitulo, escritas };
}

// Livro aberto: a página p (1 = a primeira, à direita da guarda) fica no lado direito se for
// ímpar. A dupla s mostra as páginas 2s (esquerda; 0 = a guarda colada na capa) e 2s + 1.
export function duplaDaPagina(p) {
  return Math.floor(p / 2);
}
export function paginasDaDupla(s) {
  return { esquerda: 2 * s, direita: 2 * s + 1 };
}
// Dupla em que o livro para ao abrir: a da última página escrita (ou a primeira, se vazio)
export function duplaDeParada(escritas) {
  return duplaDaPagina(Math.max(1, escritas));
}
// Última dupla navegável: a que mostra a primeira página em branco
export function ultimaDupla(escritas) {
  return duplaDaPagina(escritas + 1);
}
