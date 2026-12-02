// Troca das peças feitas em código por modelos glTF do usuário (CONFIG.modelos).
//
// O modelo entra DENTRO do grupo da peça: a peça perde as malhas desenhadas em código,
// mas mantém o nome, a posição e o que mais estiver preso a ela (no castiçal, o ponto da
// chama). Assim o brilho, o clique e a vela que se leva continuam funcionando.
import * as THREE from 'three';
import { CONFIG } from './config.js';

// Aceita um texto ('modelos/x.glb') ou { arquivo, escala, rotacaoGraus, deslocamento, chama }.
export function normalizarDefinicao(def) {
  if (!def) return null;
  const d = typeof def === 'string' ? { arquivo: def } : { ...def };
  if (!d.arquivo) return null;
  const escala = d.escala ?? 1;
  return {
    arquivo: d.arquivo,
    escala: Array.isArray(escala) ? escala : [escala, escala, escala],
    rotacaoGraus: d.rotacaoGraus ?? [0, 0, 0],
    deslocamento: d.deslocamento ?? [0, 0, 0],
    chama: d.chama ?? null,
  };
}

// ?modelo=bau:modelos/bau.glb&modelo=cadeira:modelos/c.glb -> { bau: '...', cadeira: '...' }
export function modelosDaUrl(busca) {
  const r = {};
  for (const v of new URLSearchParams(busca).getAll('modelo')) {
    const i = v.indexOf(':');
    if (i > 0) r[v.slice(0, i)] = v.slice(i + 1);
  }
  return r;
}

// pecas: { chave: Object3D } (as peças que podem ser trocadas)
// Resolve com a lista das peças trocadas; uma falha deixa a peça de código no lugar.
export async function aplicarModelos(pecas, definicoes = CONFIG.modelos) {
  const pedidos = Object.entries(definicoes)
    .map(([chave, bruto]) => [chave, normalizarDefinicao(bruto)])
    .filter(([, def]) => def);
  if (!pedidos.length) return [];
  // o carregador glTF só é baixado quando há algum modelo configurado
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const carregador = new GLTFLoader();
  const trocadas = [];
  await Promise.all(
    pedidos.map(async ([chave, def]) => {
      const peca = pecas[chave];
      if (!peca) {
        console.warn(`Modelo para "${chave}": não há peça com esse nome.`);
        return;
      }
      let gltf;
      try {
        gltf = await carregador.loadAsync(def.arquivo);
      } catch (e) {
        console.warn(`Modelo "${def.arquivo}" não carregou; fica a peça feita em código.`, e);
        return;
      }
      trocar(peca, gltf.scene, def, chave);
      trocadas.push(chave);
    })
  );
  return trocadas;
}

function trocar(peca, cena, def, chave) {
  // tira as malhas de código (fica o que for marcado para manter, como o ponto da chama)
  for (const filho of [...peca.children]) {
    if (!filho.userData.manter) peca.remove(filho);
  }
  const modelo = new THREE.Group();
  modelo.name = `modelo-${chave}`;
  modelo.add(cena);
  modelo.scale.fromArray(def.escala);
  modelo.rotation.set(...def.rotacaoGraus.map(THREE.MathUtils.degToRad));
  modelo.position.fromArray(def.deslocamento);
  // o castiçal não projeta sombra da própria vela; o resto projeta e recebe
  const projeta = chave !== 'castical';
  modelo.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = projeta;
      o.receiveShadow = true;
    }
  });
  peca.add(modelo);
  if (chave === 'castical' && def.chama) {
    const ponto = peca.children.find((o) => o.userData.pontoChama);
    modelo.updateMatrix();
    // "chama" vem em coordenadas do modelo: passa pela escala, giro e deslocamento dele
    if (ponto) ponto.position.fromArray(def.chama).applyMatrix4(modelo.matrix);
  }
}
