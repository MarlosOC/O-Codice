// Rasura: o risco feito à mão por cima de uma palavra (lógica pura; testada em
// tests/escrita.test.mjs). Ziguezague fechado que vai e (quase sempre) volta sobre a área da
// palavra, com traços de espessura e inclinação variáveis, e às vezes um traço por cima de tudo. A forma sai de uma
// semente fixa por rasura: é sempre a mesma ao reabrir o livro.
//
// rabisco(largura, altura, semente) -> [{ x0, y0, x1, y1, espessura }], em px, com y para
// baixo: 0 = o alto da palavra, altura = a linha de base. A espessura é relativa à altura.

function gerador(semente) {
  let a = semente >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rabisco(largura, altura, semente) {
  const r = gerador(semente);
  const tracos = [];
  const folga = altura * 0.15; // o risco passa um pouco das pontas da palavra
  const x0 = -folga * (0.4 + r() * 0.6);
  const x1 = largura + folga * (0.4 + r() * 0.6);
  // passo do ziguezague: curto (risco fechado), um pouco diferente a cada rasura
  const passo = altura * (0.2 + r() * 0.12);
  // inclinação geral (a mão puxa o traço para a direita) e quanto ela varia de um traço a outro
  const incl = altura * (0.12 + r() * 0.25);
  const espBase = 0.12 + r() * 0.05;
  // uma passada do ziguezague, de "de" até "ate" (ida: para a direita; volta: para a esquerda)
  function passada(de, ate, alto0, alto1, baixo0, baixo1) {
    const dir = Math.sign(ate - de);
    let x = de;
    let emCima = r() < 0.5;
    let y = emCima ? altura * (alto0 + r() * (alto1 - alto0)) : altura * (baixo0 + r() * (baixo1 - baixo0));
    for (let n = 0; n < 400; n++) {
      const prox = x + dir * passo * (0.75 + r() * 0.5);
      emCima = !emCima;
      const ny = emCima ? altura * (alto0 + r() * (alto1 - alto0)) : altura * (baixo0 + r() * (baixo1 - baixo0));
      // a subida puxa mais para o lado em que a mão vai que a descida
      const desvio = dir * (emCima ? incl * (0.6 + r() * 0.8) : -incl * r() * 0.4);
      const fim = dir > 0 ? Math.min(x1 + folga * 0.3, prox + desvio * 0.3) : Math.max(x0 - folga * 0.3, prox + desvio * 0.3);
      tracos.push({ x0: x, y0: y, x1: fim, y1: ny, espessura: espBase * (0.7 + r() * 0.6) });
      x = fim;
      y = ny;
      if (dir > 0 ? prox >= ate : prox <= ate) break;
    }
  }
  passada(x0, x1, 0.06, 0.26, 0.72, 0.98);
  // e volta por cima, com a mão mais solta (quase sempre)
  if (r() < 0.8) passada(x1, x0, 0.12, 0.38, 0.6, 0.9);
  // às vezes, um traço comprido por cima de tudo, levemente torto
  if (r() < 0.55) {
    const ym = altura * (0.4 + r() * 0.25);
    const tort = altura * (r() - 0.5) * 0.3;
    tracos.push({ x0, y0: ym - tort, x1, y1: ym + tort, espessura: espBase * (0.8 + r() * 0.5) });
  }
  return tracos;
}
