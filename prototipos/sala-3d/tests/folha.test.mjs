// Forma das páginas do livro aberto: node --test (ou npm test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { perfil, folha, alturaSuperficie, FOLHA_PADRAO } from '../src/folha.js';

const L = 0.18; // largura da página (m)

test('perfil: sai do vinco, sobe até a espessura da pilha e chega à borda', () => {
  for (const e of [0, 0.004, 0.03]) {
    const p = perfil(e, L);
    assert.equal(p.q[0], 0);
    assert.ok(Math.abs(p.h[0]) < 1e-9);
    const maior = Math.max(...p.h);
    assert.ok(maior >= e && maior <= e + FOLHA_PADRAO.arco + 1e-9, `e=${e}: topo ${maior}`);
    // na borda da frente, a altura é a da pilha (o arco já desceu)
    assert.ok(Math.abs(p.h.at(-1) - e) < 0.0015, `e=${e}: borda ${p.h.at(-1)}`);
    // a folha não passa da largura (a curva gasta um pouco do comprimento)
    assert.ok(p.q.at(-1) <= L && p.q.at(-1) > L * 0.9);
  }
});

test('perfil: pilha grossa sobe mais devagar a partir do vinco (curva mais larga)', () => {
  const fina = alturaSuperficie(0.01, 0.002, L);
  const grossa = alturaSuperficie(0.01, 0.03, L);
  assert.ok(grossa / 0.03 < fina / 0.002 + 1e-9);
});

test('perfil: saindo do vinco no alto da pilha, a folha fica plana', () => {
  const o = { ...FOLHA_PADRAO, arco: 0.0006, vinco: 0.85, curvaMinima: 0.008, curvaPorEspessura: 0.25 };
  const e = 0.03;
  const p = perfil(e, L, o);
  assert.ok(Math.abs(p.h[0] - 0.85 * e) < 1e-9);
  // passada a curva curta do vinco, a altura fica a da pilha (± o arco)
  const longe = [...p.h].filter((_, i) => p.q[i] > 0.02);
  for (const h of longe) assert.ok(Math.abs(h - e) <= o.arco + 1e-6, `h=${h}`);
  // fechado (abertura 0): plana na altura da pilha, como sem o vinco
  assert.ok(Math.abs(alturaSuperficie(0, e, L, o, 0) - e) < 1e-12);
});

test('perfil: passos de comprimento iguais', () => {
  const p = perfil(0.02, L);
  const n = p.ang.length;
  for (let i = 0; i < n; i++) {
    const d = Math.hypot(p.q[i + 1] - p.q[i], p.h[i + 1] - p.h[i]);
    assert.ok(Math.abs(d - L / n) < 1e-4, `trecho ${i}: ${d}`);
  }
});

test('folha: em t = 0 está na pilha da direita; em t = 1, na da esquerda (espelhada)', () => {
  const dir = perfil(0.02, L);
  const esq = perfil(0.005, L);
  const f0 = folha(0, dir, esq);
  const f1 = folha(1, dir, esq);
  for (let i = 0; i <= dir.ang.length; i++) {
    assert.ok(Math.abs(f0.q[i] - dir.q[i]) < 1e-3 && Math.abs(f0.h[i] - dir.h[i]) < 1e-3, `t=0, ponto ${i}`);
    assert.ok(Math.abs(f1.q[i] + esq.q[i]) < 1e-3 && Math.abs(f1.h[i] - esq.h[i]) < 1e-3, `t=1, ponto ${i}`);
  }
});

test('folha: mantém a largura, não entra na mesa e a borda passa da direita para a esquerda', () => {
  const dir = perfil(0.02, L);
  const esq = perfil(0.003, L);
  let anterior = Infinity;
  for (let k = 0; k <= 40; k++) {
    const t = k / 40;
    const f = folha(t, dir, esq);
    let comp = 0;
    for (let i = 0; i < dir.ang.length; i++) comp += Math.hypot(f.q[i + 1] - f.q[i], f.h[i + 1] - f.h[i]);
    assert.ok(Math.abs(comp - L) < 1e-6, `t=${t}: largura ${comp}`);
    for (const h of f.h) assert.ok(h > -1e-3, `t=${t}: abaixo da base (${h})`);
    const borda = f.q.at(-1);
    assert.ok(borda <= anterior + 1e-3, `t=${t}: a borda voltou`);
    anterior = borda;
  }
  // no meio da virada a folha está de pé (a borda bem acima das pilhas)
  const meio = folha(0.5, dir, esq);
  assert.ok(meio.h.at(-1) > L * 0.7);
});

test('folha: no começo a borda da frente sobe antes do resto (enrola)', () => {
  const dir = perfil(0.01, L);
  const f = folha(0.15, dir, dir);
  const k = dir.ang.length;
  const angMeio = Math.atan2(f.h[k / 2 + 1] - f.h[k / 2], f.q[k / 2 + 1] - f.q[k / 2]);
  const angBorda = Math.atan2(f.h[k] - f.h[k - 1], f.q[k] - f.q[k - 1]);
  assert.ok(angBorda > angMeio + 0.1);
});

test('perfil fechado (abertura 0): a pilha é plana na sua espessura', () => {
  const p = perfil(0.03, L, FOLHA_PADRAO, 24, 0);
  for (const h of p.h) assert.ok(Math.abs(h - 0.03) < 1e-9);
  // meio aberto: no vinco, a meio caminho
  assert.ok(Math.abs(alturaSuperficie(0, 0.03, L, FOLHA_PADRAO, 0.5) - 0.015) < 1e-9);
});
