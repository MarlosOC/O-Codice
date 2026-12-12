// Kit de interface "Arcano Luminoso" (estilos em ui/componentes.css; cores e fontes em
// ui/tema-arcano.css). Tudo é <button> de verdade, com o foco igual ao hover; botão só de
// ícone sempre com aria-label. Textos sempre por textContent (os nomes vêm dos dados).
//
// - filete(lado) / ornar(painel): o ornamento dourado no topo e na base dos painéis
// - itemDeMenu(texto, fn): o item do menu de pausa
// - botao(texto, fn, { variante, icone, rotulo, dica }): normal, principal, ícone, leve
// - losango(): o separador
// - confirmar({ titulo, frase, itens, recusar, aprovar }): o DialogoDeConfirmacao (Promise)
// - barraDoLivro({ ... }): a barra do livro aberto
// - classeDaCategoria(chave): 'cat-personagem' etc. (a cor vem do tema)
// (a EtiquetaDeObjeto e a Busca moram em interface.js, que já desenhava rótulos e busca)

const SVG = 'http://www.w3.org/2000/svg';

function no(tag, classe, ...conteudo) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  for (const c of conteudo) {
    if (c === undefined || c === null || c === false) continue;
    e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return e;
}

function svg(tag, atributos = {}, ...filhos) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
  e.append(...filhos);
  return e;
}

// ---------------------------------------------------------------- categorias
const CATEGORIAS = ['personagem', 'jogador', 'local', 'evento', 'faccao', 'item', 'lore'];
export const classeDaCategoria = (chave) => (CATEGORIAS.includes(chave) ? `cat-${chave}` : 'cat-nenhuma');

// ---------------------------------------------------------------- filete
/** Filete dourado com um losango no centro (o ciano dentro do dourado) e pontos nas pontas. */
export function filete(lado = 'topo') {
  const s = svg('svg', { class: `arc-filete arc-filete-${lado}`, viewBox: '0 0 320 18', 'aria-hidden': 'true', focusable: 'false' });
  s.append(
    svg('line', { class: 'arc-filete-linha', x1: 10, y1: 9, x2: 146, y2: 9 }),
    svg('line', { class: 'arc-filete-linha', x1: 174, y1: 9, x2: 310, y2: 9 }),
    svg('circle', { class: 'arc-filete-ponto', cx: 4, cy: 9, r: 1.8 }),
    svg('circle', { class: 'arc-filete-ponto', cx: 316, cy: 9, r: 1.8 }),
    svg('circle', { class: 'arc-filete-ponto', cx: 139, cy: 9, r: 1.1 }),
    svg('circle', { class: 'arc-filete-ponto', cx: 181, cy: 9, r: 1.1 }),
    svg('polygon', { class: 'arc-filete-losango', points: '160,1 168,9 160,17 152,9' }),
    svg('polygon', { class: 'arc-filete-runa', points: '160,5.2 163.8,9 160,12.8 156.2,9' })
  );
  return s;
}

/** Põe os dois filetes (topo e base) num painel. */
export function ornar(painel) {
  painel.classList.add('arc-ornado');
  painel.append(filete('topo'), filete('base'));
  return painel;
}

