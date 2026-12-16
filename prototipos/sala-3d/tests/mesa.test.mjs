// A arrumação da mesa (CONFIG.mesa.objetos): o que fica sobre o mapa e o que fica fora dele.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { paraLocalDoMapa, dentroDoMapa } from '../src/apoios.js';

const { mapa, objetos: O } = CONFIG.mesa;
const GIRO = 0.06; // o do mapa, em mesa.js
const noMapa = ([dx, dz]) => paraLocalDoMapa(dx - O.mapa[0], dz - O.mapa[1], GIRO);
const distancia = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('tokens: 3 peões, 2 bandeiras e 2 pedras, todos sobre o mapa, longe da borda que se ergue', () => {
  const conta = {};
  for (const t of O.tokens) {
    conta[t.tipo] = (conta[t.tipo] || 0) + 1;
    const [x, y] = noMapa(t.em);
    assert.ok(dentroDoMapa(x, y, mapa.largura - 0.12, mapa.comprimento - 0.12), `${t.tipo} em ${t.em}`);
  }
  assert.deepEqual(conta, { peao: 3, bandeira: 2, pedraRuna: 2 });
});

test('tokens: nenhum encosta em outro nem na adaga', () => {
  const pontos = [...O.tokens.map((t) => t.em), O.adaga.em];
  pontos.forEach((a, i) => pontos.slice(i + 1).forEach((b) => assert.ok(distancia(a, b) > 0.09, `${a} e ${b}`)));
});

test('peões: as sombras à luz da vela não se emendam (nenhum na fila de outro)', () => {
  const peoes = O.tokens.filter((t) => t.tipo === 'peao').map((t) => Math.atan2(t.em[0] - O.castical[0], t.em[1] - O.castical[1]));
  peoes.forEach((a, i) => peoes.slice(i + 1).forEach((b) => assert.ok(Math.abs(a - b) > 0.1, `${a} e ${b}`)));
});

test('a adaga está cravada no mapa; o livro do Acervo, o pergaminho e o castiçal ficam fora dele', () => {
  assert.ok(dentroDoMapa(...noMapa(O.adaga.em), mapa.largura, mapa.comprimento));
  // cantos da peça (meio comprimento em x, meia largura em z), girados
  const cantos = ({ em, giro }, mx, mz) => {
    const g = (giro * Math.PI) / 180;
    return [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1], [1, 0], [-1, 0]].map(([sx, sz]) => {
      const [x, z] = [sx * mx, sz * mz];
      return [em[0] + x * Math.cos(g) + z * Math.sin(g), em[1] - x * Math.sin(g) + z * Math.cos(g)];
    });
  };
  for (const [nome, pontos] of [['livro', cantos(O.livroAcervo, 0.19, 0.151)], ['pergaminho', cantos(O.rolo, 0.046, 0.16)], ['castiçal', cantos({ em: O.castical, giro: 0 }, 0.07, 0.07)]]) {
    for (const p of pontos) assert.ok(!dentroDoMapa(...noMapa(p), mapa.largura, mapa.comprimento), `${nome}: ${p}`);
  }
});
