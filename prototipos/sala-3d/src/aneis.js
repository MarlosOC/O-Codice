// Os três anéis de latão em volta da constelação: aros largos com uma frase em runas do
// futhark antigo (runas.js) vazada no metal, cordões nas bordas e uma pátina irregular.
// Cada um gira devagar em torno do próprio eixo, e o eixo de cada um precessa mais devagar
// ainda. Nunca bloqueiam cliques: o raio do mouse os atravessa (raycast vazio).
// Quando um aro passa perto da câmera, ele some num pontilhado fino (descarte por pixel, sem
// transparência a ordenar): CONFIG.observatorio.aneisPerto. Com uma estrela escolhida, some
// também o que dos aros fica entre a câmera e ela, e logo atrás dela (o resto continua,
// mais escuro).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { transliterar, desenharRuna, larguraDe, SEPARADOR } from './runas.js';
import { aleatorio } from './texturas.js';

// Desenha a faixa: alfa (branco = metal, preto = runa vazada) e cor (pátina, filetes e o
// escuro em volta de cada runa).
function desenharFaixa(anel, semente) {
  const W = 8192;
  const H = Math.max(48, Math.round((W * anel.largura) / (2 * Math.PI * anel.raio)));
  const alfa = document.createElement('canvas');
  alfa.width = W;
  alfa.height = H;
  const ga = alfa.getContext('2d');
  ga.fillStyle = '#fff';
  ga.fillRect(0, 0, W, H);
  const cor = document.createElement('canvas');
  cor.width = W;
  cor.height = H;
  const gc = cor.getContext('2d');
  gc.fillStyle = '#c8c8c8';
  gc.fillRect(0, 0, W, H);
  // pátina: manchas mais escuras e algumas mais claras (gastas pelo toque)
  const rnd = aleatorio(semente);
  for (let i = 0; i < 420; i++) {
    const escuro = rnd() < 0.75;
    gc.fillStyle = escuro ? `rgba(40, 46, 30, ${0.05 + rnd() * 0.12})` : `rgba(255, 245, 220, ${0.05 + rnd() * 0.1})`;
    gc.beginPath();
    gc.ellipse(rnd() * W, rnd() * H, 8 + rnd() * 90, 3 + rnd() * H * 0.4, 0, 0, Math.PI * 2);
    gc.fill();
  }
  // filetes gravados junto às bordas
  gc.fillStyle = 'rgba(30, 22, 10, 0.55)';
  gc.fillRect(0, H * 0.1, W, Math.max(1, H * 0.035));
  gc.fillRect(0, H * 0.865, W, Math.max(1, H * 0.035));
  // a frase, repetida até dar a volta (com separadores entre as repetições)
  const runas = transliterar(anel.frase);
  const alt = H * 0.56;
  const espaco = alt * 0.2;
  const sequencia = [];
  let comprimento = 0;
  while (comprimento < W - alt * 3) {
    for (const r of [...runas, SEPARADOR, SEPARADOR]) {
      const l = larguraDe(r) * alt + espaco;
      if (comprimento + l > W) break;
      sequencia.push(r);
      comprimento += l;
    }
  }
  // distribui a sobra igualmente, para a emenda não aparecer
  const folga = (W - comprimento) / sequencia.length;
  const yBase = H / 2 + alt / 2;
  let x = 0;
  for (const r of sequencia) {
    // em volta: o escuro da gravação; dentro: o vazado
    gc.strokeStyle = gc.fillStyle = 'rgba(26, 18, 8, 0.9)';
    gc.lineWidth = alt * 0.24;
    gc.lineCap = gc.lineJoin = 'round';
    desenharRuna(gc, r, x + espaco / 2, yBase, alt);
    ga.strokeStyle = ga.fillStyle = '#000';
    ga.lineWidth = alt * 0.13;
    ga.lineCap = ga.lineJoin = 'round';
    desenharRuna(ga, r, x + espaco / 2, yBase, alt);
    x += larguraDe(r) * alt + espaco + folga;
  }
  const texAlfa = new THREE.CanvasTexture(alfa);
  texAlfa.anisotropy = 8;
  const texCor = new THREE.CanvasTexture(cor);
  texCor.colorSpace = THREE.SRGBColorSpace;
  texCor.anisotropy = 8;
  return { texAlfa, texCor };
}

// pontilhado: descarta uma fração uSumir dos pixels (padrão de Bayer 4x4, estável na tela)
function sumirDePerto(material, uniforme, foco) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uSumir = uniforme;
    sh.uniforms.uFocoProf = foco.prof;
    sh.uniforms.uFocoSumir = foco.sumir;
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', `uniform float uSumir, uFocoProf, uFocoSumir;
float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a) + 1.0 / 32.0; }
void main() {
  // à frente da estrela escolhida e logo atrás dela (o que fica mais longe continua)
  float frente = uFocoSumir * (1.0 - smoothstep(0.6, 1.8, vViewPosition.z - uFocoProf));
  if (max(uSumir, frente) > 0.0 && bayer4(gl_FragCoord.xy) < max(uSumir, frente)) discard;`)
      // com uma estrela escolhida, o latão escurece (o resto se apaga; os raios ciano se destacam)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
  gl_FragColor.rgb *= mix(1.0, 0.04, uFocoSumir); // (o latão ao luar é HDR: 40% ainda sairia branco)`);
  };
  material.customProgramCacheKey = () => 'anel-sumir';
}

