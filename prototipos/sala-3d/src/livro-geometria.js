// Geometria de um livro, gerada por código (sem modelos prontos): duas capas de quinas
// arredondadas, lombada curva com nervuras em relevo, cabeceiras e o bloco de páginas com as
// bordas irregulares. Uma geometria por tema (tamanho fixo por tema); os exemplares do mesmo
// tema são instâncias dela.
//
// Eixos do livro em pé na estante: x = espessura (a capa da frente fica em +x), y = altura,
// z = largura da capa, com a lombada em +z (voltada para a sala). Origem no centro.
//
// Atributos, além de position/normal:
//   uv       — na decoração (lombada: u atravessa a curva, v sobe; capas: como vistas de fora)
//   uvCouro  — em metros, para a textura do couro
//   aParte   — 0 lombada, 1 capa da frente, 2 capa de trás, 3 bordas e faces internas das
//              capas, 4 cabeceiras, 5 páginas
//   aRelevo  — 0..1, o alto das nervuras (onde o couro mais se gasta)
// Grupos: 0 = couro (lombada, capas, cabeceiras), 1 = páginas.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { aleatorio } from './texturas.js';

export const PARTE = { lombada: 0, capaFrente: 1, capaTras: 2, bordaCapa: 3, cabeceira: 4, paginas: 5 };

export const MEDIDAS = {
  tabua: 0.0035, // espessura de cada capa (papelão e couro)
  sobra: 0.0028, // quanto a capa passa das páginas, na cabeça, no pé e na frente
  quina: 0.0012, // raio das quinas da capa
  bojo: 0.2, // quanto a lombada se curva para fora, em fração da espessura do livro
  recolhe: 0.003, // a borda da lombada entra atrás da frente da capa (o vinco)
  nervura: 0.0022, // altura das nervuras
};

// Lombada, da cabeça para o pé: margem, painéis separados por nervuras, margem. Frações da
// altura. A decoração dourada (decoracao-livros.js) segue as mesmas faixas.
export const LOMBADA = {
  margem: 0.04,
  nervura: 0.03,
  paineis: [
    ['ornamento', 0.1],
    ['era', 0.115],
    ['titulo', 0.215],
    ['ornamento', 0.12],
    ['volume', 0.12],
    ['ornamento', 0.1],
  ],
};

// { nervuras: [v do centro], paineis: [{ tipo, v0, v1 }], cabeca, pe } com v de 0 (pé) a 1
export function faixasLombada(L = LOMBADA) {
  let v = 1 - L.margem;
  const paineis = [];
  const nervuras = [];
  L.paineis.forEach(([tipo, h], i) => {
    paineis.push({ tipo, v0: v - h, v1: v });
    v -= h;
    if (i < L.paineis.length - 1) {
      nervuras.push(v - L.nervura / 2);
      v -= L.nervura;
    }
  });
  return { nervuras, paineis, cabeca: 1 - L.margem, pe: v };
}

// Medidas derivadas de um tema (metros)
export function medidasLivro(tema, M = MEDIDAS) {
  const W = tema.espessura, H = tema.altura, D = tema.profundidade;
  const bojo = W * M.bojo;
  const zBase = D / 2 - bojo; // onde a curva da lombada encontra a frente das capas
  const a = W / 2 - 0.0006; // meia largura da curva (a borda fica dentro da capa)
  const zCentro = zBase - M.recolhe;
  const raioZ = bojo + M.recolhe;
  // comprimento da curva da lombada (para o couro e para a decoração não esticarem)
  let arco = 0;
  for (let i = 0, N = 64, ant = null; i <= N; i++) {
    const t = -Math.PI / 2 + (Math.PI * i) / N;
    const p = [Math.sin(t) * a, zCentro + Math.cos(t) * raioZ];
    if (ant) arco += Math.hypot(p[0] - ant[0], p[1] - ant[1]);
    ant = p;
  }
  return {
    W, H, D, bojo, zBase, a, zCentro, raioZ, arco,
    capa: { z0: -D / 2, z1: zBase + 0.002 }, // a capa vai da frente do livro até o vinco
    paginas: {
      x0: -W / 2 + M.tabua + 0.0004, x1: W / 2 - M.tabua - 0.0004,
      y0: -H / 2 + M.sobra, y1: H / 2 - M.sobra,
      z0: -D / 2 + M.sobra, z1: zBase - 0.001,
    },
  };
}

// altura da nervura num ponto da lombada (metros), e o perfil 0..1
function perfilNervuras(y, H, faixas, M) {
  const meia = (LOMBADA.nervura * H) / 2;
  let r = 0;
  for (const c of faixas.nervuras) {
    const d = Math.abs(y - (c - 0.5) * H);
    if (d < meia) r = Math.max(r, 0.5 * (1 + Math.cos((Math.PI * d) / meia)));
  }
  return r;
}

