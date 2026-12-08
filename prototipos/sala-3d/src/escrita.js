// Escrita e correção no livro (lógica pura, sem DOM nem three.js; testada em
// tests/escrita.test.mjs).
//
// - O texto de um capítulo (o que se corrige) é o resumo e a crônica da entrada, em
//   parágrafos separados por linha em branco (segmentos(), textoDoCapitulo()).
// - Comparação palavra a palavra (comparar()): o que ficou igual, o que saiu, o que entrou.
// - Corrigir (corrigir()) muda o resumo e a crônica da entrada e guarda o passo no campo
//   opcional `historico` ([{ em, antes, depois }], textos inteiros do capítulo). O texto
//   original é o `antes` do primeiro passo.
// - Rasuras (tokensComRasuras()): refaz os passos desde o original. Palavras que saíram
//   ficam riscadas (com uma semente fixa por rasura); as que entraram, escritas à mão, logo
//   depois. Uma palavra escrita à mão que sai depois também é riscada.
// - Capítulo novo (novaEntrada()): uma entrada no formato do app; de um assunto que já existe,
//   leva o campo opcional `assunto` (o id da primeira entrada do assunto).
// - O que foi confirmado fica no navegador: { versao, entradas: [{ era, entrada }] }
//   (registrar(), aplicarSalvo()).
//
// Palavras são "tokens" { t, ini, fim } (posição no texto); a quebra de parágrafo é o token
// QUEBRA. Ao escrever, qualquer quebra de linha começa um parágrafo.

export const QUEBRA = '¶';

// parágrafos de um texto dos dados: separados por linha em branco; linhas de um mesmo
// parágrafo se juntam (como em paginacao.blocosDoTexto)
export function paragrafos(texto) {
  return String(texto || '')
    .split(/\n\s*\n/)
    .map((p) => p.split('\n').map((l) => l.trim()).filter(Boolean).join(' ').replace(/\s+/g, ' '))
    .filter(Boolean);
}

// texto escrito na página: cada quebra de linha é um parágrafo
export function normalizarEdicao(texto) {
  return String(texto || '')
    .split(/\n+/)
    .map((p) => p.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .join('\n\n');
}

// partes do capítulo: o resumo (se houver) e cada registro da crônica com texto
export function segmentos(e) {
  const segs = [];
  const resumo = paragrafos(e.summary).join('\n\n');
  if (resumo) segs.push({ tipo: 'resumo', texto: resumo });
  (e.log || []).forEach((l, i) => {
    const t = paragrafos(l.text).join('\n\n');
    if (t) segs.push({ tipo: 'log', i, texto: t });
  });
  return segs;
}

export function textoDoCapitulo(e) {
  return segmentos(e).map((s) => s.texto).join('\n\n');
}

// assunto de uma entrada (o mesmo para "Guthos - I" e "Guthos - II")
export const assuntoDe = (e) => e.assunto || e.id;

// palavras de um texto, com a posição de cada uma; espaços com quebra de linha entre duas
// palavras viram QUEBRA
export function palavras(texto) {
  const out = [];
  const re = /\S+|\s+/g;
  let m;
  let quebra = null;
  while ((m = re.exec(texto))) {
    const s = m[0];
    if (/\S/.test(s)) {
      if (quebra) out.push(quebra);
      quebra = null;
      out.push({ t: s, ini: m.index, fim: m.index + s.length });
    } else if (out.length && s.includes('\n')) {
      quebra = { t: QUEBRA, ini: m.index, fim: m.index + s.length };
    }
  }
  return out;
}

// junta tokens de volta em texto (QUEBRA = linha em branco)
export function juntar(tokens) {
  let s = '';
  for (const t of tokens) {
    if (t.t === QUEBRA) {
      if (s) s += '\n\n';
    } else s += (s && !s.endsWith('\n') ? ' ' : '') + t.t;
  }
  return s.replace(/\n+$/, '');
}

// Comparação palavra a palavra (maior subsequência comum). a, b: listas de textos ou de
// tokens. Devolve, na ordem do texto: { tipo: 'igual', a, b } | { tipo: 'removida', a } |
// { tipo: 'nova', b }. Num trecho trocado, as removidas vêm antes das novas.
export function comparar(a, b) {
  const ta = a.map((x) => (typeof x === 'string' ? x : x.t));
  const tb = b.map((x) => (typeof x === 'string' ? x : x.t));
  const ops = [];
  let ini = 0;
  while (ini < ta.length && ini < tb.length && ta[ini] === tb[ini]) {
    ops.push({ tipo: 'igual', a: ini, b: ini });
    ini++;
  }
  let fa = ta.length, fb = tb.length;
  const fim = [];
  while (fa > ini && fb > ini && ta[fa - 1] === tb[fb - 1]) {
    fa--;
    fb--;
    fim.push({ tipo: 'igual', a: fa, b: fb });
  }
  const n = fa - ini, m = fb - ini;
  if (n * m > 4e6) {
    // trecho enorme: troca tudo (não acontece ao corrigir um capítulo)
    for (let i = 0; i < n; i++) ops.push({ tipo: 'removida', a: ini + i });
    for (let j = 0; j < m; j++) ops.push({ tipo: 'nova', b: ini + j });
  } else {
    const W = m + 1;
    const L = new Uint32Array((n + 1) * W);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        L[i * W + j] = ta[ini + i] === tb[ini + j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
      }
    }
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && ta[ini + i] === tb[ini + j] && L[i * W + j] === L[(i + 1) * W + j + 1] + 1) {
        ops.push({ tipo: 'igual', a: ini + i, b: ini + j });
        i++;
        j++;
      } else if (i < n && (j >= m || L[(i + 1) * W + j] >= L[i * W + j + 1])) {
        ops.push({ tipo: 'removida', a: ini + i });
        i++;
      } else {
        ops.push({ tipo: 'nova', b: ini + j });
        j++;
      }
    }
  }
  return ops.concat(fim.reverse());
}

