// Mesa sob a janela e o que está nela: mapa, tokens, adaga cravada, castiçal de mão,
// livro do Acervo e um pergaminho enrolado. Também a cadeira (na frente da mesa) e o
// baú (embaixo dela). Peças simples, feitas em código; cada uma pode ser trocada por um
// modelo glTF do usuário (CONFIG.modelos, aplicado por modelos.js).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { materiais } from './materiais.js';
import { caixa } from './geometria.js';
import { paraLocalDoMapa, alturaDoMapa, dentroDoMapa } from './apoios.js';

const sombra = (m) => {
  m.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return m;
};

function malha(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

export function criarMesa() {
  const M = CONFIG.mesa;
  const O = M.objetos;
  const mat = materiais();
  const grupo = new THREE.Group();
  grupo.name = 'mesa';
  const [cx, cz] = M.centro;
  const yTampo = M.altura;

  // ----- mesa rústica: tampo de três pranchas, pernas grossas, travessas
  const mesa = new THREE.Group();
  mesa.name = 'mesa-movel';
  const nPranchas = 3;
  const lp = M.largura / nPranchas;
  for (let i = 0; i < nPranchas; i++) {
    const p = malha(caixa(lp - 0.006, M.tampo, M.comprimento + (i % 2 ? 0.03 : 0)), mat.madeiraMesa,
      -M.largura / 2 + lp * (i + 0.5), yTampo - M.tampo / 2 + (i === 1 ? 0.002 : 0), 0);
    mesa.add(p);
  }
  const hPerna = yTampo - M.tampo;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    mesa.add(malha(caixa(0.1, hPerna, 0.1), mat.madeiraMesa, sx * (M.largura / 2 - 0.1), hPerna / 2, sz * (M.comprimento / 2 - 0.16)));
  }
  for (const sx of [-1, 1]) {
    mesa.add(malha(caixa(0.06, 0.12, M.comprimento - 0.3), mat.madeiraMesa, sx * (M.largura / 2 - 0.1), hPerna - 0.08, 0));
    mesa.add(malha(caixa(0.06, 0.07, M.comprimento - 0.3), mat.madeiraMesa, sx * (M.largura / 2 - 0.1), 0.16, 0));
  }
  mesa.position.set(cx, 0, cz);
  grupo.add(sombra(mesa));

  const topo = (dx, dz) => new THREE.Vector3(cx + dx, yTampo, cz + dz);

  // ----- mapa em pergaminho (bordas levemente erguidas). O castiçal e o rolo, pesados,
  // prendem o papel rente à mesa embaixo deles; o que fica sobre o mapa se apoia na
  // superfície do papel (apoios.js), em vez de atravessá-la.
  const giroMapa = 0.06;
  const ML = M.mapa.largura, MC = M.mapa.comprimento;
  const noMapa = (dx, dz) => paraLocalDoMapa(dx - O.mapa[0], dz - O.mapa[1], giroMapa);
  const eixoRolo = [Math.sin(0.25), -Math.cos(0.25)]; // direção do rolo deitado (dx, dz)
  const pesos = [
    { centro: O.castical, raio: 0.085 },
    ...[-0.15, 0, 0.15].map((t) => ({ centro: [O.rolo[0] + eixoRolo[0] * t, O.rolo[1] + eixoRolo[1] * t], raio: 0.035 })),
  ].map(({ centro, raio }) => {
    const [x, y] = noMapa(...centro);
    return { x, y, raio };
  });
  // altura do apoio (acima do tampo) num ponto do tampo: o papel, se estiver sobre o mapa
  const apoio = (dx, dz) => {
    const [lx, ly] = noMapa(dx, dz);
    return dentroDoMapa(lx, ly, ML, MC) ? alturaDoMapa(lx, ly, ML, MC, pesos) : 0;
  };
  const geoMapa = new THREE.PlaneGeometry(ML, MC, 36, 48);
  const pos = geoMapa.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, alturaDoMapa(pos.getX(i), pos.getY(i), ML, MC, pesos));
  geoMapa.computeVertexNormals();
  const mapa = new THREE.Mesh(geoMapa, mat.mapa);
  mapa.name = 'mapa';
  mapa.rotation.set(-Math.PI / 2, 0, giroMapa);
  mapa.position.copy(topo(...O.mapa));
  mapa.receiveShadow = true;
  grupo.add(mapa);

  // ----- pergaminho enrolado, atrás do mapa
  const rolo = new THREE.Group();
  rolo.name = 'rolo';
  const matRolo = new THREE.MeshStandardMaterial({ color: 0xc8b088, roughness: 0.9 });
  rolo.add(malha(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 16), matRolo));
  rolo.add(malha(new THREE.CylinderGeometry(0.018, 0.018, 0.36, 12), new THREE.MeshStandardMaterial({ color: 0xb09a70, roughness: 0.9 })));
  rolo.rotation.set(Math.PI / 2, 0, 0.25);
  rolo.position.copy(topo(...O.rolo)).add(new THREE.Vector3(0, apoio(...O.rolo) + 0.03, 0));
  grupo.add(sombra(rolo));

  // ----- tokens: peões de madeira escura e blocos pequenos
  const matToken = new THREE.MeshStandardMaterial({ color: 0x241a14, roughness: 0.55 });
  O.tokens.forEach(([dx, dz], i) => {
    const t = new THREE.Group();
    if (i % 2 === 0) {
      t.add(malha(new THREE.CylinderGeometry(0.014, 0.017, 0.01, 14), matToken, 0, 0.005, 0));
      t.add(malha(new THREE.CylinderGeometry(0.008, 0.011, 0.04, 12), matToken, 0, 0.03, 0));
      t.add(malha(new THREE.SphereGeometry(0.01, 12, 8), matToken, 0, 0.055, 0));
    } else {
      const b = malha(new THREE.BoxGeometry(0.022, 0.016, 0.022), matToken, 0, 0.008, 0);
      b.rotation.y = i;
      t.add(b);
    }
    t.position.copy(topo(dx, dz)).add(new THREE.Vector3(0, apoio(dx, dz), 0));
    grupo.add(sombra(t));
  });

  // ----- adaga cravada no mapa, quase vertical
  const adaga = new THREE.Group();
  adaga.name = 'adaga';
  const aco = new THREE.MeshStandardMaterial({ color: 0xc4c8d0, roughness: 0.22, metalness: 1 });
  const ferroEscuro = new THREE.MeshStandardMaterial({ color: 0x5a5a60, roughness: 0.35, metalness: 0.9 });
  const couro = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.8 });
  const lamina = new THREE.ConeGeometry(0.02, 0.24, 4);
  lamina.rotateX(Math.PI);
  lamina.scale(1, 1, 0.22);
  adaga.add(malha(lamina, aco, 0, 0.12 - 0.06, 0)); // 6 cm enterrados
  const guarda = new THREE.TorusGeometry(0.05, 0.007, 6, 16, Math.PI);
  guarda.rotateZ(Math.PI);
  adaga.add(malha(guarda, ferroEscuro, 0, 0.19, 0));
  adaga.add(malha(new THREE.CylinderGeometry(0.009, 0.011, 0.1, 10), couro, 0, 0.235, 0));
  adaga.add(malha(new THREE.SphereGeometry(0.017, 12, 10), ferroEscuro, 0, 0.295, 0));
  adaga.position.copy(topo(...O.adaga));
  adaga.rotation.set(0.05, 0.9, -0.06);
  grupo.add(sombra(adaga));

  // ----- livro do Acervo (fechado, grosso, com cantoneiras de metal)
  const livro = new THREE.Group();
  livro.name = 'livro-acervo';
  const capa = new THREE.MeshStandardMaterial({ color: 0x3e2618, roughness: 0.6 });
  const paginas = new THREE.MeshStandardMaterial({ color: 0xcdb98e, roughness: 0.9 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x8a8070, roughness: 0.4, metalness: 0.85 });
  livro.add(malha(new THREE.BoxGeometry(0.3, 0.085, 0.4), capa, 0, 0.0425, 0));
  livro.add(malha(new THREE.BoxGeometry(0.285, 0.066, 0.386), paginas, 0.012, 0.0425, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    livro.add(malha(new THREE.BoxGeometry(0.05, 0.089, 0.05), metal, sx * 0.128, 0.0425, sz * 0.178));
  }
  livro.position.copy(topo(...O.livroAcervo));
  livro.rotation.y = -0.12;
  grupo.add(sombra(livro));

  // ----- castiçal de mão (prato, alça em argola, vela, chama)
  const castical = new THREE.Group();
  castical.name = 'castical';
  const latao = new THREE.MeshStandardMaterial({ color: 0x8a6a34, roughness: 0.4, metalness: 0.9 });
  castical.add(malha(new THREE.CylinderGeometry(0.07, 0.08, 0.014, 24), latao, 0, 0.007, 0));
  castical.add(malha(new THREE.CylinderGeometry(0.024, 0.03, 0.045, 16), latao, 0, 0.036, 0));
  castical.add(malha(new THREE.TorusGeometry(0.028, 0.006, 8, 20), latao, 0.09, 0.032, 0));
  const cera = new THREE.MeshStandardMaterial({ color: 0xeadcbc, roughness: 0.55, emissive: 0x5a2a08, emissiveIntensity: 0.8 });
  const alturaVela = 0.12;
  castical.add(malha(new THREE.CylinderGeometry(0.018, 0.019, alturaVela, 16), cera, 0, 0.058 + alturaVela / 2, 0));
  castical.add(malha(new THREE.CylinderGeometry(0.0012, 0.0012, 0.012, 4), new THREE.MeshBasicMaterial({ color: 0x111111 }), 0, 0.058 + alturaVela + 0.006, 0));
  castical.position.copy(topo(...O.castical)).add(new THREE.Vector3(0, apoio(...O.castical), 0)); // sobre o papel
  grupo.add(castical);
  castical.traverse((o) => { if (o.isMesh) o.receiveShadow = true; }); // não projeta sombra da própria luz
  // a chama e a luz são criadas em luzes.js a partir deste ponto
  const pontoChama = new THREE.Object3D();
  pontoChama.position.set(0, 0.058 + alturaVela + 0.026, 0);
  pontoChama.userData = { manter: true, pontoChama: true }; // fica se o castiçal virar modelo glTF
  castical.add(pontoChama);

  const cadeira = criarCadeira(mat.madeiraMesa);
  grupo.add(cadeira);
  const bau = criarBau(mat.madeiraBau);
  grupo.add(bau);

  // peças que podem ser trocadas por modelos glTF (CONFIG.modelos, modelos.js)
  const trocaveis = { mesa, cadeira, bau, castical, livroAcervo: livro, adaga, rolo };
  return { grupo, mesa, castical, pontoChama, mapa, livro, adaga, bau, cadeira, rolo, trocaveis };
}

