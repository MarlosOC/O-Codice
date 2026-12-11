// Constelação: o porte dos laços e da física do app, o exemplo fictício e a paridade com o
// Python do app (só quando o .venv do app existe; senão esses testes são pulados).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tipoDoLaco, corDoTipo, lacosDerivados, normalizarTexto, categoria } from '../src/modelo.js';
import { arestasDaTeia, grausDasEntradas, calcularSugestoes, mesclarLaco, lacosDe } from '../src/deteccao.js';
import { passo, posicaoInicial, criarGrafo, FISICA } from '../src/teia-fisica.js';
import { gerarCampanha } from '../src/teia-exemplo.js';
import { fatorDeTamanho, quantil, medirNuvem, comprimir, respiracao, duracaoDoPulso } from '../src/constelacao-forma.js';
import { CONFIG } from '../src/config.js';

const E = (id, name, category, extra = {}) => ({ id, name, category, related: [], ...extra });

test('tipos de laço: sem tipo ou desconhecido vale "ligado"; cor pelo grupo', () => {
  assert.equal(tipoDoLaco({ name: 'x' }), 'ligado');
  assert.equal(tipoDoLaco({ name: 'x', type: 'qualquer' }), 'ligado');
  assert.equal(tipoDoLaco({ name: 'x', type: 'natural' }), 'natural');
  assert.equal(corDoTipo('natural'), '#5fa3a3');
  assert.equal(corDoTipo('inimigo'), '#c9584a');
  assert.equal(categoria('desconhecida').chave, 'personagem');
  assert.equal(normalizarTexto('Águas Profundas'), 'aguas profundas');
});

test('arestas da Teia: uma por par, com o primeiro tipo específico', () => {
  const w = [
    E('l', 'Larethiel', 'personagem', {
      related: [
        { name: 'Fantasma', category: 'personagem' },
        { name: 'Mirt', category: 'personagem', type: 'aliado' },
        { name: 'Águas Profundas', category: 'local', type: 'reside' },
      ],
    }),
    E('m', 'Mirt', 'personagem', { related: [{ name: 'Larethiel', category: 'personagem' }] }),
    E('w', 'Águas Profundas', 'local'),
  ];
  const a = arestasDaTeia(w);
  assert.deepEqual(a.map((x) => [x.a, x.b]).sort(), [['l', 'm'], ['l', 'w']]); // Fantasma não é cadastrado
  assert.equal(a.find((x) => x.b === 'w').tipo, 'reside');
  assert.equal(a.find((x) => x.b === 'm').tipo, 'aliado');
  assert.deepEqual([...grausDasEntradas(w, a)], [['l', 2], ['m', 1], ['w', 1]]);
});

test('PJ: terra natal e filiação ativa viram fios; a encerrada não', () => {
  const w = [
    E('p', 'Lia', 'jogador', {
      pj: {
        nascimento: 'Evereska',
        filiacoes: [
          { name: 'Harpistas', category: 'faccao', desde: 'Sessão 1' },
          { name: 'Zhentarim', category: 'faccao', ate: 'Sessão 3' },
        ],
      },
    }),
    E('e', 'Evereska', 'local'),
    E('h', 'Harpistas', 'faccao'),
    E('z', 'Zhentarim', 'faccao'),
  ];
  assert.deepEqual(lacosDerivados(w[0]).map((d) => [d.type, d.encerrada]), [['natural', false], ['membro', false], ['membro', true]]);
  assert.deepEqual(arestasDaTeia(w).map((x) => `${x.a}-${x.b}:${x.tipo}`).sort(), ['e-p:natural', 'h-p:membro']);
});

test('física: dois nós ligados se aproximam do comprimento ideal; posição limitada', () => {
  const pos = new Float64Array([-400, 0, 0, 400, 0, 0]);
  passo(pos, new Int32Array([0, 1]));
  assert.equal(pos[0], -FISICA.limite); // -400 + 16 (força limitada) ainda passa do limite
  const antes = pos[0];
  passo(pos, new Int32Array([0, 1]));
  assert.ok(pos[0] > antes && pos[0] - antes <= FISICA.forcaMax);
  for (let k = 0; k < 2000; k++) passo(pos, new Int32Array([0, 1]));
  const d = pos[3] - pos[0];
  assert.ok(d > 120 && d < 260, `distância ${d}`);
  assert.ok(Math.abs(pos[0] + pos[3]) < 1e-6); // simétrico
});

