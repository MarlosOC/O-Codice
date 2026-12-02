// Lombadas desenhadas em canvas, reunidas em atlas (uma textura para muitos livros).
// Cada célula do atlas tem a lombada (LARG_LOMBADA px) e, ao lado, uma amostra só de
// couro (LARG_COURO px) que as capas usam. Duas texturas paralelas:
//   cor     — couro, nervuras, dourado e texto;
//   mascara — G = rugosidade, B = metalicidade (o dourado reflete a luz da vela).
import * as THREE from 'three';
import { romano } from './acervo.js';
import { aleatorio } from './texturas.js';

export const LARG_LOMBADA = 128;
export const LARG_COURO = 32;
export const CEL_L = LARG_LOMBADA + LARG_COURO;
export const CEL_A = 640;
const LARG_ATLAS = 4096;
const COLUNAS = Math.floor(LARG_ATLAS / CEL_L);
const LINHAS_MAX = Math.floor(4096 / CEL_A);
export const POR_ATLAS = COLUNAS * LINHAS_MAX;

const OURO = '#c9a24e';
const FONTE = 'Cinzel';

let fontePronta = null;
export function carregarFonte() {
  if (!fontePronta) {
    const f = new FontFace(FONTE, 'url(./fonts/Cinzel.ttf)', { weight: '400 900' });
    fontePronta = f.load().then((ff) => document.fonts.add(ff)).catch((e) => {
      console.warn('Fonte Cinzel não carregou; usando serifada do sistema.', e);
    });
  }
  return fontePronta;
}

// Desenha a mesma forma na cor e na máscara (para o dourado ser metálico)
function emOuro(cor, masc, desenhar, { brilho = 1 } = {}) {
  cor.save();
  masc.save();
  desenhar(cor, true);
  desenhar(masc, false);
  cor.restore();
  masc.restore();
}

function hashTexto(t) {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return h >>> 0;
}

