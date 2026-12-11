// Nível de qualidade (alta, média, baixa), comum às duas salas. A parte pura (que nível vale,
// os ajustes de cada um) é testada em tests/qualidade.test.mjs; criarQualidade guarda a
// escolha no navegador e avisa quem precisa se ajustar (renderizador, pós, sombras, poeira).
import { CONFIG } from './config.js';

export const CHAVE_QUALIDADE = 'codice-sala3d:qualidade';
export const NIVEIS = ['alta', 'media', 'baixa'];

/** o nível que vale ao abrir: ?qualidade=, depois o guardado, depois o padrão */
export function nivelInicial(daUrl, guardado, padrao = CONFIG.qualidade.padrao) {
  for (const n of [daUrl, guardado]) if (NIVEIS.includes(n)) return n;
  return NIVEIS.includes(padrao) ? padrao : 'alta';
}

/** os ajustes de um nível (CONFIG.qualidade.niveis), com o nome interno */
export function ajustesDe(nivel) {
  const n = CONFIG.qualidade.niveis[nivel] ? nivel : 'alta';
  return { nivel: n, ...CONFIG.qualidade.niveis[n] };
}

/** pixel ratio do renderizador para a tela e o nível */
export function pixelRatio(dispositivo, ajustes) {
  return Math.max(0.5, Math.min(dispositivo || 1, ajustes.pixelRatioMax, CONFIG.render.pixelRatioMax));
}

/** tamanho de um mapa de sombra (potência de 2, mínimo 256) */
export function tamanhoSombra(base, ajustes) {
  return Math.max(256, 2 ** Math.round(Math.log2(base * ajustes.sombras)));
}

export function criarQualidade({ params = new URLSearchParams(location.search), armazenamento = globalThis.localStorage } = {}) {
  const daUrl = params.get('qualidade');
  let guardado = null;
  try {
    guardado = armazenamento?.getItem(CHAVE_QUALIDADE);
  } catch {
    /* navegador sem armazenamento: só não guarda */
  }
  let atual = ajustesDe(nivelInicial(daUrl, guardado));
  const ouvintes = new Set();
  return {
    get atual() {
      return atual;
    },
    get nivel() {
      return atual.nivel;
    },
    definir(nivel) {
      if (!NIVEIS.includes(nivel) || nivel === atual.nivel) return;
      atual = ajustesDe(nivel);
      try {
        armazenamento?.setItem(CHAVE_QUALIDADE, nivel);
      } catch {
        /* sem armazenamento */
      }
      for (const f of ouvintes) f(atual);
    },
    /** fn(ajustes) a cada troca; devolve a função que desliga */
    aoMudar(fn) {
      ouvintes.add(fn);
      return () => ouvintes.delete(fn);
    },
  };
}

/** troca o tamanho do mapa de sombra de uma luz (o mapa é recriado no próximo quadro) */
export function ajustarSombra(luz, base, ajustes) {
  const t = tamanhoSombra(base, ajustes);
  if (luz.shadow.mapSize.x === t) return;
  luz.shadow.mapSize.set(t, t);
  if (luz.shadow.map) {
    luz.shadow.map.dispose();
    luz.shadow.map = null;
  }
  luz.shadow.needsUpdate = true; // mesmo com os mapas refeitos só de tempos em tempos
}

/**
 * Mapas de sombra refeitos a cada `ajustes.sombraACada` quadros (1 = todo quadro). Chamar uma
 * vez por quadro, com o número do quadro.
 */
export function atualizarSombras(luzes, quadro, ajustes) {
  const k = Math.max(1, ajustes.sombraACada ?? 1);
  for (const luz of luzes) {
    luz.shadow.autoUpdate = k === 1;
    if (k > 1 && quadro % k === 0) luz.shadow.needsUpdate = true;
  }
}
