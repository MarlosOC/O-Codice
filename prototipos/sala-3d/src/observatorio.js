// O Observatório das Constelações: a câmara circular de pedra atrás da passagem ciano.
// Tudo feito em código (medidas em CONFIG.observatorio; contas em obs-forma.js):
// - paredes em polígono de 12 faces, cada uma com o arco do térreo (nicho, escadaria ou a
//   entrada) e o arco da galeria; recessos atrás dos arcos; molduras em volta dos arcos;
// - pilares nos vértices, cornijas em anel, duas sacadas com balaustrada;
// - a escadaria ao fundo, subindo para o escuro;
// - cúpula nervurada com a abertura rompida (pedras soltas na borda);
// - piso de lajes em anéis com a rosa dos ventos (obs-materiais.js);
// - arandelas com tochas (a luz e a chama ficam em obs-luzes.js) e objetos nos nichos
//   (esferas armilares, globo, pergaminhos, livros).
// As peças de mesmo material são fundidas numa malha só (poucas chamadas de desenho).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from './config.js';
import { contornoArco } from './sala.js';
import { aleatorio } from './texturas.js';
import { materiaisObservatorio } from './obs-materiais.js';
import {
  anguloDoVao, pilares, larguraDaFace, raioDoVertice, unitario, pontoDaCupula, dimensoesCupula,
  parametrosAbertura, margemDaAbertura, emVoltaDaAbertura, naBorda, raioDaBorda,
} from './obs-forma.js';

const V2 = THREE.Vector2;

// ---------------------------------------------------------------- utilidades de geometria
function criarAcumulador() {
  const porMaterial = new Map();
  return {
    add(geo, material, matriz) {
      let g = geo.index ? geo.toNonIndexed() : geo.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (matriz) g.applyMatrix4(matriz);
      g.clearGroups();
      if (!porMaterial.has(material)) porMaterial.set(material, []);
      porMaterial.get(material).push(g);
    },
    malhas(nome) {
      return [...porMaterial].map(([m, gs]) => {
        const mesh = new THREE.Mesh(mergeGeometries(gs), m);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.name = nome;
        return mesh;
      });
    },
  };
}

// mantém só os triângulos para os quais fn(a, b, c) é verdadeiro (vértices como Vector3)
function filtrarTriangulos(geo, fn) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position, n = g.attributes.normal;
  const pos = [], nor = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    if (!fn(a, b, c)) continue;
    for (let k = 0; k < 3; k++) {
      pos.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k));
      nor.push(n.getX(i + k), n.getY(i + k), n.getZ(i + k));
    }
  }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  r.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return r;
}

// vira a geometria do avesso: a face da frente passa a ser a de dentro
function inverter(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const p = g.attributes.position.array, n = g.attributes.normal.array;
  for (let i = 0; i < p.length; i += 9) {
    for (let k = 0; k < 3; k++) {
      [p[i + 3 + k], p[i + 6 + k]] = [p[i + 6 + k], p[i + 3 + k]];
      [n[i + 3 + k], n[i + 6 + k]] = [n[i + 6 + k], n[i + 3 + k]];
    }
  }
  for (let i = 0; i < n.length; i++) n[i] = -n[i];
  return g;
}

// matriz de uma face da parede: x = ao longo da face, y = altura, z = para fora da sala;
// a origem fica na face de dentro, no meio do vão, no chão
function matrizDaFace(theta, apotema) {
  return new THREE.Matrix4().makeRotationY(theta).setPosition(Math.sin(theta) * apotema, 0, Math.cos(theta) * apotema);
}

const comp = (...ms) => ms.reduce((a, m) => a.multiply(m), new THREE.Matrix4());
const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const RX = (a) => new THREE.Matrix4().makeRotationX(a);
const RY = (a) => new THREE.Matrix4().makeRotationY(a);
const RZ = (a) => new THREE.Matrix4().makeRotationZ(a);

// moldura em volta de um arco: faixa de largura w, aberta embaixo
function contornoMoldura(largura, alturaReta, base, w, seg = 20) {
  const r1 = largura / 2, r2 = r1 + w, topo = base + alturaReta;
  const pts = [new V2(-r2, base), new V2(-r1, base), new V2(-r1, topo)];
  for (let i = 1; i < seg; i++) {
    const a = Math.PI - (i / seg) * Math.PI;
    pts.push(new V2(Math.cos(a) * r1, topo + Math.sin(a) * r1));
  }
  pts.push(new V2(r1, topo), new V2(r1, base), new V2(r2, base), new V2(r2, topo));
  for (let i = 1; i < seg; i++) {
    const a = (i / seg) * Math.PI;
    pts.push(new V2(Math.cos(a) * r2, topo + Math.sin(a) * r2));
  }
  pts.push(new V2(-r2, topo));
  return pts;
}

