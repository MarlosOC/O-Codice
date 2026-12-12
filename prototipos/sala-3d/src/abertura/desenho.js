// A tela de abertura: a constelação do emblema (emblema.json) desenhada num canvas 2D. Roda num
// Worker (trabalhador.js, com OffscreenCanvas: continua fluida enquanto a página monta a sala)
// ou, sem ele, na própria página (abertura.js). Sem DOM aqui: só o contexto 2D e números.
//
// 1. escuro, com um céu de estrelas muito sutil;
// 2. as estrelas surgem uma a uma nas cores das categorias e se ligam por fios de luz, com
//    pulsos que correm pelos fios (como os da Teia);
// 3. o emblema completo: os fios acendem em ouro e há um clarão (o título é DOM, abertura.js);
// 4. a constelação "respira" até a sala estar pronta; então as estrelas se desfazem em poeira,
//    que voa até a poeira do feixe de luar da biblioteca (alvos: pontos na tela), e o escuro some.

/** Os instantes (s) da montagem: quando cada estrela surge e quando cada fio começa a se
 *  estender (da estrela que surgiu antes para a outra). Puro: testado em tests/abertura.test.mjs. */
export function linhaDoTempo(C, emblema) {
  const n = emblema.estrelas.length;
  const S = C.surgir;
  const indice = new Map(emblema.estrelas.map((e, i) => [e.id, i]));
  const estrelas = emblema.estrelas.map((_, i) => (n > 1 ? S.inicio + ((S.fim - S.inicio) * i) / (n - 1) : S.inicio));
  const fios = emblema.lacos.map(([a, b]) => {
    let ia = indice.get(a), ib = indice.get(b);
    if (ia === undefined || ib === undefined) return null;
    if (estrelas[ib] < estrelas[ia]) [ia, ib] = [ib, ia];
    return { de: ia, para: ib, inicio: estrelas[ib] + S.duracao * 0.5 };
  }).filter(Boolean);
  return { estrelas, fios, montado: Math.max(...estrelas, ...fios.map((f) => f.inicio + C.fio.duracao)) };
}

