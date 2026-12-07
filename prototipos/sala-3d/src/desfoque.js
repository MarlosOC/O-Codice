// Fundo desfocado enquanto se lê (o livro aberto em foco): profundidade de campo simples.
// 1. círculo de desfoque (0 = nítido, 1 = todo desfocado): cada pixel volta a ser um ponto
//    da cena (pela profundidade) e o desfoque cresce com a distância desse ponto à caixa do
//    livro (em foco: o livro; a mesa em volta desfoca aos poucos; o fundo, todo). Só a
//    profundidade não bastaria: vista de cima, a mesa está à mesma distância que o livro. Fica
//    num alvo próprio, num passe separado (passoCirculo) que vai LOGO DEPOIS do RenderPass:
//    o primeiro passe que escreve no outro alvo do EffectComposer (o feixe) apaga a
//    profundidade;
// 2. a imagem em meia resolução, com o círculo no alfa;
// 3. desfoque gaussiano separável, pesando cada amostra pelo próprio círculo: o que está em
//    foco (o livro) não entra na média e não deixa halo no fundo;
// 4. junção em resolução cheia: nítido onde o círculo é 0, desfocado onde é 1.
// Desligado (enabled = false) quando a força é 0: não custa nada fora da leitura.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class PassoDesfoque extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.enabled = false;
    this.forca = 0;
    // caixa em foco, no sistema de um objeto (o livro): ver definirFoco
    this.paraFoco = new THREE.Matrix4();
    this.caixaMin = new THREE.Vector3(-0.1, -0.1, -0.1);
    this.caixaMax = new THREE.Vector3(0.1, 0.1, 0.1);
    this.margem = 0.004; // m fora da caixa ainda nítidos
    this.transicao = 0.14; // m de nítido a todo desfocado
    this.raio = 7; // px (meia resolução) entre amostras extremas / 6
    const alvo = (filtro, tipo = THREE.HalfFloatType) =>
      new THREE.WebGLRenderTarget(1, 1, { type: tipo, depthBuffer: false, minFilter: filtro, magFilter: filtro });
    this.alvoCirculo = alvo(THREE.LinearFilter, THREE.UnsignedByteType);
    this.alvoA = alvo(THREE.LinearFilter);
    this.alvoB = alvo(THREE.LinearFilter);

    this.circulo = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: {
          tProf: { value: null },
          projInv: { value: new THREE.Matrix4() },
          camMundo: { value: new THREE.Matrix4() },
          paraFoco: { value: new THREE.Matrix4() },
          caixaMin: { value: new THREE.Vector3() },
          caixaMax: { value: new THREE.Vector3() },
          margem: { value: 0 },
          transicao: { value: 0.1 },
          forca: { value: 0 },
        },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D tProf;
          uniform mat4 projInv, camMundo, paraFoco;
          uniform vec3 caixaMin, caixaMax;
          uniform float margem, transicao, forca;
          varying vec2 vUv;
          void main() {
            float d = texture2D(tProf, vUv).x;
            vec4 v = projInv * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
            v /= v.w;
            vec3 l = (paraFoco * camMundo * v).xyz;
            vec3 fora = max(max(caixaMin - l, l - caixaMax), 0.0);
            float c = smoothstep(margem, margem + transicao, length(fora));
            if (d >= 1.0) c = 1.0;
            c *= forca;
            gl_FragColor = vec4(c, c, c, 1.0);
          }`,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.reduzir = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { tCor: { value: null }, tCirculo: { value: this.alvoCirculo.texture } },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D tCor, tCirculo;
          varying vec2 vUv;
          void main() { gl_FragColor = vec4(texture2D(tCor, vUv).rgb, texture2D(tCirculo, vUv).r); }`,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.borrar = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { tEntrada: { value: null }, passo: { value: new THREE.Vector2() } },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D tEntrada; uniform vec2 passo;
          varying vec2 vUv;
          void main() {
            vec4 centro = texture2D(tEntrada, vUv);
            vec3 soma = vec3(0.0);
            float peso = 0.0;
            for (int i = -6; i <= 6; i++) {
              vec4 a = texture2D(tEntrada, vUv + passo * float(i));
              float w = exp(-float(i * i) / 18.0) * (a.a + 0.002);
              soma += a.rgb * w;
              peso += w;
            }
            gl_FragColor = vec4(soma / max(peso, 1e-5), centro.a);
          }`,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.juntar = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { tCor: { value: null }, tBorrado: { value: this.alvoA.texture }, tCirculo: { value: this.alvoCirculo.texture } },
        vertexShader: VERT,
        fragmentShader: /* glsl */ `
          uniform sampler2D tCor, tBorrado, tCirculo;
          varying vec2 vUv;
          void main() {
            vec4 nitido = texture2D(tCor, vUv);
            float c = texture2D(tCirculo, vUv).r;
            vec3 borrado = texture2D(tBorrado, vUv).rgb;
            gl_FragColor = vec4(mix(nitido.rgb, borrado, smoothstep(0.0, 0.6, c)), nitido.a);
          }`,
        depthTest: false,
        depthWrite: false,
      })
    );
  }

  // passe que só calcula o círculo (vai antes do feixe; não mexe na imagem)
  get passoCirculo() {
    if (!this._passoCirculo) {
      const dono = this;
      const p = new Pass();
      p.needsSwap = false;
      p.render = (renderer, escrita, leitura) => {
        if (!dono.enabled) return;
        const c = dono.circulo.material.uniforms;
        // a profundidade do alvo em que o RenderPass acabou de desenhar: o EffectComposer
        // alterna os dois alvos de um quadro para o outro (conforme o número de passes que
        // trocam), e só o atual tem a profundidade desta cena
        c.tProf.value = leitura.depthTexture;
        c.projInv.value.copy(dono.camera.projectionMatrixInverse);
        c.camMundo.value.copy(dono.camera.matrixWorld);
        c.paraFoco.value.copy(dono.paraFoco);
        c.caixaMin.value.copy(dono.caixaMin);
        c.caixaMax.value.copy(dono.caixaMax);
        c.margem.value = dono.margem;
        c.transicao.value = dono.transicao;
        c.forca.value = dono.forca;
        renderer.setRenderTarget(dono.alvoCirculo);
        dono.circulo.render(renderer);
      };
      this._passoCirculo = p;
    }
    return this._passoCirculo;
  }

  // em foco: a caixa [min, max] no sistema do objeto (o livro aberto, ou o que é levado)
  definirFoco(objeto, min, max) {
    objeto.updateMatrixWorld();
    this.paraFoco.copy(objeto.matrixWorld).invert();
    this.caixaMin.copy(min);
    this.caixaMax.copy(max);
  }

  setSize(l, a) {
    this.alvoCirculo.setSize(l, a);
    const ml = Math.max(1, Math.round(l / 2)), ma = Math.max(1, Math.round(a / 2));
    this.alvoA.setSize(ml, ma);
    this.alvoB.setSize(ml, ma);
    this.meia = [ml, ma];
  }

  render(renderer, writeBuffer, readBuffer) {
    // (o círculo já foi calculado pelo passoCirculo, antes do feixe)
    this.reduzir.material.uniforms.tCor.value = readBuffer.texture;
    renderer.setRenderTarget(this.alvoA);
    this.reduzir.render(renderer);

    const b = this.borrar.material.uniforms;
    const [ml, ma] = this.meia;
    for (let k = 0; k < 2; k++) {
      const r = this.raio / 6 * (k ? 0.6 : 1);
      b.tEntrada.value = this.alvoA.texture;
      b.passo.value.set(r / ml, 0);
      renderer.setRenderTarget(this.alvoB);
      this.borrar.render(renderer);
      b.tEntrada.value = this.alvoB.texture;
      b.passo.value.set(0, r / ma);
      renderer.setRenderTarget(this.alvoA);
      this.borrar.render(renderer);
    }

    this.juntar.material.uniforms.tCor.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.juntar.render(renderer);
  }

  dispose() {
    for (const a of [this.alvoCirculo, this.alvoA, this.alvoB]) a.dispose();
    for (const q of [this.circulo, this.reduzir, this.borrar, this.juntar]) {
      q.material.dispose();
      q.dispose();
    }
  }
}
