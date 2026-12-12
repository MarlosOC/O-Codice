// A Teia no Observatório: a constelação da era escolhida e o que se faz com ela.
// - Seletor de eras na barra (cada era tem a sua constelação; a escolha fica no navegador).
// - Clicar numa estrela a escolhe: a câmera voa até ela, os fios dela viram raios ciano e o
//   resto se apaga; um painel de pergaminho mostra o resumo, os laços agrupados pelo tipo
//   (cada nome leva à estrela dele) e um botão que abre o livro no capítulo mais recente.
// - Nomes só nas estrelas perto da câmera (o foco), na escolhida e nas achadas na busca (Ctrl+K).
// - Laços pendentes: antes de a Teia aparecer, o usuário confirma ou recusa cada sugestão
//   (como em "Laços sugeridos" do app: tipo, inverter, aprovar, recusar). Os confirmados são
//   tecidos como raios ciano que se acalmam, e a constelação se rearruma.
// Textos sempre por textContent (os nomes vêm dos dados do usuário).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { categoria, TIPOS_LACO } from './modelo.js';
import { criarConstelacao } from './constelacao.js';
import { teiaDeEntradas, capituloMaisRecente, resumoDoAssunto, lacosDoAssunto, assuntoDe } from './teia-dados.js';
import { criarBusca, criarAviso } from './interface.js';
import { AVISO_SO_LEITURA } from './app.js';
import { gerarCampanha } from './teia-exemplo.js';
import { romano } from './acervo.js';
import { paragrafos } from './escrita.js';
import { botao, ornar, classeDaCategoria } from './ui/componentes.js';

export const CHAVE_ERA = 'codice-sala3d:teia-era';

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}
const ORIGENS = {
  'menção': 'menção no texto',
  'coocorrência': 'sessões em comum',
  ambas: 'menção no texto e sessões em comum',
  livros: 'segundo os livros',
};
// nada de cliques, rodas e teclas passando para a sala
const isolar = (e) => {
  for (const ev of ['pointerdown', 'mousedown', 'wheel']) e.addEventListener(ev, (x) => x.stopPropagation());
  return e;
};

/** cam: a câmera do Observatório (obs-camera.js); abrirNoLivro(id da inscrição);
 *  temLivro(id) diz se a inscrição está num livro da estante. somenteLeitura (no app, por
 *  enquanto): os laços pendentes não são pedidos; um aviso diz onde decidi-los. */
