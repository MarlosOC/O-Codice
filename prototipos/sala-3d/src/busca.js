// Busca pura (sem DOM nem three.js): tolera acentos, maiúsculas e pequenos erros de
// digitação, e ordena as entradas mais próximas. Testada em tests/busca.test.mjs.

// "Águas Profundas" -> "aguas profundas"
export function normalizar(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// Distância de Damerau–Levenshtein (com transposição de vizinhos: "pahndalin" ~ "phandalin").
export function distancia(a, b, limite = Infinity) {
  const n = a.length, m = b.length;
  if (Math.abs(n - m) > limite) return limite + 1;
  let ant2 = null;
  let ant = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const atual = [i];
    let menor = i;
    for (let j = 1; j <= m; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(ant[j] + 1, atual[j - 1] + 1, ant[j - 1] + custo);
      if (ant2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, ant2[j - 2] + 1);
      atual.push(v);
      menor = Math.min(menor, v);
    }
    if (menor > limite) return limite + 1;
    ant2 = ant;
    ant = atual;
  }
  return ant[m];
}

// Quantos erros aceitar para um termo digitado
function tolerancia(termo) {
  if (termo.length <= 3) return 0;
  if (termo.length <= 6) return 1;
  return 2;
}

// Nota de um termo da consulta contra uma palavra do candidato (0 = não casa)
function notaTermo(q, palavra) {
  if (palavra === q) return 1;
  if (palavra.startsWith(q)) return 0.9; // ainda digitando
  if (q.length >= 3 && palavra.includes(q)) return 0.7;
  const tol = tolerancia(q);
  if (tol > 0) {
    // erro numa palavra completa ou no começo dela (digitando com erro)
    const d = Math.min(distancia(q, palavra, tol), distancia(q, palavra.slice(0, q.length), tol));
    if (d <= tol) return 0.65 - 0.12 * d;
  }
  return 0;
}

// Pontua um texto candidato (já normalizado) contra a consulta (já normalizada).
export function pontuar(consulta, candidato) {
  const termos = consulta.split(' ').filter(Boolean);
  if (!termos.length) return 0;
  const palavras = candidato.split(' ').filter(Boolean);
  let soma = 0;
  for (const q of termos) {
    let melhor = 0;
    for (const p of palavras) melhor = Math.max(melhor, notaTermo(q, p));
    if (melhor === 0) return 0; // todo termo precisa casar com alguma palavra
    soma += melhor;
  }
  let nota = soma / termos.length;
  if (candidato.startsWith(consulta)) nota += 0.25; // começa exatamente como digitado
  return nota;
}

// itens: [{ textos: [nome, apelidos...], ...qualquer coisa }]
// Devolve até `limite` itens: [{ item, nota }], do mais próximo ao menos próximo.
export function criarIndice(itens) {
  return itens.map((item) => ({ item, textos: item.textos.map(normalizar).filter(Boolean) }));
}

export function buscar(indice, consulta, limite = 8) {
  const q = normalizar(consulta);
  if (!q) return [];
  const res = [];
  for (const { item, textos } of indice) {
    let nota = 0;
    textos.forEach((t, i) => {
      // o nome principal vale um pouco mais que um apelido
      nota = Math.max(nota, pontuar(q, t) * (i === 0 ? 1 : 0.95));
    });
    if (nota > 0) res.push({ item, nota });
  }
  res.sort((a, b) => b.nota - a.nota || a.item.textos[0].length - b.item.textos[0].length);
  return res.slice(0, limite);
}
