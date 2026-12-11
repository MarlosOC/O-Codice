// Poeira cintilante do Observatório, toda calculada na GPU: cada grão tem só um lugar de
// partida e uma semente; o vertex shader o faz girar devagar em volta do centro (as correntes
// de ar da câmara), subir ou descer (dando a volta na altura) e oscilar. Ele quase não aparece
// na penumbra, acende no feixe de luar (mais olhando contra a luz, como o feixe) e perto
// da constelação, e às vezes reluz, como um floco que gira.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { GLSL_LUAR, uniformesLuar } from './obs-forma.js';

function sementes(s) {
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

export function criarPoeiraObservatorio() {
  const O = CONFIG.observatorio;
  const D = O.poeira;
  const rnd = sementes(9091);
  const n = D.quantidade;
  const pos = new Float32Array(n * 3);
  const sem = new Float32Array(n * 3); // fase, tamanho, velocidade
  for (let i = 0; i < n; i++) {
    const r = D.raio * Math.sqrt(rnd());
    const a = rnd() * Math.PI * 2;
    pos.set([r * Math.cos(a), D.altura[0] + rnd() * (D.altura[1] - D.altura[0]), r * Math.sin(a)], 3 * i);
    sem.set([rnd(), 0.5 + rnd() * rnd() * 1.4, rnd()], 3 * i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSemente', new THREE.BufferAttribute(sem, 3));

  const ul = uniformesLuar(O);
  const uniforms = {
    uTempo: { value: 0 },
    uEscalaTela: { value: 500 },
    uTamanho: { value: D.tamanho },
    uBrilho: { value: D.brilho },
    uDeriva: { value: D.deriva },
    uAltura: { value: new THREE.Vector2(...D.altura) },
    uCentro: { value: new THREE.Vector3(...O.centro) },
    uRaioConst: { value: O.constelacao.raio * 1.25 },
    uCorLuar: { value: new THREE.Color(O.feixe.cor) },
    uCorConst: { value: new THREE.Color(O.luzes.constelacao.cor) },
    uAnisotropia: { value: 0.45 },
  };
  for (const [k, v] of Object.entries(ul)) {
    uniforms[k] = { value: Array.isArray(v) ? (v.length === 3 ? new THREE.Vector3(...v) : v) : v };
  }

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aSemente; // fase, tamanho, velocidade
      uniform float uTempo, uEscalaTela, uTamanho, uDeriva, uRaioConst, uAnisotropia;
      uniform vec2 uAltura;
      uniform vec3 uCentro;
      varying float vAlfa, vLuar, vConst;
      ${GLSL_LUAR}
      void main() {
        float t = uTempo;
        float f = aSemente.x, v = aSemente.z;
        vec3 p = position;
        // giro lento em volta do eixo da câmara (uns mais depressa que outros)
        float ang = t * 0.012 * (0.35 + v);
        float c = cos(ang), s = sin(ang);
        p.xz = mat2(c, -s, s, c) * p.xz;
        // sobe ou desce devagar, dando a volta na altura
        float H = uAltura.y - uAltura.x;
        p.y = uAltura.x + mod(p.y - uAltura.x + t * 0.035 * (v - 0.42), H);
        // e oscila
        p += uDeriva * vec3(sin(t * (0.13 + 0.2 * v) + f * 6.283),
                            0.6 * sin(t * (0.11 + 0.15 * f) + f * 11.0),
                            cos(t * (0.12 + 0.18 * v) + f * 3.7));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float px = uTamanho * aSemente.y * uEscalaTela / -mv.z;
        gl_PointSize = max(px, 1.0);
        // pontos menores que 1 px piscam: fica 1 px e compensa no alfa
        float cobre = min(1.0, px * px);
        // reluz às vezes: um floco que gira
        float giro = 0.5 + 0.5 * sin(t * (0.7 + 1.9 * f) + f * 40.0);
        float reluz = pow(giro, 7.0);
        // luar: mais forte olhando contra a luz
        float luar = luzDoLuar(p, 0.06);
        vec3 rd = normalize(p - cameraPosition);
        float g = uAnisotropia;
        float fase = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * dot(rd, uLuarDir), 1.5);
        float perto = exp(-pow(length(p - uCentro) / uRaioConst, 2.0));
        // some nas pontas da volta (não aparece nem some de repente)
        float pontas = smoothstep(0.0, 0.8, p.y - uAltura.x) * smoothstep(0.0, 0.8, uAltura.y - p.y);
        vLuar = luar * min(fase, 3.0) * (0.35 + 2.2 * reluz);
        vConst = perto * (0.18 + 0.9 * reluz);
        vAlfa = cobre * pontas * (0.03 + 0.05 * reluz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uBrilho;
      uniform vec3 uCorLuar, uCorConst;
      varying float vAlfa, vLuar, vConst;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.05, d);
        vec3 cor = vec3(0.62, 0.64, 0.7) * vAlfa + uCorLuar * vLuar * 0.5 + uCorConst * vConst * 0.35;
        gl_FragColor = vec4(cor * a * uBrilho, 1.0);
      }`,
    transparent: true,
    // soma a cor sem mexer no alfa (a máscara do bloom seletivo: a poeira não brilha)
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    depthWrite: false,
  });
  const pontos = new THREE.Points(geo, material);
  pontos.name = 'poeira-observatorio';
  pontos.frustumCulled = false;
  pontos.renderOrder = 4;
  pontos.raycast = () => {};
  return {
    pontos,
    atualizar(t) {
      uniforms.uTempo.value = t;
    },
    redimensionar(alturaPx, fovGraus) {
      uniforms.uEscalaTela.value = alturaPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovGraus) / 2));
    },
    /** fração dos grãos desenhados (nível de qualidade); os grãos estão em ordem aleatória */
    definirFracao(f) {
      geo.setDrawRange(0, Math.max(1, Math.round(n * Math.min(1, Math.max(0, f)))));
    },
  };
}
