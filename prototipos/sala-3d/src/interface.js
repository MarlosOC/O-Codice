// Interface em DOM por cima da cena, no kit "Arcano Luminoso" (ui/componentes.js): a
// EtiquetaDeObjeto (rótulos), o painel de um livro, a Busca (Ctrl+K) e uma dica discreta das teclas. Textos sempre por textContent (os nomes vêm
// dos dados do usuário).
import { criarIndice, buscar } from './busca.js';
import { botao, icone, ornar, classeDaCategoria } from './ui/componentes.js';

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

// ---------------------------------------------------------------- rótulos (EtiquetaDeObjeto)
// O losango ciano pulsa no ponto (x, y) do objeto; um fio fino leva à placa de vidro: a
// categoria em Cinzel dourado (ESTANTE, O BAÚ…) e o nome em Cormorant itálico. Perto da borda
// direita, a placa vai para a esquerda.
const SVG = 'http://www.w3.org/2000/svg';
function fio() {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('class', 'rotulo-fio');
  s.setAttribute('viewBox', '0 0 44 26');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVG, 'polyline');
  p.setAttribute('points', '0,26 24,2 44,2');
  s.append(p);
  return s;
}
export function criarRotulos() {
  const camada = el('div', 'camada-rotulos');
  document.body.appendChild(camada);
  const pool = [];
  let usados = 0;
  const trocar = (no, texto) => {
    if (no.textContent !== texto) no.textContent = texto;
  };
  return {
    // chame começar(), depois mostrar() para cada rótulo do quadro, depois terminar()
    comecar() {
      usados = 0;
    },
    // categoria: a linha de cima (ESTANTE, O BAÚ…); texto: o nome; sub: uma terceira linha
    // classe: estilo extra (ex.: 'estrela', o nome de uma estrela da Teia, sem a placa)
    mostrar(texto, x, y, { principal = false, sub = '', classe = '', categoria = '' } = {}) {
      let r = pool[usados];
      if (!r) {
        r = el('div', 'rotulo');
        const placa = el('div', 'rotulo-placa');
        placa.append(el('span', 'rotulo-categoria'), el('span', 'rotulo-titulo'), el('span', 'rotulo-sub'));
        r.append(el('span', 'rotulo-ponto'), fio(), placa);
        r.partes = { placa, categoria: placa.children[0], titulo: placa.children[1], sub: placa.children[2] };
        camada.appendChild(r);
        pool.push(r);
      }
      usados++;
      const p = r.partes;
      trocar(p.categoria, categoria);
      trocar(p.titulo, texto);
      trocar(p.sub, sub);
      r.classList.toggle('principal', principal);
      if (r.dataset.classe !== classe) {
        if (r.dataset.classe) r.classList.remove(r.dataset.classe);
        if (classe) r.classList.add(classe);
        r.dataset.classe = classe;
      }
      const largura = p.placa.offsetWidth || 160;
      const altura = p.placa.offsetHeight || 50;
      let xx, yy;
      if (classe === 'estrela') {
        // só a letra, centrada acima do ponto
        const meia = largura / 2 + 8;
        xx = Math.min(Math.max(x, meia), window.innerWidth - meia);
        yy = Math.max(y, altura + 14);
      } else {
        // a placa vai para o lado que couber
        const esquerda = x + 44 + largura + 10 > window.innerWidth;
        r.classList.toggle('esquerda', esquerda);
        xx = Math.min(Math.max(x, 8), window.innerWidth - 8);
        yy = Math.min(Math.max(y, 26 + altura / 2 + 8), window.innerHeight - 8);
      }
      r.style.transform = `translate(${Math.round(xx)}px, ${Math.round(yy)}px)`;
      r.classList.add('visivel');
    },
    terminar() {
      for (let i = usados; i < pool.length; i++) pool[i].classList.remove('visivel');
    },
  };
}

