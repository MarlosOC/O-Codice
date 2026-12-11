// Luzes do Observatório:
// - luar: holofote distante e estreito que mira a abertura da cúpula (como o da janela da
//   biblioteca): fora do cone não há luar, e dentro dele a cúpula faz sombra. O feixe no ar
//   é o passe de obs-volume.js;
// - rebote do luar no piso (frio, sem sombra);
// - a constelação, uma luz fria e fraca no centro (a Fase 2 a liga às estrelas);
// - as tochas das arandelas: quentes, fracas e tremulando, com a chama em sprites aditivos;
// - o ciano do corredor de entrada (o caminho de volta);
// - ambiente fria e baixa.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { ruido1 } from './luzes.js';
import { direcaoDoLuar, centroDaAbertura } from './obs-forma.js';
import { marcarBrilho } from './obs-brilho.js';

function texturaChama() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 92, 2, 32, 80, 52);
  gr.addColorStop(0, 'rgba(255,250,225,1)');
  gr.addColorStop(0.22, 'rgba(255,214,130,0.95)');
  gr.addColorStop(0.55, 'rgba(255,128,36,0.45)');
  gr.addColorStop(1, 'rgba(255,70,10,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(32, 2);
  g.bezierCurveTo(50, 40, 62, 84, 32, 126);
  g.bezierCurveTo(2, 84, 14, 40, 32, 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function texturaHalo() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,190,110,0.8)');
  gr.addColorStop(0.3, 'rgba(255,140,60,0.22)');
  gr.addColorStop(1, 'rgba(255,110,40,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function criarLuzesObservatorio(cena, { tochas, entrada }) {
  const O = CONFIG.observatorio;
  const L = O.luzes;

  const ambiente = new THREE.HemisphereLight(L.ambiente.cor, L.ambiente.chao, L.ambiente.intensidade);
  cena.add(ambiente);

  // luar pela abertura
  const dir = new THREE.Vector3(...direcaoDoLuar(O));
  const centro = new THREE.Vector3(...centroDaAbertura(O));
  const distancia = 34;
  const raioAbertura = 5.2; // folga em volta da abertura (m, na altura dela)
  const luar = new THREE.SpotLight(L.luar.cor, L.luar.intensidade, 0, Math.atan(raioAbertura / distancia), 0.25, 0);
  luar.position.copy(centro).addScaledVector(dir, distancia);
  luar.target.position.copy(centro).addScaledVector(dir, -1);
  luar.castShadow = true;
  luar.shadow.mapSize.set(L.luar.sombra, L.luar.sombra);
  luar.shadow.camera.near = distancia - 8;
  luar.shadow.camera.far = distancia + 30;
  luar.shadow.bias = -0.0003;
  luar.shadow.normalBias = 0.03;
  luar.shadow.radius = 3;
  cena.add(luar, luar.target);

  const [px, pz] = L.luar.pousoNoPiso;
  const rebote = new THREE.PointLight(L.rebote.cor, L.rebote.intensidade, L.rebote.alcance, 1.2);
  rebote.position.set(px, L.rebote.acima, pz);
  cena.add(rebote);

  const constelacao = new THREE.PointLight(L.constelacao.cor, L.constelacao.intensidade, L.constelacao.alcance, 1.4);
  constelacao.position.set(...O.centro);
  cena.add(constelacao);

  // tochas
  const texC = texturaChama(), texH = texturaHalo();
  const chamas = tochas.map((t, i) => {
    const luz = new THREE.PointLight(L.tochas.cor, L.tochas.intensidade * (t.escala ?? 1), L.tochas.alcance, 2);
    luz.position.copy(t.pos).addScaledVector(t.dir, 0.12).add(new THREE.Vector3(0, 0.12, 0));
    cena.add(luz);
    const e = t.escala ?? 1;
    const nucleo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texC, color: new THREE.Color(1, 0.8, 0.55).multiplyScalar(L.tochas.chama),
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false,
    }));
    nucleo.center.set(0.5, 0.12);
    nucleo.position.copy(t.pos);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texH, color: new THREE.Color(1, 0.55, 0.25).multiplyScalar(L.tochas.chama * 0.1),
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false,
    }));
    halo.position.copy(t.pos).add(new THREE.Vector3(0, 0.1 * e, 0));
    halo.scale.setScalar(0.95 * e);
    for (const s of [nucleo, halo]) {
      // um halo fraco de bloom (bloom seletivo: obs-brilho.js)
      marcarBrilho(s.material, O.pos.mascara.chamas);
      s.raycast = () => {};
      cena.add(s);
    }
    return { luz, nucleo, halo, base: luz.intensity, e, semente: i * 3.7 };
  });

  // ciano do corredor de entrada
  const ciano = new THREE.PointLight(O.entrada.cor, L.ciano.intensidade, L.ciano.alcance, 2);
  ciano.position.copy(entrada.luz);
  cena.add(ciano);

  return {
    luar, rebote, constelacao, ambiente, ciano, chamas,
    // posições das tochas (para a névoa)
    posicoesTochas: chamas.map((c) => c.luz.position),
    atualizar(t) {
      for (const c of chamas) {
        const rajada = Math.max(0, ruido1(t * 0.3, c.semente + 5) - 0.6) * 1.4;
        const tremor = ruido1(t * 4.6, c.semente) * 0.6 + ruido1(t * 12.0, c.semente + 2) * 0.4;
        const f = 1 + L.tochas.tremulacao * (tremor - rajada);
        c.f = f;
        c.luz.intensity = c.base * f;
        c.nucleo.scale.set(0.13 * c.e * (0.92 + 0.08 * f), 0.3 * c.e * (0.82 + 0.22 * f), 1);
        c.halo.material.opacity = 0.7 + 0.3 * f;
      }
      const fc = 1 + 0.15 * ruido1(t * 1.2, 4.4);
      ciano.intensity = L.ciano.intensidade * fc;
      entrada.brilho.uniforms.tempo.value = t;
    },
  };
}
