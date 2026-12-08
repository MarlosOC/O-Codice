// Escrita e correção no livro: node --test (ou npm test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  QUEBRA, palavras, juntar, comparar, segmentos, textoDoCapitulo, normalizarEdicao, corrigir, tokensComRasuras,
  marcarCursor, marcarSelecao, novaEntrada, momentoDepois, registrar, aplicarSalvo, assuntoDe, dataSessao,
} from '../src/escrita.js';
import { rabisco } from '../src/rasura.js';

const entrada = (extra = {}) => ({
  id: 'g1',
  category: 'personagem',
  name: 'Guthos',
  summary: 'Anão ferreiro de Pedravale.',
  log: [{ session: '01/01/2100', text: 'Chegou no inverno\ncom a espada quebrada.\n\nFicou até a primavera.' }],
  createdAt: '2100-01-01T15:00:00.000000',
  ...extra,
});
const vivas = (D) => D.filter((t) => !t.riscada).map((t) => t.t).join(' ');
const riscadas = (D) => D.filter((t) => t.riscada).map((t) => t.t);
const aMao = (D) => D.filter((t) => t.mao && !t.riscada).map((t) => t.t);

test('palavras: posições e quebra de parágrafo só entre palavras', () => {
  const p = palavras('  Onde o\nrio  \n\nse abre\n');
  assert.deepEqual(p.map((x) => x.t), ['Onde', 'o', QUEBRA, 'rio', QUEBRA, 'se', 'abre']);
  assert.deepEqual([p[0].ini, p[0].fim], [2, 6]);
  assert.equal(juntar(p), 'Onde o\n\nrio\n\nse abre');
});

test('comparar: iguais, removidas antes das novas num trecho trocado', () => {
  const ops = comparar('a b c d'.split(' '), 'a x y d'.split(' '));
  assert.deepEqual(ops.map((o) => o.tipo), ['igual', 'removida', 'removida', 'nova', 'nova', 'igual']);
  assert.deepEqual(comparar([], ['a']), [{ tipo: 'nova', b: 0 }]);
  assert.deepEqual(comparar(['a'], []), [{ tipo: 'removida', a: 0 }]);
  // só palavras que saem ou entram: o resto fica igual
  const o2 = comparar('o rio lento corre'.split(' '), 'o rio corre devagar'.split(' '));
  assert.deepEqual(o2.filter((o) => o.tipo !== 'igual').map((o) => o.tipo), ['removida', 'nova']);
});

test('texto do capítulo: resumo e crônica em parágrafos', () => {
  const e = entrada();
  assert.deepEqual(segmentos(e).map((s) => s.tipo), ['resumo', 'log']);
  assert.equal(textoDoCapitulo(e), 'Anão ferreiro de Pedravale.\n\nChegou no inverno com a espada quebrada.\n\nFicou até a primavera.');
  assert.equal(normalizarEdicao('  um  dois\n\n\ntrês \n quatro'), 'um dois\n\ntrês\n\nquatro');
});

test('corrigir: muda resumo e crônica, guarda o original e cada passo', () => {
  const e = entrada();
  const t0 = textoDoCapitulo(e);
  const e1 = corrigir(e, t0.replace('espada', 'lança do avô'), '2100-02-01T10:00:00.000Z');
  assert.equal(e1.summary, e.summary);
  assert.equal(e1.log[0].text, 'Chegou no inverno com a lança do avô quebrada.\n\nFicou até a primavera.');
  assert.equal(e1.log[0].session, '01/01/2100');
  assert.equal(e1.historico.length, 1);
  assert.equal(e1.historico[0].antes, t0);
  assert.equal(e1.updatedAt, '2100-02-01T10:00:00.000Z');
  // a entrada original não muda; sem mudança, nada é registrado
  assert.equal(e.historico, undefined);
  assert.equal(corrigir(e1, textoDoCapitulo(e1) + '\n', 'x'), e1);
  // segundo passo: o original continua no primeiro
  const e2 = corrigir(e1, textoDoCapitulo(e1).replace('Anão', 'Velho anão'), '2100-03-01T10:00:00.000Z');
  assert.equal(e2.summary, 'Velho anão ferreiro de Pedravale.');
  assert.equal(e2.historico.length, 2);
  assert.equal(e2.historico[0].antes, t0);
  assert.equal(textoDoCapitulo(e2), e2.historico[1].depois);
});

