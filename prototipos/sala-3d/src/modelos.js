// Troca das peças feitas em código por modelos glTF do usuário (CONFIG.modelos).
//
// O modelo entra DENTRO do grupo da peça: a peça perde as malhas desenhadas em código,
// mas mantém o nome, a posição e o que mais estiver preso a ela (no castiçal, o ponto da
// chama). Assim o brilho, o clique e a vela que se leva continuam funcionando.
import * as THREE from 'three';
import { CONFIG } from './config.js';

// Aceita um texto ('modelos/x.glb') ou { arquivo, escala, rotacaoGraus, deslocamento, apoio,
// chama, reflexo, sombraDaVelaAte, distanciaDaVela }.
// - apoio: [x, y, z] do modelo (nas medidas dele) que fica na origem da peça: o centro da base,
//   para um modelo que veio centrado no meio;
// - reflexo: quanto o metal reflete a sala (0 = nada; sem isso, metal longe da luz fica preto);
// - sombraDaVelaAte (castiçal): só o que está abaixo desta altura do modelo faz sombra à luz da
//   própria vela (o prato). A cera e o pavio, colados na chama, tapariam a luz;
// - distanciaDaVela (castiçal): a luz da vela chega ao próprio castiçal como se estivesse pelo
//   menos a tantos metros. A cera fica a 3 cm dela e estouraria em branco.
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
    apoio: d.apoio ?? null,
    chama: d.chama ?? null,
    reflexo: d.reflexo ?? 0,
    sombraDaVelaAte: d.sombraDaVelaAte ?? null,
    distanciaDaVela: d.distanciaDaVela ?? 0,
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
// renderer: para saber em que formato a placa de vídeo recebe as texturas KTX2.
export async function aplicarModelos(pecas, definicoes = CONFIG.modelos, renderer = null) {
  const pedidos = Object.entries(definicoes)
    .map(([chave, bruto]) => [chave, normalizarDefinicao(bruto)])
    .filter(([, def]) => def);
  if (!pedidos.length) return [];
  // o carregador glTF só é baixado quando há algum modelo configurado
  const [{ GLTFLoader }, { KTX2Loader }, { MeshoptDecoder }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/loaders/KTX2Loader.js'),
    import('three/addons/libs/meshopt_decoder.module.js'),
  ]);
  const carregador = new GLTFLoader();
  carregador.setMeshoptDecoder(MeshoptDecoder); // geometria comprimida (os .glb do Tripo)
  let ktx2 = null;
  if (renderer) {
    // texturas KTX2 (ferramentas/converter-modelos.mjs); o transcodificador vem no build
    ktx2 = new KTX2Loader().setTranscoderPath('basis/').detectSupport(renderer);
    carregador.setKTX2Loader(ktx2);
  }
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
      if (def.reflexo && renderer) refletir(gltf.scene, (await import('./livros.js')).ambiente(renderer), def.reflexo);
      trocar(peca, gltf.scene, def, chave);
      trocadas.push(chave);
    })
  );
  ktx2?.dispose(); // os workers do transcodificador não servem mais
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
  if (def.apoio) {
    const p = new THREE.Vector3(...def.apoio).multiply(modelo.scale).applyEuler(modelo.rotation);
    modelo.position.sub(p);
  }
  // todos projetam e recebem sombra; no castiçal, a luz da própria vela só vê o prato
  const aLuzDaVela = chave === 'castical' ? distanciaAte(def.sombraDaVelaAte ?? -Infinity) : null;
  modelo.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      if (aLuzDaVela) o.customDistanceMaterial = aLuzDaVela;
      if (def.distanciaDaVela) afastarLuz(o.material, def.distanciaDaVela);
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

// Material do mapa de sombra das luzes pontuais (a vela é a única da sala) que ignora tudo o
// que está acima de uma altura da malha. O luar, que é um holofote, usa outro material e vê a
// peça inteira.
function distanciaAte(altura) {
  const m = new THREE.MeshDistanceMaterial();
  const limite = Math.max(altura, -1e6).toFixed(5);
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('void main() {', 'varying float vAlturaLocal;\nvoid main() {')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvAlturaLocal = position.y;');
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `varying float vAlturaLocal;\nvoid main() {\n\tif (vAlturaLocal > ${limite}) discard;`);
  };
  return m;
}

function refletir(cena, ambiente, forca) {
  cena.traverse((o) => {
    if (!o.isMesh) return;
    o.material.envMap = ambiente;
    o.material.envMapIntensity = forca;
  });
}

// As luzes pontuais nunca ficam mais perto que "metros" deste material (só na conta da queda).
function afastarLuz(material, metros) {
  const trecho = THREE.ShaderChunk.lights_pars_begin.replaceAll('= length( lVector );', `= max( length( lVector ), ${metros.toFixed(3)} );`);
  material.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <lights_pars_begin>', trecho);
  };
  material.customProgramCacheKey = () => `luz-afastada-${metros}`;
}
