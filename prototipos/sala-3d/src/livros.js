// Livros da estante, gerados pelos dados: uma InstancedMesh por atlas de lombadas.
// Cada instância recorta a sua célula do atlas por atributos de instância (aLombada para
// a lombada, aCapa para as capas); as páginas usam um material liso. Assim a estante
// inteira custa poucas chamadas de desenho, com qualquer quantidade de volumes.
import * as THREE from 'three';
import { ShaderChunk } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { criarAtlas } from './lombadas.js';
import { aleatorio } from './texturas.js';
import { CONFIG } from './config.js';

// Reflexo ambiente só para os livros: sem algo para refletir, o dourado (metálico) fica
// escuro. Um ambiente genérico e fraco dá brilho ao ouro sem clarear a sala.
let ambienteLivros = null;
function ambiente(renderer) {
  if (!ambienteLivros) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    ambienteLivros = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  }
  return ambienteLivros;
}

// Material que lê a textura num retângulo do atlas dado por um atributo de instância.
function materialRecortado(atlas, atributo, renderer) {
  const m = new THREE.MeshStandardMaterial({
    map: atlas.cor,
    roughnessMap: atlas.mascara,
    metalnessMap: atlas.mascara,
    roughness: 1,
    metalness: 1,
    envMap: ambiente(renderer),
    envMapIntensity: CONFIG.livros.reflexoAmbiente,
  });
  m.onBeforeCompile = (s) => {
    // do ambiente, só o reflexo (especular); a luz difusa dele clarearia o couro
    s.fragmentShader = s.fragmentShader.replace(
      '#include <lights_fragment_maps>',
      ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '')
    );
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 ${atributo};`)
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vec2 recorte = ${atributo}.xy + uv * ${atributo}.zw;
        vMapUv = recorte; vMetalnessMapUv = recorte; vRoughnessMapUv = recorte;`
      );
  };
  m.customProgramCacheKey = () => `recorte-${atributo}`;
  return m;
}

// arrumacao: { livros: [{ volume, tema, x, y, z }] } (de acervo.arrumar)
export function criarLivros(arrumacao, renderer) {
  const grupo = new THREE.Group();
  grupo.name = 'livros';
  const paginas = new THREE.MeshStandardMaterial({ color: 0xcbb68c, roughness: 0.95 });
  const atlases = criarAtlas(arrumacao.livros);
  const malhas = [];
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const eixoY = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const esc = new THREE.Vector3();

  for (const atlas of atlases) {
    const n = atlas.livros.length;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const aLombada = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    const aCapa = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    geo.setAttribute('aLombada', aLombada);
    geo.setAttribute('aCapa', aCapa);
    const capa = materialRecortado(atlas, 'aCapa', renderer);
    const lombada = materialRecortado(atlas, 'aLombada', renderer);
    // ordem das faces da BoxGeometry: +x, -x, +y, -y, +z (lombada, voltada para a sala), -z
    const malha = new THREE.InstancedMesh(geo, [capa, capa, paginas, paginas, lombada, capa], n);
    atlas.livros.forEach((l, i) => {
      // pequenas irregularidades: nem todo volume está perfeitamente alinhado
      const rnd = aleatorio(i * 7919 + l.volume.numero * 31 + l.volume.era * 1009);
      q.setFromAxisAngle(eixoY, (rnd() - 0.5) * 0.02);
      pos.set(l.x, l.y, l.z + (rnd() - 0.5) * 0.012);
      esc.set(l.tema.espessura, l.tema.altura, l.tema.profundidade);
      malha.setMatrixAt(i, m4.compose(pos, q, esc));
      aLombada.setXYZW(i, ...atlas.celulas[i]);
      aCapa.setXYZW(i, ...atlas.capas[i]);
    });
    malha.castShadow = true;
    malha.receiveShadow = true;
    malha.userData.livros = atlas.livros; // instanceId -> livro (para as interações da Fase 3)
    malha.computeBoundingSphere();
    malhas.push(malha);
    grupo.add(malha);
  }
  return { grupo, malhas, atlases };
}
