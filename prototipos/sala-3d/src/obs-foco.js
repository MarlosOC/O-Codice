// Profundidade de campo do Observatório: com uma estrela escolhida, ela e as vizinhas ficam
// nítidas e o resto (a sala ao fundo, as estrelas muito à frente) se desfaz em discos de luz.
// A faixa nítida vai da vizinha mais perto à mais longe (profundidade de vista, m).
// 0. as estrelas e os fios não escrevem profundidade (são luz somada): um passe à parte grava
//    a distância deles (1/d, mistura MAX) em meia resolução (DistanciaDaConstelacao); vale a
//    menor entre essa e a da cena;
// 1. meia resolução: a imagem (já com o ar) e, no alfa, a profundidade de cada pixel;
// 2. espiral de ângulo áureo (a "bokeh em um passe" de Dennis Gustafsson): cada amostra entra
//    na média se o círculo de desfoque DELA alcança o centro; o que está atrás não vaza por
//    cima do que está à frente e em foco;
// 3. a junção com a imagem nítida fica no acabamento (obs-pos.js), pelo círculo em resolução
//    cheia (circuloDeDesfoque, a mesma conta em GLSL).
// Desligada (sem custo) quando a força é 0: sem estrela escolhida ou na qualidade baixa.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/**
 * Raio do círculo de desfoque (px da meia resolução) de um ponto a `d` m da câmera
 * (profundidade de vista), com a faixa nítida [perto, longe].
 */
export function circuloDeDesfoque(d, { perto, longe, abertura, raioMax }) {
  const fora = Math.max(0, perto - d, d - longe);
  return Math.min(raioMax, (abertura * fora) / Math.max(d, 0.05));
}

/** a faixa nítida: da mais perto à mais longe das profundidades dadas, com margem */
export function faixaNitida(profundidades, margem, minimo = 0.3) {
  let perto = Infinity, longe = -Infinity;
  for (const d of profundidades) {
    perto = Math.min(perto, d);
    longe = Math.max(longe, d);
  }
  if (!Number.isFinite(perto)) return { perto: minimo, longe: minimo };
  return { perto: Math.max(minimo, perto - margem), longe: Math.max(minimo, longe + margem) };
}

export const GLSL_CIRCULO = /* glsl */ `
  uniform float focoPerto; uniform float focoLonge; uniform float focoAbertura; uniform float focoRaioMax;
  float circuloDeDesfoque(float d) {
    float fora = max(0.0, max(focoPerto - d, d - focoLonge));
    return min(focoRaioMax, focoAbertura * fora / max(d, 0.05));
  }`;

// profundidade de vista do pixel: a menor entre a cena e a constelação (1/d em tConst)
export const GLSL_DISTANCIA = /* glsl */ `
  float distanciaDe(sampler2D prof, sampler2D tConst, vec2 uv, mat4 projInv) {
    float z = texture2D(prof, uv).r;
    vec4 v = projInv * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
    float d = -v.z / v.w;
    float c = texture2D(tConst, uv).r;
    return c > 0.0 ? min(d, 1.0 / c) : d;
  }`;

export function uniformesCirculo() {
  return { focoPerto: { value: 2 }, focoLonge: { value: 3 }, focoAbertura: { value: 6 }, focoRaioMax: { value: 14 } };
}

// Distância das estrelas e dos fios (que não escrevem profundidade): cópias das malhas, com o
// mesmo vertex shader e os mesmos uniformes, que gravam 1/d onde a luz delas passa de um
// mínimo. Sem teste de profundidade: a junção fica com a menor entre esta e a da cena (uma
// estrela atrás de um anel fica com a do anel).
export class DistanciaDaConstelacao {
  constructor() {
    this.alvo = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.cena = new THREE.Scene();
    this.cena.matrixWorldAutoUpdate = false;
    this.materiais = new WeakMap();
    this.espelhos = new Map(); // malha original -> cópia
    this.corAntes = new THREE.Color();
  }

  materialDe(orig) {
    let m = this.materiais.get(orig);
    if (m) return m;
    orig.uniforms.uCamPerto ??= { value: 0.05 };
    orig.uniforms.uCamLonge ??= { value: 400 };
    m = orig.clone();
    m.uniforms = orig.uniforms; // os mesmos uniformes (tempo, visibilidade, escolha...)
    m.blending = THREE.CustomBlending;
    m.blendEquation = THREE.MaxEquation;
    m.blendEquationAlpha = THREE.MaxEquation;
    m.depthTest = false;
    m.depthWrite = false;
    m.transparent = true;
    m.onBeforeCompile = (s) => {
      s.fragmentShader = 'uniform float uCamPerto; uniform float uCamLonge;\n' + s.fragmentShader;
      const fim = s.fragmentShader.lastIndexOf('}');
      s.fragmentShader =
        s.fragmentShader.slice(0, fim) +
        `  {
    float l_ = max(max(gl_FragColor.r, gl_FragColor.g), gl_FragColor.b);
    if (l_ < 0.06) discard;
    float vz_ = (uCamPerto * uCamLonge) / ((uCamLonge - uCamPerto) * gl_FragCoord.z - uCamLonge);
    gl_FragColor = vec4(1.0 / max(-vz_, 0.01));
  }
` +
        s.fragmentShader.slice(fim);
    };
    m.customProgramCacheKey = () => 'distancia-constelacao';
    this.materiais.set(orig, m);
    return m;
  }

  setSize(largura, altura) {
    this.alvo.setSize(Math.max(1, Math.round(largura / 2)), Math.max(1, Math.round(altura / 2)));
  }

