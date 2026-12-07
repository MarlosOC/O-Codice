import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geometriaLivro, faixasLombada, medidasLivro, MEDIDAS, PARTE, LOMBADA } from '../src/livro-geometria.js';
import { TEMAS, TEMA } from '../src/acervo.js';

const partes = (g) => {
  const P = g.attributes.position, N = g.attributes.normal, A = g.attributes.aParte;
  return Array.from({ length: P.count }, (_, i) => ({
    p: [P.getX(i), P.getY(i), P.getZ(i)],
    n: [N.getX(i), N.getY(i), N.getZ(i)],
    parte: A.getX(i),
    uv: [g.attributes.uv.getX(i), g.attributes.uv.getY(i)],
    relevo: g.attributes.aRelevo.getX(i),
  }));
};

test('lombada: margens, nervuras e painéis somam a altura toda, na ordem pedida', () => {
  const f = faixasLombada();
  assert.equal(f.nervuras.length, 5);
  assert.ok(Math.abs(f.pe - LOMBADA.margem) < 1e-9, 'a margem do pé é igual à da cabeça');
  assert.deepEqual(f.paineis.map((p) => p.tipo), ['ornamento', 'era', 'titulo', 'ornamento', 'volume', 'ornamento']);
  for (let i = 1; i < f.paineis.length; i++) {
    // cada nervura fica entre dois painéis
    assert.ok(f.paineis[i].v1 < f.paineis[i - 1].v0);
    assert.ok(f.nervuras[i - 1] < f.paineis[i - 1].v0 && f.nervuras[i - 1] > f.paineis[i].v1);
  }
});

test('geometria: cabe na caixa do tema (a nervura pode passar só a sua altura)', () => {
  for (const t of TEMAS) {
    const g = geometriaLivro(t);
    const b = g.boundingBox;
    const e = 1e-6;
    assert.ok(b.min.x >= -t.espessura / 2 - e && b.max.x <= t.espessura / 2 + e, t.chave);
    assert.ok(b.min.y >= -t.altura / 2 - e && b.max.y <= t.altura / 2 + e, t.chave);
    assert.ok(b.min.z >= -t.profundidade / 2 - e, t.chave);
    assert.ok(b.max.z <= t.profundidade / 2 + MEDIDAS.nervura + e, t.chave);
    assert.ok(b.max.z > t.profundidade / 2 - 1e-4, 'a lombada chega à frente');
    assert.equal(g.groups.length, 2);
  }
});

test('geometria: lombada para a sala, nervuras em relevo, cabeceira para cima', () => {
  const t = TEMA.personagem;
  const vs = partes(geometriaLivro(t));
  const meio = vs.filter((v) => v.parte === PARTE.lombada && Math.abs(v.uv[0] - 0.5) < 1e-6);
  assert.ok(meio.length > 10);
  for (const v of meio) assert.ok(v.n[2] > 0.6, `normal da lombada ${v.n}`);
  // o alto da nervura fica mais para fora que o painel
  const alto = meio.filter((v) => v.relevo > 0.99);
  const liso = meio.filter((v) => v.relevo === 0);
  assert.ok(alto.length >= 5 && liso.length > 0);
  assert.ok(Math.min(...alto.map((v) => v.p[2])) > Math.max(...liso.map((v) => v.p[2])) + MEDIDAS.nervura * 0.9);
  const tampa = vs.filter((v) => v.parte === PARTE.cabeceira && v.p[1] > 0);
  assert.ok(tampa.length > 0 && tampa.every((v) => v.n[1] === 1));
});

test('geometria: capas por fora, páginas entre elas e recuadas', () => {
  const t = TEMA.lore;
  const m = medidasLivro(t);
  const vs = partes(geometriaLivro(t));
  const frente = vs.filter((v) => v.parte === PARTE.capaFrente);
  const tras = vs.filter((v) => v.parte === PARTE.capaTras);
  assert.ok(frente.length && tras.length);
  assert.ok(frente.every((v) => v.n[0] > 0.9 && v.p[0] > 0));
  assert.ok(tras.every((v) => v.n[0] < -0.9 && v.p[0] < 0));
  // decoração da capa: u e v em 0..1
  for (const v of [...frente, ...tras]) for (const c of v.uv) assert.ok(c >= -1e-6 && c <= 1 + 1e-6);
  const pags = vs.filter((v) => v.parte === PARTE.paginas);
  for (const v of pags) {
    assert.ok(Math.abs(v.p[0]) < t.espessura / 2 - MEDIDAS.tabua, 'entre as capas');
    assert.ok(Math.abs(v.p[1]) < t.altura / 2 - MEDIDAS.sobra + 1e-9, 'a capa passa das páginas');
  }
  // a borda da frente não é reta: os maços de folhas recuam por quantidades diferentes
  const frenteDasPaginas = pags.filter((v) => v.n[2] < -0.9).map((v) => v.p[2] - m.paginas.z0);
  assert.ok(Math.min(...frenteDasPaginas) > 0);
  assert.ok(Math.max(...frenteDasPaginas) - Math.min(...frenteDasPaginas) > 0.0005);
});

test('geometria: sempre a mesma para o mesmo tema', () => {
  const a = geometriaLivro(TEMA.item).attributes.position.array;
  const b = geometriaLivro(TEMA.item).attributes.position.array;
  assert.deepEqual(Array.from(a), Array.from(b));
});
