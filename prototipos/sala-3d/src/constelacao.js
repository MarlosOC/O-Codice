// A constelação do Observatório: cada entrada é uma estrela (núcleo, halo e raios de
// difração na cor da categoria, cintilando), cada laço um fio fino e calmo, com um toque da
// cor do grupo do tipo e mais transparente do lado mais longe da câmera. De tempos em tempos
// um pulso de luz percorre um fio e a estrela de chegada dá um clarão.
// A posição vem da física do app (teia-fisica.js), passada para metros em volta do centro;
// depois de assentada, a nuvem "respira". Tudo instanciado: um draw call para as estrelas
// (e as cabeças dos pulsos), outro para os fios.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { categoria, corDoTipo, ehPJ, PJ_ESCALA } from './modelo.js';
import { arestasDaTeia, grausDasEntradas } from './deteccao.js';
import { criarGrafo, FISICA } from './teia-fisica.js';
import { fatorDeTamanho, medirNuvem, comprimir, respiracao, duracaoDoPulso } from './constelacao-forma.js';
import { gerarCampanha } from './teia-exemplo.js';

/** Os dados da constelação: ?dados=usuario lê a cópia em public/usuario/codice_dados.json
 *  (fora do git); ?estrelas=N gera uma campanha fictícia de N entradas; senão, a de exemplo. */
