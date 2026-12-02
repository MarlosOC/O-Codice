// Câmera fixa com paralaxe leve: orbita poucos graus em torno do alvo, seguindo o mouse.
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
  const camera = new THREE.PerspectiveCamera(daUrl('fov', C.fov), aspecto, C.perto, C.longe);
  const alvo = new THREE.Vector3(...daUrl('alvo', C.alvo));
  const base = new THREE.Vector3(...daUrl('cam', C.posicao));
  const offsetBase = base.clone().sub(alvo);
  camera.position.copy(base);
  camera.lookAt(alvo);

  const mouse = new THREE.Vector2(); // -1..1
  const atual = new THREE.Vector2();
  let ativa = true;

  window.addEventListener('pointermove', (e) => {
    mouse.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  });
  document.addEventListener('pointerleave', () => mouse.set(0, 0));

  const esf = new THREE.Spherical();
  const off = new THREE.Vector3();
  return {
    camera,
    alvo,
    // fixa a paralaxe (capturas); null volta a seguir o mouse
    definirMouse(x, y) {
      mouse.set(x, y);
    },
    ativar(v) {
      ativa = v;
    },
    atualizar(dt) {
      if (!ativa) return;
      const P = C.paralaxe;
      const k = 1 - Math.exp(-P.suavidade * dt);
      atual.lerp(mouse, k);
      esf.setFromVector3(offsetBase);
      // mouse à direita: a câmera desliza um pouco para a direita (olha mais para a esquerda)
      esf.theta += THREE.MathUtils.degToRad(P.guinadaGraus) * atual.x;
      esf.phi += THREE.MathUtils.degToRad(P.arfagemGraus) * atual.y;
      off.setFromSpherical(esf);
      camera.position.copy(alvo).add(off);
      camera.lookAt(alvo);
    },
  };
}
