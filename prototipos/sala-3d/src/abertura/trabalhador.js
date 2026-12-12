// O Worker da tela de abertura: desenha a constelação num OffscreenCanvas, fora da linha de
// execução da página. Assim a animação continua fluida enquanto a página monta a sala (texturas,
// malhas e dados travam a página por alguns segundos).
//
// mensagens da página: iniciar { canvas, largura, altura, dpr, cores, config, emblema, reduzido,
// video }, tamanho { largura, altura, dpr }, pronta { alvos }, pular, quadro { t } (só no modo
// vídeo: desenha o instante pedido). Respostas: fase { fase } (quando muda), desenhou { t, fase },
// fim.
import { criarDesenho } from './desenho.js';

let desenho = null;
let inicio = 0;
let video = false;
let ultimaFase = '';

function desenhar(t) {
  const fase = desenho.quadro(t);
  if (fase !== ultimaFase) {
    ultimaFase = fase;
    self.postMessage({ tipo: 'fase', fase, t, epoca: performance.timeOrigin + performance.now() });
  }
  if (fase === 'fim') self.postMessage({ tipo: 'fim' });
  return fase;
}

function laco(agora) {
  if (desenhar((agora - inicio) / 1000) !== 'fim') self.requestAnimationFrame(laco);
}

self.onmessage = ({ data: m }) => {
  if (m.tipo === 'iniciar') {
    const ctx = m.canvas.getContext('2d');
    desenho = criarDesenho({ ctx, cores: m.cores, C: m.config, emblema: m.emblema, reduzido: m.reduzido });
    desenho.redimensionar(m.largura, m.altura, m.dpr);
    m.canvas.width = Math.round(m.largura * m.dpr);
    m.canvas.height = Math.round(m.altura * m.dpr);
    self.canvas = m.canvas;
    video = !!m.video;
    inicio = performance.now();
    if (!video) self.requestAnimationFrame(laco);
  } else if (!desenho) {
    return;
  } else if (m.tipo === 'tamanho') {
    desenho.redimensionar(m.largura, m.altura, m.dpr);
    self.canvas.width = Math.round(m.largura * m.dpr);
    self.canvas.height = Math.round(m.altura * m.dpr);
  } else if (m.tipo === 'pronta') desenho.pronta(m.alvos);
  else if (m.tipo === 'pular') desenho.pular();
  else if (m.tipo === 'quadro') {
    const fase = desenhar(m.t);
    self.postMessage({ tipo: 'desenhou', t: m.t, fase });
  }
};
