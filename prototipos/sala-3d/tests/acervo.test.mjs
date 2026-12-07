// Testes da lógica do acervo: node --test (ou npm test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { volumesDaEra, arrumar, romano, ORDENS_ERAS, ORDENS_TEMAS, TEMAS, CAPITULOS_POR_VOLUME, reordenarTemas } from '../src/acervo.js';

const entrada = (category, n, dia = n) => ({
  id: `${category}-${n}`,
  category,
  name: `${category} ${n}`,
  createdAt: `2026-01-01T00:00:${String(dia % 60).padStart(2, '0')}.${String(n).padStart(6, '0')}`,
});

test('romanos', () => {
  assert.equal(romano(1), 'I');
  assert.equal(romano(4), 'IV');
  assert.equal(romano(9), 'IX');
  assert.equal(romano(12), 'XII');
  assert.equal(romano(40), 'XL');
});

test('um volume por tema enquanto não passa de 200 capítulos', () => {
  const era = { numero: 1, nome: 'I', entradas: [entrada('local', 1), entrada('personagem', 2), entrada('local', 3)] };
  const v = volumesDaEra(era);
  assert.deepEqual(v.map((x) => x.id), ['1-local-1', '1-personagem-1']);
  assert.equal(v[0].capitulos.length, 2);
});

test('a entrada 201 abre o volume seguinte', () => {
  const entradas = Array.from({ length: 401 }, (_, i) => entrada('evento', i + 1));
  const v = volumesDaEra({ numero: 3, nome: 'III', entradas });
  assert.deepEqual(v.map((x) => x.capitulos.length), [200, 200, 1]);
  assert.deepEqual(v.map((x) => x.numero), [1, 2, 3]);
  assert.equal(v[1].capitulos[0].numero, 201);
  assert.equal(v[0].cheio, true);
  assert.equal(v[2].cheio, false);
  assert.equal(CAPITULOS_POR_VOLUME, 200);
});

test('capítulos em ordem de criação, não na ordem do arquivo', () => {
  const entradas = [entrada('item', 3), entrada('item', 1), entrada('item', 2)];
  const [v] = volumesDaEra({ numero: 1, nome: 'I', entradas });
  assert.deepEqual(v.capitulos.map((c) => c.id), ['item-1', 'item-2', 'item-3']);
});

test('volumes agrupados por tema, na ordem de TEMAS (por tamanho)', () => {
  const entradas = [entrada('item', 1), entrada('lore', 2), entrada('personagem', 3), entrada('lore', 4), entrada('local', 5)];
  const temas = volumesDaEra({ numero: 1, nome: 'I', entradas }).map((v) => v.tema);
  assert.deepEqual(temas, ['local', 'lore', 'personagem', 'item']);
  assert.deepEqual(TEMAS.map((t) => t.chave), ['local', 'lore', 'faccao', 'personagem', 'jogador', 'evento', 'item']);
});

test('a ordem dos temas é configurável e mantém o agrupamento', () => {
  const entradas = [entrada('item', 1), entrada('lore', 2), entrada('personagem', 3), entrada('lore', 4), entrada('local', 5), entrada('evento', 6)];
  const era = { numero: 1, nome: 'I', entradas };
  const temas = (ordem) => volumesDaEra(era, { ordemTemas: ORDENS_TEMAS[ordem] }).map((v) => v.tema);
  assert.deepEqual(temas('alternado'), ['lore', 'personagem', 'local', 'evento', 'item']);
  assert.deepEqual(temas('vale'), ['lore', 'personagem', 'evento', 'item', 'local']);
  // tema que falte na lista vai para o fim, sem sumir
  const v = volumesDaEra(era, { ordemTemas: ['item', 'lore'] }).map((x) => x.tema);
  assert.deepEqual(v, ['item', 'lore', 'local', 'personagem', 'evento']);
  for (const [nome, ordem] of Object.entries(ORDENS_TEMAS)) {
    assert.deepEqual([...ordem].sort(), TEMAS.map((t) => t.chave).sort(), nome);
  }
});

test('arrumação à mão: reordena grupos pela posição de soltura', () => {
  const ordem = ['lore', 'personagem', 'local', 'evento'];
  const centros = { lore: 0.1, personagem: 0.3, local: 0.5, evento: 0.7 };
  assert.deepEqual(reordenarTemas(ordem, centros, 'evento', 0.0), ['evento', 'lore', 'personagem', 'local']);
  assert.deepEqual(reordenarTemas(ordem, centros, 'lore', 0.55), ['personagem', 'local', 'lore', 'evento']);
  assert.deepEqual(reordenarTemas(ordem, centros, 'local', 0.5), ordem); // soltou no lugar
  // temas sem grupo nesta era continuam na lista, no fim
  assert.deepEqual(reordenarTemas([...ordem, 'item'], centros, 'lore', 0.9), ['personagem', 'local', 'evento', 'lore', 'item']);
});

