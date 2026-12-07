// Paginação do livro aberto: node --test (ou npm test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paginar, blocosDoTexto, capitulosParaLivro, separarCapitular, duplaDeParada, ultimaDupla, paginasDaDupla } from '../src/paginacao.js';

// medida falsa: 10 px por caractere (capitular: 30 px)
const medir = (t, estilo) => (estilo === 'capitular' ? 30 : t.length * 10);
const LAYOUT = { largura: 300, linhas: 12, recuo: 20, espacoCapitular: 6 };

const palavras = (n, semente = 1) =>
  Array.from({ length: n }, (_, i) => ['rio', 'ponte', 'névoa', 'lanterna', 'pedra', 'barqueiro', 'cidade'][(i * 7 + semente) % 7]).join(' ');

const capitulo = (titulo, ...textos) => ({ id: titulo, titulo, blocos: textos.map((t) => ({ tipo: 'texto', texto: t })) });

// junta de volta o texto de um capítulo a partir das linhas paginadas
function textoDoCapitulo(r, ic) {
  const partes = [];
  for (const p of r.paginas) {
    for (const l of p.linhas) {
      if (l.capitulo !== ic) continue;
      if (l.tipo === 'capitular') partes.push({ cap: l.texto });
      if (l.tipo === 'texto') partes.push({ palavras: l.palavras, colada: l.colada });
    }
  }
  const out = [];
  for (const x of partes) {
    if (x.cap) out.push(x.cap);
    else {
      x.palavras.forEach((w, i) => {
        if (i === 0 && x.colada) out[out.length - 1] += w;
        else out.push(w);
      });
    }
  }
  return out.join(' ');
}

test('blocos: parágrafos por linha em branco, subtítulo curto sem ponto', () => {
  const b = blocosDoTexto('A Cidade das Pontes\n\nI. Do Princípio\n\nOnde o rio\nse abre em sete braços.\n\nHoje a cidade.');
  assert.deepEqual(b.map((x) => x.tipo), ['subtitulo', 'subtitulo', 'texto', 'texto']);
  assert.equal(b[2].texto, 'Onde o rio se abre em sete braços.');
  assert.deepEqual(blocosDoTexto(''), []);
  // frase curta com ponto final continua sendo texto
  assert.equal(blocosDoTexto('Fala pouco.')[0].tipo, 'texto');
});

test('capítulos do volume: título com numeral do assunto, resumo e crônica', () => {
  const vol = {
    capitulos: [
      { numero: 1, id: 'a', nome: 'Guthos', resumo: 'Um anão.', cronica: ['Primeiro registro.'] },
      { numero: 2, id: 'b', nome: 'Pedravale', resumo: '', cronica: [] },
      { numero: 3, id: 'a', nome: 'Guthos', resumo: 'Outro estado.', cronica: [] },
    ],
  };
  const c = capitulosParaLivro(vol);
  assert.deepEqual(c.map((x) => x.titulo), ['Guthos - I', 'Pedravale - I', 'Guthos - II']);
  assert.deepEqual(c[0].blocos, [{ tipo: 'resumo', texto: 'Um anão.' }, { tipo: 'texto', texto: 'Primeiro registro.' }]);
  assert.deepEqual(c[1].blocos, []);
});

test('capitular: primeira letra, com aspas antes dela', () => {
  assert.deepEqual(separarCapitular('Onde o rio'), { letra: 'O', resto: 'nde o rio' });
  assert.deepEqual(separarCapitular('“Ele disse'), { letra: '“E', resto: 'le disse' });
  assert.deepEqual(separarCapitular('…'), { letra: '', resto: '…' });
});

test('o texto inteiro aparece, na ordem, e cada linha cabe na largura', () => {
  const caps = [capitulo('Pedravale - I', palavras(60), palavras(35, 3)), capitulo('Aldren - I', palavras(120, 5))];
  const r = paginar(caps, LAYOUT, medir);
  caps.forEach((c, ic) => {
    assert.equal(textoDoCapitulo(r, ic), c.blocos.map((b) => b.texto).join(' '));
  });
  for (const p of r.paginas) {
    for (const l of p.linhas) {
      assert.ok(l.linha >= 0 && l.linha < LAYOUT.linhas, `linha ${l.linha} fora da página`);
      if (l.tipo !== 'texto') continue;
      const larg = l.palavras.reduce((s, w) => s + medir(w), 0) + (l.palavras.length - 1) * 10;
      assert.ok(larg <= l.largura, `linha larga demais: ${l.palavras.join(' ')}`);
      assert.equal(l.x + l.largura, LAYOUT.largura);
    }
    // uma linha por vez: nada se sobrepõe
    const usadas = p.linhas.filter((l) => l.tipo !== 'capitular').map((l) => l.linha);
    assert.equal(new Set(usadas).size, usadas.length);
  }
});

test('capítulos correm pelas páginas e cada um começa com o título', () => {
  const caps = [capitulo('A - I', palavras(12)), capitulo('B - I', palavras(12)), capitulo('C - I', palavras(40))];
  const r = paginar(caps, LAYOUT, medir);
  // capítulos curtos dividem a página; o último passa para a página seguinte
  assert.ok(r.escritas >= 2 && r.escritas <= 3, `escritas = ${r.escritas}`);
  assert.ok(r.inicioCapitulo[1] === r.inicioCapitulo[0]);
  // algum capítulo começa no meio de uma página
  assert.ok(r.paginas.some((p) => p.linhas.some((l) => l.tipo === 'titulo' && l.linha > 0)));
  caps.forEach((c, i) => {
    const p = r.paginas[r.inicioCapitulo[i]];
    const t = p.linhas.find((l) => l.tipo === 'titulo' && l.capitulo === i);
    assert.equal(t.texto, c.titulo);
    // o título nunca fica sem pelo menos 3 linhas de texto depois dele, na mesma página
    assert.ok(t.linha + 2 + 3 <= LAYOUT.linhas);
    // e a capitular vem logo depois, na mesma página
    assert.ok(p.linhas.some((l) => l.tipo === 'capitular' && l.capitulo === i && l.linha === t.linha + 2));
  });
});

