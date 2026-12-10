// Gera data/exemplo.json: oito eras fictícias, determinísticas, para testar várias eras e o
// transbordo de volumes. A era 1 vem de ferramentas/primeira-era-ficticia.json: poucas
// entradas completas, no formato do codice_dados.json (laços, crônica, ficha de jogador).
//
// Uso:
//   node ferramentas/gerar-exemplo.mjs
//   node ferramentas/gerar-exemplo.mjs --real "%APPDATA%\CodiceDaCampanha\codice_dados.json"
//       põe as entradas REAIS do app na era 1 (só lê o arquivo do app). Só para olhar no
//       próprio computador: o repositório é público, NÃO faça commit do resultado.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const destino = join(raiz, 'data', 'exemplo.json');
const i = process.argv.indexOf('--real');
const real = i >= 0;

const primeira = real
  ? JSON.parse(readFileSync(process.argv[i + 1], 'utf8')).entries
  : JSON.parse(readFileSync(join(raiz, 'ferramentas', 'primeira-era-ficticia.json'), 'utf8'));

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

const eras = [{ numero: 1, nome: 'Primeira Era', ficticia: !real, entradas: primeira }];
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

// ---------------------------------------------------------------- laços (para a Teia)
// Gerados depois e com outro sorteio: os nomes e as datas acima não mudam. Cada era ganha
// laços tipados (locais dentro de locais, facções e personagens que residem, membros,
// aliados, inimigos, eventos e participantes, donos de itens, lore ligado) e algumas
// crônicas curtas que citam outra inscrição ou dividem sessões: os laços sugeridos.
let s2 = 20261210;
const rnd2 = () => ((s2 = (s2 * 1103515245 + 12345) % 2147483648) / 2147483648);
// sorteio com preferência pelos primeiros (dá "centros" com muitos laços)
const preferido = (lista) => lista[Math.floor(lista.length * rnd2() ** 1.8)];
const qualquer = (lista) => lista[Math.floor(rnd2() * lista.length)];
const laco = (de, para, type) => {
  if (!para || para === de) return;
  de.related ||= [];
  if (de.related.some((r) => r.name === para.name && r.category === para.category)) return;
  de.related.push({ name: para.name, category: para.category, ...(type ? { type } : {}) });
};
function lacosDaEra(entradas) {
  const por = (c) => entradas.filter((e) => e.category === c);
  const [L, F, P, J, V, I, R] = ['local', 'faccao', 'personagem', 'jogador', 'evento', 'item', 'lore'].map(por);
  L.forEach((l, i) => i > 0 && rnd2() < 0.6 && laco(l, preferido(L.slice(0, i)), 'localizado'));
  for (const f of F) if (L.length && rnd2() < 0.8) laco(f, preferido(L), 'reside');
  for (const p of P) {
    if (L.length && rnd2() < 0.55) laco(p, preferido(L), 'reside');
    if (F.length && rnd2() < 0.35) laco(p, preferido(F), 'membro');
    if (P.length > 1 && rnd2() < 0.3) laco(p, preferido(P), qualquer(['aliado', 'aliado', 'familia', 'inimigo', null]));
  }
  if (F.length && P.length) for (const f of F) if (rnd2() < 0.5) laco(preferido(P), f, 'lidera');
  J.forEach((j, i) => J.slice(i + 1).forEach((k) => rnd2() < 0.6 && laco(j, k, 'aliado')));
  for (const v of V) {
    if (L.length && rnd2() < 0.85) laco(v, preferido(L), 'ocorreu');
    const n = 1 + Math.floor(rnd2() * 3);
    for (let k = 0; k < n; k++) {
      const quem = J.length && rnd2() < 0.3 ? qualquer(J) : P.length ? preferido(P) : null;
      if (quem) laco(quem, v, 'participou');
    }
  }
  for (const it of I) {
    const r = rnd2();
    if (r < 0.6 && (P.length || J.length)) laco(J.length && rnd2() < 0.3 ? qualquer(J) : preferido(P.length ? P : J), it, 'possui');
    else if (r < 0.9 && L.length) laco(it, preferido(L), 'localizado');
  }
  const alvosLore = [...L, ...F, ...P];
  for (const r of R) {
    const n = rnd2() < 0.5 ? 1 : 2;
    for (let k = 0; k < n && alvosLore.length; k++) laco(r, preferido(alvosLore), null);
  }
}
// laços sugeridos plantados: [era, [quem cita, quem é citado, texto com {nome}] ...,
// [par que divide duas sessões]]; as sessões não se repetem entre os casos da mesma era
const CITACOES = [
  'Na estrada, ouviu-se falar de {nome} pela primeira vez.',
  'Uma carta de selo partido trazia o nome de {nome}.',
  'Os anciãos ainda discutem o que {nome} teria a ver com isso.',
];
function plantarSugestoes(era, { mencoes = 0, sessoes = 0 }) {
  const ligados = new Set();
  for (const e of era.entradas) for (const r of e.related || []) {
    const alvo = era.entradas.find((x) => x.name === r.name && x.category === r.category);
    if (alvo) ligados.add([e.id, alvo.id].sort().join('|'));
  }
  const livres = (a, b) => a !== b && !ligados.has([a.id, b.id].sort().join('|'));
  let sessao = 11;
  for (let k = 0; k < mencoes; k++) {
    let a, b;
    do {
      a = qualquer(era.entradas);
      b = qualquer(era.entradas);
    } while (!livres(a, b) || a.log || b.log);
    a.log = [{ session: `Sessão ${sessao++}`, text: CITACOES[k % CITACOES.length].replace('{nome}', b.name) }];
    ligados.add([a.id, b.id].sort().join('|'));
  }
  for (let k = 0; k < sessoes; k++) {
    let a, b;
    do {
      a = qualquer(era.entradas);
      b = qualquer(era.entradas);
    } while (!livres(a, b) || a.log || b.log);
    const s1 = `Sessão ${sessao++}`, s3 = `Sessão ${sessao++}`;
    a.log = [{ session: s1, text: 'Chegou ao conselho com uma escolta pequena e poucas palavras.' }, { session: s3, text: 'Partiu antes do amanhecer, sem se despedir.' }];
    b.log = [{ session: s1, text: 'Falou no conselho, para espanto de todos.' }, { session: s3, text: 'Foi visto no cais na mesma madrugada.' }];
  }
}
const PLANTIO = { 2: { mencoes: 2, sessoes: 1 }, 7: { mencoes: 1 }, 8: { mencoes: 2, sessoes: 1 } };
for (const era of eras) {
  if (era.numero === 1) continue; // a primeira era tem os laços escritos à mão (ou os reais)
  lacosDaEra(era.entradas);
  if (PLANTIO[era.numero]) plantarSugestoes(era, PLANTIO[era.numero]);
}

const saida = {
  descricao: real
    ? 'Dados de exemplo do protótipo da sala 3D. A era 1 tem as entradas REAIS do app: não faça commit.'
    : 'Dados de exemplo do protótipo da sala 3D, todos fictícios (ferramentas/gerar-exemplo.mjs). ' +
      'A era 1 tem poucas entradas completas, no formato do codice_dados.json.',
  eras,
};
writeFileSync(destino, JSON.stringify(saida, null, 1) + '\n', 'utf8');
console.log(`data/exemplo.json: ${eras.length} eras, ${eras.reduce((s, e) => s + e.entradas.length, 0)} entradas`);
