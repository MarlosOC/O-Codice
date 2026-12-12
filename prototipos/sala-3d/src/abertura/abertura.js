// A tela de abertura (o primeiro script da página, antes de main.js): a constelação do emblema
// fica por cima de tudo enquanto a cena e os dados carregam (de 3 a 5 s). Clique ou tecla pula
// para a sala assim que ela estiver pronta (antes disso, o pedido fica guardado). Se a sala
// demorar, a constelação completa continua "respirando".
//
// O desenho é de desenho.js, num Worker com OffscreenCanvas (trabalhador.js), que não trava
// enquanto main.js monta a sala; sem Worker, roda aqui mesmo. "O Códice" e "crônicas do reino"
// são DOM (as fontes e as cores do tema, ui/tema-arcano.css), com animação de CSS.
//
// Sem abertura: ?semabertura, ?t (tempo fixo: capturas), ?observatorio, e em navegadores
// automatizados (navigator.webdriver: as ferramentas de captura e medida), a não ser com
// ?abertura. ?abertura=video: nada anda sozinho; window.__abertura.desenharEm(t) desenha um
// instante (ferramentas/video_abertura.py grava o vídeo quadro a quadro).
import { CONFIG } from '../config.js';
import EMBLEMA from './emblema.json';
import { criarDesenho } from './desenho.js';

const params = new URLSearchParams(location.search);
const modoVideo = params.get('abertura') === 'video';
const ativa = !params.has('semabertura') && !params.has('t') && !params.has('observatorio') && (!navigator.webdriver || params.has('abertura'));

window.__abertura = { ativa, terminou: !ativa, fase: ativa ? 'montando' : 'fim', worker: false };
if (ativa) iniciar();

