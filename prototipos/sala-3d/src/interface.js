// Interface em DOM por cima da cena: rótulos dos objetos, painéis provisórios, busca
// (Ctrl+K) e uma dica discreta das teclas. Textos sempre por textContent (os nomes vêm
// dos dados do usuário).
import { criarIndice, buscar } from './busca.js';
import { CONFIG } from './config.js';
import { NIVEIS } from './qualidade.js';

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

// ---------------------------------------------------------------- rótulos
export function criarRotulos() {
  const camada = el('div', 'camada-rotulos');
  document.body.appendChild(camada);
  const pool = [];
  let usados = 0;
  return {
    // chame começar(), depois mostrar() para cada rótulo do quadro, depois terminar()
    comecar() {
      usados = 0;
    },
    // classe: estilo extra (ex.: 'estrela', o nome de uma estrela da Teia, sem a etiqueta)
    mostrar(texto, x, y, { principal = false, sub = '', classe = '' } = {}) {
      let r = pool[usados];
      if (!r) {
        r = el('div', 'rotulo');
        r.append(el('span', 'rotulo-titulo'), el('span', 'rotulo-sub'));
        camada.appendChild(r);
        pool.push(r);
      }
      usados++;
      if (r.children[0].textContent !== texto) r.children[0].textContent = texto;
      if (r.children[1].textContent !== sub) r.children[1].textContent = sub;
      r.classList.toggle('principal', principal);
      if (r.dataset.classe !== classe) {
        if (r.dataset.classe) r.classList.remove(r.dataset.classe);
        if (classe) r.classList.add(classe);
        r.dataset.classe = classe;
      }
      // não deixa o rótulo sair da tela
      const meia = (r.offsetWidth || 120) / 2 + 8;
      const xx = Math.min(Math.max(x, meia), window.innerWidth - meia);
      const yy = Math.max(y, (r.offsetHeight || 30) + 14);
      r.style.transform = `translate(${Math.round(xx)}px, ${Math.round(yy)}px) translate(-50%, -100%)`;
      r.classList.add('visivel');
    },
    terminar() {
      for (let i = usados; i < pool.length; i++) pool[i].classList.remove('visivel');
    },
  };
}

// ---------------------------------------------------------------- painel provisório
export function criarPainel() {
  const painel = el('aside', 'painel');
  const cab = el('header', 'painel-cab');
  const titulo = el('h2', 'painel-titulo');
  const fechar = el('button', 'painel-fechar', '×');
  fechar.title = 'Fechar (Esc)';
  cab.append(titulo, fechar);
  const sub = el('div', 'painel-sub');
  const corpo = el('div', 'painel-corpo');
  const aviso = el('div', 'painel-aviso', 'Painel provisório — o visual definitivo vem depois.');
  painel.append(cab, sub, corpo, aviso);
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
// itens: [{ textos: [nome, apelidos...], titulo, detalhe, ... }]
// opcoes: { aoMudar(itens achados), aoFechar(), placeholder, trechos(consulta) -> Promise<[...]>
// (os trechos dos PDFs do Acervo, mostrados abaixo das inscrições), aoEscolherTrecho(trecho) }
export function criarBusca(itens, aoEscolher, { aoMudar = null, aoFechar = null, placeholder = 'Buscar no Códice…', trechos = null, aoEscolherTrecho = null } = {}) {
  let indice = criarIndice(itens);
  const fundo = el('div', 'busca-fundo');
  const caixa = el('div', 'busca');
  const topo = el('div', 'busca-topo');
  topo.append(el('span', 'busca-orn', '❦'));
  const campo = el('input', 'busca-campo');
  campo.type = 'text';
  campo.placeholder = placeholder;
  campo.spellcheck = false;
  campo.autocomplete = 'off';
  topo.appendChild(campo);
  topo.append(el('span', 'busca-tecla', 'Esc'));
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
      const li = el('li');
      li.append(el('span', 'busca-nome', r.item.titulo), el('span', 'busca-detalhe', r.item.detalhe));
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

// ---------------------------------------------------------------- nível de qualidade
// Alta · Média · Baixa, discreto: na biblioteca fica no canto de baixo, à esquerda (fixo); no
// Observatório, dentro da barra de baixo. Vale na hora, nas duas salas (qualidade.js).
export function criarSeletorQualidade(qualidade, { fixo = false } = {}) {
  const caixa = el('div', fixo ? 'qualidade fixa' : 'qualidade');
  caixa.title = 'Qualidade da imagem (baixe para aliviar o computador)';
  caixa.append(el('span', 'qualidade-rotulo', 'Qualidade'));
  const botoes = NIVEIS.map((n) => {
    const b = el('button', 'qualidade-nivel', CONFIG.qualidade.niveis[n].nome);
    b.dataset.nivel = n;
    b.addEventListener('click', () => {
      qualidade.definir(n);
      b.blur(); // o Espaço e o Esc continuam com a sala
    });
    return b;
  });
  caixa.append(...botoes);
  const marcar = () => botoes.forEach((b) => b.classList.toggle('atual', b.dataset.nivel === qualidade.nivel));
  marcar();
  qualidade.aoMudar(marcar);
  for (const ev of ['pointerdown', 'mousedown', 'wheel']) caixa.addEventListener(ev, (e) => e.stopPropagation());
  if (fixo) document.body.appendChild(caixa);
  return caixa;
}

// "Restaurar exemplo": só aparece quando há algo escrito nos livros (guardado no navegador)
export function criarRestaurar(aoClicar) {
  const b = el('button', 'restaurar', 'Restaurar exemplo');
  b.title = 'Apagar o que foi escrito nos livros e voltar aos dados de exemplo';
  b.addEventListener('click', aoClicar);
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
