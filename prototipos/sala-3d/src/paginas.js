// Páginas do livro aberto, desenhadas em canvas: papel envelhecido (manchas, fibras,
// bordas tostadas, pontos de mofo, sombra do vinco), texto em IM Fell English justificado,
// capitular em vermelho e o número da página. A paginação (o que vai em cada linha) é a de
// paginacao.js, com a medida do próprio canvas.
//
// Páginas ímpares ficam à direita (o vinco à esquerda da folha); pares, à esquerda.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { carregarFontes, FONTE_TITULO } from './decoracao-livros.js';
import { paginar, capitulosParaLivro } from './paginacao.js';
import { aleatorio } from './texturas.js';
import { rabisco } from './rasura.js';

// letra das correções escritas à mão (Italianno, OFL: public/fonts/OFL-Italianno.txt)
export const FONTE_MAO = 'Italianno';

let italico = null;
export function carregarFontesTexto() {
  if (!italico) {
    const f = new FontFace(FONTE_TITULO, 'url(./fonts/IMFellEnglish-Italic.ttf)', { style: 'italic' });
    const mao = new FontFace(FONTE_MAO, 'url(./fonts/Italianno.ttf)');
    italico = Promise.all([
      carregarFontes(),
      f.load().then((ff) => document.fonts.add(ff)),
      mao.load().then((ff) => document.fonts.add(ff)),
    ]).catch((e) => {
      console.warn('Uma das letras das páginas não carregou; o navegador usa outra.', e);
    });
  }
  return italico;
}

function hash(t) {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return h >>> 0;
}

