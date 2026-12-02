// O cômodo: paredes de pedra (com a janela à esquerda e a passagem à direita),
// chão de lajes, forro de tábuas com vigas, poste de canto, tapete e teias de aranha.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import * as tex from './texturas.js';
import { materiais } from './materiais.js';
import { fiosDaTeia } from './apoios.js';
import { caixa, plano } from './geometria.js';

// Contorno de uma abertura em arco pleno (retângulo + semicírculo), no plano (u, y).
export function contornoArco(uCentro, yBase, largura, alturaReta, segmentos = 18) {
  const r = largura / 2;
  const pts = [new THREE.Vector2(uCentro - r, yBase), new THREE.Vector2(uCentro + r, yBase)];
  pts.push(new THREE.Vector2(uCentro + r, yBase + alturaReta));
  for (let i = 1; i < segmentos; i++) {
    const a = (i / segmentos) * Math.PI;
    pts.push(new THREE.Vector2(uCentro + Math.cos(a) * r, yBase + alturaReta + Math.sin(a) * r));
  }
  pts.push(new THREE.Vector2(uCentro - r, yBase + alturaReta));
  return pts;
}

// Contorno retangular (passagem de verga reta).
function contornoRetangulo(uCentro, yBase, largura, altura) {
  const r = largura / 2;
  return [
    new THREE.Vector2(uCentro - r, yBase),
    new THREE.Vector2(uCentro + r, yBase),
    new THREE.Vector2(uCentro + r, yBase + altura),
    new THREE.Vector2(uCentro - r, yBase + altura),
  ];
}

