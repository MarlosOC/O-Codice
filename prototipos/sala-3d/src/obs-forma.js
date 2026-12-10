// Formas do Observatório, em contas puras (sem three.js nem DOM), com o GLSL equivalente
// quando o shader precisa da mesma resposta:
// - vãos e pilares em volta da câmara (polígono regular de CONFIG.observatorio.vaos lados);
// - a cúpula (meio elipsoide) e a abertura rompida nela: uma região irregular em volta de
//   uma direção, usada pela geometria (onde não há pedra), pelo feixe de luar (o que passa
//   por ela) e pelos testes;
// - as lajes do piso (anéis concêntricos), para as juntas.
// Ângulo θ medido a partir de +z em direção a +x: direção = (sen θ, 0, cos θ).

const PI2 = Math.PI * 2;

export const direcao = (theta) => [Math.sin(theta), 0, Math.cos(theta)];

export function anguloDoVao(k, O) {
  return (k * PI2) / O.vaos;
}

// distância do centro aos vértices do polígono (onde ficam os pilares)
export function raioDoVertice(O) {
  return O.apotema / Math.cos(Math.PI / O.vaos);
}

// pilares: entre o vão k e o k+1
export function pilares(O) {
  const r = raioDoVertice(O) - O.pilar.recuo;
  return Array.from({ length: O.vaos }, (_, k) => {
    const a = ((k + 0.5) * PI2) / O.vaos;
    const d = direcao(a);
    return { indice: k, angulo: a, pos: [d[0] * r, 0, d[2] * r] };
  });
}

// largura de cada face da parede (entre dois vértices)
export function larguraDaFace(O) {
  return 2 * O.apotema * Math.tan(Math.PI / O.vaos);
}

// ---------------------------------------------------------------- cúpula
export function dimensoesCupula(O) {
  return { raio: raioDoVertice(O), base: O.alturaParede, altura: O.cupula.altura };
}

// direção unitária de (θ, e): e = elevação "paramétrica" no elipsoide
export function unitario(theta, e) {
  return [Math.cos(e) * Math.sin(theta), Math.sin(e), Math.cos(e) * Math.cos(theta)];
}

export function angulosDe(u) {
  return { theta: Math.atan2(u[0], u[2]), e: Math.asin(Math.max(-1, Math.min(1, u[1]))) };
}

