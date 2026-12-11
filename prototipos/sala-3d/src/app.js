// A sala é a interface do Códice. O app abre codice://sala/index.html?app num QtWebEngine e
// injeta o qwebchannel.js; a ponte ("ponte", codice/sala/ponte.py) recebe e devolve tudo como
// texto JSON. No navegador comum (o protótipo solto), nada disto faz efeito: o que depende do
// app (Acervo, baú, mapa, importar) avisa que só funciona nele.

export const noApp = new URLSearchParams(globalThis.location?.search ?? '').has('app');
// a sala só lê quando não há onde gravar (?dados=usuario no protótipo solto); no app, grava
export const somenteLeitura = false;
export const AVISO_SO_LEITURA = 'Só leitura: estes dados são uma cópia, só para olhar';
export const AVISO_SO_NO_APP = 'Isto só funciona dentro do app do Códice';

let ponte = null;

/** Liga a ponte com o app; devolve null fora dele. */
export function conectarPonte() {
  if (!noApp || !window.qt?.webChannelTransport || !window.QWebChannel) return Promise.resolve(null);
  return new Promise((ok) => {
    // eslint-disable-next-line no-undef
    new QWebChannel(qt.webChannelTransport, (canal) => {
      ponte = canal.objects.ponte || null;
      ok(ponte);
    });
  });
}

/** Os dados do códice (o JSON de codice_dados.json), lidos do app; null fora dele. */
export function lerDadosDoApp() {
  if (typeof ponte?.lerDados !== 'function') return Promise.resolve(null);
  return new Promise((ok) => ponte.lerDados((texto) => ok(lerJson(texto))));
}

/** fn(dados) a cada salvamento no app (o Tomo mudou algo). */
export function aoMudarDados(fn) {
  ponte?.dadosMudaram?.connect((texto) => {
    const d = lerJson(texto);
    if (d) fn(d);
  });
}

function lerJson(texto) {
  try {
    const d = JSON.parse(texto);
    return d && typeof d === 'object' && Array.isArray(d.entries) ? d : null;
  } catch {
    return null;
  }
}

/** Chama um slot da ponte e devolve a resposta (o JSON lido). valor: undefined = slot sem
 *  argumento; texto vai como está; o resto, em JSON. Fora do app (ou sem o slot):
 *  { ok: false, erro, foraDoApp: true }. */
export function chamar(metodo, valor) {
  const fn = ponte?.[metodo];
  if (typeof fn !== 'function') return Promise.resolve({ ok: false, erro: AVISO_SO_NO_APP, foraDoApp: true });
  return new Promise((ok) => {
    const cb = (texto) => {
      try {
        ok(JSON.parse(texto));
      } catch {
        ok(texto);
      }
    };
    if (valor === undefined) fn(cb);
    else fn(typeof valor === 'string' ? valor : JSON.stringify(valor ?? null), cb);
  });
}

/** fn(valor) a cada vez que o app emite o sinal (texto JSON lido; sinais sem valor: fn()). */
export function ouvir(sinal, fn) {
  ponte?.[sinal]?.connect((texto) => {
    if (texto === undefined) return fn();
    try {
      fn(JSON.parse(texto));
    } catch {
      fn(texto);
    }
  });
}

/** Chama um slot da ponte (se houver) com o valor em JSON, sem esperar resposta. */
export function enviar(metodo, valor) {
  const fn = ponte?.[metodo];
  if (typeof fn !== 'function') return;
  fn(typeof valor === 'string' ? valor : JSON.stringify(valor ?? null));
}

/** O WebGL 2 desta máquina: { gpu, versao } ou null se não houver. */
export function infoWebgl2() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const info = {
      gpu: String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
      versao: String(gl.getParameter(gl.VERSION)),
      cronometroGpu: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'),
    };
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return info;
  } catch {
    return null;
  }
}

/** Erros não tratados vão para o app (que os imprime e o autoteste registra). */
export function repassarErros() {
  if (!noApp) return;
  window.addEventListener('error', (e) => enviar('informarErro', `${e.message} (${e.filename}:${e.lineno})`));
  window.addEventListener('unhandledrejection', (e) => enviar('informarErro', `promessa: ${e.reason?.stack || e.reason}`));
}

/** Estatística de uma lista de intervalos (ms). */
export function resumoDosQuadros(intervalos) {
  const ord = [...intervalos].sort((a, b) => a - b);
  const q = (p) => (ord.length ? ord[Math.min(ord.length - 1, Math.floor(p * ord.length))] : 0);
  const soma = intervalos.reduce((s, v) => s + v, 0);
  return {
    quadros: intervalos.length,
    fps: soma > 0 ? (intervalos.length * 1000) / soma : 0,
    medianaMs: q(0.5),
    p95Ms: q(0.95),
    piorMs: ord.length ? ord[ord.length - 1] : 0,
  };
}

/** Mede os quadros por `segundos` (pelo requestAnimationFrame) e manda o resultado ao app. */
export function medirQuadros(segundos = 5, extra = () => ({})) {
  return new Promise((ok) => {
    const intervalos = [];
    let anterior = null;
    const fim = performance.now() + segundos * 1000;
    const passo = (t) => {
      if (anterior !== null) intervalos.push(t - anterior);
      anterior = t;
      if (t < fim) requestAnimationFrame(passo);
      else {
        const r = { ...resumoDosQuadros(intervalos), segundos, ...extra() };
        enviar('informarMedida', r);
        ok(r);
      }
    };
    requestAnimationFrame(passo);
  });
}