// data da sessão no formato dos dados (dd/mm/aaaa)
export function dataSessao(iso) {
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

// Corrige o capítulo: devolve uma cópia da entrada com o resumo e a crônica novos e o passo
// no histórico (a mesma entrada, se nada mudou). O texto novo é distribuído pelas partes do
// capítulo (resumo, registros da crônica) pela própria comparação: cada divisa entre partes
// vai para onde a palavra dela foi parar.
export function corrigir(e, novoTexto, agora) {
  const segs = segmentos(e);
  const antes = segs.map((s) => s.texto).join('\n\n');
  const depois = normalizarEdicao(novoTexto);
  if (antes === depois) return e;
  const novo = { ...e, log: (e.log || []).map((l) => ({ ...l })) };
  if (!segs.length) {
    novo.log.push({ session: dataSessao(agora), text: depois });
  } else {
    const A = palavras(antes), B = palavras(depois);
    const posEmB = new Array(A.length);
    const mantida = new Set();
    let jb = 0;
    for (const op of comparar(A, B)) {
      if (op.tipo === 'nova') {
        jb++;
        continue;
      }
      posEmB[op.a] = jb;
      if (op.tipo === 'igual') {
        mantida.add(op.a);
        jb++;
      }
    }
    let inicio = 0;
    let idx = 0;
    segs.forEach((s, k) => {
      idx += palavras(s.texto).length;
      let corte = B.length, prox = B.length;
      if (k < segs.length - 1) {
        corte = posEmB[idx];
        prox = mantida.has(idx) ? corte + 1 : corte;
        idx++; // a QUEBRA entre as partes
      }
      const texto = juntar(B.slice(inicio, corte).filter((t, i, arr) => !(t.t === QUEBRA && (i === 0 || i === arr.length - 1))));
      if (s.tipo === 'resumo') novo.summary = texto;
      else novo.log[s.i].text = texto;
      inicio = prox;
    });
  }
  novo.historico = [...(e.historico || []), { em: agora, antes, depois }];
  novo.updatedAt = agora;
  return novo;
}

function hash(t) {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return h >>> 0;
}

// Os passos desde o texto original até o atual (e o que está sendo escrito, se houver).
// Um passo que não está no histórico (o texto mudou fora do livro) entra como implícito.
export function versoes(e, pendente = null) {
  const passos = [];
  const h = e.historico || [];
  const inicial = h.length ? h[0].antes : textoDoCapitulo(e);
  let atual = inicial;
  for (const p of h) {
    if (p.antes !== atual) passos.push({ antes: atual, depois: p.antes, implicito: true });
    passos.push({ antes: p.antes, depois: p.depois });
    atual = p.depois;
  }
  const agora = textoDoCapitulo(e);
  if (agora !== atual) {
    passos.push({ antes: atual, depois: agora, implicito: true });
    atual = agora;
  }
  // o que está sendo escrito (texto cru do campo: as posições valem para o cursor)
  if (pendente !== null) passos.push({ antes: atual, depois: pendente, pendente: true });
  return { inicial, passos };
}

// Palavras do capítulo como aparecem na página: { t, mao, riscada, semente?, ini?, fim? }.
// As que não estão riscadas formam o texto atual (ou o pendente), com a posição nele.
export function tokensComRasuras(e, { pendente = null } = {}) {
  const { inicial, passos } = versoes(e, pendente);
  let D = palavras(inicial).map((t) => ({ ...t, mao: false, riscada: false }));
  for (let k = 0; k < passos.length; k++) {
    const p = passos[k];
    const A = palavras(p.antes), B = palavras(p.depois);
    const ops = comparar(A, B);
    const out = [];
    let di = 0;
    let ok = true;
    const mortas = () => {
      while (di < D.length && D[di].riscada) out.push(D[di++]);
    };
    for (const op of ops) {
      mortas();
      if (op.tipo === 'nova') {
        const b = B[op.b];
        out.push({ ...b, mao: b.t !== QUEBRA, riscada: false });
        continue;
      }
      const tok = D[di++];
      if (!tok || tok.t !== A[op.a].t) {
        ok = false;
        break;
      }
      if (op.tipo === 'igual') out.push({ ...tok, ini: B[op.b].ini, fim: B[op.b].fim });
      else if (tok.t !== QUEBRA) out.push({ ...tok, riscada: true, semente: hash(`${e.id}:${k}:${op.a}`) });
    }
    if (!ok) {
      // histórico que não bate com o texto: mostra o texto do passo, sem rasuras
      D = palavras(p.depois).map((t) => ({ ...t, mao: false, riscada: false }));
      continue;
    }
    mortas();
    D = out;
  }
  return D;
}

// Marca onde está o cursor (pos no texto escrito) nas palavras da página: cursor = posição
// dentro da palavra; cursorDepois = depois da palavra e de um espaço; uma palavra vazia
// (vazia: true) marca o cursor num parágrafo ainda sem nada.
// Seleção [a, b) do texto: as palavras vivas que ela toca ganham sel = [início, fim] em
// letras da própria palavra (a página pinta o fundo delas).
export function marcarSelecao(D, a, b) {
  if (a === b) return D;
  if (a > b) [a, b] = [b, a];
  return D.map((t) => {
    if (t.riscada || t.t === QUEBRA || t.ini === undefined || t.vazia) return t;
    if (t.fim <= a || t.ini >= b) return t;
    return { ...t, sel: [Math.max(a, t.ini) - t.ini, Math.min(b, t.fim) - t.ini] };
  });
}

export function marcarCursor(D, texto, pos) {
  const out = D.map((t) => ({ ...t }));
  const vivas = [];
  out.forEach((t, i) => {
    if (!t.riscada && t.t !== QUEBRA && t.ini !== undefined) vivas.push([t, i]);
  });
  for (const [t] of vivas) {
    if (pos >= t.ini && pos <= t.fim) {
      t.cursor = pos - t.ini;
      return out;
    }
  }
  let antes = null, depois = null;
  for (const v of vivas) {
    if (v[0].fim < pos) antes = v;
    else if (v[0].ini > pos) {
      depois = v;
      break;
    }
  }
  const marca = { t: '', ini: pos, fim: pos, vazia: true, cursor: 0, mao: false, riscada: false };
  if (!antes && !depois) {
    out.push(marca);
    return out;
  }
  const quebraAntes = /\n/.test(texto.slice(antes ? antes[0].fim : 0, pos));
  const quebraDepois = /\n/.test(texto.slice(pos, depois ? depois[0].ini : texto.length));
  if (antes && !quebraAntes) {
    antes[0].cursorDepois = true;
    return out;
  }
  if (depois && !quebraDepois) {
    depois[0].cursor = 0;
    return out;
  }
  // parágrafo vazio (Enter no fim de um parágrafo, ou entre dois)
  if (depois) out.splice(depois[1], 0, marca, { t: QUEBRA });
  else out.push({ t: QUEBRA }, marca);
  return out;
}

// Momento de criação de um capítulo novo: agora, mas sempre depois do último capítulo da
// lista (o livro ordena por criação; nos dados de exemplo as datas estão no futuro).
export function momentoDepois(entradas, agoraIso) {
  let max = '';
  for (const e of entradas) {
    const q = e.createdAt || e.updatedAt || '';
    if (q > max) max = q;
  }
  if (!max || agoraIso > max) return agoraIso;
  const d = new Date(max.slice(0, 23) + (max.endsWith('Z') ? '' : 'Z'));
  if (Number.isNaN(d.getTime())) return agoraIso;
  return new Date(d.getTime() + 1000).toISOString();
}

// Capítulo novo, no formato de uma entrada do app
export function novaEntrada({ id, categoria, nome, texto, assunto = null, agora }) {
  const t = normalizarEdicao(texto);
  const e = {
    id,
    category: categoria,
    name: String(nome).trim(),
    summary: '',
    tags: [],
    related: [],
    log: t ? [{ session: dataSessao(agora), text: t }] : [],
    createdAt: agora,
    updatedAt: agora,
  };
  if (assunto) e.assunto = assunto;
  return e;
}

// ---------------------------------------------------------------- o que fica salvo
export function registrar(salvo, era, entrada) {
  const entradas = (salvo?.entradas || []).filter((r) => r.entrada.id !== entrada.id);
  entradas.push({ era, entrada });
  return { versao: 1, entradas };
}

// eras com as entradas salvas (novas no fim da era; corrigidas no lugar da original)
export function aplicarSalvo(eras, salvo) {
  if (!salvo?.entradas?.length) return eras;
  const porEra = new Map();
  for (const r of salvo.entradas) {
    if (!r?.entrada?.id) continue;
    if (!porEra.has(r.era)) porEra.set(r.era, []);
    porEra.get(r.era).push(r.entrada);
  }
  return eras.map((era) => {
    const lista = porEra.get(era.numero);
    if (!lista) return era;
    const entradas = (era.entradas || []).slice();
    for (const e of lista) {
      const i = entradas.findIndex((x) => x.id === e.id);
      if (i >= 0) entradas[i] = e;
      else entradas.push(e);
    }
    return { ...era, entradas };
  });
}