// ---------------------------------------------------------------- painel (um livro, um objeto)
export function criarPainel() {
  const painel = ornar(el('aside', 'painel arc-painel'));
  const cab = el('header', 'painel-cab');
  const titulo = el('h2', 'painel-titulo');
  const fechar = botao('', null, { variante: 'pequeno', icone: 'fechar', rotulo: 'Fechar', dica: 'Fechar (Esc)' });
  cab.append(titulo, fechar);
  const sub = el('div', 'painel-sub');
  const corpo = el('div', 'painel-corpo');
  painel.append(cab, sub, corpo);
  document.body.appendChild(painel);
  let aoFechar = null;
  const api = {
    get aberto() {
      return painel.classList.contains('aberto');
    },
    abrir({ titulo: t, subtitulo = '', paragrafos = [], lista = null, rotuloLista = '' }, fn = null) {
      titulo.textContent = t;
      sub.textContent = subtitulo;
      corpo.replaceChildren();
      for (const p of paragrafos) corpo.appendChild(el('p', '', p));
      if (lista) {
        if (rotuloLista) corpo.appendChild(el('h3', 'painel-rotulo-lista', rotuloLista));
        const ol = el('ol', 'painel-lista');
        for (const item of lista) {
          const li = el('li');
          li.append(el('span', 'num', `${item.numero}.`), el('span', 'nome', item.nome));
          if (item.resumo) li.title = item.resumo;
          ol.appendChild(li);
        }
        corpo.appendChild(ol);
      }
      aoFechar = fn;
      painel.classList.add('aberto');
    },
    fechar() {
      if (!api.aberto) return;
      painel.classList.remove('aberto');
      const fn = aoFechar;
      aoFechar = null;
      fn?.();
    },
  };
  fechar.addEventListener('click', () => api.fechar());
  painel.addEventListener('pointerdown', (e) => e.stopPropagation());
  painel.addEventListener('wheel', (e) => e.stopPropagation());
  return api;
}

// ---------------------------------------------------------------- busca (Ctrl+K)
// itens: [{ textos: [nome, apelidos...], titulo, detalhe, categoria (a chave: o ponto colorido), ... }]
// opcoes: { aoMudar(itens achados), aoFechar(), placeholder, trechos(consulta) -> Promise<[...]>
// (os trechos dos PDFs do Acervo, mostrados abaixo das inscrições), aoEscolherTrecho(trecho) }
export function criarBusca(itens, aoEscolher, { aoMudar = null, aoFechar = null, placeholder = 'Buscar no Códice…', trechos = null, aoEscolherTrecho = null } = {}) {
  let indice = criarIndice(itens);
  const fundo = el('div', 'busca-fundo');
  const caixa = ornar(el('div', 'busca arc-painel'));
  caixa.setAttribute('role', 'dialog');
  caixa.setAttribute('aria-label', 'Buscar');
  const topo = el('div', 'busca-topo');
  const lupa = icone('buscar');
  lupa.classList.add('busca-lupa');
  topo.append(lupa);
  const campo = el('input', 'busca-campo');
  campo.type = 'text';
  campo.placeholder = placeholder;
  campo.spellcheck = false;
  campo.autocomplete = 'off';
  topo.appendChild(campo);
  topo.append(el('span', 'busca-tecla', 'Esc fecha'));
  const lista = el('ul', 'busca-lista');
  const vazio = el('div', 'busca-vazio', '');
  caixa.append(topo, lista, vazio);
  fundo.appendChild(caixa);
  document.body.appendChild(fundo);

  let resultados = [];
  let achadosLivros = []; // trechos dos PDFs (depois das inscrições, na mesma navegação)
  let sel = 0;
  let pedido = 0;
  let espera = null;
  const total = () => resultados.length + achadosLivros.length;

  function desenhar() {
    lista.replaceChildren();
    const linhas = [];
    resultados.forEach((r) => {
      const li = el('li', classeDaCategoria(r.item.categoria));
      li.append(el('span', 'busca-ponto'), el('span', 'busca-nome', r.item.titulo), el('span', 'busca-detalhe', r.item.detalhe));
      linhas.push(li);
    });
    if (achadosLivros.length) lista.appendChild(el('li', 'busca-secao', 'Nos livros do Acervo'));
    achadosLivros.forEach((t) => {
      const li = el('li', 'busca-trecho');
      const paginas = t.pagina === t.ate ? `p. ${t.pagina}` : `p. ${t.pagina}–${t.ate}`;
      const cab = el('span', 'busca-nome');
      cab.append(el('span', 'busca-sigla', t.sigla), document.createTextNode(` ${paginas}`), el('span', 'busca-detalhe', t.secao || t.titulo));
      const texto = el('span', 'busca-texto');
      for (const [k, parte] of String(t.destaque || '').split(/\[([^\]]+)\]/).entries()) texto.append(k % 2 ? el('b', '', parte) : document.createTextNode(parte));
      li.append(cab, texto);
      linhas.push(li);
    });
    linhas.forEach((li, i) => {
      if (i === sel) li.classList.add('sel');
      li.addEventListener('pointerenter', () => {
        sel = i;
        marcar();
      });
      li.addEventListener('click', () => escolher(i));
      if (i === resultados.length && achadosLivros.length) lista.appendChild(lista.querySelector('.busca-secao'));
      lista.appendChild(li);
    });
    vazio.textContent = campo.value.trim() && !total() ? 'Nada encontrado.' : '';
  }
  function marcar() {
    const linhas = [...lista.children].filter((li) => !li.classList.contains('busca-secao'));
    linhas.forEach((li, i) => li.classList.toggle('sel', i === sel));
    linhas[sel]?.scrollIntoView({ block: 'nearest' });
  }
  function escolher(i) {
    if (i < resultados.length) {
      const r = resultados[i];
      api.fechar();
      aoEscolher(r.item);
      return;
    }
    const t = achadosLivros[i - resultados.length];
    if (!t) return;
    api.fechar();
    aoEscolherTrecho?.(t, campo.value.trim());
  }

  campo.addEventListener('input', () => {
    resultados = buscar(indice, campo.value, 8);
    sel = 0;
    desenhar();
    aoMudar?.(resultados.map((r) => r.item));
    // os trechos dos livros chegam depois (o índice fica no app); só a última consulta vale
    if (!trechos) return;
    clearTimeout(espera);
    const consulta = campo.value.trim();
    const meu = ++pedido;
    if (consulta.length < 3) {
      achadosLivros = [];
      desenhar();
      return;
    }
    espera = setTimeout(async () => {
      const r = await trechos(consulta);
      if (meu !== pedido) return;
      achadosLivros = Array.isArray(r) ? r.slice(0, 6) : [];
      desenhar();
    }, 220);
  });
  campo.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      sel = Math.min(total() - 1, sel + 1);
      marcar();
      e.preventDefault();
    } else if (e.key === 'ArrowUp') {
      sel = Math.max(0, sel - 1);
      marcar();
      e.preventDefault();
    } else if (e.key === 'Enter') {
      escolher(sel);
      e.preventDefault();
    } else if (e.key === 'Escape') {
      api.fechar();
      e.preventDefault();
      e.stopPropagation();
    }
  });
  fundo.addEventListener('pointerdown', (e) => {
    if (e.target === fundo) api.fechar();
    e.stopPropagation();
  });
  fundo.addEventListener('wheel', (e) => e.stopPropagation());

  const api = {
    get aberta() {
      return fundo.classList.contains('aberta');
    },
    abrir() {
      fundo.classList.add('aberta');
      campo.value = '';
      resultados = [];
      achadosLivros = [];
      pedido++;
      desenhar();
      campo.focus();
    },
    fechar() {
      fundo.classList.remove('aberta');
      campo.blur();
      aoFechar?.();
    },
    // os itens mudaram (capítulo escrito num livro)
    recarregar(novos) {
      indice = criarIndice(novos);
    },
    // para testes/capturas
    digitar(texto) {
      campo.value = texto;
      campo.dispatchEvent(new Event('input'));
    },
  };
  return api;
}