test('grafo: ao reconstruir, quem já existia mantém a posição', () => {
  let s = 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const g = criarGrafo(rnd);
  g.reconstruir(['a', 'b'], [['a', 'b']]);
  for (let k = 0; k < 10; k++) g.passo();
  const pa = [...g.pos.slice(0, 3)];
  g.reconstruir(['a', 'b', 'c'], [['a', 'b'], ['b', 'c'], ['c', 'x']]);
  assert.deepEqual([...g.pos.slice(0, 3)], pa);
  assert.equal(g.arestas.length, 4); // o laço com "x" (não cadastrado) fica de fora
  const r = Math.hypot(...posicaoInicial(rnd));
  assert.ok(r >= 50 && r <= 220);
});

test('exemplo fictício: determinístico, com todas as categorias e quase sem estrelas soltas', () => {
  const a = gerarCampanha({ n: 90 });
  assert.deepEqual(a, gerarCampanha({ n: 90 }));
  assert.equal(a.entries.length, 90);
  assert.equal(new Set(a.entries.map((e) => e.name)).size, 90);
  assert.equal(new Set(a.entries.map((e) => e.category)).size, 7);
  const ar = arestasDaTeia(a.entries);
  const g = grausDasEntradas(a.entries, ar);
  assert.ok([...g.values()].filter((v) => v === 0).length <= 3);
  assert.ok(ar.length > 120);
  assert.equal(gerarCampanha({ n: 500 }).entries.length, 500);
});

// ---------------------------------------------------------------- paridade com o app
const raizApp = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const python = join(raizApp, '.venv', 'Scripts', 'python.exe');
const temPython = existsSync(python) && existsSync(join(raizApp, 'codice', 'deteccao.py'));

