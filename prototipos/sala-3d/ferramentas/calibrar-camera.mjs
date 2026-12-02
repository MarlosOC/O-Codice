// Calibra a câmera pela arte oficial: acha posição, direção e FOV que levam pontos 3D
// conhecidos (cantos da estante) aos pixels medidos em sala-v1.1 (escala 1376 x 768).
// Depois retroprojeta outros pontos medidos em planos conhecidos, para posicionar
// janela, mesa, cadeira e passagem. Uso: node ferramentas/calibrar-camera.mjs
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';

const L = 1376, A = 768;
const E = CONFIG.estante, S = CONFIG.sala;
const zFrenteEstante = S.fundo + 0.02 + E.profundidade + 0.02;
const xe = E.largura / 2;

// [ponto 3D, pixel medido]
const pares = [
  [[-xe, E.altura, zFrenteEstante], [410, 80]],
  [[-xe, 0, zFrenteEstante], [410, 632]],
  [[0, E.altura, zFrenteEstante + 0.02], [745, 78]],
  [[0, 0, zFrenteEstante + 0.02], [745, 640]],
  [[xe, E.altura, zFrenteEstante], [1175, 58]],
  [[xe, 0, zFrenteEstante], [1175, 668]],
];

const FOV = parseFloat(process.argv[2] ?? '50'); // a arte tem perspectiva inconsistente: o FOV é fixado
function montarCamera([x, y, z, guinada, arfagem, fov = FOV]) {
  const c = new THREE.PerspectiveCamera(fov, L / A, 0.05, 50);
  c.position.set(x, y, z);
  c.rotation.order = 'YXZ';
  c.rotation.set(arfagem, guinada, 0);
  c.updateMatrixWorld();
  return c;
}

function projetar(c, p) {
  const v = new THREE.Vector3(...p).project(c);
  return [(v.x + 1) / 2 * L, (1 - v.y) / 2 * A];
}

function erro(params) {
  const c = montarCamera(params);
  let e = 0;
  for (const [p, [u, v]] of pares) {
    const [pu, pv] = projetar(c, p);
    e += (pu - u) ** 2 + (pv - v) ** 2;
  }
  return e;
}

// Nelder–Mead simples
function minimizar(f, x0, passo) {
  let simplex = [x0, ...x0.map((_, i) => x0.map((v, j) => (i === j ? v + passo[j] : v)))];
  for (let it = 0; it < 20000; it++) {
    simplex.sort((a, b) => f(a) - f(b));
    const n = x0.length;
    const centro = x0.map((_, j) => simplex.slice(0, n).reduce((s, p) => s + p[j], 0) / n);
    const pior = simplex[n];
    const ref = centro.map((c, j) => c + (c - pior[j]));
    if (f(ref) < f(simplex[0])) {
      const exp = centro.map((c, j) => c + 2 * (c - pior[j]));
      simplex[n] = f(exp) < f(ref) ? exp : ref;
    } else if (f(ref) < f(simplex[n - 1])) {
      simplex[n] = ref;
    } else {
      const con = centro.map((c, j) => c + 0.5 * (pior[j] - c));
      if (f(con) < f(pior)) simplex[n] = con;
      else simplex = simplex.map((p) => p.map((v, j) => simplex[0][j] + 0.5 * (v - simplex[0][j])));
    }
  }
  simplex.sort((a, b) => f(a) - f(b));
  return simplex[0];
}

const melhor = [...minimizar(erro, [0.3, 1.5, 1.3, 0.1, 0], [0.3, 0.2, 0.3, 0.05, 0.05]), FOV];
const cam = montarCamera(melhor);
console.log('erro RMS (px):', Math.sqrt(erro(melhor) / pares.length).toFixed(2));
console.log('posição:', melhor.slice(0, 3).map((v) => v.toFixed(3)).join(', '));
console.log('guinada/arfagem (graus):', THREE.MathUtils.radToDeg(melhor[3]).toFixed(2), THREE.MathUtils.radToDeg(melhor[4]).toFixed(2));
console.log('fov vertical:', melhor[5].toFixed(2));
const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
const alvo = cam.position.clone().addScaledVector(dir, (cam.position.z - S.fundo) / -dir.z);
console.log('alvo (no plano da parede do fundo):', alvo.toArray().map((v) => v.toFixed(3)).join(', '));
for (const [p, px] of pares) console.log('  ', p.map((v) => v.toFixed(2)).join(','), '→', projetar(cam, p).map((v) => v.toFixed(0)).join(','), 'medido', px.join(','));