export function criarAneis() {
  const O = CONFIG.observatorio;
  const foco = { prof: { value: 0 }, sumir: { value: 0 } };
  const M = O.materiais.latao;
  const grupo = new THREE.Group();
  grupo.name = 'aneis';
  grupo.position.set(...O.centro);
  const aneis = O.aneis.map((A, i) => {
    const { texAlfa, texCor } = desenharFaixa(A, 1000 + i * 17);
    const metal = new THREE.MeshStandardMaterial({
      color: M.cor, metalness: 0.88, roughness: M.rugosidade, map: texCor, alphaMap: texAlfa, alphaTest: 0.5,
      side: THREE.DoubleSide, envMapIntensity: 2.2,
    });
    const liso = new THREE.MeshStandardMaterial({ color: M.cor, metalness: 0.88, roughness: M.rugosidade + 0.06, envMapIntensity: 2.2 });
    const sumir = { value: 0 };
    sumirDePerto(metal, sumir, foco);
    sumirDePerto(liso, sumir, foco);
    const e = O.espessuraAnel;
    const aro = new THREE.Group();
    // faces de fora e de dentro (com as runas vazadas nas duas, alinhadas)
    const fora = new THREE.Mesh(new THREE.CylinderGeometry(A.raio, A.raio, A.largura, 512, 1, true), metal);
    const dentro = new THREE.Mesh(new THREE.CylinderGeometry(A.raio - e, A.raio - e, A.largura, 512, 1, true), metal);
    // bordas: tampas planas e cordões arredondados
    const tampa = new THREE.RingGeometry(A.raio - e, A.raio, 256, 1).rotateX(-Math.PI / 2);
    const cima = new THREE.Mesh(tampa, liso);
    cima.position.y = A.largura / 2;
    const baixo = new THREE.Mesh(tampa.clone().rotateX(Math.PI), liso);
    baixo.position.y = -A.largura / 2;
    const cordao = new THREE.TorusGeometry(A.raio - e / 2, e * 0.62, 8, 256).rotateX(Math.PI / 2);
    const c1 = new THREE.Mesh(cordao, liso);
    c1.position.y = A.largura / 2;
    const c2 = new THREE.Mesh(cordao, liso);
    c2.position.y = -A.largura / 2;
    aro.add(fora, dentro, cima, baixo, c1, c2);
    aro.traverse((m) => {
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
        m.raycast = () => {}; // nunca bloqueia o clique nas estrelas
      }
    });
    // pivô com a inclinação; o aro gira em torno do próprio eixo (y local)
    const pivo = new THREE.Group();
    const [rx, ry, rz] = A.inclinacaoGraus.map((g) => THREE.MathUtils.degToRad(g));
    pivo.rotation.set(rx, ry, rz);
    pivo.add(aro);
    // o eixo da precessão também é inclinado, e diferente em cada anel
    const precessao = new THREE.Group();
    precessao.add(pivo);
    const eixo = new THREE.Group();
    eixo.rotation.set(...(A.eixoGraus || [0, 0, 0]).map((g) => THREE.MathUtils.degToRad(g)));
    eixo.add(precessao);
    grupo.add(eixo);
    return { precessao, aro, giro: A.giro, materiais: [metal, liso], fase: i * 2.1, sumir, raio: A.raio, largura: A.largura };
  });

  const local = new THREE.Vector3();
  const frente = new THREE.Vector3();
  const inversa = new THREE.Matrix4();
  const [perto, longe] = O.aneisPerto;
  return {
    grupo,
    materiais: aneis.flatMap((a) => a.materiais),
    foco, // (para testes)
    /** distância (m) da câmera à superfície do aro mais próximo (para testes) */
    distancias: [],
    // focado: posição (mundo) da estrela escolhida, ou null
    atualizar(t, camera = null, focado = null, dt = 1 / 60) {
      for (const a of aneis) {
        a.aro.rotation.y = a.fase + t * a.giro;
        // o eixo inclinado precessa bem devagar em torno do vertical
        a.precessao.rotation.y = t * a.giro * 0.18;
      }
      if (!camera) return;
      // o que fica à frente da estrela escolhida some aos poucos (e volta ao soltá-la)
      const alvoFoco = focado ? 0.93 : 0;
      foco.sumir.value += (alvoFoco - foco.sumir.value) * (1 - Math.exp(-4 * dt));
      if (focado) {
        camera.getWorldPosition(local);
        camera.getWorldDirection(frente);
        foco.prof.value = focado.clone().sub(local).dot(frente);
      }
      grupo.updateMatrixWorld(true);
      this.distancias.length = 0;
      for (const a of aneis) {
        // a câmera no espaço do aro: distância à faixa (cilindro de raio R e altura largura)
        inversa.copy(a.aro.matrixWorld).invert();
        camera.getWorldPosition(local).applyMatrix4(inversa);
        const dr = Math.abs(Math.hypot(local.x, local.z) - a.raio);
        const dy = Math.max(0, Math.abs(local.y) - a.largura / 2);
        const d = Math.hypot(dr, dy);
        this.distancias.push(d);
        const s = 1 - THREE.MathUtils.smoothstep(d, perto, longe);
        a.sumir.value = s * 0.97; // nunca some de todo: um rastro de latão fica
      }
    },
  };
}
