// Decoração dourada dos livros, desenhada em canvas uma vez por TEMA (não por volume):
//   lombadas — um painel por tema: filetes da cabeça e do pé, filetes junto às nervuras,
//              molduras, ornamentos (flor-de-lis em losango) e o título;
//   capas    — frente (moldura dupla, cantoneiras e o emblema da categoria em relevo) e
//              verso (só a moldura), por tema;
//   numerais — I a XL, para a era e o volume de cada exemplar (o shader escolhe a célula
//              por instância, então o número de livros não pesa na memória).
// Canais de cada textura: R = ouro, G = altura (0,5 = couro liso; menos = gravado, mais =
// em relevo), B = sulco sem ouro ("gravação cega", escurece o couro), A = rótulo
// de couro escuro (255 = sem rótulo, 128 = rótulo; nunca 0, para o canvas não perder o RGB
// ao pré-multiplicar o alfa).
// O desgaste do ouro e do couro é feito no shader (livros.js), diferente em cada exemplar.
import * as THREE from 'three';
import { romano } from './acervo.js';
import { faixasLombada, medidasLivro, LOMBADA } from './livro-geometria.js';

export const FONTE_TITULO = 'IM Fell English';
const ALT_LOMBADA = 1280; // px da altura do livro na textura da lombada
const ALT_CAPA = 768;
const PAD = 8;
export const NUMERAIS = { total: 40, colunas: 8, celula: [192, 112] };

let fontes = null;
export function carregarFontes() {
  if (!fontes) {
    const lista = [
      new FontFace('Cinzel', 'url(./fonts/Cinzel.ttf)', { weight: '400 900' }),
      new FontFace(FONTE_TITULO, 'url(./fonts/IMFellEnglish.ttf)'),
    ];
    fontes = Promise.all(lista.map((f) => f.load().then((ff) => document.fonts.add(ff)))).catch((e) => {
      console.warn('Fonte dos livros não carregou; usando serifada do sistema.', e);
    });
  }
  return fontes;
}

// Ícone do app como silhueta branca (fill="currentColor" vira branco)
const imagens = new Map();
function imagemSvg(nome) {
  if (!imagens.has(nome)) {
    imagens.set(
      nome,
      fetch(`./emblemas/${nome}.svg`)
        .then((r) => {
          if (!r.ok) throw new Error(`${nome}.svg: ${r.status}`);
          return r.text();
        })
        .then((t) => {
          const img = new Image();
          img.src = URL.createObjectURL(new Blob([t.replaceAll('currentColor', '#fff')], { type: 'image/svg+xml' }));
          return img.decode().then(() => img);
        })
        .catch((e) => {
          console.warn('Emblema não carregou:', e);
          return null;
        })
    );
  }
  return imagens.get(nome);
}

// Três camadas em tons de cinza, juntadas depois nos canais R, G e B
function camadas(L, A) {
  const nova = (fundo) => {
    const c = document.createElement('canvas');
    c.width = L;
    c.height = A;
    const x = c.getContext('2d');
    x.fillStyle = fundo;
    x.fillRect(0, 0, L, A);
    return x;
  };
  return { ouro: nova('#000'), altura: nova('rgb(128,128,128)'), cego: nova('#000'), rotulo: nova('#000'), L, A };
}

function juntar(cm) {
  const { L, A } = cm;
  const o = cm.ouro.getImageData(0, 0, L, A).data;
  const h = cm.altura.getImageData(0, 0, L, A).data;
  const c = cm.cego.getImageData(0, 0, L, A).data;
  const r = cm.rotulo.getImageData(0, 0, L, A).data;
  const saida = document.createElement('canvas');
  saida.width = L;
  saida.height = A;
  const sx = saida.getContext('2d');
  const img = sx.createImageData(L, A);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = o[i];
    d[i + 1] = h[i];
    d[i + 2] = c[i];
    d[i + 3] = 255 - Math.round((r[i] * 127) / 255);
  }
  sx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(saida);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.userData.canvas = saida; // capturas e depuração
  return t;
}

// Desenha a mesma forma nas camadas: ouro (com altura de gravado) ou cego
function gravar(cm, desenhar, { ouro = true, altura = 92 } = {}) {
  for (const [ctx, cor] of [
    [ouro ? cm.ouro : cm.cego, '#fff'],
    [cm.altura, `rgb(${altura},${altura},${altura})`],
  ]) {
    ctx.save();
    ctx.fillStyle = cor;
    ctx.strokeStyle = cor;
    desenhar(ctx);
    ctx.restore();
  }
}

