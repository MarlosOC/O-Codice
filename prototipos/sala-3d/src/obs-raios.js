// Raios de luz saindo da abertura da cúpula (raios crepusculares em espaço de tela, como no
// GPU Gems 3, cap. 13). Somam-se ao feixe volumétrico (obs-volume.js): o feixe é o luar no ar;
// os raios são o céu da abertura vazando em riscos, na direção em que o luar desce.
// 1. fonte, em 1/4 da resolução: só o céu visível (a profundidade do céu fica no fundo), com o
//    brilho das estrelas e um clarão em volta da direção do luar;
// 2. borrão radial a partir do ponto da tela para onde o luar aponta, com decaimento.
// Quando esse ponto fica atrás da câmera, os raios somem (fatorDosRaios).
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/**
 * Onde o luar fica na tela (uv, 0..1) e quanto os raios valem (0..1), dada a direção da
 * câmera (para onde ela olha) e a direção do luar (para onde a luz vai SUBINDO: do piso à
 * abertura). Com o luar de lado ou atrás, os raios somem; o ponto é limitado a uma faixa em
 * volta da tela, para os riscos não ficarem paralelos demais.
 */
export function luarNaTela(frente, dirLuar, projetar, { limite = 1.6 } = {}) {
  const alinhamento = frente[0] * dirLuar[0] + frente[1] * dirLuar[1] + frente[2] * dirLuar[2];
  const fator = Math.min(1, Math.max(0, (alinhamento - 0.05) / 0.3));
  if (fator <= 0) return { uv: [0.5, 1.5], fator: 0 };
  const [x, y] = projetar(dirLuar); // NDC (-1..1) de um ponto muito longe nessa direção
  const ux = Math.min(limite, Math.max(-limite + 1, (x + 1) / 2));
  const uy = Math.min(limite, Math.max(-limite + 1, (y + 1) / 2));
  return { uv: [ux, uy], fator: fator * fator * (3 - 2 * fator) };
}

export class RaiosDaCupula {
  constructor({ cor = 0xa8c2ff, forca = 0.5, decaimento = 0.965, densidade = 0.85, clarao = 0.6 } = {}) {
    this.amostras = 48;
    this.forca = forca;
    this.fator = 0;
    this.uvLuar = new THREE.Vector2(0.5, 1.5);
    const alvo = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.fonteAlvo = alvo();
    this.saida = alvo();
    this.fonte = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: {
          tCena: { value: null },
          tProf: { value: null },
          projInv: { value: new THREE.Matrix4() },
          camMundo: { value: new THREE.Matrix4() },
          dirLuar: { value: new THREE.Vector3(0, 1, 0) },
          cor: { value: new THREE.Color(cor) },
          clarao: { value: clarao },
          texel: { value: new THREE.Vector2() },
        },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D tCena; uniform sampler2D tProf; uniform mat4 projInv; uniform mat4 camMundo;
          uniform vec3 dirLuar; uniform vec3 cor; uniform float clarao; uniform vec2 texel;
          varying vec2 vUv;
          float ceu(vec2 uv) { return step(0.99998, texture2D(tProf, uv).r); }
          void main() {
            // 4 amostras: a borda da abertura fica macia em 1/4 da resolução
            vec2 o = texel * 0.25;
            float m = 0.25 * (ceu(vUv + vec2(-o.x, -o.y)) + ceu(vUv + vec2(o.x, -o.y)) + ceu(vUv + vec2(-o.x, o.y)) + ceu(vUv + vec2(o.x, o.y)));
            if (m <= 0.0) { gl_FragColor = vec4(0.0); return; }
            vec4 v = projInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
            vec3 rd = normalize((camMundo * vec4(v.xyz / v.w, 0.0)).xyz);
            float a = max(dot(rd, dirLuar), 0.0);
            // a abertura inteira emite (o céu ao luar), mais forte perto da direção do luar
            vec3 c = texture2D(tCena, vUv).rgb + cor * clarao * (0.35 + pow(a, 8.0));
            gl_FragColor = vec4(c * m, 1.0);
          }`,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.borrao = new FullScreenQuad(
      new THREE.ShaderMaterial({
        defines: { MAX_AMOSTRAS: 96 },
        uniforms: {
          tFonte: { value: null },
          luar: { value: this.uvLuar },
          amostras: { value: this.amostras },
          decaimento: { value: decaimento },
          densidade: { value: densidade },
        },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D tFonte; uniform vec2 luar; uniform int amostras;
          uniform float decaimento; uniform float densidade;
          varying vec2 vUv;
          float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
          void main() {
            vec2 passo = (vUv - luar) * densidade / float(amostras);
            vec2 uv = vUv - passo * ign(gl_FragCoord.xy);
            float peso = 1.0;
            vec3 soma = vec3(0.0);
            float pesos = 0.0;
            for (int i = 0; i < MAX_AMOSTRAS; i++) {
              if (i >= amostras) break;
              uv -= passo;
              vec2 dentro = step(vec2(0.0), uv) * step(uv, vec2(1.0));
              soma += texture2D(tFonte, uv).rgb * peso * dentro.x * dentro.y;
              pesos += peso;
              peso *= decaimento;
            }
            gl_FragColor = vec4(soma / max(pesos, 1.0), 1.0);
          }`,
        depthTest: false,
        depthWrite: false,
      })
    );
  }

  get ativo() {
    return this.amostras > 0 && this.fator * this.forca > 0.001;
  }

  setSize(largura, altura) {
    const l = Math.max(1, Math.round(largura / 4)), a = Math.max(1, Math.round(altura / 4));
    this.fonteAlvo.setSize(l, a);
    this.saida.setSize(l, a);
  }

  /** onde está o luar na tela e quanto os raios valem neste quadro */
  atualizar(camera, dirLuar) {
    const frente = camera.getWorldDirection(new THREE.Vector3());
    const longe = new THREE.Vector3();
    const r = luarNaTela(frente.toArray(), dirLuar.toArray(), (d) => {
      longe.copy(camera.position).addScaledVector(new THREE.Vector3(...d), 1000).project(camera);
      return [longe.x, longe.y];
    });
    this.uvLuar.set(...r.uv);
    this.fator = r.fator;
    this.fonte.material.uniforms.dirLuar.value.copy(dirLuar);
  }

  render(renderer, texCena, texProf, camera) {
    const f = this.fonte.material.uniforms;
    f.tCena.value = texCena;
    f.tProf.value = texProf;
    f.projInv.value.copy(camera.projectionMatrixInverse);
    f.camMundo.value.copy(camera.matrixWorld);
    f.texel.value.set(1 / this.fonteAlvo.width, 1 / this.fonteAlvo.height);
    renderer.setRenderTarget(this.fonteAlvo);
    this.fonte.render(renderer);
    const b = this.borrao.material.uniforms;
    b.tFonte.value = this.fonteAlvo.texture;
    b.amostras.value = Math.min(96, this.amostras);
    renderer.setRenderTarget(this.saida);
    this.borrao.render(renderer);
  }

  get textura() {
    return this.saida.texture;
  }

  dispose() {
    this.fonteAlvo.dispose();
    this.saida.dispose();
    for (const q of [this.fonte, this.borrao]) {
      q.material.dispose();
      q.dispose();
    }
  }
}
