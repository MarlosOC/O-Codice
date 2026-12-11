// Lógica pura do acervo (sem three.js): transforma eras e entradas em volumes e decide
// onde cada volume fica na estante. Testada em tests/acervo.test.mjs.
//
// Regras (pedido da Fase 2):
// - cada entrada é um capítulo; cada tema (categoria) de cada era tem seus volumes;
// - um volume comporta até CAPITULOS_POR_VOLUME capítulos; a entrada seguinte abre o
//   próximo volume do mesmo tema (em ordem de criação);
// - dentro de cada era, os volumes ficam agrupados por tema, numa ordem configurável;
// - o tamanho do volume é fixo por tema (não engrossa com os capítulos).

export const CAPITULOS_POR_VOLUME = 200;

// Tabela dos temas, do maior para o menor. Medidas em metros: altura, espessura (lombada),
// profundidade (largura da capa). A ordem na prateleira é outra coisa: ver ORDENS_TEMAS.
// Tamanhos (decididos com o usuário, pela imagem referencias/livros/livros-1.jpg):
// personagens, jogadores e facções médios e iguais; locais o mais alto e um pouco mais largo;
// lore um pouco maior que os médios e o mais grosso; eventos e itens menores e mais finos.
// couro: mediana da capa de cada referência (referencias/livros/<tipo>.jpg); desgaste: o tom
// do couro gasto nas quinas e na lombada (nas fotos, o couro gasto puxa para o castanho claro).
// emblema: ícone da categoria no app (public/emblemas, copiado de assets/svg).
// titulo: linhas do título na lombada (os longos com hífen, em duas linhas).
// etiqueta (opcional): cor de uma etiqueta de couro escuro atrás do título, para o ouro se ler
// sobre couro claro (decidido com o usuário: só em Eventos).
export const TEMAS = [
  { chave: 'local', rotulo: 'Locais', titulo: ['LOCAIS'], altura: 0.325, espessura: 0.058, profundidade: 0.245, couro: '#26352a', desgaste: '#7d7a52', emblema: 'cat_local' },
  { chave: 'lore', rotulo: 'Lore', titulo: ['LORE'], altura: 0.305, espessura: 0.072, profundidade: 0.23, couro: '#432836', desgaste: '#8f6a6e', emblema: 'cat_lore' },
  { chave: 'faccao', rotulo: 'Facções', titulo: ['FACÇÕES'], altura: 0.285, espessura: 0.055, profundidade: 0.215, couro: '#1b2338', desgaste: '#86704e', emblema: 'cat_faccao' },
  { chave: 'personagem', rotulo: 'Personagens', titulo: ['PERSO-', 'NAGENS'], altura: 0.285, espessura: 0.055, profundidade: 0.215, couro: '#5a2a33', desgaste: '#a0705e', emblema: 'cat_personagem' },
  { chave: 'jogador', rotulo: 'Personagens de Jogadores', titulo: ['JOGA-', 'DORES'], altura: 0.285, espessura: 0.055, profundidade: 0.215, couro: '#1c4448', desgaste: '#8a7258', emblema: 'cat_jogador' },
  { chave: 'evento', rotulo: 'Eventos', titulo: ['EVEN-', 'TOS'], altura: 0.25, espessura: 0.044, profundidade: 0.19, couro: '#9a6820', desgaste: '#d4a052', emblema: 'cat_evento', etiqueta: '#3a1c14' },
  { chave: 'item', rotulo: 'Itens', titulo: ['ITENS'], altura: 0.25, espessura: 0.044, profundidade: 0.19, couro: '#6e4128', desgaste: '#b08050', emblema: 'cat_item' },
];
export const TEMA = Object.fromEntries(TEMAS.map((t) => [t.chave, t]));
export const TEMA_PADRAO = 'personagem'; // categoria desconhecida cai aqui (como no app)

// Ordens dos grupos de tema dentro de cada era (da esquerda para a direita). Como o tamanho
// é fixo por tema, a ordem define o perfil da fileira de livros.
export const ORDENS_TEMAS = {
  // do maior para o menor: os degraus descem sempre para o mesmo lado ("escada")
  tamanho: ['local', 'lore', 'faccao', 'personagem', 'jogador', 'evento', 'item'],
  // alturas alternadas: zigue-zague irregular, como numa estante de verdade
  alternado: ['lore', 'personagem', 'local', 'evento', 'faccao', 'jogador', 'item'],
  // altos nas pontas, baixos no meio, como livros entre dois tomos grandes
  vale: ['lore', 'faccao', 'personagem', 'evento', 'item', 'jogador', 'local'],
  // baixos nas pontas, altos no meio
  arco: ['evento', 'personagem', 'local', 'lore', 'faccao', 'jogador', 'item'],
};

export function romano(n) {
  const tabela = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '';
  for (const [v, r] of tabela) while (n >= v) { s += r; n -= v; }
  return s;
}

function quando(e) {
  return e.createdAt || e.updatedAt || '';
}

