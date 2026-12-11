// Eras e capítulos dos dados do app (dados-usuario.js, teia-dados.js), com paridade com o Python
// (codice/eras.py), e a constelação que herda as posições da anterior.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { erasDosDados, listaDeEras, eraDe, eraAtual, nomePadraoDaEra } from '../src/dados-usuario.js';
import { teiaDeEntradas, capituloMaisRecente, resumoDoAssunto } from '../src/teia-dados.js';
import { criarConstelacao } from '../src/constelacao.js';
import { gerarCampanha } from '../src/teia-exemplo.js';
import { CONFIG } from '../src/config.js';

const entrada = (id, extra = {}) => ({ id, category: 'personagem', name: id, summary: '', tags: [], related: [], log: [], ...extra });

test('dados antigos (sem eras): uma era só, a Primeira, com tudo', () => {
  const d = { title: 'Crônicas', entries: [entrada('a'), entrada('b'), null, { name: 'sem id' }], dismissed_suggestions: [['a', 'b']] };
  const copia = structuredClone(d);
  const eras = erasDosDados(d);
  assert.equal(eras.length, 1);
  assert.equal(eras[0].numero, 1);
  assert.equal(eras[0].nome, 'Primeira Era');
  assert.deepEqual(eras[0].entradas.map((e) => e.id), ['a', 'b']);
  assert.deepEqual(eras[0].descartadas, [['a', 'b']]);
  assert.deepEqual(eras[0].sugestoesLivros, []);
  assert.equal(eraAtual(d), 1);
  assert.deepEqual(d, copia); // só leitura
});

test('eras: da lista, das entradas e a atual; nomes padrão', () => {
  assert.equal(nomePadraoDaEra(7), 'Sétima Era');
  assert.equal(nomePadraoDaEra(13), 'Era XIII');
  for (const [v, n] of [[undefined, 1], [3, 3], [0, 1], [-1, 1], [2.5, 1], ['2', 1], [true, 1], [[2], 1]]) assert.equal(eraDe({ era: v }), n, String(v));
  const d = {
    eras: [{ numero: 3, nome: ' Das Cinzas ' }, { numero: 3, nome: 'repetida' }, 'lixo', [5], { numero: 5 }],
    era_atual: 4,
    entries: [entrada('a', { era: 2 }), entrada('b')],
  };
  assert.deepEqual(listaDeEras(d), [
    { numero: 1, nome: 'Primeira Era' },
    { numero: 2, nome: 'Segunda Era' },
    { numero: 3, nome: 'Das Cinzas' },
    { numero: 4, nome: 'Quarta Era' },
    { numero: 5, nome: 'Quinta Era' },
  ]);
  const eras = erasDosDados(d);
  assert.deepEqual(eras.map((e) => e.entradas.map((x) => x.id)), [['b'], ['a'], [], [], []]);
});

// ---------------------------------------------------------------- paridade com o app
const raizApp = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const python = join(raizApp, '.venv', 'Scripts', 'python.exe');
const temPython = existsSync(python) && existsSync(join(raizApp, 'codice', 'eras.py'));

test('paridade com o app (Python): eras, entradas de cada era e capítulos', { skip: !temPython && 'sem o .venv do app' }, () => {
  const base = gerarCampanha({ n: 90, semente: 11 }).entries;
  // eras e assuntos variados, inclusive valores inválidos e capítulos fora de ordem no arquivo
  const valores = [undefined, 1, 2, 3, '2', true, 0, -1, 2.5, null, [], 13];
  const entries = base.map((e, i) => {
    const x = { ...e };
    const v = valores[i % valores.length];
    if (v !== undefined) x.era = v;
    if (i % 7 === 3) x.assunto = base[i - 3].id; // capítulo de outro assunto
    if (i % 11 === 5) x.assunto = '';
    if (i % 5 === 0) delete x.createdAt;
    if (i % 13 === 0) x.createdAt = '2099-01-01T00:00:00';
    if (i % 4 === 1) x.summary = '';
    return x;
  });
  entries.splice(10, 0, null, { name: 'sem id' });
  const dados = {
    title: 'Teste',
    eras: [{ numero: 2, nome: ' Era das Cinzas ' }, { numero: 2, nome: 'repetida' }, { numero: 'x' }, { numero: 7 }],
    era_atual: 5,
    entries,
  };
  const pasta = mkdtempSync(join(tmpdir(), 'eras-paridade-'));
  try {
    writeFileSync(join(pasta, 'entrada.json'), JSON.stringify(dados));
    writeFileSync(join(pasta, 'eras.py'), `
import json, sys
sys.path.insert(0, sys.argv[1])
from codice import eras
d = json.load(open(sys.argv[2], encoding='utf-8'))
out = []
for e in eras.entradas_por_era(d):
    caps = eras.capitulos_por_assunto(e['entradas'])
    out.append({'numero': e['numero'], 'nome': e['nome'], 'ids': [x['id'] for x in e['entradas']],
                'assuntos': [[k, [x['id'] for x in v], eras.capitulo_mais_recente(v)['id'], eras.resumo_do_assunto(v)]
                             for k, v in caps.items()]})
json.dump({'eras': out, 'atual': eras.era_atual(d)}, open(sys.argv[3], 'w', encoding='utf-8'), ensure_ascii=False)
`);
    const r = spawnSync(python, ['-I', join(pasta, 'eras.py'), raizApp, join(pasta, 'entrada.json'), join(pasta, 'saida.json')], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const py = JSON.parse(readFileSync(join(pasta, 'saida.json'), 'utf8'));
    // o JSON que o Python lê é o mesmo que a página recebe pela ponte
    const js = erasDosDados(JSON.parse(JSON.stringify(dados))).map((e) => ({
      numero: e.numero,
      nome: e.nome,
      ids: e.entradas.map((x) => x.id),
      assuntos: teiaDeEntradas(e.entradas).nos.map((no) => [no.id, no.entradas.map((x) => x.id), capituloMaisRecente(no).id, resumoDoAssunto(no)]),
    }));
    assert.ok(js.length >= 5 && js.some((e) => e.assuntos.some((a) => a[1].length > 1)), 'o teste precisa de várias eras e de capítulos');
    assert.deepEqual(js, py.eras);
    assert.equal(eraAtual(dados), py.atual);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- constelação refeita
test('constelação refeita: as estrelas que continuam começam onde estavam, e a física começa morna', () => {
  const d = gerarCampanha({ n: 60, semente: 3 });
  const antes = criarConstelacao(teiaDeEntradas(d.entries));
  antes.assentarJa();
  const pos = antes.posicoesFisicas();
  const novas = [...d.entries, entrada('nova', { related: [{ name: d.entries[0].name, category: d.entries[0].category }] })];
  const depois = criarConstelacao(teiaDeEntradas(novas), { posicoes: pos });
  const inicio = depois.posicoesFisicas();
  for (const [id, p] of pos) assert.deepEqual(inicio.get(id), p, id);
  assert.ok(inicio.has('nova'));
  assert.equal(depois.passos, CONFIG.observatorio.constelacao.tecer.reaquecer);
  // sem posições, começa do zero
  assert.equal(criarConstelacao(teiaDeEntradas(novas)).passos, 0);
  antes.descartar();
  depois.descartar();
});