export async function carregarCampanha(params) {
  if (params.get('dados') === 'usuario') {
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}usuario/codice_dados.json`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      if (!Array.isArray(d.entries)) throw new Error('sem "entries"');
      return d;
    } catch (e) {
      console.warn(`Não consegui ler public/usuario/codice_dados.json (${e.message}); usando o exemplo.`);
    }
  }
  const n = parseInt(params.get('estrelas'), 10);
  return gerarCampanha({ n: n > 0 ? n : CONFIG.observatorio.constelacao.exemplo });
}

function sementes(s) {
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- shaders
const VERT_ESTRELA = /* glsl */ `
  attribute vec3 iPos;
  attribute vec3 iCor;
  attribute vec3 iDados;   // tamanho (m), semente, raios (0..1)
  attribute vec2 iEstado;  // clarão, brilho
  uniform float uAlturaTela, uPixelMin, uExtensao, uTempo, uCintilar;
  varying vec2 vUv;
  varying vec3 vCor;
  varying float vPx, vBrilho, vRaios, vClarao;
  void main() {
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    float dist = max(-mv.z, 0.05);
    float pxPorM = projectionMatrix[1][1] * uAlturaTela * 0.5 / dist;
    float raioPx = iDados.x * pxPorM;
    // longe, a estrela não encolhe abaixo de uPixelMin: cresce no mundo e esmaece (mesma energia)
    float aumento = max(1.0, uPixelMin / raioPx);
    float clarao = iEstado.x;
    float raio = iDados.x * aumento * (1.0 + 0.45 * clarao);
    mv.xy += position.xy * raio * uExtensao;
    vUv = position.xy * uExtensao * (1.0 + 0.45 * clarao);
    vPx = raio * pxPorM; // px por unidade de vUv
    // cintilar: senos de frequências sem relação entre si (parece aleatório)
    float s = iDados.y;
    float c = 0.55 * sin(uTempo * (1.7 + s * 2.3) + s * 61.0) * sin(uTempo * (0.61 + s * 0.8) + s * 17.0)
            + 0.45 * sin(uTempo * (4.3 + s * 3.7) + s * 29.0) * sin(uTempo * (0.37 + s) + s * 5.0);
    vBrilho = iEstado.y * (1.0 + uCintilar * c) / (aumento * aumento) * (1.0 + 1.8 * clarao);
    vRaios = iDados.z * (1.0 + 0.6 * uCintilar * c);
    vClarao = clarao;
    vCor = iCor;
    gl_Position = projectionMatrix * mv;
  }`;

const FRAG_ESTRELA = /* glsl */ `
  uniform float uNucleo, uBranco, uHalo, uRaios, uComprimento, uExtensao;
  varying vec2 vUv;
  varying vec3 vCor;
  varying float vPx, vBrilho, vRaios, vClarao;
  void main() {
    float r = length(vUv); // em raios do halo
    float nucleo = exp(-r * r / 0.018);
    float halo = exp(-r * 2.6) * 0.65 + 0.35 / (1.0 + r * r * 14.0);
    // raios de difração: cruz fina (largura em pixels), que se apaga com a distância
    float w = 0.55 / max(vPx, 1.0);
    vec2 a = abs(vUv);
    float raios = (exp(-a.y / w) * exp(-a.x * 3.0 / uComprimento) + exp(-a.x / w) * exp(-a.y * 3.0 / uComprimento)) * vRaios;
    vec3 cor = vCor * (halo * uHalo + raios * uRaios) + mix(vCor, vec3(1.0), uBranco) * nucleo * uNucleo;
    float borda = 1.0 - smoothstep(uExtensao * 0.75, uExtensao, max(a.x, a.y));
    gl_FragColor = vec4(cor * vBrilho * borda, 1.0);
  }`;

const VERT_FIO = /* glsl */ `
  attribute vec3 iA;
  attribute vec3 iB;
  attribute vec4 iCor;     // cor e brilho
  attribute vec2 iPulso;   // posição do pulso (0..1, < 0 sem pulso) e sentido (+1 de A para B)
  uniform vec2 uTela;      // px
  uniform float uLargura, uPerto;
  varying float vLado, vU, vProf, vComp;
  varying vec4 vCor;
  varying vec2 vPulso;
  void main() {
    vec3 a = (modelViewMatrix * vec4(iA, 1.0)).xyz;
    vec3 b = (modelViewMatrix * vec4(iB, 1.0)).xyz;
    // recorta o que fica atrás do plano próximo da câmera
    float zc = -uPerto * 1.5;
    if (a.z > zc && b.z > zc) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float ta = 0.0, tb = 1.0;
    vec3 a0 = a, b0 = b;
    if (a.z > zc) { ta = (zc - a0.z) / (b0.z - a0.z); a = mix(a0, b0, ta); }
    if (b.z > zc) { tb = (zc - a0.z) / (b0.z - a0.z); b = mix(a0, b0, tb); }
    vec4 ca = projectionMatrix * vec4(a, 1.0);
    vec4 cb = projectionMatrix * vec4(b, 1.0);
    vec2 sa = ca.xy / ca.w * uTela * 0.5;
    vec2 sb = cb.xy / cb.w * uTela * 0.5;
    vec2 d = sb - sa;
    float L = length(d);
    vec2 dir = L > 1e-4 ? d / L : vec2(1.0, 0.0);
    vec2 n = vec2(-dir.y, dir.x);
    // com pulso, o fio fica mais largo para caber o brilho suave do pulso
    float meia = uLargura * 0.5 + 1.0 + (iPulso.x >= 0.0 ? 3.0 : 0.0);
    bool fim = position.x > 0.5;
    vec4 c = fim ? cb : ca;
    c.xy += n * position.y * meia * 2.0 / uTela * c.w;
    vLado = position.y * meia;
    vU = fim ? tb : ta;
    vProf = fim ? -b.z : -a.z;
    vComp = length(iB - iA);
    vCor = iCor;
    vPulso = iPulso;
    gl_Position = c;
  }`;

const FRAG_FIO = /* glsl */ `
  uniform float uLargura, uAlfaPerto, uAlfaLonge, uPulsoBrilho, uCauda;
  uniform vec2 uPertoLonge;
  uniform vec3 uPulsoCor;
  varying float vLado, vU, vProf, vComp;
  varying vec4 vCor;
  varying vec2 vPulso;
  void main() {
    float cobre = clamp(uLargura * 0.5 + 0.5 - abs(vLado), 0.0, 1.0);
    float k = smoothstep(uPertoLonge.x, uPertoLonge.y, vProf);
    vec3 cor = vCor.rgb * vCor.a * mix(uAlfaPerto, uAlfaLonge, k);
    if (vPulso.x >= 0.0) {
      float u = vPulso.y > 0.0 ? vU : 1.0 - vU;
      float atras = (vPulso.x - u) * vComp; // m atrás da cabeça do pulso
      float cabeca = exp(-atras * atras / 0.0016);
      float cauda = atras > 0.0 ? exp(-atras / uCauda) : 0.0;
      // um cometa curto: brilho suave em volta do fio, mais forte na cabeça
      float largo = exp(-vLado * vLado / 2.2);
      cor = cor * cobre + uPulsoCor * uPulsoBrilho * (cabeca + 0.45 * cauda) * mix(1.0, 0.55, k) * largo;
      gl_FragColor = vec4(cor, 1.0);
      return;
    }
    gl_FragColor = vec4(cor * cobre, 1.0);
  }`;

// ---------------------------------------------------------------- a constelação
export function criarConstelacao(dados, { semente = 20261210 } = {}) {
  const C = CONFIG.observatorio.constelacao;
  const E = C.estrela, F = C.fio, P = C.pulso, RS = C.respirar;
  const centro = new THREE.Vector3(...CONFIG.observatorio.centro);
  const grupo = new THREE.Group();
  grupo.name = 'constelacao';
  const rnd = sementes(semente);

  const entradas = (dados.entries || []).filter((e) => e && e.id);
  const ids = entradas.map((e) => e.id);
  const arestas = arestasDaTeia(entradas);
  const graus = grausDasEntradas(entradas, arestas);
  const n = ids.length;
  const indice = new Map(ids.map((id, k) => [id, k]));
  const lacos = arestas.map((a) => [indice.get(a.a), indice.get(a.b)]);
  const grafo = criarGrafo(rnd);
  grafo.reconstruir(ids, arestas.map((a) => [a.a, a.b]));

  // ---------------------------------------------- estrelas (+ as cabeças dos pulsos)
  const total = n + P.maximo;
  const geoE = new THREE.InstancedBufferGeometry();
  const plano = new THREE.PlaneGeometry(2, 2);
  geoE.index = plano.index;
  geoE.setAttribute('position', plano.getAttribute('position'));
  const pos = new Float32Array(total * 3);
  const cor = new Float32Array(total * 3);
  const dadosE = new Float32Array(total * 3);
  const estado = new Float32Array(total * 2);
  const semEstrela = new Float32Array(n);
  const c = new THREE.Color();
  const hsl = {};
  entradas.forEach((e, i) => {
    c.set(categoria(e.category).cor).getHSL(hsl);
    c.setHSL(hsl.h, Math.min(1, hsl.s * E.saturacao), hsl.l);
    cor.set([c.r, c.g, c.b], 3 * i);
    semEstrela[i] = rnd();
    dadosE.set([E.tamanho * fatorDeTamanho(graus.get(e.id) || 0, ehPJ(e), E, PJ_ESCALA), semEstrela[i], 1], 3 * i);
    estado.set([0, 1], 2 * i);
  });
  c.set(P.cor);
  for (let k = n; k < total; k++) {
    cor.set([c.r, c.g, c.b], 3 * k);
    dadosE.set([P.tamanho, rnd(), 0], 3 * k);
    estado.set([0, 0], 2 * k);
  }
  const atPos = new THREE.InstancedBufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const atEstado = new THREE.InstancedBufferAttribute(estado, 2).setUsage(THREE.DynamicDrawUsage);
  geoE.setAttribute('iPos', atPos);
  geoE.setAttribute('iCor', new THREE.InstancedBufferAttribute(cor, 3));
  geoE.setAttribute('iDados', new THREE.InstancedBufferAttribute(dadosE, 3));
  geoE.setAttribute('iEstado', atEstado);
  geoE.instanceCount = total;
  const matE = new THREE.ShaderMaterial({
    uniforms: {
      uAlturaTela: { value: 1080 },
      uPixelMin: { value: E.pixelMin },
      uExtensao: { value: E.comprimentoRaios },
      uTempo: { value: 0 },
      uCintilar: { value: E.cintilar },
      uNucleo: { value: E.nucleo },
      uBranco: { value: E.branco },
      uHalo: { value: E.halo },
      uRaios: { value: E.raios },
      uComprimento: { value: E.comprimentoRaios },
    },
    vertexShader: VERT_ESTRELA,
    fragmentShader: FRAG_ESTRELA,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const estrelas = new THREE.Mesh(geoE, matE);
  estrelas.name = 'estrelas';
  estrelas.frustumCulled = false;
  estrelas.renderOrder = 6;
  estrelas.raycast = () => {}; // a escolha da estrela é feita por projeção (Fase 3)

  // ---------------------------------------------- fios
  const m = lacos.length;
  const geoF = new THREE.InstancedBufferGeometry();
  geoF.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3));
  geoF.setIndex([0, 2, 1, 1, 2, 3]);
  const fA = new Float32Array(Math.max(1, m) * 3);
  const fB = new Float32Array(Math.max(1, m) * 3);
  const fCor = new Float32Array(Math.max(1, m) * 4);
  const fPulso = new Float32Array(Math.max(1, m) * 2).fill(-1);
  const base = new THREE.Color(F.cor);
  arestas.forEach((a, k) => {
    c.set(corDoTipo(a.tipo));
    const t = base.clone().lerp(c, F.tom);
    fCor.set([t.r, t.g, t.b, F.brilho], 4 * k);
  });
  const atA = new THREE.InstancedBufferAttribute(fA, 3).setUsage(THREE.DynamicDrawUsage);
  const atB = new THREE.InstancedBufferAttribute(fB, 3).setUsage(THREE.DynamicDrawUsage);
  const atPulso = new THREE.InstancedBufferAttribute(fPulso, 2).setUsage(THREE.DynamicDrawUsage);
  geoF.setAttribute('iA', atA);
  geoF.setAttribute('iB', atB);
  geoF.setAttribute('iCor', new THREE.InstancedBufferAttribute(fCor, 4));
  geoF.setAttribute('iPulso', atPulso);
  geoF.instanceCount = m;
  const matF = new THREE.ShaderMaterial({
    uniforms: {
      uTela: { value: new THREE.Vector2(1920, 1080) },
      uLargura: { value: F.largura },
      uPerto: { value: CONFIG.observatorio.camera.perto },
      uAlfaPerto: { value: F.alfaPerto },
      uAlfaLonge: { value: F.alfaLonge },
      uPertoLonge: { value: new THREE.Vector2(4, 10) },
      uPulsoCor: { value: new THREE.Color(P.cor) },
      uPulsoBrilho: { value: P.brilho },
      uCauda: { value: P.cauda },
    },
    vertexShader: VERT_FIO,
    fragmentShader: FRAG_FIO,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fios = new THREE.Mesh(geoF, matF);
  fios.name = 'fios';
  fios.frustumCulled = false;
  fios.renderOrder = 5;
  fios.raycast = () => {};
  fios.visible = m > 0;
  grupo.add(fios, estrelas);

  // ---------------------------------------------- física -> metros
  const mundo = new Float32Array(n * 3); // posição de cada estrela na sala (sem a respiração)
  let escala = null;
  const cS = [0, 0, 0];
  let passos = 0;
  let assentada = n < 2;

  const fisica = { ...FISICA, limite: C.limite };
  function simular(k) {
    for (let i = 0; i < k && !assentada; i++) {
      // resfriamento: o passo máximo cai até zero entre resfriarDepoisDe e passosMax
      const frio = Math.min(1, Math.max(0, (passos - C.resfriarDepoisDe) / (C.passosMax - C.resfriarDepoisDe)));
      fisica.forcaMax = FISICA.forcaMax * (1 - frio * frio * (3 - 2 * frio)) + 0.02;
      const mov = grafo.passo(fisica);
      passos++;
      if (mov < C.assentada || passos >= C.passosMax) assentada = true;
    }
  }

  function paraOMundo(dt) {
    const nuvem = medirNuvem(grafo.pos);
    const alvo = C.raio / nuvem.raio;
    // escala e centro seguem a nuvem devagar: enquanto ela se arruma, nada salta
    const primeiro = escala === null;
    const a = primeiro ? 1 : 1 - Math.exp(-dt * C.seguirEscala);
    escala = primeiro ? alvo : escala + (alvo - escala) * a;
    for (let k = 0; k < 3; k++) cS[k] += (nuvem.centro[k] - cS[k]) * a;
    const lim = C.raio * 1.1;
    for (let i = 0; i < n; i++) {
      let x = (grafo.pos[3 * i] - cS[0]) * escala * C.achatamento[0];
      let y = (grafo.pos[3 * i + 1] - cS[1]) * escala * C.achatamento[1];
      let z = (grafo.pos[3 * i + 2] - cS[2]) * escala * C.achatamento[2];
      const d = Math.hypot(x, y, z);
      if (d > lim) {
        const f = comprimir(d, lim) / d;
        x *= f; y *= f; z *= f;
      }
      mundo[3 * i] = x; mundo[3 * i + 1] = y; mundo[3 * i + 2] = z;
    }
  }

  // ---------------------------------------------- pulsos
  const pulsos = []; // { laco, sentido, t, duracao, cabeca }
  let espera = 0.4;
  const livres = Array.from({ length: P.maximo }, (_, k) => n + k);

  function soltarPulso() {
    if (!m || !livres.length) return;
    const k = Math.floor(rnd() * m);
    if (pulsos.some((p) => p.laco === k)) return;
    const [ia, ib] = lacos[k];
    const comp = Math.hypot(pos[3 * ib] - pos[3 * ia], pos[3 * ib + 1] - pos[3 * ia + 1], pos[3 * ib + 2] - pos[3 * ia + 2]);
    pulsos.push({ laco: k, sentido: rnd() < 0.5 ? 1 : -1, t: 0, duracao: duracaoDoPulso(comp, P), cabeca: livres.pop() });
  }

  function atualizarPulsos(dt) {
    espera -= dt;
    if (espera <= 0) {
      if (pulsos.length < P.maximo) soltarPulso();
      espera = P.intervalo[0] + rnd() * (P.intervalo[1] - P.intervalo[0]);
    }
    fPulso.fill(-1);
    for (let j = pulsos.length - 1; j >= 0; j--) {
      const p = pulsos[j];
      p.t += dt;
      // a cabeça sai um pouco antes e chega um pouco depois do fio (a cauda entra e sai inteira)
      const u = p.t / p.duracao;
      const [ia, ib] = lacos[p.laco];
      if (u >= 1) {
        estado[2 * (p.sentido > 0 ? ib : ia)] = 1; // clarão na estrela de chegada
        estado[2 * p.cabeca + 1] = 0;
        livres.push(p.cabeca);
        pulsos.splice(j, 1);
        continue;
      }
      fPulso[2 * p.laco] = u;
      fPulso[2 * p.laco + 1] = p.sentido;
      const s = p.sentido > 0 ? u : 1 - u;
      for (let k = 0; k < 3; k++) pos[3 * p.cabeca + k] = pos[3 * ia + k] + (pos[3 * ib + k] - pos[3 * ia + k]) * s;
      // acende e apaga nas pontas, para não "estourar" dentro das estrelas
      estado[2 * p.cabeca + 1] = P.brilhoCabeca * Math.min(1, u * 6, (1 - u) * 6);
    }
    atPulso.needsUpdate = true;
  }

  // ---------------------------------------------- por quadro
  const camPos = new THREE.Vector3();
  function atualizar(dt, tempo, camera) {
    simular(C.passosPorQuadro);
    paraOMundo(dt);
    // respiração: a nuvem inteira se expande e recolhe de leve, e cada estrela oscila
    const resp = 1 + RS.escala * Math.sin((tempo * 2 * Math.PI) / RS.periodo);
    for (let i = 0; i < n; i++) {
      const o = respiracao(tempo, semEstrela[i], RS.amplitude);
      for (let k = 0; k < 3; k++) pos[3 * i + k] = centro.getComponent(k) + mundo[3 * i + k] * resp + o[k];
    }
    for (let k = 0; k < m; k++) {
      const [ia, ib] = lacos[k];
      fA.set(pos.subarray(3 * ia, 3 * ia + 3), 3 * k);
      fB.set(pos.subarray(3 * ib, 3 * ib + 3), 3 * k);
    }
    atualizarPulsos(dt);
    for (let i = 0; i < n; i++) estado[2 * i] = Math.max(0, estado[2 * i] - dt / P.clarao);
    atPos.needsUpdate = atA.needsUpdate = atB.needsUpdate = atEstado.needsUpdate = true;
    matE.uniforms.uTempo.value = tempo;
    // a transparência dos fios vai do lado da nuvem mais perto da câmera ao mais longe
    camera.getWorldPosition(camPos);
    const dc = camPos.distanceTo(centro);
    matF.uniforms.uPertoLonge.value.set(Math.max(0.1, dc - C.raio), dc + C.raio);
  }

  return {
    grupo,
    entradas,
    arestas,
    atualizar,
    /** roda a física até assentar (capturas com ?t, que congela o tempo) */
    assentarJa() {
      simular(C.passosMax);
      escala = null;
      paraOMundo(1);
    },
    redimensionar(larguraPx, alturaPx) {
      matE.uniforms.uAlturaTela.value = alturaPx;
      matF.uniforms.uTela.value.set(larguraPx, alturaPx);
    },
    get assentada() {
      return assentada;
    },
    get passos() {
      return passos;
    },
    get pulsos() {
      return pulsos.length;
    },
  };
}
