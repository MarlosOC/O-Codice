// A sala dentro do app (aba Scriptorium): o que dá para testar sem o QtWebEngine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noApp, resumoDosQuadros, enviar, conectarPonte } from '../src/app.js';

test('fora do app (sem ?app) a ponte não existe e enviar não faz nada', async () => {
  assert.equal(noApp, false);
  assert.equal(await conectarPonte(), null);
  assert.doesNotThrow(() => enviar('avisarPronta', { a: 1 }));
});

test('resumo dos quadros: fps, mediana, p95 e pior', () => {
  const r = resumoDosQuadros([16, 17, 16, 17, 16, 17, 16, 17, 16, 50]);
  assert.equal(r.quadros, 10);
  assert.ok(Math.abs(r.fps - 1000 / 19.8) < 1e-9);
  assert.equal(r.medianaMs, 17);
  assert.equal(r.p95Ms, 50);
  assert.equal(r.piorMs, 50);
  assert.deepEqual(resumoDosQuadros([]), { quadros: 0, fps: 0, medianaMs: 0, p95Ms: 0, piorMs: 0 });
});