// Cadeira de espaldar alto com braços, de frente para a mesa.
function criarCadeira(mat) {
  const C = CONFIG.cadeira;
  const c = new THREE.Group();
  c.name = 'cadeira';
  const assento = 0.46;
  const L = 0.5, P = 0.46;
  c.add(malha(caixa(L, 0.045, P), mat, 0, assento, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    c.add(malha(caixa(0.055, assento, 0.055), mat, sx * (L / 2 - 0.03), assento / 2, sz * (P / 2 - 0.03)));
  }
  // espaldar: dois montantes altos, ripas verticais e travessa superior curva
  const hEsp = 0.72;
  for (const sx of [-1, 1]) c.add(malha(caixa(0.06, hEsp, 0.06), mat, sx * (L / 2 - 0.03), assento + hEsp / 2, P / 2 - 0.03));
  for (let i = -2; i <= 2; i++) c.add(malha(caixa(0.07, hEsp - 0.12, 0.025), mat, i * 0.082, assento + (hEsp - 0.12) / 2 + 0.03, P / 2 - 0.03));
  c.add(malha(caixa(L + 0.04, 0.09, 0.05), mat, 0, assento + hEsp - 0.02, P / 2 - 0.03));
  // braços
  for (const sx of [-1, 1]) {
    c.add(malha(caixa(0.055, 0.04, P + 0.06), mat, sx * (L / 2 - 0.02), assento + 0.24, 0.0));
    c.add(malha(caixa(0.045, 0.24, 0.045), mat, sx * (L / 2 - 0.02), assento + 0.12, -P / 2 + 0.04));
  }
  c.position.set(C.posicao[0], 0, C.posicao[1]);
  c.rotation.y = THREE.MathUtils.degToRad(C.rotacaoGraus);
  return sombra(c);
}

// Baú com tampa abaulada, cintas de ferro e fechadura voltada para a sala.
function criarBau(madeira) {
  const B = CONFIG.bau;
  const b = new THREE.Group();
  b.name = 'bau';
  const ferro = new THREE.MeshStandardMaterial({ color: B.ferro, roughness: 0.55, metalness: 0.8 });
  const hCorpo = B.altura * 0.68;
  const hTampa = B.altura - hCorpo;
  b.add(malha(caixa(B.profundidade, hCorpo, B.largura), madeira, 0, hCorpo / 2, 0));
  const tampa = new THREE.CylinderGeometry(B.profundidade / 2, B.profundidade / 2, B.largura, 24, 1, false, 0, Math.PI);
  tampa.rotateX(Math.PI / 2);
  tampa.rotateZ(Math.PI / 2);
  tampa.scale(1, hTampa / (B.profundidade / 2), 1);
  b.add(malha(tampa, madeira, 0, hCorpo, 0));
  for (const z of [-B.largura * 0.38, -B.largura * 0.12, B.largura * 0.12, B.largura * 0.38]) {
    b.add(malha(new THREE.BoxGeometry(B.profundidade + 0.012, hCorpo + 0.004, 0.04), ferro, 0, hCorpo / 2, z));
    const arco = new THREE.TorusGeometry(B.profundidade / 2 + 0.005, 0.009, 6, 24, Math.PI);
    arco.scale(1, hTampa / (B.profundidade / 2), 1);
    b.add(malha(arco, ferro, 0, hCorpo, z));
  }
  // fechadura na face voltada para a sala (+x)
  b.add(malha(new THREE.BoxGeometry(0.015, 0.14, 0.11), ferro, B.profundidade / 2 + 0.008, hCorpo - 0.05, 0));
  const argola = new THREE.TorusGeometry(0.024, 0.006, 6, 16);
  argola.rotateY(Math.PI / 2);
  b.add(malha(argola, ferro, B.profundidade / 2 + 0.02, hCorpo - 0.09, -0.035));
  b.position.set(B.posicao[0], 0, B.posicao[1]);
  return sombra(b);
}
