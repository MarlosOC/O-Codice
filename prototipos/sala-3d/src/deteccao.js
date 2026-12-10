// Laços entre as entradas: porte de codice/deteccao.py do app (por enquanto, as arestas da
// Teia; a Fase 3 traz as menções, a coocorrência e os laços sugeridos). Lógica pura.
import { tipoDoLaco, lacosDerivados, TIPO_PADRAO } from './modelo.js';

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
