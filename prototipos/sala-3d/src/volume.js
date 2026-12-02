// Feixe de luar volumétrico: um passe de pós-processamento que, para cada pixel, anda pelo
// raio da câmera dentro da região do feixe (até a superfície que o pixel mostra, pela
// profundidade da cena) somando a luz espalhada pelo ar onde o luar alcança (luzJanela).
// Resultado: uma réstia suave, de bordas que se abrem com a distância, com a sombra do
// caixilho, que termina onde bate no chão ou na estante.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CONFIG } from './config.js';
import { parametrosJanela, uniformesJanela, caixaDoFeixe, GLSL_LUZ_JANELA } from './feixe.js';

export class PassoFeixe extends Pass {
  constructor(camera) {
    super();
    const F = CONFIG.luzes.feixe;
    const j = parametrosJanela();
    const caixa = caixaDoFeixe(j);
    this.camera = camera;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tProf: { value: null },
        projInv: { value: new THREE.Matrix4() },
        camMundo: { value: new THREE.Matrix4() },
        camPos: { value: new THREE.Vector3() },
        caixaMin: { value: new THREE.Vector3(...caixa.min) },
        caixaMax: { value: new THREE.Vector3(...caixa.max) },
        cor: { value: new THREE.Color(F.cor) },
        intensidade: { value: F.intensidade },
        anisotropia: { value: F.anisotropia },
        esmaecimento: { value: F.esmaecimento },
        ruidoForca: { value: F.ruido },
        passos: { value: F.passos },
        tempo: { value: 0 },
        ...uniformesJanela(j),
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tProf;
        uniform mat4 projInv; uniform mat4 camMundo; uniform vec3 camPos;
        uniform vec3 caixaMin; uniform vec3 caixaMax;
        uniform vec3 cor; uniform float intensidade; uniform float anisotropia;
        uniform float esmaecimento; uniform float ruidoForca; uniform int passos; uniform float tempo;
        varying vec2 vUv;
        ${GLSL_LUZ_JANELA}
        // ruído de gradiente intercalado: espalha o início de cada raio entre os pixels
        float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
        // variação lenta e grande da densidade do ar (camadas de poeira), bem discreta
        float ar(vec3 p) {
          float a = sin(dot(p, vec3(2.1, 1.3, 1.7)) + tempo * 0.13) * sin(dot(p, vec3(-1.1, 2.6, 0.7)) - tempo * 0.09);
          float b = sin(dot(p, vec3(5.3, -3.1, 4.4)) + tempo * 0.21);
          return 1.0 + ruidoForca * (0.7 * a + 0.3 * b);
        }
        void main() {
          vec3 luz = vec3(0.0);
          float d = texture2D(tProf, vUv).r;
          vec4 v = projInv * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
          vec3 vista = v.xyz / v.w;
          vec3 fim = (camMundo * vec4(vista, 1.0)).xyz;
          vec3 rd = fim - camPos;
          float tFim = length(rd);
          rd /= tFim;
          // trecho do raio dentro da caixa do feixe
          vec3 inv = 1.0 / rd;
          vec3 ta3 = (caixaMin - camPos) * inv, tb3 = (caixaMax - camPos) * inv;
          vec3 t0 = min(ta3, tb3), t1 = max(ta3, tb3);
          float ta = max(max(t0.x, t0.y), max(t0.z, 0.0));
          float tb = min(min(t1.x, t1.y), min(t1.z, tFim));
          if (tb > ta) {
            // trechos curtos pedem menos amostras (~1 a cada 3 cm, entre 8 e "passos")
            int n = int(clamp(ceil((tb - ta) / 0.03), 8.0, float(passos)));
            float dt = (tb - ta) / float(n);
            float j = ign(gl_FragCoord.xy);
            float soma = 0.0;
            for (int i = 0; i < 128; i++) {
              if (i >= n) break;
              vec3 p = camPos + rd * (ta + (float(i) + j) * dt);
              float l = luzJanela(p);
              if (l > 0.001) {
                float s = (uVidraca[0] - p.x) / uDirLuz.x; // metros desde a vidraça
                soma += l * ar(p) * mix(1.0, exp(-s * 0.9), esmaecimento);
              }
            }
            // espalhamento mais forte olhando contra a luz (Henyey-Greenstein, sem 1/4pi)
            float g = anisotropia;
            float fase = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * dot(rd, uDirLuz), 1.5);
            luz = cor * intensidade * fase * soma * dt;
          }
          // alfa: distância até a superfície, para a junção respeitar as bordas
          gl_FragColor = vec4(luz, length(vista));
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
    // O volume é calculado em meia resolução (é muito suave) e somado à imagem com um leve
    // desfoque, que também apaga o pontilhado do início escalonado dos raios. A junção pesa
    // cada amostra pela diferença de profundidade: o feixe de trás não vaza sobre a borda
    // de um objeto à frente (sem isso, as bordas ficavam em degraus).
    this.alvo = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    this.juntar = new THREE.ShaderMaterial({
      uniforms: {
        tCor: { value: null },
        tLuz: { value: this.alvo.texture },
        tProf: { value: null },
        projInv: { value: new THREE.Matrix4() },
        texel: { value: new THREE.Vector2() },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tCor; uniform sampler2D tLuz; uniform sampler2D tProf;
        uniform mat4 projInv; uniform vec2 texel;
        varying vec2 vUv;
        void main() {
          float d = texture2D(tProf, vUv).r;
          vec4 v = projInv * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
          float dist = length(v.xyz / v.w);
          float tol = 0.02 + 0.03 * dist; // tolerância de profundidade (m)
          vec3 l = vec3(0.0);
          float soma = 0.0;
          vec3 melhor = vec3(0.0);
          float menorDif = 1e9;
          for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
              vec4 a = texture2D(tLuz, vUv + texel * vec2(float(x), float(y)));
              float dif = abs(a.a - dist);
              float w = (x == 0 && y == 0 ? 1.0 : (x == 0 || y == 0 ? 0.6 : 0.35)) * exp(-dif / tol);
              l += a.rgb * w;
              soma += w;
              if (dif < menorDif) { menorDif = dif; melhor = a.rgb; }
            }
          }
          // nenhuma amostra na mesma profundidade (borda fina): a mais próxima
          l = soma > 1e-3 ? l / soma : melhor;
          vec4 c = texture2D(tCor, vUv);
          gl_FragColor = vec4(c.rgb + l, c.a);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quadJuntar = new FullScreenQuad(this.juntar);
  }

  setSize(largura, altura) {
    const l = Math.max(1, Math.round(largura / 2)), a = Math.max(1, Math.round(altura / 2));
    this.alvo.setSize(l, a);
    this.juntar.uniforms.texel.value.set(1 / l, 1 / a);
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
