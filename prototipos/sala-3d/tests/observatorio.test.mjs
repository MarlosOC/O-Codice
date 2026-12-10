import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import {
  anguloDoVao, raioDoVertice, pilares, larguraDaFace, unitario, angulosDe, pontoDaCupula,
  parametrosAbertura, margemDaAbertura, naBorda, raioDaBorda, centroDaAbertura, direcaoDoLuar,
  luzDoLuar, lajeEm, lajesDoAnel,
} from '../src/obs-forma.js';
import { RUNAS, transliterar, larguraDe, SEPARADOR } from '../src/runas.js';

const O = CONFIG.observatorio;
const perto = (a, b, tol = 1e-6) => Math.abs(a - b) < tol;

test('vãos: a entrada às costas da vista inicial (+z) e a escadaria ao fundo (-z)', () => {
  assert.equal(O.tipos.length, O.vaos);
  assert.equal(O.tipos[0], 'entrada');
  const kEscada = O.tipos.indexOf('escada');
  const a = anguloDoVao(kEscada, O);
  assert.ok(perto(Math.cos(a), -1)); // -z
  // a câmera inicial fica entre o centro e a entrada
  assert.ok(O.camera.posicao[2] > 0 && O.camera.posicao[2] < O.apotema);
  // as sacadas ficam nos lados (±x)
  for (const k of O.sacadas) assert.ok(Math.abs(Math.sin(anguloDoVao(k, O))) > 0.99);
});

test('pilares nos vértices do polígono, um pouco para dentro', () => {
  const ps = pilares(O);
  assert.equal(ps.length, O.vaos);
  const rv = raioDoVertice(O);
  for (const p of ps) assert.ok(perto(Math.hypot(p.pos[0], p.pos[2]), rv - O.pilar.recuo));
  // a largura de uma face bate com a distância entre dois vértices
  const v = (k) => [Math.sin(((k + 0.5) * 2 * Math.PI) / O.vaos) * rv, Math.cos(((k + 0.5) * 2 * Math.PI) / O.vaos) * rv];
  const [a, b] = [v(0), v(1)];
  assert.ok(perto(Math.hypot(a[0] - b[0], a[1] - b[1]), larguraDaFace(O), 1e-9));
  // cabe a abertura do térreo entre dois pilares
  assert.ok(O.terreo.largura + 2 * O.terreo.moldura < larguraDaFace(O) - 2 * O.pilar.raio);
});

test('cúpula: da base das paredes ao topo, apoiada nos vértices', () => {
  const base = pontoDaCupula(unitario(0.3, 0), O);
  assert.ok(perto(base[1], O.alturaParede));
  assert.ok(perto(Math.hypot(base[0], base[2]), raioDoVertice(O)));
  const topo = pontoDaCupula(unitario(0, Math.PI / 2), O);
  assert.ok(perto(topo[1], O.alturaParede + O.cupula.altura));
  const { theta, e } = angulosDe(unitario(2.1, 0.7));
  assert.ok(perto(theta, 2.1) && perto(e, 0.7));
});

test('abertura rompida: o centro é céu, o topo e a base são pedra, a borda é o limite', () => {
  const a = parametrosAbertura(O);
  assert.ok(margemDaAbertura(a.c, a) > 0);
  assert.ok(margemDaAbertura(unitario(0, Math.PI / 2 - 0.01), a) < 0, 'o fecho da cúpula continua inteiro');
  assert.ok(margemDaAbertura(unitario(0, 0.05), a) < 0, 'a base da cúpula continua inteira');
  for (let i = 0; i < 24; i++) {
    const phi = (i / 24) * Math.PI * 2;
    assert.ok(Math.abs(margemDaAbertura(naBorda(phi, a), a)) < 1e-6);
    assert.ok(margemDaAbertura(naBorda(phi, a, raioDaBorda(phi, a) * 0.9), a) > 0);
    assert.ok(margemDaAbertura(naBorda(phi, a, raioDaBorda(phi, a) * 1.1), a) < 0);
  }
  // a borda é irregular, mas nunca fecha nem engole metade da cúpula
  const raios = Array.from({ length: 90 }, (_, i) => raioDaBorda((i / 90) * Math.PI * 2, a));
  assert.ok(Math.min(...raios) > a.raio * 0.5 && Math.max(...raios) < a.raio * 1.5);
  assert.ok(Math.max(...raios) - Math.min(...raios) > a.raio * 0.2);
});