// ---------------------------------------------------------------- utilidades
function sementes(s) {
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const limitar = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const suave = (a, b, x) => {
  const t = limitar((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const misturar = (c1, c2, k) => [c1[0] + (c2[0] - c1[0]) * k, c1[1] + (c2[1] - c1[1]) * k, c1[2] + (c2[2] - c1[2]) * k];
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${limitar(a)})`;
/** '#rrggbb' ou 'rgb(r, g, b)' -> [r, g, b] */
export function lerCor(s) {
  s = String(s || '').trim();
  if (s[0] === '#') {
    const h = s.length === 4 ? s.slice(1).split('').map((x) => x + x).join('') : s.slice(1, 7);
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  const m = s.match(/[\d.]+/g);
  return m ? m.slice(0, 3).map(Number) : [255, 255, 255];
}

// um brilho redondo (pré-desenhado uma vez por cor): o halo das estrelas e dos pulsos
function criarBrilho(cor, tam = 64) {
  const c = new OffscreenCanvas(tam, tam);
  const g = c.getContext('2d');
  const r = tam / 2;
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, rgba(misturar(cor, [255, 255, 255], 0.7), 1));
  gr.addColorStop(0.1, rgba(misturar(cor, [255, 255, 255], 0.2), 0.9));
  gr.addColorStop(0.3, rgba(cor, 0.45));
  gr.addColorStop(0.6, rgba(cor, 0.12));
  gr.addColorStop(1, rgba(cor, 0));
  g.fillStyle = gr;
  g.fillRect(0, 0, tam, tam);
  return c;
}

// ---------------------------------------------------------------- a abertura
/** ctx: CanvasRenderingContext2D (de um OffscreenCanvas ou de um canvas). cores: { fundo, ouro,
 *  ouroClaro, ciano, luar, cats: { personagem: '#…', … } } (do tema, lidas pela página).
 *  C: CONFIG.abertura. reduzido: prefers-reduced-motion (sem voos nem pulsos, só fades). */
export function criarDesenho({ ctx, cores, C, emblema, reduzido = false }) {
  const cor = {
    fundo: lerCor(cores.fundo),
    ouro: lerCor(cores.ouro),
    ouroClaro: lerCor(cores.ouroClaro),
    ciano: lerCor(cores.ciano),
    luar: lerCor(cores.luar),
  };
  const corCat = (k) => lerCor(cores.cats?.[k] || cores.ouro);
  const L = linhaDoTempo(reduzido ? { ...C, surgir: { ...C.surgir, ...C.reduzido.surgir } } : C, emblema);
  const T = reduzido ? { ...C, ...C.reduzido } : C;
  const estrelas = emblema.estrelas.map((e, i) => ({ ...e, cor: corCat(e.categoria), t: L.estrelas[i], fase: i * 1.7 }));
  const fios = L.fios.map((f) => ({ ...f, a: estrelas[f.de], b: estrelas[f.para] }));
  const brilhos = new Map();
  const brilhoDe = (c) => {
    const k = c.join(',');
    if (!brilhos.has(k)) brilhos.set(k, criarBrilho(c));
    return brilhos.get(k);
  };
  const rnd = sementes(20261212);
  const ceu = Array.from({ length: C.ceu.estrelas }, () => ({ x: rnd(), y: rnd(), r: 0.3 + rnd() * rnd() * 1.1, a: 0.08 + rnd() * 0.3, f: rnd() * 6.28, v: 0.4 + rnd() * 1.4 }));

  let largura = 1, altura = 1, dpr = 1;
  let pronta = false, pediuPular = false;
  let alvos = []; // pontos (px CSS) da poeira do feixe
  let desfazer = null; // { inicio, rapido, particulas }
  const pulsos = []; // { fio, inicio, duracao, sentido }
  let proximoPulso = 0;
  let terminou = false;

  function geometria() {
    const raio = Math.min(largura, altura) * C.emblema.raio * dpr;
    return { cx: (largura / 2) * dpr, cy: altura * C.emblema.centroY * dpr, raio };
  }
  const pos = (e, g) => [g.cx + e.x * g.raio, g.cy + e.y * g.raio];

  function comecarDesfazer(t, rapido) {
    const g = geometria();
    const r = sementes(7);
    const particulas = [];
    if (!rapido && !reduzido) {
      const porEstrela = Math.max(4, Math.round(C.desfazer.particulas / estrelas.length));
      for (const e of estrelas) {
        const [x, y] = pos(e, g);
        const n = Math.round(porEstrela * (0.5 + e.tamanho * 0.6));
        for (let k = 0; k < n; k++) {
          const alvo = alvos.length ? alvos[(r() * alvos.length) | 0] : null;
          const ang = r() * Math.PI * 2;
          const sopro = g.raio * (0.08 + r() * 0.35);
          particulas.push({
            x0: x + (r() - 0.5) * 6 * dpr, y0: y + (r() - 0.5) * 6 * dpr,
            // o ponto de controle: um sopro para fora, depois a curva até a poeira do feixe
            cx: x + Math.cos(ang) * sopro, cy: y + Math.sin(ang) * sopro - g.raio * 0.15 * r(),
            x1: alvo ? alvo[0] * dpr : x + Math.cos(ang) * g.raio * (0.6 + r()), y1: alvo ? alvo[1] * dpr : y - g.raio * (0.3 + r()),
            atraso: r() * 0.3, cor: misturar(e.cor, [255, 255, 255], 0.35), tam: (0.6 + r() * 1.3) * dpr, f: r() * 6.28,
          });
        }
      }
    }
    desfazer = { inicio: t, rapido, particulas, duracao: rapido ? C.pular : reduzido ? C.reduzido.desfazer : C.desfazer.duracao };
  }

  function soltarPulsos(t, montados) {
    if (reduzido || !montados.length || desfazer) return;
    if (t < proximoPulso) return;
    const [a, b] = C.pulsos.intervalo;
    const respirando = t > T.completo;
    proximoPulso = t + (a + Math.random() * (b - a)) * (respirando ? 1.6 : 1);
    if (pulsos.length >= C.pulsos.maximo) return;
    const f = montados[(Math.random() * montados.length) | 0];
    const comp = Math.hypot(f.a.x - f.b.x, f.a.y - f.b.y);
    pulsos.push({ fio: f, inicio: t, duracao: Math.max(0.25, comp / C.pulsos.velocidade), sentido: Math.random() < 0.5 });
  }

  /** Desenha o quadro do instante t (s desde o começo). Devolve a fase. */
  function quadro(t) {
    if (terminou) return 'fim';
    const g = geometria();
    const W = largura * dpr, H = altura * dpr;
    // a sala ficou pronta e a montagem acabou (ou pediram para pular): desfaz
    if (!desfazer && pronta && (pediuPular || t >= T.completo)) comecarDesfazer(t, pediuPular);
    const td = desfazer ? (t - desfazer.inicio) / desfazer.duracao : 0;
    if (desfazer && td >= 1) {
      terminou = true;
      ctx.clearRect(0, 0, W, H);
      return 'fim';
    }
    // o escuro (some no meio do desfazer); o resto se apaga antes, e a poeira continua
    const fundoA = desfazer ? 1 - suave(desfazer.rapido ? 0 : 0.12, 0.85, td) : 1;
    const constA = desfazer ? 1 - suave(0, desfazer.rapido ? 1 : 0.28, td) : 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = rgba(cor.fundo, fundoA);
    ctx.fillRect(0, 0, W, H);

    // o céu sutil
    const ceuA = suave(0, C.ceu.entrada, t) * constA;
    ctx.globalCompositeOperation = 'lighter';
    for (const s of ceu) {
      const a = s.a * (0.65 + 0.35 * Math.sin(t * s.v + s.f)) * ceuA;
      if (a < 0.01) continue;
      ctx.fillStyle = rgba(cor.luar, a);
      ctx.fillRect(s.x * W, s.y * H, s.r * dpr, s.r * dpr);
    }

    // ouro: os fios acendem, o clarão; respirar: um brilho lento
    const ouro = suave(T.ouro.inicio, T.ouro.inicio + T.ouro.duracao, t);
    const respirar = t > T.completo ? 1 + 0.12 * Math.sin(((t - T.completo) / C.respirar.periodo) * Math.PI * 2) : 1;

    // os anéis do emblema (aparecem com o ouro)
    if (ouro > 0) {
      ctx.lineWidth = 1 * dpr;
      for (const r of emblema.aneis) {
        ctx.strokeStyle = rgba(cor.ouro, 0.28 * ouro * constA * respirar);
        ctx.beginPath();
        ctx.arc(g.cx, g.cy, r * g.raio, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (const b of emblema.brilhos) {
        const [x, y] = [g.cx + b.x * g.raio, g.cy + b.y * g.raio];
        const s = 5 * dpr * ouro;
        ctx.drawImage(brilhoDe(cor.ouroClaro), x - s, y - s, 2 * s, 2 * s);
      }
    }

    // os fios: estendem-se da estrela que surgiu antes; frios, depois em ouro
    const montados = [];
    ctx.lineCap = 'round';
    for (const f of fios) {
      const p = suave(f.inicio, f.inicio + C.fio.duracao, t);
      if (p <= 0) continue;
      if (p >= 1) montados.push(f);
      const [ax, ay] = pos(f.a, g);
      const [bx, by] = pos(f.b, g);
      const ex = ax + (bx - ax) * p, ey = ay + (by - ay) * p;
      const ca = misturar(misturar(f.a.cor, cor.luar, 0.45), cor.ouroClaro, ouro);
      const cb = misturar(misturar(f.b.cor, cor.luar, 0.45), cor.ouroClaro, ouro);
      const gr = ctx.createLinearGradient(ax, ay, ex, ey);
      const a = (0.42 + 0.4 * ouro) * constA * respirar;
      gr.addColorStop(0, rgba(ca, a));
      gr.addColorStop(1, rgba(misturar(ca, cb, p), a));
      ctx.strokeStyle = gr;
      ctx.lineWidth = C.fio.largura * dpr * (1 + 0.5 * ouro);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }

    // pulsos: um cometa curto corre pelo fio; a estrela de chegada dá um clarão
    soltarPulsos(t, montados);
    for (let i = pulsos.length - 1; i >= 0; i--) {
      const pu = pulsos[i];
      const u = (t - pu.inicio) / pu.duracao;
      if (u >= 1 || desfazer) {
        pulsos.splice(i, 1);
        continue;
      }
      const [a, b] = pu.sentido ? [pu.fio.a, pu.fio.b] : [pu.fio.b, pu.fio.a];
      const [ax, ay] = pos(a, g);
      const [bx, by] = pos(b, g);
      const hx = ax + (bx - ax) * u, hy = ay + (by - ay) * u;
      const k = Math.max(0, u - C.pulsos.cauda);
      const tx = ax + (bx - ax) * k, ty = ay + (by - ay) * k;
      const gr = ctx.createLinearGradient(tx, ty, hx, hy);
      gr.addColorStop(0, rgba(cor.ciano, 0));
      gr.addColorStop(1, rgba(cor.ciano, 0.9 * constA));
      ctx.strokeStyle = gr;
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      const s = g.raio * 0.05;
      ctx.drawImage(brilhoDe(cor.ciano), hx - s, hy - s, 2 * s, 2 * s);
      if (u > 0.85) b.clarao = t;
    }

    // as estrelas: surgem com um leve repique; brilho de quatro raios finos
    for (const e of estrelas) {
      const s = suave(e.t, e.t + C.surgir.duracao, t);
      if (s <= 0) continue;
      const [x, y] = pos(e, g);
      const repique = 1 + 0.6 * Math.sin(Math.PI * s) * (1 - s);
      const clarao = e.clarao ? Math.max(0, 1 - (t - e.clarao) / 0.5) : 0;
      const cint = 0.88 + 0.12 * Math.sin(t * 2.3 + e.fase);
      const brilho = s * constA * cint * respirar * (1 + 0.35 * ouro * Math.exp(-((t - T.ouro.inicio - 0.3) ** 2) / 0.08)) + 0.5 * clarao * constA;
      const c = misturar(e.cor, cor.ouroClaro, 0.25 * ouro);
      const halo = g.raio * 0.13 * (0.45 + 0.55 * e.tamanho) * repique * (0.85 + 0.15 * brilho);
      ctx.globalAlpha = limitar(brilho);
      ctx.drawImage(brilhoDe(c), x - halo, y - halo, 2 * halo, 2 * halo);
      // raios (a cruz fina das estrelas do emblema)
      const raio = halo * 0.95;
      ctx.strokeStyle = rgba(misturar(c, [255, 255, 255], 0.5), 0.7);
      ctx.lineWidth = Math.max(1, 0.9 * dpr);
      ctx.beginPath();
      ctx.moveTo(x - raio, y);
      ctx.lineTo(x + raio, y);
      ctx.moveTo(x, y - raio);
      ctx.lineTo(x, y + raio);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // o clarão do emblema completo
    const flash = t > T.ouro.inicio ? Math.exp(-((t - T.ouro.inicio - 0.25) ** 2) / 0.06) * constA : 0;
    if (flash > 0.01) {
      const s = g.raio * (1.1 + 0.5 * flash);
      ctx.globalAlpha = 0.55 * flash;
      ctx.drawImage(brilhoDe(cor.ouroClaro), g.cx - s, g.cy - s, 2 * s, 2 * s);
      ctx.globalAlpha = 1;
    }

    // a poeira: cada estrela se desfaz em grãos que voam até a poeira do feixe
    if (desfazer?.particulas.length) {
      for (const p of desfazer.particulas) {
        const u = limitar((td - p.atraso) / (1 - p.atraso));
        if (u <= 0) continue;
        const v = u * u * (3 - 2 * u);
        const x = (1 - v) * (1 - v) * p.x0 + 2 * (1 - v) * v * p.cx + v * v * p.x1;
        const y = (1 - v) * (1 - v) * p.y0 + 2 * (1 - v) * v * p.cy + v * v * p.y1;
        const a = (0.35 + 0.65 * Math.abs(Math.sin(t * 9 + p.f))) * (1 - suave(0.75, 1, u)) * suave(0, 0.05, u);
        const c = misturar(p.cor, cor.luar, v);
        const s = p.tam * (1.6 - v);
        ctx.fillStyle = rgba(c, a);
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    return desfazer ? 'desfazendo' : t >= T.completo ? (pronta ? 'completa' : 'respirando') : 'montando';
  }

  return {
    quadro,
    redimensionar(w, h, d) {
      largura = w;
      altura = h;
      dpr = d;
    },
    /** a sala está pronta; alvos: pontos [x, y] (px CSS) da poeira do feixe de luar */
    pronta(pontos = []) {
      pronta = true;
      alvos = pontos;
    },
    pular() {
      pediuPular = true;
    },
    get terminou() {
      return terminou;
    },
    tempos: T,
  };
}
