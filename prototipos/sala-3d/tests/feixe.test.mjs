import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parametrosJanela, sdArco, luzJanela, caixaDoFeixe, pontoDoRebote } from '../src/feixe.js';
import { amostrarFeixe } from '../src/particulas.js';
import { aleatorio } from '../src/texturas.js';
import { CONFIG } from '../src/config.js';

const j = parametrosJanela();
// leva um ponto da vidraça para dentro da sala, s metros ao longo da luz
const dentro = (z, y, s) => [j.vidraca.x - s * j.dir[0], y - s * j.dir[1], z - s * j.dir[2]];

test('sdArco: negativa dentro, positiva fora, zero na borda', () => {
  const a = { z: 0, peitoril: 1, meia: 0.2, reta: 1 };
  assert.ok(sdArco(0, 1.5, a) < 0);
  assert.ok(sdArco(0.5, 1.5, a) > 0);
  assert.ok(Math.abs(sdArco(0.2, 1.5, a)) < 1e-9);
  // o arco: o topo fica a meia largura acima da parte reta
  assert.ok(sdArco(0, 2.15, a) < 0);
  assert.ok(sdArco(0, 2.25, a) > 0);
  assert.ok(sdArco(0.18, 2.15, a) > 0); // canto do retângulo, fora do arco
});

test('luz da janela: acesa no meio do feixe, apagada fora dele e do lado de fora', () => {
  // meio de uma das vidraças (entre o caixilho e a borda), meio metro para dentro
  const zMeio = j.vidraca.z + j.vidraca.meia / 2;
  const yMeio = j.caixilho.y + 0.25;
  assert.ok(luzJanela(dentro(zMeio, yMeio, 0.8), j) > 0.95);
  // mesmo ponto deslocado 40 cm para o lado: fora da réstia
  const p = dentro(zMeio, yMeio, 0.8);
  assert.equal(luzJanela([p[0], p[1], p[2] + 0.4], j), 0);
  // do lado de fora da vidraça
  assert.equal(luzJanela([j.vidraca.x - 0.5, 1.8, j.vidraca.z], j), 0);
});

test('luz da janela: o caixilho faz sombra e a borda é mais suave longe da janela', () => {
  const y = j.caixilho.y + 0.25;
  // atrás do montante: escuro perto da janela; mais longe a sombra se abre (independe do
  // valor de penumbra do config)
  const perto = luzJanela(dentro(j.caixilho.z, y, 0.1), j);
  const longe = luzJanela(dentro(j.caixilho.z, y, 1.0), j);
  assert.ok(perto < 0.05);
  assert.ok(longe > perto);
  // largura da transição na borda lateral: perto e longe
  const transicao = (s) => {
    const zs = [];
    for (let k = 0; k <= 400; k++) {
      const z = j.vidraca.z + j.vidraca.meia - 0.1 + k * 0.0005;
      const l = luzJanela(dentro(z, y, s), j);
      if (l > 0.05 && l < 0.95) zs.push(z);
    }
    return zs.length ? zs[zs.length - 1] - zs[0] : 0;
  };
  assert.ok(transicao(2.0) > transicao(0.6));
});

test('caixa do feixe: contém pontos acesos e fica dentro da sala', () => {
  const c = caixaDoFeixe(j);
  const pts = amostrarFeixe(200, j, aleatorio(7));
  assert.ok(pts.length > 150);
  for (const p of pts) {
    for (let i = 0; i < 3; i++) assert.ok(p[i] >= c.min[i] && p[i] <= c.max[i], `ponto ${p} fora da caixa`);
    assert.ok(luzJanela(p, j) >= 0.5);
  }
  assert.ok(c.min[1] >= 0);
});

test('rebote: nasce onde o feixe bate, dentro da sala, diante da estante', () => {
  const C = CONFIG;
  const { pouso, luz } = pontoDoRebote(j);
  // o pouso fica na réstia de luar no chão (o meio exato pode cair na sombra do caixilho):
  // luar forte a até 20 cm dele, nenhum a 1 m
  const luzEm = (dx, dz) => luzJanela([pouso[0] + dx, 0.01, pouso[2] + dz], j);
  let perto = 0;
  for (let dx = -0.2; dx <= 0.2; dx += 0.05) for (let dz = -0.2; dz <= 0.2; dz += 0.05) perto = Math.max(perto, luzEm(dx, dz));
  assert.ok(perto > 0.5, `luar perto do pouso: ${perto}`);
  assert.equal(luzEm(1, 0) + luzEm(-1, 0), 0);
  // a luz fica dentro da sala, acima do chão e diante da estante
  assert.ok(Math.abs(luz[0]) < C.sala.largura / 2);
  assert.ok(luz[1] > 0 && luz[1] < C.sala.altura);
  assert.ok(luz[2] > C.sala.fundo + C.estante.profundidade && luz[2] < C.sala.frente);
});

test('rebote: com um luar mais baixo, o feixe para na frente da estante', () => {
  const C = structuredClone(CONFIG);
  C.luzes.luar.direcao = [-1.0, 0.2, 0.9]; // quase horizontal, vindo da frente
  const jj = parametrosJanela(C);
  const { pouso } = pontoDoRebote(jj, C);
  assert.ok(Math.abs(pouso[2] - (C.sala.fundo + C.estante.profundidade)) < 1e-9);
  assert.ok(pouso[1] > 0);
});
