import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizar, distancia, pontuar, criarIndice, buscar } from '../src/busca.js';

const indice = criarIndice([
  { id: 1, textos: ['Águas Profundas', 'Waterdeep'] },
  { id: 2, textos: ['Phandalin'] },
  { id: 3, textos: ['Piergeiron Paladinson'] },
  { id: 4, textos: ['Toblen Stonehill'] },
  { id: 5, textos: ['Colar de Abbathor'] },
  { id: 6, textos: ['Morte de Adabra'] },
  { id: 7, textos: ['Halt'] },
]);
const ids = (consulta) => buscar(indice, consulta).map((r) => r.item.id);

test('normaliza acentos, maiúsculas e pontuação', () => {
  assert.equal(normalizar('  Águas  Profundas! '), 'aguas profundas');
  assert.equal(normalizar('FACÇÕES'), 'faccoes');
});

test('distância com transposição', () => {
  assert.equal(distancia('phandalin', 'phandalin'), 0);
  assert.equal(distancia('pahndalin', 'phandalin'), 1);
  assert.equal(distancia('fandalin', 'phandalin'), 2);
  assert.ok(distancia('abc', 'xyzxyz', 1) > 1);
});

test('acha sem acento e com maiúsculas trocadas', () => {
  assert.equal(ids('aguas')[0], 1);
  assert.equal(ids('ÁGUAS PROF')[0], 1);
});

test('acha enquanto se digita (prefixo)', () => {
  assert.equal(ids('phan')[0], 2);
  assert.equal(ids('pier')[0], 3);
});

test('tolera pequenos erros de digitação', () => {
  assert.equal(ids('pahndalin')[0], 2); // letras trocadas
  assert.equal(ids('phandalim')[0], 2); // letra errada
  assert.equal(ids('stonehil')[0], 4); // letra faltando
  assert.equal(ids('abatthor')[0], 5);
});

test('acha por apelido', () => {
  assert.equal(ids('waterdeep')[0], 1);
});

test('termos curtos não aceitam erro (evita ruído)', () => {
  assert.deepEqual(ids('hxl'), []);
  assert.equal(ids('halt')[0], 7);
});

test('todos os termos precisam casar', () => {
  assert.deepEqual(ids('morte stonehill'), []);
  assert.equal(ids('morte adabra')[0], 6);
});

test('exato vem antes de aproximado', () => {
  assert.ok(pontuar('halt', 'halt') > pontuar('halt', 'halteres'));
});

test('consulta vazia não devolve nada', () => {
  assert.deepEqual(ids('   '), []);
});
