// Fase 4 da Teia: os níveis de qualidade e as contas puras do pós-processamento do
// Observatório (círculo de desfoque, faixa nítida, onde o luar fica na tela).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { NIVEIS, nivelInicial, ajustesDe, pixelRatio, tamanhoSombra, criarQualidade, CHAVE_QUALIDADE, atualizarSombras } from '../src/qualidade.js';
import { circuloDeDesfoque, faixaNitida } from '../src/obs-foco.js';
import { luarNaTela } from '../src/obs-raios.js';

function armazenamentoFalso(inicial = {}) {
  const m = new Map(Object.entries(inicial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}

test('qualidade: os três níveis existem, com todos os ajustes', () => {
  assert.deepEqual(NIVEIS, ['alta', 'media', 'baixa']);
  for (const n of NIVEIS) {
    const a = ajustesDe(n);
    assert.equal(a.nivel, n);
    for (const k of ['nome', 'pixelRatioMax', 'msaa', 'sombras', 'sombraACada', 'volume', 'brilho', 'raios', 'poeira']) assert.ok(k in a, `${n}: falta ${k}`);
    assert.ok('foco' in a);
  }
  // cada nível alivia (ou mantém) em relação ao de cima
  const [alta, media, baixa] = NIVEIS.map(ajustesDe);
  for (const [cima, baixo] of [[alta, media], [media, baixa]]) {
    assert.ok(baixo.pixelRatioMax <= cima.pixelRatioMax);
    assert.ok(baixo.msaa <= cima.msaa);
    assert.ok(baixo.volume.passos <= cima.volume.passos);
    assert.ok(baixo.volume.escala <= cima.volume.escala);
    assert.ok(baixo.brilho <= cima.brilho);
    assert.ok(baixo.raios <= cima.raios);
    assert.ok(baixo.poeira <= cima.poeira);
    assert.ok(baixo.sombraACada >= cima.sombraACada);
  }
  assert.equal(baixa.foco, null, 'na baixa, sem profundidade de campo');
  assert.equal(baixa.raios, 0, 'na baixa, sem raios da cúpula');
});

test('qualidade: nível inicial pela URL, depois o guardado, depois o padrão', () => {
  assert.equal(nivelInicial('baixa', 'media'), 'baixa');
  assert.equal(nivelInicial(null, 'media'), 'media');
  assert.equal(nivelInicial('ultra', 'qualquer'), CONFIG.qualidade.padrao);
  assert.equal(nivelInicial(null, null, 'inexistente'), 'alta');
  assert.equal(ajustesDe('inexistente').nivel, 'alta');
});

test('qualidade: pixel ratio e tamanho das sombras', () => {
  assert.equal(pixelRatio(1, ajustesDe('alta')), 1);
  assert.equal(pixelRatio(2, ajustesDe('alta')), ajustesDe('alta').pixelRatioMax);
  assert.equal(pixelRatio(2, ajustesDe('baixa')), 1);
  assert.equal(pixelRatio(undefined, ajustesDe('media')), 1);
  assert.equal(tamanhoSombra(2048, { sombras: 1 }), 2048);
  assert.equal(tamanhoSombra(2048, { sombras: 0.5 }), 1024);
  assert.equal(tamanhoSombra(1024, { sombras: 0.1 }), 256); // nunca abaixo de 256
});

test('qualidade: a escolha é guardada e avisa quem precisa', () => {
  const arm = armazenamentoFalso({ [CHAVE_QUALIDADE]: 'media' });
  const q = criarQualidade({ params: new URLSearchParams(''), armazenamento: arm });
  assert.equal(q.nivel, 'media');
  const vistos = [];
  const desligar = q.aoMudar((a) => vistos.push(a.nivel));
  q.definir('baixa');
  q.definir('baixa'); // o mesmo: não avisa de novo
  q.definir('ultra'); // inexistente: ignorado
  assert.deepEqual(vistos, ['baixa']);
  assert.equal(arm.m.get(CHAVE_QUALIDADE), 'baixa');
  desligar();
  q.definir('alta');
  assert.deepEqual(vistos, ['baixa']);
  // ?qualidade= vale sem apagar o guardado; sem armazenamento, funciona sem guardar
  const q2 = criarQualidade({ params: new URLSearchParams('qualidade=alta'), armazenamento: armazenamentoFalso({ [CHAVE_QUALIDADE]: 'baixa' }) });
  assert.equal(q2.nivel, 'alta');
  const q3 = criarQualidade({ params: new URLSearchParams(''), armazenamento: { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('bloqueado'); } } });
  assert.equal(q3.nivel, CONFIG.qualidade.padrao);
  q3.definir('baixa');
  assert.equal(q3.nivel, 'baixa');
});

test('qualidade: sombras refeitas a cada N quadros', () => {
  const luz = { shadow: { autoUpdate: true, needsUpdate: false } };
  atualizarSombras([luz], 3, { sombraACada: 1 });
  assert.equal(luz.shadow.autoUpdate, true);
  const pedidos = [];
  for (let q = 0; q < 8; q++) {
    luz.shadow.needsUpdate = false;
    atualizarSombras([luz], q, { sombraACada: 4 });
    if (luz.shadow.needsUpdate) pedidos.push(q);
  }
  assert.equal(luz.shadow.autoUpdate, false);
  assert.deepEqual(pedidos, [0, 4]);
});

test('foco: nítido dentro da faixa, cresce fora dela e para no máximo', () => {
  const p = { perto: 2, longe: 3, abertura: 6, raioMax: 14 };
  assert.equal(circuloDeDesfoque(2, p), 0);
  assert.equal(circuloDeDesfoque(2.5, p), 0);
  assert.equal(circuloDeDesfoque(3, p), 0);
  const atras = circuloDeDesfoque(6, p);
  assert.ok(Math.abs(atras - (6 * 3) / 6) < 1e-9);
  assert.ok(circuloDeDesfoque(9, p) > atras, 'mais longe, mais desfocado');
  assert.ok(circuloDeDesfoque(1, p) > 0, 'à frente da faixa também desfoca');
  // o fundo tende à abertura (lente fina); só o que passa rente à câmera chega ao máximo
  assert.ok(circuloDeDesfoque(400, p) < 6 && circuloDeDesfoque(400, p) > 5.9);
  assert.equal(circuloDeDesfoque(0.1, p), 14);
});

test('foco: a faixa nítida cobre a escolhida e as vizinhas, com margem', () => {
  assert.deepEqual(faixaNitida([2.3, 1.5, 3.9], 0.4), { perto: 1.1, longe: 4.3 });
  assert.deepEqual(faixaNitida([2.3], 0.4), { perto: 1.9, longe: 2.6999999999999997 });
  // vizinhas atrás da câmera (profundidade negativa) não puxam a faixa para trás dela
  assert.equal(faixaNitida([-1, 2], 0.4).perto, 0.3);
  assert.deepEqual(faixaNitida([], 0.4), { perto: 0.3, longe: 0.3 });
});

test('raios: o luar à frente aparece na tela; de lado ou atrás, os raios somem', () => {
  const projetar = ([x, y]) => [x * 2, y * 2];
  const frente = [0, 0, -1];
  // luar quase à frente, um pouco para cima
  const r = luarNaTela(frente, [0, 0.3, -0.954], projetar);
  assert.ok(r.fator > 0.99);
  assert.ok(Math.abs(r.uv[0] - 0.5) < 1e-9 && r.uv[1] > 0.5);
  // de lado: nada
  assert.equal(luarNaTela(frente, [1, 0, 0], projetar).fator, 0);
  // atrás: nada
  assert.equal(luarNaTela(frente, [0, 0, 1], projetar).fator, 0);
  // muito fora da tela: o ponto é limitado a uma faixa em volta dela
  const longe = luarNaTela(frente, [0, 0.9, -0.43], () => [0, 50]);
  assert.ok(longe.uv[1] <= 1.6 && longe.fator > 0);
  // a transição é suave
  const meio = luarNaTela(frente, [0, Math.sqrt(1 - 0.2 * 0.2), -0.2], projetar).fator;
  assert.ok(meio > 0 && meio < 1);
});