test('corrigir: a divisa entre resumo e crônica acompanha o texto', () => {
  const e = entrada({ log: [{ text: 'Primeiro registro.' }, { text: 'Segundo registro.' }] });
  // apagar a linha em branco entre o resumo e a crônica não junta as partes
  const e1 = corrigir(e, 'Anão ferreiro de Pedravale. Primeiro registro novo.\n\nSegundo registro.', 't');
  assert.equal(e1.summary, 'Anão ferreiro de Pedravale.');
  assert.equal(e1.log[0].text, 'Primeiro registro novo.');
  assert.equal(e1.log[1].text, 'Segundo registro.');
  // entrada sem texto nenhum: o texto vira um registro
  const vazia = corrigir({ id: 'v', summary: '', log: [] }, 'Algo novo.', '2100-01-02T00:00:00Z');
  assert.deepEqual(vazia.log, [{ session: '02/01/2100', text: 'Algo novo.' }]);
});

test('rasuras: removidas riscadas, novas à mão logo depois; correção à mão também se risca', () => {
  const e = entrada({ summary: '', log: [{ text: 'trazia a espada quebrada' }] });
  const e1 = corrigir(e, 'trazia a lança do avô quebrada', '1');
  let D = tokensComRasuras(e1);
  assert.deepEqual(D.map((t) => t.t), ['trazia', 'a', 'espada', 'lança', 'do', 'avô', 'quebrada']);
  assert.deepEqual(riscadas(D), ['espada']);
  assert.deepEqual(aMao(D), ['lança', 'do', 'avô']);
  assert.equal(vivas(D), 'trazia a lança do avô quebrada');
  const e2 = corrigir(e1, 'trazia a lança do tio quebrada', '2');
  D = tokensComRasuras(e2);
  assert.deepEqual(riscadas(D), ['espada', 'avô']);
  assert.deepEqual(D.map((t) => t.t), ['trazia', 'a', 'espada', 'lança', 'do', 'avô', 'tio', 'quebrada']);
  assert.equal(D.find((t) => t.t === 'avô').mao, true);
});

test('rasuras: a mesma forma ao reabrir (semente fixa) e diferente entre rasuras', () => {
  const e = corrigir(entrada({ summary: '', log: [{ text: 'um dois três' }] }), 'um três', '1');
  const s1 = tokensComRasuras(e).find((t) => t.riscada).semente;
  const s2 = tokensComRasuras(JSON.parse(JSON.stringify(e))).find((t) => t.riscada).semente;
  assert.equal(s1, s2);
  const e2 = corrigir(entrada({ summary: '', log: [{ text: 'um dois três quatro' }] }), 'um três', '1');
  const sementes = tokensComRasuras(e2).filter((t) => t.riscada).map((t) => t.semente);
  assert.equal(new Set(sementes).size, 2);
});

test('rasuras: o que se escreve antes de confirmar não deixa marca', () => {
  const e = entrada({ summary: '', log: [{ text: 'trazia a espada' }] });
  // escreveu e apagou: o pendente volta ao texto salvo, nada riscado nem à mão
  const D = tokensComRasuras(e, { pendente: 'trazia a espada' });
  assert.deepEqual(riscadas(D), []);
  assert.deepEqual(aMao(D), []);
  // pendente com mudança: a prévia mostra o que vai ficar, com a posição no texto escrito
  const P = tokensComRasuras(e, { pendente: 'trazia a lança' });
  assert.deepEqual(riscadas(P), ['espada']);
  assert.deepEqual(P.find((t) => t.t === 'lança').ini, 9);
  // histórico que não bate com o texto (mudado fora do livro): entra um passo implícito
  const fora = { ...corrigir(e, 'trazia a lança', '1'), log: [{ text: 'trazia a lança nova' }] };
  assert.deepEqual(aMao(tokensComRasuras(fora)), ['lança', 'nova']);
});

test('cursor: dentro da palavra, depois do espaço, parágrafo vazio', () => {
  const texto = 'Onde o rio';
  const D = palavras(texto).map((t) => ({ ...t, mao: false, riscada: false }));
  assert.equal(marcarCursor(D, texto, 2)[0].cursor, 2);
  assert.equal(marcarCursor(D, texto, 10)[2].cursor, 3);
  const t2 = 'Onde o rio ';
  const D2 = palavras(t2).map((t) => ({ ...t }));
  assert.equal(marcarCursor(D2, t2, 11)[2].cursorDepois, true);
  // Enter no fim: parágrafo novo, vazio, com o cursor
  const t3 = 'Onde o rio\n';
  const m3 = marcarCursor(palavras(t3), t3, 11);
  assert.deepEqual(m3.slice(-2).map((t) => [t.t, t.cursor]), [[QUEBRA, undefined], ['', 0]]);
  // texto vazio
  assert.deepEqual(marcarCursor([], '', 0).map((t) => t.vazia), [true]);
  // no começo do parágrafo seguinte
  const t4 = 'um\n\ndois';
  assert.equal(marcarCursor(palavras(t4), t4, 4).find((t) => t.t === 'dois').cursor, 0);
});