// largura e altura da página em metros (do bloco de páginas do livro)
export function criarImpressor(larguraM, alturaM) {
  const P = CONFIG.leitura.pagina;
  const CW = P.pxLargura;
  const CH = Math.round((CW * alturaM) / larguraM);
  const M = P.margens;
  const area = {
    largura: Math.round(CW * (1 - M.dentro - M.fora)),
    altura: Math.round(CH * (1 - M.cima - M.baixo)),
  };
  const entrelinha = CW * P.entrelinha;
  const tamanho = entrelinha * P.corpo; // px da letra do texto
  const linhas = Math.floor(area.altura / entrelinha);
  const fontes = {
    texto: `${tamanho}px "${FONTE_TITULO}", Georgia, serif`,
    resumo: `italic ${tamanho}px "${FONTE_TITULO}", Georgia, serif`,
    titulo: `${tamanho * 1.5}px "${FONTE_TITULO}", Georgia, serif`,
    subtitulo: `italic ${tamanho * 1.08}px "${FONTE_TITULO}", Georgia, serif`,
    capitular: '', // abaixo: depende da altura das maiúsculas da fonte
    numero: `${tamanho * 0.82}px "${FONTE_TITULO}", Georgia, serif`,
  };
  const ctxMedida = document.createElement('canvas').getContext('2d');
  // capitular: o alto dela no alto das maiúsculas da 1ª linha; a altura, em linhas
  // (P.capitularLinhas, pode ser fracionária): com 2, a base fica na base da 2ª linha; com
  // menos, ela é menor e a base fica entre as duas (o texto ao lado ainda recua 2 linhas)
  ctxMedida.font = `100px "${FONTE_TITULO}", Georgia, serif`;
  const maiuscula = ctxMedida.measureText('H').actualBoundingBoxAscent / 100 || 0.66;
  const alturaLinhas = Math.max(1, P.capitularLinhas || 3);
  const linhasCap = Math.ceil(alturaLinhas - 1e-9);
  const alturaCap = (alturaLinhas - 1) * entrelinha + maiuscula * tamanho; // px, do alto à base
  fontes.capitular = `${(alturaCap / maiuscula).toFixed(1)}px "${FONTE_TITULO}", Georgia, serif`;
  // letra à mão: o "x" dela um pouco maior que o do texto impresso (a Italianno é miúda)
  const alturaX = (fonte) => {
    ctxMedida.font = `100px ${fonte}`;
    return ctxMedida.measureText('x').actualBoundingBoxAscent / 100 || 0.4;
  };
  const tamMao = tamanho * (alturaX(`"${FONTE_TITULO}", Georgia, serif`) / alturaX(`"${FONTE_MAO}", cursive`)) * P.mao.escala;
  fontes.mao = `${tamMao.toFixed(1)}px "${FONTE_MAO}", cursive`;
  const cache = new Map();
  function medir(texto, estilo) {
    const k = estilo + '\u0000' + texto;
    let w = cache.get(k);
    if (w === undefined) {
      ctxMedida.font = fontes[estilo] || fontes.texto;
      w = ctxMedida.measureText(texto).width;
      cache.set(k, w);
    }
    return w;
  }
  const layout = { largura: area.largura, linhas, recuo: tamanho * 1.6, linhasCapitular: linhasCap, espacoCapitular: tamanho * 0.35, minLinhasAposTitulo: 3 };

  // ---------------------------------------------------------------- papel
  // base de papel (uma por lado e variante), desenhada uma vez
  const bases = new Map();
  function basePapel(lado, variante, cor) {
    const chave = `${lado}:${variante}:${cor}`;
    if (bases.has(chave)) return bases.get(chave);
    const c = document.createElement('canvas');
    c.width = CW;
    c.height = CH;
    const x = c.getContext('2d');
    const rnd = aleatorio(hash(chave));
    x.fillStyle = cor;
    x.fillRect(0, 0, CW, CH);
    // manchas largas e suaves (o papel nunca é de um tom só)
    for (let i = 0; i < 46; i++) {
      const px = rnd() * CW, py = rnd() * CH, r = CW * (0.06 + rnd() * 0.3);
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      const escuro = rnd() < 0.7;
      g.addColorStop(0, escuro ? `rgba(120,86,40,${0.025 + rnd() * 0.05})` : `rgba(255,248,225,${0.03 + rnd() * 0.05})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(px - r, py - r, 2 * r, 2 * r);
    }
    // fibras
    x.lineWidth = 1;
    for (let i = 0; i < 2600; i++) {
      const px = rnd() * CW, py = rnd() * CH, a = rnd() * Math.PI, l = 3 + rnd() * 14;
      x.strokeStyle = rnd() < 0.6 ? `rgba(110,80,40,${0.03 + rnd() * 0.05})` : `rgba(255,250,235,${0.05 + rnd() * 0.06})`;
      x.beginPath();
      x.moveTo(px, py);
      x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
      x.stroke();
    }
    // bordas tostadas (fora, cima e baixo), irregulares
    const borda = (x0, y0, x1, y1, larg) => {
      const g = x.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, `rgba(105,70,30,${0.3 + rnd() * 0.1})`);
      g.addColorStop(0.35, 'rgba(120,85,40,0.08)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      if (x0 === x1) x.fillRect(0, Math.min(y0, y1), CW, larg);
      else x.fillRect(Math.min(x0, x1), 0, larg, CH);
    };
    const lb = CW * 0.05;
    if (lado === 'direita') borda(CW, 0, CW - lb, 0, lb);
    else borda(0, 0, lb, 0, lb);
    borda(0, 0, 0, lb, lb);
    borda(0, CH, 0, CH - lb, lb);
    // manchas de umidade junto às bordas
    for (let i = 0; i < 14; i++) {
      const lado2 = Math.floor(rnd() * 3);
      const px = lado2 === 0 ? (lado === 'direita' ? CW : 0) + (rnd() - 0.5) * CW * 0.1 : rnd() * CW;
      const py = lado2 === 1 ? rnd() * CH * 0.04 : lado2 === 2 ? CH - rnd() * CH * 0.04 : rnd() * CH;
      const r = CW * (0.02 + rnd() * 0.07);
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `rgba(110,72,30,${0.08 + rnd() * 0.1})`);
      g.addColorStop(0.7, `rgba(110,72,30,${0.03 + rnd() * 0.04})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(px - r, py - r, 2 * r, 2 * r);
    }
    // sombra do vinco (a folha desce para dentro da costura)
    const gv = lado === 'direita' ? x.createLinearGradient(0, 0, CW * 0.12, 0) : x.createLinearGradient(CW, 0, CW * 0.88, 0);
    gv.addColorStop(0, 'rgba(60,38,16,0.42)');
    gv.addColorStop(0.25, 'rgba(70,45,20,0.16)');
    gv.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gv;
    x.fillRect(0, 0, CW, CH);
    bases.set(chave, c);
    return c;
  }

  // pontos de mofo (diferentes em cada página)
  function mofo(x, rnd) {
    const n = Math.floor(rnd() * 7);
    for (let i = 0; i < n; i++) {
      const px = rnd() * CW, py = rnd() * CH, r = CW * (0.002 + rnd() * 0.008);
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `rgba(120,70,30,${0.25 + rnd() * 0.3})`);
      g.addColorStop(1, 'rgba(120,70,30,0)');
      x.fillStyle = g;
      x.beginPath();
      x.arc(px, py, r, 0, Math.PI * 2);
      x.fill();
    }
  }

  // ---------------------------------------------------------------- texto
  // risco à mão por cima de uma palavra (rasura.js): traços levemente curvos
  function desenharRasura(x, px, yBase, w, semente) {
    const alto = tamanho * 0.74;
    const topo = yBase - alto + tamanho * 0.06;
    x.save();
    x.strokeStyle = P.mao.tinta;
    x.globalAlpha = 0.92;
    x.lineCap = 'round';
    x.lineJoin = 'round';
    for (const t of rabisco(w, alto, semente)) {
      const mx = (t.x0 + t.x1) / 2, my = (t.y0 + t.y1) / 2;
      const dx = t.x1 - t.x0, dy = t.y1 - t.y0;
      const l = Math.hypot(dx, dy) || 1;
      const curva = (t.espessura - 0.1) * alto * 0.8;
      x.lineWidth = Math.max(1, t.espessura * alto);
      x.beginPath();
      x.moveTo(px + t.x0, topo + t.y0);
      x.quadraticCurveTo(px + mx - (dy / l) * curva, topo + my + (dx / l) * curva, px + t.x1, topo + t.y1);
      x.stroke();
    }
    x.restore();
  }

  // cursor de escrita: um traço fino na tinta da pena
  function desenharCursor(x, cx, yBase, alto = tamanho * 1.05) {
    x.save();
    x.globalCompositeOperation = 'source-over';
    x.globalAlpha = 0.85;
    x.fillStyle = P.mao.tinta;
    x.fillRect(cx - tamanho * 0.03, yBase - alto * 0.82, Math.max(1.5, tamanho * 0.06), alto);
    x.restore();
  }

  // palavras de uma linha de texto: medidas e espaço entre elas (o mesmo para desenhar e
  // para achar a palavra sob o clique)
  function posicoes(l) {
    const toks = l.tokens || l.palavras.map((t) => ({ t }));
    const est = (t) => (t.mao ? 'mao' : l.estilo);
    const espaco = medir(' ', l.estilo);
    const larguras = toks.map((t) => medir(t.t, est(t)));
    const soma = larguras.reduce((s, w) => s + w, 0);
    let gap = espaco;
    if (l.justificar && toks.length > 1) {
      const g = (l.largura - soma) / (toks.length - 1);
      if (g < espaco * 3) gap = g;
    }
    return { toks, est, espaco, larguras, gap };
  }

  const margemEsq = (numero) => (numero % 2 ? CW * M.dentro : CW * M.fora);

  // O que está sob o ponto (cx, cy) do canvas da página `numero`: { capitulo, pos } (pos =
  // posição no texto do capítulo, se as palavras a tiverem; inicio: no título ou na
  // capitular), ou { abaixo: true } (abaixo do último texto da página), ou null (fora).
  function posicaoEm(pagina, numero, cx, cy) {
    const x0 = margemEsq(numero), y0 = CH * M.cima;
    const linha = (cy - y0) / entrelinha;
    if (cx < x0 - CW * 0.06 || cx > x0 + area.largura + CW * 0.06 || linha < -1.5 || cy > CH * (1 - M.baixo * 0.5)) return null;
    const ls = (pagina?.linhas || []).filter((l) => l.tipo !== 'capitular');
    const fundo = ls.reduce((m, l) => Math.max(m, l.linha), -1);
    if (!ls.length || linha > fundo + 1.6) return { abaixo: true };
    const row = Math.max(0, Math.floor(linha));
    // a linha mais próxima (de preferência a desta altura ou a de cima)
    let melhor = null;
    for (const l of ls) {
      const d = l.linha <= row ? row - l.linha : (l.linha - row) * 1.5;
      if (!melhor || d < melhor.d) melhor = { l, d };
    }
    const l = melhor.l;
    if (l.tipo === 'titulo') return { capitulo: l.capitulo, inicio: true, titulo: true };
    const cap = (pagina.linhas || []).find((c) => c.tipo === 'capitular' && c.capitulo === l.capitulo && row >= c.linha && row < c.linha + c.linhas);
    if (cap && cx < x0 + l.x) return { capitulo: l.capitulo, inicio: true };
    if (!l.tokens?.length) return { capitulo: l.capitulo };
    let xs, ws;
    if (l.tipo === 'subtitulo') {
      const esp = medir(' ', 'subtitulo');
      ws = l.tokens.map((t) => medir(t.t, 'subtitulo'));
      let px = x0 + area.largura / 2 - medir(l.texto, 'subtitulo') / 2;
      xs = [];
      for (let i = 0; i < ws.length; i++) {
        xs.push(px);
        px += ws[i] + esp;
      }
    } else {
      const { toks, larguras, gap } = posicoes(l);
      let px = x0 + l.x;
      xs = [];
      ws = larguras;
      for (let i = 0; i < toks.length; i++) {
        xs.push(px);
        px += larguras[i] + gap;
      }
    }
    // a palavra viva mais próxima (as riscadas não estão no texto)
    let alvo = null;
    l.tokens.forEach((t, i) => {
      if (t.riscada || t.ini === undefined) return;
      const d = cx < xs[i] ? xs[i] - cx : cx > xs[i] + ws[i] ? cx - xs[i] - ws[i] : 0;
      if (!alvo || d < alvo.d) alvo = { t, i, d };
    });
    if (!alvo) return { capitulo: l.capitulo };
    const { t, i } = alvo;
    // letra mais perto do clique dentro da palavra
    const estilo = l.tipo === 'subtitulo' ? 'subtitulo' : t.mao ? 'mao' : l.estilo;
    let k = 0, dk = Infinity;
    for (let j = 0; j <= t.t.length; j++) {
      const d = Math.abs(xs[i] + medir(t.t.slice(0, j), estilo) - cx);
      if (d < dk) {
        dk = d;
        k = j;
      }
    }
    return { capitulo: l.capitulo, pos: t.ini + k };
  }

  function desenharLinha(x, l, x0, y0, rnd, numero, opcoes) {
    const P2 = CONFIG.leitura.pagina;
    const yBase = y0 + (l.linha + 0.78) * entrelinha;
    x.fillStyle = P2.tinta;
    if (l.tipo === 'titulo') {
      x.font = fontes.titulo;
      x.textAlign = 'center';
      x.globalAlpha = 0.93;
      x.fillText(l.texto, x0 + area.largura / 2, yBase + entrelinha * 0.12);
      // filete curto embaixo do título
      const w = Math.min(area.largura * 0.28, medir(l.texto, 'titulo') * 0.6);
      x.globalAlpha = 0.55;
      x.fillRect(x0 + area.largura / 2 - w / 2, yBase + entrelinha * 0.52, w, Math.max(1, tamanho * 0.06));
      x.textAlign = 'left';
      return;
    }
    if (l.tipo === 'subtitulo') {
      x.font = fontes.subtitulo;
      x.textAlign = 'center';
      x.globalAlpha = 0.9;
      x.fillText(l.texto, x0 + area.largura / 2, yBase);
      x.textAlign = 'left';
      return;
    }
    if (l.tipo === 'capitular') {
      x.font = fontes.capitular;
      x.fillStyle = P2.rubrica;
      x.globalAlpha = 0.92;
      // o alto da capitular no alto das maiúsculas da 1ª linha
      const baseCap = y0 + (l.linha + 0.78) * entrelinha - maiuscula * tamanho + alturaCap;
      x.fillText(l.texto, x0 - tamanho * 0.04, baseCap);
      if (opcoes.selecao && l.sel) {
        x.fillStyle = P2.selecao;
        x.globalAlpha = 1;
        x.fillRect(x0 - tamanho * 0.06, baseCap - alturaCap - tamanho * 0.15, medir(l.texto, 'capitular') + tamanho * 0.04, alturaCap + tamanho * 0.4);
      }
      if (opcoes.cursor && l.cursor) {
        const cx = l.cursor === 'antes' ? x0 - tamanho * 0.12 : x0 - tamanho * 0.04 + medir(l.texto, 'capitular');
        desenharCursor(x, cx, yBase);
      }
      return;
    }
    // texto justificado (a última linha do parágrafo, não). Palavras à mão na letra e na tinta
    // da pena; rasuras por cima das riscadas
    const { toks, est, espaco, larguras, gap } = posicoes(l);
    // tremor da tinta: o mesmo a cada vez que a linha é desenhada (a página é redesenhada
    // enquanto se escreve)
    const r = aleatorio(hash(`linha ${numero}:${l.linha}:${toks.map((t) => t.t).join(' ')}`));
    const alfa = 0.86 + r() * 0.1;
    let px = x0 + l.x;
    const tremor = tamanho * 0.012;
    // seleção (enquanto se escreve): fundo das letras escolhidas, com o espaço entre duas
    // palavras inteiras
    if (opcoes.selecao && toks.some((t) => t.sel)) {
      let sx = x0 + l.x;
      x.fillStyle = P2.selecao;
      x.globalAlpha = 1;
      toks.forEach((t, i) => {
        if (t.sel) {
          const a = sx + medir(t.t.slice(0, t.sel[0]), est(t));
          let b = sx + medir(t.t.slice(0, t.sel[1]), est(t));
          if (t.sel[1] >= t.t.length && toks[i + 1]?.sel?.[0] === 0) b = sx + larguras[i] + gap;
          x.fillRect(a, yBase - tamanho * 0.95, b - a, tamanho * 1.25);
        }
        sx += larguras[i] + gap;
      });
    }
    toks.forEach((t, i) => {
      const w = larguras[i];
      if (t.t) {
        if (t.mao) {
          x.font = fontes.mao;
          x.fillStyle = P.mao.tinta;
          x.globalAlpha = 0.9;
          x.fillText(t.t, px, yBase + (r() - 0.5) * tremor * 3);
        } else {
          x.font = fontes[l.estilo] || fontes.texto;
          x.fillStyle = P2.tinta;
          x.globalAlpha = alfa;
          x.fillText(t.t, px, yBase + (r() - 0.5) * tremor);
        }
      }
      if (t.riscada) desenharRasura(x, px, yBase, w, t.semente);
      if (opcoes.cursor) {
        if (t.cursor !== undefined) desenharCursor(x, px + medir(t.t.slice(0, t.cursor), est(t)), yBase);
        else if (t.cursorDepois) desenharCursor(x, px + w + Math.min(gap, espaco * 1.2), yBase);
      }
      px += w + gap;
    });
  }

  // desenha uma página (objeto de paginar) no canvas; numero = página do livro (1 = a
  // primeira à direita), escala < 1 para as páginas que só passam ao folhear.
  // opcoes: cursor (desenha o cursor de escrita, se a página o tiver), selecao (o fundo do texto
  // selecionado), dica (texto apagado no alto de uma página em branco)
  function desenhar(pagina, numero, escala = 1, opcoes = {}) {
    const lado = numero % 2 ? 'direita' : 'esquerda';
    const c = document.createElement('canvas');
    c.width = Math.round(CW * escala);
    c.height = Math.round(CH * escala);
    const x = c.getContext('2d');
    x.scale(escala, escala);
    x.drawImage(basePapel(lado, numero % 3, P.papel), 0, 0);
    const rnd = aleatorio(hash(`pagina ${numero}`));
    mofo(x, rnd);
    const x0 = margemEsq(numero);
    const y0 = CH * M.cima;
    x.save();
    // tinta: um pouco de "multiplicar" para assentar no papel
    x.globalCompositeOperation = 'multiply';
    for (const l of pagina?.linhas || []) desenharLinha(x, l, x0, y0, rnd, numero, opcoes);
    if (opcoes.dica && !pagina?.linhas?.length) {
      x.font = fontes.texto;
      x.textAlign = 'center';
      x.globalAlpha = 0.42;
      x.fillStyle = P.tinta;
      opcoes.dica.split('\n').forEach((t, i) => x.fillText(t, x0 + area.largura / 2, y0 + (2.78 + i * 1.2) * entrelinha));
      x.textAlign = 'left';
    }
    if (pagina && !pagina.branca) {
      x.font = fontes.numero;
      x.textAlign = 'center';
      x.globalAlpha = 0.75;
      x.fillStyle = P.tinta;
      x.fillText(String(numero), x0 + area.largura / 2, CH * (1 - M.baixo * 0.45));
    }
    x.restore();
    return c;
  }

  // a guarda: papel colado no lado de dentro da capa
  function guarda(lado) {
    const c = document.createElement('canvas');
    c.width = CW;
    c.height = CH;
    const x = c.getContext('2d');
    x.drawImage(basePapel(lado, 9, P.guarda), 0, 0);
    return c;
  }

  return {
    pxLargura: CW,
    pxAltura: CH,
    layout,
    medir,
    // edicao: o que está sendo escrito (ver paginacao.capitulosParaLivro)
    paginar(volume, edicao = null) {
      const capitulos = capitulosParaLivro(volume, edicao);
      const r = paginar(capitulos, layout, medir);
      r.capitulos = capitulos;
      return r;
    },
    posicaoEm,
    desenhar,
    guarda,
  };
}

// textura a partir de um canvas de página
export function texturaDePagina(canvas, renderer) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer?.capabilities.getMaxAnisotropy() || 8);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
