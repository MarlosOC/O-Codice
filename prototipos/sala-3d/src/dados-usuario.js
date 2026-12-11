// Os dados do app (o mesmo formato de codice_dados.json) viram as eras da biblioteca e da Teia.
// - Dentro do app (aba Scriptorium), eles chegam pela ponte (app.js), sempre os atuais.
// - No protótipo solto, ?dados=usuario lê a cópia em public/usuario/codice_dados.json (fora do
//   git). Só leitura: o que se escreve nos livros nesse modo não é guardado, e as decisões
//   sobre os laços ficam numa chave separada do navegador.
//
// Campos opcionais (um arquivo antigo, sem eles, vale como uma era só): `era` em cada entrada
// (sem ele, a Era I) e, na raiz, `eras` ([{ numero, nome }]) e `era_atual`. As mesmas regras de
// codice/eras.py, com teste de paridade (tests/eras.test.mjs).

/** Lê a cópia; devolve null (com um aviso no console) se ela não existir ou for inválida. */
export async function carregarDadosDoUsuario(base = import.meta.env.BASE_URL) {
  try {
    const r = await fetch(`${base}usuario/codice_dados.json`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json();
    if (!Array.isArray(d.entries)) throw new Error('sem "entries"');
    return d;
  } catch (e) {
    console.warn(`Não consegui ler public/usuario/codice_dados.json (${e.message}); usando o exemplo.`);
    return null;
  }
}

const ORDINAIS = ['Primeira', 'Segunda', 'Terceira', 'Quarta', 'Quinta', 'Sexta', 'Sétima', 'Oitava',
  'Nona', 'Décima', 'Décima Primeira', 'Décima Segunda'];

function romanoSimples(n) {
  const tabela = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '';
  for (const [v, r] of tabela) while (n >= v) { s += r; n -= v; }
  return s;
}

/** Nome de uma era sem nome nos dados: "Primeira Era", "Segunda Era"… */
export const nomePadraoDaEra = (n) => (n >= 1 && n <= ORDINAIS.length ? `${ORDINAIS[n - 1]} Era` : `Era ${romanoSimples(n)}`);

/** Número de era válido (inteiro a partir de 1) ou o padrão. */
export const numeroDeEra = (v, padrao = 1) => (Number.isInteger(v) && v >= 1 ? v : padrao);
export const eraDe = (e) => numeroDeEra(e?.era);

/** As eras do códice, em ordem: as da lista `eras`, as usadas pelas entradas e a atual. */
export function listaDeEras(d) {
  const nomes = new Map();
  for (const e of Array.isArray(d?.eras) ? d.eras : []) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) continue;
    const n = numeroDeEra(e.numero, null);
    if (n === null || nomes.has(n)) continue;
    nomes.set(n, typeof e.nome === 'string' ? e.nome.trim() : '');
  }
  const numeros = new Set([...nomes.keys(), numeroDeEra(d?.era_atual)]);
  for (const e of Array.isArray(d?.entries) ? d.entries : []) if (e && typeof e === 'object' && e.id) numeros.add(eraDe(e));
  return [...numeros].sort((a, b) => a - b).map((numero) => ({ numero, nome: nomes.get(numero) || nomePadraoDaEra(numero) }));
}

/** As eras com as suas entradas (na ordem do arquivo), as sugestões recusadas e as dos livros:
 *  [{ numero, nome, entradas, descartadas, sugestoesLivros }]. */
export function erasDosDados(d) {
  const descartadas = Array.isArray(d?.dismissed_suggestions) ? d.dismissed_suggestions : [];
  const sugestoesLivros = Array.isArray(d?.sugestoes_livros) ? d.sugestoes_livros : [];
  const atual = eraAtual(d);
  const eras = listaDeEras(d).map((e) => ({ ...e, entradas: [], descartadas, sugestoesLivros, atual: e.numero === atual }));
  const porNumero = new Map(eras.map((e) => [e.numero, e]));
  for (const e of Array.isArray(d?.entries) ? d.entries : []) {
    if (e && typeof e === 'object' && e.id) porNumero.get(eraDe(e)).entradas.push(e);
  }
  return eras;
}

/** A era atual (onde entram os capítulos novos). */
export const eraAtual = (d) => numeroDeEra(d?.era_atual);
