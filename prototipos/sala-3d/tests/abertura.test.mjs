// A tela de abertura: o arquivo do emblema e a linha do tempo da montagem.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { linhaDoTempo, lerCor } from '../src/abertura/desenho.js';
import { CONFIG } from '../src/config.js';
import { CATEGORIAS } from '../src/modelo.js';

const EMBLEMA = JSON.parse(readFileSync(new URL('../src/abertura/emblema.json', import.meta.url), 'utf8'));
const C = CONFIG.abertura;

test('o emblema: ids únicos, laços entre estrelas que existem, categorias conhecidas', () => {
  const ids = EMBLEMA.estrelas.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  const cats = new Set(CATEGORIAS.map((c) => c.chave));
  for (const e of EMBLEMA.estrelas) {
    assert.ok(cats.has(e.categoria), e.id);
    assert.ok(Math.hypot(e.x, e.y) <= 1.3, e.id); // dentro dos anéis
    assert.ok(e.tamanho > 0);
  }
  for (const [a, b] of EMBLEMA.lacos) {
    assert.ok(ids.includes(a) && ids.includes(b), `${a}-${b}`);
    assert.notEqual(a, b);
  }
  // todas as categorias aparecem
  assert.equal(new Set(EMBLEMA.estrelas.map((e) => e.categoria)).size, cats.size);
  // cada estrela tem ao menos um fio
  const ligadas = new Set(EMBLEMA.lacos.flat());
  for (const id of ids) assert.ok(ligadas.has(id), id);
});

test('linha do tempo: as estrelas surgem uma a uma, cada fio depois das duas pontas', () => {
  const L = linhaDoTempo(C, EMBLEMA);
  assert.equal(L.estrelas.length, EMBLEMA.estrelas.length);
  for (let i = 1; i < L.estrelas.length; i++) assert.ok(L.estrelas[i] > L.estrelas[i - 1]);
  assert.equal(L.estrelas[0], C.surgir.inicio);
  assert.equal(L.fios.length, EMBLEMA.lacos.length);
  for (const f of L.fios) {
    assert.ok(L.estrelas[f.de] <= L.estrelas[f.para]); // estende-se da que surgiu antes
    assert.ok(f.inicio > L.estrelas[f.para]);
  }
  // a montagem acaba antes do ouro, e o ouro antes do título e do emblema completo
  assert.ok(L.montado <= C.ouro.inicio, `montado em ${L.montado}`);
  assert.ok(C.ouro.inicio < C.titulo.inicio && C.titulo.inicio < C.completo);
  // de 3 a 5 s, com o desfazer, quando a sala fica pronta a tempo
  const total = C.completo + C.desfazer.duracao;
  assert.ok(total >= 3 && total <= 5.2, `total ${total}`);
});

test('linha do tempo com movimento reduzido: tudo junto e mais curto', () => {
  const R = { ...C, surgir: { ...C.surgir, ...C.reduzido.surgir } };
  const L = linhaDoTempo(R, EMBLEMA);
  assert.ok(L.estrelas.every((t) => t === C.reduzido.surgir.inicio));
  assert.ok(L.montado <= C.reduzido.ouro.inicio + C.reduzido.ouro.duracao);
  assert.ok(C.reduzido.completo + C.reduzido.desfazer < 3);
});

test('lerCor: hex curto, hex longo e rgb()', () => {
  assert.deepEqual(lerCor('#fff'), [255, 255, 255]);
  assert.deepEqual(lerCor(' #c97b84'), [201, 123, 132]);
  assert.deepEqual(lerCor('rgb(1, 2, 3)'), [1, 2, 3]);
});
