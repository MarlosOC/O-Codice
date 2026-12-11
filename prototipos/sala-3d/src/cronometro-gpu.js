// Cronômetro de GPU (só para medir: ?gpu na URL). Mede quanto tempo a placa leva em cada passe
// do pós-processamento, com EXT_disjoint_timer_query_webgl2. O tempo de um quadro inteiro pela
// CPU não serve para comparar: o navegador enfileira o trabalho da GPU e o intervalo entre
// quadros oscila. Os resultados chegam alguns quadros depois (as consultas são assíncronas).
// Uma consulta de cada vez: os passes são medidos um depois do outro, nunca aninhados.

export function criarCronometroGPU(renderer, janela = 120) {
  const gl = renderer.getContext();
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) return null;
  const livres = [];
  const pendentes = []; // { q, nome, quadro }
  const amostras = new Map(); // nome -> [ms, ...] (as últimas `janela`)
  const totais = []; // ms por quadro (soma dos passes)
  let quadro = 0;
  let somaDoQuadro = { quadro: -1, ms: 0 };

  function guardar(lista, v) {
    lista.push(v);
    if (lista.length > janela) lista.shift();
  }
  function coletar() {
    const disjunto = gl.getParameter(ext.GPU_DISJOINT_EXT);
    while (pendentes.length) {
      const p = pendentes[0];
      if (!gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE)) break;
      pendentes.shift();
      const ms = gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6;
      livres.push(p.q);
      if (disjunto) continue;
      if (!amostras.has(p.nome)) amostras.set(p.nome, []);
      guardar(amostras.get(p.nome), ms);
      if (p.quadro !== somaDoQuadro.quadro) {
        if (somaDoQuadro.quadro >= 0) guardar(totais, somaDoQuadro.ms);
        somaDoQuadro = { quadro: p.quadro, ms: 0 };
      }
      somaDoQuadro.ms += ms;
    }
  }
  const mediana = (l) => {
    if (!l.length) return 0;
    const s = [...l].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };

  return {
    // mede fn() na GPU sob este nome
    medir(nome, fn) {
      const q = livres.pop() || gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      try {
        return fn();
      } finally {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        pendentes.push({ q, nome, quadro });
      }
    },
    // no começo de cada quadro: recolhe as consultas prontas e conta o quadro
    novoQuadro() {
      coletar();
      quadro++;
    },
    // troca os render() dos passes de um EffectComposer por versões medidas
    medirComposer(composer, nomes = []) {
      composer.passes.forEach((passo, i) => {
        const nome = nomes[i] || passo.constructor.name || `passo ${i}`;
        const render = passo.render.bind(passo);
        passo.render = (...a) => this.medir(nome, () => render(...a));
      });
      const render = composer.render.bind(composer);
      composer.render = (...a) => {
        this.novoQuadro();
        return render(...a);
      };
    },
    // medianas (ms) das últimas `janela` amostras
    get resultado() {
      const passes = {};
      for (const [nome, l] of amostras) passes[nome] = mediana(l);
      return { total: mediana(totais), passes, quadros: totais.length };
    },
    zerar() {
      amostras.clear();
      totais.length = 0;
    },
  };
}

// um cronômetro só para a página (as duas salas), quando a URL tem ?gpu
let unico;
export function cronometroDaPagina(renderer) {
  if (!new URLSearchParams(location.search).has('gpu')) return null;
  if (unico === undefined) unico = criarCronometroGPU(renderer);
  return unico;
}
