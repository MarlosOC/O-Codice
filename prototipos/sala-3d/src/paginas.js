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

let italico = null;
export function carregarFontesTexto() {
  if (!italico) {
    const f = new FontFace(FONTE_TITULO, 'url(./fonts/IMFellEnglish-Italic.ttf)', { style: 'italic' });
    italico = Promise.all([carregarFontes(), f.load().then((ff) => document.fonts.add(ff))]).catch((e) => {
      console.warn('Itálico das páginas não carregou; o navegador inclina a letra.', e);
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
  // capitular: o alto dela no alto das maiúsculas da 1ª linha, a base na base da 3ª
  ctxMedida.font = `100px "${FONTE_TITULO}", Georgia, serif`;
  const maiuscula = ctxMedida.measureText('H').actualBoundingBoxAscent / 100 || 0.66;
  fontes.capitular = `${((2 * entrelinha + maiuscula * tamanho) / maiuscula).toFixed(1)}px "${FONTE_TITULO}", Georgia, serif`;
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
  const layout = { largura: area.largura, linhas, recuo: tamanho * 1.6, linhasCapitular: 3, espacoCapitular: tamanho * 0.35, minLinhasAposTitulo: 3 };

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
  function desenharLinha(x, l, x0, y0, rnd) {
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
      // a base da capitular fica na base da 3ª linha
      x.fillText(l.texto, x0 - tamanho * 0.04, y0 + (l.linha + l.linhas - 1 + 0.78) * entrelinha);
      return;
    }
    // texto justificado (a última linha do parágrafo, não)
    x.font = fontes[l.estilo] || fontes.texto;
    x.globalAlpha = 0.86 + rnd() * 0.1;
    const espaco = medir(' ', l.estilo);
    const larguras = l.palavras.map((w) => medir(w, l.estilo));
    const soma = larguras.reduce((s, w) => s + w, 0);
    let gap = espaco;
    if (l.justificar && l.palavras.length > 1) {
      const g = (l.largura - soma) / (l.palavras.length - 1);
      if (g < espaco * 3) gap = g;
    }
    let px = x0 + l.x;
    const tremor = tamanho * 0.012;
    l.palavras.forEach((w, i) => {
      x.fillText(w, px, yBase + (rnd() - 0.5) * tremor);
      px += larguras[i] + gap;
    });
  }

  // desenha uma página (objeto de paginar) no canvas; numero = página do livro (1 = a
  // primeira à direita), escala < 1 para as páginas que só passam ao folhear
  function desenhar(pagina, numero, escala = 1) {
    const lado = numero % 2 ? 'direita' : 'esquerda';
    const c = document.createElement('canvas');
    c.width = Math.round(CW * escala);
    c.height = Math.round(CH * escala);
    const x = c.getContext('2d');
    x.scale(escala, escala);
    x.drawImage(basePapel(lado, numero % 3, P.papel), 0, 0);
    const rnd = aleatorio(hash(`pagina ${numero}`));
    mofo(x, rnd);
    const x0 = lado === 'direita' ? CW * M.dentro : CW * M.fora;
    const y0 = CH * M.cima;
    x.save();
    // tinta: um pouco de "multiplicar" para assentar no papel
    x.globalCompositeOperation = 'multiply';
    for (const l of pagina?.linhas || []) desenharLinha(x, l, x0, y0, rnd);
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
    paginar(volume) {
      return paginar(capitulosParaLivro(volume), layout, medir);
    },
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
