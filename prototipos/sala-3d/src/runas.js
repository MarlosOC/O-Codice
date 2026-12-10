// Runas do futhark antigo (as 24 do alfabeto rúnico germânico, domínio público), desenhadas
// por traços retos numa caixa de 0 a 1 (x para a direita, y para cima). Sem DOM nem three.js:
// o desenho em canvas recebe o contexto de quem chama.
//
// transliterar() passa um texto em português para runas: sem acentos, letra a letra, com
// as poucas regras de som que mudam a runa (c antes de e/i, qu, ç, x, th, ng). Os espaços
// viram o separador de palavras (dois pontos, como nas inscrições).

// cada runa: lista de polilinhas [[x, y], ...]
export const RUNAS = {
  f: [[[0.25, 0], [0.25, 1]], [[0.25, 0.7], [0.75, 1]], [[0.25, 0.42], [0.75, 0.72]]], // ᚠ fehu
  u: [[[0.25, 0], [0.25, 1], [0.75, 0.62], [0.75, 0]]], // ᚢ uruz
  th: [[[0.3, 0], [0.3, 1]], [[0.3, 0.76], [0.74, 0.5], [0.3, 0.24]]], // ᚦ thurisaz
  a: [[[0.25, 0], [0.25, 1]], [[0.25, 1], [0.75, 0.74]], [[0.25, 0.74], [0.75, 0.48]]], // ᚨ ansuz
  r: [[[0.25, 0], [0.25, 1], [0.74, 0.76], [0.25, 0.52], [0.75, 0]]], // ᚱ raido
  k: [[[0.72, 0.84], [0.3, 0.5], [0.72, 0.16]]], // ᚲ kaunan
  g: [[[0.2, 0], [0.8, 1]], [[0.8, 0], [0.2, 1]]], // ᚷ gebo
  w: [[[0.3, 0], [0.3, 1], [0.74, 0.76], [0.3, 0.52]]], // ᚹ wunjo
  h: [[[0.25, 0], [0.25, 1]], [[0.75, 0], [0.75, 1]], [[0.25, 0.66], [0.75, 0.34]]], // ᚺ hagalaz
  n: [[[0.5, 0], [0.5, 1]], [[0.28, 0.66], [0.72, 0.34]]], // ᚾ naudiz
  i: [[[0.5, 0], [0.5, 1]]], // ᛁ isaz
  j: [[[0.46, 0.92], [0.2, 0.66], [0.46, 0.4]], [[0.54, 0.6], [0.8, 0.34], [0.54, 0.08]]], // ᛃ jera
  ei: [[[0.5, 0], [0.5, 1]], [[0.5, 1], [0.76, 0.8]], [[0.5, 0], [0.24, 0.2]]], // ᛇ eihwaz
  p: [[[0.25, 0], [0.25, 1], [0.72, 0.72], [0.72, 0.96]], [[0.25, 0], [0.72, 0.28], [0.72, 0.04]]], // ᛈ perthro
  z: [[[0.5, 0], [0.5, 1]], [[0.5, 0.6], [0.16, 1]], [[0.5, 0.6], [0.84, 1]]], // ᛉ algiz
  s: [[[0.72, 1], [0.28, 0.68], [0.72, 0.32], [0.28, 0]]], // ᛊ sowilo
  t: [[[0.5, 0], [0.5, 1]], [[0.14, 0.7], [0.5, 1], [0.86, 0.7]]], // ᛏ tiwaz
  b: [[[0.25, 0], [0.25, 1], [0.7, 0.76], [0.25, 0.5], [0.7, 0.24], [0.25, 0]]], // ᛒ berkanan
  e: [[[0.2, 0], [0.2, 1], [0.5, 0.7], [0.8, 1], [0.8, 0]]], // ᛖ ehwaz
  m: [[[0.2, 0], [0.2, 1]], [[0.8, 0], [0.8, 1]], [[0.2, 1], [0.8, 0.56]], [[0.8, 1], [0.2, 0.56]]], // ᛗ mannaz
  l: [[[0.3, 0], [0.3, 1], [0.74, 0.7]]], // ᛚ laguz
  ng: [[[0.5, 0.82], [0.76, 0.5], [0.5, 0.18], [0.24, 0.5], [0.5, 0.82]]], // ᛜ ingwaz
  d: [[[0.2, 0], [0.2, 1], [0.8, 0], [0.8, 1], [0.2, 0]]], // ᛞ dagaz
  o: [[[0.18, 0], [0.76, 0.6], [0.5, 0.94], [0.24, 0.6], [0.82, 0]]], // ᛟ othala
};

