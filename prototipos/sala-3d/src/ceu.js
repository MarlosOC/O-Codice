// O céu que aparece pela abertura da cúpula: azul-noite, estrelas em três camadas (as mais
// fortes passam de 1.0 e ganham um pouco de bloom) e a Via Láctea, uma faixa de nuvens de
// luz com faixas de poeira escura, cruzando a abertura na diagonal. Tudo calculado no
// shader, pela direção do olhar (não depende de textura nem da distância da esfera).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { parametrosAbertura } from './obs-forma.js';
import { marcarBrilho } from './obs-brilho.js';

export function criarCeu() {
  const O = CONFIG.observatorio;
  const c = new THREE.Vector3(...parametrosAbertura(O).c);
  // plano da Via Láctea: passa pelo centro da abertura, inclinado
  const normalVia = new THREE.Vector3().crossVectors(c, new THREE.Vector3(1, 0.2, 0.45).normalize()).normalize();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      tempo: { value: 0 },
      normalVia: { value: normalVia },
      centroVia: { value: c.clone() },
      forcaEstrelas: { value: O.ceu.estrelas },
      forcaVia: { value: O.ceu.viaLactea },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vec4 pm = modelMatrix * vec4(position, 1.0);
        vDir = pm.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * pm;
        gl_Position.z = gl_Position.w * 0.99999; // sempre no fundo
      }`,
    fragmentShader: /* glsl */ `
      uniform float tempo; uniform vec3 normalVia; uniform vec3 centroVia;
      uniform float forcaEstrelas; uniform float forcaVia;
      varying vec3 vDir;
      float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      vec3 hash33(vec3 p) {
        return fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
      }
      float ruido(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      float fbm(vec3 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { v += a * ruido(p); p = p * 2.03 + 1.7; a *= 0.5; }
        return v;
      }
      // estrelas numa grade 3D: no máximo uma por célula, em posição sorteada
      vec3 estrelas(vec3 d, float escala, float limiar, float brilho) {
        vec3 p = d * escala;
        vec3 cel = floor(p);
        vec3 h = hash33(cel);
        if (h.x < limiar) return vec3(0.0);
        vec3 centro = cel + 0.2 + 0.6 * hash33(cel + 7.0);
        float dist = length(p - centro);
        float tam = 0.06 + 0.1 * h.y;
        float v = smoothstep(tam, 0.0, dist);
        float cintila = 0.75 + 0.25 * sin(tempo * (1.5 + 3.0 * h.z) + h.y * 40.0);
        vec3 cor = mix(vec3(0.75, 0.82, 1.0), vec3(1.0, 0.88, 0.72), h.z);
        return cor * v * v * brilho * cintila * (0.4 + 1.6 * pow(h.y, 3.0));
      }
      void main() {
        vec3 d = normalize(vDir);
        // fundo: azul-noite, mais claro perto do "horizonte" da abertura
        vec3 cor = mix(vec3(0.010, 0.015, 0.036), vec3(0.003, 0.005, 0.014), clamp(d.y, 0.0, 1.0));
        // Via Láctea: faixa em volta do grande círculo, com nuvens e poeira escura
        float b = dot(d, normalVia);
        float faixa = exp(-b * b / (2.0 * 0.11 * 0.11));
        // nuvens de estrelas em grão fino (não "nuvens" lisas) e poeira escura no meio
        float nuvem = fbm(d * 7.0);
        float grao = fbm(d * 38.0);
        float poeira = smoothstep(0.42, 0.66, fbm(d * 13.0 + 3.1)) * exp(-b * b / (2.0 * 0.045 * 0.045));
        vec3 via = mix(vec3(0.38, 0.46, 0.72), vec3(0.8, 0.74, 0.66), nuvem) * faixa * pow(nuvem, 1.6) * (0.55 + 0.9 * grao);
        cor += via * (1.0 - 0.85 * poeira) * 0.22 * forcaVia;
        // estrelas: mais densas dentro da faixa
        float dens = faixa;
        vec3 e = estrelas(d, 120.0, 0.9 - 0.06 * dens, 4.0)
               + estrelas(d, 260.0, 0.78 - 0.12 * dens, 2.0)
               + estrelas(d, 520.0, 0.62 - 0.2 * dens, 1.0) * (0.5 + 0.5 * dens);
        cor += e * forcaEstrelas;
        gl_FragColor = vec4(cor, 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  // as estrelas fortes do céu brilham (bloom seletivo)
  marcarBrilho(material, O.pos.mascara.ceu, { coberturaPeloBrilho: true });
  const esfera = new THREE.Mesh(new THREE.SphereGeometry(200, 48, 24), material);
  esfera.name = 'ceu';
  esfera.renderOrder = -1;
  esfera.frustumCulled = false;
  esfera.raycast = () => {};
  return {
    malha: esfera,
    atualizar(t) {
      material.uniforms.tempo.value = t;
    },
  };
}