class Construtor {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.uvC = [];
    this.parte = [];
    this.relevo = [];
    this.indice = [];
  }
  get n() {
    return this.pos.length / 3;
  }
  vertice(p, n, uv, uvC, parte, relevo = 0) {
    this.pos.push(...p);
    this.nor.push(...n);
    this.uv.push(...uv);
    this.uvC.push(...uvC);
    this.parte.push(parte);
    this.relevo.push(relevo);
    return this.n - 1;
  }
  tri(a, b, c) {
    this.indice.push(a, b, c);
  }
}

function lombada(k, m, faixas, M) {
  const NU = 14;
  // linhas: uniformes e mais densas nas nervuras (para o relevo ficar redondo)
  const vs = [];
  for (let j = 0; j <= 40; j++) vs.push(j / 40);
  const meiaV = LOMBADA.nervura / 2;
  for (const c of faixas.nervuras) for (let q = -4; q <= 4; q++) vs.push(c + (q / 4) * meiaV);
  vs.sort((p, q) => p - q);
  const linhas = vs.filter((v, i) => i === 0 || v - vs[i - 1] > 1e-4);

  const ponto = (t, y) => {
    const r = perfilNervuras(y, m.H, faixas, M) * M.nervura;
    return [Math.sin(t) * (m.a + r * 0.25), y, m.zCentro + Math.cos(t) * (m.raioZ + r)];
  };
  // comprimento de arco acumulado em cada coluna (uvCouro)
  const ts = Array.from({ length: NU + 1 }, (_, i) => -Math.PI / 2 + (Math.PI * i) / NU);
  const s = [0];
  for (let i = 1; i <= NU; i++) {
    const p = ponto(ts[i - 1], 0), q = ponto(ts[i], 0);
    s.push(s[i - 1] + Math.hypot(q[0] - p[0], q[2] - p[2]));
  }
  const base = k.n;
  const eps = 1e-4;
  for (const v of linhas) {
    const y = (v - 0.5) * m.H;
    const rel = perfilNervuras(y, m.H, faixas, M);
    ts.forEach((t, i) => {
      const p = ponto(t, y);
      const dt = ponto(t + eps, y).map((c, w) => c - ponto(t - eps, y)[w]);
      const dy = ponto(t, y + eps).map((c, w) => c - ponto(t, y - eps)[w]);
      const n = new THREE.Vector3(...dt).cross(new THREE.Vector3(...dy)).normalize();
      k.vertice(p, n.toArray(), [i / NU, v], [s[i], y], PARTE.lombada, rel);
    });
  }
  const C = NU + 1;
  for (let j = 0; j < linhas.length - 1; j++) {
    for (let i = 0; i < NU; i++) {
      const a = base + j * C + i, b = a + 1, c = a + C, d = c + 1;
      k.tri(a, b, c);
      k.tri(b, d, c);
    }
  }
  // cabeceiras: tampas no alto e embaixo da curva
  for (const [lado, j] of [[1, linhas.length - 1], [-1, 0]]) {
    const y = (linhas[j] - 0.5) * m.H;
    const centro = k.vertice([0, y, m.zCentro], [0, lado, 0], [0.5, linhas[j]], [0, m.zCentro], PARTE.cabeceira, 0);
    const anel = ts.map((t, i) => {
      const p = ponto(t, y);
      return k.vertice(p, [0, lado, 0], [i / NU, linhas[j]], [p[0], p[2]], PARTE.cabeceira, 0);
    });
    for (let i = 0; i < NU; i++) {
      if (lado > 0) k.tri(centro, anel[i], anel[i + 1]);
      else k.tri(centro, anel[i + 1], anel[i]);
    }
  }
}

