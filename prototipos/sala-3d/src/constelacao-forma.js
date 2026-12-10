// Contas da constelação sem three.js (com testes): o tamanho de cada estrela, a passagem das
// posições da física (unidades do app) para metros na sala, a respiração e os pulsos.

/** Fator de tamanho de uma estrela: cresce com a raiz do número de laços, dentro de um
 *  limite; PJ é pjEscala vezes maior. */
export function fatorDeTamanho(grau, ehPJ, E, pjEscala = 1.4) {
  const f = Math.min(E.grauMax, Math.max(E.grauMin, E.grauBase + E.porGrau * Math.sqrt(grau)));
  return ehPJ ? f * pjEscala : f;
}

/** Quantil q (0..1) de uma lista de números (cópia ordenada; interpolação linear). */
export function quantil(valores, q) {
  if (!valores.length) return 0;
  const v = Float64Array.from(valores).sort();
  const x = (v.length - 1) * q;
  const i = Math.floor(x);
  return i + 1 < v.length ? v[i] + (v[i + 1] - v[i]) * (x - i) : v[i];
}

/** Centro e "raio" da nuvem em unidades do app: a mediana de cada eixo (as poucas estrelas
 *  soltas, que a repulsão leva para longe, não puxam o centro) e o quantil 0,9 das
 *  distâncias até ela (o máximo, com poucas estrelas), nunca menor que minimo. */
export function medirNuvem(pos, minimo = 60) {
  const n = pos.length / 3;
  const c = [0, 1, 2].map((k) => quantil(Array.from({ length: n }, (_, i) => pos[3 * i + k]), 0.5));
  const d = new Float64Array(n);
  for (let i = 0; i < n; i++) d[i] = Math.hypot(pos[3 * i] - c[0], pos[3 * i + 1] - c[1], pos[3 * i + 2] - c[2]);
  const r = n >= 8 ? quantil(d, 0.9) : n ? Math.max(...d) : 0;
  return { centro: c, raio: Math.max(r, minimo) };
}

/** Comprime suavemente o que passa de limite: limite + excesso * k (as poucas estrelas mais
 *  afastadas não saem de dentro dos anéis). */
export const comprimir = (d, limite, k = 0.35) => (d <= limite ? d : limite + (d - limite) * k);

/** Deslocamento da "respiração" de uma estrela (m): três senos lentos de fases e
 *  frequências próprias da semente (0..1). */
export function respiracao(t, semente, amplitude) {
  const w = 0.32 + semente * 0.3;
  const f = semente * 47.0;
  return [
    amplitude * Math.sin(t * w + f),
    amplitude * Math.sin(t * w * 0.83 + f * 1.7),
    amplitude * Math.sin(t * w * 1.21 + f * 2.3),
  ];
}

/** Duração (s) de um pulso que percorre um fio de comprimento c (m). */
export const duracaoDoPulso = (c, P) => Math.max(P.duracaoMin, c / P.velocidade);