// recesso atrás de uma abertura: o mesmo contorno levado para trás, visto de dentro, sem a
// tampa da frente (a abertura)
function recesso(contorno, profundidade, zInicio) {
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(contorno), { depth: profundidade, bevelEnabled: false, curveSegments: 20 });
  const sem = filtrarTriangulos(geo, (a, b, c) => !(Math.abs(a.z) < 1e-4 && Math.abs(b.z) < 1e-4 && Math.abs(c.z) < 1e-4));
  sem.translate(0, 0, zInicio);
  return inverter(sem);
}

// ---------------------------------------------------------------- a câmara
export function criarObservatorio() {
  const O = CONFIG.observatorio;
  const mat = materiaisObservatorio();
  const globo = new THREE.MeshStandardMaterial({ color: 0x23324a, roughness: 0.55, metalness: 0.1 });
  const fita = new THREE.MeshStandardMaterial({ color: 0x6e1a18, roughness: 0.7 });
  const grupo = new THREE.Group();
  grupo.name = 'observatorio';
  const acc = criarAcumulador();
  const rnd = aleatorio(20261210);
  const a = O.apotema, esp = O.espessura;
  const L = larguraDaFace(O);
  const tochas = []; // { pos, dir } da chama, para obs-luzes.js
  const balaustres = []; // matrizes das instâncias

  // ---------------------------------------------------------------- piso
  const rPiso = raioDoVertice(O) + 0.4;
  const piso = new THREE.Mesh(new THREE.CircleGeometry(rPiso, 160).rotateX(-Math.PI / 2), mat.piso);
  // o disco entra um pouco sob os arcos, onde o chão dos vãos, dos nichos e dos corredores fica
  // no mesmo plano (y = 0): sem isto, os dois brigam pelo pixel e a soleira cintila quando a
  // câmera se move (z-fighting). Empurrado para trás na profundidade, o piso sempre perde ali.
  mat.piso.polygonOffset = true;
  mat.piso.polygonOffsetFactor = 1;
  mat.piso.polygonOffsetUnits = 4;
  piso.receiveShadow = true;
  piso.name = 'piso';
  grupo.add(piso);

  // ---------------------------------------------------------------- faces da parede
  const B = O.terreo, S = O.superior, N = O.nicho, E = O.entrada, ESC = O.escada, SA = O.sacada;
  let entrada = null;
  for (let k = 0; k < O.vaos; k++) {
    const theta = anguloDoVao(k, O);
    const M = matrizDaFace(theta, a);
    const tipo = O.tipos[k];
    const sacada = O.sacadas.includes(k);
    const dimT = tipo === 'entrada' ? E : tipo === 'escada' ? ESC : B;
    const contT = contornoArco(0, 0, dimT.largura, dimT.alturaReta);
    const porta = { largura: 1.7, alturaReta: 2.15 };
    const contS = sacada ? contornoArco(0, SA.piso, porta.largura, porta.alturaReta) : contornoArco(0, S.peitoril, S.largura, S.alturaReta);
    const forma = new THREE.Shape([new V2(-L / 2 - 0.05, 0), new V2(L / 2 + 0.05, 0), new V2(L / 2 + 0.05, O.alturaParede + 0.3), new V2(-L / 2 - 0.05, O.alturaParede + 0.3)]);
    forma.holes.push(new THREE.Path(contT), new THREE.Path(contS));
    acc.add(new THREE.ExtrudeGeometry(forma, { depth: esp, bevelEnabled: false, curveSegments: 20 }), mat.blocos, M);

    // recessos
    const profT = tipo === 'entrada' ? E.profundidade : tipo === 'escada' ? ESC.profundidade : N.profundidade;
    acc.add(recesso(contT, profT, esp), mat.blocos, M);
    acc.add(recesso(contS, S.profundidade, esp), mat.blocos, M);

    // molduras dos arcos (salientes da parede)
    const moldura = (cont, base) => {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(cont), { depth: 0.08, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 1, curveSegments: 20 });
      g.translate(0, base > 0 ? 0 : 0, -0.105);
      acc.add(g, mat.lisa, M);
    };
    moldura(contornoMoldura(dimT.largura, dimT.alturaReta, 0, B.moldura), 0);
    if (sacada) moldura(contornoMoldura(porta.largura, porta.alturaReta, SA.piso, S.moldura), SA.piso);
    else moldura(contornoMoldura(S.largura, S.alturaReta, S.peitoril, S.moldura), S.peitoril);

    // balaustrada na galeria (fora das sacadas)
    if (!sacada) {
      const BA = O.balaustre;
      const n = Math.floor((S.largura - 0.2) / BA.passo);
      for (let i = 0; i < n; i++) {
        const u = (i - (n - 1) / 2) * BA.passo;
        balaustres.push(comp(M.clone(), T(u, S.peitoril + 0.1, 0.18)));
      }
      acc.add(new THREE.BoxGeometry(S.largura, 0.1, 0.24), mat.lisa, comp(M.clone(), T(0, S.peitoril + 0.05, 0.18)));
      acc.add(new THREE.BoxGeometry(S.largura, 0.08, 0.28), mat.lisa, comp(M.clone(), T(0, S.peitoril + 0.1 + BA.altura + 0.04, 0.18)));
    } else {
      criarSacada(acc, mat, M, O, balaustres);
    }

    if (tipo === 'nicho') {
      // bancada de pedra no fundo do nicho, com objetos
      const BC = N.bancada;
      const zFundo = esp + N.profundidade;
      const largB = B.largura - 0.02;
      acc.add(new THREE.BoxGeometry(largB - 0.1, BC.altura - BC.espessura, BC.profundidade - 0.08), mat.blocos, comp(M.clone(), T(0, (BC.altura - BC.espessura) / 2, zFundo - (BC.profundidade - 0.08) / 2)));
      acc.add(new THREE.BoxGeometry(largB, BC.espessura, BC.profundidade + 0.04), mat.lisa, comp(M.clone(), T(0, BC.altura - BC.espessura / 2, zFundo - (BC.profundidade + 0.04) / 2)));
      adicionarObjetos(acc, { mat, globo, fita }, comp(M.clone(), T(0, BC.altura, zFundo - BC.profundidade / 2)), k, rnd, largB);
    } else if (tipo === 'escada') {
      criarEscada(acc, mat, M, O, tochas);
    } else if (tipo === 'entrada') {
      entrada = criarEntrada(grupo, M, O);
    }
  }

  // pergaminhos encostados no chão, junto aos nichos vizinhos da escada (como na arte)
  for (const [k, lado] of [[5, -1], [7, 1], [2, 1]]) {
    const theta = anguloDoVao(k, O);
    const M = matrizDaFace(theta, a);
    for (let i = 0; i < 2; i++) {
      const comprimento = 0.75 + rnd() * 0.25;
      const r = 0.05 + rnd() * 0.02;
      const g = new THREE.CylinderGeometry(r, r, comprimento, 14);
      const m = comp(M.clone(), T(lado * (B.largura / 2 + 0.32 + i * 0.13), 0, -0.25 - i * 0.08), RX(0.22 + rnd() * 0.1), RZ(-lado * (0.12 + rnd() * 0.1)), T(0, comprimento / 2, 0));
      acc.add(g, mat.pergaminho, m);
    }
  }

  // ---------------------------------------------------------------- pilares e cornijas
  const P = O.pilar;
  const H = O.alturaParede;
  const perfil = [
    [0, 0], [0.66, 0], [0.66, 0.34], [0.6, 0.38], [0.56, 0.48], [P.raio + 0.05, 0.54], [P.raio, 0.62],
    [P.raio, 4.3], [P.raio + 0.04, 4.36], [P.raio + 0.04, 4.42], [P.raio + 0.12, 4.55], [P.raio + 0.2, 4.72],
    [P.raio + 0.06, 4.72], [P.raio, 5.06], [P.raio, H - 0.9], [P.raio + 0.04, H - 0.84], [P.raio + 0.04, H - 0.78],
    [P.raio + 0.14, H - 0.6], [P.raio + 0.24, H - 0.32], [0, H - 0.32],
  ].map(([r, y]) => new V2(r, y));
  const geoPilar = new THREE.LatheGeometry(perfil, 28);
  for (const p of pilares(O)) acc.add(geoPilar, mat.lisa, T(...p.pos));

  // cornijas: anéis em volta (a da galeria e a da base da cúpula)
  const cornija = (y, saliencia, altura) => {
    const pts = [
      [a + 0.3, y - altura], [a - saliencia * 0.45, y - altura], [a - saliencia * 0.55, y - altura * 0.8],
      [a - saliencia * 0.8, y - altura * 0.55], [a - saliencia, y - altura * 0.3], [a - saliencia, y], [a + 0.3, y],
    ].map(([r, yy]) => new V2(r, yy));
    acc.add(new THREE.LatheGeometry(pts, 144), mat.lisa);
  };
  cornija(O.cornijas[0], 0.34, 0.3);
  cornija(O.cornijas[1], 0.62, 0.42);

  // ---------------------------------------------------------------- cúpula
  criarCupula(acc, mat, O);

  // ---------------------------------------------------------------- arandelas (tochas nos pilares)
  const ps = pilares(O);
  for (const i of O.luzes.pilaresComTocha) {
    const p = ps[i];
    const fora = new THREE.Vector3(Math.sin(p.angulo), 0, Math.cos(p.angulo));
    const base = new THREE.Vector3(...p.pos).addScaledVector(fora, -(P.raio - 0.02));
    base.y = O.luzes.alturaTocha;
    adicionarArandela(acc, mat, base, fora.clone().negate(), tochas);
  }

  // balaústres (uma malha instanciada)
  const BA = O.balaustre;
  const perfilB = [[0, 0], [0.07, 0], [0.07, 0.06], [0.045, 0.1], [0.04, 0.18], [0.068, 0.4], [0.075, 0.5], [0.05, 0.66], [0.032, 0.8], [0.045, 0.86], [0.062, 0.9], [0.062, 1], [0, 1]]
    .map(([r, y]) => new V2((r * BA.raio) / 0.075, y * BA.altura));
  const geoB = new THREE.LatheGeometry(perfilB, 10);
  geoB.deleteAttribute('uv');
  const inst = new THREE.InstancedMesh(geoB, mat.lisa, balaustres.length);
  balaustres.forEach((m, i) => inst.setMatrixAt(i, m));
  inst.castShadow = inst.receiveShadow = true;
  inst.name = 'balaustres';
  grupo.add(inst);

  for (const m of acc.malhas('pedra')) grupo.add(m);

  return { grupo, tochas, entrada, piso };
}

