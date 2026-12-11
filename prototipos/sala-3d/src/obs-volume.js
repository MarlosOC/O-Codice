// Volume no ar do Observatório (um passe de pós-processamento, em meia resolução, somado à
// imagem pela mesma junção da biblioteca, materialJuncao em volume.js):
// - feixe de luar: dentro da caixa do feixe, cada amostra pergunta se o luar a alcança
//   (GLSL_LUAR: sobe até a cúpula e vê se passa pela abertura), com espalhamento mais forte
//   olhando contra a luz;
// - névoa baixa: densidade que cai com a altura e se move devagar, acesa pela luz fria da
//   sala, pelo luar (onde o feixe bate) e pelas tochas (halos quentes);
// - névoa leve da sala inteira: o brilho do ar em volta de fontes de luz (a constelação, as
//   tochas, a estrela escolhida), sem marcha de raios: para uma fonte pontual num meio
//   uniforme, a luz espalhada ao longo do raio tem forma fechada (um arco-tangente).
// A resolução (meia ou um quarto) e a fração das amostras vêm do nível de qualidade.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CONFIG } from './config.js';
import { materialJuncao } from './volume.js';
import { GLSL_LUAR, uniformesLuar, caixaDoFeixeLuar, raioDoVertice } from './obs-forma.js';

const MAX_TOCHAS = 8;
const MAX_BRILHOS = 10; // fontes da névoa leve: a constelação, a estrela escolhida, as tochas