export function criarTeiaDoObservatorio({ cena, cam, eras, lacos, params, barra, abrirNoLivro, temLivro, somenteLeitura = false, abrirFonte = null }) {
  const C = CONFIG.observatorio.constelacao;
  const N = C.nomes;
  // ?estrelas=N: uma campanha fictícia de teste, fora dos livros e sem laços pendentes
  const nTeste = parseInt(params.get('estrelas'), 10);
  const erasTeia = nTeste > 0
    ? [{ numero: 0, nome: `Teste (${nTeste} estrelas)`, entradas: gerarCampanha({ n: nTeste }).entries, semLivros: true }]
    : eras.filter((e) => e.entradas?.length);
  // ?pendentes=depois: abre a Teia sem pedir a decisão (capturas da constelação)
  const pedirDecisao = !(nTeste > 0) && params.get('pendentes') !== 'depois' && !somenteLeitura;
  const aviso = somenteLeitura ? criarAviso('obs-aviso') : null;

  let constelacao = null;
  let era = null;
  let entradasEra = [];
  const sumindo = []; // constelações de outra era, sumindo
  let tamanho = [1920, 1080];
  let sujo = false; // os dados da era mudaram (capítulo escrito) desde que a constelação foi feita
  let decidindoAqui = false;
  const posicoesPorEra = new Map(); // número da era -> posições da física (a constelação volta como estava)
  lacos.aoMudar(() => {
    if (!decidindoAqui) sujo = true;
  });

  function eraInicial() {
    const pedida = parseInt(params.get('era'), 10);
    let salva = NaN;
    try {
      salva = parseInt(localStorage.getItem(CHAVE_ERA), 10);
    } catch { /* sem armazenamento */ }
    return erasTeia.find((e) => e.numero === pedida) || erasTeia.find((e) => e.numero === salva) || erasTeia.at(-1) || null;
  }

  // ---------------------------------------------------------------- construir
  function construir(nova, { visivel = 1 } = {}) {
    era = nova;
    entradasEra = era.semLivros ? era.entradas : lacos.entradasDaEra(era);
    constelacao = criarConstelacao(teiaDeEntradas(entradasEra), { semente: 20261210 + era.numero, posicoes: posicoesPorEra.get(era.numero) });
    constelacao.redimensionar(...tamanho);
    if (params.has('t')) constelacao.assentarJa();
    constelacao.definirVisivel(visivel, true);
    cena.add(constelacao.grupo);
    busca.recarregar(itensDaBusca());
    desenharSeletor();
    sujo = false;
  }

  function trocarEra(numero, { visivel = 1 } = {}) {
    const nova = erasTeia.find((e) => e.numero === numero);
    if (!nova || (nova === era && !sujo)) return;
    soltarEscolha();
    if (constelacao) {
      posicoesPorEra.set(era.numero, constelacao.posicoesFisicas());
      constelacao.definirVisivel(0);
      sumindo.push(constelacao);
    }
    construir(nova, { visivel: 0 });
    constelacao.definirVisivel(visivel);
    try {
      if (!nova.semLivros) localStorage.setItem(CHAVE_ERA, String(numero));
    } catch { /* sem armazenamento */ }
  }

  // ---------------------------------------------------------------- seletor de eras
  const seletor = isolar(el('div', 'obs-eras'));
  function desenharSeletor() {
    seletor.replaceChildren();
    seletor.hidden = erasTeia.length < 2;
    if (seletor.hidden) return;
    seletor.append(el('span', 'obs-eras-rotulo', 'Era'));
    for (const e of erasTeia) {
      const b = botao(romano(e.numero), () => trocarEra(e.numero), {
        variante: 'leve obs-era',
        dica: `${e.nome} · ${e.entradas.length} ${e.entradas.length === 1 ? 'inscrição' : 'inscrições'}`,
      });
      b.setAttribute('aria-label', `Era ${romano(e.numero)}: ${e.nome}`);
      b.setAttribute('aria-pressed', String(e === era));
      b.classList.toggle('ativo', e === era);
      seletor.append(b);
    }
  }
  barra.insertBefore(seletor, barra.querySelector('.obs-dica'));

  // ---------------------------------------------------------------- busca (Ctrl+K)
  let achadas = [];
  function itensDaBusca() {
    if (!constelacao) return [];
    return constelacao.nos.map((no, i) => ({
      textos: [...new Set(no.entradas.flatMap((e) => [e.name, ...(Array.isArray(e.aliases) ? e.aliases : [])]).filter(Boolean))],
      titulo: no.name,
      detalhe: `${categoria(no.category).rotulo} · ${era.nome}`,
      categoria: no.category,
      indice: i,
    }));
  }
  const busca = criarBusca([], (item) => escolher(item.indice), {
    placeholder: 'Buscar uma estrela…',
    aoMudar(itens) {
      achadas = itens.map((x) => x.indice);
      constelacao?.definirAchadas(achadas);
    },
    aoFechar() {
      achadas = [];
      constelacao?.definirAchadas([]);
    },
  });

  // ---------------------------------------------------------------- painel de pergaminho
  const painel = isolar(ornar(el('aside', 'obs-painel arc-painel')));
  const pCab = el('header', 'obs-painel-cab');
  const pNome = el('h2', 'obs-painel-nome');
  const pFechar = botao('', () => soltarEscolha(), { variante: 'pequeno', icone: 'fechar', rotulo: 'Fechar', dica: 'Fechar (Esc)' });
  pCab.append(pNome, pFechar);
  const pSub = el('div', 'obs-painel-sub');
  const pCorpo = el('div', 'obs-painel-corpo');
  const pPe = el('footer', 'obs-painel-pe');
  const pLivro = botao('Abrir no livro', null, { variante: 'obs-painel-livro' });
  const pCapitulo = el('div', 'obs-painel-capitulo');
  pPe.append(pLivro, pCapitulo);
  painel.append(pCab, pSub, pCorpo, pPe);
  document.body.appendChild(painel);
  let idDoLivro = null;
  pLivro.addEventListener('click', () => {
    if (idDoLivro) abrirNoLivro(idDoLivro);
  });

  function abrirPainel(i) {
    const no = constelacao.nos[i];
    const cat = categoria(no.category);
    pNome.textContent = no.name;
    pSub.replaceChildren();
    const c = el('span', `obs-painel-cat cor-cat ${classeDaCategoria(no.category)}`, cat.rotulo);
    pSub.append(c, el('span', 'obs-painel-era', ` · ${era.nome}`));
    pCorpo.replaceChildren();
    const resumo = resumoDoAssunto(no);
    for (const p of paragrafos(resumo)) pCorpo.append(el('p', 'obs-painel-resumo', p));
    if (!resumo) pCorpo.append(el('p', 'obs-painel-vazio', 'Sem resumo.'));
    const grupos = lacosDoAssunto(entradasEra, no);
    pCorpo.append(el('h3', 'obs-painel-rotulo', grupos.length ? 'Laços' : 'Nenhum laço'));
    const lista = el('dl', 'obs-lacos');
    for (const [rotulo, itens] of grupos) {
      lista.append(el('dt', '', rotulo));
      const dd = el('dd');
      itens.forEach((x, k) => {
        if (k) dd.append(', ');
        const j = x.no !== null ? constelacao.indiceDe(x.no) : -1;
        const nome = el(j >= 0 ? 'button' : 'span', `${j >= 0 ? 'obs-laco-nome' : 'obs-laco-solto'} cor-cat ${classeDaCategoria(x.categoria)}`, x.nome);
        if (j >= 0) {
          nome.title = 'Ir até esta estrela';
          nome.addEventListener('click', () => escolher(j));
        } else nome.title = 'Não está nesta era';
        dd.append(nome);
      });
      lista.append(dd);
    }
    if (grupos.length) pCorpo.append(lista);
    // o capítulo mais recente do assunto (o número dele entre os capítulos do assunto)
    const ultimo = capituloMaisRecente(no);
    idDoLivro = !era.semLivros && temLivro(ultimo.id) ? ultimo.id : null;
    pLivro.disabled = !idDoLivro;
    pLivro.title = idDoLivro ? 'Voltar à biblioteca e abrir o livro neste capítulo' : 'Esta inscrição não está nos livros';
    pCapitulo.textContent = `Capítulo mais recente: ${ultimo.name} - ${romano(no.entradas.length)}`;
    pCorpo.scrollTop = 0;
    painel.classList.add('aberto');
  }
  const fecharPainel = () => painel.classList.remove('aberto');

  // ---------------------------------------------------------------- escolha
  const tmp = new THREE.Vector3();
  const focoV = new THREE.Vector3();
  function escolher(i) {
    if (!constelacao || i < 0 || i >= constelacao.n) return;
    constelacao.escolher(i);
    cam.focar(constelacao.posicaoDe(i, tmp));
    abrirPainel(i);
  }
  function soltarEscolha() {
    if (!constelacao || constelacao.escolhida < 0) return;
    constelacao.escolher(-1);
    cam.soltar();
    fecharPainel();
  }

  // ---------------------------------------------------------------- laços pendentes
  const pFundo = isolar(el('div', 'obs-pendentes-fundo'));
  const carta = el('div', 'obs-pendentes arc-painel arc-dialogo');
  carta.setAttribute('role', 'dialog');
  carta.setAttribute('aria-label', 'Laços sugeridos');
  pFundo.append(carta);
  document.body.appendChild(pFundo);
  let pendentes = [];
  let k = 0;
  let aprovadosAgora = []; // { era, a, b (assuntos), tipo } para tecer
  let inverter = false;

  const NUMEROS = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze'];
  const fraseDosFios = (n) => {
    if (n === 1) return 'Um novo fio tremula na Teia.';
    const qtd = NUMEROS[n] || String(n);
    return `${qtd[0].toUpperCase()}${qtd.slice(1)} novos fios tremulam na Teia.`;
  };
  const nomeDe = (id, s) => {
    if (id === null) return { name: s.bNome, category: s.bCategoria, solto: true };
    const e = eras.find((x) => x.numero === s.era)?.entradas.find((x) => x.id === id);
    return e ? { name: e.name, category: e.category } : { name: '?', category: null };
  };
  function bloco(e) {
    const b = el('div', 'obs-pend-entrada');
    const nome = el('div', `obs-pend-nome cor-cat ${classeDaCategoria(e.category)}`, e.name);
    b.append(nome, el('div', 'obs-pend-cat', e.solto ? `${categoria(e.category).rotulo} · não registrado` : categoria(e.category).rotulo));
    return b;
  }
  function mostrarPendente() {
    const s = pendentes[k];
    carta.replaceChildren();
    ornar(carta);
    // o DialogoDeConfirmacao: a frase, o laço (uma linha) e Recusar / Aprovar
    carta.append(el('div', 'obs-pend-contador arc-dialogo-titulo', `Laços sugeridos · ${k + 1} de ${pendentes.length}`));
    carta.append(el('p', 'arc-dialogo-frase', fraseDosFios(pendentes.length - k)));
    if (k === 0) carta.append(el('p', 'obs-pend-intro', 'Antes de a Teia se abrir: o Códice encontrou estes laços. Nenhum fio é tecido sem a sua aprovação.'));
    const nomeEra = eras.find((x) => x.numero === s.era)?.nome;
    if (nomeEra && erasTeia.length > 1) carta.append(el('div', 'obs-pend-era', nomeEra));
    // a frase: A [tipo] B   ⇄ inverter (o laço é gravado na entrada da esquerda)
    const [ia, ib] = inverter && s.b !== null ? [s.b, s.a] : [s.a, s.b];
    const frase = el('div', 'obs-pend-frase');
    const tipo = el('select', 'obs-pend-tipo folio-escolher');
    for (const t of TIPOS_LACO) {
      const o = el('option', '', t.rotulo);
      o.value = t.chave;
      tipo.append(o);
    }
    tipo.value = s.tipo && TIPOS_LACO.some((t) => t.chave === s.tipo) ? s.tipo : 'ligado';
    tipo.title = 'Tipo do laço';
    const inv = botao('', null, { variante: 'pequeno', icone: 'inverter', rotulo: 'Inverter o laço', dica: 'Inverter: o laço é guardado na inscrição da esquerda' });
    inv.disabled = s.b === null;
    inv.addEventListener('click', () => {
      inverter = !inverter;
      const t = tipo.value;
      mostrarPendente();
      carta.querySelector('.obs-pend-tipo').value = t;
    });
    frase.append(bloco(nomeDe(ia, s)), tipo, bloco(nomeDe(ib, s)), inv);
    const itens = el('ul', 'arc-dialogo-itens');
    const item = el('li', 'arc-dialogo-item');
    item.append(frase);
    itens.append(item);
    carta.append(itens);
    carta.append(el('div', 'obs-pend-origem', `origem: ${ORIGENS[s.origem] || s.origem}`));
    for (const m of s.mencoes.slice(0, 3)) {
      const fonte = nomeDe(m.origem, s).name;
      carta.append(el('div', 'obs-pend-onde', `em ${fonte}${m.sessao ? ` · ${m.sessao}` : ''}`), el('blockquote', 'obs-pend-trecho', `“${m.trecho}”`));
    }
    if (s.mencoes.length > 3) carta.append(el('div', 'obs-pend-onde', `… e mais ${s.mencoes.length - 3} ${s.mencoes.length - 3 === 1 ? 'menção' : 'menções'}`));
    if (s.sessoes.length) carta.append(el('div', 'obs-pend-onde', `juntos em ${s.sessoes.length} sessões: ${s.sessoes.join(', ')}`));
    if (s.fonte?.sigla || s.fonte?.pagina) {
      const onde = el('div', 'obs-pend-onde', 'fonte: ');
      const t = `${s.fonte.sigla || '?'}, p. ${s.fonte.pagina || '?'}`;
      if (abrirFonte && s.fonte.livro_id) {
        const b = el('button', 'obs-pend-fonte', t);
        b.title = 'Abrir o livro nesta página';
        b.addEventListener('click', () => abrirFonte(s.fonte, nomeDe(ib, s).name));
        onde.append(b);
      } else onde.append(t);
      carta.append(onde);
    }
    const pe = el('footer', 'obs-pend-botoes');
    const depois = botao('Decidir depois', () => terminarPendentes(), { variante: 'leve obs-pend-botao depois', dica: 'Abrir a Teia agora; os laços continuam esperando (Esc)' });
    const recusar = botao('Recusar', () => decidir(s, null), { variante: 'obs-pend-botao recusar' });
    const aprovar = botao('Aprovar', () => {
      const alvo = nomeDe(ib, s);
      decidir(s, { a: ia, b: ib, name: alvo.name, category: alvo.category, type: tipo.value });
    }, { variante: 'principal obs-pend-botao aprovar' });
    pe.append(depois, el('span', 'obs-pend-espaco'), recusar, aprovar);
    carta.append(pe);
    aprovar.focus({ preventScroll: true });
  }
  function decidir(s, aprovar) {
    decidindoAqui = true;
    lacos.decidir(s, aprovar);
    decidindoAqui = false;
    if (aprovar && aprovar.b !== null) {
      const era = eras.find((x) => x.numero === s.era);
      const porId = new Map(era.entradas.map((e) => [e.id, e]));
      const a = porId.get(aprovar.a), b = porId.get(aprovar.b);
      if (a && b) aprovadosAgora.push({ era: s.era, a: assuntoDe(a), b: assuntoDe(b), tipo: aprovar.type });
    }
    inverter = false;
    k++;
    if (k < pendentes.length) mostrarPendente();
    else terminarPendentes();
  }
  function terminarPendentes() {
    pFundo.classList.remove('aberto');
    document.body.classList.remove('decidindo-lacos');
    const tecidos = aprovadosAgora;
    aprovadosAgora = [];
    pendentes = [];
    // os fios novos são tecidos na era deles: se a atual não ganhou nenhum, vai para a que ganhou
    let daEra = tecidos.filter((x) => x.era === era.numero);
    const outra = tecidos.find((x) => x.era !== era.numero && erasTeia.some((e) => e.numero === x.era));
    if (!daEra.length && outra) {
      trocarEra(outra.era, { visivel: 0 });
      daEra = tecidos.filter((x) => x.era === outra.era);
    } else if (tecidos.length) {
      // a constelação continua a mesma; o painel passa a ver os laços aprovados
      entradasEra = lacos.entradasDaEra(era);
    }
    constelacao.definirVisivel(1);
    if (daEra.length) constelacao.tecer(daEra, { atrasoInicial: C.sumir + 0.4 });
  }
  function abrirPendentes() {
    k = 0;
    inverter = false;
    aprovadosAgora = [];
    mostrarPendente();
    pFundo.classList.add('aberto');
    document.body.classList.add('decidindo-lacos');
  }

  // ---------------------------------------------------------------- nomes
  const v = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const rotuloCat = (no) => categoria(no.category).rotulo;
  function rotular(rotulos, camera, sobre) {
    if (!constelacao || constelacao.visivel < 0.6 || pendentes.length) return;
    const esc = constelacao.escolhida;
    const lista = new Map();
    if (esc >= 0) lista.set(esc, { principal: true, sub: rotuloCat(constelacao.nos[esc]) });
    if (sobre >= 0 && sobre !== esc) lista.set(sobre, { principal: true, sub: rotuloCat(constelacao.nos[sobre]) });
    for (const i of achadas) if (!lista.has(i)) lista.set(i, {});
    // perto do foco: as mais perto da câmera (com uma escolhida, só as ligadas a ela)
    camera.getWorldPosition(camPos);
    const candidatas = esc >= 0 ? constelacao.vizinhasDe(esc) : Array.from({ length: constelacao.n }, (_, i) => i);
    const perto = [];
    for (const i of candidatas) {
      if (lista.has(i)) continue;
      const d = constelacao.posicaoDe(i, v).distanceTo(camPos);
      if (esc >= 0 || d < N.distancia) perto.push([d, i]);
    }
    perto.sort((a, b) => a[0] - b[0]);
    for (const [, i] of perto.slice(0, N.maximo)) lista.set(i, {});
    const l = window.innerWidth, a = window.innerHeight;
    for (const [i, o] of lista) {
      constelacao.posicaoDe(i, v).project(camera);
      if (v.z > 1 || v.z < -1) continue;
      const x = (v.x + 1) / 2 * l, y = (1 - v.y) / 2 * a;
      if (x < -50 || x > l + 50 || y < -50 || y > a + 50) continue;
      rotulos.mostrar(constelacao.nos[i].name, x, y - (o.principal ? 34 : 10), { principal: !!o.principal, sub: o.sub || '', classe: o.principal ? '' : 'estrela' });
    }
  }

  // ---------------------------------------------------------------- por quadro
  function atualizar(dt, tempo, camera) {
    for (let j = sumindo.length - 1; j >= 0; j--) {
      sumindo[j].atualizar(dt, tempo, camera);
      if (sumindo[j].visivel <= 0) {
        sumindo[j].descartar();
        sumindo.splice(j, 1);
      }
    }
    if (!constelacao) return;
    constelacao.atualizar(dt, tempo, camera);
    if (constelacao.escolhida >= 0) cam.seguir(constelacao.posicaoDe(constelacao.escolhida, tmp));
  }

  if (erasTeia.length) construir(eraInicial());

  // ---------------------------------------------------------------- dados novos (app)
  // As eras (a mesma lista da biblioteca) já foram trocadas. Na tela, a constelação se refaz
  // na hora (as estrelas que continuam ficam onde estavam, e a escolhida continua escolhida);
  // fora dela, na próxima entrada no Observatório.
  function refazer() {
    const alvo = erasTeia.find((e) => e.numero === era?.numero) || eraInicial();
    if (!alvo) {
      // nenhuma era com inscrições: a constelação some
      soltarEscolha();
      if (constelacao) {
        constelacao.definirVisivel(0);
        sumindo.push(constelacao);
      }
      constelacao = null;
      era = null;
      busca.recarregar([]);
      desenharSeletor();
      sujo = false;
      return;
    }
    const escolhido = constelacao?.escolhida >= 0 ? constelacao.nos[constelacao.escolhida].id : null;
    trocarEra(alvo.numero);
    const j = escolhido !== null ? constelacao.indiceDe(escolhido) : -1;
    if (j >= 0) escolher(j);
  }
  function atualizarDados(naTela) {
    if (nTeste > 0) return;
    erasTeia.splice(0, erasTeia.length, ...eras.filter((e) => e.entradas?.length));
    sujo = true;
    if (naTela && !pendentes.length) refazer();
    else desenharSeletor();
  }

  return {
    get constelacao() {
      return constelacao;
    },
    get era() {
      return era;
    },
    erasTeia,
    atualizarDados,
    atualizar,
    rotular,
    trocarEra,
    escolher,
    soltarEscolha,
    busca,
    get decidindo() {
      return pendentes.length > 0;
    },
    /** posição da estrela escolhida (os anéis à frente dela somem), ou null */
    get foco() {
      return constelacao?.escolhida >= 0 ? constelacao.posicaoDe(constelacao.escolhida, focoV) : null;
    },
    get ocupada() {
      return pendentes.length > 0 || busca.aberta;
    },
    /** ao começar a entrar no Observatório: com laços pendentes, a Teia fica escondida */
    antesDeEntrar() {
      if (sujo) refazer();
      // os da era que vai aparecer primeiro; depois os das outras, na ordem das eras
      const todos = pedirDecisao ? lacos.todos() : [];
      pendentes = [...todos.filter((x) => x.era === era?.numero), ...todos.filter((x) => x.era !== era?.numero)];
      if (pendentes.length) constelacao?.definirVisivel(0, true);
    },
    /** já no Observatório: pede a decisão sobre os laços pendentes */
    aoChegar() {
      if (pendentes.length) abrirPendentes();
      else if (aviso && lacos.total > 0) aviso(AVISO_SO_LEITURA, 6000);
    },
    /** ao sair: a escolha e a busca se desfazem */
    aoSair() {
      if (busca.aberta) busca.fechar();
      if (constelacao?.escolhida >= 0) {
        constelacao.escolher(-1);
        fecharPainel();
      }
    },
    estrelaEm(x, y, camera) {
      return constelacao && constelacao.visivel > 0.6 ? constelacao.estrelaEm(x, y, camera) : -1;
    },
    /** clique (sem arrastar) no ponto: escolhe a estrela ou, no vazio, solta a escolhida */
    clicar(x, y, camera) {
      if (!constelacao || pendentes.length) return false;
      const i = this.estrelaEm(x, y, camera);
      if (i >= 0) {
        if (i !== constelacao.escolhida) escolher(i);
        return true;
      }
      if (constelacao.escolhida >= 0) {
        soltarEscolha();
        return true;
      }
      return false;
    },
    /** teclas no Observatório; devolve true se cuidou dela */
    teclas(e) {
      if (pendentes.length) {
        if (e.key === 'Escape') terminarPendentes();
        return true;
      }
      if (busca.aberta) return true; // o campo cuida
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        busca.abrir();
        return true;
      }
      if (e.key === 'Escape' && constelacao?.escolhida >= 0) {
        soltarEscolha();
        return true;
      }
      return false;
    },
    redimensionar(larguraPx, alturaPx) {
      tamanho = [larguraPx, alturaPx];
      constelacao?.redimensionar(larguraPx, alturaPx);
      for (const s of sumindo) s.redimensionar(larguraPx, alturaPx);
    },
  };
}