// Placa de parede com uma abertura, extrudada na espessura. A forma é desenhada em
// (u, y) e a extrusão vai para +Z local; quem chama posiciona e gira.
function placaComAbertura(uInicio, comprimento, altura, espessura, abertura, material) {
  const forma = new THREE.Shape();
  forma.moveTo(uInicio, 0);
  forma.lineTo(uInicio + comprimento, 0);
  forma.lineTo(uInicio + comprimento, altura);
  forma.lineTo(uInicio, altura);
  forma.closePath();
  forma.holes.push(new THREE.Path(abertura));
  const geo = new THREE.ExtrudeGeometry(forma, { depth: espessura, bevelEnabled: false, curveSegments: 18 });
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function criarSala() {
  const S = CONFIG.sala;
  const J = CONFIG.janela;
  const P = CONFIG.passagem;
  const mat = materiais();
  const grupo = new THREE.Group();
  grupo.name = 'sala';
  const xE = -S.largura / 2;
  const xD = S.largura / 2;
  const prof = S.frente - S.fundo;
  const zMeio = (S.frente + S.fundo) / 2;

  // chão de lajes
  const chao = new THREE.Mesh(plano(S.largura, prof), mat.chao);
  chao.rotation.x = -Math.PI / 2;
  chao.position.set(0, 0, zMeio);
  chao.receiveShadow = true;
  chao.name = 'chao';
  grupo.add(chao);

  // parede do fundo (atrás da estante) e da frente (atrás da câmera)
  const fundo = new THREE.Mesh(plano(S.largura, S.altura), mat.pedra);
  fundo.position.set(0, S.altura / 2, S.fundo);
  fundo.receiveShadow = true;
  grupo.add(fundo);
  const frente = fundo.clone();
  frente.rotation.y = Math.PI;
  frente.position.z = S.frente;
  grupo.add(frente);

  // parede esquerda (u = z do mundo): placa interna com o nicho + placa externa com a vidraça
  const N = J.nicho;
  const contNicho = contornoArco(N.z ?? J.z, N.peitoril, N.largura, N.alturaReta);
  const contJanela = contornoArco(J.z, J.peitoril, J.largura, J.alturaReta);
  const interna = placaComAbertura(S.fundo, prof, S.altura, N.profundidade, contNicho, mat.pedra);
  interna.rotation.y = -Math.PI / 2;
  interna.position.x = xE;
  const externa = placaComAbertura(S.fundo, prof, S.altura, S.espessuraParede - N.profundidade, contJanela, mat.pedra);
  externa.rotation.y = -Math.PI / 2;
  externa.position.x = xE - N.profundidade;
  grupo.add(interna, externa);

  // parede direita (u = -z do mundo), com a passagem de verga reta
  const contPassagem = contornoRetangulo(-P.z, 0, P.largura, P.altura);
  const direita = placaComAbertura(-S.frente, prof, S.altura, S.espessuraParede, contPassagem, mat.pedra);
  direita.rotation.y = Math.PI / 2;
  direita.position.x = xD;
  direita.name = 'parede-direita';
  grupo.add(direita);

  // forro de tábuas (caixa: também bloqueia o luar por cima) + vigas em profundidade
  const forro = new THREE.Mesh(plano(S.largura, prof), mat.forro);
  forro.rotation.x = Math.PI / 2;
  forro.position.set(0, S.altura, zMeio);
  forro.receiveShadow = true;
  grupo.add(forro);
  const laje = new THREE.Mesh(
    new THREE.BoxGeometry(S.largura + 2 * S.espessuraParede, 0.2, prof + 2 * S.espessuraParede),
    new THREE.MeshBasicMaterial({ color: 0 })
  );
  laje.position.set(0, S.altura + 0.11, zMeio);
  laje.castShadow = true;
  grupo.add(laje);
  const V = S.vigas;
  for (const x of V.posicoesX) {
    const viga = new THREE.Mesh(caixa(V.largura, V.altura, prof), mat.viga);
    viga.position.set(x, S.altura - V.altura / 2, zMeio);
    viga.castShadow = true;
    viga.receiveShadow = true;
    grupo.add(viga);
  }
  // viga transversal junto à parede da estante
  const transversal = new THREE.Mesh(caixa(S.largura, 0.24, 0.24), mat.viga);
  transversal.position.set(0, S.altura - 0.12, S.fundo + 0.12);
  transversal.castShadow = true;
  grupo.add(transversal);

  // poste de madeira no canto esquerdo (entre a parede de pedra e a estante)
  const poste = new THREE.Mesh(caixa(0.2, S.altura, 0.2), mat.viga);
  poste.position.set(xE + 0.1, S.altura / 2, S.fundo + 0.1);
  poste.castShadow = true;
  poste.receiveShadow = true;
  grupo.add(poste);

  // vidraça fosca, clara pelo luar (abaixo do limiar do bloom)
  const formaVidro = new THREE.Shape(contJanela.map((p) => new THREE.Vector2(-p.x, p.y)));
  const vidro = new THREE.Mesh(
    new THREE.ShapeGeometry(formaVidro, 18),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(J.corVidro).multiplyScalar(J.brilhoVidro), fog: false })
  );
  vidro.rotation.y = Math.PI / 2; // (u, y) → plano x constante, voltado para a sala
  vidro.position.x = xE - N.profundidade - 0.04;
  grupo.add(vidro);
  // caixilho: travessa e montante finos na vidraça
  const caixilho = new THREE.MeshStandardMaterial({ color: 0x1c1610, roughness: 0.9 });
  const xVid = xE - N.profundidade - 0.03;
  const montante = new THREE.Mesh(new THREE.BoxGeometry(0.03, J.alturaReta + J.largura / 2, 0.03), caixilho);
  montante.position.set(xVid, J.peitoril + (J.alturaReta + J.largura / 2) / 2, J.z);
  const travessa = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, J.largura), caixilho);
  travessa.position.set(xVid, J.peitoril + J.alturaReta * 0.55, J.z);
  grupo.add(montante, travessa);

  // corredor além da passagem (a sala da Teia), com brilho ciano
  const corredor = criarCorredor(xD + S.espessuraParede, P, mat);
  grupo.add(corredor.grupo);
  // as lajes da sala continuam pela soleira e pelo corredor (mesma textura, sem emenda):
  // com outro piso ali, a soleira virava uma linha reta de luz
  const sobrePiso = 0.03; // avança um pouco sobre o piso da sala, para não abrir fresta
  const compPiso = S.espessuraParede + P.profundidadeCorredor + sobrePiso;
  const largPiso = P.largura + 0.9;
  const geoPiso = plano(compPiso, largPiso);
  const uvPiso = geoPiso.attributes.uv;
  for (let i = 0; i < uvPiso.count; i++) {
    uvPiso.setXY(i, uvPiso.getX(i) + S.largura - sobrePiso, uvPiso.getY(i) + S.frente - (P.z + largPiso / 2));
  }
  const piso = new THREE.Mesh(geoPiso, mat.chao);
  piso.rotation.x = -Math.PI / 2;
  piso.position.set(xD - sobrePiso + compPiso / 2, 0.002, P.z);
  piso.receiveShadow = true;
  piso.name = 'piso-passagem';
  grupo.add(piso);

  // tapete
  const T = CONFIG.tapete;
  const tapete = new THREE.Mesh(new THREE.PlaneGeometry(T.largura, T.comprimento), mat.tapete);
  tapete.rotation.x = -Math.PI / 2;
  tapete.rotation.z = THREE.MathUtils.degToRad(T.rotacaoGraus);
  tapete.position.set(T.centro[0], 0.006, T.centro[1]);
  tapete.receiveShadow = true;
  tapete.name = 'tapete';
  grupo.add(tapete);

  grupo.add(criarTeias());

  return { grupo, contJanela, contPassagem, brilhoPassagem: corredor.brilho };
}