// ---------------------------------------------------------------- ícones
const ICONES = {
  primeira: [['path', { d: 'M7 5v14' }], ['path', { d: 'M18 5l-7 7 7 7' }]],
  anterior: [['path', { d: 'M15 5l-7 7 7 7' }]],
  proxima: [['path', { d: 'M9 5l7 7-7 7' }]],
  ultima: [['path', { d: 'M17 5v14' }], ['path', { d: 'M6 5l7 7-7 7' }]],
  fechar: [['path', { d: 'M6 6l12 12M18 6L6 18' }]],
  buscar: [['circle', { cx: 10.5, cy: 10.5, r: 6 }], ['path', { d: 'M15 15l5.5 5.5' }]],
  inverter: [['path', { d: 'M4 8h14l-4-4' }], ['path', { d: 'M20 16H6l4 4' }]],
  mais: [['path', { d: 'M12 5v14M5 12h14' }]],
  menos: [['path', { d: 'M5 12h14' }]],
  acima: [['path', { d: 'M5 15l7-7 7 7' }]],
  abaixo: [['path', { d: 'M5 9l7 7 7-7' }]],
};
export function icone(nome) {
  const s = svg('svg', { class: 'arc-icone', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' });
  for (const [tag, a] of ICONES[nome] || []) s.append(svg(tag, a));
  return s;
}

// ---------------------------------------------------------------- ItemDeMenu
/** Texto em Cinzel, centralizado e sem fundo; no hover/foco as linhas crescem dos lados. */
export function itemDeMenu(texto, fn) {
  const b = no('button', 'arc-item-menu');
  b.type = 'button';
  b.append(
    no('span', 'arc-item-lado esquerda', no('i', 'arc-item-runa')),
    no('span', 'arc-item-texto', texto),
    no('span', 'arc-item-lado direita', no('i', 'arc-item-runa'))
  );
  if (fn) b.addEventListener('click', fn);
  return b;
}

// ---------------------------------------------------------------- Botao
/** variante: '' (normal) | 'principal' | 'icone' | 'leve' | 'perigo' (combináveis com espaço).
 *  icone: nome de um ícone (ICONES); com ele e sem texto, o botão é redondo e leva aria-label
 *  (rotulo, ou a dica). */
export function botao(texto, fn, { variante = '', icone: nomeIcone = null, rotulo = '', dica = '' } = {}) {
  const soIcone = !!nomeIcone && !texto;
  const b = no('button', `arc-botao ${variante} ${soIcone ? 'icone' : ''}`.replace(/\s+/g, ' ').trim());
  b.type = 'button';
  if (nomeIcone) b.append(icone(nomeIcone));
  if (texto) b.append(no('span', 'arc-botao-texto', texto));
  if (soIcone) b.setAttribute('aria-label', rotulo || dica);
  if (dica) b.title = dica;
  if (fn) b.addEventListener('click', fn);
  return b;
}

/** O separador de losango (barras). */
export const losango = () => no('span', 'arc-losango', '');

// ---------------------------------------------------------------- DialogoDeConfirmacao
let aberto = null;
/** Há um diálogo de confirmação aberto (as camadas de baixo não recebem teclas). */
export const perguntando = () => !!aberto;

/** Painel de vidro com uma frase e uma linha por item; Recusar (normal) e Aprovar (principal).
 *  Devolve Promise<boolean>; Esc = recusar. destaque: 'aprovar' | 'recusar' (qual é o
 *  principal e recebe o foco: numa pergunta como "descartar?", o seguro é recusar). */
export function confirmar({ titulo = '', frase = '', itens = [], recusar = 'Recusar', aprovar = 'Aprovar', destaque = 'aprovar' } = {}) {
  if (aberto) aberto.fim(false);
  const fundo = no('div', 'arc-dialogo-fundo');
  const painel = ornar(no('div', 'arc-painel arc-dialogo'));
  painel.setAttribute('role', 'alertdialog');
  painel.setAttribute('aria-modal', 'true');
  if (titulo) painel.append(no('div', 'arc-dialogo-titulo', titulo));
  const p = no('p', 'arc-dialogo-frase', frase);
  painel.append(p);
  if (itens.length) {
    const ul = no('ul', 'arc-dialogo-itens');
    for (const it of itens) ul.append(no('li', 'arc-dialogo-item', it));
    painel.append(ul);
  }
  const bRecusar = botao(recusar, null, { variante: destaque === 'recusar' ? 'principal' : '' });
  const bAprovar = botao(aprovar, null, { variante: destaque === 'aprovar' ? 'principal' : '' });
  painel.append(no('div', 'arc-dialogo-botoes', bRecusar, bAprovar));
  fundo.append(painel);
  for (const ev of ['pointerdown', 'pointerup', 'click', 'wheel', 'keydown']) fundo.addEventListener(ev, (e) => e.stopPropagation());
  document.body.append(fundo);
  requestAnimationFrame(() => fundo.classList.add('aberto'));
  (destaque === 'recusar' ? bRecusar : bAprovar).focus({ preventScroll: true });
  return new Promise((resolver) => {
    const fim = (v) => {
      if (aberto?.fundo !== fundo) return;
      aberto = null;
      fundo.classList.remove('aberto');
      setTimeout(() => fundo.remove(), 260);
      resolver(v);
    };
    aberto = { fundo, fim };
    bRecusar.addEventListener('click', () => fim(false));
    bAprovar.addEventListener('click', () => fim(true));
    fundo.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        fim(false);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        (document.activeElement === bRecusar ? bAprovar : bRecusar).focus();
      }
    });
  });
}

// ---------------------------------------------------------------- BarraDoLivro
/** Primeira, anterior, "página xii de xii", próxima, última, losango, (extras), Sair e
 *  Confirmar alterações (principal). Cada fn recebe o clique. */
export function barraDoLivro({ primeira, anterior, proxima, ultima, sair, confirmar: fnConfirmar, extras = [] }) {
  const b = {
    primeira: botao('', primeira, { icone: 'primeira', rotulo: 'Primeira página', dica: 'Primeira página (Home)' }),
    anterior: botao('', anterior, { icone: 'anterior', rotulo: 'Página anterior', dica: 'Página anterior (←)' }),
    indicador: no('span', 'arc-paginas', ''),
    proxima: botao('', proxima, { icone: 'proxima', rotulo: 'Próxima página', dica: 'Próxima página (→)' }),
    ultima: botao('', ultima, { icone: 'ultima', rotulo: 'Última página escrita', dica: 'Última página escrita (End)' }),
    sair: botao('Sair', sair, { dica: 'Fechar o livro e devolvê-lo à estante (Esc)' }),
    confirmar: botao('Confirmar alterações', fnConfirmar, { variante: 'principal', dica: 'Guardar o que foi escrito e corrigido' }),
  };
  b.elemento = no('div', 'arc-painel arc-barra-livro', b.primeira, b.anterior, b.indicador, b.proxima, b.ultima, losango(), ...extras, b.sair, b.confirmar);
  return b;
}