test('arrumação à mão vale só para a sua era', () => {
  const metades = ['esquerda', 'direita'].map((lado, i) => ({ nivel: 0, lado, x0: i, x1: i + 0.9, yPiso: 0, zFrente: 0 }));
  const eras = [1, 2].map((numero) => ({ numero, nome: String(numero), entradas: [entrada('lore', 1), entrada('item', 2)] }));
  const { livros } = arrumar(eras, metades, ['1E', '1D'], { ordemTemas: ['lore', 'item'], ordemTemasPorEra: { 2: ['item', 'lore'] } });
  assert.deepEqual(livros.filter((l) => l.volume.era === 1).map((l) => l.volume.tema), ['lore', 'item']);
  assert.deepEqual(livros.filter((l) => l.volume.era === 2).map((l) => l.volume.tema), ['item', 'lore']);
});

test('tamanho fixo por tema, com as relações pedidas', () => {
  const t = Object.fromEntries(TEMAS.map((x) => [x.chave, x]));
  const medida = (x) => [x.altura, x.espessura, x.profundidade];
  // personagens, jogadores e facções: médios e iguais
  assert.deepEqual(medida(t.jogador), medida(t.personagem));
  assert.deepEqual(medida(t.faccao), medida(t.personagem));
  // locais: o mais alto e um pouco mais largo que os médios
  for (const x of TEMAS) if (x !== t.local) assert.ok(t.local.altura > x.altura, x.chave);
  assert.ok(t.local.profundidade > t.personagem.profundidade);
  // lore: um pouco maior que os médios e o mais grosso
  assert.ok(t.lore.altura > t.personagem.altura && t.lore.profundidade > t.personagem.profundidade);
  for (const x of TEMAS) if (x !== t.lore) assert.ok(t.lore.espessura > x.espessura, x.chave);
  // eventos e itens: iguais, os menores e mais finos
  assert.deepEqual(medida(t.evento), medida(t.item));
  for (const x of TEMAS) {
    if (x === t.evento || x === t.item) continue;
    assert.ok(t.evento.altura < x.altura && t.evento.espessura < x.espessura, x.chave);
  }
});

test('categoria desconhecida vira personagem (como no app)', () => {
  const [v] = volumesDaEra({ numero: 1, nome: 'I', entradas: [{ id: 'x', category: 'dragao', name: 'X' }] });
  assert.equal(v.tema, 'personagem');
});

test('arrumar: cada era na sua metade, em ordem, sem sobreposição', () => {
  const metades = [];
  for (let nivel = 0; nivel < 6; nivel++) for (const lado of ['esquerda', 'direita']) {
    metades.push({ nivel, lado, x0: lado === 'esquerda' ? -1.8 : 0.1, x1: lado === 'esquerda' ? -0.1 : 1.8, yPiso: 2 - nivel * 0.4, zFrente: 0 });
  }
  const eras = [
    { numero: 1, nome: 'I', entradas: [entrada('local', 1), entrada('lore', 2)] },
    { numero: 2, nome: 'II', entradas: Array.from({ length: 450 }, (_, i) => entrada('personagem', i)) },
  ];
  const { livros, avisos } = arrumar(eras, metades, ORDENS_ERAS['linha-a-linha']);
  assert.deepEqual(avisos, []);
  assert.deepEqual(livros.filter((l) => l.volume.era === 1).map((l) => l.metade), ['1E', '1E']);
  assert.ok(livros.filter((l) => l.volume.era === 2).every((l) => l.metade === '1D'));
  // da esquerda para a direita, sem encostar
  const e2 = livros.filter((l) => l.volume.era === 2);
  for (let i = 1; i < e2.length; i++) {
    assert.ok(e2[i].x - e2[i].tema.espessura / 2 >= e2[i - 1].x + e2[i - 1].tema.espessura / 2);
  }
  // apoiados no piso da prateleira
  for (const l of livros) assert.ok(Math.abs(l.y - l.tema.altura / 2 - metades.find((m) => `${m.nivel + 1}${m.lado[0].toUpperCase()}` === l.metade).yPiso) < 1e-9);
});

test('arrumar: avisa quando os volumes não cabem na metade', () => {
  const metades = [{ nivel: 0, lado: 'esquerda', x0: 0, x1: 0.2, yPiso: 0, zFrente: 0 }];
  const eras = [{ numero: 1, nome: 'I', entradas: TEMAS.map((t, i) => entrada(t.chave, i)) }];
  const { livros, avisos } = arrumar(eras, metades, ['1E']);
  assert.ok(livros.length < TEMAS.length);
  assert.equal(avisos.length, 1);
});

test('as ordens de eras usam as 12 metades, cada uma uma vez', () => {
  for (const [nome, ordem] of Object.entries(ORDENS_ERAS)) {
    assert.equal(new Set(ordem).size, 12, nome);
  }
});

test('o capítulo leva o resumo e os textos da crônica (log)', () => {
  const e = { ...entrada('local', 1), summary: 'Resumo.', log: [{ session: '1', text: 'Primeiro.' }, { session: '2', text: '' }, { session: '3', text: 'Segundo.' }] };
  const [v] = volumesDaEra({ numero: 1, nome: 'I', entradas: [e, entrada('local', 2)] });
  assert.equal(v.capitulos[0].resumo, 'Resumo.');
  assert.deepEqual(v.capitulos[0].cronica, ['Primeiro.', 'Segundo.']);
  // JSON antigo, sem log nem summary: abre sem erro
  assert.deepEqual(v.capitulos[1].cronica, []);
  assert.equal(v.capitulos[1].resumo, '');
});
