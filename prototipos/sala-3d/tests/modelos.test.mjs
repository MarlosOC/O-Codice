import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizarDefinicao, modelosDaUrl } from '../src/modelos.js';

test('definição de modelo: texto simples vira objeto com padrões', () => {
  assert.deepEqual(normalizarDefinicao('modelos/bau.glb'), {
    arquivo: 'modelos/bau.glb',
    escala: [1, 1, 1],
    rotacaoGraus: [0, 0, 0],
    deslocamento: [0, 0, 0],
    apoio: null,
    chama: null,
    reflexo: 0,
    sombraDaVelaAte: null,
    distanciaDaVela: 0,
  });
});

test('definição de modelo: escala única vale para os três eixos; vazio = peça de código', () => {
  assert.deepEqual(normalizarDefinicao({ arquivo: 'x.glb', escala: 0.01 }).escala, [0.01, 0.01, 0.01]);
  assert.deepEqual(normalizarDefinicao({ arquivo: 'x.glb', escala: [1, 2, 3] }).escala, [1, 2, 3]);
  assert.equal(normalizarDefinicao(null), null);
  assert.equal(normalizarDefinicao({ escala: 2 }), null);
});

test('modelos pela URL: chave:caminho, repetível', () => {
  assert.deepEqual(modelosDaUrl('?modelo=bau:modelos/b.glb&modelo=cadeira:/tests/c.gltf&t=3'), {
    bau: 'modelos/b.glb',
    cadeira: '/tests/c.gltf',
  });
  assert.deepEqual(modelosDaUrl('?modelo=semdoispontos'), {});
});
