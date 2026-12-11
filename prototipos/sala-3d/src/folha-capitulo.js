// A folha de um capítulo (botão "Folha" do livro aberto): o que não cabe na página e só o
// formulário antigo tinha. Outros nomes (apelidos e títulos), tags, a sessão de cada registro da
// crônica, os laços com outras inscrições (tipo + alvo; um nome ainda não cadastrado leva a
// categoria), a folha de personagem dos PJs (raça, classe, terra natal, história, filiações),
// "Segundo os livros" (o que o Oráculo resumiu e você aprovou, só leitura) e arrancar o capítulo.
//
// gravar(id, campos) e arrancar(id) devolvem { ok, erro }: no app vão pela ponte; no protótipo
// solto, ficam no navegador (main.js). A folha não decide nada sozinha.
import { criarFolio, el, botao, campo, entradaTexto, linhaDeAviso } from './folio.js';
import { CATEGORIAS, MAPA_CATEGORIAS, TIPOS_LACO, TIPO_PADRAO, CATEGORIA_PJ, categoria as categoriaDe, normalizarTexto, pjDe } from './modelo.js';
import { lacosDe } from './deteccao.js';
import { perguntar } from './escrever.js';

const espacos = (s) => String(s || '').split(/\s+/).filter(Boolean).join(' ');

function escolha(opcoes, valor, classe = 'folio-escolher') {
  const s = el('select', classe);
  for (const [v, t] of opcoes) {
    const o = el('option', '', t);
    o.value = v;
    s.append(o);
  }
  s.value = valor;
  return s;
}

