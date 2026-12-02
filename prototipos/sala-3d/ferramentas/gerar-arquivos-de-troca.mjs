// Gera os arquivos que conferem os pontos de troca (usados pela cena "trocas" das capturas):
// - tests/modelos/caixa-teste.gltf: caixa vermelha de 0,5 x 0,4 x 0,8 m com a origem no
//   centro da base (a convenção de CONFIG.modelos) -> ?modelo=bau:/tests/modelos/caixa-teste.gltf
// - tests/imagens/tapete-teste.svg e mapa-teste.svg: imagens bem reconhecíveis no lugar
//   das do usuário -> ?imagem=tapete:/tests/imagens/tapete-teste.svg
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const [L, A, P] = [0.5, 0.4, 0.8]; // x, y, z (o baú corre ao longo de z)
const faces = [
  // normal, 4 cantos (sentido anti-horário visto de fora)
  [[1, 0, 0], [[1, 0, 1], [1, 0, -1], [1, 1, -1], [1, 1, 1]]],
  [[-1, 0, 0], [[-1, 0, -1], [-1, 0, 1], [-1, 1, 1], [-1, 1, -1]]],
  [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]],
  [[0, -1, 0], [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1]]],
  [[0, 0, 1], [[-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1]]],
  [[0, 0, -1], [[1, 0, -1], [-1, 0, -1], [-1, 1, -1], [1, 1, -1]]],
];
const pos = [], nor = [], idx = [];
faces.forEach(([n, cantos], f) => {
  for (const [x, y, z] of cantos) {
    pos.push((x * L) / 2, y * A, (z * P) / 2);
    nor.push(...n);
  }
  const b = f * 4;
  idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
});
const fPos = Buffer.from(new Float32Array(pos).buffer);
const fNor = Buffer.from(new Float32Array(nor).buffer);
const fIdx = Buffer.from(new Uint16Array(idx).buffer);
const buf = Buffer.concat([fPos, fNor, fIdx]);
const min = [-L / 2, 0, -P / 2], max = [L / 2, A, P / 2];
const gltf = {
  asset: { version: '2.0', generator: 'sala-3d/gerar-modelo-teste' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, name: 'caixa-teste' }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
  materials: [{ name: 'vermelho', pbrMetallicRoughness: { baseColorFactor: [0.55, 0.06, 0.04, 1], metallicFactor: 0, roughnessFactor: 0.7 } }],
  buffers: [{ byteLength: buf.length, uri: 'data:application/octet-stream;base64,' + buf.toString('base64') }],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: fPos.length, target: 34962 },
    { buffer: 0, byteOffset: fPos.length, byteLength: fNor.length, target: 34962 },
    { buffer: 0, byteOffset: fPos.length + fNor.length, byteLength: fIdx.length, target: 34963 },
  ],
  accessors: [
    { bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min, max },
    { bufferView: 1, componentType: 5126, count: nor.length / 3, type: 'VEC3' },
    { bufferView: 2, componentType: 5123, count: idx.length, type: 'SCALAR' },
  ],
};
const testes = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests');
mkdirSync(join(testes, 'modelos'), { recursive: true });
writeFileSync(join(testes, 'modelos', 'caixa-teste.gltf'), JSON.stringify(gltf));
console.log('tests/modelos/caixa-teste.gltf');

// imagens de teste (SVG: o navegador as carrega como qualquer imagem)
function svg(l, a, fundo, frente, texto) {
  const faixas = Array.from({ length: 6 }, (_, i) => {
    const m = 20 + i * Math.min(l, a) * 0.07;
    return `<rect x="${m}" y="${m}" width="${l - 2 * m}" height="${a - 2 * m}" fill="none" stroke="${frente}" stroke-width="${i % 2 ? 4 : 10}"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${l}" height="${a}" viewBox="0 0 ${l} ${a}">
<rect width="${l}" height="${a}" fill="${fundo}"/>${faixas}
<text x="${l / 2}" y="${a / 2}" font-family="serif" font-size="${Math.min(l, a) * 0.09}" fill="${frente}" text-anchor="middle" dominant-baseline="middle">${texto}</text>
</svg>`;
}
mkdirSync(join(testes, 'imagens'), { recursive: true });
writeFileSync(join(testes, 'imagens', 'tapete-teste.svg'), svg(1024, 728, '#1d3a5c', '#e8c060', 'TAPETE DO USUÁRIO'));
writeFileSync(join(testes, 'imagens', 'mapa-teste.svg'), svg(720, 1000, '#e9dcc0', '#7a1c10', 'MAPA DO USUÁRIO'));
console.log('tests/imagens/tapete-teste.svg, mapa-teste.svg');
