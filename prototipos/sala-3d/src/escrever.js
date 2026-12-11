// Escrever e corrigir no livro aberto (fase 3 dos livros). O texto é digitado direto na
// página 3D: um campo de texto invisível recebe as teclas (acentos, seleção, Ctrl+Z) e a
// página é repaginada e redesenhada a cada mudança, com o cursor piscando.
//
// - Na página em branco (ou abaixo do último capítulo): escolher o assunto (um do livro, com
//   autocompletar, ou um novo) e escrever. O capítulo novo sai impresso; o numeral é automático.
// - Clicar num capítulo: corrigir o texto dele. A página já mostra o que vai ficar: palavras
//   que saem riscadas, as novas à mão. Desfazer antes de confirmar não deixa marca.
// - Confirmar salva tudo (no navegador, escrita.registrar). Sair com algo não confirmado
//   pergunta se deve descartar.
//
// A lógica (comparação, histórico, rasuras, formato) é pura, em escrita.js.
import * as THREE from 'three';
import { corrigir, novaEntrada, momentoDepois, registrar, textoDoCapitulo, normalizarEdicao, dataSessao } from './escrita.js';
import { volumesDaEra, TEMA, TEMA_PADRAO } from './acervo.js';
import { criarIndice, buscar, normalizar } from './busca.js';
import { AVISO_SO_LEITURA } from './app.js';

export const CHAVE_ESCRITA = 'codice-sala3d:escrita';

export function lerEscritaSalva() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_ESCRITA) || 'null');
  } catch {
    return null;
  }
}

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

// ---------------------------------------------------------------- pergunta (sim / não)
// Caixa de couro no meio da tela; devolve uma Promise<boolean>. Esc = não.
let caixaPergunta = null;
export const perguntando = () => !!caixaPergunta?.fundo.classList.contains('aberta');
export function perguntar({ titulo, texto, sim, nao }) {
  if (!caixaPergunta) {
    const fundo = el('div', 'escrita-dialogo-fundo');
    const dialogo = el('div', 'escrita-dialogo');
    const t = el('div', 'escrita-dialogo-titulo');
    const msg = el('p', 'escrita-dialogo-texto');
    const bSim = el('button', 'leitura-botao');
    const bNao = el('button', 'leitura-botao confirmar');
    const botoes = el('div', 'escrita-dialogo-botoes');
    botoes.append(bNao, bSim);
    dialogo.append(t, msg, botoes);
    fundo.appendChild(dialogo);
    for (const ev of ['pointerdown', 'wheel', 'keydown']) fundo.addEventListener(ev, (e) => e.stopPropagation());
    document.body.appendChild(fundo);
    caixaPergunta = { fundo, t, msg, bSim, bNao };
  }
  const { fundo, t, msg, bSim, bNao } = caixaPergunta;
  t.textContent = titulo;
  msg.textContent = texto;
  bSim.textContent = sim;
  bNao.textContent = nao;
  fundo.classList.add('aberta');
  bNao.focus();
  return new Promise((r) => {
    const fim = (v) => {
      fundo.classList.remove('aberta');
      bSim.onclick = bNao.onclick = fundo.onkeydown = null;
      r(v);
    };
    bSim.onclick = () => fim(true);
    bNao.onclick = () => fim(false);
    fundo.onkeydown = (e) => {
      if (e.key === 'Escape') fim(false);
    };
  });
}

