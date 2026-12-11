// Pós-processamento do Observatório ("deixar mágico"), em ordem:
//   cena (HDR, MSAA; no alfa, a máscara do brilho)
//   → ar: feixe de luar, névoa baixa e névoa leve da sala (obs-volume.js, meia resolução)
//   → foco: profundidade de campo na estrela escolhida (obs-foco.js)
//   → brilho: bloom seletivo nas estrelas, nos raios e no luar (obs-brilho.js)
//   → raios de luz saindo da abertura da cúpula (obs-raios.js)
//   → acabamento: soma tudo, exposição + ACES, correção de cor (sombras frias e azuladas,
//     tochas quentes), vinheta e grão, sRGB.
// Os passes são chamados um a um (sem o EffectComposer): a profundidade da cena fica intacta
// até o acabamento, e cada passe pode ser medido (?gpu). O nível de qualidade (qualidade.js)
// troca MSAA, resolução e amostras do ar, níveis do brilho, amostras do foco e dos raios.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CONFIG } from './config.js';
import { PassoVolumeObservatorio } from './obs-volume.js';
import { BrilhoSeletivo } from './obs-brilho.js';
import { FocoNaEstrela, GLSL_CIRCULO, GLSL_DISTANCIA, uniformesCirculo } from './obs-foco.js';
import { RaiosDaCupula } from './obs-raios.js';
import { uniformesLuar } from './obs-forma.js';
import { cronometroDaPagina } from './cronometro-gpu.js';

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

