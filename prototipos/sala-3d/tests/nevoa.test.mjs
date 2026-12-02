import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parametrosNevoa, densidadeNevoa, caixaDaNevoa } from '../src/nevoa.js';

const n = parametrosNevoa();
const em = (d, y = 1.2, dz = 0) => densidadeNevoa([n.x + d, y, n.z + dz], n);

test('névoa: cai sem parar do fundo da passagem até sumir na sala', () => {
  let antes = Infinity;
  for (let d = n.fonte; d >= -n.sala; d -= 0.02) {
    const v = em(d);
    assert.ok(v <= antes + 1e-9, `subiu em d=${d.toFixed(2)}`);
    antes = v;
  }
  assert.ok(em(n.fonte) > 0.9);
  assert.ok(em(0) > 0.01 && em(0) < 0.4 * em(n.fonte)); // já fraca ao sair pela porta
  assert.equal(em(-n.sala), 0);
});

test('névoa: nenhum degrau (a linha reta da luz não volta)', () => {
  const passo = 0.005;
  const maximo = 0.02 * em(n.fonte, 0); // por meio centímetro
  const varrer = (f, a, b) => {
    for (let v = a; v < b; v += passo) assert.ok(Math.abs(f(v + passo) - f(v)) < maximo, `degrau em ${v.toFixed(3)}`);
  };
  for (const y of [0, 0.5, 1.2, n.altura]) {
    varrer((d) => em(d, y), -n.sala - 0.2, n.fonte); // atravessando a soleira
    for (const d of [-0.6, -0.1, 0, 0.1]) varrer((dz) => em(d, y, dz), -1.8, 1.8); // de lado a lado
  }
  for (const d of [-0.6, -0.1, 0, 0.1]) varrer((y) => em(d, y), 0, 3.2); // do chão ao forro
});

test('névoa: zero nas laterais da caixa, do lado da sala', () => {
  const c = caixaDaNevoa(n);
  for (let d = -n.sala; d <= 0; d += 0.05) {
    for (let y = 0; y <= 3; y += 0.25) {
      assert.ok(densidadeNevoa([n.x + d, y, c.min[2]], n) < 1e-6);
      assert.ok(densidadeNevoa([n.x + d, y, c.max[2]], n) < 1e-6);
    }
  }
});