function iniciar() {
  const C = CONFIG.abertura;
  const reduzido = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = getComputedStyle(document.documentElement);
  const v = (nome) => css.getPropertyValue(nome).trim();
  const cores = {
    fundo: v('--arc-fundo-pagina'),
    ouro: v('--arc-ouro'),
    ouroClaro: v('--arc-ouro-claro'),
    ciano: v('--arc-ciano'),
    luar: v('--arc-luar'),
    cats: Object.fromEntries(['personagem', 'jogador', 'local', 'evento', 'faccao', 'item', 'lore'].map((k) => [k, v(`--arc-cat-${k}`)])),
  };

  // ---------------------------------------------------------------- a camada
  const camada = document.createElement('div');
  camada.id = 'abertura';
  camada.className = reduzido ? 'reduzido' : '';
  camada.setAttribute('role', 'img');
  camada.setAttribute('aria-label', 'O Códice: crônicas do reino');
  const canvas = document.createElement('canvas');
  const titulo = document.createElement('div');
  titulo.className = 'abertura-titulo';
  const nome = document.createElement('div');
  nome.className = 'abertura-nome';
  nome.textContent = 'O Códice';
  const sub = document.createElement('div');
  sub.className = 'abertura-sub';
  sub.textContent = 'crônicas do reino';
  titulo.append(nome, sub);
  camada.append(canvas, titulo);
  // o título aparece com o ouro (o mesmo relógio da animação: começa agora)
  const T = reduzido ? { ...C, ...C.reduzido } : C;
  camada.style.setProperty('--abertura-titulo-atraso', `${T.titulo.inicio}s`);
  camada.style.setProperty('--abertura-titulo-duracao', `${C.titulo.duracao}s`);
  camada.style.setProperty('--abertura-centro-y', `${C.emblema.centroY * 100}vh`);
  camada.style.setProperty('--abertura-raio', `${C.emblema.raio * 100}vmin`);
  if (modoVideo) camada.classList.add('video');
  document.body.appendChild(camada);

  const tamanho = () => ({ largura: window.innerWidth || 1, altura: window.innerHeight || 1, dpr: window.devicePixelRatio || 1 });

  const comeco = performance.now();

  // ---------------------------------------------------------------- o desenho (Worker ou aqui)
  let enviar;
  let local = null;
  const aoMensagem = (m) => {
    if (m.tipo === 'fase') {
      window.__abertura.fase = m.fase;
      // quando cada fase começou (s desde a camada; só para medir)
      if (m.epoca) (window.__abertura.fases ||= {})[m.fase] = +((m.epoca - performance.timeOrigin - comeco) / 1000).toFixed(2);
      camada.dataset.fase = m.fase;
      if (m.fase === 'desfazendo') camada.classList.add('desfazendo');
    } else if (m.tipo === 'fim') terminar();
    else if (m.tipo === 'desenhou') esperandoQuadro?.(m);
  };
  try {
    if (!canvas.transferControlToOffscreen || typeof Worker === 'undefined' || params.has('aberturaSemWorker')) throw new Error('sem worker');
    const off = canvas.transferControlToOffscreen();
    const w = new Worker(new URL('./trabalhador.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => aoMensagem(e.data);
    w.onerror = (e) => console.error('abertura: o Worker falhou', e.message);
    enviar = (m, transferir) => w.postMessage(m, transferir || []);
    enviar({ tipo: 'iniciar', canvas: off, ...tamanho(), cores, config: C, emblema: EMBLEMA, reduzido, video: modoVideo }, [off]);
    window.__abertura.worker = true;
  } catch {
    // sem Worker: o mesmo desenho, na página (trava junto com ela enquanto a sala monta)
    const ctx = canvas.getContext('2d');
    local = criarDesenho({ ctx, cores, C, emblema: EMBLEMA, reduzido });
    const ajustar = ({ largura, altura, dpr }) => {
      local.redimensionar(largura, altura, dpr);
      canvas.width = Math.round(largura * dpr);
      canvas.height = Math.round(altura * dpr);
    };
    ajustar(tamanho());
    let ultima = '';
    const desenhar = (t) => {
      const fase = local.quadro(t);
      if (fase !== ultima) aoMensagem({ tipo: 'fase', fase: (ultima = fase) });
      if (fase === 'fim') aoMensagem({ tipo: 'fim' });
      return fase;
    };
    enviar = (m) => {
      if (m.tipo === 'tamanho') ajustar(m);
      else if (m.tipo === 'pronta') local.pronta(m.alvos);
      else if (m.tipo === 'pular') local.pular();
      else if (m.tipo === 'quadro') aoMensagem({ tipo: 'desenhou', t: m.t, fase: desenhar(m.t) });
    };
    if (!modoVideo) {
      const inicio = performance.now();
      const laco = (agora) => {
        if (desenhar((agora - inicio) / 1000) !== 'fim') requestAnimationFrame(laco);
      };
      requestAnimationFrame(laco);
    }
  }
  window.addEventListener('resize', () => enviar({ tipo: 'tamanho', ...tamanho() }));

  // ---------------------------------------------------------------- pular (clique ou tecla)
  let pediuPular = false;
  const pular = (e) => {
    // nada chega à sala enquanto a abertura estiver na tela (F11 é do app e continua valendo)
    e.preventDefault();
    e.stopImmediatePropagation();
    if (modoVideo || pediuPular) return;
    pediuPular = true;
    if (avisada) enviar({ tipo: 'pular' });
  };
  window.addEventListener('keydown', pular, true);
  camada.addEventListener('pointerdown', pular);
  for (const ev of ['wheel', 'pointermove', 'pointerup', 'click', 'contextmenu']) camada.addEventListener(ev, (e) => e.stopPropagation());

  // ---------------------------------------------------------------- a sala ficou pronta?
  let avisada = false;
  function avisarPronta() {
    if (avisada) return;
    avisada = true;
    window.__abertura.prontaEm = +((performance.now() - comeco) / 1000).toFixed(2);
    const alvos = window.__sala?.pontosDaPoeira?.(C.desfazer.alvos) || [];
    enviar({ tipo: 'pronta', alvos });
    if (pediuPular) enviar({ tipo: 'pular' });
  }
  const vigia = setInterval(() => {
    if (modoVideo) return;
    // se a sala nunca ficar pronta (um erro), a abertura sai mesmo assim
    if (window.__sala?.pronta || performance.now() - comeco > C.limite * 1000) avisarPronta();
  }, 100);

  function terminar() {
    clearInterval(vigia);
    window.removeEventListener('keydown', pular, true);
    camada.remove();
    window.__abertura.terminou = true;
    window.__abertura.fase = 'fim';
    window.__abertura.duracao = +((performance.now() - comeco) / 1000).toFixed(2); // s na tela
  }

  // ---------------------------------------------------------------- modo vídeo
  let esperandoQuadro = null;
  if (modoVideo) {
    /** desenha o instante t (s); pronta: a partir dele, a sala conta como pronta */
    window.__abertura.desenharEm = (t, { pronta = false } = {}) => new Promise((resolver) => {
      if (pronta) avisarPronta();
      // o título segue o mesmo relógio
      const k = Math.min(1, Math.max(0, (t - T.titulo.inicio) / C.titulo.duracao));
      titulo.style.opacity = camada.classList.contains('desfazendo') ? '0' : String(k);
      titulo.style.transform = `translateY(${(1 - k) * 8}px)`;
      esperandoQuadro = (m) => {
        esperandoQuadro = null;
        resolver(m.fase);
      };
      enviar({ tipo: 'quadro', t });
    });
  }
}
