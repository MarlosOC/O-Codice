// Uma campanha fictícia no formato do codice_dados.json do app, para a constelação: locais
// em regiões, facções com líderes, personagens que moram, servem, se aliam e se odeiam,
// eventos com participantes, itens, lore e os PJs (terra natal e filiações). Determinística
// pela semente; ?estrelas=500 gera uma maior para medir o desempenho. Sem DOM nem three.js.

function semente(s) {
  // mulberry32
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SILABAS = ['al', 'bar', 'cor', 'dun', 'el', 'fen', 'gal', 'har', 'ith', 'kor', 'lin', 'mor', 'nar', 'or', 'pel', 'quin', 'rath', 'sel', 'thal', 'ur', 'val', 'wyn', 'zar', 'bre', 'dra', 'gwen', 'ma', 'ri', 'ta', 'vor', 'ys', 'aen'];
const PREFIXOS = {
  local: ['Vale de', 'Torre de', 'Ruínas de', 'Porto de', 'Floresta de', 'Passo de', 'Fortaleza de', 'Lago de', 'Colinas de', 'Ponte de'],
  regiao: ['Reino de', 'Marca de', 'Terras de', 'Ducado de'],
  evento: ['Queda de', 'Cerco de', 'Pacto de', 'Noite de', 'Coroação de', 'Traição de', 'Peste de', 'Exílio de', 'Batalha de'],
  faccao: ['Ordem de', 'Irmandade de', 'Casa', 'Círculo de', 'Guilda de', 'Mão de'],
  item: ['Anel de', 'Lâmina de', 'Elmo de', 'Tomo de', 'Cálice de', 'Amuleto de', 'Arco de', 'Coroa de'],
  lore: ['Da Origem de', 'Do Silêncio de', 'Das Três Luas de', 'Do Juramento de', 'Da Canção de', 'Dos Mortos de'],
};
const RESUMOS = {
  local: 'Lugar lembrado nos mapas e nas canções.',
  evento: 'Acontecimento registrado nas crônicas.',
  faccao: 'Gente unida por um juramento antigo.',
  personagem: 'Figura que cruzou o caminho dos aventureiros.',
  jogador: 'Aventureiro desta campanha.',
  item: 'Objeto de valor e de história.',
  lore: 'Saber antigo, contado à meia-voz.',
};

/** Dados no formato do app: { title, entries: [...], dismissed_suggestions: [] }.
 *  n: quantas entradas (no mínimo 30). */
export function gerarCampanha({ n = 90, semente: s = 20261210 } = {}) {
  const rnd = semente(s);
  const um = (lista) => lista[Math.floor(rnd() * lista.length)];
  const chance = (p) => rnd() < p;
  const usados = new Set();
  const proprio = () => {
    for (;;) {
      const p = Array.from({ length: 2 + Math.floor(rnd() * 2) }, () => um(SILABAS)).join('');
      const nome = p[0].toUpperCase() + p.slice(1);
      if (!usados.has(nome)) return usados.add(nome), nome;
    }
  };
  const nomes = {
    local: () => `${um(PREFIXOS.local)} ${proprio()}`,
    regiao: () => `${um(PREFIXOS.regiao)} ${proprio()}`,
    evento: () => `${um(PREFIXOS.evento)} ${proprio()}`,
    faccao: () => `${um(PREFIXOS.faccao)} ${proprio()}`,
    item: () => `${um(PREFIXOS.item)} ${proprio()}`,
    lore: () => `${um(PREFIXOS.lore)} ${proprio()}`,
    personagem: () => `${proprio()} ${proprio()}`,
    jogador: () => proprio(),
  };

  n = Math.max(30, n);
  const regioes = Math.max(3, Math.round(n / 30));
  const quantos = {
    jogador: Math.min(6, 3 + Math.floor(n / 60)),
    faccao: Math.max(3, Math.round(n * 0.07)),
    evento: Math.round(n * 0.12),
    item: Math.round(n * 0.1),
    lore: Math.round(n * 0.06),
  };
  quantos.local = Math.round(n * 0.2) - regioes;
  quantos.personagem = n - regioes - Object.values(quantos).reduce((s1, v) => s1 + v, 0);

  const entradas = [];
  let id = 0;
  let minuto = 0;
  const nova = (categoria, regiao, nome = nomes[categoria]()) => {
    id++;
    minuto += 7;
    const data = new Date(Date.UTC(2100, 0, 1, 15, minuto)).toISOString().replace('Z', '000');
    const e = {
      id: `t${String(id).padStart(5, '0')}`,
      category: categoria,
      name: nome,
      summary: RESUMOS[categoria],
      tags: [],
      related: [],
      log: [],
      createdAt: data,
      updatedAt: data,
    };
    entradas.push(e);
    return { e, regiao };
  };
  const laco = (de, para, tipo) => {
    if (de.e === para.e || de.e.related.some((r) => r.name === para.e.name)) return;
    de.e.related.push(tipo ? { name: para.e.name, category: para.e.category, type: tipo } : { name: para.e.name, category: para.e.category });
  };
  // escolhe de preferência na mesma região: a constelação ganha aglomerados
  const daRegiao = (lista, r, p = 0.78) => {
    const perto = lista.filter((x) => x.regiao === r);
    return perto.length && chance(p) ? um(perto) : um(lista);
  };

  const R = Array.from({ length: regioes }, (_, r) => nova('local', r, nomes.regiao()));
  const locais = Array.from({ length: quantos.local }, (_, k) => nova('local', k % regioes));
  for (const l of locais) laco(l, R[l.regiao], 'localizado');
  const todosLocais = [...R, ...locais];
  const faccoes = Array.from({ length: quantos.faccao }, (_, k) => nova('faccao', k % regioes));
  for (const f of faccoes) if (chance(0.6)) laco(f, daRegiao(locais, f.regiao, 0.9), 'reside');
  const pessoas = Array.from({ length: quantos.personagem }, () => nova('personagem', Math.floor(rnd() * regioes)));
  for (const p of pessoas) {
    if (chance(0.7)) laco(p, daRegiao(locais, p.regiao), 'reside');
    if (chance(0.5)) laco(p, daRegiao(faccoes, p.regiao), 'membro');
    if (chance(0.3)) laco(p, daRegiao(pessoas, p.regiao), um(['aliado', 'aliado', 'familia']));
    if (chance(0.14)) laco(p, um(pessoas), 'inimigo');
    if (chance(0.1)) laco(p, um(pessoas), null);
  }
  faccoes.forEach((f, k) => laco(pessoas[k % pessoas.length], f, 'lidera'));
  R.forEach((r, k) => laco(pessoas[(k * 7 + 3) % pessoas.length], r, 'governa'));
  const pjs = Array.from({ length: quantos.jogador }, () => nova('jogador', 0));
  const eventos = Array.from({ length: quantos.evento }, (_, k) => nova('evento', k % regioes));
  for (const ev of eventos) {
    laco(ev, daRegiao(todosLocais, ev.regiao, 0.9), 'ocorreu');
    const quem = 1 + Math.floor(rnd() * 3);
    for (let q = 0; q < quem; q++) laco(daRegiao(pessoas, ev.regiao), ev, 'participou');
  }
  const itens = Array.from({ length: quantos.item }, (_, k) => nova('item', k % regioes));
  for (const it of itens) {
    if (chance(0.75)) laco(daRegiao(pessoas, it.regiao), it, 'possui');
    else laco(it, daRegiao(todosLocais, it.regiao), 'localizado');
  }
  const lores = Array.from({ length: quantos.lore }, (_, k) => nova('lore', k % regioes));
  for (const lo of lores) {
    laco(lo, chance(0.5) ? daRegiao(faccoes, lo.regiao) : daRegiao(todosLocais, lo.regiao), null);
    if (chance(0.4)) laco(lo, um(eventos), null);
  }

  // PJs: terra natal e filiações (uma encerrada), aliados entre si, eventos e um item cada
  pjs.forEach((p, k) => {
    p.e.pj = {
      raca: um(['Anão', 'Elfo', 'Humano', 'Meio-Elfo', 'Halfling']),
      classe: um(['Bardo', 'Clérigo', 'Guerreiro', 'Ladino', 'Mago', 'Ranger']),
      nascimento: um(locais).e.name,
      historia: '',
      filiacoes: [
        { name: um(faccoes).e.name, category: 'faccao', desde: 'Sessão 1' },
        ...(k % 2 ? [{ name: um(faccoes).e.name, category: 'faccao', desde: 'Sessão 2', ate: 'Sessão 5' }] : []),
      ],
    };
    laco(p, pjs[(k + 1) % pjs.length], 'aliado');
    for (let q = 0; q < 3; q++) laco(p, um(eventos), 'participou');
    if (k < itens.length) laco(p, itens[k], 'possui');
  });

  // crônica: um registro por entrada, nas sessões da campanha
  const sessoes = Math.max(8, Math.round(n / 8));
  for (const e of entradas) {
    e.log.push({ session: `Sessão ${1 + Math.floor(rnd() * sessoes)}`, text: `${e.name}: ${e.summary}` });
  }
  return { title: 'Campanha de exemplo', entries: entradas, dismissed_suggestions: [] };
}