test('paridade com o app (Python): arestas, tipos e passos da física', { skip: !temPython && 'sem o .venv do app' }, () => {
  const dados = gerarCampanha({ n: 120, semente: 7 });
  let s = 42;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const ids = dados.entries.map((e) => e.id);
  const ar = arestasDaTeia(dados.entries);
  const pos0 = ids.flatMap(() => posicaoInicial(rnd));
  const indice = new Map(ids.map((id, k) => [id, k]));
  const pares = ar.map((x) => [indice.get(x.a), indice.get(x.b)]);

  const pasta = mkdtempSync(join(tmpdir(), 'teia-paridade-'));
  try {
    writeFileSync(join(pasta, 'entrada.json'), JSON.stringify({ dados, pos0, pares }));
    const script = `
import json, sys
import numpy as np
sys.path.insert(0, sys.argv[1])
sys.path.append(sys.argv[1] + '/legacy')  # (no fim: legacy/codice.py não pode esconder o pacote) a física da Teia antiga (Qt), guardada em legacy/
from codice import deteccao
from interface_qt.teia import fisica
ent = json.load(open(sys.argv[2], encoding='utf-8'))
edges, types = deteccao.graph_edges(ent['dados']['entries'])
pos = np.array(ent['pos0'], dtype=np.float64).reshape(-1, 3)
arestas = np.array(ent['pares'], dtype=np.int64).reshape(-1, 2)
for _ in range(25):
    pos = fisica.passo(pos, arestas)
json.dump({'arestas': [[a, b, types[(a, b)]] for a, b in edges], 'pos': pos.reshape(-1).tolist()},
          open(sys.argv[3], 'w', encoding='utf-8'))
`;
    writeFileSync(join(pasta, 'paridade.py'), script);
    const r = spawnSync(python, ['-I', join(pasta, 'paridade.py'), raizApp, join(pasta, 'entrada.json'), join(pasta, 'saida.json')], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const py = JSON.parse(readFileSync(join(pasta, 'saida.json'), 'utf8'));
    assert.deepEqual(ar.map((x) => [x.a, x.b, x.tipo]), py.arestas);
    const pos = new Float64Array(pos0);
    const lacos = new Int32Array(pares.flat());
    for (let k = 0; k < 25; k++) passo(pos, lacos);
    const erro = Math.max(...py.pos.map((v, i) => Math.abs(v - pos[i])));
    assert.ok(erro < 1e-6, `diferença máxima ${erro}`);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- contas da constelação

test('tamanho das estrelas: cresce com os laços, dentro do limite; PJ 1,4x', () => {
  const E = CONFIG.observatorio.constelacao.estrela;
  const f = (g, pj = false) => fatorDeTamanho(g, pj, E);
  assert.equal(f(0), E.grauMin);
  assert.ok(f(4) > f(1) && f(9) > f(4));
  assert.equal(f(400), E.grauMax);
  assert.ok(Math.abs(f(4, true) / f(4) - 1.4) < 1e-12);
  assert.ok(Math.abs(f(400, true) / f(400) - 1.4) < 1e-12); // o limite vale antes da escala de PJ
});

test('nuvem: centro pela mediana (as soltas não puxam), raio pelo quantil 0,9', () => {
  assert.equal(quantil([3, 1, 2], 0.5), 2);
  assert.equal(quantil([0, 10], 0.25), 2.5);
  const pos = [];
  for (let i = 0; i < 20; i++) pos.push(100 + (i % 5) * 10, 0, 0);
  pos.push(5000, 0, 0); // uma estrela solta, longe
  const { centro, raio } = medirNuvem(Float64Array.from(pos));
  assert.ok(centro[0] >= 100 && centro[0] <= 140, `centro ${centro[0]}`);
  assert.ok(raio < 100, `raio ${raio}`);
  assert.equal(medirNuvem(Float64Array.from([0, 0, 0, 1, 0, 0])).raio, 60); // nunca menor que o mínimo
  assert.equal(comprimir(1, 2), 1);
  assert.equal(comprimir(4, 2, 0.5), 3);
});

test('respiração pequena; pulso com duração mínima', () => {
  const A = CONFIG.observatorio.constelacao.respirar.amplitude;
  for (let t = 0; t < 30; t += 0.7) for (const v of respiracao(t, 0.37, A)) assert.ok(Math.abs(v) <= A);
  const P = CONFIG.observatorio.constelacao.pulso;
  assert.equal(duracaoDoPulso(0.01, P), P.duracaoMin);
  assert.ok(Math.abs(duracaoDoPulso(4 * P.velocidade, P) - 4) < 1e-12);
});

// ---------------------------------------------------------------- laços sugeridos

test('menções: palavra inteira, sem acento nem maiúscula, apelidos; trecho em volta', () => {
  const w = [
    E('a', 'Aldren', 'personagem', { summary: 'Encontrou-se com MIRT em Águas Profundas.', log: [{ session: 'Sessão 2', text: 'Mirtilo não conta.' }] }),
    E('m', 'Mirt', 'personagem', { aliases: ['o Agiota'] }),
    E('w', 'Aguas Profundas', 'local', { summary: 'Onde vive o agiota.' }),
    E('x', 'Al', 'personagem'), // curto demais: não gera menção
  ];
  const s = calcularSugestoes({ entries: w });
  // em ordem pelo nome de quem cita (Aguas antes de Aldren), depois pelo citado
  assert.deepEqual(s.map((x) => [x.a, x.b, x.origem]), [['w', 'm', 'menção'], ['a', 'w', 'menção'], ['a', 'm', 'menção']]);
  assert.equal(s[2].mencoes.length, 1); // "Mirtilo" não é "Mirt"
  assert.match(s[2].mencoes[0].trecho, /MIRT/);
  // ligados ou recusados saem
  w[0].related.push({ name: 'Mirt', category: 'personagem' });
  assert.deepEqual(calcularSugestoes({ entries: w, dismissed_suggestions: [['w', 'a']] }).map((x) => [x.a, x.b]), [['w', 'm']]);
});

test('coocorrência: duas sessões em comum (rótulos normalizados), em ordem natural', () => {
  const w = [
    E('a', 'Bruna', 'personagem', { log: [{ session: 'Sessão 10', text: '' }, { session: 'sessao 2', text: '' }] }),
    E('b', 'Ana', 'personagem', { log: [{ session: 'Sessão  2', text: '' }, { session: 'Sessão 10', text: '' }] }),
    E('c', 'Caio', 'personagem', { log: [{ session: 'Sessão 2', text: '' }] }),
  ];
  const s = calcularSugestoes({ entries: w });
  assert.equal(s.length, 1);
  assert.deepEqual([s[0].a, s[0].b, s[0].origem], ['b', 'a', 'coocorrência']); // por nome: Ana antes de Bruna
  assert.deepEqual(s[0].sessoes, ['sessao 2', 'Sessão 10']);
});

test('aprovar um laço: sem duplicar, e o tipo específico substitui "ligado"', () => {
  const rel = [{ name: 'Mirt', category: 'personagem' }];
  assert.equal(mesclarLaco(rel, { name: 'mirt ', category: 'personagem' }), false);
  assert.equal(mesclarLaco(rel, { name: 'Mirt', category: 'personagem', type: 'aliado' }), true);
  assert.deepEqual(rel, [{ name: 'Mirt', category: 'personagem', type: 'aliado' }]);
  assert.equal(mesclarLaco(rel, { name: 'Mirt', category: 'personagem' }), false);
  assert.equal(mesclarLaco(rel, { name: 'Mirt', category: 'personagem', type: 'inimigo' }), true);
  assert.equal(rel.length, 2);
});

test('paridade com o app (Python): laços sugeridos e laços nos dois sentidos', { skip: !temPython && 'sem o .venv do app' }, () => {
  const exemplo = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'exemplo.json'), 'utf8'));
  const base = gerarCampanha({ n: 80, semente: 11 });
  const entries = [...exemplo.eras[0].entradas, ...exemplo.eras[1].entradas, ...base.entries];
  // menções com acento, apelido, PJ com história; sessões em comum; recusas; sugestões dos livros
  entries[20].summary = `Viu ${entries[30].name.toUpperCase()} e também ${entries[41].name} na feira.`;
  entries[21].aliases = ['O Velho da Ponte'];
  entries[22].log = [{ session: 'Sessão 4', text: 'Falou com o velho da ponte, de novo.' }, { session: 'Sessão 9', text: '' }];
  entries[23].log = [{ session: 'sessão 4', text: '' }, { session: 'Sessão  9', text: '' }];
  const pj = entries.find((e) => e.category === 'jogador');
  pj.pj = { ...(pj.pj || {}), historia: `Cresceu à sombra de ${entries[50].name}.`, filiacoes: [{ name: entries[60].name, category: entries[60].category, desde: 'Sessão 1', ate: 'Sessão 3' }] };
  const dados = {
    entries,
    dismissed_suggestions: [[entries[20].id, entries[41].id], ['livros', entries[5].id, 'torre negra', 'local']],
    sugestoes_livros: [
      { a: entries[5].id, nome: 'Torre Negra', categoria: 'local' },
      { a: entries[6].id, nome: entries[70].name, categoria: entries[70].category, type: 'aliado', fonte: { livro_id: 'x', pagina: 3 } },
      { a: entries[7].id, nome: 'Cidade Nova', categoria: 'local' },
    ],
  };
  const pasta = mkdtempSync(join(tmpdir(), 'teia-sugestoes-'));
  try {
    writeFileSync(join(pasta, 'entrada.json'), JSON.stringify(dados));
    writeFileSync(join(pasta, 'sug.py'), `
import json, sys
sys.path.insert(0, sys.argv[1])
from codice import deteccao
d = json.load(open(sys.argv[2], encoding='utf-8'))
sug = deteccao.compute_suggestions(d)
out = {'sug': [[list(s['key']), s['a'], s['b'], s['origin'],
                sorted([m['source'], m['target'], m['session'], m['snippet']] for m in s['mentions']),
                s['sessions'], s.get('tipo')] for s in sug],
       'rel': {e['id']: [[r['type'], r['label'], r['direction'], r['other']['id'] if r['other'] else None, r['name'], r['category']]
                         for r in deteccao.relations_of(d['entries'], e)] for e in d['entries'][:60]}}
json.dump(out, open(sys.argv[3], 'w', encoding='utf-8'), ensure_ascii=False)
`);
    const r = spawnSync(python, ['-I', join(pasta, 'sug.py'), raizApp, join(pasta, 'entrada.json'), join(pasta, 'saida.json')], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const py = JSON.parse(readFileSync(join(pasta, 'saida.json'), 'utf8'));
    const js = calcularSugestoes(dados).map((s) => [
      s.chave, s.a, s.b, s.origem,
      s.mencoes.map((m) => [m.origem, m.alvo, m.sessao, m.trecho]).sort(), s.sessoes, s.tipo ?? null,
    ]);
    assert.ok(py.sug.length >= 8, `só ${py.sug.length} sugestões`);
    assert.deepEqual(js, py.sug);
    for (const e of entries.slice(0, 60)) {
      const l = lacosDe(entries, e).map((x) => [x.tipo, x.rotulo, x.sentido, x.outra ? x.outra.id : null, x.nome, x.categoria]);
      assert.deepEqual(l, py.rel[e.id], e.name);
    }
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});
