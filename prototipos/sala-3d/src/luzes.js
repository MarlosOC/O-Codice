// As três fontes de luz da sala: luar (janela, com feixe visível), vela (castiçal,
// tremulando) e ciano (passagem da Teia, cintilando). Mais uma luz ambiente fraca.
import * as THREE from 'three';
import { CONFIG } from './config.js';

// Ruído 1D suave (soma de senos incomensuráveis): barato e sem padrão visível.
export function ruido1(t, semente = 0) {
  return (
    Math.sin(t * 1.7 + semente) * 0.5 +
    Math.sin(t * 3.13 + semente * 2.1) * 0.3 +
    Math.sin(t * 7.37 + semente * 0.7) * 0.15 +
    Math.sin(t * 13.9 + semente * 3.3) * 0.05
  );
}

export function criarLuzes(cena, { contJanela, pontoChama, brilhoPassagem }) {
  const L = CONFIG.luzes;
  const S = CONFIG.sala;
  const J = CONFIG.janela;
  const P = CONFIG.passagem;
  const R = CONFIG.render;
  const xE = -S.largura / 2;
  const xD = S.largura / 2;

  // ---------------------------------------------------------------- ambiente
  const ambiente = new THREE.HemisphereLight(L.ambiente.cor, L.ambiente.chao, L.ambiente.intensidade);
  cena.add(ambiente);

  // ---------------------------------------------------------------- luar
  const dirLuz = new THREE.Vector3(...L.luar.direcao).normalize(); // de onde vem
  // Holofote estreito do lado de fora, mirando a vidraça, sem queda com a distância
  // (age como luz paralela). O cone limita a luz à janela: nada vaza por frestas.
  const xVidraca = xE - J.nicho.profundidade;
  const centroJanela = new THREE.Vector3(xVidraca, J.peitoril + (J.alturaReta + J.largura / 2) / 2, J.z);
  const luar = new THREE.SpotLight(L.luar.cor, L.luar.intensidade, 0, L.luar.angulo, L.luar.penumbra, 0);
  luar.position.copy(centroJanela).addScaledVector(dirLuz, L.luar.distancia);
  luar.target.position.copy(centroJanela).addScaledVector(dirLuz, -1);
  luar.castShadow = true;
  luar.shadow.mapSize.set(R.sombraMapaLuar, R.sombraMapaLuar);
  luar.shadow.camera.near = L.luar.distancia - 1.2;
  luar.shadow.camera.far = L.luar.distancia + 8;
  luar.shadow.bias = -0.0004;
  luar.shadow.normalBias = 0.02;
  luar.shadow.radius = R.sombraRaio * 1.5;
  cena.add(luar, luar.target);

  const feixe = criarFeixe(contJanela, xVidraca, dirLuz.clone().negate());
  cena.add(feixe.malha);

  // ---------------------------------------------------------------- vela
  const vela = new THREE.PointLight(L.vela.cor, L.vela.intensidade, L.vela.alcance, 2);
  vela.castShadow = true;
  vela.shadow.mapSize.set(R.sombraMapaVela, R.sombraMapaVela);
  vela.shadow.camera.near = 0.03;
  vela.shadow.bias = -0.003;
  vela.shadow.radius = R.sombraRaio;
  vela.position.set(0, 0.01, 0);
  pontoChama.add(vela);
  const chama = criarChama(L.vela);
  pontoChama.add(chama.grupo);

  // ---------------------------------------------------------------- ciano (passagem)
  const corCiano = new THREE.Color(P.cor);
  const ciano = new THREE.PointLight(corCiano, L.ciano.intensidade, L.ciano.alcance, 2);
  // no meio da espessura da parede, mais perto do batente de cá: acende a pedra do batente do fundo
  ciano.position.set(xD + S.espessuraParede * 0.5, P.altura * 0.5, P.z + P.largura * 0.3);
  cena.add(ciano);
  const neblinaCiano = criarNeblinaPassagem(xD, P, corCiano);
  cena.add(neblinaCiano.malha);

  // ---------------------------------------------------------------- animação
  const base = { vela: L.vela.intensidade, ciano: L.ciano.intensidade, brilho: P.intensidadeBrilho };

  // "Há laços pendentes": de tempos em tempos, uma sequência de estalos rápidos (raio).
  const RAIO = CONFIG.interacao.raio;
  const raio = { ligado: false, proximo: 0, estalos: [], realce: 0 };
  // agenda uma sequência de estalos começando em inicio
  function agendarRaio(inicio) {
    raio.proximo = inicio;
    // 2 a 4 estalos em ~0,4 s, o primeiro mais forte
    const n = 2 + Math.floor(Math.random() * 3);
    raio.estalos = Array.from({ length: n }, (_, i) => ({
      t: raio.proximo + i * (0.05 + Math.random() * 0.12),
      forca: i === 0 ? 1 : 0.35 + Math.random() * 0.6,
    }));
  }
  function intensidadeRaio(t) {
    let v = 0;
    for (const c of raio.estalos) {
      const d = t - c.t;
      if (d >= 0 && d < 0.5) v = Math.max(v, c.forca * Math.exp(-d * 18) * (0.8 + 0.2 * Math.sin(d * 140)));
    }
    return v;
  }

  function atualizar(t) {
    // vela: tremula com rajadas ocasionais
    const rajada = Math.max(0, ruido1(t * 0.35, 5.1) - 0.55) * 1.6;
    const tremor = ruido1(t * 4.2, 1.3) * 0.6 + ruido1(t * 11.0, 2.7) * 0.4;
    const fVela = 1 + L.vela.tremulacao * (tremor - rajada);
    vela.intensity = base.vela * fVela;
    chama.atualizar(t, fVela, rajada);

    // ciano: cintilação lenta + faíscas finas
    const fCiano = 1 + L.ciano.cintilacao * (ruido1(t * 1.3, 9.2) * 0.7 + ruido1(t * 9.0, 4.4) * 0.3);
    let clarao = 0;
    if (raio.ligado) {
      if (t > raio.proximo + 0.6) agendarRaio(t + RAIO.intervalo[0] + Math.random() * (RAIO.intervalo[1] - RAIO.intervalo[0]));
      clarao = intensidadeRaio(t);
    }
    // realce: quando a passagem é destacada (mouse por cima ou Espaço)
    const fDestaque = 1 + raio.realce * 0.6;
    ciano.intensity = base.ciano * fCiano * fDestaque * (1 + RAIO.forca * clarao);
    ciano.color.copy(corCiano).lerp(branco, clarao * 0.5);
    ciano.distance = L.ciano.alcance * (1 + RAIO.alcanceExtra * clarao); // o clarão chega mais longe
    brilhoPassagem.uniforms.tempo.value = t;
    brilhoPassagem.uniforms.intensidade.value = base.brilho * (0.85 + 0.15 * fCiano) * fDestaque;
    brilhoPassagem.uniforms.raio.value = clarao;
    neblinaCiano.material.uniforms.tempo.value = t;
    neblinaCiano.material.uniforms.forca.value = fCiano * fDestaque * (1 + 3 * clarao);

    feixe.material.uniforms.tempo.value = t;
  }

  const branco = new THREE.Color(0xd8fbff);
  return {
    luar, vela, ciano, ambiente, feixe, chama, atualizar,
    dirFeixe: dirLuz.clone().negate(),
    get lacosPendentes() {
      return raio.ligado;
    },
    definirLacosPendentes(v, t = 0) {
      raio.ligado = v;
      raio.estalos = [];
      if (v) agendarRaio(t + 0.4); // o primeiro raio vem logo, para o efeito ser visto
    },
    // 0..1: realce da passagem quando destacada
    realcarPassagem(v) {
      raio.realce = v;
    },
  };
}

