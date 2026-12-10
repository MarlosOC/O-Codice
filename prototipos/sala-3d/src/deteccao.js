// Laços entre as entradas: porte de codice/deteccao.py do app (arestas da Teia, laços nos dois
// sentidos, menções, coocorrência e laços sugeridos). Lógica pura; tests/teia.test.mjs compara
// com o Python do app quando o .venv existe.
import {
  tipoDoLaco, lacosDerivados, TIPO_PADRAO, MAPA_TIPOS, CHAVES_TIPOS, ehPJ, pjDe, normalizarTexto, normalizarSessao,
  compararNatural, MENCAO_MIN_LETRAS, MENCAO_TRECHO, COOCORRENCIA_MIN_SESSOES,
} from './modelo.js';

export const chaveDoPar = (a, b) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);
export const parDaChave = (k) => k.split('\u0000');

// (nome em minúsculas, categoria) -> entrada; a primeira vence, como find_entry
export function indiceDeEntradas(entradas) {
  const indice = new Map();
  for (const e of entradas) {
    const k = `${(e.name || '').trim().toLowerCase()}\u0000${e.category}`;
    if (!indice.has(k)) indice.set(k, e);
  }
  return indice;
}
export const resolver = (indice, rel) => indice.get(`${(rel.name || '').trim().toLowerCase()}\u0000${rel.category}`) || null;

/** Arestas da Teia (graph_edges): uma por par de entradas cadastradas, com o primeiro tipo
 *  específico declarado (qualquer um que não seja "ligado"). Filiações encerradas de PJ não
 *  viram fio. Retorna [{ a, b, tipo }] com a < b, na ordem em que aparecem. */
export function arestasDaTeia(entradas) {
  entradas = entradas.filter((e) => e && e.id);
  const indice = indiceDeEntradas(entradas);
  const arestas = new Map();
  for (const e of entradas) {
    const ativos = lacosDerivados(e).filter((d) => !d.encerrada);
    for (const rel of [...(Array.isArray(e.related) ? e.related : []), ...ativos]) {
      if (!rel || typeof rel !== 'object') continue;
      const alvo = resolver(indice, rel);
      if (!alvo || alvo.id === e.id) continue;
      const k = chaveDoPar(e.id, alvo.id);
      let ar = arestas.get(k);
      if (!ar) {
        const [a, b] = e.id < alvo.id ? [e.id, alvo.id] : [alvo.id, e.id];
        ar = { a, b, tipo: TIPO_PADRAO };
        arestas.set(k, ar);
      }
      if (ar.tipo === TIPO_PADRAO) ar.tipo = tipoDoLaco(rel);
    }
  }
  return [...arestas.values()];
}

/** Quantos fios saem de cada entrada: Map id -> grau. */
export function grausDasEntradas(entradas, arestas) {
  const graus = new Map(entradas.map((e) => [e.id, 0]));
  for (const { a, b } of arestas) {
    graus.set(a, (graus.get(a) || 0) + 1);
    graus.set(b, (graus.get(b) || 0) + 1);
  }
  return graus;
}

// ---------------------------------------------------------------- laços nos dois sentidos

/** Acrescenta um laço { name, category, type } à lista sem duplicar (merge_relation). Se ele
 *  já existe como "ligado" e chega com um tipo específico, o tipo é atualizado. Devolve true
 *  se a lista mudou. */
export function mesclarLaco(related, novo) {
  const nome = (novo.name || '').trim();
  if (!nome) return false;
  const cat = novo.category;
  const t = tipoDoLaco(novo);
  const iguais = related.filter((r) => (r.name || '').trim().toLowerCase() === nome.toLowerCase() && r.category === cat);
  if (iguais.some((r) => tipoDoLaco(r) === t)) return false;
  if (iguais.length && t === TIPO_PADRAO) return false;
  for (const r of iguais) {
    if (tipoDoLaco(r) === TIPO_PADRAO) {
      r.type = t;
      return true;
    }
  }
  related.push({ name: nome, category: cat, type: t });
  return true;
}

/** Todos os laços de uma entrada, nos dois sentidos, ordenados por tipo (relations_of):
 *  [{ tipo, rotulo, sentido ('out' | 'in'), outra (entrada ou null), nome, categoria,
 *  derivado?, encerrada? }]. */