  render(renderer, malhas, camera) {
    for (const [orig, e] of this.espelhos) {
      if (!malhas.includes(orig)) {
        this.cena.remove(e);
        this.espelhos.delete(orig);
      }
    }
    for (const orig of malhas) {
      let e = this.espelhos.get(orig);
      if (!e) {
        e = new THREE.Mesh(orig.geometry, this.materialDe(orig.material));
        e.matrixAutoUpdate = false;
        e.frustumCulled = false;
        this.cena.add(e);
        this.espelhos.set(orig, e);
      }
      e.geometry = orig.geometry; // a dos fios cresce (é trocada) quando chegam laços novos
      e.matrixWorld.copy(orig.matrixWorld);
      e.visible = orig.visible && orig.parent?.visible !== false;
      orig.material.uniforms.uCamPerto.value = camera.near;
      orig.material.uniforms.uCamLonge.value = camera.far;
    }
    renderer.getClearColor(this.corAntes);
    const alfaAntes = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.alvo);
    renderer.render(this.cena, camera);
    renderer.setClearColor(this.corAntes, alfaAntes);
  }

  get textura() {
    return this.alvo.texture;
  }

  dispose() {
    this.alvo.dispose();
  }
}

export class FocoNaEstrela {
  constructor({ margem = 0.4, abertura = 6, raioMax = 14 } = {}) {
    this.forca = 0;
    this.passo = 0.55; // do espiral: menor = mais amostras (qualidade)
    this.margem = margem;
    this.abertura = abertura;
    this.raioMax = raioMax;
    this.perto = 2;
    this.longe = 3;
    this.constelacao = new DistanciaDaConstelacao();
    const alvo = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.meia = alvo();
    this.saida = alvo();
    this.reduzir = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { tCor: { value: null }, tProf: { value: null }, tConst: { value: null }, projInv: { value: new THREE.Matrix4() } },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D tCor; uniform sampler2D tProf; uniform sampler2D tConst; uniform mat4 projInv;
          varying vec2 vUv;
          ${GLSL_DISTANCIA}
          void main() { gl_FragColor = vec4(texture2D(tCor, vUv).rgb, distanciaDe(tProf, tConst, vUv, projInv)); }`,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.espiral = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { tMeia: { value: null }, texel: { value: new THREE.Vector2() }, passo: { value: this.passo }, ...uniformesCirculo() },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D tMeia; uniform vec2 texel; uniform float passo;
          varying vec2 vUv;
          ${GLSL_CIRCULO}
          const float AUREO = 2.39996323;
          void main() {
            vec4 centro = texture2D(tMeia, vUv);
            float cc = circuloDeDesfoque(centro.a);
            vec3 cor = centro.rgb;
            float total = 1.0;
            float r = passo;
            float ang = 0.0;
            for (int i = 0; i < 400; i++) {
              if (r >= focoRaioMax) break;
              vec4 s = texture2D(tMeia, vUv + vec2(cos(ang), sin(ang)) * texel * r);
              float cs = circuloDeDesfoque(s.a);
              // o que está atrás do centro não cobre mais do que o desfoque do próprio centro
              if (s.a > centro.a) cs = min(cs, cc * 2.0);
              float m = smoothstep(r - 0.5, r + 0.5, cs);
              cor += mix(cor / total, s.rgb, m);
              total += 1.0;
              r += passo / r;
              ang += AUREO;
            }
            gl_FragColor = vec4(cor / total, 1.0);
          }`,
        depthTest: false,
        depthWrite: false,
      })
    );
  }

  get ativo() {
    return this.forca > 0.001 && this.passo > 0;
  }

  /** uniformes do círculo (a força entra pela abertura) */
  aplicarCirculo(u) {
    u.focoPerto.value = this.perto;
    u.focoLonge.value = this.longe;
    u.focoAbertura.value = this.abertura * this.forca;
    u.focoRaioMax.value = this.raioMax;
  }

  setSize(largura, altura) {
    const l = Math.max(1, Math.round(largura / 2)), a = Math.max(1, Math.round(altura / 2));
    this.meia.setSize(l, a);
    this.saida.setSize(l, a);
    this.constelacao.setSize(largura, altura);
  }

  /** a faixa nítida: as profundidades (m, de vista) da escolhida e das vizinhas */
  definirFaixa(profundidades) {
    Object.assign(this, faixaNitida(profundidades, this.margem));
  }

  render(renderer, texCor, texProf, camera, malhasDaConstelacao = []) {
    this.constelacao.render(renderer, malhasDaConstelacao, camera);
    const r = this.reduzir.material.uniforms;
    r.tCor.value = texCor;
    r.tProf.value = texProf;
    r.tConst.value = this.constelacao.textura;
    r.projInv.value.copy(camera.projectionMatrixInverse);
    renderer.setRenderTarget(this.meia);
    this.reduzir.render(renderer);
    const u = this.espiral.material.uniforms;
    u.tMeia.value = this.meia.texture;
    u.texel.value.set(1 / this.meia.width, 1 / this.meia.height);
    u.passo.value = this.passo;
    this.aplicarCirculo(u);
    renderer.setRenderTarget(this.saida);
    this.espiral.render(renderer);
  }

  get textura() {
    return this.saida.texture;
  }

  dispose() {
    this.meia.dispose();
    this.saida.dispose();
    this.constelacao.dispose();
    for (const q of [this.reduzir, this.espiral]) {
      q.material.dispose();
      q.dispose();
    }
  }
}