export class PassoVolumeObservatorio extends Pass {
  constructor(camera, posicoesTochas = []) {
    super();
    const O = CONFIG.observatorio;
    const F = O.feixe, N = O.nevoa;
    const caixa = caixaDoFeixeLuar(O);
    const ul = uniformesLuar(O);
    const vec = (a) => new THREE.Vector3(...a);
    this.camera = camera;
    this.escala = 0.5;
    this.passos = 1;
    const NL = O.nevoaLeve;
    // fontes da névoa leve: xyz = posição, w = raio (m) do núcleo; cor já multiplicada pela força
    const brilhos = Array.from({ length: MAX_BRILHOS }, () => new THREE.Vector4(0, -100, 0, 1));
    const coresBrilho = Array.from({ length: MAX_BRILHOS }, () => new THREE.Vector3());
    brilhos[0].set(...O.centro, NL.constelacao.raio);
    coresBrilho[0].setFromColor(new THREE.Color(NL.constelacao.cor)).multiplyScalar(NL.constelacao.forca);
    posicoesTochas.slice(0, MAX_BRILHOS - 2).forEach((p, i) => {
      brilhos[i + 2].set(p.x, p.y, p.z, NL.tochas.raio);
      coresBrilho[i + 2].setFromColor(new THREE.Color(O.luzes.tochas.cor)).multiplyScalar(NL.tochas.forca);
    });
    this.corFoco = new THREE.Vector3().setFromColor(new THREE.Color(NL.foco.cor)).multiplyScalar(NL.foco.forca);
    const tochas = Array.from({ length: MAX_TOCHAS }, (_, i) => (posicoesTochas[i] ? posicoesTochas[i].clone() : new THREE.Vector3(0, -100, 0)));
    this.material = new THREE.ShaderMaterial({
      defines: { MAX_TOCHAS, MAX_BRILHOS },
      uniforms: {
        tProf: { value: null },
        projInv: { value: new THREE.Matrix4() },
        camMundo: { value: new THREE.Matrix4() },
        camPos: { value: new THREE.Vector3() },
        tempo: { value: 0 },
        uCupula: { value: vec(ul.uCupula) },
        uLuarDir: { value: vec(ul.uLuarDir) },
        uAbC: { value: vec(ul.uAbC) },
        uAbE1: { value: vec(ul.uAbE1) },
        uAbE2: { value: vec(ul.uAbE2) },
        uAbRaio: { value: ul.uAbRaio },
        uAbIrr: { value: ul.uAbIrr },
        uAbFases: { value: vec(ul.uAbFases) },
        feixeMin: { value: vec(caixa.min) },
        feixeMax: { value: vec(caixa.max) },
        feixeCor: { value: new THREE.Color(F.cor) },
        feixeIntensidade: { value: F.intensidade },
        anisotropia: { value: F.anisotropia },
        feixePassos: { value: F.passos },
        feixeRuido: { value: F.ruido },
        feixeBorda: { value: F.borda },
        feixeTeto: { value: F.teto },
        raioSala: { value: raioDoVertice(O) },
        nevoaDensidade: { value: N.densidade },
        nevoaAltura: { value: N.altura },
        nevoaTopo: { value: N.topo },
        nevoaCor: { value: new THREE.Color(N.cor) },
        nevoaRuido: { value: N.ruido },
        nevoaPassos: { value: N.passos },
        tochas: { value: tochas },
        nTochas: { value: Math.min(MAX_TOCHAS, posicoesTochas.length) },
        corTocha: { value: new THREE.Color(O.luzes.tochas.cor) },
        forcaTochas: { value: 1 },
        brilhos: { value: brilhos },
        coresBrilho: { value: coresBrilho },
        nevoaLeve: { value: NL.densidade },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tProf;
        uniform mat4 projInv; uniform mat4 camMundo; uniform vec3 camPos; uniform float tempo;
        uniform vec3 feixeMin; uniform vec3 feixeMax; uniform vec3 feixeCor; uniform float feixeIntensidade;
        uniform float anisotropia; uniform int feixePassos; uniform float feixeRuido; uniform float feixeBorda; uniform float feixeTeto;
        uniform float raioSala;
        uniform float nevoaDensidade; uniform float nevoaAltura; uniform float nevoaTopo; uniform vec3 nevoaCor;
        uniform float nevoaRuido; uniform int nevoaPassos;
        uniform vec3 tochas[MAX_TOCHAS]; uniform int nTochas; uniform vec3 corTocha; uniform float forcaTochas;
        uniform vec4 brilhos[MAX_BRILHOS]; uniform vec3 coresBrilho[MAX_BRILHOS]; uniform float nevoaLeve;
        varying vec2 vUv;
        ${GLSL_LUAR}
        float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
        vec2 trecho(vec3 rd, float tFim, vec3 cMin, vec3 cMax) {
          vec3 inv = 1.0 / rd;
          vec3 ta3 = (cMin - camPos) * inv, tb3 = (cMax - camPos) * inv;
          vec3 t0 = min(ta3, tb3), t1 = max(ta3, tb3);
          return vec2(max(max(t0.x, t0.y), max(t0.z, 0.0)), min(min(t1.x, t1.y), min(t1.z, tFim)));
        }
        // poeira no ar: variação lenta e grande, que sobe e anda devagar
        float ar(vec3 p) {
          vec3 q = p + vec3(tempo * 0.05, tempo * 0.03, -tempo * 0.04);
          float a = sin(dot(q, vec3(1.3, 0.9, 1.1)) + tempo * 0.11) * sin(dot(q, vec3(-0.7, 1.7, 0.5)) - tempo * 0.07);
          float b = sin(dot(q, vec3(3.1, -2.3, 2.7)) + tempo * 0.17);
          return 1.0 + feixeRuido * (0.7 * a + 0.3 * b);
        }
        // névoa baixa: novelos que se arrastam pelo chão
        float novelos(vec3 p) {
          vec3 q = p * vec3(0.55, 1.6, 0.55) + vec3(tempo * 0.06, 0.0, tempo * 0.045);
          q.xz += 0.6 * sin(q.zx * 0.7 + tempo * 0.05);
          float a = sin(q.x * 2.1 + 1.0) * sin(q.z * 1.7 + q.y * 1.3);
          float b = sin(q.x * 4.3 - q.z * 3.1 + tempo * 0.13) * sin(q.y * 2.9 + q.z * 4.7);
          return max(0.0, 1.0 + nevoaRuido * (1.2 * a + 0.6 * b));
        }
        vec3 luzDasTochas(vec3 p) {
          vec3 l = vec3(0.0);
          for (int i = 0; i < MAX_TOCHAS; i++) {
            if (i >= nTochas) break;
            vec3 d = tochas[i] - p;
            l += corTocha / (1.0 + dot(d, d) * 1.6);
          }
          return l * forcaTochas;
        }
        void main() {
          vec3 luz = vec3(0.0);
          float d = texture2D(tProf, vUv).r;
          vec4 v = projInv * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
          vec3 vista = v.xyz / v.w;
          vec3 fim = (camMundo * vec4(vista, 1.0)).xyz;
          vec3 rd = fim - camPos;
          float tFim = min(length(rd), 40.0);
          rd = normalize(rd);
          float g = anisotropia;
          float fase = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * dot(rd, uLuarDir), 1.5);

          // feixe de luar
          vec2 tr = trecho(rd, tFim, feixeMin, feixeMax);
          if (tr.y > tr.x) {
            int n = int(clamp(ceil((tr.y - tr.x) / 0.12), 8.0, float(feixePassos)));
            float dt = (tr.y - tr.x) / float(n);
            float j = ign(gl_FragCoord.xy);
            float soma = 0.0;
            for (int i = 0; i < 96; i++) {
              if (i >= n) break;
              vec3 p = camPos + rd * (tr.x + (float(i) + j) * dt);
              float l = luzDoLuar(p, feixeBorda);
              // o pó rareia no alto: o feixe é forte perto do chão e some junto à abertura
              if (l > 0.001) soma += l * ar(p) * mix(1.0, 0.06, smoothstep(4.0, uCupula.y + 1.5, p.y));
            }
            // olhando ao longo do feixe (contra a luz) a soma cresce muito: o brilho tende a
            // um teto, e o céu continua visível pela abertura
            luz += feixeCor * feixeTeto * (1.0 - exp(-feixeIntensidade * fase * soma * dt / feixeTeto));
          }

          // névoa baixa (só até o topo da camada e dentro da sala)
          vec3 cMin = vec3(-raioSala, 0.0, -raioSala), cMax = vec3(raioSala, nevoaTopo, raioSala);
          tr = trecho(rd, tFim, cMin, cMax);
          if (tr.y > tr.x) {
            int n = int(clamp(ceil((tr.y - tr.x) / 0.35), 6.0, float(nevoaPassos)));
            float dt = (tr.y - tr.x) / float(n);
            float j = ign(gl_FragCoord.xy + 23.0);
            vec3 soma = vec3(0.0);
            for (int i = 0; i < 64; i++) {
              if (i >= n) break;
              vec3 p = camPos + rd * (tr.x + (float(i) + j) * dt);
              float dens = nevoaDensidade * exp(-p.y / nevoaAltura) * novelos(p);
              vec3 l = nevoaCor * 0.14 + feixeCor * luzDoLuar(p, feixeBorda) * fase * 0.6 + luzDasTochas(p) * 0.5;
              soma += dens * l;
            }
            luz += soma * dt;
          }
          // névoa leve: integral de cor / (h² + (t − tc)²) de 0 a tFim, para cada fonte
          vec3 leve = vec3(0.0);
          for (int i = 0; i < MAX_BRILHOS; i++) {
            vec3 q = brilhos[i].xyz - camPos;
            float tc = dot(q, rd);
            float h = sqrt(max(dot(q, q) - tc * tc, 0.0) + brilhos[i].w * brilhos[i].w);
            leve += coresBrilho[i] * (atan((tFim - tc) / h) + atan(tc / h)) / h;
          }
          luz += leve * nevoaLeve;
          gl_FragColor = vec4(luz, length(vista));
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
    this.alvo = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    this.juntar = materialJuncao(this.alvo.texture);
    this.quadJuntar = new FullScreenQuad(this.juntar);
  }

  setSize(largura, altura) {
    this.largura = largura;
    this.altura = altura;
    const l = Math.max(1, Math.round(largura * this.escala)), a = Math.max(1, Math.round(altura * this.escala));
    this.alvo.setSize(l, a);
    this.juntar.uniforms.texel.value.set(1 / l, 1 / a);
    this.juntar.uniforms.escala.value = this.escala;
  }

  /** resolução (fração da tela) e fração das amostras: do nível de qualidade */
  definirQualidade({ escala, passos }) {
    const O = CONFIG.observatorio;
    this.escala = escala;
    this.passos = passos;
    this.material.uniforms.feixePassos.value = Math.max(8, Math.round(O.feixe.passos * passos));
    this.material.uniforms.nevoaPassos.value = Math.max(6, Math.round(O.nevoa.passos * passos));
    if (this.largura) this.setSize(this.largura, this.altura);
  }

  /** a estrela escolhida acende o ar em volta dela (forca 0..1) */
  definirFoco(posicao, forca) {
    const b = this.material.uniforms.brilhos.value[1];
    if (posicao && forca > 0) b.set(posicao.x, posicao.y, posicao.z, CONFIG.observatorio.nevoaLeve.foco.raio);
    this.material.uniforms.coresBrilho.value[1].copy(this.corFoco).multiplyScalar(posicao ? forca : 0);
  }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.material.uniforms;
    u.tProf.value = readBuffer.depthTexture;
    u.projInv.value.copy(this.camera.projectionMatrixInverse);
    u.camMundo.value.copy(this.camera.matrixWorld);
    u.camPos.value.setFromMatrixPosition(this.camera.matrixWorld);
    renderer.setRenderTarget(this.alvo);
    this.quad.render(renderer);
    this.juntar.uniforms.tCor.value = readBuffer.texture;
    this.juntar.uniforms.tProf.value = readBuffer.depthTexture;
    this.juntar.uniforms.projInv.value.copy(this.camera.projectionMatrixInverse);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quadJuntar.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.quad.dispose();
    this.juntar.dispose();
    this.quadJuntar.dispose();
    this.alvo.dispose();
  }
}