// Volumes de uma era, na ordem da prateleira (tema a tema, volume a volume).
export function volumesDaEra(era, { capitulosPorVolume = CAPITULOS_POR_VOLUME, ordemTemas = ORDENS_TEMAS.tamanho } = {}) {
  const porTema = new Map(TEMAS.map((t) => [t.chave, []]));
  for (const e of era.entradas || []) {
    const chave = TEMA[e.category] ? e.category : TEMA_PADRAO;
    porTema.get(chave).push(e);
  }
  const volumes = [];
  // temas fora da lista de ordem (se houver) vão para o fim, na ordem da tabela
  const ordem = [...ordemTemas, ...TEMAS.map((t) => t.chave).filter((k) => !ordemTemas.includes(k))];
  for (const t of ordem.map((k) => TEMA[k]).filter(Boolean)) {
    // ordem de criação; o índice original desempata (sort é estável)
    const entradas = porTema.get(t.chave).slice().sort((a, b) => (quando(a) < quando(b) ? -1 : quando(a) > quando(b) ? 1 : 0));
    // na era atual (era.atual), cada tema tem ao menos um livro, mesmo em branco: é onde se
    // escreve o primeiro capítulo dele (um códice novo começa com uma estante de livros em branco)
    if (!entradas.length && era.atual) {
      volumes.push({ id: `${era.numero}-${t.chave}-1`, era: era.numero, nomeEra: era.nome, tema: t.chave, rotuloTema: t.rotulo, numero: 1, titulo: `${t.rotulo}, volume ${romano(1)}`, capitulos: [], cheio: false });
      continue;
    }
    for (let i = 0; i < entradas.length; i += capitulosPorVolume) {
      const capitulos = entradas.slice(i, i + capitulosPorVolume);
      const numero = i / capitulosPorVolume + 1;
      volumes.push({
        id: `${era.numero}-${t.chave}-${numero}`,
        era: era.numero,
        nomeEra: era.nome,
        tema: t.chave,
        rotuloTema: t.rotulo,
        numero,
        titulo: `${t.rotulo}, volume ${romano(numero)}`,
        // cronica: os textos do registro (log) da inscrição, na ordem; o livro aberto os mostra
        // assunto: o mesmo para "Guthos - I" e "Guthos - II" (campo opcional dos capítulos
        // escritos no livro); entrada: a própria inscrição (correções e rasuras)
        capitulos: capitulos.map((e, k) => ({ numero: i + k + 1, id: e.id, assunto: e.assunto || e.id, nome: e.name, resumo: e.summary || '', apelidos: e.aliases || [], cronica: (e.log || []).map((l) => l.text || '').filter(Boolean), entrada: e })),
        cheio: capitulos.length >= capitulosPorVolume,
      });
    }
  }
  return volumes;
}

// Ordem das eras nas metades de prateleira: lista de códigos "<nível><lado>", com o nível
// contado de cima (1) para baixo (6) e o lado E (esquerda) ou D (direita).
// Posição i da lista = era i+1.
export const ORDENS_ERAS = {
  'linha-a-linha': ['1E', '1D', '2E', '2D', '3E', '3D', '4E', '4D', '5E', '5D', '6E', '6D'],
  'coluna-esquerda-primeiro': ['1E', '2E', '3E', '4E', '5E', '6E', '1D', '2D', '3D', '4D', '5D', '6D'],
  'de-baixo-para-cima': ['6E', '6D', '5E', '5D', '4E', '4D', '3E', '3D', '2E', '2D', '1E', '1D'],
};

export function codigoMetade(m) {
  return `${m.nivel + 1}${m.lado === 'esquerda' ? 'E' : 'D'}`;
}

// Distribui os volumes de cada era na sua metade de prateleira.
// metades: [{ nivel, lado, x0, x1, yPiso, zFrente }] (de estante.js)
// Devolve { livros: [{ volume, tema, x, y, z, ... }], avisos: [texto] }.
export function arrumar(eras, metades, ordem, opcoes = {}) {
  // ordemTemasPorEra: { [número da era]: [temas] } — arrumação feita à mão (sobrepõe ordemTemas)
  const { margem = 0.02, folga = 0.003, entreTemas = 0.025, recuo = 0.012, ordemTemas, ordemTemasPorEra = {} } = opcoes;
  const porCodigo = new Map(metades.map((m) => [codigoMetade(m), m]));
  const livros = [];
  const avisos = [];
  const eraPorNumero = new Map(eras.map((e) => [e.numero, e]));
  ordem.forEach((codigo, i) => {
    const era = eraPorNumero.get(i + 1);
    if (!era) return;
    const m = porCodigo.get(codigo);
    if (!m) {
      avisos.push(`Era ${era.numero}: metade "${codigo}" não existe na estante.`);
      return;
    }
    let x = m.x0 + margem;
    let temaAnterior = null;
    for (const v of volumesDaEra(era, { ordemTemas: ordemTemasPorEra[era.numero] || ordemTemas })) {
      const t = TEMA[v.tema];
      if (temaAnterior && temaAnterior !== v.tema) x += entreTemas;
      temaAnterior = v.tema;
      if (x + t.espessura > m.x1 - margem) {
        avisos.push(`Era ${era.numero}: não cabem todos os volumes na metade ${codigo}; ${v.titulo} e os seguintes ficaram de fora.`);
        break;
      }
      livros.push({
        volume: v,
        tema: t,
        metade: codigo,
        x: x + t.espessura / 2,
        y: m.yPiso + t.altura / 2,
        z: m.zFrente - recuo - t.profundidade / 2,
      });
      x += t.espessura + folga;
    }
  });
  return { livros, avisos };
}

// Arrumação à mão: depois de arrastar o grupo 	ema e soltá-lo com o centro em xSolto,
// devolve a nova ordem dos grupos. centros: { tema: x do centro do grupo } (todos os grupos
// presentes na era). Grupos sem posição conhecida ficam na ordem em que estavam.
export function reordenarTemas(ordemAtual, centros, tema, xSolto) {
  const pos = { ...centros, [tema]: xSolto };
  const presentes = ordemAtual.filter((t) => t in pos);
  const ausentes = ordemAtual.filter((t) => !(t in pos));
  const novos = [...presentes].sort((a, b) => pos[a] - pos[b] || presentes.indexOf(a) - presentes.indexOf(b));
  return [...novos, ...ausentes];
}