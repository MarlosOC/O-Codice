import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paraLocalDoMapa, alturaDoMapa, ESPESSURA_MAPA, fiosDaTeia, pontoDoFio, velaNaMao } from '../src/apoios.js';
import { aleatorio } from '../src/texturas.js';

test('mapa: sem giro, dx vira x local e dz vira -y local', () => {
  assert.deepEqual(paraLocalDoMapa(0.1, 0.2, 0).map((v) => +v.toFixed(9)), [0.1, -0.2]);
  // com giro, a distância ao centro se mantém
  const [x, y] = paraLocalDoMapa(0.3, -0.4, 0.06);
  assert.ok(Math.abs(Math.hypot(x, y) - 0.5) < 1e-12);
});

test('mapa: as bordas se erguem; um peso prende o papel rente à mesa', () => {
  const L = 0.72, C = 1.0;
  const canto = alturaDoMapa(0.34, -0.48, L, C);
  assert.ok(canto > 0.012, `canto ${canto}`);
  const preso = alturaDoMapa(0.34, -0.48, L, C, [{ x: 0.34, y: -0.48, raio: 0.08 }]);
  assert.ok(Math.abs(preso - ESPESSURA_MAPA) < 1e-9);
  // longe do peso, a borda continua erguida
  assert.ok(alturaDoMapa(-0.34, 0.48, L, C, [{ x: 0.34, y: -0.48, raio: 0.08 }]) > 0.012);
});

test('fio: preso nas pontas, com barriga para baixo no meio', () => {
  const a = [0, 1, 0], b = [1, 1, 0];
  assert.deepEqual(pontoDoFio(a, b, 0, 0.05), a);
  assert.deepEqual(pontoDoFio(a, b, 1, 0.05), b);
  assert.ok(pontoDoFio(a, b, 0.5, 0.05)[1] < 1);
});

test('castiçal na mão: pegar só ergue; o zoom (câmera à frente) o leva junto; limites', () => {
  // câmera olhando para -z; castiçal pego no ponto (−1.15, 0.86, −0.72)
  const cam = [1.05, 1.45, 2.3], frente = [0, 0, -1];
  const ponto = [-1.15, 0.86, -0.72], castical = [-1.15, 0.85, -0.72];
  const dir = (de, para) => {
    const d = para.map((v, i) => v - de[i]);
    const n = Math.hypot(...d);
    return d.map((v) => v / n);
  };
  const base = {
    frente,
    profundidade: cam[2] - ponto[2],
    pega: castical.map((v, i) => v - ponto[i]),
    levantar: 0.15,
    limites: { x: [-1.95, 1.95], y: [0.89, 2.75], z: [-2.42, 2.2] },
  };
  const perto = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
  // sem mexer o mouse: o mesmo lugar, 15 cm acima
  const pego = velaNaMao({ ...base, origem: cam, direcao: dir(cam, ponto) });
  assert.ok(perto(pego, [castical[0], castical[1] + 0.15, castical[2]]), `${pego}`);
  // a câmera anda 1 m pelo raio do cursor (zoom): o castiçal anda o mesmo tanto
  const d = dir(cam, ponto);
  const cam2 = cam.map((v, i) => v + d[i] * 1);
  // (sem o limite do tampo: este raio desce rumo à mesa)
  const levado = velaNaMao({ ...base, limites: { ...base.limites, y: [0, 2.75] }, origem: cam2, direcao: d });
  assert.ok(Math.abs(levado[2] - (pego[2] + d[2])) < 1e-9, `${levado}`);
  // cursor lá embaixo: não desce abaixo do tampo; câmera muito à frente: para diante da estante
  const baixo = velaNaMao({ ...base, origem: cam, direcao: dir(cam, [-1.15, -2, -0.72]) });
  assert.ok(Math.abs(baixo[1] - 0.89) < 1e-9, `${baixo}`);
  const origemFundo = [cam[0], cam[1], -1.5];
  const fundo = velaNaMao({ ...base, origem: origemFundo, direcao: d });
  assert.ok(Math.abs(fundo[2] + 2.42) < 1e-9, `${fundo}`);
  // ... e continua sob o cursor: recuou pelo raio, não escorregou para o lado
  const naMao = fundo.map((v, i) => v - base.pega[i] - (i === 1 ? 0.15 : 0) - origemFundo[i]);
  const n = Math.hypot(...naMao);
  assert.ok(naMao.every((v, i) => Math.abs(v / n - d[i]) < 1e-9), `${naMao}`);
});

test('teia: todos os fios ficam entre as âncoras (não entram na estante)', () => {
  // teia do canto superior direito: quina da viga, canto da estante, parede direita
  const A = [2.2, 2.96, -2.76], B = [2.0, 2.85, -2.54], C = [2.2, 2.45, -2.25];
  const fios = fiosDaTeia([A, B, C], aleatorio(3));
  assert.ok(fios.length > 300);
  for (let i = 0; i < fios.length; i += 3) {
    const [x, y, z] = [fios[i], fios[i + 1], fios[i + 2]];
    assert.ok(x >= 2.0 - 1e-6 && x <= 2.2 + 1e-6, `x ${x}`); // entre a estante e a parede
    assert.ok(y <= 2.96 + 1e-6, `y ${y}`); // abaixo da viga
    assert.ok(z >= -2.76 - 1e-6 && z <= -2.25 + 1e-6, `z ${z}`);
  }
});