// Silhueta de um SVG (já carregado) gravada em ouro; altura > 128 = em relevo
function gravarSvg(cm, img, x, y, w, h, { altura = 196, girar = 0, espelharX = false, espelharY = false } = {}) {
  if (!img) return;
  // pinta a silhueta numa cor e põe no lugar (drawImage não tinge: usa composição)
  const tingida = (cor) => {
    const c = document.createElement('canvas');
    c.width = Math.ceil(w);
    c.height = Math.ceil(h);
    const x2 = c.getContext('2d');
    x2.drawImage(img, 0, 0, c.width, c.height);
    x2.globalCompositeOperation = 'source-in';
    x2.fillStyle = cor;
    x2.fillRect(0, 0, c.width, c.height);
    return c;
  };
  for (const [ctx, cor] of [[cm.ouro, '#fff'], [cm.altura, `rgb(${altura},${altura},${altura})`]]) {
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(girar);
    ctx.scale(espelharX ? -1 : 1, espelharY ? -1 : 1);
    ctx.drawImage(tingida(cor), -w / 2, -h / 2, w, h);
    ctx.restore();
  }
}

function linhaH(cm, x0, x1, y, esp, opcoes) {
  gravar(cm, (c) => c.fillRect(x0, y - esp / 2, x1 - x0, esp), opcoes);
}

function moldura(cm, x0, y0, x1, y1, esp, opcoes) {
  gravar(cm, (c) => {
    c.lineWidth = esp;
    c.strokeRect(x0, y0, x1 - x0, y1 - y0);
  }, opcoes);
}

