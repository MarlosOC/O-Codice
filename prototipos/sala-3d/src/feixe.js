// Luz da janela: quanto do luar chega a um ponto da sala (0 a 1).
//
// O luar é tratado como luz paralela (direção CONFIG.luzes.luar.direcao). Um ponto está
// iluminado se a reta que sai dele em direção à lua passa pela vidraça E pela boca do
// nicho (a abertura na face interna da parede), sem bater no caixilho. As bordas são
// suaves e se abrem com a distância (a lua não é um ponto e o vidro é fosco), como nas
// réstias de luz de verdade.
//
// A mesma conta existe em JS (testes, amostragem da poeira) e em GLSL (o volume do feixe
// em pos.js e o brilho da poeira em particulas.js). Mudou uma, mude a outra.
import { CONFIG } from './config.js';

export function parametrosJanela(C = CONFIG) {
  const S = C.sala, J = C.janela, N = J.nicho, L = C.luzes;
  const xE = -S.largura / 2;
  const d = L.luar.direcao;
  const m = Math.hypot(...d);
  return {
    dir: d.map((v) => v / m), // do ponto para a lua
    // vidraça: plano x, centro z, peitoril, meia largura, altura reta
    vidraca: { x: xE - N.profundidade, z: J.z, peitoril: J.peitoril, meia: J.largura / 2, reta: J.alturaReta },
    nicho: { x: xE, z: N.z ?? J.z, peitoril: N.peitoril, meia: N.largura / 2, reta: N.alturaReta },
    // caixilho: montante vertical (z do centro) e travessa (altura), meia espessura
    caixilho: { z: J.z, y: J.peitoril + J.alturaReta * 0.55, meia: 0.015 },
    penumbra: L.feixe.penumbra, // abertura da borda suave, em metros por metro percorrido
  };
}

// distância com sinal até uma abertura em arco (retângulo + semicírculo), no plano (z, y);
// negativa dentro
export function sdArco(z, y, a) {
  const cy = a.peitoril + a.reta / 2;
  const dz = Math.abs(z - a.z) - a.meia;
  const dy = Math.abs(y - cy) - a.reta / 2;
  const fora = Math.hypot(Math.max(dz, 0), Math.max(dy, 0));
  const caixa = fora + Math.min(Math.max(dz, dy), 0);
  const circulo = Math.hypot(z - a.z, y - (a.peitoril + a.reta)) - a.meia;
  return Math.min(caixa, circulo);
}

const suave = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// luz da janela num ponto [x, y, z] (0 a 1)
export function luzJanela(p, j) {
  const [x, y, z] = p;
  const [dx, dy, dz] = j.dir;
  // até a vidraça (dir.x < 0: andar para a lua diminui x)
  const s = (j.vidraca.x - x) / dx;
  if (s < 0) return 0; // do lado de fora
  const qz = z + s * dz, qy = y + s * dy;
  const pen = 0.003 + s * j.penumbra;
  let l = 1 - suave(-pen, pen, sdArco(qz, qy, j.vidraca));
  // caixilho
  l *= suave(j.caixilho.meia - pen, j.caixilho.meia + pen, Math.abs(qz - j.caixilho.z));
  l *= suave(j.caixilho.meia - pen, j.caixilho.meia + pen, Math.abs(qy - j.caixilho.y));
  // boca do nicho (só para pontos já dentro da sala)
  const s2 = (j.nicho.x - x) / dx;
  if (s2 > 0) {
    const pen2 = 0.003 + s2 * j.penumbra;
    l *= 1 - suave(-pen2, pen2, sdArco(z + s2 * dz, y + s2 * dy, j.nicho));
  }
  return l;
}

// caixa que contém todo o feixe dentro da sala (para o volume só marchar onde precisa)
export function caixaDoFeixe(j, C = CONFIG) {
  const S = C.sala;
  const v = j.vidraca;
  const cantos = [
    [v.z - v.meia, v.peitoril], [v.z + v.meia, v.peitoril],
    [v.z - v.meia, v.peitoril + v.reta + v.meia], [v.z + v.meia, v.peitoril + v.reta + v.meia],
  ];
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const juntar = (p) => p.forEach((c, i) => ((min[i] = Math.min(min[i], c)), (max[i] = Math.max(max[i], c))));
  for (const [z, y] of cantos) {
    const p0 = [v.x, y, z];
    juntar(p0);
    // anda para dentro da sala (-dir) até o chão
    const s = y / j.dir[1];
    juntar([v.x - s * j.dir[0], 0, z - s * j.dir[2]]);
  }
  const folga = 0.25;
  return {
    min: [Math.max(min[0] - folga, v.x - 0.05), Math.max(min[1] - folga, 0), Math.max(min[2] - folga, S.fundo)],
    max: [Math.min(max[0] + folga, S.largura / 2), Math.min(max[1] + folga, S.altura), Math.min(max[2] + folga, S.frente)],
  };
}