test('luar: entra pela abertura e chega ao ponto de pouso; sob a cúpula inteira, sombra', () => {
  const [x, z] = O.luzes.luar.pousoNoPiso;
  assert.equal(luzDoLuar([x, 0.01, z], O), 1);
  const L = direcaoDoLuar(O);
  assert.ok(L[1] > 0.5, 'o luar vem do alto');
  // o centro da abertura está no caminho
  const c = centroDaAbertura(O);
  const t = c[1] / L[1];
  assert.ok(Math.hypot(x + L[0] * t - c[0], z + L[2] * t - c[2]) < 1e-6);
  // longe do pouso, do outro lado da sala: sombra
  assert.equal(luzDoLuar([-x * 2, 0.01, -z * 2], O), 0);
  // fora da sala: nada
  assert.equal(luzDoLuar([20, 1, 0], O), 0);
  // a borda suave fica entre 0 e 1
  const v = luzDoLuar([x, 0.01, z], O, 0.05);
  assert.ok(v > 0 && v <= 1);
});

test('lajes do piso: pedra central, anéis com juntas desencontradas', () => {
  const P = O.piso;
  assert.equal(lajeEm(0.1, 0.1, P).anel, 0);
  const l = lajeEm(0, 2.0, P);
  assert.equal(l.anel, Math.floor(2.0 / P.anel));
  // em cima de uma junta radial entre anéis
  assert.ok(lajeEm(0, P.anel * 3, P).junta < 1e-9);
  // lajes de tamanho parecido em todos os anéis
  for (let i = 1; i < 10; i++) {
    const comp = (2 * Math.PI * (i + 0.5) * P.anel) / lajesDoAnel(i, P);
    assert.ok(i < 2 || (comp > P.laje * 0.7 && comp < P.laje * 1.4), `anel ${i}: ${comp}`);
  }
  // juntas radiais desencontradas: a primeira junta de cada anel cai num ângulo diferente
  const primeiras = new Set([1, 2, 3, 4].map((i) => lajeEm(0, (i + 0.5) * P.anel, P).laje));
  assert.ok(primeiras.size > 1);
});

test('runas: as 24 do futhark antigo, traços dentro da caixa', () => {
  assert.equal(Object.keys(RUNAS).length, 24);
  for (const [k, linhas] of Object.entries(RUNAS)) {
    for (const l of linhas) {
      assert.ok(l.length >= 2, k);
      for (const [x, y] of l) assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1, k);
    }
    assert.ok(larguraDe(k) > 0.4 && larguraDe(k) <= 0.95, k);
  }
});

test('transliteração do português: acentos, ç, qu, c antes de e/i, x, espaços', () => {
  assert.deepEqual(transliterar('Teia'), ['t', 'e', 'i', 'a']);
  assert.deepEqual(transliterar('ação'), ['a', 's', 'a', 'o']);
  assert.deepEqual(transliterar('que'), ['k', 'e']);
  assert.deepEqual(transliterar('céu'), ['s', 'e', 'u']);
  assert.deepEqual(transliterar('casa'), ['k', 'a', 's', 'a']);
  assert.deepEqual(transliterar('fixo'), ['f', 'i', 'k', 's', 'o']);
  assert.deepEqual(transliterar('chave'), ['k', 'a', 'w', 'e']);
  assert.deepEqual(transliterar('  o  fio, '), ['o', SEPARADOR, 'f', 'i', 'o']);
  for (const a of O.aneis) {
    const r = transliterar(a.frase);
    assert.ok(r.length > 10);
    for (const s of r) assert.ok(s === SEPARADOR || RUNAS[s], s);
  }
});