// Texto em ouro, ajustado à largura; devolve o tamanho usado
function texto(cm, linhas, cx, cy, largura, alturaMax, { tamanhoMax = 999, espaco = 0.06 } = {}) {
  const c0 = cm.ouro;
  let tam = Math.min(tamanhoMax, alturaMax / (linhas.length * 1.02));
  c0.font = `${tam}px "${FONTE_TITULO}", Georgia, serif`;
  const medir = (l) => c0.measureText(l).width + tam * espaco * (l.length - 1);
  const maior = Math.max(...linhas.map(medir));
  if (maior > largura) tam *= largura / maior;
  const passo = tam * 1.02;
  gravar(cm, (c) => {
    c.font = `${tam}px "${FONTE_TITULO}", Georgia, serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.letterSpacing = `${tam * espaco}px`;
    linhas.forEach((l, i) => c.fillText(l, cx + (tam * espaco) / 2, cy + (i - (linhas.length - 1) / 2) * passo + tam * 0.06));
  });
  return tam;
}

// Losango com flor-de-lis, o ornamento dos painéis da lombada (como nas referências)
function ornamento(cm, flor, cx, cy, w, h) {
  const r = Math.min(w * 0.36, h * 0.38);
  gravar(cm, (c) => {
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(cx, cy - r);
    c.lineTo(cx + r * 0.72, cy);
    c.lineTo(cx, cy + r);
    c.lineTo(cx - r * 0.72, cy);
    c.closePath();
    c.stroke();
    // pontinhos nos vértices
    for (const [dx, dy] of [[0, -1.18], [0.9, 0], [0, 1.18], [-0.9, 0]]) {
      c.beginPath();
      c.arc(cx + dx * r, cy + dy * r, 2.6, 0, Math.PI * 2);
      c.fill();
    }
  });
  const f = r * 0.95;
  gravarSvg(cm, flor, cx - f / 2, cy - f / 2, f, f, { altura: 104 });
}

// Painel de um tema na textura das lombadas (w x h px). Devolve os retângulos onde entram
// a era e o volume (em uv da lombada).
function desenharLombada(cm, x0, w, h, tema, flor) {
  const f = faixasLombada();
  const Y = (v) => (1 - v) * h; // canvas: y para baixo; v para cima
  const meiaNerv = (LOMBADA.nervura * h) / 2;
  const mx0 = x0 + w * 0.08, mx1 = x0 + w * 0.92;

  // filetes cegos ao longo das bordas (o couro dobra para a capa)
  for (const u of [0.035, 0.965]) gravar(cm, (c) => c.fillRect(x0 + w * u - 1, 0, 2, h), { ouro: false, altura: 104 });

  // cabeça e pé: filete duplo e uma fileira de pontos (a "rodinha" do encadernador)
  for (const [vA, dir] of [[f.cabeca, 1], [f.pe, -1]]) {
    const y = Y(vA);
    linhaH(cm, x0 + 4, x0 + w - 4, y - dir * 4, 3);
    linhaH(cm, x0 + 4, x0 + w - 4, y - dir * 10, 1.6);
    gravar(cm, (c) => {
      for (let x = x0 + 10; x < x0 + w - 8; x += 9) {
        c.beginPath();
        c.arc(x, y - dir * (h * 0.022), 1.8, 0, Math.PI * 2);
        c.fill();
      }
    });
  }
  // filetes duplos junto a cada nervura
  for (const v of f.nervuras) {
    const y = Y(v);
    for (const s of [-1, 1]) {
      linhaH(cm, x0 + 3, x0 + w - 3, y + s * (meiaNerv + 5), 2.4);
      linhaH(cm, x0 + 3, x0 + w - 3, y + s * (meiaNerv + 11), 1.3);
    }
  }
  const rects = {};
  for (const p of f.paineis) {
    const y0 = Y(p.v1) + 18, y1 = Y(p.v0) - 18;
    moldura(cm, mx0, y0, mx1, y1, 1.6);
    const cy = (y0 + y1) / 2, cx = x0 + w / 2, larg = mx1 - mx0, alt = y1 - y0;
    if (p.tipo === 'ornamento') ornamento(cm, flor, cx, cy, larg, alt);
    else if (p.tipo === 'titulo') {
      if (tema.etiqueta) {
        // etiqueta de couro escuro colada no painel, levemente em relevo, com filete de ouro
        const ins = 7;
        cm.rotulo.fillStyle = '#fff';
        cm.rotulo.fillRect(mx0 + ins, y0 + ins, larg - 2 * ins, alt - 2 * ins);
        cm.altura.fillStyle = 'rgb(140,140,140)';
        cm.altura.fillRect(mx0 + ins, y0 + ins, larg - 2 * ins, alt - 2 * ins);
        moldura(cm, mx0 + ins + 5, y0 + ins + 5, mx1 - ins - 5, y1 - ins - 5, 1.2, { altura: 150 });
      }
      texto(cm, tema.titulo, cx, cy, larg * 0.7, alt * 0.62, { tamanhoMax: larg * 0.22 });
    } else if (p.tipo === 'era' || p.tipo === 'volume') {
      // a parte de baixo do painel recebe o numeral (do exemplar); em cima, o rótulo
      const rotulo = p.tipo === 'era' ? 'ERA' : 'VOL.';
      const tamR = Math.min(larg * 0.2, alt * 0.22);
      texto(cm, [rotulo], cx, y0 + alt * 0.24, larg * 0.6, tamR * 1.1, { tamanhoMax: tamR });
      // retângulo do numeral: proporção da célula (NUMERAIS.celula) dentro da área livre
      const [cw, ch] = NUMERAIS.celula;
      const areaW = larg * 0.86, areaH = alt * 0.58;
      const k = Math.min(areaW / cw, areaH / ch);
      const nw = cw * k, nh = ch * k;
      const ncx = cx - x0, ncy = y0 + alt * 0.66;
      rects[p.tipo] = [(ncx - nw / 2) / w, 1 - (ncy + nh / 2) / h, (ncx + nw / 2) / w, 1 - (ncy - nh / 2) / h];
    }
  }
  return rects;
}

// Capa (w x h px): moldura cega na borda, moldura dourada dupla, cantoneiras; na frente,
// o emblema em relevo; no verso, uma flor-de-lis pequena.
function desenharCapa(cm, x0, y0, w, h, { emblema, canto, flor, frente }) {
  const ins = (f) => [x0 + w * f, y0 + w * f, x0 + w * (1 - f), y0 + h - w * f];
  moldura(cm, ...ins(0.045), 2, { ouro: false, altura: 100 });
  moldura(cm, ...ins(0.085), 2.6);
  moldura(cm, ...ins(0.11), 1.4);
  const [a0, b0, a1, b1] = ins(0.11);
  const tc = w * 0.11;
  // cantoneira desenhada para o canto de cima à esquerda; espelhada para os outros
  for (const [x, y, ex, ey] of [[a0 + 4, b0 + 4, false, false], [a1 - 4 - tc, b0 + 4, true, false], [a0 + 4, b1 - 4 - tc, false, true], [a1 - 4 - tc, b1 - 4 - tc, true, true]]) {
    gravarSvg(cm, canto, x, y, tc, tc, { altura: 104, espelharX: ex, espelharY: ey });
  }
  const cx = x0 + w / 2;
  if (frente) {
    const e = w * 0.42;
    gravarSvg(cm, emblema, cx - e / 2, y0 + h * 0.46 - e / 2, e, e, { altura: 200 });
  } else {
    const e = w * 0.12;
    gravarSvg(cm, flor, cx - e / 2, y0 + h / 2 - e / 2, e, e, { altura: 104 });
  }
}

function numeral(cm, x0, y0, n) {
  const [cw, ch] = NUMERAIS.celula;
  // mesmo tamanho para todos; só os numerais compridos encolhem para caber
  texto(cm, [romano(n)], x0 + cw / 2, y0 + ch / 2, cw * 0.9, ch * 0.78, { espaco: 0.04, tamanhoMax: ch * 0.6 });
}

// Cria as três texturas. temas: lista de TEMAS. Devolve
// { lombadas: { textura, rect: {tema: [u0,v0,su,sv]}, era: {tema: [u0,v0,u1,v1]}, volume },
//   capas: { textura, frente: {tema: rect}, tras: {tema: rect} }, numerais: { textura } }
export async function criarDecoracao(temas) {
  await carregarFontes();
  const [flor, canto, ...emblemas] = await Promise.all([
    imagemSvg('orn_flor_de_lis'),
    imagemSvg('orn_cantoneira'),
    ...temas.map((t) => imagemSvg(t.emblema)),
  ]);

  // ---- lombadas: largura de cada painel pela curva real da lombada (sem esticar)
  const larguras = temas.map((t) => {
    const m = medidasLivro(t);
    return Math.round((ALT_LOMBADA * m.arco) / m.H);
  });
  const LL = larguras.reduce((s, w) => s + w + PAD, PAD);
  const cl = camadas(LL, ALT_LOMBADA);
  const rectL = {}, era = {}, volume = {};
  let x = PAD;
  temas.forEach((t, i) => {
    const w = larguras[i];
    const r = desenharLombada(cl, x, w, ALT_LOMBADA, t, flor);
    rectL[t.chave] = [x / LL, 0, w / LL, 1];
    era[t.chave] = r.era;
    volume[t.chave] = r.volume;
    x += w + PAD;
  });

  // ---- capas: frente na primeira fileira, verso na segunda
  const largCapa = temas.map((t) => {
    const m = medidasLivro(t);
    return Math.round((ALT_CAPA * (m.capa.z1 - m.capa.z0)) / m.H);
  });
  const LC = largCapa.reduce((s, w) => s + w + PAD, PAD);
  const AC = 2 * ALT_CAPA + 3 * PAD;
  const cc = camadas(LC, AC);
  const frente = {}, tras = {};
  x = PAD;
  temas.forEach((t, i) => {
    const w = largCapa[i];
    for (const [fileira, ehFrente, alvo] of [[0, true, frente], [1, false, tras]]) {
      const y0 = PAD + fileira * (ALT_CAPA + PAD);
      desenharCapa(cc, x, y0, w, ALT_CAPA, { emblema: emblemas[i], canto, flor, frente: ehFrente });
      alvo[t.chave] = [x / LC, 1 - (y0 + ALT_CAPA) / AC, w / LC, ALT_CAPA / AC];
    }
    x += w + PAD;
  });

  // ---- numerais
  const [cw, ch] = NUMERAIS.celula;
  const linhas = Math.ceil(NUMERAIS.total / NUMERAIS.colunas);
  const cn = camadas(cw * NUMERAIS.colunas, ch * linhas);
  for (let n = 1; n <= NUMERAIS.total; n++) {
    const k = n - 1;
    numeral(cn, (k % NUMERAIS.colunas) * cw, Math.floor(k / NUMERAIS.colunas) * ch, n);
  }

  return {
    lombadas: { textura: juntar(cl), rect: rectL, era, volume },
    capas: { textura: juntar(cc), frente, tras },
    numerais: { textura: juntar(cn), colunas: NUMERAIS.colunas, linhas },
  };
}