// Onde o meio do feixe bate no chão (ou na frente da estante, se chegar nela antes), e a
// posição da luz de rebote: o luar que volta desse ponto, "acima" metros mais alto e
// "frente" metros em direção à câmera (CONFIG.luzes.rebote). Devolve { pouso, luz }.
export function pontoDoRebote(j, C = CONFIG) {
  const v = j.vidraca;
  const R = C.luzes.rebote;
  const y0 = v.peitoril + (v.reta + v.meia) / 2; // meio da vidraça, contando o arco
  const s = y0 / j.dir[1]; // metros ao longo da luz até o chão
  const pouso = [v.x - s * j.dir[0], 0, v.z - s * j.dir[2]];
  const zEstante = C.sala.fundo + C.estante.profundidade;
  if (pouso[2] < zEstante) {
    // bate na estante antes do chão: para no plano da frente dela
    const s2 = (v.z - zEstante) / j.dir[2];
    pouso[0] = v.x - s2 * j.dir[0];
    pouso[1] = y0 - s2 * j.dir[1];
    pouso[2] = zEstante;
  }
  const meia = C.sala.largura / 2 - 0.1;
  const luz = [
    Math.min(meia, Math.max(-meia, pouso[0])),
    pouso[1] + R.acima,
    Math.min(C.sala.frente - 0.1, pouso[2] + R.frente),
  ];
  return { pouso, luz };
}

// uniforms para os shaders (THREE não é necessário: valores simples)
export function uniformesJanela(j) {
  const arco = (a) => [a.z, a.peitoril, a.meia, a.reta];
  return {
    uDirLuz: { value: j.dir },
    uVidraca: { value: [j.vidraca.x, ...arco(j.vidraca)] }, // x, z, peitoril, meia, reta
    uNicho: { value: [j.nicho.x, ...arco(j.nicho)] },
    uCaixilho: { value: [j.caixilho.z, j.caixilho.y, j.caixilho.meia] },
    uPenumbra: { value: j.penumbra },
  };
}

// Mesma conta em GLSL. Os uniforms vêm de uniformesJanela (vec3 / float[5] como arrays).
export const GLSL_LUZ_JANELA = /* glsl */ `
uniform vec3 uDirLuz;
uniform float uVidraca[5];
uniform float uNicho[5];
uniform vec3 uCaixilho;
uniform float uPenumbra;

float sdArcoJanela(vec2 q, float zc, float peitoril, float meia, float reta) {
  float cy = peitoril + reta * 0.5;
  vec2 d = vec2(abs(q.x - zc) - meia, abs(q.y - cy) - reta * 0.5);
  float caixa = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  float circulo = length(q - vec2(zc, peitoril + reta)) - meia;
  return min(caixa, circulo);
}

float luzJanela(vec3 p) {
  float s = (uVidraca[0] - p.x) / uDirLuz.x;
  if (s < 0.0) return 0.0;
  vec2 q = p.zy + s * uDirLuz.zy;
  float pen = 0.003 + s * uPenumbra;
  float l = 1.0 - smoothstep(-pen, pen, sdArcoJanela(q, uVidraca[1], uVidraca[2], uVidraca[3], uVidraca[4]));
  l *= smoothstep(uCaixilho.z - pen, uCaixilho.z + pen, abs(q.x - uCaixilho.x));
  l *= smoothstep(uCaixilho.z - pen, uCaixilho.z + pen, abs(q.y - uCaixilho.y));
  float s2 = (uNicho[0] - p.x) / uDirLuz.x;
  if (s2 > 0.0) {
    float pen2 = 0.003 + s2 * uPenumbra;
    l *= 1.0 - smoothstep(-pen2, pen2, sdArcoJanela(p.zy + s2 * uDirLuz.zy, uNicho[1], uNicho[2], uNicho[3], uNicho[4]));
  }
  return l;
}
`;
