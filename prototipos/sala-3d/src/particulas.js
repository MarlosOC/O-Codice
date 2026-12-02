// Poeira: partículas finas flutuando no feixe de luar (mais brilhantes dentro dele)
// e algumas soltas pela sala, quase invisíveis. Animação toda na GPU.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { aleatorio } from './texturas.js';

// feixe: { inicio: Vector3[], fim: Vector3[], centro } (de luzes.js)
export function criarPoeira(feixe) {
  const C = CONFIG.poeira;
  const S = CONFIG.sala;
  const rnd = aleatorio(404);
  const n = C.noFeixe + C.soltas;
  const pos = new Float32Array(n * 3);
  const fase = new Float32Array(n);
  const noFeixe = new Float32Array(n);

  // amostra um ponto dentro do prisma do feixe: escolhe t ao longo dele e um ponto
  // do contorno interpolado entre o centro e a borda
  const inicio = feixe.inicio, fim = feixe.fim;
  const cIni = feixe.centro;
  const cFim = fim.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / fim.length);
  const tmp = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    if (i < C.noFeixe) {
      // distribuição quase uniforme ao longo do feixe (antes acumulava perto da janela)
      const t = 0.04 + Math.pow(rnd(), 0.85) * 0.88;
      const k = Math.floor(rnd() * inicio.length);
      const borda = tmp.copy(inicio[k]).lerp(fim[k], t);
      const centro = cIni.clone().lerp(cFim, t);
      const r = Math.sqrt(rnd()) * 0.95;
      const p = centro.lerp(borda, r);
      pos.set([p.x, p.y, p.z], i * 3);
      noFeixe[i] = 1;
    } else {
      pos.set([
        -S.largura / 2 + rnd() * S.largura,
        0.2 + rnd() * (S.altura - 0.4),
        S.fundo + 0.5 + rnd() * 3.2,
      ], i * 3);
      noFeixe[i] = 0;
    }
    fase[i] = rnd() * 100;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aFase', new THREE.BufferAttribute(fase, 1));
  geo.setAttribute('aNoFeixe', new THREE.BufferAttribute(noFeixe, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      tempo: { value: 0 },
      tamanho: { value: C.tamanho },
      escalaTela: { value: 500 },
      brilho: { value: C.brilho },
      corLuar: { value: new THREE.Color(CONFIG.luzes.feixe.cor) },
    },
    vertexShader: /* glsl */ `
      attribute float aFase; attribute float aNoFeixe;
      uniform float tempo; uniform float tamanho; uniform float escalaTela;
      varying float vAlfa; varying float vNoFeixe;
      void main() {
        vec3 p = position;
        float t = tempo * 0.12 + aFase;
        // deriva lenta e turbulenta, sempre voltando ao lugar (sem acumular)
        p += vec3(sin(t * 1.3) * 0.05 + sin(t * 3.1) * 0.012,
                  sin(t * 0.9 + 1.7) * 0.06,
                  cos(t * 1.1 + 0.5) * 0.05);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float px = tamanho * escalaTela / -mv.z;
        // pontos menores que 1 px piscam: fixa em 1 px e compensa no alfa
        gl_PointSize = max(px, 1.0);
        float cintila = 0.55 + 0.45 * sin(tempo * (0.7 + fract(aFase) * 1.5) + aFase * 7.0);
        vAlfa = cintila * min(1.0, px * px) * mix(0.12, 1.0, aNoFeixe);
        vNoFeixe = aNoFeixe;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float brilho; uniform vec3 corLuar;
      varying float vAlfa; varying float vNoFeixe;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        vec3 cor = mix(vec3(0.75, 0.68, 0.6), corLuar * 1.2, vNoFeixe);
        gl_FragColor = vec4(cor * a * vAlfa * brilho, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pontos = new THREE.Points(geo, material);
  pontos.name = 'poeira';
  pontos.frustumCulled = false;
  pontos.renderOrder = 3;

  return {
    pontos,
    atualizar(t) {
      material.uniforms.tempo.value = t;
    },
    redimensionar(alturaPx, fovGraus) {
      material.uniforms.escalaTela.value = alturaPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovGraus) / 2));
    },
  };
}
