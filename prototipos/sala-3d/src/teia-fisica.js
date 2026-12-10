// Física da constelação: porte de codice/teia/fisica.py do app, com as mesmas constantes
// (repulsão entre todos os nós, molas nos laços, puxão para o centro, força e posição
// limitadas). Unidades do app (um laço "ideal" mede 150); constelacao.js converte para metros.
// Lógica pura, sem three.js: tests/teia-paridade.test.mjs compara com o Python do app.

export const FISICA = {
  repulsao: 70000.0,
  mola: 0.015,
  comprimento: 150.0,
  centro: 0.004,
  forcaMax: 16.0,
  limite: 360.0,
};

/** Um passo da simulação, no lugar. pos: Float64Array (3n); arestas: Int32Array (2m, índices);
 *  forcas: Float64Array (3n) de rascunho. Retorna o maior deslocamento de um nó neste passo. */
export function passo(pos, arestas, forcas = new Float64Array(pos.length), F = FISICA) {
  const n = pos.length / 3;
  forcas.fill(0);
  // repulsão: cada par empurra os dois nós em sentidos opostos (f / dist = K / dist³)
  for (let i = 0; i < n; i++) {
    const xi = pos[3 * i], yi = pos[3 * i + 1], zi = pos[3 * i + 2];
    let fx = 0, fy = 0, fz = 0;
    for (let j = i + 1; j < n; j++) {
      const dx = xi - pos[3 * j], dy = yi - pos[3 * j + 1], dz = zi - pos[3 * j + 2];
      const d = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), 1.0);
      const k = F.repulsao / (d * d * d);
      fx += dx * k; fy += dy * k; fz += dz * k;
      forcas[3 * j] -= dx * k; forcas[3 * j + 1] -= dy * k; forcas[3 * j + 2] -= dz * k;
    }
    forcas[3 * i] += fx; forcas[3 * i + 1] += fy; forcas[3 * i + 2] += fz;
  }
  // molas: puxam (ou afastam) os dois lados de cada laço até o comprimento ideal
  for (let m = 0; m < arestas.length; m += 2) {
    const a = arestas[m], b = arestas[m + 1];
    const dx = pos[3 * b] - pos[3 * a], dy = pos[3 * b + 1] - pos[3 * a + 1], dz = pos[3 * b + 2] - pos[3 * a + 2];
    let d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d === 0) d = 0.01;
    const k = (F.mola * (d - F.comprimento)) / d;
    forcas[3 * a] += k * dx; forcas[3 * a + 1] += k * dy; forcas[3 * a + 2] += k * dz;
    forcas[3 * b] -= k * dx; forcas[3 * b + 1] -= k * dy; forcas[3 * b + 2] -= k * dz;
  }
  let maior = 0;
  for (let c = 0; c < pos.length; c++) {
    let f = forcas[c] - pos[c] * F.centro;
    f = f > F.forcaMax ? F.forcaMax : f < -F.forcaMax ? -F.forcaMax : f;
    const antes = pos[c];
    const p = antes + f;
    pos[c] = p > F.limite ? F.limite : p < -F.limite ? -F.limite : p;
    maior = Math.max(maior, Math.abs(pos[c] - antes));
  }
  return maior;
}

/** Posição aleatória numa casca esférica (como no app). rnd: () => [0, 1). */
export function posicaoInicial(rnd) {
  const theta = rnd() * 2 * Math.PI;
  const phi = Math.acos(-1 + 2 * rnd());
  const r = 50 + rnd() * 170;
  return [r * Math.sin(phi) * Math.cos(theta), r * Math.sin(phi) * Math.sin(theta), r * Math.cos(phi)];
}

/** Nós e laços. Ao reconstruir (laço novo, entrada nova), quem já existia mantém a posição;
 *  os novos nascem numa posição aleatória. */
export function criarGrafo(rnd) {
  const g = {
    ids: [],
    indice: new Map(),
    pos: new Float64Array(0),
    arestas: new Int32Array(0),
    forcas: new Float64Array(0),
    reconstruir(ids, pares) {
      const antigas = new Map(g.ids.map((id, k) => [id, [g.pos[3 * k], g.pos[3 * k + 1], g.pos[3 * k + 2]]]));
      g.ids = [...ids];
      g.indice = new Map(g.ids.map((id, k) => [id, k]));
      g.pos = new Float64Array(g.ids.length * 3);
      g.ids.forEach((id, k) => g.pos.set(antigas.get(id) || posicaoInicial(rnd), 3 * k));
      const validos = pares.filter(([a, b]) => g.indice.has(a) && g.indice.has(b));
      g.arestas = new Int32Array(validos.flatMap(([a, b]) => [g.indice.get(a), g.indice.get(b)]));
      g.forcas = new Float64Array(g.pos.length);
    },
    passo(F = FISICA) {
      return passo(g.pos, g.arestas, g.forcas, F);
    },
  };
  return g;
}