function materialAcabamento() {
  const C = CONFIG.observatorio.pos.cor;
  return new THREE.ShaderMaterial({
    uniforms: {
      tCor: { value: null },
      tDesfocado: { value: null },
      tProf: { value: null },
      tConst: { value: null },
      projInv: { value: new THREE.Matrix4() },
      usarFoco: { value: 0 },
      ...uniformesCirculo(),
      tBrilho: { value: null },
      forcaBrilho: { value: 0 },
      tRaios: { value: null },
      forcaRaios: { value: 0 },
      toneMappingExposure: { value: 1 },
      corSombras: { value: new THREE.Vector3(...C.sombras) },
      forcaSombras: { value: C.forcaSombras },
      limiteSombras: { value: C.limiteSombras },
      corQuente: { value: new THREE.Vector3(...C.quente) },
      forcaQuente: { value: C.forcaQuente },
      saturacao: { value: C.saturacao },
      vinheta: { value: 0.6 },
      suavidade: { value: 0.6 },
      grao: { value: 0.035 },
      tempo: { value: 0 },
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      #include <tonemapping_pars_fragment>
      uniform sampler2D tCor; uniform sampler2D tDesfocado; uniform sampler2D tProf; uniform sampler2D tConst; uniform mat4 projInv;
      uniform float usarFoco;
      uniform sampler2D tBrilho; uniform float forcaBrilho;
      uniform sampler2D tRaios; uniform float forcaRaios;
      uniform vec3 corSombras; uniform float forcaSombras; uniform float limiteSombras;
      uniform vec3 corQuente; uniform float forcaQuente; uniform float saturacao;
      uniform float vinheta; uniform float suavidade; uniform float grao; uniform float tempo;
      varying vec2 vUv;
      ${GLSL_DISTANCIA}
      ${GLSL_CIRCULO}
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec3 c = texture2D(tCor, vUv).rgb;
        if (usarFoco > 0.5) {
          // nítido onde o círculo é pequeno; a imagem desfocada (meia resolução) onde é grande
          float r = circuloDeDesfoque(distanciaDe(tProf, tConst, vUv, projInv));
          c = mix(c, texture2D(tDesfocado, vUv).rgb, smoothstep(0.4, 1.6, r));
        }
        c += texture2D(tBrilho, vUv).rgb * forcaBrilho;
        c += texture2D(tRaios, vUv).rgb * forcaRaios;
        // exposição + ACES (como o OutputPass), ainda linear
        c = ACESFilmicToneMapping(c);
        // correção de cor: sombras frias e azuladas; o que é quente (tochas) mais quente
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float sombra = 1.0 - smoothstep(0.0, limiteSombras, lum);
        c = mix(c, c * corSombras + corSombras * 0.004, sombra * forcaSombras);
        float calor = clamp((c.r - c.b) / max(c.r, 1e-3), 0.0, 1.0) * smoothstep(0.02, 0.25, lum);
        c = mix(c, c * corQuente, calor * forcaQuente);
        c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, saturacao), 0.0);
        // vinheta e grão em sRGB (os mesmos da biblioteca, pos.js)
        vec4 s = sRGBTransferOETF(vec4(c, 1.0));
        float d = length((vUv - 0.5) * vec2(1.0, 0.85)) * 2.0;
        s.rgb *= 1.0 - vinheta * smoothstep(1.0 - suavidade, 1.35, d);
        float n = hash(vUv * 1000.0 + fract(tempo * 7.31) * 100.0) - 0.5;
        float l = dot(s.rgb, vec3(0.299, 0.587, 0.114));
        s.rgb += n * grao * (0.35 + l);
        gl_FragColor = vec4(s.rgb, 1.0);
      }`,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}

export function criarPosObservatorio(renderer, cena, camera, posicoesTochas, qualidade) {
  const O = CONFIG.observatorio;
  const PO = O.pos;
  const P = CONFIG.pos;
  const params = new URLSearchParams(location.search);
  const msaaDaUrl = params.get('msaa');
  const msaa = (q) => (msaaDaUrl !== null ? parseInt(msaaDaUrl, 10) || 0 : q.msaa);
  let q = qualidade.atual;

  const cenaAlvo = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: msaa(q),
    depthTexture: new THREE.DepthTexture(1, 1),
  });
  const comAr = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const volume = new PassoVolumeObservatorio(camera, posicoesTochas);
  const foco = new FocoNaEstrela(PO.foco);
  const brilho = new BrilhoSeletivo(PO.brilho);
  const raios = new RaiosDaCupula(PO.raios);
  const dirLuar = new THREE.Vector3(...uniformesLuar(O).uLuarDir);
  const acabamento = new FullScreenQuad(materialAcabamento());
  const A = acabamento.material.uniforms;
  A.vinheta.value = P.vinheta.forca;
  A.suavidade.value = P.vinheta.suavidade;
  A.grao.value = P.grao;
  A.tBrilho.value = brilho.textura;
  A.tRaios.value = raios.textura;

  // depuração: ?semvolume, ?semleve (só a névoa leve), ?sembloom, ?semfoco, ?semraios, ?semcor
  const sem = (n) => params.has(`sem${n}`);
  if (sem('cor')) {
    A.forcaSombras.value = 0;
    A.forcaQuente.value = 0;
    A.saturacao.value = 1;
  }
  if (sem('volume')) {
    const u = volume.material.uniforms;
    u.feixeIntensidade.value = 0;
    u.nevoaDensidade.value = 0;
    u.nevoaLeve.value = 0;
  }
  if (sem('leve')) volume.material.uniforms.nevoaLeve.value = 0;
  const crono = cronometroDaPagina(renderer);
  const medir = (nome, fn) => (crono ? crono.medir(nome, fn) : fn());

  // estado do foco: a força segue a estrela escolhida (entra e sai suave); a faixa nítida vai
  // da escolhida às vizinhas
  let focoAlvo = null;
  let forcaFoco = 0;
  let constelacao = null;
  const focoPos = new THREE.Vector3();
  const frente = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  function faixaDoFoco() {
    camera.getWorldDirection(frente);
    const prof = (p) => tmp.copy(p).sub(camera.position).dot(frente);
    const lista = [prof(focoAlvo)];
    const i = constelacao?.escolhida ?? -1;
    if (i >= 0) for (const j of constelacao.vizinhasDe(i)) lista.push(prof(constelacao.posicaoDe(j, tmp)));
    foco.definirFaixa(lista);
  }
  const malhas = () => (constelacao ? ['estrelas', 'fios'].map((n) => constelacao.grupo.getObjectByName(n)).filter(Boolean) : []);

  function aplicarQualidade(nova) {
    q = nova;
    const s = msaa(q);
    if (cenaAlvo.samples !== s) {
      cenaAlvo.samples = s;
      cenaAlvo.dispose(); // recriado no próximo uso, com as amostras novas
    }
    volume.definirQualidade(q.volume);
    if (brilho.niveis !== q.brilho) {
      brilho.definirNiveis(q.brilho);
      A.tBrilho.value = brilho.textura;
    }
    foco.passo = q.foco ?? 0;
    raios.amostras = q.raios;
  }
  aplicarQualidade(q);
  qualidade.aoMudar(aplicarQualidade);

  return {
    volume,
    brilho,
    foco,
    raios,
    cenaAlvo,
    /** a estrela escolhida (posição no mundo) ou null, e a constelação (para as vizinhas) */
    definirFoco(p, c = null) {
      focoAlvo = p ? focoPos.copy(p) : null;
      constelacao = c;
    },
    renderizar(t, dt = 1 / 60) {
      crono?.novoQuadro();
      // ---- cena
      medir('obs: cena', () => {
        renderer.setRenderTarget(cenaAlvo);
        renderer.render(cena, camera);
      });
      // ---- ar
      volume.material.uniforms.tempo.value = t;
      forcaFoco += ((focoAlvo ? 1 : 0) - forcaFoco) * Math.min(1, dt * PO.foco.transicao);
      if (!focoAlvo && forcaFoco < 0.002) forcaFoco = 0;
      volume.definirFoco(focoAlvo, forcaFoco);
      medir('obs: ar', () => volume.render(renderer, comAr, cenaAlvo));
      // ---- foco
      foco.forca = sem('foco') ? 0 : forcaFoco;
      if (focoAlvo) faixaDoFoco();
      const comFoco = foco.ativo;
      if (comFoco) medir('obs: foco', () => foco.render(renderer, comAr.texture, cenaAlvo.depthTexture, camera, malhas()));
      // ---- brilho
      const comBrilho = !sem('bloom');
      if (comBrilho) medir('obs: brilho', () => brilho.render(renderer, cenaAlvo.texture, volume.alvo.texture));
      // ---- raios
      raios.atualizar(camera, dirLuar);
      const comRaios = raios.ativo && !sem('raios');
      if (comRaios) medir('obs: raios', () => raios.render(renderer, cenaAlvo.texture, cenaAlvo.depthTexture, camera));
      // ---- acabamento
      A.tCor.value = comAr.texture;
      A.tDesfocado.value = foco.textura;
      A.tProf.value = cenaAlvo.depthTexture;
      A.tConst.value = foco.constelacao.textura;
      A.projInv.value.copy(camera.projectionMatrixInverse);
      A.usarFoco.value = comFoco ? 1 : 0;
      foco.aplicarCirculo(A);
      // a junção usa o raio da meia resolução (só decide onde misturar nítido e desfocado)
      A.forcaBrilho.value = comBrilho ? PO.brilho.forca / brilho.ganho : 0;
      A.forcaRaios.value = comRaios ? raios.forca * raios.fator : 0;
      A.toneMappingExposure.value = renderer.toneMappingExposure;
      A.tempo.value = t;
      medir('obs: acabamento', () => {
        renderer.setRenderTarget(null);
        acabamento.render(renderer);
      });
    },
    redimensionar(l, a, pr) {
      const L = Math.max(1, Math.round(l * pr)), H = Math.max(1, Math.round(a * pr));
      cenaAlvo.setSize(L, H);
      comAr.setSize(L, H);
      volume.setSize(L, H);
      foco.setSize(L, H);
      brilho.setSize(L, H);
      raios.setSize(L, H);
    },
  };
}