export function lacosDe(entradas, entrada) {
  const indice = indiceDeEntradas(entradas);
  const saida = [];
  const vistos = new Set();
  const add = (tipo, rotulo, sentido, outra, nome, categoria) => {
    const k = `${rotulo}\u0000${outra ? `id:${outra.id}` : `${nome.trim().toLowerCase()}\u0000${categoria}`}`;
    if (vistos.has(k)) return false;
    vistos.add(k);
    saida.push({ tipo, rotulo, sentido, outra, nome, categoria });
    return true;
  };
  for (const r of Array.isArray(entrada.related) ? entrada.related : []) {
    if (!r || typeof r !== 'object' || !r.name) continue;
    const alvo = resolver(indice, r);
    if (alvo === entrada) continue;
    const t = tipoDoLaco(r);
    add(t, MAPA_TIPOS[t].rotulo, 'out', alvo, alvo ? alvo.name : r.name, r.category);
  }
  for (const outra of entradas) {
    if (outra === entrada) continue;
    for (const r of Array.isArray(outra.related) ? outra.related : []) {
      if (r && typeof r === 'object' && resolver(indice, r) === entrada) {
        const t = tipoDoLaco(r);
        add(t, MAPA_TIPOS[t].inverso, 'in', outra, outra.name, outra.category);
      }
    }
  }
  const addDerivado = (d, sentido, outra, nome, categoria) => {
    const rotulo = d.encerrada
      ? (sentido === 'out' ? 'ex-membro de' : 'teve como membro') + (d.periodo ? ` (${d.periodo})` : '')
      : MAPA_TIPOS[d.type][sentido === 'out' ? 'rotulo' : 'inverso'];
    if (add(d.type, rotulo, sentido, outra, nome, categoria)) Object.assign(saida.at(-1), { derivado: true, encerrada: d.encerrada });
  };
  for (const d of lacosDerivados(entrada)) {
    const alvo = resolver(indice, d);
    if (alvo !== entrada) addDerivado(d, 'out', alvo, alvo ? alvo.name : d.name, d.category);
  }
  for (const outra of entradas) {
    if (outra === entrada || !ehPJ(outra)) continue;
    for (const d of lacosDerivados(outra)) if (resolver(indice, d) === entrada) addDerivado(d, 'in', outra, outra.name, outra.category);
  }
  // sort estável, como o do Python
  const ordem = (x) => [CHAVES_TIPOS.indexOf(x.tipo), x.sentido === 'in' ? 1 : 0, x.encerrada ? 1 : 0];
  return saida
    .map((x, i) => [ordem(x), i, x])
    .sort((p, q) => p[0][0] - q[0][0] || p[0][1] - q[0][1] || p[0][2] - q[0][2] || p[1] - q[1])
    .map((p) => p[2]);
}

/** [[rótulo, [laços...]], ...] na ordem em que os rótulos aparecem (group_relations). */
export function agruparLacos(lacos) {
  const grupos = new Map();
  for (const l of lacos) {
    if (!grupos.has(l.rotulo)) grupos.set(l.rotulo, []);
    grupos.get(l.rotulo).push(l);
  }
  return [...grupos];
}

// ---------------------------------------------------------------- laços sugeridos

const LETRA = /\p{L}/u;
const PALAVRA = '[\\p{L}\\p{N}_\\p{M}]';
const espacos = (s) => s.split(/\s+/).filter(Boolean).join(' ');
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// texto normalizado + para cada caractere dele, a posição no texto original
function normalizarComMapa(texto) {
  let saida = '';
  const posicoes = [];
  let i = 0;
  for (const ch of texto) {
    for (const c of normalizarTexto(ch)) {
      saida += c;
      for (let k = 0; k < c.length; k++) posicoes.push(i);
    }
    i += ch.length;
  }
  return { saida, posicoes };
}

// trecho de ~largura caracteres em volta de texto[ini:fim]
function trecho(texto, ini, fim, largura = MENCAO_TRECHO) {
  const folga = Math.max(10, Math.floor((largura - (fim - ini)) / 2));
  const s = Math.max(0, ini - folga), e = Math.min(texto.length, fim + folga);
  return (s > 0 ? '…' : '') + espacos(texto.slice(s, e)) + (e < texto.length ? '…' : '');
}

