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

function foraDoZoom(o) {
  for (; o; o = o.parent) if (o.userData.foraDoZoom) return true;
  return false;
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
  // a mesma câmera SEM a paralaxe (só zoom e foco): o que é levado "na mão" (castiçal) se
  // prende a ela, para não escorregar quando a câmera gira um pouco seguindo o mouse
  const estavel = camera.clone();

  // deslocamento do zoom (translação aplicada à posição e ao alvo)
  const deslocDesejado = new THREE.Vector3();
  const deslocAtual = new THREE.Vector3();

  const mouse = new THREE.Vector2(); // -1..1
  const atual = new THREE.Vector2();
  let ativa = true;
  let fatorParalaxe = 1; // a leitura diminui a paralaxe (o texto não balança)
  let duracaoFoco = C.foco.duracao;

  window.addEventListener('pointermove', (e) => {
    mouse.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  });
  document.addEventListener('pointerleave', () => mouse.set(0, 0));

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let alvosZoom = []; // objetos onde o raio do cursor pode bater
  let aoSairDoFoco = null;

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
      // o que está na mão (castiçal segurado) não conta: o zoom mira o que está atrás
      const hit = raycaster.intersectObjects(alvosZoom, true).find((h) => !foraDoZoom(h.object));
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
    if (!ativa) return; // no Observatório (ou na travessia), a roda é de outra câmera
    if (foco.alvoMistura > 0) {
      // em foco (busca): rolar para trás volta à vista inicial; para frente, nada
      if (e.deltaY > 0) aoSairDoFoco?.();
      return;
    }
    const escala = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
    zoom(e.deltaY * escala, e.clientX, e.clientY);
  }

  const esf = new THREE.Spherical();
  const off = new THREE.Vector3();
  const alvoAtual = new THREE.Vector3();
  const posLivre = new THREE.Vector3();
  const posFinal = new THREE.Vector3();
  const alvoAtualFinal = alvoBase.clone();
  const foco = {
    pos: new THREE.Vector3(),
    alvo: new THREE.Vector3(),
    deMisturaPos: new THREE.Vector3(),
    deMisturaAlvo: new THREE.Vector3(),
    mistura: 0,
    alvoMistura: 0,
    trocando: false,
  };
  return {
    camera,
    estavel,
    alvo: alvoBase,
    ligarZoom(elemento, objetos) {
      alvosZoom = objetos;
      elemento.addEventListener('wheel', aoRolar, { passive: false });
    },
    // quem cuida das interações avisa o que fazer ao sair do foco pela roda
    aoSairDoFoco(fn) {
      aoSairDoFoco = fn;
    },
    zoom,
    // fração de zoom (0 = vista inicial), para quem quiser saber
    get nivelZoom() {
      return deslocAtual.length() / Z.alcanceMaximo;
    },
    // volta à vista inicial (desfaz zoom e foco)
    voltarAoInicio() {
      deslocDesejado.set(0, 0, 0);
      foco.alvoMistura = 0;
    },
    // volta à vista inicial na hora, sem transição (fim da volta do Observatório)
    redefinir() {
      deslocDesejado.set(0, 0, 0);
      deslocAtual.set(0, 0, 0);
      foco.alvoMistura = 0;
      foco.mistura = 0;
      foco.trocando = false;
    },
    // sai do foco e volta à vista livre, com o zoom que havia antes dele
    sairDoFoco() {
      foco.alvoMistura = 0;
    },
    // Foco: leva a câmera até `pos`, olhando para `alvo`, com transição suave.
    irPara(pos, alvo) {
      // começa do ponto onde a câmera está agora (mesmo no meio de outra transição)
      foco.deMisturaPos.copy(camera.position);
      foco.deMisturaAlvo.copy(alvoAtualFinal);
      foco.pos.copy(pos);
      foco.alvo.copy(alvo);
      foco.mistura = 0;
      foco.alvoMistura = 1;
      foco.trocando = true;
    },
    get emFoco() {
      return foco.alvoMistura > 0;
    },
    // Durante um foco: muda o destino sem recomeçar a transição (a câmera segue um alvo que
    // se move, como o livro levado até a mesa)
    seguir(pos, alvo) {
      foco.pos.copy(pos);
      foco.alvo.copy(alvo);
    },
    // duração da próxima transição de foco (s); sem valor, a do config
    definirDuracaoFoco(s) {
      duracaoFoco = s ?? C.foco.duracao;
    },
    definirParalaxe(f) {
      fatorParalaxe = f;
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

      // pose "livre": vista inicial + zoom
      alvoAtual.copy(alvoBase).add(deslocAtual);
      posLivre.copy(alvoAtual).add(offsetBase);

      // mistura com o foco (smoothstep no tempo)
      const passo = dt / duracaoFoco;
      foco.mistura = foco.alvoMistura > foco.mistura ? Math.min(foco.alvoMistura, foco.mistura + passo) : Math.max(foco.alvoMistura, foco.mistura - passo);
      const e = foco.mistura * foco.mistura * (3 - 2 * foco.mistura);
      if (foco.trocando && foco.mistura >= 1) foco.trocando = false;
      // indo para um foco a partir de outro: parte da pose onde estava
      const origemPos = foco.trocando ? foco.deMisturaPos : posLivre;
      const origemAlvo = foco.trocando ? foco.deMisturaAlvo : alvoAtual;
      alvoAtualFinal.lerpVectors(origemAlvo, foco.alvo, e);
      posFinal.lerpVectors(origemPos, foco.pos, e);
      if (e === 0) {
        alvoAtualFinal.copy(alvoAtual);
        posFinal.copy(posLivre);
      }

      estavel.position.copy(posFinal);
      estavel.lookAt(alvoAtualFinal);
      if (estavel.aspect !== camera.aspect || estavel.fov !== camera.fov) {
        estavel.aspect = camera.aspect;
        estavel.fov = camera.fov;
        estavel.updateProjectionMatrix();
      }
      estavel.updateMatrixWorld();

      // paralaxe: giro de poucos graus em torno do alvo; menor de perto
      const fPar = (1 - 0.7 * Math.min(1, this.nivelZoom)) * (1 - 0.75 * e) * fatorParalaxe;
      off.subVectors(posFinal, alvoAtualFinal);
      esf.setFromVector3(off);
      esf.theta += THREE.MathUtils.degToRad(P.guinadaGraus) * atual.x * fPar;
      esf.phi += THREE.MathUtils.degToRad(P.arfagemGraus) * atual.y * fPar;
      off.setFromSpherical(esf);
      camera.position.copy(alvoAtualFinal).add(off);
      camera.lookAt(alvoAtualFinal);
    },
  };
}
