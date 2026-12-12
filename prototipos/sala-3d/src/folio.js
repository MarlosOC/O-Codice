// Folhas (painéis de vidro do kit, ui/componentes.js) por cima da cena (menu de pausa, baú, Acervo, leitor de PDF, folha de um
// capítulo) e as camadas: a que está por cima recebe o Esc (e fecha), e enquanto houver alguma
// aberta a sala não responde às teclas nem ao mouse. Textos sempre por textContent (os nomes
// vêm dos dados do usuário).
import { perguntando, botao as botaoDoKit, ornar } from './ui/componentes.js';

/** Um elemento: el('div', 'classe', 'texto') ou el('div', 'classe', no1, no2, ...) (os nós
 *  entram como filhos; texto sempre por textContent). */
export function el(tag, classe, ...conteudo) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  for (const c of conteudo) {
    if (c === undefined || c === null || c === false) continue;
    if (c instanceof Node) e.append(c);
    else e.append(document.createTextNode(String(c)));
  }
  return e;
}

/** Botão do kit (ui/componentes.js). classe: 'primario' (o principal, dourado) | 'perigo' |
 *  'leve' | '' (combináveis). Um símbolo sozinho (◀ ▶ − + ×) ganha aria-label (a dica). */
export function botao(texto, fn, classe = '', dica = '') {
  const simbolo = [...String(texto)].length <= 2 && !/[\p{L}\p{N}]/u.test(texto);
  const variante = classe.split(/\s+/).map((c) => (c === 'primario' ? 'principal' : c)).join(' ');
  const b = botaoDoKit(texto, fn, { variante: `folio-botao ${variante} ${simbolo ? 'simbolo' : ''}`, dica });
  if (simbolo) b.setAttribute('aria-label', dica || texto);
  return b;
}

/** Um campo com rótulo em cima. */
export function campo(rotulo, entrada, dica = '') {
  const c = el('label', 'folio-campo');
  c.append(el('span', 'folio-rotulo', rotulo), entrada);
  if (dica) c.append(el('span', 'folio-dica', dica));
  return c;
}

export function entradaTexto(valor = '', placeholder = '') {
  const i = el('input', 'folio-entrada');
  i.type = 'text';
  i.value = valor;
  i.placeholder = placeholder;
  i.spellcheck = false;
  i.autocomplete = 'off';
  return i;
}

// ---------------------------------------------------------------- camadas
const pilha = [];
export const camadaAberta = () => pilha.length > 0;
export const camadaDoTopo = () => pilha[pilha.length - 1] || null;

function atualizarCorpo() {
  document.body.classList.toggle('com-camada', pilha.length > 0);
}

/** c: { fechar(), teclas?(e) -> true se cuidou }. */
export function empilhar(c) {
  if (!pilha.includes(c)) pilha.push(c);
  atualizarCorpo();
}
export function desempilhar(c) {
  const i = pilha.indexOf(c);
  if (i >= 0) pilha.splice(i, 1);
  atualizarCorpo();
}
/** Fecha todas (Ctrl+K de dentro de uma folha: a busca abre por cima da sala). */
export function fecharTodas() {
  for (const c of [...pilha].reverse()) c.fechar();
}

// as teclas chegam primeiro aqui (fase de captura): Esc fecha a folha de cima; o resto vai para
// os campos dela, e a sala (que escuta no fim do caminho) não vê nada enquanto houver camada
window.addEventListener(
  'keydown',
  (e) => {
    const c = camadaDoTopo();
    if (!c || perguntando()) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      fecharTodas(); // segue para a sala, que abre a busca
      return;
    }
    if (c.teclas?.(e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      c.fechar();
    }
  },
  true
);

// ---------------------------------------------------------------- folio
// lado: 'centro' | 'direita' | 'esquerda'; largura em px (limitada pela tela).
// aoFechar(): depois de fechar (a câmera volta, por exemplo).
export function criarFolio({ classe = '', lado = 'centro', largura = 560, titulo = '', subtitulo = '', aoFechar = null, fundoFecha = true, teclas = null } = {}) {
  const fundo = el('div', `folio-fundo lado-${lado} ${classe}`.trim());
  const folha = el('section', 'folio arc-painel');
  folha.style.width = `min(${largura}px, 92vw)`;
  const cab = el('header', 'folio-cab');
  const tit = el('h2', 'folio-titulo', titulo);
  const fechar = botaoDoKit('', null, { variante: 'folio-fechar pequeno', icone: 'fechar', rotulo: 'Fechar', dica: 'Fechar (Esc)' });
  cab.append(tit, fechar);
  const sub = el('div', 'folio-sub', subtitulo);
  const corpo = el('div', 'folio-corpo');
  const pe = el('footer', 'folio-pe');
  folha.append(cab, sub, corpo, pe);
  ornar(folha);
  fundo.appendChild(folha);
  document.body.appendChild(fundo);
  // nada daqui chega à sala
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'click', 'dblclick']) {
    folha.addEventListener(ev, (e) => e.stopPropagation());
  }
  fundo.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (e.target === fundo && fundoFecha) api.fechar();
  });
  fundo.addEventListener('wheel', (e) => e.stopPropagation());
  fechar.addEventListener('click', () => api.fechar());

  const camada = {
    fechar: () => api.fechar(),
    teclas: (e) => teclas?.(e) ?? false,
  };
  const api = {
    fundo,
    folha,
    cab,
    corpo,
    pe,
    get aberto() {
      return fundo.classList.contains('aberto');
    },
    titulo(t, s = '') {
      tit.textContent = t;
      sub.textContent = s;
    },
    abrir() {
      fundo.classList.add('aberto');
      empilhar(camada);
      return api;
    },
    fechar() {
      if (!api.aberto) return;
      fundo.classList.remove('aberto');
      // o foco não fica num botão escondido (as teclas voltam para a sala)
      if (fundo.contains(document.activeElement)) document.activeElement.blur();
      desempilhar(camada);
      aoFechar?.();
    },
    /** troca o conteúdo do corpo (e do pé) */
    mostrar(nos = [], noPe = []) {
      corpo.replaceChildren(...nos);
      pe.replaceChildren(...noPe);
      pe.classList.toggle('vazio', !noPe.length);
      corpo.scrollTop = 0;
    },
  };
  return api;
}

/** Linha de aviso dentro de um folio (resultado de uma ação, erro). */
export function linhaDeAviso() {
  const l = el('div', 'folio-aviso');
  l.mostrar = (texto, erro = false) => {
    l.textContent = texto || '';
    l.classList.toggle('erro', !!erro);
  };
  return l;
}
