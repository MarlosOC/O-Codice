// Forma das páginas do livro aberto (lógica pura, sem three.js; testada em
// tests/folha.test.mjs). Tudo num corte transversal do livro: q = distância horizontal ao
// vinco (positiva à direita, negativa à esquerda), h = altura acima da base das pilhas.
//
// - perfil(): a superfície de uma pilha de páginas, do vinco até a borda. As folhas saem
//   do vinco (da base, ou de uma fração da altura da pilha: `vinco`), sobem em curva (tanto
//   mais larga quanto mais grossa a pilha), fazem um arco leve e descem um pouco até a borda
//   da frente. Amostrado em passos iguais de
//   comprimento: a folha tem sempre a mesma largura, qualquer que seja a curva.
// - folha(): uma folha virando, de t = 0 (deitada na pilha da direita) até t = 1 (na da
//   esquerda). O ângulo de cada trecho passa do perfil da direita para o da esquerda
//   espelhado; a borda da frente vai adiante no começo (a folha "enrola" ao ser erguida).

export const FOLHA_PADRAO = {
  arco: 0.006, // m que as folhas sobem acima da pilha junto ao vinco
  curvaMinima: 0.014, // m: largura mínima da curva que sai do vinco
  curvaPorEspessura: 0.7, // a curva se alarga com a espessura da pilha
  vinco: 0, // altura (fração da pilha) em que a folha sai do vinco: 0 = da base
  enrolar: 1.1, // rad: quanto a borda da frente se adianta no meio da virada
  segmentos: 48,
};

// altura da superfície da pilha (espessura e em m) a uma distância a do vinco. abertura:
// 0 = livro fechado (a pilha é plana, sob a capa), 1 = aberto (a curva do vinco).
export function alturaSuperficie(a, e, largura, o = FOLHA_PADRAO, abertura = 1) {
  const k = Math.max(o.curvaMinima, o.curvaPorEspessura * e + o.curvaMinima);
  const u = Math.min(Math.max(a / k, 0), 1);
  const sobe = 1 - (1 - u) * (1 - u);
  const v = (o.vinco || 0) * e;
  const aberto = v + (e - v + o.arco) * sobe - o.arco * Math.pow(Math.min(Math.max(a / largura, 0), 1), 1.5);
  return e + (aberto - e) * abertura;
}

// Perfil de uma pilha: n + 1 pontos a passos iguais de comprimento (largura / n), a partir
// do vinco. Devolve { q, h, ang } (ang: ângulo de cada trecho, rad, a partir de +q).
export function perfil(e, largura, o = FOLHA_PADRAO, n = o.segmentos, abertura = 1) {
  // curva fina para medir o comprimento
  const N = 600;
  const as = new Float64Array(N + 1);
  const ys = new Float64Array(N + 1);
  const acum = new Float64Array(N + 1);
  const amax = largura * 1.2; // a curva é um pouco mais longa que a corda
  for (let i = 0; i <= N; i++) {
    as[i] = (amax * i) / N;
    ys[i] = alturaSuperficie(as[i], e, largura, o, abertura);
    if (i) acum[i] = acum[i - 1] + Math.hypot(as[i] - as[i - 1], ys[i] - ys[i - 1]);
  }
  const q = new Float64Array(n + 1);
  const h = new Float64Array(n + 1);
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const s = (largura * i) / n;
    while (j < N - 1 && acum[j + 1] < s) j++;
    const f = (s - acum[j]) / (acum[j + 1] - acum[j] || 1);
    q[i] = as[j] + (as[j + 1] - as[j]) * f;
    h[i] = ys[j] + (ys[j + 1] - ys[j]) * f;
  }
  const ang = new Float64Array(n);
  for (let i = 0; i < n; i++) ang[i] = Math.atan2(h[i + 1] - h[i], q[i + 1] - q[i]);
  return { q, h, ang, largura };
}

const suave = (t) => t * t * (3 - 2 * t);

// Folha virando no instante t (0..1), entre o perfil da pilha da direita e o da esquerda
// (os dois com a mesma largura e o mesmo número de trechos). Devolve { q, h }.
export function folha(t, direita, esquerda, o = FOLHA_PADRAO, saida = null) {
  const n = direita.ang.length;
  const q = saida?.q || new Float64Array(n + 1);
  const h = saida?.h || new Float64Array(n + 1);
  const e = suave(Math.min(Math.max(t, 0), 1));
  const passo = direita.largura / n;
  // a borda se adianta no começo e acompanha no fim (sem passar do ângulo final)
  const enrola = o.enrolar * Math.sin(Math.PI * Math.min(Math.max(t, 0), 1)) * (1 - e);
  // o ponto do vinco: na base quando aberto; no alto da pilha quando fechado (abertura 0)
  q[0] = 0;
  h[0] = (1 - e) * direita.h[0] + e * esquerda.h[0];
  for (let i = 0; i < n; i++) {
    const fim = Math.PI - esquerda.ang[i];
    const k = (i + 0.5) / n;
    let ang = (1 - e) * direita.ang[i] + e * fim + enrola * k * k;
    ang = Math.min(ang, Math.max(fim, Math.PI - 0.02));
    q[i + 1] = q[i] + passo * Math.cos(ang);
    h[i + 1] = h[i] + passo * Math.sin(ang);
  }
  return { q, h };
}