// termo normalizado (nome ou apelido) -> [ids das entradas que ele nomeia]
function termosDeMencao(entradas) {
  const termos = new Map();
  for (const e of entradas) {
    for (const t of [e.name || '', ...(Array.isArray(e.aliases) ? e.aliases : [])]) {
      const n = espacos(normalizarTexto(String(t)));
      if ([...n].filter((ch) => LETRA.test(ch)).length < MENCAO_MIN_LETRAS) continue;
      if (!termos.has(n)) termos.set(n, []);
      if (!termos.get(n).includes(e.id)) termos.get(n).push(e.id);
    }
  }
  return termos;
}

/** Textos de uma entrada em que se procuram menções: [[texto, sessão], ...]. */
export function textosDeMencao(e) {
  const textos = [[e.summary || '', '']];
  if (ehPJ(e) && pjDe(e).historia) textos.push([pjDe(e).historia, '']);
  for (const l of Array.isArray(e.log) ? e.log : []) if (l && typeof l === 'object') textos.push([l.text || '', l.session || '']);
  return textos;
}

/** Nos textos de cada entrada A, nomes e apelidos das outras (sem diferenciar maiúsculas nem
 *  acentos, só palavra inteira): [{ origem, alvo, trecho, sessao }]. */
export function acharMencoes(entradas) {
  const termos = termosDeMencao(entradas);
  if (!termos.size) return [];
  const alternativas = [...termos.keys()]
    .sort((a, b) => b.length - a.length)
    .map((t) => t.split(' ').map(escapar).join('\\s+'));
  const re = new RegExp(`(?<!${PALAVRA})(${alternativas.join('|')})(?!${PALAVRA})`, 'gu');
  const achadas = [];
  for (const a of entradas) {
    for (const [texto, sessao] of textosDeMencao(a)) {
      if (!texto) continue;
      const { saida, posicoes } = normalizarComMapa(texto);
      for (const m of saida.matchAll(re)) {
        const termo = espacos(m[1]);
        for (const b of termos.get(termo) || []) {
          if (b === a.id) continue;
          const fim = m.index + m[0].length;
          achadas.push({ origem: a.id, alvo: b, sessao, trecho: trecho(texto, posicoes[m.index], posicoes[fim - 1] + 1) });
        }
      }
    }
  }
  return achadas;
}

/** Pares com registros na crônica em pelo menos minSessoes sessões em comum:
 *  [{ a, b, sessoes: [rótulos] }]. */
export function acharCoocorrencias(entradas, minSessoes = COOCORRENCIA_MIN_SESSOES) {
  const sessoes = new Map(); // normalizado -> [rótulo como escrito da 1ª vez, Set(ids)]
  for (const e of entradas) {
    for (const l of Array.isArray(e.log) ? e.log : []) {
      if (!l || typeof l !== 'object') continue;
      const n = normalizarSessao(l.session || '');
      if (!n) continue;
      if (!sessoes.has(n)) sessoes.set(n, [espacos(l.session), new Set()]);
      sessoes.get(n)[1].add(e.id);
    }
  }
  const pares = new Map();
  for (const [rotulo, ids] of sessoes.values()) {
    const l = [...ids].sort();
    for (let i = 0; i < l.length; i++) {
      for (let j = i + 1; j < l.length; j++) {
        const k = `${l[i]}\u0000${l[j]}`;
        if (!pares.has(k)) pares.set(k, []);
        pares.get(k).push(rotulo);
      }
    }
  }
  return [...pares]
    .filter(([, r]) => r.length >= minSessoes)
    .map(([k, r]) => {
      const [a, b] = parDaChave(k);
      return { a, b, sessoes: r.slice().sort(compararNatural) };
    });
}

/** Pares de ids já ligados por algum laço, em qualquer sentido: Set de chaveDoPar. */
export function paresLigados(entradas) {
  const indice = indiceDeEntradas(entradas);
  const pares = new Set();
  for (const e of entradas) {
    for (const r of [...(Array.isArray(e.related) ? e.related : []), ...lacosDerivados(e)]) {
      if (!r || typeof r !== 'object') continue;
      const alvo = resolver(indice, r);
      if (alvo && alvo.id !== e.id) pares.add(chaveDoPar(e.id, alvo.id));
    }
  }
  return pares;
}

const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);

/** Laços sugeridos (compute_suggestions): menções e coocorrências, sem os pares já ligados,
 *  a própria entrada e os recusados; depois, os aprovados em "Segundo os livros" ainda
 *  pendentes. dados: { entries, dismissed_suggestions?, sugestoes_livros? }.
 *  Cada sugestão: { chave: [...], a, b, origem ('menção' | 'coocorrência' | 'ambas' |
 *  'livros'), mencoes, sessoes } (nas menções, "a" é quem citou "b"). */
