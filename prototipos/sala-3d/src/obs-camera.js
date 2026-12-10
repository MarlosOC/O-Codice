// Câmera do Observatório: órbita em volta de um alvo (a constelação). Arrastar gira, a roda
// aproxima e afasta. Os limites (CONFIG.observatorio.camera.orbita) mantêm a câmera dentro
// da sala, acima do chão e abaixo das sacadas, sempre com a sala à vista. O movimento
// persegue a pose pedida com amortecimento (sem degraus).
// Com uma estrela escolhida, a câmera voa até ela (focar) e passa a orbitá-la, mais de perto
// (limites de CONFIG.observatorio.constelacao.selecao); soltar volta à órbita da constelação.
import * as THREE from 'three';
import { CONFIG } from './config.js';

// Limites puros: dada uma pose (raio, phi) em volta do alvo, devolve a pose permitida.
// phi: ângulo a partir do vertical (+y), como em THREE.Spherical.
export function limitarOrbita(pose, alvo, L) {
  let { raio, theta, phi } = pose;
  raio = Math.min(L.distanciaMax, Math.max(L.distanciaMin, raio));
  // altura: alvo.y + raio cos(phi) entre alturaMin e alturaMax
  const cosMin = (L.alturaMin - alvo[1]) / raio;
  const cosMax = (L.alturaMax - alvo[1]) / raio;
  const c = Math.min(Math.max(Math.cos(phi), Math.max(-1, cosMin)), Math.min(1, cosMax));
  phi = Math.acos(c);
  // distância horizontal ao eixo da sala: o alvo pode estar fora do centro
  const h = raio * Math.sin(phi);
  const ox = alvo[0] + h * Math.sin(theta), oz = alvo[2] + h * Math.cos(theta);
  const fora = Math.hypot(ox, oz);
  if (fora > L.raioMax) {
    // reduz o raio até caber (resolve |alvo_h + h·dir| = raioMax para h)
    const dx = Math.sin(theta), dz = Math.cos(theta);
    const b = 2 * (alvo[0] * dx + alvo[2] * dz);
    const cc = alvo[0] ** 2 + alvo[2] ** 2 - L.raioMax ** 2;
    const hMax = (-b + Math.sqrt(Math.max(0, b * b - 4 * cc))) / 2;
    raio = Math.max(0.5, hMax / Math.max(1e-3, Math.sin(phi)));
  }
  return { raio, theta, phi };
}

