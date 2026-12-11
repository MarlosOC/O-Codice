// Bloom seletivo do Observatório: só brilha o que a cena marcou no alfa (máscara = 1 − alfa).
// Os materiais opacos (pedra, latão, ferro) escrevem alfa 1 e nunca brilham; as estrelas, os
// fios, os pulsos e o céu tiram alfa na medida da luz que somam; as chamas e o arco ciano tiram
// só um pouco (um halo fraco). O luar entra pelo volume do ar (o feixe e a névoa que ele
// acende), somado à fonte com peso próprio.
// Fonte em meia resolução → cadeia de reduções (cada uma a metade da anterior, filtro de 13
// amostras) → ampliações com filtro em tenda, somando os níveis. O resultado (meia resolução)
// é somado à imagem no acabamento (obs-pos.js).
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// marca um material na máscara de brilho: soma a cor (One, One) e tira do alfa a fração
// "peso × cobertura". A cobertura vem do alfa do próprio material (sprites) ou do brilho
// (shaders aditivos que escrevem alfa 1).
export function marcarBrilho(material, peso, { coberturaPeloBrilho = false } = {}) {
  material.blending = THREE.CustomBlending;
  material.blendEquation = THREE.AddEquation;
  material.blendSrc = THREE.OneFactor;
  material.blendDst = THREE.OneFactor;
  material.blendEquationAlpha = THREE.AddEquation;
  material.blendSrcAlpha = THREE.ZeroFactor;
  material.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  const anterior = material.onBeforeCompile;
  material.onBeforeCompile = (s, r) => {
    anterior?.call(material, s, r);
    const fim = s.fragmentShader.lastIndexOf('}');
    const cobertura = coberturaPeloBrilho ? 'clamp(max(max(gl_FragColor.r, gl_FragColor.g), gl_FragColor.b) * 1.5, 0.0, 1.0)' : 'gl_FragColor.a';
    s.fragmentShader =
      s.fragmentShader.slice(0, fim) +
      `  {
    float cob_ = ${cobertura};
    gl_FragColor = vec4(gl_FragColor.rgb * ${coberturaPeloBrilho ? '1.0' : 'gl_FragColor.a'}, cob_ * ${peso.toFixed(3)});
  }
` +
      s.fragmentShader.slice(fim);
  };
  material.customProgramCacheKey = () => `brilho${peso}${coberturaPeloBrilho}`;
  material.needsUpdate = true;
  return material;
}