export function calcularSugestoes(dados) {
  const entradas = (dados.entries || []).filter((e) => e && e.id);
  const porId = new Map(entradas.map((e) => [e.id, e]));
  const pular = paresLigados(entradas);
  for (const p of dados.dismissed_suggestions || []) if (Array.isArray(p) && p.length === 2) pular.add(chaveDoPar(p[0], p[1]));
  const sugestoes = new Map();
  const pegar = (a, b) => {
    const k = chaveDoPar(a, b);
    if (!sugestoes.has(k)) sugestoes.set(k, { chave: parDaChave(k), a, b, mencoes: [], sessoes: [] });
    return sugestoes.get(k);
  };
  for (const m of acharMencoes(entradas)) if (!pular.has(chaveDoPar(m.origem, m.alvo))) pegar(m.origem, m.alvo).mencoes.push(m);
  for (const c of acharCoocorrencias(entradas)) {
    if (pular.has(chaveDoPar(c.a, c.b))) continue;
    const [a, b] = [c.a, c.b].sort((x, y) => cmp(normalizarTexto(porId.get(x).name), normalizarTexto(porId.get(y).name)));
    pegar(a, b).sessoes = c.sessoes;
  }
  const ordem = { ambas: 0, 'menção': 1, 'coocorrência': 2 };
  for (const s of sugestoes.values()) s.origem = s.mencoes.length && s.sessoes.length ? 'ambas' : s.mencoes.length ? 'menção' : 'coocorrência';
  const nome = (id) => normalizarTexto(porId.get(id).name);
  const resultado = [...sugestoes.values()].sort(
    (x, y) => ordem[x.origem] - ordem[y.origem] ||
      (y.mencoes.length + y.sessoes.length) - (x.mencoes.length + x.sessoes.length) ||
      cmp(nome(x.a), nome(y.a)) || cmp(nome(x.b), nome(y.b))
  );
  return [...resultado, ...sugestoesDosLivros(dados, entradas, porId)];
}

export const chaveSugestaoLivro = (a, nome, categoria) => ['livros', a, espacos(normalizarTexto(nome)), categoria ?? null];
const textoDaChave = (k) => JSON.stringify(k);

/** Laços aprovados em "Segundo os livros", ainda pendentes (dados.sugestoes_livros). O alvo
 *  pode ser uma entrada cadastrada (b = id) ou só um nome (b = null). */
export function sugestoesDosLivros(dados, entradas = null, porId = null) {
  entradas ??= (dados.entries || []).filter((e) => e && e.id);
  porId ??= new Map(entradas.map((e) => [e.id, e]));
  const indice = indiceDeEntradas(entradas);
  const ligados = paresLigados(entradas);
  const dispensadas = new Set((dados.dismissed_suggestions || []).filter((p) => Array.isArray(p) && p.length === 4).map(textoDaChave));
  const saida = [];
  const vistas = new Set();
  (Array.isArray(dados.sugestoes_livros) ? dados.sugestoes_livros : []).forEach((s, i) => {
    if (!s || typeof s !== 'object' || !porId.has(s.a) || !(s.nome || '').trim()) return;
    const chave = chaveSugestaoLivro(s.a, s.nome, s.categoria);
    const tk = textoDaChave(chave);
    if (dispensadas.has(tk) || vistas.has(tk)) return;
    const alvo = resolver(indice, { name: s.nome, category: s.categoria });
    if (alvo && (alvo.id === s.a || ligados.has(chaveDoPar(s.a, alvo.id)))) return;
    const ja = (porId.get(s.a).related || []).some(
      (r) => r && typeof r === 'object' && (r.name || '').trim().toLowerCase() === s.nome.trim().toLowerCase() && r.category === s.categoria
    );
    if (ja) return;
    vistas.add(tk);
    saida.push({
      chave, a: s.a, b: alvo ? alvo.id : null, bNome: alvo ? alvo.name : s.nome.trim(), bCategoria: s.categoria ?? null,
      origem: 'livros', tipo: s.type || s.tipo || null, fonte: s.fonte || {}, mencoes: [], sessoes: [], indice: i,
    });
  });
  return saida;
}