const novoId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// livro: adaptador da leitura (leitura.js): volume, impressor, aberto, paginacao, camera,
// repaginar(pag), irParaPagina(p), mudou() (barra e título)
// somenteLeitura: nada se escreve; um clique na página só mostra o aviso (avisar)
// aoGravar(itens): grava os capítulos confirmados em outro lugar (o app, pela ponte) em vez do
// navegador; itens = [{ era, entrada }]; devolve uma Promise com { ok, erro }
export function criarEscrita({ eras, guardar = true, aoGravar = null, somenteLeitura = false, avisar = null }) {
  // ---------------------------------------------------------------- campo invisível
  const campo = el('textarea', 'escrita-campo');
  campo.spellcheck = false;
  campo.wrap = 'off'; // Home/End vão ao começo/fim do parágrafo, não de uma linha da caixa
  campo.setAttribute('autocapitalize', 'off');
  campo.setAttribute('aria-label', 'Texto do capítulo');
  document.body.appendChild(campo);

  // ---------------------------------------------------------------- caixa do assunto
  const caixa = el('div', 'escrita-assunto');
  const rotulo = el('div', 'escrita-assunto-rotulo', 'Assunto do novo capítulo');
  const entrada = el('input', 'escrita-assunto-campo');
  entrada.type = 'text';
  entrada.placeholder = 'Um assunto deste livro, ou um novo…';
  entrada.spellcheck = false;
  entrada.autocomplete = 'off';
  const lista = el('ul', 'escrita-assunto-lista');
  const ajuda = el('div', 'escrita-assunto-ajuda', 'Enter escolhe · Esc cancela');
  caixa.append(rotulo, entrada, lista, ajuda);
  for (const ev of ['pointerdown', 'wheel', 'keydown']) caixa.addEventListener(ev, (e) => e.stopPropagation());
  document.body.appendChild(caixa);

  // ---------------------------------------------------------------- estado
  let livro = null;
  let ed = null; // o que o campo está escrevendo: { tipo: 'correcao', id } | { tipo: 'nova' }
  const correcoes = new Map(); // id -> { texto, cursor }
  let nova = null; // { nome, assunto, texto, cursor }
  let paginaCursor = null;
  let pisca = true;
  let relogio = null;
  let agendado = false;

  const focado = () => document.activeElement === campo;
  const eraDoLivro = () => eras.find((e) => e.numero === livro.volume.era);
  const entradaDe = (id) => eraDoLivro()?.entradas.find((e) => e.id === id) || null;

  // capítulo novo só no último volume do tema na era, e se ele não estiver cheio
  function podeEscrever() {
    if (!livro) return false;
    const vols = volumesDaEra(eraDoLivro()).filter((v) => v.tema === livro.volume.tema);
    const ultimo = vols[vols.length - 1];
    return !!ultimo && ultimo.id === livro.volume.id && !ultimo.cheio;
  }

  function temPendencias() {
    if (nova && normalizarEdicao(nova.texto)) return true;
    for (const [id, c] of correcoes) {
      const e = entradaDe(id);
      if (e && normalizarEdicao(c.texto) !== textoDoCapitulo(e)) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- repaginar
  function edicao() {
    const ativo = focado();
    const m = new Map();
    for (const [id, c] of correcoes) {
      const aqui = ativo && ed?.tipo === 'correcao' && ed.id === id;
      m.set(id, { texto: c.texto, cursor: aqui ? c.cursor : null, selecao: aqui ? c.selecao : null });
    }
    const aqui = ativo && ed?.tipo === 'nova';
    return { correcoes: m, nova: nova && { ...nova, cursor: aqui ? nova.cursor : null, selecao: aqui ? nova.selecao : null } };
  }

  function acharCursor(pag) {
    for (let i = 0; i < pag.paginas.length; i++) {
      for (const l of pag.paginas[i].linhas) {
        if (l.cursor) return i + 1;
        if (l.tokens?.some((t) => t.cursor !== undefined || t.cursorDepois)) return i + 1;
      }
    }
    return null;
  }

  function repaginar() {
    agendado = false;
    if (!livro) return;
    const pag = livro.impressor.paginar(livro.volume, edicao());
    paginaCursor = acharCursor(pag);
    livro.repaginar(pag);
    // o cursor foi para outra página: o livro vira até ela
    if (paginaCursor && focado()) livro.irParaPagina(paginaCursor);
    livro.mudou();
  }
  function agendar() {
    pisca = true;
    if (!agendado) {
      agendado = true;
      requestAnimationFrame(repaginar);
    }
  }

  function sincronizar() {
    const alvo = ed?.tipo === 'correcao' ? correcoes.get(ed.id) : ed?.tipo === 'nova' ? nova : null;
    if (!alvo) return;
    const cursor = campo.selectionDirection === 'backward' ? campo.selectionStart : campo.selectionEnd;
    const selecao = campo.selectionStart !== campo.selectionEnd ? [campo.selectionStart, campo.selectionEnd] : null;
    if (alvo.texto === campo.value && alvo.cursor === cursor && String(alvo.selecao) === String(selecao)) return;
    alvo.texto = campo.value;
    alvo.cursor = cursor;
    alvo.selecao = selecao;
    agendar();
  }
  campo.addEventListener('input', sincronizar);
  document.addEventListener('selectionchange', () => focado() && sincronizar());
  campo.addEventListener('blur', () => {
    // clicar no livro devolve o foco (ver clique); fora dele, a escrita para
    setTimeout(() => {
      if (!focado() && ed && !caixa.classList.contains('aberta')) parar();
    }, 0);
  });
  campo.addEventListener('focus', agendar);

  function focar(pos) {
    campo.focus({ preventScroll: true });
    campo.setSelectionRange(pos, pos);
    sincronizar();
    agendar();
  }

  // o cursor pisca: só a página dele é redesenhada
  function ligarRelogio() {
    clearInterval(relogio);
    relogio = setInterval(() => {
      if (!livro || !paginaCursor || !focado()) return;
      pisca = !pisca;
      livro.aberto.redesenhar(paginaCursor);
    }, 530);
  }

  // ---------------------------------------------------------------- começar a escrever
  function corrigirCapitulo(id, r, hit) {
    const e = entradaDe(id);
    if (!e) return;
    if (!correcoes.has(id)) correcoes.set(id, { texto: textoDoCapitulo(e), cursor: null });
    const c = correcoes.get(id);
    ed = { tipo: 'correcao', id };
    campo.value = c.texto;
    let pos = r.inicio ? 0 : r.pos;
    if (pos === undefined && hit) {
      // capítulo sem marcas: as palavras na página ainda não têm posição no texto.
      // Repagina com a correção aberta e procura de novo no mesmo ponto
      repaginar();
      const pag = livro.paginacao;
      const r2 = livro.impressor.posicaoEm(pag.paginas[hit.p - 1], hit.p, hit.x, hit.y);
      if (r2 && pag.capitulos[r2.capitulo]?.id === id && r2.pos !== undefined) pos = r2.pos;
    }
    focar(pos ?? c.texto.length);
  }

  function escreverNovo(pos = null) {
    ed = { tipo: 'nova' };
    campo.value = nova.texto;
    focar(pos ?? nova.texto.length);
  }

  // assuntos do livro (o mais recente de cada um), para o autocompletar
  function assuntos() {
    const porChave = new Map();
    for (const c of livro.volume.capitulos) porChave.set(c.assunto || c.id, { chave: c.assunto || c.id, nome: c.nome, textos: [c.nome, ...(c.apelidos || [])] });
    return [...porChave.values()];
  }

  let opcoes = [];
  let sel = 0;
  function abrirAssunto(valor = '') {
    caixa.classList.add('aberta');
    entrada.value = valor;
    filtrar();
    entrada.focus();
    entrada.select();
  }
  function fecharAssunto() {
    caixa.classList.remove('aberta');
  }
  function filtrar() {
    const q = entrada.value.trim();
    const todos = assuntos();
    const achados = q ? buscar(criarIndice(todos), q, 6).map((r) => r.item) : todos.slice(-6).reverse();
    opcoes = achados.map((a) => ({ nome: a.nome, assunto: a.chave, existente: true }));
    if (q && !todos.some((a) => normalizar(a.nome) === normalizar(q))) opcoes.push({ nome: q, assunto: null, existente: false });
    sel = 0;
    lista.replaceChildren();
    opcoes.forEach((o, i) => {
      const li = el('li', i === sel ? 'sel' : '');
      li.append(el('span', 'escrita-assunto-nome', o.nome), el('span', 'escrita-assunto-tipo', o.existente ? 'capítulo seguinte' : 'assunto novo'));
      li.addEventListener('pointerenter', () => marcar(i));
      li.addEventListener('click', () => escolher(i));
      lista.appendChild(li);
    });
  }
  function marcar(i) {
    sel = i;
    [...lista.children].forEach((li, k) => li.classList.toggle('sel', k === sel));
  }
  function escolher(i) {
    const o = opcoes[i];
    if (!o) return;
    fecharAssunto();
    if (nova) {
      nova.nome = o.nome;
      nova.assunto = o.assunto;
    } else nova = { nome: o.nome, assunto: o.assunto, texto: '', cursor: 0 };
    escreverNovo();
  }
  entrada.addEventListener('input', filtrar);
  entrada.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') marcar(Math.min(opcoes.length - 1, sel + 1));
    else if (e.key === 'ArrowUp') marcar(Math.max(0, sel - 1));
    else if (e.key === 'Enter') escolher(sel);
    else if (e.key === 'Escape') {
      fecharAssunto();
      if (nova) escreverNovo();
      else parar();
    } else return;
    e.preventDefault();
  });

  // ---------------------------------------------------------------- parar, confirmar
  function parar() {
    ed = null;
    if (focado()) campo.blur();
    fecharAssunto();
    if (nova && !normalizarEdicao(nova.texto)) nova = null; // capítulo novo sem texto: some
    agendar();
  }

  function descartar() {
    correcoes.clear();
    nova = null;
    ed = null;
    if (focado()) campo.blur();
    fecharAssunto();
    if (livro) repaginar();
  }

  // grava as correções e o capítulo novo; devolve quantos capítulos mudaram
  function confirmar() {
    if (!livro) return 0;
    const agora = new Date().toISOString();
    const era = eraDoLivro();
    let salvo = aoGravar ? null : lerEscritaSalva();
    const itens = [];
    let n = 0;
    for (const [id, c] of correcoes) {
      const i = era.entradas.findIndex((e) => e.id === id);
      if (i < 0) continue;
      const novaE = corrigir(era.entradas[i], c.texto, agora);
      if (novaE === era.entradas[i]) continue;
      era.entradas[i] = novaE;
      itens.push({ era: era.numero, entrada: novaE });
      if (!aoGravar) salvo = registrar(salvo, era.numero, novaE);
      n++;
    }
    if (nova && normalizarEdicao(nova.texto) && podeEscrever()) {
      const tema = livro.volume.tema;
      const doTema = era.entradas.filter((e) => (TEMA[e.category] ? e.category : TEMA_PADRAO) === tema);
      const e = novaEntrada({ id: novoId(), categoria: tema, nome: nova.nome, texto: nova.texto, assunto: nova.assunto, agora: momentoDepois(doTema, agora) });
      if (e.log[0]) e.log[0].session = dataSessao(agora); // a sessão é a de hoje
      era.entradas.push(e);
      itens.push({ era: era.numero, entrada: e });
      if (!aoGravar) salvo = registrar(salvo, era.numero, e);
      n++;
    }
    if (aoGravar && n) {
      aoGravar(itens).then((r) => {
        if (!r?.ok) avisar?.(r?.erro || 'Não consegui gravar o capítulo');
      });
    } else {
      try {
        if (guardar && n) localStorage.setItem(CHAVE_ESCRITA, JSON.stringify(salvo));
      } catch (err) {
        console.warn('Não foi possível guardar no navegador; vale só nesta sessão.', err);
      }
    }
    correcoes.clear();
    nova = null;
    ed = null;
    if (focado()) campo.blur();
    // o volume (o mesmo objeto da arrumação da estante) com os capítulos novos
    const atual = volumesDaEra(era).find((v) => v.id === livro.volume.id);
    if (atual) Object.assign(livro.volume, atual);
    repaginar();
    return n;
  }

  function perguntarDescartar() {
    const qtd = [...correcoes].filter(([id, c]) => entradaDe(id) && normalizarEdicao(c.texto) !== textoDoCapitulo(entradaDe(id))).length;
    const temNova = !!(nova && normalizarEdicao(nova.texto));
    const corr = qtd === 1 ? 'uma correção' : `${qtd} correções`;
    let texto;
    if (temNova && qtd) texto = `O capítulo novo (${nova.nome}) e ${corr} ainda não foram confirmados.`;
    else if (temNova) texto = `O capítulo novo (${nova.nome}) ainda não foi confirmado.`;
    else texto = qtd === 1 ? 'Há uma correção ainda não confirmada.' : `Há ${qtd} correções ainda não confirmadas.`;
    const pronome = qtd + (temNova ? 1 : 0) > 1 ? 'las' : temNova ? 'lo' : 'la';
    return perguntar({ titulo: 'Alterações não confirmadas', texto: `${texto} Deseja descartá-${pronome}?`, sim: 'Descartar e sair', nao: 'Continuar escrevendo' });
  }

  // ---------------------------------------------------------------- clique no livro
  const raycaster = new THREE.Raycaster();
  function sob(ndc) {
    raycaster.setFromCamera(ndc, livro.camera);
    return livro.aberto.paginaSob(raycaster);
  }

  function clique(ndc) {
    if (!livro) return;
    if (somenteLeitura) {
      if (sob(ndc)) avisar?.(AVISO_SO_LEITURA);
      return;
    }
    if (caixa.classList.contains('aberta')) {
      // clicar fora da caixa do assunto a fecha (como o Esc)
      fecharAssunto();
      if (nova) escreverNovo();
      else parar();
      return;
    }
    const hit = sob(ndc);
    if (!hit) {
      if (ed) parar();
      return;
    }
    const pag = livro.paginacao;
    const pagina = pag.paginas[hit.p - 1];
    const r = livro.impressor.posicaoEm(pagina, hit.p, hit.x, hit.y);
    if (!r) {
      if (ed) parar();
      return;
    }
    const cap = r.capitulo !== undefined ? pag.capitulos[r.capitulo] : null;
    if (cap?.nova) {
      if (r.titulo) abrirAssunto(nova.nome); // trocar o assunto
      else escreverNovo(r.inicio ? 0 : r.pos);
      return;
    }
    if (cap) {
      corrigirCapitulo(cap.id, r, hit);
      return;
    }
    // abaixo do último texto, na última página escrita ou na em branco: capítulo novo
    if (r.abaixo && hit.p >= Math.max(1, pag.escritas)) {
      if (nova) escreverNovo();
      else if (podeEscrever()) {
        ed = null;
        abrirAssunto();
      }
      return;
    }
    if (ed) parar();
  }

  // o cursor do mouse vira o de texto sobre as páginas
  function sobrePagina(ndc) {
    if (!livro || somenteLeitura) return false;
    return !!sob(ndc);
  }

  return {
    comecar(adaptador) {
      livro = adaptador;
      ligarRelogio();
    },
    terminar() {
      descartar();
      clearInterval(relogio);
      livro = null;
    },
    // opções de desenho de uma página (paginas.desenhar)
    opcoesPagina(p) {
      if (!livro) return {};
      const o = { cursor: pisca && focado() && p === paginaCursor, selecao: focado() };
      const pag = livro.paginacao;
      if (pag && p === pag.escritas + 1 && !nova && !somenteLeitura) {
        o.dica = podeEscrever() ? 'Clique aqui para inscrever\num novo capítulo' : 'Este volume está cheio:\nos próximos capítulos vão no seguinte';
      }
      return o;
    },
    clique,
    sobrePagina,
    get escrevendo() {
      return !!ed || caixa.classList.contains('aberta');
    },
    get assuntoAberto() {
      return caixa.classList.contains('aberta');
    },
    // teclas: undefined = não é com a escrita; true/false = a escrita cuidou (true: o
    // navegador não deve fazer mais nada; false: deixa a tecla chegar ao campo)
    teclas(e) {
      if (perguntando()) return true;
      if (e.target === campo) {
        if (e.key === 'Escape') {
          parar();
          return true;
        }
        return false;
      }
      if (e.target === entrada) return false;
      return undefined;
    },
    parar,
    temPendencias,
    confirmar,
    // os dados mudaram (o volume e as páginas acompanham; correções de capítulos que saíram somem)
    recarregar() {
      if (!livro) return;
      const atual = volumesDaEra(eraDoLivro() || { numero: livro.volume.era, entradas: [] }).find((v) => v.id === livro.volume.id);
      if (atual) Object.assign(livro.volume, atual);
      for (const id of [...correcoes.keys()]) if (!entradaDe(id)) correcoes.delete(id);
      if (ed?.tipo === 'correcao' && !correcoes.has(ed.id)) parar();
      repaginar();
    },
    descartar,
    perguntarDescartar,
    get descricao() {
      if (ed?.tipo === 'nova' && nova) return `Escrevendo: ${nova.nome}`;
      if (ed?.tipo === 'correcao') {
        const c = livro?.paginacao?.capitulos.find((x) => x.id === ed.id);
        return c ? `Corrigindo: ${c.titulo}` : 'Corrigindo';
      }
      return '';
    },
  };
}
