// Paginação do livro aberto (lógica pura, sem DOM nem three.js; testada em
// tests/paginacao.test.mjs).
//
// Regras (pedido da fase 2 dos livros):
// - os capítulos correm pelas páginas, um depois do outro (um capítulo pode começar no meio
//   de uma página e terminar na seguinte);
// - cada capítulo abre com o título "Nome - I" (o numeral conta os capítulos do mesmo assunto
//   no volume) e uma letra capitular de três linhas;
// - depois da última página escrita vem uma página em branco.
//
// A medida do texto vem de fora (medir(texto, estilo) -> largura em px), para a mesma conta
// servir ao canvas (paginas.js) e aos testes (medida falsa, monoespaçada).
// Estilos: 'texto', 'resumo' (itálico), 'titulo', 'subtitulo', 'capitular'.
import { romano } from './acervo.js';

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

// Capítulos de um volume (de acervo.volumesDaEra) no formato do livro: título com o numeral
// do assunto, o resumo em itálico e, em seguida, os textos da crônica.
export function capitulosParaLivro(volume) {
  const porAssunto = new Map();
  return (volume.capitulos || []).map((c) => {
    const n = (porAssunto.get(c.id) || 0) + 1;
    porAssunto.set(c.id, n);
    const blocos = [];
    if (c.resumo && c.resumo.trim()) blocos.push({ tipo: 'resumo', texto: c.resumo.trim().replace(/\s+/g, ' ') });
    for (const t of c.cronica || []) blocos.push(...blocosDoTexto(t));
    return { id: c.id, numero: c.numero, titulo: `${c.nome} - ${romano(n)}`, blocos };
  });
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
    const w = medir(p, estilo);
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

// Corta as palavras maiores que `limite` em pedaços que cabem (raro: URLs, nomes enormes)
function partirLongas(palavras, limite, medir, estilo) {
  const out = [];
  for (let p of palavras) {
    while (medir(p, estilo) > limite && p.length > 1) {
      let k = p.length - 1;
      while (k > 1 && medir(p.slice(0, k), estilo) > limite) k--;
      out.push(p.slice(0, k));
      p = p.slice(k);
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
//   capitulo (índice) }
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
        pagina.linhas.push({ linha, tipo: 'subtitulo', estilo: 'subtitulo', texto: bloco.texto, capitulo: ic, x: 0, largura: L.largura });
        linha += 1;
        aposSubtitulo = true;
        continue;
      }
      const estilo = bloco.tipo === 'resumo' ? 'resumo' : 'texto';
      let texto = bloco.texto;
      let capitular = null;
      if (primeiro) {
        const { letra, resto } = separarCapitular(texto);
        if (letra) {
          capitular = letra;
          texto = resto;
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
        pagina.linhas.push({ linha, tipo: 'capitular', estilo: 'capitular', texto: capitular, linhas: L.linhasCapitular, capitulo: ic, x: 0, largura: larguraCap });
      }
      // a palavra que perdeu a primeira letra para a capitular continua colada a ela
      // (palavras enormes cortadas para caber até na linha mais estreita: recuo + capitular)
      const limite = L.largura - L.recuo - (capitular ? medir(capitular, 'capitular') + L.espacoCapitular : 0);
      const palavras = partirLongas(texto.split(/\s+/).filter(Boolean), limite, medir, estilo);
      const colada = capitular && texto && !/^\s/.test(texto);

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
          palavras: primeira,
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
