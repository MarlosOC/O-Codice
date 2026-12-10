// Os dados da Teia, a partir das eras da biblioteca (lógica pura, sem three.js nem DOM;
// testada em tests/teia.test.mjs).
//
// - Cada era tem a sua constelação; cada ASSUNTO é uma estrela ("Guthos - I" e "Guthos - II",
//   capítulos do mesmo assunto, são uma estrela só). Os laços entre capítulos viram fios entre
//   os assuntos.
// - Laços sugeridos (deteccao.calcularSugestoes) são calculados por era; os que o usuário
//   confirma ou recusa ficam guardados no navegador (decisões), nunca nos dados de exemplo:
//   { versao, aprovados: [{ era, a, name, category, type }], recusados: [{ era, chave }] }.
import { arestasDaTeia, calcularSugestoes, chaveDoPar, mesclarLaco, lacosDe } from './deteccao.js';

export const assuntoDe = (e) => e.assunto || e.id;
const quando = (e) => e.createdAt || e.updatedAt || '';

/** Estrelas e fios de uma lista de entradas: { nos: [{ id (assunto), name, category, pj,
 *  entradas: [capítulos, do mais antigo ao mais recente] }], arestas: [{ a, b, tipo }] }. */
export function teiaDeEntradas(entradas) {
  entradas = entradas.filter((e) => e && e.id);
  const porAssunto = new Map();
  for (const e of entradas) {
    const k = assuntoDe(e);
    if (!porAssunto.has(k)) porAssunto.set(k, []);
    porAssunto.get(k).push(e);
  }
  const nos = [...porAssunto].map(([id, caps]) => {
    // ordem de criação; o índice original desempata (sort é estável)
    const ordem = caps.slice().sort((a, b) => (quando(a) < quando(b) ? -1 : quando(a) > quando(b) ? 1 : 0));
    const primeiro = ordem[0];
    return { id, name: primeiro.name, category: primeiro.category, pj: primeiro.pj, entradas: ordem };
  });
  const porId = new Map(entradas.map((e) => [e.id, e]));
  const arestas = [];
  const vistos = new Map();
  for (const a of arestasDaTeia(entradas)) {
    const [x, y] = [assuntoDe(porId.get(a.a)), assuntoDe(porId.get(a.b))];
    if (x === y) continue; // dois capítulos do mesmo assunto
    const k = chaveDoPar(x, y);
    const j = vistos.get(k);
    if (j === undefined) {
      vistos.set(k, arestas.length);
      arestas.push({ a: x < y ? x : y, b: x < y ? y : x, tipo: a.tipo });
    } else if (arestas[j].tipo === 'ligado') arestas[j].tipo = a.tipo;
  }
  return { nos, arestas };
}

/** O capítulo mais recente de um assunto (a última inscrição do nó). */
export const capituloMaisRecente = (no) => no.entradas[no.entradas.length - 1];

/** Resumo do assunto: o do capítulo mais recente que tiver um. */
export function resumoDoAssunto(no) {
  for (let i = no.entradas.length - 1; i >= 0; i--) {
    const r = String(no.entradas[i].summary || '').trim();
    if (r) return r;
  }
  return '';
}

/** Laços de um assunto (de todos os capítulos), agrupados pelo rótulo, com a estrela do outro
 *  lado quando ela está na mesma era: [[rótulo, [{ nome, categoria, no (id do assunto) | null }]]]. */
export function lacosDoAssunto(entradas, no) {
  const grupos = new Map();
  const vistos = new Set();
  // as entradas podem ser cópias (com laços aprovados): os capítulos do nó são achados pelo id
  const porId = new Map(entradas.map((e) => [e.id, e]));
  for (const e0 of no.entradas) {
    const e = porId.get(e0.id) || e0;
    for (const l of lacosDe(entradas, e)) {
      const outro = l.outra ? assuntoDe(l.outra) : null;
      if (outro === no.id) continue;
      const k = `${l.rotulo}\u0000${outro ?? `${l.nome.trim().toLowerCase()}\u0000${l.categoria}`}`;
      if (vistos.has(k)) continue;
      vistos.add(k);
      if (!grupos.has(l.rotulo)) grupos.set(l.rotulo, []);
      grupos.get(l.rotulo).push({ nome: l.nome, categoria: l.categoria, no: outro, tipo: l.tipo, encerrada: !!l.encerrada });
    }
  }
  return [...grupos];
}

// ---------------------------------------------------------------- decisões (no navegador)

export const DECISOES_VAZIAS = { versao: 1, aprovados: [], recusados: [] };

export function lerDecisoes(texto) {
  try {
    const d = JSON.parse(texto || 'null');
    if (!d || typeof d !== 'object') return structuredClone(DECISOES_VAZIAS);
    return { versao: 1, aprovados: Array.isArray(d.aprovados) ? d.aprovados : [], recusados: Array.isArray(d.recusados) ? d.recusados : [] };
  } catch {
    return structuredClone(DECISOES_VAZIAS);
  }
}

/** Entradas de uma era com os laços aprovados aplicados (cópias: as originais não mudam). */
export function entradasComDecisoes(era, decisoes) {
  const aprovados = decisoes.aprovados.filter((x) => x.era === era.numero);
  if (!aprovados.length) return era.entradas || [];
  const porId = new Map();
  const entradas = (era.entradas || []).map((e) => {
    if (!aprovados.some((x) => x.a === e.id)) return e;
    const c = { ...e, related: (Array.isArray(e.related) ? e.related : []).map((r) => ({ ...r })) };
    porId.set(e.id, c);
    return c;
  });
  for (const x of aprovados) {
    const e = porId.get(x.a);
    if (e) mesclarLaco(e.related, { name: x.name, category: x.category, type: x.type });
  }
  return entradas;
}

/** Laços sugeridos ainda pendentes numa era (com as decisões guardadas aplicadas); os que
 *  ligariam dois capítulos do mesmo assunto ficam de fora. Cada um leva o número da era. */
export function pendentesDaEra(era, decisoes) {
  const entradas = entradasComDecisoes(era, decisoes);
  const recusados = decisoes.recusados.filter((x) => x.era === era.numero).map((x) => x.chave);
  const sugestoes = calcularSugestoes({
    entries: entradas,
    dismissed_suggestions: [...(era.descartadas || []), ...recusados],
    sugestoes_livros: era.sugestoesLivros || [],
  });
  const porId = new Map(entradas.map((e) => [e.id, e]));
  return sugestoes
    .filter((s) => !s.b || assuntoDe(porId.get(s.a)) !== assuntoDe(porId.get(s.b)))
    .map((s) => ({ ...s, era: era.numero }));
}

/** Guarda a decisão sobre uma sugestão (devolve as decisões novas; as antigas não mudam).
 *  aprovar: { a, b?, name, category, type } — o laço é gravado na entrada "a". */
export function decidir(decisoes, sugestao, aprovar = null) {
  const d = { versao: 1, aprovados: decisoes.aprovados.slice(), recusados: decisoes.recusados.slice() };
  if (aprovar) d.aprovados.push({ era: sugestao.era, a: aprovar.a, name: aprovar.name, category: aprovar.category, type: aprovar.type || 'ligado' });
  else d.recusados.push({ era: sugestao.era, chave: sugestao.chave });
  return d;
}
