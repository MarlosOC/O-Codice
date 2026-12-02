// Onde as coisas se apoiam: a superfície do mapa sobre a mesa (para o castiçal, o rolo e
// os peões ficarem EM CIMA do papel) e os fios das teias de aranha (presos em pontos de
// superfícies reais). Contas puras, sem three.js, com testes em tests/apoios.test.mjs.

// ------------------------------------------------------------------ mapa
// O mapa é um plano (largura em x local, comprimento em y local) deitado na mesa e girado
// "giro" radianos em torno da vertical. Converte um deslocamento no tampo (dx para a sala,
// dz para a câmera, a partir do centro do mapa) para as coordenadas locais do mapa.
export function paraLocalDoMapa(dx, dz, giro) {
  // no mundo: x = lx·cos − ly·sen ; z = −(lx·sen + ly·cos)
  const c = Math.cos(giro), s = Math.sin(giro);
  const a = dx, b = -dz;
  return [a * c + b * s, -a * s + b * c];
}

// Altura da superfície do papel (acima do tampo) num ponto local. As bordas se erguem
// (papel velho que enrola); "pesos" são círculos { x, y, raio } (locais) onde algo pesado
// prende o papel rente à mesa.
export const ESPESSURA_MAPA = 0.003;
export function alturaDoMapa(lx, ly, largura, comprimento, pesos = []) {
  const u = lx / largura, v = ly / comprimento;
  const borda = Math.min(1, Math.max(Math.abs(u), Math.abs(v)) * 2);
  let h = ESPESSURA_MAPA + Math.pow(borda, 8) * 0.014 + Math.sin(v * 11 + u * 3) * 0.0012;
  // preso: dentro do círculo fica rente; uma faixa de 6 cm em volta faz a transição
  let preso = 0;
  for (const p of pesos) {
    const d = Math.hypot(lx - p.x, ly - p.y) - p.raio;
    const t = Math.min(1, Math.max(0, 1 - d / 0.06));
    preso = Math.max(preso, t * t * (3 - 2 * t));
  }
  return h + (ESPESSURA_MAPA - h) * preso;
}

export function dentroDoMapa(lx, ly, largura, comprimento) {
  return Math.abs(lx) <= largura / 2 && Math.abs(ly) <= comprimento / 2;
}

// ------------------------------------------------------------------ castiçal na mão
// Onde fica o castiçal segurado. O ponto em que ele foi pego segue o cursor a uma
// profundidade FIXA em relação à câmera (a que tinha ao ser pego), e o castiçal fica
// "levantar" metros acima disso. Assim, clicar só o ergue do lugar; o zoom, que anda com a
// câmera, leva-o junto para perto dos livros. Nunca desce abaixo do tampo nem entra nas
// paredes ou na estante (limites: { x: [min, max], y: [...], z: [...] }).
// - origem, direcao: o raio do cursor (direção unitária); frente: para onde a câmera olha;
// - profundidade: distância do ponto pego ao plano da câmera, medida ao longo de "frente";
// - pega: castiçal − ponto pego (para não dar um salto ao segurar).
// Ao bater num limite, o castiçal recua pelo raio do cursor (fica sob a mão, mais perto da
// câmera), em vez de escorregar para fora dele; no mínimo a "pertoMinimo" da câmera.
export function velaNaMao({ origem, direcao, frente, profundidade, pega, levantar, limites, pertoMinimo = 0.35 }) {
  const cosseno = direcao[0] * frente[0] + direcao[1] * frente[1] + direcao[2] * frente[2];
  let t = profundidade / Math.max(cosseno, 1e-3);
  const k = [0, 1, 2].map((i) => origem[i] + pega[i] + (i === 1 ? levantar : 0)); // p = k + direção·t
  const lim = [limites.x, limites.y, limites.z];
  for (let i = 0; i < 3; i++) {
    const [a, b] = lim[i];
    const v = k[i] + direcao[i] * t;
    if (v < a && direcao[i] < 0) t = Math.min(t, (a - k[i]) / direcao[i]);
    if (v > b && direcao[i] > 0) t = Math.min(t, (b - k[i]) / direcao[i]);
  }
  t = Math.max(t, pertoMinimo);
  const prender = (v, [a, b]) => Math.min(b, Math.max(a, v));
  return [0, 1, 2].map((i) => prender(k[i] + direcao[i] * t, lim[i]));
}