test('seleção: só as palavras vivas tocadas, em letras de cada uma', () => {
  const D = palavras('Chegou no inverno com a espada');
  const S = marcarSelecao(D, 9, 2); // de trás para a frente também vale
  assert.deepEqual(S.filter((t) => t.sel).map((t) => [t.t, t.sel]), [['Chegou', [2, 6]], ['no', [0, 2]]]);
  assert.equal(marcarSelecao(D, 4, 4), D); // sem seleção
  // palavra riscada não entra
  const R = marcarSelecao([{ t: 'velho', ini: 0, fim: 5, riscada: true }, { t: 'novo', ini: 0, fim: 4, mao: true }], 0, 4);
  assert.deepEqual(R.map((t) => t.sel), [undefined, [0, 4]]);
});

test('capítulo novo: entrada no formato do app, de assunto novo ou existente', () => {
  const n = novaEntrada({ id: 'n1', categoria: 'personagem', nome: ' Guthos ', texto: 'Voltou.\nTrouxe o tio.', assunto: 'g1', agora: '2100-05-04T10:00:00.000Z' });
  assert.equal(n.name, 'Guthos');
  assert.equal(n.assunto, 'g1');
  assert.deepEqual(n.log, [{ session: '04/05/2100', text: 'Voltou.\n\nTrouxe o tio.' }]);
  assert.equal(assuntoDe(n), 'g1');
  assert.equal(assuntoDe(entrada()), 'g1');
  assert.equal('assunto' in novaEntrada({ id: 'n2', categoria: 'local', nome: 'X', texto: '', agora: 'a' }), false);
  assert.equal(dataSessao('2026-12-08T01:00:00Z'), '08/12/2026');
  // sempre depois do último capítulo
  assert.equal(momentoDepois([entrada()], '2026-12-08T00:00:00.000Z'), '2100-01-01T15:00:01.000Z');
  assert.equal(momentoDepois([entrada()], '2200-01-01T00:00:00.000Z'), '2200-01-01T00:00:00.000Z');
});

test('salvo no navegador: novas no fim da era, corrigidas no lugar', () => {
  const eras = [{ numero: 1, entradas: [entrada(), { id: 'p2', name: 'Pedravale' }] }, { numero: 2, entradas: [] }];
  let s = registrar(null, 1, { ...entrada(), summary: 'mudou' });
  s = registrar(s, 1, { id: 'n1', name: 'Novo' });
  s = registrar(s, 1, { id: 'n1', name: 'Novo de novo' });
  assert.equal(s.entradas.length, 2);
  const r = aplicarSalvo(eras, s);
  assert.deepEqual(r[0].entradas.map((e) => e.id), ['g1', 'p2', 'n1']);
  assert.equal(r[0].entradas[0].summary, 'mudou');
  assert.equal(r[0].entradas[2].name, 'Novo de novo');
  assert.equal(r[1], eras[1]);
  assert.equal(eras[0].entradas[0].summary, 'Anão ferreiro de Pedravale.'); // sem mexer no original
  assert.equal(aplicarSalvo(eras, null), eras);
});

test('rabisco: sempre igual pela semente, cobre a palavra, fica perto dela', () => {
  const a = rabisco(80, 20, 1234);
  assert.deepEqual(a, rabisco(80, 20, 1234));
  assert.notDeepEqual(a, rabisco(80, 20, 99));
  const xs = a.flatMap((t) => [t.x0, t.x1]);
  const ys = a.flatMap((t) => [t.y0, t.y1]);
  assert.ok(Math.min(...xs) <= 0 && Math.max(...xs) >= 80, 'vai de uma ponta à outra');
  assert.ok(Math.min(...xs) > -10 && Math.max(...xs) < 90);
  assert.ok(Math.min(...ys) >= 0 && Math.max(...ys) <= 20);
  assert.ok(a.length >= 4, 'ziguezague');
  for (const t of a) assert.ok(t.espessura > 0.03 && t.espessura < 0.25);
  // traços inclinados de formas diferentes
  const incl = new Set(a.slice(0, 4).map((t) => Math.round((t.x1 - t.x0) * 10)));
  assert.ok(incl.size > 1);
});
