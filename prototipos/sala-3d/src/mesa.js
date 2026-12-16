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
  // dentro do tampo, invisível: só faz sombra. O modelo é oco onde as pernas encaixam, e a luz da
  // vela passava por ali e acendia o chão em volta do pé
  const tapaLuz = malha(new THREE.BoxGeometry(M.largura - 0.12, 0.02, M.comprimento + 0.06),
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), cx, yTampo - M.tampo / 2, cz);
  tapaLuz.name = 'tapa-luz';
  tapaLuz.castShadow = true;
  tapaLuz.raycast = () => {};
  grupo.add(tapaLuz);

  const topo = (dx, dz) => new THREE.Vector3(cx + dx, yTampo, cz + dz);

  // ----- mapa em pergaminho (bordas levemente erguidas). A adaga prende o papel rente à mesa;
  // o que fica sobre o mapa se apoia na superfície do papel (apoios.js), em vez de atravessá-la.
  const giroMapa = 0.06;
  const ML = M.mapa.largura, MC = M.mapa.comprimento;
  const noMapa = (dx, dz) => paraLocalDoMapa(dx - O.mapa[0], dz - O.mapa[1], giroMapa);
  const [px, py] = noMapa(...O.adaga.em);
  const pesos = [{ x: px, y: py, raio: 0.02 }];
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

  // ----- pergaminho enrolado, atrás do mapa: só o modelo (CONFIG.modelos.rolo)
  const rolo = new THREE.Group();
  rolo.name = 'rolo';
  rolo.rotation.y = THREE.MathUtils.degToRad(O.rolo.giro);
  rolo.position.copy(topo(...O.rolo.em));
  grupo.add(rolo);

  // ----- tokens: só enfeite, sem clique. Cada lugar espera o seu modelo (CONFIG.modelos: peao,
  // bandeira, pedraRuna); sem o modelo, o lugar fica vazio.
  const tokens = {};
  for (const { tipo, em, giro } of O.tokens) {
    const t = new THREE.Group();
    t.name = 'token';
    t.rotation.y = THREE.MathUtils.degToRad(giro);
    t.position.copy(topo(...em)).add(new THREE.Vector3(0, apoio(...em), 0));
    grupo.add(t);
    (tokens[tipo] ||= []).push(t);
  }

  // ----- adaga cravada no mapa, levemente inclinada (a lâmina prende o papel na mesa)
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
  adaga.position.copy(topo(...O.adaga.em)).add(new THREE.Vector3(0, apoio(...O.adaga.em), 0));
  const graus = THREE.MathUtils.degToRad;
  // gira em torno da lâmina e depois tomba o cabo para o lado "para" (0° = a sala, 90° = a câmera)
  const tomba = new THREE.Vector3(Math.sin(graus(O.adaga.para)), 0, -Math.cos(graus(O.adaga.para)));
  adaga.quaternion.setFromAxisAngle(tomba, graus(O.adaga.inclinacao))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), graus(O.adaga.giro)));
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
  livro.position.copy(topo(...O.livroAcervo.em));
  livro.rotation.y = THREE.MathUtils.degToRad(O.livroAcervo.giro);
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
  grupo.add(sombraDeContato(castical, O.sombraDoCastical));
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
  const trocaveis = { mesa, cadeira, bau, castical, livroAcervo: livro, adaga, rolo, ...tokens };
  return { grupo, mesa, castical, pontoChama, mapa, livro, adaga, bau, cadeira, rolo, trocaveis };
}

// Sombra de contato: um escurecido suave na madeira, embaixo do prato do castiçal (a luz da
// vela não projeta o próprio prato: modelos.js). Fica onde o castiçal descansa e some conforme
// ele é erguido.
function sombraDeContato(castical, { raio, forca }) {
  const lado = 128;
  const c = document.createElement('canvas');
  c.width = c.height = lado;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(lado / 2, lado / 2, 0, lado / 2, lado / 2, lado / 2);
  // cheia embaixo do prato, caindo em curva (sem anel visível) até a borda
  for (let i = 0; i <= 10; i++) {
    const t = Math.max(0, (i / 10 - 0.45) / 0.55);
    g.addColorStop(i / 10, `rgba(0,0,0,${(1 - t) ** 2 * (1 + 2 * t)})`);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, lado, lado);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(raio * 2, raio * 2),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c), color: 0x1a0d05, opacity: forca, depthWrite: false,
      // misturada junto com as peças opacas, depois da mesa e antes do castiçal (renderOrder):
      // assim ela nunca escurece o prato, que fica por cima
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    })
  );
  m.name = 'contato';
  m.rotation.x = -Math.PI / 2;
  m.position.copy(castical.position).y += 0.004; // acima das ondas da madeira do modelo
  m.raycast = () => {};
  m.renderOrder = 1;
  castical.userData.renderOrder = 2; // modelos.js passa ao modelo
  castical.traverse((o) => (o.renderOrder = 2));
  const descanso = castical.position.clone();
  m.onBeforeRender = () => {
    m.material.opacity = forca * Math.max(0, 1 - castical.position.distanceTo(descanso) / 0.06);
  };
  return m;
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
