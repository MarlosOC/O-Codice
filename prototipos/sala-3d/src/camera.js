// Câmera fixa com paralaxe leve (orbita poucos graus em torno do alvo, seguindo o mouse)
// e zoom suave pela roda do mouse, na direção do ponto sob o cursor.
//
// Zoom: a câmera só TRANSLADA (não gira), ao longo do raio que passa pelo cursor; assim o
// ponto sob o cursor fica parado na tela. A roda muda uma posição DESEJADA e a posição
// atual a persegue com amortecimento exponencial a cada quadro: o movimento é contínuo,
// sem etapas, qualquer que seja o tamanho dos passos da roda. Ao afastar, a posição
// desejada converge de volta para a vista inicial.
import * as THREE from 'three';
import { CONFIG } from './config.js';

// Ajuste pela URL, para experimentar sem editar o config:
// ?cam=0.85,1.45,1.69&alvo=-1.05,1.33,-3&fov=50
function daUrl(nome, padrao) {
  const v = new URLSearchParams(location.search).get(nome);
  if (!v) return padrao;
  const n = v.split(',').map(Number);
  return n.some(Number.isNaN) ? padrao : Array.isArray(padrao) ? n : n[0];
}

export function criarCamera(aspecto) {
  const C = CONFIG.camera;
  const Z = C.zoom;
  const camera = new THREE.PerspectiveCamera(daUrl('fov', C.fov), aspecto, C.perto, C.longe);
  const alvoBase = new THREE.Vector3(...daUrl('alvo', C.alvo));
  const posBase = new THREE.Vector3(...daUrl('cam', C.posicao));
  const offsetBase = posBase.clone().sub(alvoBase);
  camera.position.copy(posBase);
  camera.lookAt(alvoBase);

  // deslocamento do zoom (translação aplicada à posição e ao alvo)
  const deslocDesejado = new THREE.Vector3();
  const deslocAtual = new THREE.Vector3();

  const mouse = new THREE.Vector2(); // -1..1
  const atual = new THREE.Vector2();
  let ativa = true;

  window.addEventListener('pointermove', (e) => {
    mouse.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  });
  document.addEventListener('pointerleave', () => mouse.set(0, 0));

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let alvosZoom = []; // objetos onde o raio do cursor pode bater

  // Um passo de zoom: delta > 0 afasta, < 0 aproxima (como deltaY da roda).
  function zoom(delta, xTela, yTela) {
    const forca = 1 - Math.exp(-Math.abs(delta) * Z.sensibilidade);
    if (delta < 0) {
      // ponto sob o cursor, visto da posição DESEJADA (a câmera atual pode estar a caminho)
      ndc.set((xTela / window.innerWidth) * 2 - 1, -(yTela / window.innerHeight) * 2 + 1);
      const posDesejada = posBase.clone().add(deslocDesejado);
      const camVirtual = camera.clone();
      camVirtual.position.copy(posDesejada);
      camVirtual.lookAt(alvoBase.clone().add(deslocDesejado));
      camVirtual.updateMatrixWorld();
      raycaster.setFromCamera(ndc, camVirtual);
      const hit = raycaster.intersectObjects(alvosZoom, true)[0];
      const dir = raycaster.ray.direction;
      const dist = hit ? hit.distance : 3;
      // anda uma fração do caminho até o ponto, sem chegar mais perto que a distância mínima
      const passo = Math.max(0, Math.min((dist - Z.distanciaMinima) * forca, dist - Z.distanciaMinima));
      deslocDesejado.addScaledVector(dir, passo);
      // nunca mais longe da vista inicial que o máximo configurado
      if (deslocDesejado.length() > Z.alcanceMaximo) deslocDesejado.setLength(Z.alcanceMaximo);
    } else {
      // recua pelo mesmo caminho: uma fração do que falta + um trecho fixo, para chegar
      // de fato à vista inicial em poucos cliques (só a fração nunca zeraria)
      const len = deslocDesejado.length();
      const novo = Math.max(0, len - forca * (len + Z.recuoFixo));
      if (novo === 0) deslocDesejado.set(0, 0, 0);
      else deslocDesejado.setLength(novo);
    }
  }

  function aoRolar(e) {
    e.preventDefault();
    const escala = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
    zoom(e.deltaY * escala, e.clientX, e.clientY);
  }

  const esf = new THREE.Spherical();
  const off = new THREE.Vector3();
  const alvoAtual = new THREE.Vector3();
  return {
    camera,
    alvo: alvoBase,
    ligarZoom(elemento, objetos) {
      alvosZoom = objetos;
      elemento.addEventListener('wheel', aoRolar, { passive: false });
    },
    zoom,
    // fração de zoom (0 = vista inicial), para quem quiser saber
    get nivelZoom() {
      return deslocAtual.length() / Z.alcanceMaximo;
    },
    voltarAoInicio() {
      deslocDesejado.set(0, 0, 0);
    },
    // fixa a paralaxe (capturas)
    definirMouse(x, y) {
      mouse.set(x, y);
    },
    ativar(v) {
      ativa = v;
    },
    atualizar(dt) {
      if (!ativa) return;
      deslocAtual.lerp(deslocDesejado, 1 - Math.exp(-Z.suavidade * dt));
      const P = C.paralaxe;
      atual.lerp(mouse, 1 - Math.exp(-P.suavidade * dt));
      // a paralaxe diminui conforme a câmera se aproxima (de perto, giros pequenos já pesam)
      const fPar = 1 - 0.7 * Math.min(1, this.nivelZoom);
      esf.setFromVector3(offsetBase);
      esf.theta += THREE.MathUtils.degToRad(P.guinadaGraus) * atual.x * fPar;
      esf.phi += THREE.MathUtils.degToRad(P.arfagemGraus) * atual.y * fPar;
      off.setFromSpherical(esf);
      alvoAtual.copy(alvoBase).add(deslocAtual);
      camera.position.copy(alvoAtual).add(off);
      camera.lookAt(alvoAtual);
    },
  };
}
