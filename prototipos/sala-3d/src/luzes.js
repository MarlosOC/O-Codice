// As três fontes de luz da sala: luar (janela, com feixe visível), vela (castiçal,
// tremulando) e ciano (passagem da Teia, cintilando). Mais o rebote do luar no chão e uma
// luz ambiente fraca.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { parametrosJanela, pontoDoRebote } from './feixe.js';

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

  // o feixe visível (volume no ar) é um passe de pós-processamento: volume.js

  // rebote do luar: luz fria e sem sombra, no ponto onde o feixe bate no chão
  const RB = L.rebote;
  const rebote = new THREE.PointLight(RB.cor, RB.intensidade, RB.alcance, RB.queda);
  rebote.position.set(...pontoDoRebote(parametrosJanela()).luz);
  cena.add(rebote);

  // ---------------------------------------------------------------- vela
  const vela = new THREE.PointLight(L.vela.cor, L.vela.intensidade, L.vela.alcance, 2);
  vela.castShadow = true;
  vela.shadow.mapSize.set(R.sombraMapaVela, R.sombraMapaVela);
  vela.shadow.camera.near = 0.1; // nada na sala chega mais perto que isso da chama (o castiçal não conta)
  // a folga cresce com o quadrado da distância: com near 0,03 e viés -0,001, a sombra dos tokens
  // começava 3 cm atrás deles e eles pareciam flutuar
  vela.shadow.bias = -0.0003;
  vela.shadow.radius = R.sombraRaio;
  vela.position.set(0, L.vela.acima, 0);
  pontoChama.add(vela);
  const chama = criarChama(L.vela);
  pontoChama.add(chama.grupo);

  // ---------------------------------------------------------------- ciano (passagem)
  const corCiano = new THREE.Color(P.cor);
  const ciano = new THREE.PointLight(corCiano, L.ciano.intensidade, L.ciano.alcance, 2);
  // no corredor, mais perto do batente de cá: acende a pedra do batente do fundo, que
  // escurece aos poucos em direção à sala
  ciano.position.set(xD + S.espessuraParede * L.ciano.fundo, P.altura * 0.5, P.z + P.largura * 0.3);
  cena.add(ciano);
  // reflexo suave na sala: um ponto fraco diante da abertura
  const CS = L.ciano.sala;
  const cianoSala = new THREE.PointLight(corCiano, CS.intensidade, CS.alcance, 2);
  cianoSala.position.set(xD - CS.recuo, P.altura * 0.45, P.z);
  cena.add(cianoSala);
  // a névoa luminosa no ar é um passe de pós-processamento: volume.js (forma em nevoa.js)
  let forcaNevoa = 1;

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
    cianoSala.intensity = CS.intensidade * fCiano * fDestaque * (1 + RAIO.forca * clarao);
    cianoSala.color.copy(ciano.color);
    cianoSala.distance = CS.alcance * (1 + RAIO.alcanceExtra * clarao);
    brilhoPassagem.uniforms.tempo.value = t;
    brilhoPassagem.uniforms.intensidade.value = base.brilho * (0.85 + 0.15 * fCiano) * fDestaque;
    brilhoPassagem.uniforms.raio.value = clarao;
    forcaNevoa = fCiano * fDestaque * (1 + 1.8 * clarao);
  }

  const branco = new THREE.Color(0xd8fbff);
  return {
    luar, rebote, vela, ciano, cianoSala, ambiente, chama, atualizar,
    // força da névoa da passagem neste instante (cintilação, destaque e raio)
    get forcaNevoa() {
      return forcaNevoa;
    },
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
  const particulas = criarParticulasDaChama(V.particulas);
  grupo.add(particulas.pontos);
  for (const s of [nucleo, halo]) s.raycast = () => {};

  function atualizar(t, f, rajada) {
    nucleo.scale.set(0.022 * (0.9 + 0.1 * f), 0.044 * (0.8 + 0.25 * f), 1);
    nucleo.position.x = ruido1(t * 3.0, 3.3) * 0.002 + rajada * 0.004;
    halo.material.opacity = 0.75 + 0.25 * f;
    particulas.atualizar(t, rajada);
  }
  return { grupo, atualizar };
}

// Partículas da chama: línguas curtas que sobem e se apagam dentro dela, e fagulhas miúdas que
// escapam mais alto. Cada uma repete o seu ciclo a partir de um sorteio fixo; o shader calcula
// a posição pelo tempo (nada é enviado à placa a cada quadro).
function criarParticulasDaChama(P) {
  const n = P.linguas + P.fagulhas;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const sorte = new Float32Array(n * 4); // fase, ritmo, direção, fagulha (0 ou 1)
  for (let i = 0; i < n; i++) sorte.set([Math.random(), 0.75 + Math.random() * 0.5, Math.random() * Math.PI * 2, i < P.linguas ? 0 : 1], i * 4);
  geo.setAttribute('sorte', new THREE.BufferAttribute(sorte, 4));
  const uniforms = {
    tempo: { value: 0 }, rajada: { value: 0 }, alturaPx: { value: 1080 },
    subida: { value: P.subida }, tamanho: { value: P.tamanho }, brilho: { value: P.brilho },
  };
  const pontos = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 sorte;
      uniform float tempo, rajada, alturaPx, subida, tamanho;
      varying vec2 vVida; // quanto já viveu (0 a 1) e se é fagulha
      void main() {
        float fagulha = sorte.w;
        // a língua vive ~0,6 s; a fagulha, ~1,4 s, e só aparece num de cada três ciclos
        float ciclo = tempo * sorte.y * mix(1.6, 0.7, fagulha) + sorte.x * 7.0;
        float vida = fract(ciclo);
        float acesa = mix(1.0, step(0.66, fract(sin(floor(ciclo) * 12.9898 + sorte.z * 78.233) * 43758.5453)), fagulha);
        float raio = mix(0.0035 * (1.0 - vida), 0.003 + 0.012 * vida, fagulha);
        float giro = sorte.z + sin(tempo * 2.3 + sorte.x * 20.0) * 0.8;
        vec3 p = vec3(cos(giro) * raio, 0.004 + vida * subida * mix(0.75, 2.4, fagulha), sin(giro) * raio);
        p.x += rajada * 0.02 * vida;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float lado = tamanho * mix(1.0 - 0.65 * vida, 0.16, fagulha) * acesa;
        gl_PointSize = lado * projectionMatrix[1][1] * alturaPx * 0.5 / max(-mv.z, 0.01);
        vVida = vec2(vida, fagulha);
      }`,
    fragmentShader: /* glsl */ `
      uniform float brilho;
      varying vec2 vVida;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d) * smoothstep(0.0, 0.12, vVida.x) * (1.0 - vVida.x);
        vec3 cor = mix(vec3(1.0, 0.72, 0.32), vec3(1.0, 0.28, 0.05), vVida.x);
        gl_FragColor = vec4(cor * a * brilho * mix(1.0, 3.0, vVida.y), 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  pontos.frustumCulled = false; // as posições estão no shader
  pontos.raycast = () => {};
  const tela = new THREE.Vector2();
  pontos.onBeforeRender = (renderer) => {
    const alvo = renderer.getRenderTarget();
    uniforms.alturaPx.value = alvo ? alvo.height : renderer.getDrawingBufferSize(tela).y;
  };
  return {
    pontos,
    atualizar(t, rajada) {
      uniforms.tempo.value = t;
      uniforms.rajada.value = rajada;
    },
  };
}
