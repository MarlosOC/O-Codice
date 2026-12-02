import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paraLocalDoMapa, alturaDoMapa, ESPESSURA_MAPA, fiosDaTeia, pontoDoFio } from '../src/apoios.js';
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
