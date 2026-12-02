// Livros da estante, gerados pelos dados: uma InstancedMesh por atlas de lombadas.
// Cada instância recorta a sua célula do atlas por atributos de instância (aLombada para
// a lombada, aCapa para as capas); as páginas usam um material liso. Assim a estante
// inteira custa poucas chamadas de desenho, com qualquer quantidade de volumes.
//
// Estado por volume (para as interações): posição-base (da arrumação), deslocamento
// animado (deslizar para fora, arrastar o grupo) e destaque (brilho dourado na borda,
// pelo atributo de instância aDestaque).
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

// Material que lê a textura num retângulo do atlas dado por um atributo de instância,
// com o brilho de destaque por instância.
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
    s.uniforms.corDestaque = { value: new THREE.Color(CONFIG.interacao.corBrilho) };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 ${atributo};\nattribute float aDestaque;\nvarying float vDestaque;`)
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vec2 recorte = ${atributo}.xy + uv * ${atributo}.zw;
        vMapUv = recorte; vMetalnessMapUv = recorte; vRoughnessMapUv = recorte;
        vDestaque = aDestaque;`
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 corDestaque;\nvarying float vDestaque;')
      // do ambiente, só o reflexo (especular); a luz difusa dele clarearia o couro
      .replace(
        '#include <lights_fragment_maps>',
        ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '')
      )
      // destaque: um véu leve + borda luminosa (fresnel)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float borda = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
        totalEmissiveRadiance += corDestaque * vDestaque * (0.015 + 0.11 * pow(borda, 3.0));`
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
  const porVolume = new Map(); // id do volume -> estado
  const estados = [];

  for (const atlas of atlases) {
    const n = atlas.livros.length;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const aLombada = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    const aCapa = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    const aDestaque = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    aDestaque.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aLombada', aLombada);
    geo.setAttribute('aCapa', aCapa);
    geo.setAttribute('aDestaque', aDestaque);
    const capa = materialRecortado(atlas, 'aCapa', renderer);
    const lombada = materialRecortado(atlas, 'aLombada', renderer);
    // ordem das faces da BoxGeometry: +x, -x, +y, -y, +z (lombada, voltada para a sala), -z
    const malha = new THREE.InstancedMesh(geo, [capa, capa, paginas, paginas, lombada, capa], n);
    malha.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    atlas.livros.forEach((l, i) => {
      aLombada.setXYZW(i, ...atlas.celulas[i]);
      aCapa.setXYZW(i, ...atlas.capas[i]);
      // pequenas irregularidades: nem todo volume está perfeitamente alinhado
      const rnd = aleatorio(i * 7919 + l.volume.numero * 31 + l.volume.era * 1009);
      const e = {
        livro: l,
        malha,
        indice: i,
        base: new THREE.Vector3(),
        giro: (rnd() - 0.5) * 0.02,
        recuoExtra: (rnd() - 0.5) * 0.012,
        escala: new THREE.Vector3(l.tema.espessura, l.tema.altura, l.tema.profundidade),
        desloc: new THREE.Vector3(),
        deslocAlvo: new THREE.Vector3(),
        destaque: 0,
        destaqueAlvo: 0,
        sujo: true,
      };
      porVolume.set(l.volume.id, e);
      estados.push(e);
    });
    malha.castShadow = true;
    malha.receiveShadow = true;
    malha.userData.livros = atlas.livros; // instanceId -> livro
    malhas.push(malha);
    grupo.add(malha);
  }

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const eixoY = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();

  function posicionar(arr) {
    for (const l of arr.livros) {
      const e = porVolume.get(l.volume.id);
      if (!e) continue;
      e.livro = { ...e.livro, ...l, volume: e.livro.volume };
      e.base.set(l.x, l.y, l.z + e.recuoExtra);
      e.sujo = true;
    }
  }
  posicionar(arrumacao);

  function escrever(e) {
    q.setFromAxisAngle(eixoY, e.giro * (1 - Math.min(1, e.desloc.z / 0.05)));
    p.copy(e.base).add(e.desloc);
    e.malha.setMatrixAt(e.indice, m4.compose(p, q, e.escala));
    e.malha.instanceMatrix.needsUpdate = true;
    e.malha.boundingSphere = null; // recalculada sob demanda (raio do mouse, recorte)
    e.malha.geometry.attributes.aDestaque.setX(e.indice, e.destaque);
    e.malha.geometry.attributes.aDestaque.needsUpdate = true;
  }

  return {
    grupo,
    malhas,
    atlases,
    // livro atingido por um raio (intersecção do Raycaster) ou null
    livroDe(hit) {
      if (!hit || !hit.object.isInstancedMesh || hit.instanceId === undefined) return null;
      return hit.object.userData.livros?.[hit.instanceId] ?? null;
    },
    posicionar,
    centroDe(idVolume, alvo = new THREE.Vector3()) {
      const e = porVolume.get(idVolume);
      return e ? alvo.copy(e.base).add(e.desloc) : null;
    },
    // deslocamento animado (metros); imediato = sem animação (arrasto)
    deslocar(idVolume, x, y, z, imediato = false) {
      const e = porVolume.get(idVolume);
      if (!e) return;
      e.deslocAlvo.set(x, y, z);
      if (imediato) e.desloc.copy(e.deslocAlvo);
      e.sujo = true;
    },
    destacar(idVolume, valor) {
      const e = porVolume.get(idVolume);
      if (e) e.destaqueAlvo = valor;
    },
    destacarTodos(valor) {
      for (const e of estados) e.destaqueAlvo = Math.max(e.destaqueFixo || 0, valor);
    },
    fixarDestaque(idVolume, valor) {
      const e = porVolume.get(idVolume);
      if (e) {
        // o destaque final é max(alvo, fixo); ao soltar, o alvo também volta
        e.destaqueFixo = valor;
        e.destaqueAlvo = valor;
      }
    },
    voltarTodos() {
      for (const e of estados) e.deslocAlvo.set(0, 0, 0);
    },
    atualizar(dt) {
      const k = 1 - Math.exp(-10 * dt);
      const kd = 1 - Math.exp(-8 * dt);
      for (const e of estados) {
        let mudou = e.sujo;
        if (e.desloc.distanceToSquared(e.deslocAlvo) > 1e-10) {
          e.desloc.lerp(e.deslocAlvo, k);
          mudou = true;
        }
        const alvo = Math.max(e.destaqueAlvo, e.destaqueFixo || 0);
        if (Math.abs(e.destaque - alvo) > 1e-3) {
          e.destaque += (alvo - e.destaque) * kd;
          mudou = true;
        } else if (e.destaque !== alvo) {
          e.destaque = alvo;
          mudou = true;
        }
        if (mudou) {
          escrever(e);
          e.sujo = false;
        }
      }
    },
  };
}