export class BrilhoSeletivo {
  constructor({ limiar = 0.7, joelho = 0.5, luar = 0.4, raio = 0.75 } = {}) {
    this.niveis = 6;
    this.alvos = [];
    this.limiar = limiar;
    this.joelho = joelho;
    this.luar = luar;
    this.raio = raio;
    const tipo = THREE.HalfFloatType;
    this.novoAlvo = () => new THREE.WebGLRenderTarget(1, 1, { type: tipo, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });

    // fonte: a cena em meia resolução (média de 4 com peso de Karis, para um pixel muito forte
    // não piscar), só o que a máscara deixa, com limiar suave; mais o luar do ar
    this.fonte = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { tCena: { value: null }, tAr: { value: null }, texel: { value: new THREE.Vector2() }, limiar: { value: limiar }, joelho: { value: joelho }, luar: { value: luar } },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D tCena; uniform sampler2D tAr; uniform vec2 texel;
          uniform float limiar; uniform float joelho; uniform float luar;
          varying vec2 vUv;
          vec3 marcada(vec2 uv, out float w) {
            vec4 c = texture2D(tCena, uv);
            float m = clamp(1.0 - c.a, 0.0, 1.0);
            vec3 v = c.rgb * m;
            float l = max(max(v.r, v.g), v.b);
            // limiar suave (joelho quadrático)
            float s = clamp(l - limiar + joelho, 0.0, 2.0 * joelho);
            s = s * s / (4.0 * joelho + 1e-4);
            float f = max(s, l - limiar) / max(l, 1e-4);
            w = 1.0 / (1.0 + l * f);
            return v * f;
          }
          void main() {
            float w0, w1, w2, w3;
            vec3 a = marcada(vUv + texel * vec2(-0.5, -0.5), w0);
            vec3 b = marcada(vUv + texel * vec2(0.5, -0.5), w1);
            vec3 c = marcada(vUv + texel * vec2(-0.5, 0.5), w2);
            vec3 d = marcada(vUv + texel * vec2(0.5, 0.5), w3);
            vec3 cor = (a * w0 + b * w1 + c * w2 + d * w3) / (w0 + w1 + w2 + w3);
            cor += texture2D(tAr, vUv).rgb * luar;
            gl_FragColor = vec4(cor, 1.0);
          }`,
        depthTest: false,
        depthWrite: false,
      })
    );
    // redução: 13 amostras (as do Call of Duty: Advanced Warfare)
    this.reduzir = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { tFonte: { value: null }, texel: { value: new THREE.Vector2() } },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D tFonte; uniform vec2 texel;
          varying vec2 vUv;
          vec3 s(vec2 o) { return texture2D(tFonte, vUv + texel * o).rgb; }
          void main() {
            vec3 a = s(vec2(-2.0, -2.0)), b = s(vec2(0.0, -2.0)), c = s(vec2(2.0, -2.0));
            vec3 d = s(vec2(-1.0, -1.0)), e = s(vec2(1.0, -1.0));
            vec3 f = s(vec2(-2.0, 0.0)), g = s(vec2(0.0, 0.0)), h = s(vec2(2.0, 0.0));
            vec3 i = s(vec2(-1.0, 1.0)), j = s(vec2(1.0, 1.0));
            vec3 k = s(vec2(-2.0, 2.0)), l = s(vec2(0.0, 2.0)), m = s(vec2(2.0, 2.0));
            vec3 cor = (d + e + i + j) * 0.125 + (a + c + k + m) * 0.03125 + (b + f + h + l) * 0.0625 + g * 0.125;
            gl_FragColor = vec4(cor, 1.0);
          }`,
        depthTest: false,
        depthWrite: false,
      })
    );
    // ampliação: tenda 3x3 do nível menor, somada ao nível de cima
    this.ampliar = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { tMenor: { value: null }, tNivel: { value: null }, texel: { value: new THREE.Vector2() }, raio: { value: raio } },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D tMenor; uniform sampler2D tNivel; uniform vec2 texel; uniform float raio;
          varying vec2 vUv;
          vec3 s(vec2 o) { return texture2D(tMenor, vUv + texel * o).rgb; }
          void main() {
            vec3 t = (s(vec2(-1.0, -1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0, 1.0))) * 0.0625
                   + (s(vec2(0.0, -1.0)) + s(vec2(-1.0, 0.0)) + s(vec2(1.0, 0.0)) + s(vec2(0.0, 1.0))) * 0.125
                   + s(vec2(0.0)) * 0.25;
            gl_FragColor = vec4(texture2D(tNivel, vUv).rgb + t * raio, 1.0);
          }`,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.definirNiveis(this.niveis);
  }

  definirNiveis(n) {
    this.niveis = n;
    for (const a of this.alvos) a.dispose();
    // reduções: [0] = meia resolução (a fonte), [1..n-1] menores; ampliações reaproveitam
    // um segundo jogo de alvos do mesmo tamanho
    this.alvos = Array.from({ length: n }, () => this.novoAlvo());
    this.subida = Array.from({ length: n - 1 }, () => this.novoAlvo());
    if (this.largura) this.setSize(this.largura, this.altura);
  }

  setSize(largura, altura) {
    this.largura = largura;
    this.altura = altura;
    let l = Math.max(1, Math.round(largura / 2)), a = Math.max(1, Math.round(altura / 2));
    this.alvos.forEach((alvo, i) => {
      alvo.setSize(l, a);
      if (i < this.subida.length) this.subida[i].setSize(l, a);
      l = Math.max(1, Math.round(l / 2));
      a = Math.max(1, Math.round(a / 2));
    });
  }

  /** soma dos pesos dos níveis (para a força valer o mesmo com qualquer número de níveis) */
  get ganho() {
    let s = 0;
    for (let i = 0; i < this.niveis; i++) s += this.raio ** i;
    return s;
  }

  /** a textura do brilho (meia resolução) para somar no acabamento */
  get textura() {
    return this.subida.length ? this.subida[0].texture : this.alvos[0].texture;
  }

  render(renderer, texCena, texAr) {
    const f = this.fonte.material.uniforms;
    f.tCena.value = texCena;
    f.tAr.value = texAr;
    f.texel.value.set(1 / this.largura, 1 / this.altura);
    f.limiar.value = this.limiar;
    f.joelho.value = this.joelho;
    f.luar.value = this.luar;
    renderer.setRenderTarget(this.alvos[0]);
    this.fonte.render(renderer);
    const r = this.reduzir.material.uniforms;
    for (let i = 1; i < this.alvos.length; i++) {
      const de = this.alvos[i - 1];
      r.tFonte.value = de.texture;
      r.texel.value.set(1 / de.width, 1 / de.height);
      renderer.setRenderTarget(this.alvos[i]);
      this.reduzir.render(renderer);
    }
    const u = this.ampliar.material.uniforms;
    u.raio.value = this.raio;
    let menor = this.alvos[this.alvos.length - 1];
    for (let i = this.alvos.length - 2; i >= 0; i--) {
      u.tMenor.value = menor.texture;
      u.tNivel.value = this.alvos[i].texture;
      u.texel.value.set(1 / menor.width, 1 / menor.height);
      renderer.setRenderTarget(this.subida[i]);
      this.ampliar.render(renderer);
      menor = this.subida[i];
    }
  }

  dispose() {
    for (const a of [...this.alvos, ...this.subida]) a.dispose();
    for (const q of [this.fonte, this.reduzir, this.ampliar]) {
      q.material.dispose();
      q.dispose();
    }
  }
}
