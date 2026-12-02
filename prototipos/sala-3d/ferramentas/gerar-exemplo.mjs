// Gera data/exemplo.json: a era 1 com as entradas reais do app (copiadas uma vez) e
// eras fictícias, determinísticas, para testar várias eras e o transbordo de volumes.
//
// Uso:
//   node ferramentas/gerar-exemplo.mjs --real "%APPDATA%\CodiceDaCampanha\codice_dados.json"
//       copia as entradas reais (só leitura do arquivo do app) para a era 1
//   node ferramentas/gerar-exemplo.mjs
//       mantém a era 1 que já está em data/exemplo.json e refaz as fictícias
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const destino = join(raiz, 'data', 'exemplo.json');
const i = process.argv.indexOf('--real');

let primeira;
if (i >= 0) {
  const app = JSON.parse(readFileSync(process.argv[i + 1], 'utf8'));
  primeira = app.entries;
} else if (existsSync(destino)) {
  primeira = JSON.parse(readFileSync(destino, 'utf8')).eras[0].entradas;
} else {
  console.error('Sem data/exemplo.json: rode uma vez com --real <arquivo do app>.');
  process.exit(1);
}

// ---------------------------------------------------------------- nomes fictícios
let s = 20261201;
const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
const um = (lista) => lista[Math.floor(rnd() * lista.length)];
const silabas = ['al', 'bar', 'cor', 'dun', 'el', 'fen', 'gal', 'har', 'ith', 'kor', 'lin', 'mor', 'nar', 'or', 'pel', 'quin', 'rath', 'sel', 'thal', 'ur', 'val', 'wyn', 'zar', 'bre', 'dra', 'gwen', 'ma', 'ri', 'ta', 'vor'];
const nomeProprio = (n = 2 + Math.floor(rnd() * 2)) => {
  const p = Array.from({ length: n }, () => um(silabas)).join('');
  return p[0].toUpperCase() + p.slice(1);
};
const fabricar = {
  personagem: () => `${nomeProprio()} ${um(['', 'de ', 'Mão-de-', ''])}${nomeProprio()}`.replace('  ', ' '),
  jogador: () => nomeProprio(),
  local: () => `${um(['Vale de', 'Torre de', 'Ruínas de', 'Porto de', 'Floresta de', 'Passo de', 'Fortaleza de', 'Lago de'])} ${nomeProprio()}`,
  evento: () => `${um(['Queda de', 'Cerco de', 'Pacto de', 'Noite de', 'Coroação de', 'Traição de', 'Peste de', 'Exílio de'])} ${nomeProprio()}`,
  faccao: () => `${um(['Ordem de', 'Irmandade de', 'Casa', 'Círculo de', 'Guilda de', 'Mão de'])} ${nomeProprio()}`,
  item: () => `${um(['Anel de', 'Lâmina de', 'Elmo de', 'Tomo de', 'Cálice de', 'Amuleto de', 'Arco de'])} ${nomeProprio()}`,
  lore: () => `${um(['Da Origem de', 'Do Silêncio de', 'Das Três Luas de', 'Do Juramento de', 'Da Canção de', 'Dos Mortos de'])} ${nomeProprio()}`,
};
const resumos = {
  personagem: 'Figura de passagem nas crônicas desta era.',
  jogador: 'Aventureiro que caminhou por esta era.',
  local: 'Lugar lembrado nos mapas desta era.',
  evento: 'Acontecimento registrado nas crônicas desta era.',
  faccao: 'Grupo que disputou poder nesta era.',
  item: 'Objeto que passou de mão em mão nesta era.',
  lore: 'Saber antigo, contado em voz baixa.',
};

// quantidades por era (a era 3 testa o transbordo: 430 personagens = 3 volumes)
const plano = [
  { nome: 'Segunda Era', qtd: { personagem: 34, jogador: 4, local: 22, evento: 15, faccao: 6, item: 12, lore: 9 } },
  { nome: 'Terceira Era', qtd: { personagem: 430, jogador: 5, local: 215, evento: 60, faccao: 12, item: 40, lore: 25 } },
  { nome: 'Quarta Era', qtd: { personagem: 8, local: 5, lore: 3 } },
  { nome: 'Quinta Era', qtd: { evento: 410, item: 180, personagem: 70 } },
  { nome: 'Sexta Era', qtd: { lore: 120, faccao: 30, local: 40 } },
  { nome: 'Sétima Era', qtd: { jogador: 6, personagem: 12 } },
  { nome: 'Oitava Era', qtd: { personagem: 2, jogador: 1, local: 3, evento: 1, faccao: 2, item: 1, lore: 1 } },
];

const eras = [{ numero: 1, nome: 'Primeira Era', ficticia: false, entradas: primeira }];
plano.forEach((p, k) => {
  const numero = k + 2;
  const entradas = [];
  let segundos = 0;
  // mistura os temas no tempo, como numa campanha de verdade
  const fila = Object.entries(p.qtd).flatMap(([cat, n]) => Array.from({ length: n }, () => cat));
  for (let a = fila.length - 1; a > 0; a--) {
    const b = Math.floor(rnd() * (a + 1));
    [fila[a], fila[b]] = [fila[b], fila[a]];
  }
  for (const cat of fila) {
    segundos += 1 + Math.floor(rnd() * 3600);
    const data = new Date(Date.UTC(2100 + numero, 0, 1) + segundos * 1000).toISOString();
    entradas.push({
      id: `f${numero}-${entradas.length + 1}`,
      category: cat,
      name: fabricar[cat](),
      summary: resumos[cat],
      tags: [],
      createdAt: data,
    });
  }
  eras.push({ numero, nome: p.nome, ficticia: true, entradas });
});

const saida = {
  descricao: 'Dados de exemplo do protótipo da sala 3D. A era 1 tem as entradas reais do app ' +
    '(cópia, no formato do codice_dados.json); as demais eras são fictícias (ferramentas/gerar-exemplo.mjs).',
  eras,
};
writeFileSync(destino, JSON.stringify(saida, null, 1) + '\n', 'utf8');
console.log(`data/exemplo.json: ${eras.length} eras, ${eras.reduce((s, e) => s + e.entradas.length, 0)} entradas`);
