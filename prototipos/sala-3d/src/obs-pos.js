// Pós-processamento do Observatório: cena com MSAA → volume no ar (feixe de luar e névoa
// baixa, obs-volume.js) → bloom (só o que passa de 1.0 em HDR: chamas, estrelas, ciano) →
// tone mapping ACES + sRGB → vinheta e grão. A Fase 4 acrescenta o resto da magia
// (profundidade de campo, raios da cúpula, correção de cor e os níveis de qualidade).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { CONFIG } from './config.js';
import { VinhetaGrao } from './pos.js';
import { PassoVolumeObservatorio } from './obs-volume.js';

export function criarPosObservatorio(renderer, cena, camera, posicoesTochas) {
  const O = CONFIG.observatorio;
  const P = CONFIG.pos;
  const tam0 = renderer.getDrawingBufferSize(new THREE.Vector2());
  const alvo = new THREE.WebGLRenderTarget(tam0.x, tam0.y, {
    type: THREE.HalfFloatType,
    samples: parseInt(new URLSearchParams(location.search).get('msaa') ?? CONFIG.render.msaa, 10) || 0,
    depthTexture: new THREE.DepthTexture(tam0.x, tam0.y),
  });
  const composer = new EffectComposer(renderer, alvo);
  composer.addPass(new RenderPass(cena, camera));
  const volume = new PassoVolumeObservatorio(camera, posicoesTochas);
  composer.addPass(volume);
  const tam = renderer.getSize(new THREE.Vector2());
  const bloom = new UnrealBloomPass(new THREE.Vector2(tam.x / 2, tam.y / 2), O.bloom.forca, O.bloom.raio, O.bloom.limiar);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const vg = new ShaderPass(VinhetaGrao);
  vg.uniforms.forca.value = P.vinheta.forca;
  vg.uniforms.suavidade.value = P.vinheta.suavidade;
  vg.uniforms.grao.value = P.grao;
  composer.addPass(vg);
  // depuração: ?semvolume, ?sembloom
  const params = new URLSearchParams(location.search);
  if (params.has('semvolume')) volume.enabled = false;
  if (params.has('sembloom')) bloom.enabled = false;
  return {
    composer,
    volume,
    bloom,
    renderizar(t) {
      vg.uniforms.tempo.value = t;
      volume.material.uniforms.tempo.value = t;
      composer.render();
    },
    redimensionar(l, a, pr) {
      composer.setPixelRatio(pr);
      composer.setSize(l, a);
      vg.uniforms.aspecto.value = l / a;
    },
  };
}
