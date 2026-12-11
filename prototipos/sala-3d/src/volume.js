// Feixe de luar volumétrico: um passe de pós-processamento que, para cada pixel, anda pelo
// raio da câmera dentro da região do feixe (até a superfície que o pixel mostra, pela
// profundidade da cena) somando a luz espalhada pelo ar onde o luar alcança (luzJanela).
// Resultado: uma réstia suave, de bordas que se abrem com a distância, com a sombra do
// caixilho, que termina onde bate no chão ou na estante.
// O mesmo passe soma a névoa ciano da passagem (nevoa.js), na região dela.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CONFIG } from './config.js';
import { parametrosJanela, uniformesJanela, caixaDoFeixe, GLSL_LUZ_JANELA } from './feixe.js';
import { parametrosNevoa, uniformesNevoa, caixaDaNevoa, GLSL_NEVOA } from './nevoa.js';

export class PassoFeixe extends Pass {
  constructor(camera) {
    super();
    const F = CONFIG.luzes.feixe;
    const j = parametrosJanela();
    const caixa = caixaDoFeixe(j);
    const N = CONFIG.luzes.ciano.nevoa;
    const n = parametrosNevoa();
    const caixaN = caixaDaNevoa(n);
    this.camera = camera;
    this.escala = 0.5; // resolução da luz (fração da tela): nível de qualidade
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
        nevoaMin: { value: new THREE.Vector3(...caixaN.min) },
        nevoaMax: { value: new THREE.Vector3(...caixaN.max) },
        nevoaCor: { value: new THREE.Color(CONFIG.passagem.cor).multiplyScalar(N.intensidade) },
        nevoaForca: { value: 1 }, // cintilação, destaque e raio (luzes.js)
        nevoaTeto: { value: N.teto },
        nevoaRuido: { value: N.ruido },
        nevoaPassos: { value: N.passos },
        ...uniformesNevoa(n),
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
        uniform vec3 nevoaMin; uniform vec3 nevoaMax; uniform vec3 nevoaCor;
        uniform float nevoaForca; uniform float nevoaTeto; uniform float nevoaRuido; uniform int nevoaPassos;
        varying vec2 vUv;
        ${GLSL_LUZ_JANELA}
        ${GLSL_NEVOA}
        // novelos de névoa que saem devagar da passagem para a sala (-x) e sobem um pouco
        float novelos(vec3 p) {
          vec3 q = p + vec3(tempo * 0.10, -tempo * 0.05, 0.0);
          q += 0.25 * sin(q.yzx * 3.1 + tempo * 0.17);
          float a = sin(q.x * 4.3 + 1.0) * sin(q.y * 3.7) * sin(q.z * 4.9 + 2.0);
          float b = sin(q.x * 9.1) * sin(q.y * 8.3 + 1.5) * sin(q.z * 10.7);
          return 1.0 + nevoaRuido * (1.4 * a + 0.8 * b);
        }
        // trecho do raio dentro de uma caixa, até a superfície: (entrada, saída)
        vec2 trecho(vec3 rd, float tFim, vec3 cMin, vec3 cMax) {
          vec3 inv = 1.0 / rd;
          vec3 ta3 = (cMin - camPos) * inv, tb3 = (cMax - camPos) * inv;
          vec3 t0 = min(ta3, tb3), t1 = max(ta3, tb3);
          return vec2(max(max(t0.x, t0.y), max(t0.z, 0.0)), min(min(t1.x, t1.y), min(t1.z, tFim)));
        }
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
          vec2 tr = trecho(rd, tFim, caixaMin, caixaMax);
          float ta = tr.x, tb = tr.y;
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
          // névoa ciano da passagem
          tr = trecho(rd, tFim, nevoaMin, nevoaMax);
          if (tr.y > tr.x) {
            int n = int(clamp(ceil((tr.y - tr.x) / 0.05), 8.0, float(nevoaPassos)));
            float dt = (tr.y - tr.x) / float(n);
            float j = ign(gl_FragCoord.xy + 17.0);
            float soma = 0.0;
            for (int i = 0; i < 64; i++) {
              if (i >= n) break;
              vec3 p = camPos + rd * (tr.x + (float(i) + j) * dt);
              soma += densidadeNevoa(p) * novelos(p);
            }
            // a névoa espessa encobre o que está atrás dela: o brilho tende a um teto
            luz += nevoaCor * nevoaForca * nevoaTeto * (1.0 - exp(-soma * dt / nevoaTeto));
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
    this.escala = escala;
    this.material.uniforms.passos.value = Math.max(8, Math.round(CONFIG.luzes.feixe.passos * passos));
    this.material.uniforms.nevoaPassos.value = Math.max(6, Math.round(CONFIG.luzes.ciano.nevoa.passos * passos));
    if (this.largura) this.setSize(this.largura, this.altura);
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

// Junção do volume (calculado em meia resolução) com a imagem: soma a luz do ar com um leve
// desfoque, pesando cada amostra pela diferença de profundidade (o feixe de trás não vaza
// sobre a borda de um objeto à frente). Usada também pelo Observatório (obs-volume.js).
export function materialJuncao(texturaLuz) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tCor: { value: null },
      tLuz: { value: texturaLuz },
      tProf: { value: null },
      projInv: { value: new THREE.Matrix4() },
      texel: { value: new THREE.Vector2() },
      escala: { value: 0.5 }, // resolução da luz em relação à tela
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tCor; uniform sampler2D tLuz; uniform sampler2D tProf;
      uniform mat4 projInv; uniform vec2 texel; uniform float escala;
      varying vec2 vUv;
      float distancia(vec2 uv) {
        float d = texture2D(tProf, uv).r;
        vec4 v = projInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
        return length(v.xyz / v.w);
      }
      // luz do ar até uma superfície a esta distância
      vec3 luzAte(float dist) {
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
        return soma > 1e-3 ? l / soma : melhor;
      }
      void main() {
        float dist = distancia(vUv);
        vec3 l = luzAte(dist);
        // na borda de um objeto, a profundidade é de um lado só: mistura com a luz dos
        // vizinhos, senão a névoa clara serrilha a borda que o MSAA deixou lisa
        vec2 px = texel * escala; // um pixel da tela (a luz está em meia resolução, ou menos)
        vec4 viz = vec4(distancia(vUv + vec2(px.x, 0.0)), distancia(vUv - vec2(px.x, 0.0)),
                        distancia(vUv + vec2(0.0, px.y)), distancia(vUv - vec2(0.0, px.y)));
        vec4 dif = abs(viz - dist);
        if (max(max(dif.x, dif.y), max(dif.z, dif.w)) > 0.05 + 0.03 * dist) {
          l = l * 0.4 + 0.15 * (luzAte(viz.x) + luzAte(viz.y) + luzAte(viz.z) + luzAte(viz.w));
        }
        vec4 c = texture2D(tCor, vUv);
        gl_FragColor = vec4(c.rgb + l, c.a);
      }`,
    depthTest: false,
    depthWrite: false,
  });
}