// ------------------------------------------------------------------ teias
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const soma = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mult = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const mistura = (a, b, t) => soma(a, mult(sub(b, a), t));
const dist = (a, b) => Math.hypot(...sub(a, b));

// Ponto de um fio esticado entre a e b, com barriga (cai em y) proporcional ao vão.
export function pontoDoFio(a, b, t, frouxo) {
  const p = mistura(a, b, t);
  p[1] -= 4 * frouxo * dist(a, b) * t * (1 - t);
  return p;
}

// Fios de uma teia de canto presa em três âncoras (pontos em superfícies reais).
// Devolve segmentos [x1,y1,z1, x2,y2,z2, ...] (para LineSegments).
// - moldura: três fios entre as âncoras, quase esticados;
// - raios: do centro (puxado para a âncora 0, o canto) até a moldura;
// - espiral: liga os raios, com falhas e barriga;
// - fios soltos: pendurados da moldura, balançando.
export function fiosDaTeia(ancoras, rnd, { raios = 13, voltas = 11, soltos = 4, partes = 6 } = {}) {
  const [A, B, C] = ancoras;
  const seg = [];
  const linha = (pts) => {
    for (let i = 0; i < pts.length - 1; i++) seg.push(...pts[i], ...pts[i + 1]);
  };
  const fio = (a, b, frouxo, n = partes) => {
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(pontoDoFio(a, b, i / n, frouxo));
    linha(pts);
  };
  // moldura: ponto ao longo do contorno A→B→C→A (u de 0 a 3), com a mesma barriga do fio
  const lados = [[A, B], [B, C], [C, A]];
  const frouxoLado = lados.map(() => 0.015 + rnd() * 0.02);
  const naMoldura = (u) => {
    const k = Math.min(2, Math.floor(u));
    return pontoDoFio(lados[k][0], lados[k][1], u - k, frouxoLado[k]);
  };
  lados.forEach(([a, b], k) => fio(a, b, frouxoLado[k], 12));

  // centro: mais perto do canto (âncora 0), como as teias de canto
  const centro = mistura(mistura(A, B, 0.5), C, 0.33);
  const cubo = mistura(centro, A, 0.35);

  // raios: pontos espalhados ao longo da moldura (evitando a própria âncora 0)
  const fins = [];
  for (let i = 0; i < raios; i++) {
    const u = 0.15 + ((i + 0.3 + rnd() * 0.4) / raios) * 2.7;
    fins.push(naMoldura(u));
  }
  for (const f of fins) fio(cubo, f, 0.01 + rnd() * 0.015);

  // espiral: em cada volta, liga raios vizinhos na mesma fração do caminho cubo→moldura
  for (let v = 0; v < voltas; v++) {
    // espaçamento irregular entre as voltas (teia velha, remendada)
    const r = 0.12 + (v / voltas) * 0.8 + (rnd() - 0.5) * 0.06;
    for (let i = 0; i < fins.length - 1; i++) {
      if (rnd() < 0.22) continue; // falhas: teia velha
      const a = pontoDoFio(cubo, fins[i], r, 0.012);
      const b = pontoDoFio(cubo, fins[i + 1], r + (rnd() - 0.5) * 0.07, 0.012);
      fio(a, b, 0.04 + rnd() * 0.05, 3);
    }
  }

  // fios soltos pendurados da moldura: caem na vertical (gravidade)
  for (let i = 0; i < soltos; i++) {
    const p = naMoldura(rnd() * 3);
    const comp = 0.06 + rnd() * 0.18;
    fio(p, [p[0], p[1] - comp, p[2]], 0, 2);
  }
  return new Float32Array(seg);
}
