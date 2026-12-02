// Névoa luminosa da passagem: quanto do ciano está no ar em cada ponto (0 a ~1).
//
// A luz nasce no fundo do corredor e se espalha pela névoa até a sala. A densidade não tem
// nenhum degrau: cai aos poucos do fundo para a porta, continua caindo do lado de cá e se
// abre para os lados. Por isso não existe uma linha onde a luz "começa" (antes era uma
// folha vertical diante da porta, cortada em linha reta no chão).
//
// A mesma conta existe em JS (testes) e em GLSL (o volume em volume.js). Mudou uma, mude a
// outra. Ajustes em CONFIG.luzes.ciano.nevoa.
import { CONFIG } from './config.js';

export function parametrosNevoa(C = CONFIG) {
  const S = C.sala, P = C.passagem, N = C.luzes.ciano.nevoa;
  return {
    x: S.largura / 2, // face da parede, do lado da sala
    z: P.z,
    meia: P.largura / 2,
    altura: P.altura,
    parede: S.espessuraParede,
    fonte: N.fonte,
    queda: N.queda,
    sala: N.sala,
    borda: N.borda,
    abertura: N.abertura,
    chao: N.chao,
  };
}

const suave = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// densidade num ponto [x, y, z], sem o movimento do ar
export function densidadeNevoa([x, y, z], n) {
  const d = x - n.x; // metros para dentro da passagem (negativo: na sala)
  const u = Math.max(n.fonte - d, 0) / n.queda;
  const aoLongo = suave(-n.sala, 0, d) / ((1 + u * u) * (1 + u * u));
  // vão da porta de bordas largas, que se abrem para dentro da sala; no corredor, tudo
  const fora = Math.max(Math.abs(z - n.z) - n.meia, y - n.altura);
  const b = n.borda + n.abertura * Math.max(-d, 0);
  const vao = 1 - suave(-b, b, fora);
  const lado = vao + (1 - vao) * suave(0, n.parede, d);
  return aoLongo * lado * (1 + n.chao * Math.exp(-Math.max(y, 0) / 0.4));
}

// caixa que contém a névoa (para o volume só marchar onde precisa)
export function caixaDaNevoa(n, C = CONFIG) {
  const b = n.borda + n.abertura * n.sala;
  return {
    min: [n.x - n.sala, 0, n.z - n.meia - b],
    max: [n.x + n.parede + C.passagem.profundidadeCorredor, n.altura + b, n.z + n.meia + b],
  };
}

export function uniformesNevoa(n) {
  return {
    uNevoaVao: { value: [n.x, n.z, n.meia, n.altura, n.parede] },
    uNevoaForma: { value: [n.fonte, n.queda, n.sala, n.borda, n.abertura, n.chao] },
  };
}

export const GLSL_NEVOA = /* glsl */ `
uniform float uNevoaVao[5]; // x, z, meia largura, altura, parede
uniform float uNevoaForma[6]; // fonte, queda, sala, borda, abertura, chao

float densidadeNevoa(vec3 p) {
  float d = p.x - uNevoaVao[0];
  float u = max(uNevoaForma[0] - d, 0.0) / uNevoaForma[1];
  float aoLongo = smoothstep(-uNevoaForma[2], 0.0, d) / ((1.0 + u * u) * (1.0 + u * u));
  float fora = max(abs(p.z - uNevoaVao[1]) - uNevoaVao[2], p.y - uNevoaVao[3]);
  float b = uNevoaForma[3] + uNevoaForma[4] * max(-d, 0.0);
  float vao = 1.0 - smoothstep(-b, b, fora);
  float lado = mix(vao, 1.0, smoothstep(0.0, uNevoaVao[4], d));
  return aoLongo * lado * (1.0 + uNevoaForma[5] * exp(-max(p.y, 0.0) / 0.4));
}
`;