export function criarFolhaDoCapitulo({ todasAsEntradas, gravar, arrancar, abrirFonte = null, aviso = null }) {
  const folio = criarFolio({ classe: 'folha-capitulo', lado: 'direita', largura: 520, titulo: 'Folha' });
  const avisoLinha = linhaDeAviso();
  let entrada = null;
  let opcoes = []; // capítulos da dupla aberta [{ id, nome }]
  let lista = null; // <datalist> com "Nome · Categoria" de todas as inscrições
  let porTexto = new Map(); // texto da lista -> entrada
  let porNome = new Map(); // nome normalizado -> [entradas]

  function montarIndice() {
    const todas = todasAsEntradas().filter((e) => e?.id && e !== entrada && e.id !== entrada?.id);
    porTexto = new Map();
    porNome = new Map();
    lista = el('datalist');
    lista.id = 'folha-alvos';
    for (const e of todas) {
      const t = `${e.name} · ${categoriaDe(e.category).rotulo}`;
      if (!porTexto.has(t)) {
        porTexto.set(t, e);
        const o = el('option');
        o.value = t;
        lista.append(o);
      }
      const k = espacos(normalizarTexto(e.name));
      if (!porNome.has(k)) porNome.set(k, []);
      porNome.get(k).push(e);
    }
  }
  // a inscrição cadastrada que o texto digitado aponta, ou null se o nome é novo
  function resolver(texto) {
    texto = espacos(texto);
    if (porTexto.has(texto)) return porTexto.get(texto);
    const achadas = porNome.get(espacos(normalizarTexto(texto))) || [];
    return achadas.length === 1 ? achadas[0] : null;
  }
  const nomeDoTexto = (texto) => {
    const e = resolver(texto);
    return e ? e.name : espacos(texto).replace(/ · [^·]+$/, '');
  };

  // uma linha de alvo: nome (com a lista) + categoria (só quando o nome não está cadastrado)
  function alvo(valor, cat, padrao = 'personagem') {
    const nome = entradaTexto(valor, 'nome de uma inscrição…');
    nome.setAttribute('list', 'folha-alvos');
    const c = escolha(CATEGORIAS.map((x) => [x.chave, x.rotulo]), MAPA_CATEGORIAS[cat] ? cat : padrao);
    c.title = 'Categoria do nome ainda não cadastrado';
    const atualizar = () => (c.hidden = !espacos(nome.value) || !!resolver(nome.value));
    nome.addEventListener('input', atualizar);
    atualizar();
    return {
      nome,
      categoria: c,
      valor() {
        const t = espacos(nome.value);
        if (!t) return null;
        const e = resolver(t);
        return e ? { name: e.name, category: e.category } : { name: nomeDoTexto(t), category: c.value };
      },
    };
  }

  function montar() {
    montarIndice();
    const cat = categoriaDe(entrada.category);
    folio.titulo(entrada.name, `${cat.rotulo}`);
    const nos = [lista];

    if (opcoes.length > 1) {
      const sel = escolha(opcoes.map((o) => [o.id, o.nome]), entrada.id, 'folio-escolher largo');
      sel.title = 'Capítulos nestas páginas';
      sel.addEventListener('change', () => abrirEntrada(sel.value));
      nos.push(campo('Capítulo', sel));
    }

    const nome = entradaTexto(entrada.name);
    const apelidos = entradaTexto((entrada.aliases || []).join(', '), 'separados por vírgula');
    const tags = entradaTexto((entrada.tags || []).join(', '), 'separadas por vírgula');
    nos.push(
      campo('Nome', nome),
      campo('Outros nomes', apelidos, 'Apelidos e títulos: também são usados para sugerir laços.'),
      campo('Tags', tags)
    );

    // sessões dos registros da crônica
    const sessoes = new Map();
    const log = Array.isArray(entrada.log) ? entrada.log : [];
    if (log.length) {
      const s = el('section', 'folio-secao');
      s.append(el('h3', 'folio-secao-titulo', 'Sessões dos registros'));
      log.forEach((l, i) => {
        const linha = el('div', 'folha-registro');
        const sessao = entradaTexto(l?.session || '', 'sessão');
        sessao.classList.add('curta');
        sessoes.set(i, sessao);
        const texto = String(l?.text || '');
        linha.append(sessao, el('span', 'folha-registro-texto', texto.length > 90 ? `${texto.slice(0, 90)}…` : texto));
        s.append(linha);
      });
      nos.push(s);
    }

    // laços declarados nesta inscrição
    const linhasLaco = [];
    const caixaLacos = el('div', 'folha-lacos');
    const novaLinhaLaco = (r = {}) => {
      const l = el('div', 'folha-laco');
      const tipo = escolha(TIPOS_LACO.map((t) => [t.chave, t.rotulo]), TIPOS_LACO.some((t) => t.chave === r.type) ? r.type : TIPO_PADRAO);
      const a = alvo(r.name || '', r.category);
      const item = { tipo, alvo: a, l };
      const tirar = botao('×', () => {
        l.remove();
        linhasLaco.splice(linhasLaco.indexOf(item), 1);
      }, 'leve tirar', 'Tirar este laço');
      l.append(tipo, a.nome, a.categoria, tirar);
      caixaLacos.append(l);
      linhasLaco.push(item);
      return item;
    };
    for (const r of Array.isArray(entrada.related) ? entrada.related : []) if (r?.name) novaLinhaLaco(r);
    const sLacos = el('section', 'folio-secao');
    sLacos.append(
      el('h3', 'folio-secao-titulo', 'Laços'),
      el('p', 'folio-dica', 'Escolha o tipo e a inscrição (pode digitar um nome ainda não cadastrado).'),
      caixaLacos,
      botao('+ laço', () => novaLinhaLaco().alvo.nome.focus(), 'leve')
    );
    const entrando = lacosDe(todasAsEntradas(), entrada).filter((r) => r.sentido === 'in');
    if (entrando.length) {
      sLacos.append(el('p', 'folio-dica', 'Declarados em outras inscrições (para mudar, abra a folha delas):'));
      const ul = el('ul', 'folha-entrando');
      for (const r of entrando) ul.append(el('li', '', `${r.rotulo}: ${r.nome}`));
      sLacos.append(ul);
    }
    nos.push(sLacos);

    // folha de personagem (só PJ)
    let lerPj = null;
    if (entrada.category === CATEGORIA_PJ) {
      const pj = pjDe(entrada);
      const raca = entradaTexto(pj.raca), classe = entradaTexto(pj.classe);
      const natal = alvo(pj.nascimento, 'local', 'local');
      natal.categoria.hidden = true; // a terra natal é sempre um local
      const historia = el('textarea', 'folio-area');
      historia.rows = 4;
      historia.value = pj.historia;
      const filiacoes = [];
      const caixaFil = el('div', 'folha-filiacoes');
      const ultimaSessao = () => {
        const todas = todasAsEntradas().flatMap((e) => (Array.isArray(e.log) ? e.log.map((l) => l?.session || '') : [])).filter(Boolean);
        return todas.at(-1) || '';
      };
      const novaFiliacao = (f = {}) => {
        const b = el('div', 'folha-filiacao');
        const a = alvo(f.name || '', f.category || 'faccao', 'faccao');
        const desde = entradaTexto(f.desde || '', 'desde (sessão)');
        const ate = entradaTexto(f.ate || '', 'até (vazio = ativa)');
        const nota = entradaTexto(f.nota || '', 'nota');
        const item = { a, desde, ate, nota };
        const encerrar = botao('Encerrar', () => {
          if (!ate.value) ate.value = ultimaSessao();
          ate.focus();
          ate.select();
        }, 'leve', 'Marcar a sessão em que a filiação terminou');
        const tirar = botao('×', () => {
          b.remove();
          filiacoes.splice(filiacoes.indexOf(item), 1);
        }, 'leve tirar', 'Tirar esta filiação');
        b.append(el('div', 'folio-linha', a.nome, a.categoria, tirar), el('div', 'folio-linha', desde, ate, encerrar), nota);
        caixaFil.append(b);
        filiacoes.push(item);
        return item;
      };
      pj.filiacoes.forEach(novaFiliacao);
      const s = el('section', 'folio-secao');
      s.append(
        el('h3', 'folio-secao-titulo', 'Folha de personagem'),
        el('div', 'folio-linha', campo('Raça', raca), campo('Classe', classe)),
        campo('Terra natal', natal.nome),
        campo('História', historia),
        el('h3', 'folio-secao-titulo menor', 'Filiações'),
        caixaFil,
        botao('+ filiação', () => novaFiliacao().a.nome.focus(), 'leve')
      );
      nos.push(s);
      lerPj = () => ({
        raca: raca.value.trim(),
        classe: classe.value.trim(),
        nascimento: natal.valor()?.name || '',
        historia: historia.value.trim(),
        filiacoes: filiacoes.map((f) => {
          const v = f.a.valor();
          return v && { ...v, desde: f.desde.value.trim(), ate: f.ate.value.trim(), nota: f.nota.value.trim() };
        }).filter(Boolean),
      });
    }

    // segundo os livros (a camada canon: só leitura)
    const canon = entrada.canon && typeof entrada.canon === 'object' ? entrada.canon : null;
    if (canon && (canon.resumo || canon.fatos?.length)) {
      const s = el('section', 'folio-secao folha-canon');
      s.append(el('h3', 'folio-secao-titulo', 'Segundo os livros'));
      const data = String(canon.data || '').slice(0, 10).split('-').reverse().join('/');
      s.append(el('p', 'folio-dica', `resumido por ${canon.modelo || '?'}${data ? ` em ${data}` : ''} · aprovado por você`));
      const citacoes = (fontes) => {
        const linha = el('div', 'folha-citacoes');
        for (const f of fontes || []) {
          const pag = f.pagina ?? '?';
          const t = `${f.sigla || '?'}, p. ${pag}${f.pagina_fim && f.pagina_fim !== pag ? `–${f.pagina_fim}` : ''}`;
          const c = botao(t, () => abrirFonte?.(f, entrada), 'citacao', 'Abrir o livro nesta página');
          linha.append(c);
        }
        return linha;
      };
      if (canon.resumo) s.append(el('p', 'folio-texto', canon.resumo), citacoes(canon.fontes_resumo));
      for (const f of canon.fatos || []) s.append(el('p', 'folio-texto', `✦ ${f.texto || ''}`), citacoes(f.fontes));
      nos.push(s);
    }

    nos.push(avisoLinha);
    avisoLinha.mostrar('');

    const salvar = botao('Salvar', async () => {
      if (!espacos(nome.value)) return avisoLinha.mostrar('Dê um nome para a inscrição.', true);
      const campos = {
        name: nome.value,
        aliases: apelidos.value,
        tags: tags.value.split(','),
        related: linhasLaco.map((l) => {
          const v = l.alvo.valor();
          return v && { ...v, type: l.tipo.value };
        }).filter(Boolean),
        sessoes: Object.fromEntries([...sessoes].map(([i, s]) => [i, s.value])),
      };
      if (lerPj) campos.pj = lerPj();
      salvar.disabled = true;
      const r = await gravar(entrada.id, campos);
      salvar.disabled = false;
      if (r?.ok) {
        aviso?.('Folha guardada');
        folio.fechar();
      } else avisoLinha.mostrar(r?.erro || 'Não consegui guardar.', true);
    }, 'primario');
    const tirarCapitulo = botao('Arrancar o capítulo', async () => {
      const sim = await perguntar({
        titulo: 'Arrancar o capítulo',
        texto: `Arrancar "${entrada.name}" do livro? A inscrição sai do Códice (o estado de agora fica guardado no histórico de versões, no baú).`,
        sim: 'Arrancar',
        nao: 'Cancelar',
      });
      if (!sim) return;
      const r = await arrancar(entrada.id);
      if (r?.ok) {
        aviso?.('Capítulo arrancado');
        folio.fechar();
      } else avisoLinha.mostrar(r?.erro || 'Não consegui arrancar o capítulo.', true);
    }, 'perigo leve');
    folio.mostrar(nos, [tirarCapitulo, el('span', 'folio-espaco'), botao('Cancelar', () => folio.fechar(), 'leve'), salvar]);
  }

  function abrirEntrada(id) {
    const e = todasAsEntradas().find((x) => x.id === id);
    if (!e) return false;
    entrada = e;
    montar();
    return true;
  }

  return {
    get aberta() {
      return folio.aberto;
    },
    get entrada() {
      return entrada;
    },
    /** capitulos: [{ id, nome }] da dupla aberta; abre a folha do primeiro */
    abrir(capitulos) {
      opcoes = capitulos.filter((c) => c?.id);
      if (!opcoes.length) return false;
      if (!abrirEntrada(opcoes[0].id)) return false;
      folio.abrir();
      return true;
    },
    fechar: () => folio.fechar(),
  };
}