// Volume do feixe de luar: prisma extrudado a partir do contorno da janela na direção
// da luz, com material aditivo que esmaece nas pontas, nas faces de perfil e perto do chão.
function criarFeixe(contorno, xParede, dir) {
  const F = CONFIG.luzes.feixe;
  const pts = contorno.map((p) => new THREE.Vector3(xParede, p.y, p.x));
  const centro = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
  const longe = pts.map((p) =>
    p.clone().sub(centro).multiplyScalar(F.abertura).add(centro).addScaledVector(dir, F.comprimento)
  );
  const pos = [];
  const tAttr = [];
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    const quad = [pts[i], pts[j], longe[j], pts[i], longe[j], longe[i]];
    const ts = [0, 0, 1, 0, 1, 1];
    quad.forEach((v, k) => {
      pos.push(v.x, v.y, v.z);
      tAttr.push(ts[k]);
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aT', new THREE.Float32BufferAttribute(tAttr, 1));
  geo.computeVertexNormals();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      tempo: { value: 0 },
      cor: { value: new THREE.Color(F.cor) },
      intensidade: { value: F.intensidade },
    },
    vertexShader: /* glsl */ `
      attribute float aT;
      varying float vT; varying vec3 vPos; varying vec3 vNormal;
      void main() {
        vT = aT;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vPos = w.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float tempo; uniform vec3 cor; uniform float intensidade;
      varying float vT; varying vec3 vPos; varying vec3 vNormal;
      void main() {
        vec3 V = normalize(cameraPosition - vPos);
        float faceta = pow(abs(dot(normalize(vNormal), V)), 1.4);
        float aoLongo = smoothstep(0.0, 0.2, vT) * pow(1.0 - vT, 1.5);
        float chao = smoothstep(0.0, 0.6, vPos.y);
        float raias = 0.78 + 0.22 * sin(dot(vPos, vec3(2.7, 1.3, 4.1)) + tempo * 0.25)
                           * sin(dot(vPos, vec3(-1.9, 3.7, 0.8)) - tempo * 0.18);
        gl_FragColor = vec4(cor * intensidade * faceta * aoLongo * chao * raias, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const malha = new THREE.Mesh(geo, material);
  malha.name = 'feixe-luar';
  malha.renderOrder = 2;
  malha.frustumCulled = false;
  return { malha, material, inicio: pts, fim: longe, centro };
}

// Chama da vela: núcleo e halo em sprites aditivos, com cor acima de 1 (alimenta o bloom).
function criarChama(V) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 84, 2, 32, 76, 46);
  g.addColorStop(0, 'rgba(255,255,240,1)');
  g.addColorStop(0.25, 'rgba(255,220,140,0.95)');
  g.addColorStop(0.6, 'rgba(255,140,40,0.35)');
  g.addColorStop(1, 'rgba(255,90,10,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(32, 4);
  ctx.bezierCurveTo(52, 50, 58, 92, 32, 124);
  ctx.bezierCurveTo(6, 92, 12, 50, 32, 4);
  ctx.fill();
  const texChama = new THREE.CanvasTexture(c);
  texChama.colorSpace = THREE.SRGBColorSpace;

  const h = document.createElement('canvas');
  h.width = h.height = 64;
  const hctx = h.getContext('2d');
  const hg = hctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  hg.addColorStop(0, 'rgba(255,200,120,0.8)');
  hg.addColorStop(0.3, 'rgba(255,150,60,0.25)');
  hg.addColorStop(1, 'rgba(255,120,40,0)');
  hctx.fillStyle = hg;
  hctx.fillRect(0, 0, 64, 64);
  const texHalo = new THREE.CanvasTexture(h);
  texHalo.colorSpace = THREE.SRGBColorSpace;

  const grupo = new THREE.Group();
  const nucleo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texChama, color: new THREE.Color(1, 0.85, 0.6).multiplyScalar(V.chama),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  }));
  nucleo.scale.set(0.022, 0.044, 1);
  nucleo.center.set(0.5, 0.15);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texHalo, color: new THREE.Color(1, 0.6, 0.3).multiplyScalar(V.chama * 0.12),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  }));
  halo.scale.set(0.22, 0.22, 1);
  halo.position.y = 0.012;
  grupo.add(halo, nucleo);
  grupo.position.y = -0.016;
  for (const s of [nucleo, halo]) s.raycast = () => {};

  function atualizar(t, f, rajada) {
    nucleo.scale.set(0.022 * (0.9 + 0.1 * f), 0.044 * (0.8 + 0.25 * f), 1);
    nucleo.position.x = ruido1(t * 3.0, 3.3) * 0.002 + rajada * 0.004;
    halo.material.opacity = 0.75 + 0.25 * f;
  }
  return { grupo, atualizar };
}

// Leve névoa luminosa diante da passagem, para o ciano "vazar" para a sala.
function criarNeblinaPassagem(xD, P, cor) {
  const larg = P.largura * 1.6;
  const alt = P.altura * 1.15;
  const material = new THREE.ShaderMaterial({
    uniforms: { tempo: { value: 0 }, cor: { value: cor }, forca: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float tempo; uniform vec3 cor; uniform float forca;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - vec2(0.5, 0.42)) * vec2(1.6, 1.0);
        float d = length(p);
        float v = exp(-d * d * 6.0) * 0.22 * forca;
        v *= 0.85 + 0.15 * sin(vUv.y * 30.0 + tempo * 1.7);
        gl_FragColor = vec4(cor * v, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const malha = new THREE.Mesh(new THREE.PlaneGeometry(larg, alt), material);
  malha.rotation.y = -Math.PI / 2;
  malha.position.set(xD - 0.06, alt / 2, P.z);
  malha.renderOrder = 2;
  return { malha, material };
}
