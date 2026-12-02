// Poeira: grãos finos que só aparecem onde o luar os alcança (mesma conta do feixe,
// feixe.js), como na luz de verdade: um grão que deriva para fora da réstia apaga.
// Alguns soltos pela sala, quase invisíveis. Animação toda na GPU.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { aleatorio } from './texturas.js';
import { parametrosJanela, uniformesJanela, luzJanela, sdArco, GLSL_LUZ_JANELA } from './feixe.js';

// Pontos dentro do feixe: um ponto da vidraça, levado para dentro da sala ao longo da luz
// até o chão; fica o que estiver bem iluminado (passou também pelo nicho e pelo caixilho).
export function amostrarFeixe(n, j, rnd, C = CONFIG) {
  const S = C.sala;
  const v = j.vidraca;
  const pts = [];
  let tentativas = 0;
  while (pts.length < n && tentativas < n * 200) {
    tentativas++;
    const z = v.z - v.meia + rnd() * 2 * v.meia;
    const y = v.peitoril + rnd() * (v.reta + v.meia);
    if (sdArco(z, y, v) > 0) continue;
    const s = rnd() * (y / j.dir[1]); // até o chão
    const p = [v.x - s * j.dir[0], y - s * j.dir[1], z - s * j.dir[2]];
    if (p[0] > S.largura / 2 - 0.1 || p[2] < S.fundo + 0.45 || p[1] < 0.03) continue;
    if (luzJanela(p, j) < 0.5) continue;
    pts.push(p);
  }
  return pts;
}

export function criarPoeira() {
  const C = CONFIG.poeira;
  const S = CONFIG.sala;
  const j = parametrosJanela();
  const rnd = aleatorio(404);
  const noFeixe = amostrarFeixe(C.noFeixe, j, rnd);
  const n = noFeixe.length + C.soltas;
  const pos = new Float32Array(n * 3);
  const fase = new Float32Array(n);
  const tam = new Float32Array(n);
  noFeixe.forEach((p, i) => pos.set(p, i * 3));
  for (let i = noFeixe.length; i < n; i++) {
    pos.set([-S.largura / 2 + rnd() * S.largura, 0.2 + rnd() * (S.altura - 0.4), S.fundo + 0.5 + rnd() * 3.2], i * 3);
  }
  for (let i = 0; i < n; i++) {
    fase[i] = rnd() * 100;
    tam[i] = 0.5 + rnd() * rnd() * 1.3; // a maioria pequena, poucas maiores
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aFase', new THREE.BufferAttribute(fase, 1));
  geo.setAttribute('aTam', new THREE.BufferAttribute(tam, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      tempo: { value: 0 },
      tamanho: { value: C.tamanho },
      escalaTela: { value: 500 },
      brilho: { value: C.brilho },
      corLuar: { value: new THREE.Color(CONFIG.luzes.feixe.cor) },
      anisotropia: { value: CONFIG.luzes.feixe.anisotropia },
      ...uniformesJanela(j),
    },
    vertexShader: /* glsl */ `
      attribute float aFase; attribute float aTam;
      uniform float tempo; uniform float tamanho; uniform float escalaTela; uniform float anisotropia;
      varying float vAlfa; varying float vLuz;
      ${GLSL_LUZ_JANELA}
      void main() {
        vec3 p = position;
        float t = tempo * 0.1 + aFase;
        // deriva lenta e turbulenta, sempre voltando ao lugar (sem acumular)
        p += vec3(sin(t * 1.3) * 0.06 + sin(t * 3.1) * 0.012,
                  sin(t * 0.9 + 1.7) * 0.07,
                  cos(t * 1.1 + 0.5) * 0.06);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float px = tamanho * aTam * escalaTela / -mv.z;
        // pontos menores que 1 px piscam: fixa em 1 px e compensa no alfa
        gl_PointSize = max(px, 1.0);
        // grão girando: reflete às vezes (cintila), quase sempre discreto
        float giro = 0.5 + 0.5 * sin(tempo * (0.6 + fract(aFase) * 1.6) + aFase * 7.0);
        float cintila = 0.3 + 0.7 * giro * giro * giro;
        float luz = luzJanela(p);
        // como o feixe: aparece mais olhando contra a luz
        vec3 rd = normalize(p - cameraPosition);
        float g = anisotropia;
        float fase = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * dot(rd, uDirLuz), 1.5);
        vAlfa = cintila * min(1.0, px * px) * mix(0.025, min(fase, 2.5) * 0.6, luz);
        vLuz = luz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float brilho; uniform vec3 corLuar;
      varying float vAlfa; varying float vLuz;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.05, d);
        vec3 cor = mix(vec3(0.7, 0.64, 0.58), corLuar * 1.15, vLuz);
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
    material,
    atualizar(t) {
      material.uniforms.tempo.value = t;
    },
    redimensionar(alturaPx, fovGraus) {
      material.uniforms.escalaTela.value = alturaPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovGraus) / 2));
    },
  };
}