// ---------------------------------------------------------------- sacada
function criarSacada(acc, mat, M, O, balaustres) {
  const SA = O.sacada, BA = O.balaustre;
  // laje em meio disco, saindo da parede para dentro da sala (-z da face)
  const laje = new THREE.CylinderGeometry(SA.raio, SA.raio, SA.espessura, 48, 1, false, Math.PI / 2, Math.PI);
  acc.add(laje, mat.lisa, comp(M.clone(), T(0, SA.piso - SA.espessura / 2, 0)));
  // borda de baixo (moldura) e mísulas
  const borda = new THREE.CylinderGeometry(SA.raio - 0.08, SA.raio - 0.2, 0.16, 48, 1, false, Math.PI / 2, Math.PI);
  acc.add(borda, mat.lisa, comp(M.clone(), T(0, SA.piso - SA.espessura - 0.08, 0)));
  for (const u of [-0.75, 0, 0.75]) {
    const prof = Math.sqrt(Math.max(0, (SA.raio - 0.25) ** 2 - u * u));
    acc.add(new THREE.BoxGeometry(0.26, 0.42, prof), mat.lisa, comp(M.clone(), T(u, SA.piso - SA.espessura - 0.21, -prof / 2)));
    acc.add(new THREE.BoxGeometry(0.22, 0.34, prof * 0.55), mat.lisa, comp(M.clone(), T(u, SA.piso - SA.espessura - 0.42 - 0.17, -prof * 0.275)));
  }
  // balaustrada em meia volta
  const rb = SA.raio - 0.13;
  const n = Math.floor((Math.PI * rb) / BA.passo);
  for (let i = 0; i < n; i++) {
    const ang = Math.PI / 2 + ((i + 0.5) / n) * Math.PI;
    balaustres.push(comp(M.clone(), T(Math.sin(ang) * rb, SA.piso + 0.08, Math.cos(ang) * rb)));
  }
  const corrimao = new THREE.TorusGeometry(rb, 0.07, 8, 48, Math.PI).rotateX(-Math.PI / 2);
  acc.add(corrimao, mat.lisa, comp(M.clone(), T(0, SA.piso + 0.08 + BA.altura + 0.05, 0)));
  const rodape = new THREE.TorusGeometry(rb, 0.06, 6, 48, Math.PI).rotateX(-Math.PI / 2);
  acc.add(rodape, mat.lisa, comp(M.clone(), T(0, SA.piso + 0.05, 0)));
}