function desenharLombada(cor, masc, x0, y0, livro) {
  const { volume, tema } = livro;
  const W = LARG_LOMBADA, H = CEL_A;
  const rnd = aleatorio(hashTexto(volume.id));
  const base = new THREE.Color(tema.couro).offsetHSL(0, (rnd() - 0.5) * 0.04, (rnd() - 0.5) * 0.04);

  // ---- couro: lombada + amostra para as capas
  for (const [x, w] of [[x0, W], [x0 + W, LARG_COURO]]) {
    cor.fillStyle = `#${base.getHexString()}`;
    cor.fillRect(x, y0, w, H);
  }
  masc.fillStyle = 'rgb(0,235,0)'; // couro: rugosidade ~0.92, sem metal (de viés, couro liso parece cinza)
  masc.fillRect(x0, y0, CEL_L, H);

  // curvatura da lombada: mais claro no meio, escuro nas bordas
  const g = cor.createLinearGradient(x0, 0, x0 + W, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.18, 'rgba(0,0,0,0.12)');
  g.addColorStop(0.45, 'rgba(255,235,200,0.10)');
  g.addColorStop(0.8, 'rgba(0,0,0,0.15)');
  g.addColorStop(1, 'rgba(0,0,0,0.6)');
  cor.fillStyle = g;
  cor.fillRect(x0, y0, W, H);

  // grão e desgaste do couro (também na amostra das capas)
  for (let i = 0; i < 1400; i++) {
    const v = rnd() < 0.5 ? 0 : 255;
    cor.fillStyle = `rgba(${v},${v},${v},${0.03 + rnd() * 0.06})`;
    cor.fillRect(x0 + rnd() * CEL_L, y0 + rnd() * H, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  for (let i = 0; i < 10; i++) {
    const sx = x0 + rnd() * W, sy = y0 + (rnd() < 0.5 ? rnd() * 60 : H - rnd() * 60), r = 6 + rnd() * 20;
    const gg = cor.createRadialGradient(sx, sy, 0, sx, sy, r);
    gg.addColorStop(0, 'rgba(220,200,170,0.10)');
    gg.addColorStop(1, 'rgba(0,0,0,0)');
    cor.fillStyle = gg;
    cor.fillRect(sx - r, sy - r, 2 * r, 2 * r);
  }

  const cx = x0 + W / 2;
  const Y = (f) => y0 + f * H;

  // ---- nervuras (faixas em relevo) com filetes dourados
  const nervura = (f) => {
    const y = Y(f);
    const gr = cor.createLinearGradient(0, y - 9, 0, y + 9);
    gr.addColorStop(0, 'rgba(0,0,0,0.5)');
    gr.addColorStop(0.45, 'rgba(255,230,190,0.18)');
    gr.addColorStop(1, 'rgba(0,0,0,0.55)');
    cor.fillStyle = gr;
    cor.fillRect(x0, y - 9, W, 18);
    emOuro(cor, masc, (c, ehCor) => {
      c.fillStyle = ehCor ? OURO : 'rgb(0,80,175)';
      c.fillRect(x0 + 6, y - 13, W - 12, 2.5);
      c.fillRect(x0 + 6, y + 11, W - 12, 2.5);
    });
  };
  for (const f of [0.06, 0.155, 0.75, 0.94]) nervura(f);

  // ---- texto dourado
  const texto = (t, y, tamanho, peso = 700) => {
    emOuro(cor, masc, (c, ehCor) => {
      c.font = `${peso} ${tamanho}px ${FONTE}, Georgia, serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      if (ehCor) {
        c.shadowColor = 'rgba(0,0,0,0.6)';
        c.shadowOffsetY = 1.5;
        c.shadowBlur = 2;
        const gt = c.createLinearGradient(0, y - tamanho / 2, 0, y + tamanho / 2);
        gt.addColorStop(0, '#f0d58a');
        gt.addColorStop(0.5, OURO);
        gt.addColorStop(1, '#8a6a2a');
        c.fillStyle = gt;
      } else {
        c.fillStyle = 'rgb(0,80,175)';
      }
      c.fillText(t, cx, y);
    });
  };

  // era, no alto
  texto(romano(volume.era), (Y(0.06) + Y(0.155)) / 2, 30);

  // tema: letras empilhadas na vertical, entre a 2ª e a 3ª nervura
  const letras = [...tema.lombada];
  const topo = Y(0.155) + 26, fundo = Y(0.75) - 26;
  const passo = (fundo - topo) / letras.length;
  const tamanho = Math.min(46, passo * 0.95, W * 0.42);
  letras.forEach((l, i) => texto(l, topo + passo * (i + 0.5), tamanho, 700));

  // volume, embaixo
  texto('VOL.', Y(0.79), 17, 600);
  texto(romano(volume.numero), (Y(0.79) + Y(0.94)) / 2 + 8, 34, 700);

  // fio dourado nas bordas da lombada
  emOuro(cor, masc, (c, ehCor) => {
    c.fillStyle = ehCor ? 'rgba(201,162,78,0.65)' : 'rgb(0,90,150)';
    c.fillRect(x0 + 3, y0, 1.5, H);
    c.fillRect(x0 + W - 4.5, y0, 1.5, H);
  });
}

// Cria um ou mais atlas para a lista de livros (na ordem dada).
// Devolve [{ cor, mascara, livros: [livro], celulas: [[u0, v0, su, sv]], capas: [[...]] }].
export function criarAtlas(livros) {
  const atlases = [];
  for (let ini = 0; ini < livros.length; ini += POR_ATLAS) {
    const grupo = livros.slice(ini, ini + POR_ATLAS);
    const linhas = Math.ceil(grupo.length / COLUNAS);
    const L = LARG_ATLAS, A = linhas * CEL_A;
    const cCor = document.createElement('canvas');
    const cMasc = document.createElement('canvas');
    cCor.width = cMasc.width = L;
    cCor.height = cMasc.height = A;
    const cor = cCor.getContext('2d');
    const masc = cMasc.getContext('2d');
    cor.fillStyle = '#000';
    cor.fillRect(0, 0, L, A);
    const celulas = [];
    const capas = [];
    grupo.forEach((livro, k) => {
      const x0 = (k % COLUNAS) * CEL_L;
      const y0 = Math.floor(k / COLUNAS) * CEL_A;
      desenharLombada(cor, masc, x0, y0, livro);
      // UV (com flipY: v cresce para cima, a partir da base do canvas)
      const v0 = 1 - (y0 + CEL_A) / A;
      celulas.push([x0 / L, v0, LARG_LOMBADA / L, CEL_A / A]);
      capas.push([(x0 + LARG_LOMBADA + 2) / L, v0, (LARG_COURO - 4) / L, CEL_A / A]);
    });
    const tCor = new THREE.CanvasTexture(cCor);
    tCor.colorSpace = THREE.SRGBColorSpace;
    const tMasc = new THREE.CanvasTexture(cMasc);
    for (const t of [tCor, tMasc]) {
      t.anisotropy = 8;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
    }
    atlases.push({ cor: tCor, mascara: tMasc, livros: grupo, celulas, capas });
  }
  return atlases;
}
