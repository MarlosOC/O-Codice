// Pós-processamento: feixe de luar e névoa da passagem (volume.js), bloom sutil (só o que passa de
// 1.0 em HDR: chama e ciano), tone mapping ACES + sRGB (OutputPass) e, por fim, vinheta e
// grão discreto.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { CONFIG } from './config.js';
import { PassoFeixe } from './volume.js';
import { PassoDesfoque } from './desfoque.js';
import { cronometroDaPagina } from './cronometro-gpu.js';

export const VinhetaGrao = {
  uniforms: {
    tDiffuse: { value: null },
    forca: { value: 0.6 },
    suavidade: { value: 0.6 },
    grao: { value: 0.035 },
    tempo: { value: 0 },
    aspecto: { value: 16 / 9 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float forca; uniform float suavidade;
    uniform float grao; uniform float tempo; uniform float aspecto;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      // distância ao centro: 0 no meio, ~1.3 nos cantos (elipse que segue a tela)
      float d = length((vUv - 0.5) * vec2(1.0, 0.85)) * 2.0;
      float escuro = smoothstep(1.0 - suavidade, 1.35, d);
      c.rgb *= 1.0 - forca * escuro;
      float n = hash(vUv * 1000.0 + fract(tempo * 7.31) * 100.0) - 0.5;
      // grão mais visível nos meios-tons, quase nada nos pretos
      float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb += n * grao * (0.35 + lum);
      gl_FragColor = c;
    }`,
};

export function criarPos(renderer, cena, camera, qualidade) {
  const P = CONFIG.pos;
  const msaaDaUrl = new URLSearchParams(location.search).get('msaa');
  const msaa = (q) => (msaaDaUrl !== null ? parseInt(msaaDaUrl, 10) || 0 : q.msaa);
  // alvos com textura de profundidade: o feixe volumétrico precisa saber onde cada raio
  // da câmera bate
  const tam0 = renderer.getDrawingBufferSize(new THREE.Vector2());
  const alvo = new THREE.WebGLRenderTarget(tam0.x, tam0.y, {
    type: THREE.HalfFloatType,
    // sem isto, a cena sai serrilhada; ?msaa=0 (ou 2, 8) na URL para comparar
    samples: msaa(qualidade.atual),
    depthTexture: new THREE.DepthTexture(tam0.x, tam0.y),
  });
  const composer = new EffectComposer(renderer, alvo);
  composer.addPass(new RenderPass(cena, camera));
  // fundo desfocado durante a leitura (desligado fora dela); antes do bloom, em HDR. O
  // círculo de desfoque sai da profundidade antes do feixe (ver desfoque.js)
  const desfoque = new PassoDesfoque(camera);
  composer.addPass(desfoque.passoCirculo);
  const feixe = new PassoFeixe(camera);
  composer.addPass(feixe);
  composer.addPass(desfoque);
  const tam = renderer.getSize(new THREE.Vector2());
  const bloom = new UnrealBloomPass(new THREE.Vector2(tam.x / 2, tam.y / 2), P.bloom.forca, P.bloom.raio, P.bloom.limiar);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const vg = new ShaderPass(VinhetaGrao);
  vg.uniforms.forca.value = P.vinheta.forca;
  vg.uniforms.suavidade.value = P.vinheta.suavidade;
  vg.uniforms.grao.value = P.grao;
  composer.addPass(vg);
  // nível de qualidade: MSAA (os dois alvos do composer) e resolução e amostras do feixe
  function aplicarQualidade(q) {
    const s = msaa(q);
    for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
      if (rt.samples !== s) {
        rt.samples = s;
        rt.dispose();
      }
    }
    feixe.definirQualidade(q.volume);
  }
  aplicarQualidade(qualidade.atual);
  qualidade.aoMudar(aplicarQualidade);
  cronometroDaPagina(renderer)?.medirComposer(composer, ['bib: cena', 'bib: círculo', 'bib: feixe', 'bib: desfoque', 'bib: bloom', 'bib: saída', 'bib: vinheta e grão']);

  return {
    composer,
    bloom,
    feixe,
    desfoque,
    renderizar(t, forcaNevoa = 1) {
      vg.uniforms.tempo.value = t;
      feixe.material.uniforms.tempo.value = t;
      feixe.material.uniforms.nevoaForca.value = forcaNevoa;
      composer.render();
    },
    redimensionar(l, a, pr) {
      composer.setPixelRatio(pr);
      composer.setSize(l, a);
      vg.uniforms.aspecto.value = l / a;
    },
  };
}