// separador entre palavras (dois pontos) e o que ocupa na linha
export const SEPARADOR = ':';

// letra (sem acento) → runa; os casos de duas letras são tratados antes
const LETRA = {
  a: 'a', b: 'b', d: 'd', e: 'e', f: 'f', g: 'g', h: 'h', i: 'i', j: 'j', k: 'k', l: 'l',
  m: 'm', n: 'n', o: 'o', p: 'p', r: 'r', s: 's', t: 't', u: 'u', v: 'w', w: 'w', y: 'i', z: 'z',
};

export function semAcentos(texto) {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Texto → lista de runas (chaves de RUNAS) e separadores.
export function transliterar(texto) {
  // o ç vira s antes de tirar os acentos (senão vira c)
  const t = semAcentos(texto.toLowerCase().replace(/ç/g, 's'));
  const saida = [];
  let separou = true; // não começa com separador
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    const prox = t[i + 1] || '';
    if (!/[a-z]/.test(c)) {
      if (!separou) saida.push(SEPARADOR);
      separou = true;
      continue;
    }
    separou = false;
    if (c === 't' && prox === 'h') {
      saida.push('th');
      i++;
    } else if (c === 'n' && prox === 'g' && !/[aeiou]/.test(t[i + 2] || '')) {
      saida.push('ng'); // "ng" no fim da sílaba (como em inglês); "ngo" fica n + g
      i++;
    } else if (c === 'q') {
      saida.push('k');
      if (prox === 'u') i++;
    } else if (c === 'c') {
      saida.push(prox === 'e' || prox === 'i' ? 's' : 'k');
      if (prox === 'h') i++; // "ch" soa como x: uma runa só
    } else if (c === 'x') {
      saida.push('k', 's');
    } else if (LETRA[c]) {
      saida.push(LETRA[c]);
    }
  }
  while (saida[saida.length - 1] === SEPARADOR) saida.pop();
  return saida;
}

// Largura de cada símbolo, em frações da altura da linha.
export function larguraDe(simbolo) {
  if (simbolo === SEPARADOR) return 0.32;
  const xs = RUNAS[simbolo].flat().map((p) => p[0]);
  return 0.5 + 0.42 * (Math.max(...xs) - Math.min(...xs));
}

// Desenha uma runa (ou o separador) num contexto 2D: (x, y) é o canto de baixo à esquerda
// da caixa, em pixels, com y crescendo para baixo (como no canvas).
export function desenharRuna(ctx, simbolo, x, y, altura) {
  const largura = larguraDe(simbolo) * altura;
  if (simbolo === SEPARADOR) {
    const r = altura * 0.07;
    for (const fy of [0.32, 0.68]) {
      ctx.beginPath();
      ctx.arc(x + largura / 2, y - altura * fy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return largura;
  }
  const xs = RUNAS[simbolo].flat().map((p) => p[0]);
  const meio = (Math.max(...xs) + Math.min(...xs)) / 2;
  ctx.beginPath();
  for (const linha of RUNAS[simbolo]) {
    linha.forEach(([px, py], i) => {
      const cx = x + largura / 2 + (px - meio) * altura * 0.72;
      const cy = y - py * altura;
      if (i === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    });
  }
  ctx.stroke();
  return largura;
}