// Retroprojeção de um pixel num plano (normal n, ponto q)
function raio(u, v) {
  const ndc = new THREE.Vector3((u / L) * 2 - 1, 1 - (v / A) * 2, 0.5).unproject(cam);
  return ndc.sub(cam.position).normalize();
}
function noPlano(u, v, n, q) {
  const d = raio(u, v);
  const N = new THREE.Vector3(...n), Q = new THREE.Vector3(...q);
  const t = Q.clone().sub(cam.position).dot(N) / d.dot(N);
  return cam.position.clone().addScaledVector(d, t);
}
const fmt = (v) => v.toArray().map((x) => x.toFixed(3)).join(', ');
const xE = -S.largura / 2, xD = S.largura / 2;
const xVidraca = xE - CONFIG.janela.nicho.profundidade;
console.log('\nRetroprojeções:');
console.log('vidraça, esquerda/base (155,385):', fmt(noPlano(155, 385, [1, 0, 0], [xVidraca, 0, 0])));
console.log('vidraça, direita/base (195,385):', fmt(noPlano(195, 385, [1, 0, 0], [xVidraca, 0, 0])));
console.log('vidraça, topo do arco (175,140):', fmt(noPlano(175, 140, [1, 0, 0], [xVidraca, 0, 0])));
console.log('nicho, esq (150,395) na face interna:', fmt(noPlano(150, 395, [1, 0, 0], [xE, 0, 0])));
console.log('nicho, dir (250,395) na face interna:', fmt(noPlano(250, 395, [1, 0, 0], [xE, 0, 0])));
console.log('nicho, topo (200,115) na face interna:', fmt(noPlano(200, 115, [1, 0, 0], [xE, 0, 0])));
const yChama = CONFIG.mesa.altura + 0.058 + 0.12 + 0.026;
console.log('chama (342,492) a y=' + yChama.toFixed(2) + ':', fmt(noPlano(342, 492, [0, 1, 0], [0, yChama, 0])));
console.log('canto da mesa (440,545) a y=mesa:', fmt(noPlano(440, 545, [0, 1, 0], [0, CONFIG.mesa.altura, 0])));
console.log('quina da mesa no fundo, junto à parede (395,535)?:', fmt(noPlano(395, 535, [0, 1, 0], [0, CONFIG.mesa.altura, 0])));
console.log('adaga, ponta no mapa (130,570):', fmt(noPlano(130, 570, [0, 1, 0], [0, CONFIG.mesa.altura, 0])));
console.log('encosto da cadeira, topo dir (630,458) a y=1.18:', fmt(noPlano(630, 458, [0, 1, 0], [0, 1.18, 0])));
console.log('encosto da cadeira, topo esq (520,475) a y=1.18:', fmt(noPlano(520, 475, [0, 1, 0], [0, 1.18, 0])));
console.log('assento, frente esq (345,625) a y=0.48:', fmt(noPlano(345, 625, [0, 1, 0], [0, 0.48, 0])));
console.log('passagem, batente do fundo (1240,400) na parede dir:', fmt(noPlano(1240, 400, [1, 0, 0], [xD, 0, 0])));
console.log('passagem, verga (1300,150) a 0.35m dentro:', fmt(noPlano(1300, 150, [1, 0, 0], [xD + 0.35, 0, 0])));
console.log('passagem, borda direita da imagem (1376,400) na parede dir:', fmt(noPlano(1376, 400, [1, 0, 0], [xD, 0, 0])));
console.log('canto parede dir x fundo (1195,668) no chão:', fmt(noPlano(1195, 668, [0, 1, 0], [0, 0, 0])));
console.log('canto parede esq x fundo (395,640) no chão:', fmt(noPlano(395, 640, [0, 1, 0], [0, 0, 0])));
console.log('tapete, borda de trás (900,665) no chão:', fmt(noPlano(900, 665, [0, 1, 0], [0, 0, 0])));
console.log('tapete, canto esq (560,700) no chão:', fmt(noPlano(560, 700, [0, 1, 0], [0, 0, 0])));