export function criarCameraObservatorio(aspecto) {
  const O = CONFIG.observatorio;
  const C = O.camera;
  const L = C.orbita;
  const camera = new THREE.PerspectiveCamera(C.fov, aspecto, C.perto, C.longe);
  const alvo = new THREE.Vector3(...C.alvo);
  const alvoAtual = alvo.clone();
  const inicial = new THREE.Spherical().setFromVector3(new THREE.Vector3(...C.posicao).sub(alvo));
  const desejada = { raio: inicial.radius, theta: inicial.theta, phi: inicial.phi };
  const atual = { ...desejada };
  let ativa = false;
  let arrasto = null;
  // foco numa estrela: alvo que se move (a estrela respira) e limites de perto
  const SEL = O.constelacao.selecao;
  const LF = { ...L, distanciaMin: SEL.distanciaMin, distanciaMax: SEL.distanciaMax };
  let focada = false;
  let raioAntes = null; // a distância de antes do foco, para voltar a ela
  let voo = null; // { t, duracao, de: Vector3, raioDe }
  const limites = () => (focada ? LF : L);

  function aplicar() {
    const s = new THREE.Spherical(atual.raio, atual.phi, atual.theta);
    camera.position.setFromSpherical(s).add(alvoAtual);
    camera.lookAt(alvoAtual);
  }
  aplicar();

  function limitar() {
    Object.assign(desejada, limitarOrbita(desejada, alvo.toArray(), limites()));
  }

  return {
    camera,
    alvo,
    get ativa() {
      return ativa;
    },
    ativar(v) {
      ativa = v;
      arrasto = null;
    },
    // pose inicial (a da arte)
    get poseInicial() {
      const s = new THREE.Spherical(inicial.radius, inicial.phi, inicial.theta);
      const centro = new THREE.Vector3(...C.alvo); // a da arte (nunca a estrela em foco)
      return { pos: new THREE.Vector3().setFromSpherical(s).add(centro), alvo: centro };
    },
    voltarAoInicio() {
      focada = false;
      voo = null;
      raioAntes = null;
      Object.assign(desejada, { raio: inicial.radius, theta: inicial.theta, phi: inicial.phi });
      alvo.set(...C.alvo);
      if (!ativa) alvoAtual.copy(alvo); // fora da órbita (travessia): sem transição
    },
    get focada() {
      return focada;
    },
    get voando() {
      return !!voo;
    },
    /** voa até o ponto (uma estrela) e fica a `distancia` dele, sem girar a vista */
    focar(ponto, distancia = SEL.distancia) {
      if (!focada) raioAntes = desejada.raio;
      focada = true;
      voo = { t: 0, duracao: SEL.voo, de: alvoAtual.clone(), raioDe: atual.raio };
      alvo.copy(ponto);
      desejada.raio = distancia;
      limitar();
    },
    /** a estrela focada se moveu (respiração, física): o alvo a acompanha */
    seguir(ponto) {
      if (focada) alvo.copy(ponto);
    },
    /** solta a estrela: volta a orbitar a constelação, na distância de antes */
    soltar() {
      if (!focada) return;
      focada = false;
      voo = { t: 0, duracao: SEL.voo, de: alvoAtual.clone(), raioDe: atual.raio };
      alvo.set(...C.alvo);
      desejada.raio = raioAntes ?? inicial.radius;
      raioAntes = null;
      limitar();
    },
    // a partir de onde a câmera está (fim da travessia), sem salto
    assumirPose() {
      const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(alvoAtual));
      Object.assign(atual, { raio: s.radius, theta: s.theta, phi: s.phi });
      Object.assign(desejada, atual);
      limitar();
    },
    // para capturas: graus a partir da vista inicial
    definirOrbita({ dTheta = 0, dPhi = 0, raio } = {}, imediato = false) {
      desejada.theta = inicial.theta + THREE.MathUtils.degToRad(dTheta);
      desejada.phi = inicial.phi + THREE.MathUtils.degToRad(dPhi);
      if (raio) desejada.raio = raio;
      limitar();
      if (imediato) Object.assign(atual, desejada);
    },
    // eventos (quem chama decide se está no Observatório)
    comecarArrasto(x, y) {
      arrasto = { x, y, moveu: 0 };
    },
    moverArrasto(x, y) {
      if (!arrasto) return 0;
      const dx = x - arrasto.x, dy = y - arrasto.y;
      arrasto.x = x;
      arrasto.y = y;
      arrasto.moveu += Math.abs(dx) + Math.abs(dy);
      desejada.theta -= dx * L.sensibilidade;
      desejada.phi -= dy * L.sensibilidade;
      limitar();
      return arrasto.moveu;
    },
    soltarArrasto() {
      const m = arrasto?.moveu ?? 0;
      arrasto = null;
      return m;
    },
    rolar(deltaY) {
      desejada.raio *= Math.exp(deltaY * L.sensibilidadeRoda);
      limitar();
    },
    atualizar(dt) {
      if (!ativa) return;
      const k = 1 - Math.exp(-L.suavidade * dt);
      atual.theta += (desejada.theta - atual.theta) * k;
      atual.phi += (desejada.phi - atual.phi) * k;
      if (voo) {
        // voo: alvo e distância seguem uma curva suave (parte e chega devagar)
        voo.t += dt;
        const s = Math.min(1, voo.t / voo.duracao);
        const e = s * s * s * (s * (s * 6 - 15) + 10);
        alvoAtual.lerpVectors(voo.de, alvo, e);
        atual.raio = voo.raioDe + (desejada.raio - voo.raioDe) * e;
        if (s >= 1) voo = null;
      } else {
        atual.raio += (desejada.raio - atual.raio) * k;
        alvoAtual.lerp(alvo, k);
      }
      aplicar();
    },
  };
}