function criarCorredor(x0, P, mat) {
  const grupo = new THREE.Group();
  const larg = P.largura + 0.9;
  const alt = P.altura + 0.3;
  const prof = P.profundidadeCorredor;
  const matCaixa = mat.pedra.clone();
  matCaixa.side = THREE.BackSide;
  // o clone não leva o ajuste de shader (saturação) do material original
  matCaixa.onBeforeCompile = mat.pedra.onBeforeCompile;
  matCaixa.customProgramCacheKey = mat.pedra.customProgramCacheKey;
  const caixa = new THREE.Mesh(new THREE.BoxGeometry(prof, alt, larg), matCaixa);
  caixa.position.set(x0 + prof / 2, alt / 2, P.z);
  caixa.receiveShadow = true;
  grupo.add(caixa);

  // névoa ciano luminosa no fundo do corredor (HDR: alimenta o bloom)
  const brilho = new THREE.ShaderMaterial({
    uniforms: {
      tempo: { value: 0 },
      cor: { value: new THREE.Color(P.cor) },
      intensidade: { value: P.intensidadeBrilho },
      raio: { value: 0 }, // 0..1: clarão de "laços pendentes" (Fase 3)
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float tempo; uniform vec3 cor; uniform float intensidade; uniform float raio;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv - vec2(0.5, 0.45);
        float r = length(p * vec2(1.3, 0.8));
        float ondas = 0.5 + 0.5 * sin(16.0 * r - tempo * 2.1) * sin(6.0 * p.x + tempo * 0.9);
        float fios = pow(0.5 + 0.5 * sin(38.0 * p.y + sin(p.x * 8.0 + tempo) * 2.0), 10.0);
        float nucleo = exp(-r * r * 6.0);
        float v = nucleo * (0.7 + 0.3 * ondas) + fios * 0.25 * nucleo;
        // some antes das bordas: o fundo se dissolve na névoa, sem contorno de retângulo
        vec2 b = smoothstep(vec2(0.0), vec2(0.35), vUv) * smoothstep(vec2(0.0), vec2(0.35), 1.0 - vUv);
        v *= b.x * b.y;
        gl_FragColor = vec4(cor * v * intensidade * (1.0 + raio * 3.0), 1.0);
      }`,
    fog: false,
  });
  const fim = new THREE.Mesh(new THREE.PlaneGeometry(larg, alt), brilho);
  fim.rotation.y = -Math.PI / 2;
  fim.position.set(x0 + prof - 0.03, alt / 2, P.z);
  grupo.add(fim);
  return { grupo, brilho };
}

// Teias de aranha feitas de fios (apoios.js), cada uma presa em três pontos de
// superfícies reais: nada atravessa a estante nem fica preso no ar.
function criarTeias() {
  const S = CONFIG.sala, E = CONFIG.estante, V = S.vigas;
  const xD = S.largura / 2;
  const yViga = S.altura - 0.24; // fundo da viga transversal
  const zViga = S.fundo + 0.24; // face da viga voltada para a sala
  const xEst = E.largura / 2; // lateral direita da estante
  const zEst = S.fundo + 0.02 + E.profundidade + 0.02; // frente da cornija
  const xVigaDir = Math.max(...V.posicoesX) + V.largura / 2; // lateral da última viga
  const zPosteEst = S.fundo + 0.02 + E.profundidade + 0.04; // frente da lateral da estante
  const zBatente = CONFIG.passagem.z - CONFIG.passagem.largura / 2; // quina da passagem
  const teias = [
    // canto superior direito: quina da viga transversal com a parede, canto da estante e
    // parede (acima da verga da passagem)
    { ancoras: [[xD, yViga, zViga], [xEst, E.altura, zEst], [xD, 2.48, -2.25]], semente: 3 },
    // junto ao teto: canto parede/forro, lateral da viga e parede
    { ancoras: [[xD, S.altura, -1.5], [xVigaDir, S.altura - 0.14, -1.72], [xD, 2.78, -1.95]], semente: 8, raios: 10, voltas: 8 },
    // no pé, entre a lateral da estante, a quina do batente e o chão
    { ancoras: [[xD, 0, zBatente], [xEst, 0.42, zPosteEst], [xEst + 0.04, 0, zPosteEst + 0.06]], semente: 13, raios: 9, voltas: 7, soltos: 1 },
  ];
  const mat = new THREE.LineBasicMaterial({ color: 0x8e939c, transparent: true, opacity: 0.11, depthWrite: false });
  const grupo = new THREE.Group();
  grupo.name = "teias";
  for (const t of teias) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(fiosDaTeia(t.ancoras, tex.aleatorio(t.semente), t), 3));
    const fios = new THREE.LineSegments(geo, mat);
    fios.raycast = () => {}; // o zoom e o cursor atravessam as teias
    grupo.add(fios);
  }
  return grupo;
}