function capas(k, m, M) {
  const prof = m.capa.z1 - m.capa.z0;
  const zMeio = (m.capa.z0 + m.capa.z1) / 2;
  for (const lado of [1, -1]) {
    const g = new RoundedBoxGeometry(M.tabua, m.H, prof, 2, M.quina);
    g.translate(lado * (m.W / 2 - M.tabua / 2), 0, zMeio);
    const P = g.attributes.position, N = g.attributes.normal;
    const mapa = new Map();
    const idx = g.index ? g.index.array : Array.from({ length: P.count }, (_, i) => i);
    for (let t = 0; t < idx.length; t += 3) {
      const tri = [];
      for (let w = 0; w < 3; w++) {
        const i = idx[t + w];
        if (!mapa.has(i)) {
          const p = [P.getX(i), P.getY(i), P.getZ(i)];
          const n = [N.getX(i), N.getY(i), N.getZ(i)];
          const fora = n[0] * lado > 0.9;
          const parte = fora ? (lado > 0 ? PARTE.capaFrente : PARTE.capaTras) : PARTE.bordaCapa;
          // vista de fora, a lombada fica à esquerda na capa da frente e à direita na de trás
          const u = lado > 0 ? (m.capa.z1 - p[2]) / prof : (p[2] - m.capa.z0) / prof;
          const v = (p[1] + m.H / 2) / m.H;
          const uvC = fora ? [u * prof, p[1]] : Math.abs(n[1]) > 0.5 ? [p[0] * 4, p[2]] : [p[2], p[1]];
          mapa.set(i, k.vertice(p, n, [u, v], uvC, parte, 0));
        }
        tri.push(mapa.get(i));
      }
      k.tri(...tri);
    }
    g.dispose();
  }
}

// Bloco de páginas: cabeça, pé e frente (as laterais ficam escondidas pelas capas). As bordas
// não são retas: maços de folhas um pouco recuados, com uma ondulação suave.
function paginas(k, m, semente) {
  const P = m.paginas;
  const rnd = aleatorio(semente);
  const fases = Array.from({ length: 8 }, () => rnd() * Math.PI * 2);
  const onda = (x, w, f) =>
    0.5 + 0.22 * Math.sin(x * 1500 + fases[f]) + 0.16 * Math.sin(x * 820 + w * 21 + fases[f + 1]) +
    0.12 * Math.sin(x * 2600 + w * 7 + fases[f + 2]);
  const recuo = {
    topo: (x, z) => 0.0002 + 0.0009 * onda(x, z, 0),
    pe: (x, z) => 0.0002 + 0.0006 * onda(x, z, 3),
    frente: (x, y) => 0.0002 + 0.0011 * onda(x, y, 5),
  };
  // posição final de um ponto da superfície (pontos de quina recebem os dois recuos)
  const mover = (x, y, z) => {
    let py = y, pz = z;
    if (Math.abs(y - P.y1) < 1e-9) py -= recuo.topo(x, z);
    if (Math.abs(y - P.y0) < 1e-9) py += recuo.pe(x, z);
    if (Math.abs(z - P.z0) < 1e-9) pz += recuo.frente(x, y);
    return [x, py, pz];
  };
  const NX = 28, NZ = 10, NY = 16;
  const grade = (nA, nB, f, n) => {
    const base = k.n;
    for (let j = 0; j <= nB; j++) {
      for (let i = 0; i <= nA; i++) {
        const p = f(i / nA, j / nB);
        k.vertice(mover(...p), n, [0, 0], [p[0], p[1]], PARTE.paginas, 0);
      }
    }
    for (let j = 0; j < nB; j++) {
      for (let i = 0; i < nA; i++) {
        const a = base + j * (nA + 1) + i, b = a + 1, c = a + nA + 1, d = c + 1;
        k.tri(a, b, c);
        k.tri(b, d, c);
      }
    }
  };
  const lx = (s) => P.x0 + (P.x1 - P.x0) * s;
  // cabeça (+y): x cresce e z diminui para a normal sair para cima
  grade(NX, NZ, (s, t) => [lx(s), P.y1, P.z1 - (P.z1 - P.z0) * t], [0, 1, 0]);
  // pé (-y)
  grade(NX, NZ, (s, t) => [lx(s), P.y0, P.z0 + (P.z1 - P.z0) * t], [0, -1, 0]);
  // frente (-z): x diminui e y cresce
  grade(NX, NY, (s, t) => [lx(1 - s), P.y0 + (P.y1 - P.y0) * t, P.z0], [0, 0, -1]);
}

// Geometria completa de um livro do tema (uma por tema; reaproveitada por todas as instâncias)
export function geometriaLivro(tema, M = MEDIDAS) {
  const m = medidasLivro(tema, M);
  const faixas = faixasLombada();
  const k = new Construtor();
  lombada(k, m, faixas, M);
  capas(k, m, M);
  const fimCouro = k.indice.length;
  paginas(k, m, 7919 + Math.round(tema.altura * 1e4));

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(k.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(k.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(k.uv, 2));
  g.setAttribute('uvCouro', new THREE.Float32BufferAttribute(k.uvC, 2));
  g.setAttribute('aParte', new THREE.Float32BufferAttribute(k.parte, 1));
  g.setAttribute('aRelevo', new THREE.Float32BufferAttribute(k.relevo, 1));
  g.setIndex(k.indice);
  g.addGroup(0, fimCouro, 0);
  g.addGroup(fimCouro, k.indice.length - fimCouro, 1);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  g.userData.medidas = m;
  return g;
}