// ---------------------------------------------------------------- dica de teclas
export function criarDica() {
  const d = el('div', 'dica');
  const itens = [
    ['Ctrl+K', 'buscar'],
    ['Espaço', 'destacar'],
    ['Roda', 'aproximar'],
    ['Esc', 'voltar · pausa'],
    ['F11', 'tela cheia'],
  ];
  itens.forEach(([k, t], i) => {
    if (i) d.append(el('span', 'dica-sep', '·'));
    d.append(el('kbd', '', k), el('span', '', ` ${t}`));
  });
  document.body.appendChild(d);
  return d;
}

// "Restaurar exemplo": só aparece quando há algo escrito nos livros (guardado no navegador)
export function criarRestaurar(aoClicar) {
  const b = botao('Restaurar exemplo', aoClicar, { variante: 'leve perigo', dica: 'Apagar o que foi escrito nos livros e voltar aos dados de exemplo' });
  b.classList.add('restaurar');
  for (const ev of ['pointerdown', 'mousedown', 'wheel']) b.addEventListener(ev, (e) => e.stopPropagation());
  document.body.appendChild(b);
  return {
    mostrar(v) {
      b.classList.toggle('visivel', !!v);
    },
  };
}

// aviso curto no rodapé (ex.: estado de depuração)
// classe (opcional): o do Observatório é "aviso obs-aviso" (o da biblioteca some lá)
export function criarAviso(classe = '') {
  const a = el('div', `aviso ${classe}`.trim());
  document.body.appendChild(a);
  let t = null;
  return (texto, ms = 2200) => {
    a.textContent = texto;
    a.classList.add('visivel');
    clearTimeout(t);
    t = setTimeout(() => a.classList.remove('visivel'), ms);
  };
}