// ponto do elipsoide da cúpula para uma direção unitária u (no espaço "esticado")
export function pontoDaCupula(u, O) {
  const C = dimensoesCupula(O);
  return [u[0] * C.raio, C.base + u[1] * C.altura, u[2] * C.raio];
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

// Abertura rompida: centro c, base tangente (e1 horizontal, e2 "para cima" na cúpula),
// raio angular e as fases do contorno irregular (vêm da semente, sempre as mesmas).
export function parametrosAbertura(O) {
  const A = O.cupula.abertura;
  const rad = Math.PI / 180;
  const c = unitario(A.azimuteGraus * rad, A.elevacaoGraus * rad);
  const e1 = norm(cross([0, 1, 0], c));
  const e2 = cross(c, e1);
  const s = A.semente;
  return {
    c, e1, e2,
    raio: A.raioGraus * rad,
    irregularidade: A.irregularidade,
    fases: [(s * 1.618) % PI2, (s * 2.414) % PI2, (s * 3.303) % PI2],
  };
}

// raio angular da borda no rumo φ (em volta do centro da abertura)
export function raioDaBorda(phi, a) {
  const n = 0.55 * Math.sin(3 * phi + a.fases[0]) + 0.3 * Math.sin(5 * phi + a.fases[1]) + 0.15 * Math.sin(11 * phi + a.fases[2]);
  return a.raio * (1 + a.irregularidade * n);
}

// rumo φ e distância angular α de u até o centro da abertura
export function emVoltaDaAbertura(u, a) {
  const alfa = Math.acos(Math.max(-1, Math.min(1, dot(u, a.c))));
  const phi = Math.atan2(dot(u, a.e2), dot(u, a.e1));
  return { alfa, phi };
}

// > 0: dentro da abertura (radianos até a borda); < 0: pedra
export function margemDaAbertura(u, a) {
  const { alfa, phi } = emVoltaDaAbertura(u, a);
  return raioDaBorda(phi, a) - alfa;
}

// direção unitária na borda da abertura, no rumo φ, a uma distância angular α (padrão: a borda)
export function naBorda(phi, a, alfa = raioDaBorda(phi, a)) {
  const t = [
    a.e1[0] * Math.cos(phi) + a.e2[0] * Math.sin(phi),
    a.e1[1] * Math.cos(phi) + a.e2[1] * Math.sin(phi),
    a.e1[2] * Math.cos(phi) + a.e2[2] * Math.sin(phi),
  ];
  return norm([
    a.c[0] * Math.cos(alfa) + t[0] * Math.sin(alfa),
    a.c[1] * Math.cos(alfa) + t[1] * Math.sin(alfa),
    a.c[2] * Math.cos(alfa) + t[2] * Math.sin(alfa),
  ]);
}

// ---------------------------------------------------------------- luar
export function centroDaAbertura(O) {
  return pontoDaCupula(parametrosAbertura(O).c, O);
}

// direção DE ONDE o luar vem (unitária): do ponto de pouso no piso para o centro da abertura
export function direcaoDoLuar(O) {
  const c = centroDaAbertura(O);
  const [x, z] = O.luzes.luar.pousoNoPiso;
  return norm([c[0] - x, c[1], c[2] - z]);
}

// Quanto do luar alcança o ponto p (0..1, com a borda suave): sobe pelo raio em direção à
// lua; se sair pela parede (abaixo da cúpula), é sombra; senão, vê se cruza a cúpula
// dentro da abertura. A mesma conta está em GLSL_LUAR (feixe no ar).
export function luzDoLuar(p, O, borda = 0) {
  const C = dimensoesCupula(O);
  const L = direcaoDoLuar(O);
  const a = parametrosAbertura(O);
  // saída pelo cilindro das paredes (raio do vértice: a cúpula se apoia nele)
  const bx = p[0], bz = p[2];
  const A = L[0] * L[0] + L[2] * L[2];
  const B = 2 * (bx * L[0] + bz * L[2]);
  const Cc = bx * bx + bz * bz - C.raio * C.raio;
  const disc = B * B - 4 * A * Cc;
  if (disc < 0 || Cc > 0) return 0; // fora da sala
  const tParede = (-B + Math.sqrt(disc)) / (2 * A);
  if (p[1] + L[1] * tParede < C.base) return 0;
  // cruza o elipsoide: espaço esticado (y escalado para virar esfera de raio C.raio)
  const k = C.raio / C.altura;
  const q = [p[0], (p[1] - C.base) * k, p[2]];
  const d = [L[0], L[1] * k, L[2]];
  const dA = dot(d, d), dB = 2 * dot(q, d), dC = dot(q, q) - C.raio * C.raio;
  const dd = dB * dB - 4 * dA * dC;
  if (dd < 0) return 0;
  const t = (-dB + Math.sqrt(dd)) / (2 * dA);
  const h = norm([q[0] + d[0] * t, q[1] + d[1] * t, q[2] + d[2] * t]);
  if (h[1] < 0) return 0;
  const m = margemDaAbertura(h, a);
  if (borda <= 0) return m > 0 ? 1 : 0;
  return Math.min(1, Math.max(0, 0.5 + m / borda));
}

// Uniformes do GLSL abaixo (valores crus; quem chama embrulha em { value })
export function uniformesLuar(O) {
  const C = dimensoesCupula(O);
  const a = parametrosAbertura(O);
  return {
    uCupula: [C.raio, C.base, C.altura],
    uLuarDir: direcaoDoLuar(O),
    uAbC: a.c,
    uAbE1: a.e1,
    uAbE2: a.e2,
    uAbRaio: a.raio,
    uAbIrr: a.irregularidade,
    uAbFases: a.fases,
  };
}

export const GLSL_LUAR = /* glsl */ `
  uniform vec3 uCupula; // raio, base, altura
  uniform vec3 uLuarDir;
  uniform vec3 uAbC; uniform vec3 uAbE1; uniform vec3 uAbE2;
  uniform float uAbRaio; uniform float uAbIrr; uniform vec3 uAbFases;
  float margemAbertura(vec3 u) {
    float alfa = acos(clamp(dot(u, uAbC), -1.0, 1.0));
    float phi = atan(dot(u, uAbE2), dot(u, uAbE1));
    float n = 0.55 * sin(3.0 * phi + uAbFases.x) + 0.3 * sin(5.0 * phi + uAbFases.y) + 0.15 * sin(11.0 * phi + uAbFases.z);
    return uAbRaio * (1.0 + uAbIrr * n) - alfa;
  }
  // 0..1: quanto do luar chega a p (borda: largura da transição, em radianos)
  float luzDoLuar(vec3 p, float borda) {
    vec3 L = uLuarDir;
    float A = L.x * L.x + L.z * L.z;
    float B = 2.0 * (p.x * L.x + p.z * L.z);
    float C = p.x * p.x + p.z * p.z - uCupula.x * uCupula.x;
    float disc = B * B - 4.0 * A * C;
    if (disc < 0.0 || C > 0.0) return 0.0;
    float tParede = (-B + sqrt(disc)) / (2.0 * A);
    if (p.y + L.y * tParede < uCupula.y) return 0.0;
    float k = uCupula.x / uCupula.z;
    vec3 q = vec3(p.x, (p.y - uCupula.y) * k, p.z);
    vec3 d = vec3(L.x, L.y * k, L.z);
    float dA = dot(d, d), dB = 2.0 * dot(q, d), dC = dot(q, q) - uCupula.x * uCupula.x;
    float dd = dB * dB - 4.0 * dA * dC;
    if (dd < 0.0) return 0.0;
    float t = (-dB + sqrt(dd)) / (2.0 * dA);
    vec3 h = normalize(q + d * t);
    if (h.y < 0.0) return 0.0;
    return clamp(0.5 + margemAbertura(h) / borda, 0.0, 1.0);
  }
`;

// ---------------------------------------------------------------- piso
// Lajes em anéis concêntricos: a pedra central (raio = largura de um anel) e, em volta,
// anéis de lajes com juntas radiais desencontradas de um anel para o outro.
const fracao = (x) => x - Math.floor(x);
export const sorteio = (n) => fracao(Math.sin(n * 127.1 + 311.7) * 43758.5453);

export function lajesDoAnel(i, P) {
  const rMeio = (i + 0.5) * P.anel;
  return Math.max(6, Math.round((PI2 * rMeio) / P.laje));
}

// Para o ponto (x, z): anel, laje e a distância (m) até a junta mais próxima.
export function lajeEm(x, z, P) {
  const r = Math.hypot(x, z);
  const i = Math.floor(r / P.anel);
  const dRadial = Math.min(r - i * P.anel, (i + 1) * P.anel - r);
  if (i === 0) return { anel: 0, laje: 0, junta: (i + 1) * P.anel - r };
  const n = lajesDoAnel(i, P);
  let ang = Math.atan2(x, z) / PI2 + sorteio(i); // voltas, deslocadas por anel
  ang = fracao(ang);
  const s = ang * n;
  const j = Math.floor(s);
  const dArco = Math.min(s - j, j + 1 - s) * (PI2 * r) / n;
  return { anel: i, laje: j, junta: Math.min(dRadial, dArco) };
}

export const GLSL_LAJES = /* glsl */ `
  float sorteio(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
  // xyz: anel, laje, distância até a junta (m)
  vec3 lajeEm(vec2 p, float anel, float laje) {
    float r = length(p);
    float i = floor(r / anel);
    float dRadial = min(r - i * anel, (i + 1.0) * anel - r);
    if (i < 0.5) return vec3(0.0, 0.0, (i + 1.0) * anel - r);
    float n = max(6.0, floor(6.28318530718 * (i + 0.5) * anel / laje + 0.5));
    float ang = fract(atan(p.x, p.y) / 6.28318530718 + sorteio(i));
    float s = ang * n;
    float j = floor(s);
    float dArco = min(s - j, j + 1.0 - s) * 6.28318530718 * r / n;
    return vec3(i, j, min(dRadial, dArco));
  }
`;

// Caixa (mundo) que contém o feixe de luar: da borda da abertura até onde cada raio da
// borda chega ao piso, com folga. O volume no ar (obs-volume.js) só caminha dentro dela.
export function caixaDoFeixeLuar(O, folga = 0.4) {
  const a = parametrosAbertura(O);
  const L = direcaoDoLuar(O);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const incluir = (p) => {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p[k]);
      max[k] = Math.max(max[k], p[k]);
    }
  };
  for (let i = 0; i < 96; i++) {
    const p = pontoDaCupula(naBorda((i / 96) * Math.PI * 2, a), O);
    incluir(p);
    const t = p[1] / L[1];
    incluir([p[0] - L[0] * t, 0, p[2] - L[2] * t]);
  }
  return { min: min.map((v) => v - folga), max: max.map((v) => v + folga) };
}