// ---------------------------------------------------------------- escadaria
function criarEscada(acc, mat, M, O, tochas) {
  const E = O.escada, esp = O.espessura;
  const z0 = esp + 0.5;
  for (let i = 0; i < E.degraus; i++) {
    const topo = (i + 1) * E.espelho;
    const zIni = z0 + i * E.piso;
    const zFim = esp + E.profundidade;
    const g = new THREE.BoxGeometry(E.largura, topo, zFim - zIni);
    acc.add(g, mat.lisa, comp(M.clone(), T(0, topo / 2, (zIni + zFim) / 2)));
    // focinho do degrau
    acc.add(new THREE.BoxGeometry(E.largura, 0.04, 0.05), mat.lisa, comp(M.clone(), T(0, topo - 0.02, zIni - 0.015)));
  }
  // arandela na parede da escada, a meia subida
  const zT = z0 + 4.5 * E.piso;
  const base = new THREE.Vector3(-E.largura / 2 + 0.02, 1.1 + 5 * E.espelho + 1.2, zT).applyMatrix4(M);
  const dir = new THREE.Vector3(1, 0, 0).transformDirection(M);
  adicionarArandela(acc, mat, base, dir, tochas, 0.75);
}

// ---------------------------------------------------------------- entrada (o caminho de volta)
function criarEntrada(grupo, M, O) {
  const E = O.entrada, esp = O.espessura;
  const alt = E.alturaReta + E.largura / 2;
  const brilho = new THREE.ShaderMaterial({
    uniforms: {
      tempo: { value: 0 },
      cor: { value: new THREE.Color(E.cor) },
      intensidade: { value: E.brilho },
      realce: { value: 0 },
      mascaraArco: { value: O.pos.mascara.arco },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float tempo; uniform vec3 cor; uniform float intensidade; uniform float realce;
      uniform float mascaraArco;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv - vec2(0.5, 0.4);
        float r = length(p * vec2(1.4, 0.75));
        float ondas = 0.5 + 0.5 * sin(16.0 * r - tempo * 2.1) * sin(6.0 * p.x + tempo * 0.9);
        float fios = pow(0.5 + 0.5 * sin(38.0 * p.y + sin(p.x * 8.0 + tempo) * 2.0), 10.0);
        float nucleo = exp(-r * r * 5.0);
        float v = nucleo * (0.7 + 0.3 * ondas) + fios * 0.25 * nucleo;
        vec2 b = smoothstep(vec2(0.0), vec2(0.3), vUv) * smoothstep(vec2(0.0), vec2(0.3), 1.0 - vUv);
        v *= b.x * b.y;
        vec3 luz = cor * v * intensidade * (1.0 + realce * 0.8);
        // no alfa, a máscara do bloom seletivo (1 − alfa): um halo fraco (obs-brilho.js)
        gl_FragColor = vec4(luz, 1.0 - mascaraArco * clamp(max(max(luz.r, luz.g), luz.b) * 1.5, 0.0, 1.0));
      }`,
    fog: false,
  });
  const fim = new THREE.Mesh(new THREE.PlaneGeometry(E.largura + 0.3, alt + 0.2).rotateY(Math.PI), brilho);
  fim.position.set(0, alt / 2, esp + E.profundidade - 0.04);
  fim.applyMatrix4(M);
  fim.raycast = () => {};
  grupo.add(fim);
  // caixa invisível no vão: o alvo do clique para voltar à biblioteca
  const alvo = new THREE.Mesh(new THREE.BoxGeometry(E.largura, alt, 0.4), new THREE.MeshBasicMaterial({ visible: false }));
  alvo.position.set(0, alt / 2, esp * 0.5);
  alvo.applyMatrix4(M);
  alvo.name = 'saida-observatorio';
  grupo.add(alvo);
  // pontos do caminho (mundo): fundo do corredor, boca do arco e a direção de quem entra
  const fundo = new THREE.Vector3(0, 1.6, esp + E.profundidade - 0.6).applyMatrix4(M);
  const boca = new THREE.Vector3(0, 1.6, -0.2).applyMatrix4(M);
  const luz = new THREE.Vector3(0, alt * 0.45, esp + E.profundidade * 0.55).applyMatrix4(M);
  return { brilho, alvo, fundo, boca, luz };
}

// ---------------------------------------------------------------- arandela com tocha
// base: ponto na superfície onde ela se prende; dir: para onde aponta (para dentro da sala)
function adicionarArandela(acc, mat, base, dir, tochas, escala = 1) {
  const d = dir.clone().setY(0).normalize();
  const giro = Math.atan2(d.x, d.z); // +z local → d
  const M = comp(T(base.x, base.y, base.z), RY(giro), new THREE.Matrix4().makeScale(escala, escala, escala));
  // placa na parede, braço, copo e a tocha
  acc.add(new THREE.BoxGeometry(0.14, 0.32, 0.03), mat.ferro, comp(M.clone(), T(0, -0.1, 0.015)));
  acc.add(new THREE.BoxGeometry(0.035, 0.035, 0.3), mat.ferro, comp(M.clone(), T(0, -0.16, 0.16)));
  acc.add(new THREE.BoxGeometry(0.025, 0.2, 0.025), mat.ferro, comp(M.clone(), T(0, -0.05, 0.1), RX(-0.75)));
  const copo = new THREE.LatheGeometry([[0, 0], [0.025, 0], [0.06, 0.1], [0.07, 0.16], [0.062, 0.16], [0.02, 0.03], [0, 0.03]].map(([r, y]) => new V2(r, y)), 12);
  acc.add(copo, mat.ferro, comp(M.clone(), T(0, -0.2, 0.3)));
  // a tocha: cabo de madeira inclinado para fora da parede, com a ponta enrolada
  const inclina = 0.2;
  acc.add(new THREE.CylinderGeometry(0.028, 0.022, 0.42, 8), mat.madeira, comp(M.clone(), T(0, -0.08, 0.3), RX(inclina), T(0, 0.05, 0)));
  acc.add(new THREE.CylinderGeometry(0.045, 0.035, 0.12, 10), mat.madeira, comp(M.clone(), T(0, -0.08, 0.3), RX(inclina), T(0, 0.28, 0)));
  const ponta = new THREE.Vector3(0, -0.08, 0.3).add(new THREE.Vector3(0, 0.36, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), inclina)).applyMatrix4(M);
  tochas.push({ pos: ponta, dir: d, escala });
}

// ---------------------------------------------------------------- cúpula
function criarCupula(acc, mat, O) {
  const C = dimensoesCupula(O);
  const ab = parametrosAbertura(O);
  const nT = 160, nE = 56;
  const posicoes = [], dentro = [];
  for (let j = 0; j <= nE; j++) {
    const e = (j / nE) * (Math.PI / 2);
    for (let i = 0; i <= nT; i++) {
      const th = (i / nT) * Math.PI * 2;
      let u = unitario(th, e);
      const m = margemDaAbertura(u, ab);
      dentro.push(m > 0);
      // vértice dentro da abertura: vai para a borda (a malha acompanha o contorno)
      if (m > 0) u = naBorda(emVoltaDaAbertura(u, ab).phi, ab);
      posicoes.push(...pontoDaCupula(u, O));
    }
  }
  const idx = [];
  const id = (i, j) => j * (nT + 1) + i;
  for (let j = 0; j < nE; j++) {
    for (let i = 0; i < nT; i++) {
      const q = [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)];
      for (const t of [[q[0], q[2], q[1]], [q[0], q[3], q[2]]]) {
        if (t.every((v) => dentro[v])) continue;
        idx.push(...t);
      }
    }
  }
  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posicoes, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // as normais têm de apontar para dentro (para o centro da sala)
  const n0 = new THREE.Vector3().fromBufferAttribute(geo.attributes.normal, id(10, 10));
  const p0 = new THREE.Vector3().fromBufferAttribute(geo.attributes.position, id(10, 10));
  if (n0.dot(p0.clone().setY(p0.y - C.base)) > 0) {
    for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
    geo.setIndex(idx);
    geo.computeVertexNormals();
  }
  acc.add(geo, mat.cupula);

  // espessura rompida: faixa da borda de dentro até a de fora, com saliências irregulares
  const rnd = aleatorio(O.cupula.abertura.semente * 97 + 5);
  const nB = 220;
  const normalFora = (p) => new THREE.Vector3(p[0] / (C.raio * C.raio), (p[1] - C.base) / (C.altura * C.altura), p[2] / (C.raio * C.raio)).normalize();
  const faixa = [];
  const borda = [];
  for (let i = 0; i <= nB; i++) {
    const phi = (i / nB) * Math.PI * 2;
    const pIn = new THREE.Vector3(...pontoDaCupula(naBorda(phi, ab), O));
    // a borda de fora recua um pouco (pedra quebrada em degraus)
    const recuo = 1 + 0.06 + 0.12 * Math.floor(rnd() * 3) / 2;
    const pOutBase = new THREE.Vector3(...pontoDaCupula(naBorda(phi, ab, raioDaBorda(phi, ab) * recuo), O));
    const pOut = pOutBase.addScaledVector(normalFora(pOutBase.toArray()), O.cupula.espessura);
    faixa.push([pIn, pOut]);
    borda.push({ p: pIn, phi });
  }
  const pf = [];
  for (let i = 0; i < nB; i++) {
    const [a0, b0] = faixa[i], [a1, b1] = faixa[i + 1];
    pf.push(...a0.toArray(), ...b0.toArray(), ...b1.toArray(), ...a0.toArray(), ...b1.toArray(), ...a1.toArray());
  }
  const gF = new THREE.BufferGeometry();
  gF.setAttribute('position', new THREE.Float32BufferAttribute(pf, 3));
  gF.computeVertexNormals();
  // a faixa é vista dos dois lados (de baixo, pela abertura): duplica do avesso
  acc.add(gF, mat.cupula);
  acc.add(inverter(gF), mat.cupula);

  // pedras soltas na borda: blocos presos à borda, alguns avançando sobre o céu
  const caixa = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 140; i++) {
    const b = borda[Math.floor(rnd() * borda.length)];
    const fora = normalFora(b.p.toArray());
    const tang = new THREE.Vector3(...naBorda(b.phi + 0.02, ab)).sub(new THREE.Vector3(...naBorda(b.phi - 0.02, ab))).normalize();
    const lado = new THREE.Vector3().crossVectors(fora, tang).normalize();
    const avanco = (rnd() - 0.35) * 0.5; // >0: para dentro da abertura
    const p = b.p.clone().addScaledVector(lado, -avanco).addScaledVector(fora, rnd() * O.cupula.espessura * 0.8);
    const m = new THREE.Matrix4().makeBasis(tang, fora, lado);
    m.multiply(RX((rnd() - 0.5) * 0.5)).multiply(RZ((rnd() - 0.5) * 0.6));
    m.multiply(new THREE.Matrix4().makeScale(0.3 + rnd() * 0.5, 0.25 + rnd() * 0.45, 0.25 + rnd() * 0.4));
    m.setPosition(p);
    acc.add(caixa, mat.blocos, m);
  }

  // nervuras: dos pilares ao fecho, e um anel horizontal; quebram onde passa a abertura
  const w = O.cupula.larguraNervura, d = O.cupula.profundidadeNervura;
  const segmento = (u0, u1) => {
    const p0 = new THREE.Vector3(...pontoDaCupula(u0, O)), p1 = new THREE.Vector3(...pontoDaCupula(u1, O));
    const meio = p0.clone().add(p1).multiplyScalar(0.5);
    const nIn = normalFora(meio.toArray()).negate();
    const t = p1.clone().sub(p0);
    const len = t.length();
    t.normalize();
    const s = new THREE.Vector3().crossVectors(t, nIn).normalize();
    const nn = new THREE.Vector3().crossVectors(s, t);
    const m = new THREE.Matrix4().makeBasis(s, nn, t).multiply(new THREE.Matrix4().makeScale(w, d, len * 1.06));
    m.setPosition(meio.addScaledVector(nn, d / 2 - 0.02));
    acc.add(caixa, mat.lisa, m);
  };
  const quebrada = (u) => margemDaAbertura(u, ab) > -0.035;
  const passosE = 44;
  for (let k = 0; k < O.cupula.nervuras; k++) {
    const th = ((k + 0.5) / O.cupula.nervuras) * Math.PI * 2;
    for (let j = 0; j < passosE; j++) {
      const e0 = (j / passosE) * (Math.PI / 2 - 0.1), e1 = ((j + 1) / passosE) * (Math.PI / 2 - 0.1);
      const u0 = unitario(th, e0), u1 = unitario(th, e1);
      if (quebrada(u0) || quebrada(u1)) continue;
      segmento(u0, u1);
    }
  }
  for (const e of O.cupula.aneis) {
    const n = 120;
    for (let i = 0; i < n; i++) {
      const u0 = unitario((i / n) * Math.PI * 2, e), u1 = unitario(((i + 1) / n) * Math.PI * 2, e);
      if (quebrada(u0) || quebrada(u1)) continue;
      segmento(u0, u1);
    }
  }
  // fecho (a pedra do alto, onde as nervuras se encontram)
  const fecho = new THREE.LatheGeometry([[0, 0.02], [0.95, 0.02], [0.9, -0.12], [0.62, -0.28], [0.3, -0.42], [0.12, -0.6], [0, -0.64]].map(([r, y]) => new V2(r, y)), 32);
  acc.add(fecho, mat.lisa, T(0, C.base + C.altura, 0));
}

// ---------------------------------------------------------------- objetos dos nichos
// M: matriz no meio do tampo da bancada (y = 0 no tampo); largura: do tampo
function adicionarObjetos(acc, m, M, k, rnd, largura) {
  const { mat, globo, fita } = m;
  const pecas = {
    1: ['livros', 'pergaminhos'], 2: ['armilar'], 3: ['globo', 'pergaminhos'], 4: ['armilar', 'livros'],
    5: ['pergaminhos', 'livros'], 7: ['armilar'], 8: ['livros', 'pergaminhos'], 9: ['globo'],
    10: ['armilar', 'pergaminhos'], 11: ['livros'],
  }[k] || [];
  pecas.forEach((tipo, i) => {
    const u = pecas.length === 1 ? (rnd() - 0.5) * 0.4 : (i === 0 ? -1 : 1) * largura * 0.22;
    // em escala com o nicho (a arte mostra peças grandes, de mais de meio metro)
    const base = comp(M.clone(), T(u, 0, (rnd() - 0.5) * 0.1), RY((rnd() - 0.5) * 0.8), new THREE.Matrix4().makeScale(1.7, 1.7, 1.7));
    if (tipo === 'armilar') armilar(acc, mat, base);
    else if (tipo === 'globo') globoCeleste(acc, mat, globo, base);
    else if (tipo === 'pergaminhos') pergaminhos(acc, mat, fita, base, rnd);
    else livros(acc, mat, base, rnd);
  });
}

function armilar(acc, mat, M) {
  const L = mat.latao;
  acc.add(new THREE.CylinderGeometry(0.09, 0.115, 0.035, 24), L, comp(M.clone(), T(0, 0.0175, 0)));
  acc.add(new THREE.CylinderGeometry(0.014, 0.022, 0.17, 10), L, comp(M.clone(), T(0, 0.12, 0)));
  const c = comp(M.clone(), T(0, 0.37, 0));
  const anel = (r, tubo) => new THREE.TorusGeometry(r, tubo, 6, 56);
  acc.add(anel(0.17, 0.008), L, comp(c.clone(), RY(0.3))); // meridiano
  acc.add(anel(0.165, 0.006), L, comp(c.clone(), RY(0.3 + Math.PI / 2), RX(0.41))); // coluro
  acc.add(anel(0.165, 0.007), L, comp(c.clone(), RX(Math.PI / 2))); // equador
  acc.add(anel(0.162, 0.009), L, comp(c.clone(), RX(Math.PI / 2 + 0.41))); // eclíptica
  acc.add(anel(0.2, 0.01), L, comp(c.clone(), RX(Math.PI / 2))); // horizonte
  acc.add(new THREE.CylinderGeometry(0.004, 0.004, 0.44, 6), L, comp(c.clone(), RZ(0.41)));
  acc.add(new THREE.SphereGeometry(0.035, 16, 10), L, c.clone());
  // dois braços que sustentam o horizonte
  for (const s of [-1, 1]) acc.add(new THREE.BoxGeometry(0.012, 0.2, 0.012), L, comp(M.clone(), T(s * 0.13, 0.27, 0), RZ(s * 0.5)));
}

function globoCeleste(acc, mat, globo, M) {
  acc.add(new THREE.CylinderGeometry(0.08, 0.1, 0.03, 20), mat.latao, comp(M.clone(), T(0, 0.015, 0)));
  acc.add(new THREE.CylinderGeometry(0.015, 0.02, 0.12, 10), mat.madeira, comp(M.clone(), T(0, 0.09, 0)));
  const c = comp(M.clone(), T(0, 0.3, 0));
  acc.add(new THREE.SphereGeometry(0.15, 28, 18), globo, comp(c.clone(), RZ(0.41)));
  acc.add(new THREE.TorusGeometry(0.17, 0.008, 6, 48, Math.PI * 1.4), mat.latao, comp(c.clone(), RZ(-Math.PI * 0.2 + 0.41)));
  acc.add(new THREE.TorusGeometry(0.18, 0.012, 6, 56), mat.latao, comp(c.clone(), RX(Math.PI / 2)));
}

function pergaminhos(acc, mat, fita, M, rnd) {
  const n = 2 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const r = 0.03 + rnd() * 0.02;
    const comprimento = 0.3 + rnd() * 0.2;
    const camada = i < 2 ? 0 : 1;
    const x = camada ? 0 : (i - 0.5) * (r * 2 + 0.01);
    const m = comp(M.clone(), T(x, r + camada * 0.07, 0), RY((rnd() - 0.5) * 0.4), RZ(Math.PI / 2), RX(Math.PI / 2));
    acc.add(new THREE.CylinderGeometry(r, r, comprimento, 16), mat.pergaminho, m);
    if (rnd() < 0.6) acc.add(new THREE.TorusGeometry(r + 0.002, 0.004, 4, 20), fita, comp(m.clone(), RX(Math.PI / 2)));
  }
}

function livros(acc, mat, M, rnd) {
  const n = 2 + Math.floor(rnd() * 3);
  let y = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.22 + rnd() * 0.08, h = 0.04 + rnd() * 0.03, d = 0.16 + rnd() * 0.06;
    const m = comp(M.clone(), T(0, y + h / 2, 0), RY((rnd() - 0.5) * 0.5));
    acc.add(new THREE.BoxGeometry(w, h, d), mat.couro, m);
    // as páginas passam 2 mm da capa na borda (+x) e na frente (+z): rentes, as duas faces
    // ficariam no mesmo plano e cintilariam (z-fighting)
    acc.add(new THREE.BoxGeometry(w - 0.012, h - 0.012, d - 0.004), mat.pergaminho, comp(m.clone(), T(0.008, 0, 0.004)));
    y += h;
  }
}
