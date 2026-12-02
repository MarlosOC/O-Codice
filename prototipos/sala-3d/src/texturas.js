// Texturas procedurais (canvas). Provisórias: a Fase 4 troca pedra e madeira por
// texturas CC0, e tapete/mapa poderão vir de imagens do usuário.
import * as THREE from 'three';

// Gerador pseudoaleatório determinístico (as capturas ficam comparáveis entre execuções).
export function aleatorio(semente = 1) {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(l, a) {
  const c = document.createElement('canvas');
  c.width = l;
  c.height = a;
  return [c, c.getContext('2d')];
}

function paraTextura(c, { cor = true, repetir = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (cor) t.colorSpace = THREE.SRGBColorSpace;
  if (repetir) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function ruido(ctx, l, a, rnd, intensidade, n = 9000) {
  for (let i = 0; i < n; i++) {
    const v = Math.floor(rnd() * 255);
    ctx.fillStyle = `rgba(${v},${v},${v},${intensidade * rnd()})`;
    ctx.fillRect(rnd() * l, rnd() * a, 1 + rnd() * 2, 1 + rnd() * 2);
  }
}

// Alvenaria de pedra irregular (cantaria rústica): fiadas de alturas variadas, pedras de
// larguras variadas com contorno torto, argamassa funda. Repete sem emenda nos dois eixos.
export function alvenaria({ semente = 7, base = '#6a6157', fiadas = 9, variacao = 0.12 } = {}) {
  const T = 1024;
  const rnd = aleatorio(semente);
  const [c, ctx] = canvas(T, T);
  const [b, bctx] = canvas(T, T);
  ctx.fillStyle = '#16130f';
  ctx.fillRect(0, 0, T, T);
  bctx.fillStyle = '#000';
  bctx.fillRect(0, 0, T, T);
  const base3 = new THREE.Color(base);

  // alturas das fiadas somando exatamente T
  const pesos = Array.from({ length: fiadas }, () => 0.6 + rnd() * 0.9);
  const soma = pesos.reduce((a, p) => a + p, 0);
  let y = 0;
  for (const p of pesos) {
    const h = (p / soma) * T;
    let x = rnd() * 60;
    const larguras = [];
    let total = 0;
    while (total < T) {
      const w = h * (1.1 + rnd() * 1.6);
      larguras.push(w);
      total += w;
    }
    const k = T / total; // ajusta para fechar a volta
    for (const w0 of larguras) {
      const w = w0 * k;
      const cor = base3.clone().offsetHSL((rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * variacao * 2);
      const junta = 4 + rnd() * 5;
      // contorno torto: pontos ao redor do retângulo com ruído
      const pts = [];
      const nLado = 4;
      const cantos = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
      for (let s = 0; s < 4; s++) {
        const [ax, ay] = cantos[s];
        const [bx, by] = cantos[(s + 1) % 4];
        for (let i = 0; i < nLado; i++) {
          const t = i / nLado;
          const px = ax + (bx - ax) * t, py = ay + (by - ay) * t;
          const cxm = x + w / 2, cym = y + h / 2;
          const enc = junta + rnd() * 7 + (i === 0 ? 4 + rnd() * 6 : 0); // cantos arredondados
          const dx = cxm - px, dy = cym - py, d = Math.hypot(dx, dy);
          pts.push([px + (dx / d) * enc, py + (dy / d) * enc]);
        }
      }
      const v = 150 + rnd() * 70;
      for (const ox of [0, -T, T]) for (const oy of [0, -T, T]) {
        const caminho = () => {
          ctx.beginPath();
          bctx.beginPath();
          pts.forEach(([px, py], i) => {
            const f = i ? 'lineTo' : 'moveTo';
            ctx[f](px + ox, py + oy);
            bctx[f](px + ox, py + oy);
          });
          ctx.closePath();
          bctx.closePath();
        };
        caminho();
        ctx.fillStyle = `#${cor.getHexString()}`;
        ctx.fill();
        // relevo: pedra clara com bordas que caem para a junta
        bctx.save();
        bctx.shadowColor = 'black';
        bctx.shadowBlur = 14;
        bctx.fillStyle = `rgb(${v},${v},${v})`;
        bctx.fill();
        bctx.restore();
      }
      // textura interna: manchas e lascas
      for (let i = 0; i < 6; i++) {
        const sx = x + rnd() * w, sy = y + rnd() * h, r = 6 + rnd() * h * 0.5;
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
        const esc = rnd() < 0.55;
        g.addColorStop(0, esc ? 'rgba(20,16,12,0.2)' : 'rgba(210,200,185,0.09)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(sx - r, sy - r, 2 * r, 2 * r);
      }
      x += w;
    }
    y += h;
  }
  ruido(ctx, T, T, rnd, 0.14, 40000);
  ruido(bctx, T, T, rnd, 0.3, 40000);
  return { mapa: paraTextura(c), relevo: paraTextura(b, { cor: false }) };
}

// Madeira escura com veios ao longo de x.
export function madeira({ semente = 3, base = '#3b2a1c', veios = 60 } = {}) {
  const L = 512, A = 512;
  const rnd = aleatorio(semente);
  const [c, ctx] = canvas(L, A);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, L, A);
  for (let i = 0; i < veios; i++) {
    const y = rnd() * A;
    const claro = rnd() < 0.4;
    ctx.strokeStyle = claro ? `rgba(120,90,60,${0.08 + rnd() * 0.1})` : `rgba(8,4,2,${0.15 + rnd() * 0.25})`;
    ctx.lineWidth = 0.6 + rnd() * 2.5;
    ctx.beginPath();
    const amp = 2 + rnd() * 6, freq = 0.005 + rnd() * 0.02, fase = rnd() * 6;
    for (let x = 0; x <= L; x += 8) {
      const yy = y + Math.sin(x * freq + fase) * amp;
      x === 0 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  ruido(ctx, L, A, rnd, 0.1, 8000);
  return paraTextura(c);
}

// Tábuas paralelas (forro do teto, fundo da estante): veios ao longo de x, juntas escuras.
export function tabuas({ semente = 23, base = '#2f241b', tabuasPorTextura = 6 } = {}) {
  const L = 1024, A = 1024;
  const rnd = aleatorio(semente);
  const [c, ctx] = canvas(L, A);
  const hT = A / tabuasPorTextura;
  const b = new THREE.Color(base);
  for (let i = 0; i < tabuasPorTextura; i++) {
    const cor = b.clone().offsetHSL(0, (rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.06);
    ctx.fillStyle = `#${cor.getHexString()}`;
    ctx.fillRect(0, i * hT, L, hT);
    for (let k = 0; k < 26; k++) {
      const y = i * hT + 4 + rnd() * (hT - 8);
      ctx.strokeStyle = rnd() < 0.4 ? `rgba(130,100,70,${0.06 + rnd() * 0.08})` : `rgba(5,3,2,${0.15 + rnd() * 0.25})`;
      ctx.lineWidth = 0.6 + rnd() * 2;
      ctx.beginPath();
      const amp = 1 + rnd() * 4, freq = 0.004 + rnd() * 0.015, fase = rnd() * 6;
      for (let x = 0; x <= L; x += 8) {
        const yy = y + Math.sin(x * freq + fase) * amp;
        x === 0 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    // junta entre tábuas
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(0, i * hT, L, 3);
    // nós e pregos
    if (rnd() < 0.6) {
      const nx = rnd() * L, ny = i * hT + hT / 2;
      const g = ctx.createRadialGradient(nx, ny, 1, nx, ny, 14);
      g.addColorStop(0, 'rgba(10,5,2,0.8)');
      g.addColorStop(1, 'rgba(10,5,2,0)');
      ctx.fillStyle = g;
      ctx.fillRect(nx - 14, ny - 14, 28, 28);
    }
  }
  ruido(ctx, L, A, rnd, 0.1, 16000);
  return paraTextura(c);
}

// Pergaminho do mapa (provisório; o usuário poderá trocar por uma imagem sua):
// terras com costa em tinta, rios, montanhas, rosa dos ventos e bordas queimadas.
// Retrato (o lado longo fica ao longo da mesa).
export function pergaminhoMapa({ semente = 11 } = {}) {
  const L = 740, A = 1024;
  const rnd = aleatorio(semente);
  const [c, ctx] = canvas(L, A);
  ctx.fillStyle = '#d2b47e';
  ctx.fillRect(0, 0, L, A);
  const mancha = (x, y, r, cor) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, cor);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  for (let i = 0; i < 70; i++) mancha(rnd() * L, rnd() * A, 20 + rnd() * 130, `rgba(130,85,35,${0.05 + rnd() * 0.1})`);

  // massas de terra: contornos fechados e irregulares
  const ilha = (cx, cy, raio, pontos = 60) => {
    const pts = [];
    const fases = [rnd() * 6, rnd() * 6, rnd() * 6];
    for (let i = 0; i < pontos; i++) {
      const a = (i / pontos) * Math.PI * 2;
      const r = raio * (1 + 0.25 * Math.sin(a * 3 + fases[0]) + 0.12 * Math.sin(a * 7 + fases[1]) + 0.06 * Math.sin(a * 15 + fases[2]) + (rnd() - 0.5) * 0.05);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * 1.2]);
    }
    return pts;
  };
  const terras = [ilha(L * 0.42, A * 0.42, 210), ilha(L * 0.75, A * 0.78, 110), ilha(L * 0.18, A * 0.85, 60)];
  for (const pts of terras) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = 'rgba(150,105,50,0.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(55,32,12,0.9)';
    ctx.lineWidth = 4;
    ctx.stroke();
    // linhas de costa concêntricas
    ctx.strokeStyle = 'rgba(55,32,12,0.35)';
    ctx.lineWidth = 1.2;
    for (let k = 1; k <= 2; k++) {
      ctx.beginPath();
      pts.forEach(([x, y], i) => {
        const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
        const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
        const f = 1 + k * 0.045;
        const px = cx + (x - cx) * f, py = cy + (y - cy) * f;
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      });
      ctx.closePath();
      ctx.stroke();
    }
  }
  // rios
  ctx.strokeStyle = 'rgba(55,32,12,0.8)';
  ctx.lineWidth = 2;
  for (let k = 0; k < 4; k++) {
    ctx.beginPath();
    let px = L * 0.42 + (rnd() - 0.5) * 120, py = A * 0.42 + (rnd() - 0.5) * 120;
    ctx.moveTo(px, py);
    const ang = rnd() * Math.PI * 2;
    for (let i = 0; i < 12; i++) {
      px += Math.cos(ang + (rnd() - 0.5) * 1.2) * 16;
      py += Math.sin(ang + (rnd() - 0.5) * 1.2) * 16;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  // montanhas
  ctx.strokeStyle = 'rgba(55,32,12,0.9)';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 26; i++) {
    const mx = L * 0.3 + rnd() * L * 0.3, my = A * 0.3 + rnd() * A * 0.22, s = 10 + rnd() * 9;
    ctx.beginPath();
    ctx.moveTo(mx - s, my);
    ctx.lineTo(mx - s * 0.15, my - s * 1.3);
    ctx.lineTo(mx + s, my);
    ctx.stroke();
  }
  // cidades
  ctx.fillStyle = 'rgba(110,30,20,0.9)';
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.arc(L * 0.25 + rnd() * L * 0.5, A * 0.2 + rnd() * A * 0.6, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // rosa dos ventos
  ctx.save();
  ctx.translate(L * 0.82, A * 0.14);
  ctx.strokeStyle = 'rgba(55,32,12,0.85)';
  ctx.fillStyle = 'rgba(55,32,12,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -60);
    ctx.lineTo(9, 0);
    ctx.lineTo(-9, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // bordas queimadas e escurecidas
  const g = ctx.createRadialGradient(L / 2, A / 2, Math.min(L, A) * 0.3, L / 2, A / 2, Math.max(L, A) * 0.62);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(70,35,10,0.85)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, L, A);
  ruido(ctx, L, A, rnd, 0.1, 14000);
  return paraTextura(c, { repetir: false });
}

// Tapete envelhecido: campo avermelhado, bordas ornamentadas, desbotado no centro.
export function tapete({ semente = 5, base = '#5a2a22', borda = '#8a6a3a' } = {}) {
  const L = 1024, A = 768;
  const rnd = aleatorio(semente);
  const [c, ctx] = canvas(L, A);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, L, A);
  const faixa = (m, w, cor) => {
    ctx.strokeStyle = cor;
    ctx.lineWidth = w;
    ctx.strokeRect(m, m, L - 2 * m, A - 2 * m);
  };
  faixa(30, 26, borda);
  faixa(62, 8, '#2c1612');
  faixa(78, 4, borda);
  // losango central e motivos
  ctx.strokeStyle = borda;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(L / 2, 150);
  ctx.lineTo(L - 220, A / 2);
  ctx.lineTo(L / 2, A - 150);
  ctx.lineTo(220, A / 2);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = 'rgba(40,20,15,0.6)';
  ctx.fill();
  for (let i = 0; i < 26; i++) {
    const px = 40 + (i / 25) * (L - 80);
    for (const py of [43, A - 43]) {
      ctx.fillStyle = '#3a1d16';
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // desgaste: manchas claras e fios
  for (let i = 0; i < 160; i++) {
    const x = rnd() * L, y = rnd() * A, r = 10 + rnd() * 80;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(160,130,100,${0.04 + rnd() * 0.08})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  ruido(ctx, L, A, rnd, 0.18, 30000);
  return paraTextura(c, { repetir: false });
}

// Teia de aranha: linhas radiais e espiral, em alfa.
export function teiaDeAranha({ semente = 21 } = {}) {
  const T = 512;
  const rnd = aleatorio(semente);
  const [c, ctx] = canvas(T, T);
  ctx.clearRect(0, 0, T, T);
  ctx.strokeStyle = 'rgba(220,220,215,0.55)';
  ctx.lineWidth = 1.2;
  // o canto da teia fica em (0,0) do canvas
  const raios = 9;
  const angs = [];
  for (let i = 0; i < raios; i++) angs.push((i / (raios - 1)) * (Math.PI / 2) + (rnd() - 0.5) * 0.08);
  for (const a of angs) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * T * 1.1, Math.sin(a) * T * 1.1);
    ctx.stroke();
  }
  ctx.lineWidth = 0.9;
  for (let r = 30; r < T; r += 18 + rnd() * 16) {
    ctx.beginPath();
    angs.forEach((a, i) => {
      const rr = r * (0.92 + rnd() * 0.1);
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      i === 0 ? ctx.moveTo(px, py) : ctx.quadraticCurveTo(
        Math.cos(a - 0.1) * rr * 0.93, Math.sin(a - 0.1) * rr * 0.93, px, py);
    });
    ctx.globalAlpha = 0.4 + rnd() * 0.5;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return paraTextura(c, { repetir: false });
}