test('capitular: as linhas ao lado dela ficam recuadas; a 4ª linha volta à margem', () => {
  const r = paginar([capitulo('A - I', palavras(80))], LAYOUT, medir);
  const linhas = r.paginas[0].linhas.filter((l) => l.tipo === 'texto');
  assert.deepEqual(linhas.slice(0, 4).map((l) => l.x), [36, 36, 36, 0]);
  // a palavra que perdeu a letra continua colada à capitular
  assert.equal(linhas[0].colada, true);
});

test('capítulo de uma linha: o título seguinte (e um subtítulo) só começa abaixo da capitular', () => {
  const r = paginar([capitulo('A - I', 'Curto.'), capitulo('B - I', 'Curto também.')], { ...LAYOUT, linhas: 30 }, medir);
  const ls = r.paginas[0].linhas;
  const cap = ls.find((l) => l.tipo === 'capitular' && l.capitulo === 0);
  const tB = ls.find((l) => l.tipo === 'titulo' && l.capitulo === 1);
  // as 3 linhas da capitular, 1 em branco, o título
  assert.equal(tB.linha, cap.linha + 3 + 1);
  const r2 = paginar([{ titulo: 'A - I', blocos: [{ tipo: 'texto', texto: 'Curto.' }, { tipo: 'subtitulo', texto: 'II. Dos Dias' }] }], { ...LAYOUT, linhas: 30 }, medir);
  const c2 = r2.paginas[0].linhas.find((l) => l.tipo === 'capitular');
  assert.equal(r2.paginas[0].linhas.find((l) => l.tipo === 'subtitulo').linha, c2.linha + 3 + 1);
});

test('recuo de parágrafo, menos no primeiro e depois de subtítulo; última linha sem justificar', () => {
  const cap = {
    titulo: 'A - I',
    blocos: [
      { tipo: 'texto', texto: palavras(40) },
      { tipo: 'texto', texto: palavras(20) },
      { tipo: 'subtitulo', texto: 'II. Dos Dias' },
      { tipo: 'texto', texto: palavras(20) },
    ],
  };
  const r = paginar([cap], { ...LAYOUT, linhas: 60 }, medir);
  const ls = r.paginas[0].linhas;
  const iSub = ls.findIndex((l) => l.tipo === 'subtitulo');
  // primeira linha do 2º parágrafo: recuo de 20 px
  const primeirasDoSegundo = ls.filter((l) => l.tipo === 'texto' && l.x === 20);
  assert.equal(primeirasDoSegundo.length, 1);
  // depois do subtítulo, sem recuo
  assert.equal(ls[iSub + 1].x, 0);
  // a última linha de cada parágrafo não é justificada; as outras são
  const ultimas = ls.filter((l, i) => l.tipo === 'texto' && (ls[i + 1]?.tipo !== 'texto' || ls[i + 1]?.x === 20));
  assert.ok(ultimas.every((l) => !l.justificar));
  assert.ok(ls.filter((l) => l.tipo === 'texto' && l.justificar).length > 5);
});

test('página em branco depois da última escrita; dupla onde o livro para', () => {
  const r = paginar([capitulo('A - I', palavras(100))], LAYOUT, medir);
  assert.equal(r.paginas.length, r.escritas + 1);
  assert.equal(r.paginas.at(-1).branca, true);
  assert.equal(r.paginas.at(-1).linhas.length, 0);
  // páginas 1, 2, 3 escritas: para na dupla 1 (páginas 2 e 3); a 4 (branca) está na dupla 2
  assert.equal(duplaDeParada(3), 1);
  assert.deepEqual(paginasDaDupla(1), { esquerda: 2, direita: 3 });
  assert.equal(ultimaDupla(3), 2);
  // 2 escritas: para na dupla 1, com a página em branco (3) ao lado
  assert.equal(duplaDeParada(2), 1);
  assert.equal(ultimaDupla(2), 1);
  // livro vazio: só a página em branco, à direita da guarda
  const vazio = paginar([], LAYOUT, medir);
  assert.equal(vazio.escritas, 0);
  assert.equal(vazio.paginas.length, 1);
  assert.equal(duplaDeParada(0), 0);
});

test('palavra maior que a linha é cortada em pedaços que cabem', () => {
  const r = paginar([capitulo('A - I', 'curta ' + 'x'.repeat(70) + ' fim')], LAYOUT, medir);
  const ls = r.paginas.flatMap((p) => p.linhas).filter((l) => l.tipo === 'texto');
  for (const l of ls) assert.ok(l.palavras.join(' ').length * 10 <= l.largura);
  // (o "c" de "curta" foi para a capitular)
  assert.equal(ls.flatMap((l) => l.palavras).join(''), 'urta' + 'x'.repeat(70) + 'fim');
});

test('determinística', () => {
  const caps = [capitulo('A - I', palavras(90)), capitulo('B - I', palavras(50, 2))];
  assert.deepEqual(paginar(caps, LAYOUT, medir), paginar(caps, LAYOUT, medir));
});
