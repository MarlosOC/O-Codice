// A constelação do Observatório: cada assunto de uma era é uma estrela (núcleo, halo e raios
// de difração na cor da categoria, cintilando), cada laço um fio fino e calmo, com um toque da
// cor do grupo do tipo e mais transparente do lado mais longe da câmera. De tempos em tempos
// um pulso de luz percorre um fio e a estrela de chegada dá um clarão.
// A posição vem da física do app (teia-fisica.js), passada para metros em volta do centro;
// depois de assentada, a nuvem "respira". Tudo instanciado: um draw call para as estrelas
// (e as cabeças dos pulsos), outro para os fios.
//
// Escolher uma estrela acende os fios dela como raios ciano (com mais pulsos) e apaga o
// resto; as achadas na busca brilham mais; laços confirmados são tecidos de uma ponta à outra
// e a física volta a trabalhar até a nuvem se rearrumar.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { categoria, corDoTipo, ehPJ, PJ_ESCALA } from './modelo.js';
import { criarGrafo, FISICA } from './teia-fisica.js';
import { fatorDeTamanho, medirNuvem, comprimir, respiracao, duracaoDoPulso } from './constelacao-forma.js';
import { marcarBrilho } from './obs-brilho.js';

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
  attribute vec3 iEstado;  // clarão, brilho, escala
  uniform float uAlturaTela, uPixelMin, uExtensao, uTempo, uCintilar, uVisivel;
  varying vec2 vUv;
  varying vec3 vCor;
  varying float vPx, vBrilho, vRaios, vClarao;
  void main() {
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    float dist = max(-mv.z, 0.05);
    float pxPorM = projectionMatrix[1][1] * uAlturaTela * 0.5 / dist;
    float tam = iDados.x * iEstado.z;
    float raioPx = tam * pxPorM;
    // longe, a estrela não encolhe abaixo de uPixelMin: cresce no mundo e esmaece (mesma energia)
    float aumento = max(1.0, uPixelMin / raioPx);
    float clarao = iEstado.x;
    float raio = tam * aumento * (1.0 + 0.45 * clarao);
    mv.xy += position.xy * raio * uExtensao;
    vUv = position.xy * uExtensao * (1.0 + 0.45 * clarao);
    vPx = raio * pxPorM; // px por unidade de vUv
    // cintilar: senos de frequências sem relação entre si (parece aleatório)
    float s = iDados.y;
    float c = 0.55 * sin(uTempo * (1.7 + s * 2.3) + s * 61.0) * sin(uTempo * (0.61 + s * 0.8) + s * 17.0)
            + 0.45 * sin(uTempo * (4.3 + s * 3.7) + s * 29.0) * sin(uTempo * (0.37 + s) + s * 5.0);
    vBrilho = uVisivel * iEstado.y * (1.0 + uCintilar * c) / (aumento * aumento) * (1.0 + 1.8 * clarao);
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
  attribute vec3 iEstado;  // realce (raio ciano), apagado, tecido (0..1, de A para B; 1..2: novo, acalmando)
  uniform vec2 uTela;      // px
  uniform float uLargura, uLarguraRealce, uPerto;
  varying float vLado, vU, vProf, vComp, vLarg;
  varying vec4 vCor;
  varying vec2 vPulso;
  varying vec3 vEstado;
  void main() {
    vec3 a = (modelViewMatrix * vec4(iA, 1.0)).xyz;
    vec3 b = (modelViewMatrix * vec4(iB, 1.0)).xyz;
    // recorta o que fica atrás do plano próximo da câmera (e o que ainda não foi tecido)
    float zc = -uPerto * 1.5;
    if ((a.z > zc && b.z > zc) || iEstado.z <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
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
    // com pulso (ou sendo tecido), o fio fica mais largo para caber o brilho suave
    float larg = uLargura + iEstado.x * uLarguraRealce;
    float meia = larg * 0.5 + 1.0 + ((iPulso.x >= 0.0 || iEstado.z != 1.0) ? 3.0 : 0.0);
    bool fim = position.x > 0.5;
    vec4 c = fim ? cb : ca;
    c.xy += n * position.y * meia * 2.0 / uTela * c.w;
    vLado = position.y * meia;
    vU = fim ? tb : ta;
    vProf = fim ? -b.z : -a.z;
    vComp = length(iB - iA);
    vLarg = larg;
    vCor = iCor;
    vPulso = iPulso;
    vEstado = iEstado;
    gl_Position = c;
  }`;

const FRAG_FIO = /* glsl */ `
  uniform float uAlfaPerto, uAlfaLonge, uPulsoBrilho, uCauda, uApagado, uRealceBrilho, uVisivel;
  uniform vec2 uPertoLonge;
  uniform vec3 uPulsoCor, uRealceCor;
  varying float vLado, vU, vProf, vComp, vLarg;
  varying vec4 vCor;
  varying vec2 vPulso;
  varying vec3 vEstado;
  void main() {
    // sendo tecido: só até a frente, que brilha
    float tecido = min(vEstado.z, 1.0);
    float novo = max(vEstado.z - 1.0, 0.0);
    if (vU > tecido) discard;
    float cobre = clamp(vLarg * 0.5 + 0.5 - abs(vLado), 0.0, 1.0);
    float k = smoothstep(uPertoLonge.x, uPertoLonge.y, vProf);
    vec3 cor = vCor.rgb * vCor.a * mix(uAlfaPerto, uAlfaLonge, k);
    // raio ciano: forte e quase sem esmaecer com a distância
    cor = mix(cor, uRealceCor * uRealceBrilho * mix(1.0, 0.7, k), vEstado.x);
    cor *= mix(1.0, uApagado, vEstado.y);
    float largo = exp(-vLado * vLado / 2.2);
    vec3 brilho = vec3(0.0);
    if (tecido < 1.0) {
      float frente = (tecido - vU) * vComp; // m atrás da frente
      brilho += uRealceCor * uRealceBrilho * 2.5 * (exp(-frente * frente / 0.004) + 0.35 * exp(-frente / 0.3)) * largo;
    }
    // recém-tecido: um halo ciano em todo o fio, que se apaga com o acalmar
    brilho += uRealceCor * uRealceBrilho * 0.9 * novo * largo;
    if (vPulso.x >= 0.0) {
      float u = vPulso.y > 0.0 ? vU : 1.0 - vU;
      float atras = (vPulso.x - u) * vComp; // m atrás da cabeça do pulso
      float cabeca = exp(-atras * atras / 0.0016);
      float cauda = atras > 0.0 ? exp(-atras / uCauda) : 0.0;
      // um cometa curto: brilho suave em volta do fio, mais forte na cabeça
      brilho += uPulsoCor * uPulsoBrilho * (cabeca + 0.45 * cauda) * mix(1.0, 0.55, k) * largo;
    }
    gl_FragColor = vec4((cor * cobre + brilho) * uVisivel, 1.0);
  }`;

// ---------------------------------------------------------------- a constelação
/** teia: { nos: [{ id, name, category, pj? }], arestas: [{ a, b, tipo }] } (teia-dados.js) */
// posicoes (opcional): Map(id -> [x, y, z]) da física de uma constelação anterior
// (posicoesFisicas()): as estrelas que continuam começam onde estavam, e só as novas sorteiam
// lugar. Assim, refazer a constelação com os dados novos não embaralha o céu.
export function criarConstelacao(teia, { semente = 20261210, posicoes = null } = {}) {
  const C = CONFIG.observatorio.constelacao;
  const E = C.estrela, F = C.fio, P = C.pulso, RS = C.respirar, S = C.selecao, T = C.tecer;
  const centro = new THREE.Vector3(...CONFIG.observatorio.centro);
  const grupo = new THREE.Group();
  grupo.name = 'constelacao';
  const rnd = sementes(semente);

  const nos = teia.nos;
  const ids = nos.map((e) => e.id);
  const n = ids.length;
  const indice = new Map(ids.map((id, k) => [id, k]));
  const arestas = teia.arestas.filter((a) => indice.has(a.a) && indice.has(a.b)).map((a) => ({ ...a }));
  const lacos = arestas.map((a) => [indice.get(a.a), indice.get(a.b)]);
  const grafo = criarGrafo(rnd);
  if (posicoes?.size) {
    // o grafo guarda as posições dos ids que já conhecia (teia-fisica.reconstruir)
    grafo.ids = [...posicoes.keys()];
    grafo.pos = new Float64Array(grafo.ids.flatMap((id) => posicoes.get(id)));
  }
  grafo.reconstruir(ids, arestas.map((a) => [a.a, a.b]));
  // fios que saem de cada estrela (índices em arestas)
  let fiosDe = [];
  const refazerVizinhos = () => {
    fiosDe = Array.from({ length: n }, () => []);
    lacos.forEach(([a, b], k) => {
      fiosDe[a].push(k);
      fiosDe[b].push(k);
    });
  };
  refazerVizinhos();

  // ---------------------------------------------- estrelas (+ as cabeças dos pulsos)
  const cabecas = Math.max(P.maximo, P.maximoSelecao);
  const total = n + cabecas;
  const geoE = new THREE.InstancedBufferGeometry();
  const plano = new THREE.PlaneGeometry(2, 2);
  geoE.index = plano.index;
  geoE.setAttribute('position', plano.getAttribute('position'));
  const pos = new Float32Array(total * 3);
  const cor = new Float32Array(total * 3);
  const dadosE = new Float32Array(total * 3);
  const estado = new Float32Array(total * 3);
  const semEstrela = new Float32Array(n);
  const c = new THREE.Color();
  const hsl = {};
  nos.forEach((e, i) => {
    c.set(categoria(e.category).cor).getHSL(hsl);
    c.setHSL(hsl.h, Math.min(1, hsl.s * E.saturacao), hsl.l);
    cor.set([c.r, c.g, c.b], 3 * i);
    semEstrela[i] = rnd();
    estado.set([0, 1, 1], 3 * i);
  });
  c.set(P.cor);
  for (let k = n; k < total; k++) {
    cor.set([c.r, c.g, c.b], 3 * k);
    dadosE.set([P.tamanho, rnd(), 0], 3 * k);
    estado.set([0, 0, 1], 3 * k);
  }
  const atPos = new THREE.InstancedBufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const atEstado = new THREE.InstancedBufferAttribute(estado, 3).setUsage(THREE.DynamicDrawUsage);
  const atDados = new THREE.InstancedBufferAttribute(dadosE, 3);
  // tamanho pelo número de laços (muda quando um laço novo é tecido)
  function tamanhos() {
    const graus = new Uint16Array(n);
    for (const [a, b] of lacos) {
      graus[a]++;
      graus[b]++;
    }
    nos.forEach((e, i) => dadosE.set([E.tamanho * fatorDeTamanho(graus[i], ehPJ(e), E, PJ_ESCALA), semEstrela[i], 1], 3 * i));
    atDados.needsUpdate = true;
  }
  tamanhos();
  geoE.setAttribute('iPos', atPos);
  geoE.setAttribute('iCor', new THREE.InstancedBufferAttribute(cor, 3));
  geoE.setAttribute('iDados', atDados);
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
      uVisivel: { value: 1 },
    },
    vertexShader: VERT_ESTRELA,
    fragmentShader: FRAG_ESTRELA,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  // a constelação brilha (bloom seletivo): marca no alfa a luz que soma
  marcarBrilho(matE, CONFIG.observatorio.pos.mascara.constelacao, { coberturaPeloBrilho: true });
  const estrelas = new THREE.Mesh(geoE, matE);
  estrelas.name = 'estrelas';
  estrelas.frustumCulled = false;
  estrelas.renderOrder = 6;
  estrelas.raycast = () => {}; // a escolha da estrela é feita por projeção (estrelaEm)

  // ---------------------------------------------- fios (com folga para os laços novos)
  const geoF = new THREE.InstancedBufferGeometry();
  geoF.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3));
  geoF.setIndex([0, 2, 1, 1, 2, 3]);
  let capacidade = 0;
  let fA, fB, fCor, fPulso, fEstado, acalmando, atA, atB, atCor, atPulso, atEstadoF;
  const base = new THREE.Color(F.cor);
  function corDoFio(tipo, k) {
    c.set(corDoTipo(tipo));
    const t = base.clone().lerp(c, F.tom);
    fCor.set([t.r, t.g, t.b, F.brilho], 4 * k);
  }
  function alocarFios(cap) {
    const velhos = capacidade ? { fCor, fEstado, acalmando } : null;
    capacidade = cap;
    fA = new Float32Array(cap * 3);
    fB = new Float32Array(cap * 3);
    fCor = new Float32Array(cap * 4);
    fPulso = new Float32Array(cap * 2).fill(-1);
    fEstado = new Float32Array(cap * 3);
    acalmando = new Float32Array(cap); // o ciano que sobra do tecer, por fio (decai)
    for (let k = 0; k < cap; k++) fEstado[3 * k + 2] = 1;
    if (velhos) {
      fCor.set(velhos.fCor);
      fEstado.set(velhos.fEstado);
      acalmando.set(velhos.acalmando);
    }
    atA = new THREE.InstancedBufferAttribute(fA, 3).setUsage(THREE.DynamicDrawUsage);
    atB = new THREE.InstancedBufferAttribute(fB, 3).setUsage(THREE.DynamicDrawUsage);
    atCor = new THREE.InstancedBufferAttribute(fCor, 4);
    atPulso = new THREE.InstancedBufferAttribute(fPulso, 2).setUsage(THREE.DynamicDrawUsage);
    atEstadoF = new THREE.InstancedBufferAttribute(fEstado, 3).setUsage(THREE.DynamicDrawUsage);
    for (const [nome, at] of [['iA', atA], ['iB', atB], ['iCor', atCor], ['iPulso', atPulso], ['iEstado', atEstadoF]]) {
      geoF.deleteAttribute(nome);
      geoF.setAttribute(nome, at);
    }
  }
  alocarFios(arestas.length + 32);
  arestas.forEach((a, k) => corDoFio(a.tipo, k));
  geoF.instanceCount = arestas.length;
  const matF = new THREE.ShaderMaterial({
    uniforms: {
      uTela: { value: new THREE.Vector2(1920, 1080) },
      uLargura: { value: F.largura },
      uLarguraRealce: { value: S.realceLargura },
      uPerto: { value: CONFIG.observatorio.camera.perto },
      uAlfaPerto: { value: F.alfaPerto },
      uAlfaLonge: { value: F.alfaLonge },
      uPertoLonge: { value: new THREE.Vector2(4, 10) },
      uPulsoCor: { value: new THREE.Color(P.cor) },
      uPulsoBrilho: { value: P.brilho },
      uCauda: { value: P.cauda },
      uApagado: { value: S.fiosApagados },
      uRealceCor: { value: new THREE.Color(S.realceCor) },
      uRealceBrilho: { value: S.realceBrilho },
      uVisivel: { value: 1 },
    },
    vertexShader: VERT_FIO,
    fragmentShader: FRAG_FIO,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  marcarBrilho(matF, CONFIG.observatorio.pos.mascara.constelacao, { coberturaPeloBrilho: true });
  const fios = new THREE.Mesh(geoF, matF);
  fios.name = 'fios';
  fios.frustumCulled = false;
  fios.renderOrder = 5;
  fios.raycast = () => {};
  grupo.add(fios, estrelas);

  // ---------------------------------------------- física -> metros
  const mundo = new Float32Array(n * 3); // posição de cada estrela na sala (sem a respiração)
  let escala = null;
  const cS = [0, 0, 0];
  // herdando o lugar da maioria das estrelas, a física começa morna, como ao tecer um laço
  const herdadas = posicoes ? ids.filter((id) => posicoes.has(id)).length : 0;
  let passos = herdadas > n / 2 ? T.reaquecer : 0;
  let assentada = n < 2;

  const fisica = { ...FISICA, limite: C.limite };
  function simular(k, orcamentoMs = Infinity) {
    const t0 = performance.now();
    for (let i = 0; i < k && !assentada; i++) {
      // resfriamento: o passo máximo cai até zero entre resfriarDepoisDe e passosMax
      const frio = Math.min(1, Math.max(0, (passos - C.resfriarDepoisDe) / (C.passosMax - C.resfriarDepoisDe)));
      fisica.forcaMax = FISICA.forcaMax * (1 - frio * frio * (3 - 2 * frio)) + 0.02;
      const mov = grafo.passo(fisica);
      passos++;
      if (mov < C.assentada || passos >= C.passosMax) assentada = true;
      if (performance.now() - t0 > orcamentoMs) break;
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

  // ---------------------------------------------- seleção, busca, tecer
  let escolhida = -1;
  let sobre = -1; // sob o cursor
  let achadas = new Set();
  const tecendo = []; // { laco, atraso, t }

  function atualizarEstados(dt) {
    const k = 1 - Math.exp(-S.transicao * dt);
    const vizinhas = new Set();
    if (escolhida >= 0) for (const f of fiosDe[escolhida]) for (const i of lacos[f]) vizinhas.add(i);
    for (let i = 0; i < n; i++) {
      let b = 1, s = 1;
      if (escolhida >= 0) {
        b = i === escolhida ? S.brilho : vizinhas.has(i) ? S.vizinhas : S.apagadas;
        if (i === escolhida) s = S.escala;
      }
      if (achadas.has(i)) b = Math.max(b, S.busca);
      if (i === sobre && i !== escolhida) b = Math.max(b, 1.35);
      estado[3 * i + 1] += (b - estado[3 * i + 1]) * k;
      estado[3 * i + 2] += (s - estado[3 * i + 2]) * k;
      estado[3 * i] = Math.max(0, estado[3 * i] - dt / P.clarao);
    }
    // fios sendo tecidos: um depois do outro; prontos, as duas estrelas dão um clarão
    const emTecelagem = new Set();
    for (let j = tecendo.length - 1; j >= 0; j--) {
      const t = tecendo[j];
      t.t += dt;
      const u = Math.min(1, Math.max(0, (t.t - t.atraso) / T.duracao));
      fEstado[3 * t.laco + 2] = u <= 0 ? 0 : 1 - (1 - u) ** 2;
      if (u > 0) acalmando[t.laco] = 1;
      emTecelagem.add(t.laco);
      if (u >= 1) {
        const [a, b] = lacos[t.laco];
        estado[3 * a] = estado[3 * b] = 1;
        tecendo.splice(j, 1);
      }
    }
    // os fios da escolhida viram raios ciano; os tecidos ficam ciano e se acalmam aos poucos
    const doEscolhido = escolhida >= 0 ? new Set(fiosDe[escolhida]) : null;
    // enquanto há fios novos em ciano, os outros recuam, para que os novos se vejam
    let novos = 0;
    for (let f = 0; f < arestas.length; f++) {
      if (acalmando[f] > 0 && !emTecelagem.has(f)) acalmando[f] = Math.max(0, acalmando[f] - dt / T.acalmar);
      novos = Math.max(novos, acalmando[f]);
    }
    const recuo = T.recuo * Math.min(1, novos * 2);
    for (let f = 0; f < arestas.length; f++) {
      const r = Math.max(doEscolhido?.has(f) ? 1 : 0, acalmando[f]);
      const ap = acalmando[f] > 0 ? 0 : doEscolhido && !doEscolhido.has(f) ? 1 : recuo;
      fEstado[3 * f] += (r - fEstado[3 * f]) * (r > fEstado[3 * f] ? Math.min(1, k * 2) : k);
      fEstado[3 * f + 1] += (ap - fEstado[3 * f + 1]) * k;
      if (!emTecelagem.has(f) && fEstado[3 * f + 2] >= 1) fEstado[3 * f + 2] = 1 + acalmando[f];
    }
    atEstadoF.needsUpdate = true;
  }

  // ---------------------------------------------- pulsos
  const pulsos = []; // { laco, sentido, t, duracao, cabeca }
  let espera = 0.4;
  const livres = Array.from({ length: cabecas }, (_, k) => n + k);

  function soltarPulso() {
    if (!lacos.length || !livres.length) return;
    // com uma estrela escolhida, só nos fios dela
    const candidatos = escolhida >= 0 ? fiosDe[escolhida] : null;
    if (candidatos && !candidatos.length) return;
    const k = candidatos ? candidatos[Math.floor(rnd() * candidatos.length)] : Math.floor(rnd() * lacos.length);
    if (pulsos.some((p) => p.laco === k) || fEstado[3 * k + 2] !== 1) return;
    const [ia, ib] = lacos[k];
    const comp = Math.hypot(pos[3 * ib] - pos[3 * ia], pos[3 * ib + 1] - pos[3 * ia + 1], pos[3 * ib + 2] - pos[3 * ia + 2]);
    // com uma escolhida, a maioria sai dela
    let sentido = rnd() < 0.5 ? 1 : -1;
    if (candidatos && rnd() < 0.7) sentido = ia === escolhida ? 1 : -1;
    pulsos.push({ laco: k, sentido, t: 0, duracao: duracaoDoPulso(comp, P), cabeca: livres.pop() });
  }

  function atualizarPulsos(dt) {
    espera -= dt;
    const maximo = escolhida >= 0 ? P.maximoSelecao : P.maximo;
    const intervalo = escolhida >= 0 ? P.intervaloSelecao : P.intervalo;
    if (espera <= 0) {
      if (pulsos.length < maximo) soltarPulso();
      espera = intervalo[0] + rnd() * (intervalo[1] - intervalo[0]);
    }
    fPulso.fill(-1);
    for (let j = pulsos.length - 1; j >= 0; j--) {
      const p = pulsos[j];
      p.t += dt;
      const u = p.t / p.duracao;
      const [ia, ib] = lacos[p.laco];
      if (u >= 1) {
        estado[3 * (p.sentido > 0 ? ib : ia)] = 1; // clarão na estrela de chegada
        estado[3 * p.cabeca + 1] = 0;
        livres.push(p.cabeca);
        pulsos.splice(j, 1);
        continue;
      }
      fPulso[2 * p.laco] = u;
      fPulso[2 * p.laco + 1] = p.sentido;
      const s = p.sentido > 0 ? u : 1 - u;
      for (let k = 0; k < 3; k++) pos[3 * p.cabeca + k] = pos[3 * ia + k] + (pos[3 * ib + k] - pos[3 * ia + k]) * s;
      // acende e apaga nas pontas, para não "estourar" dentro das estrelas
      estado[3 * p.cabeca + 1] = P.brilhoCabeca * Math.min(1, u * 6, (1 - u) * 6) * (escolhida >= 0 ? 1.3 : 1);
    }
    atPulso.needsUpdate = true;
  }

  // ---------------------------------------------- aparecer e sumir
  let visivel = 1, visivelAlvo = 1;
  function atualizarVisibilidade(dt) {
    const p = dt / C.sumir;
    visivel = visivelAlvo > visivel ? Math.min(visivelAlvo, visivel + p) : Math.max(visivelAlvo, visivel - p);
    const v = visivel * visivel * (3 - 2 * visivel);
    matE.uniforms.uVisivel.value = matF.uniforms.uVisivel.value = v;
    grupo.visible = v > 0.001;
  }

  // ---------------------------------------------- por quadro
  const camPos = new THREE.Vector3();
  function atualizar(dt, tempo, camera) {
    simular(C.passosPorQuadro, C.orcamentoMs);
    paraOMundo(dt);
    // respiração: a nuvem inteira se expande e recolhe de leve, e cada estrela oscila
    const resp = 1 + RS.escala * Math.sin((tempo * 2 * Math.PI) / RS.periodo);
    for (let i = 0; i < n; i++) {
      const o = respiracao(tempo, semEstrela[i], RS.amplitude);
      for (let k = 0; k < 3; k++) pos[3 * i + k] = centro.getComponent(k) + mundo[3 * i + k] * resp + o[k];
    }
    for (let k = 0; k < lacos.length; k++) {
      const [ia, ib] = lacos[k];
      fA.set(pos.subarray(3 * ia, 3 * ia + 3), 3 * k);
      fB.set(pos.subarray(3 * ib, 3 * ib + 3), 3 * k);
    }
    atualizarPulsos(dt);
    atualizarEstados(dt);
    atualizarVisibilidade(dt);
    atPos.needsUpdate = atA.needsUpdate = atB.needsUpdate = atEstado.needsUpdate = true;
    matE.uniforms.uTempo.value = tempo;
    // a transparência dos fios vai do lado da nuvem mais perto da câmera ao mais longe
    camera.getWorldPosition(camPos);
    const dc = camPos.distanceTo(centro);
    matF.uniforms.uPertoLonge.value.set(Math.max(0.1, dc - C.raio), dc + C.raio);
  }

  // ---------------------------------------------- escolher pela tela
  const v = new THREE.Vector3();
  /** Estrela sob o ponto (px da janela), ou -1: a de centro mais perto do cursor, dentro de
   *  raioPx (ou do tamanho dela na tela, se maior), com um tanto de preferência pela mais perto
   *  da câmera. */
  function estrelaEm(x, y, camera, raioPx = S.raioPx) {
    let melhor = -1, nota = Infinity;
    camera.getWorldPosition(camPos);
    const l = window.innerWidth, a = window.innerHeight;
    const foco = camera.projectionMatrix.elements[5] * a * 0.5; // px por m a 1 m
    for (let i = 0; i < n; i++) {
      v.fromArray(pos, 3 * i);
      const dist = v.distanceTo(camPos);
      v.project(camera);
      if (v.z > 1 || v.z < -1) continue;
      const d = Math.hypot((v.x + 1) / 2 * l - x, (1 - v.y) / 2 * a - y);
      const r = Math.max(raioPx, (dadosE[3 * i] * estado[3 * i + 2] * foco * 1.2) / Math.max(dist, 0.05));
      if (d > r) continue;
      const nt = d + dist * 0.5;
      if (nt < nota) {
        nota = nt;
        melhor = i;
      }
    }
    return melhor;
  }

  // ---------------------------------------------- laços novos
  /** Tece fios novos (laços confirmados): [{ a, b, tipo }] com ids de assunto. Os que já
   *  existem ganham só o tipo; a física volta a trabalhar. Devolve quantos fios são novos. */
  function tecer(novas, { atrasoInicial = 0.3 } = {}) {
    let novos = 0;
    for (const x of novas) {
      if (!indice.has(x.a) || !indice.has(x.b) || x.a === x.b) continue;
      const [a, b] = x.a < x.b ? [x.a, x.b] : [x.b, x.a];
      const j = arestas.findIndex((y) => y.a === a && y.b === b);
      if (j >= 0) {
        if (arestas[j].tipo === 'ligado' && x.tipo && x.tipo !== 'ligado') {
          arestas[j].tipo = x.tipo;
          corDoFio(x.tipo, j);
          atCor.needsUpdate = true;
        }
        continue;
      }
      if (arestas.length >= capacidade) alocarFios(capacidade * 2);
      const k = arestas.length;
      arestas.push({ a, b, tipo: x.tipo || 'ligado' });
      lacos.push([indice.get(a), indice.get(b)]);
      corDoFio(x.tipo || 'ligado', k);
      fEstado.set([1, 0, 0], 3 * k);
      tecendo.push({ laco: k, atraso: atrasoInicial + novos * T.intervalo, t: 0 });
      novos++;
    }
    if (!novos) return 0;
    atCor.needsUpdate = true;
    geoF.instanceCount = arestas.length;
    refazerVizinhos();
    tamanhos();
    grafo.reconstruir(ids, arestas.map((a) => [a.a, a.b]));
    // a física recomeça morna (sem o empurrão inicial forte) e esfria de novo
    passos = Math.min(passos, T.reaquecer);
    assentada = false;
    return novos;
  }

  return {
    grupo,
    nos,
    arestas,
    n,
    atualizar,
    estrelaEm,
    /** posição atual (com a respiração) da estrela i */
    posicaoDe(i, alvo = new THREE.Vector3()) {
      return alvo.fromArray(pos, 3 * i);
    },
    indiceDe: (id) => indice.get(id) ?? -1,
    /** posições na física (para a próxima constelação da mesma era começar delas) */
    posicoesFisicas() {
      return new Map(ids.map((id, k) => [id, [grafo.pos[3 * k], grafo.pos[3 * k + 1], grafo.pos[3 * k + 2]]]));
    },
    vizinhasDe: (i) => [...new Set(fiosDe[i].flatMap((f) => lacos[f]))].filter((j) => j !== i),
    get escolhida() {
      return escolhida;
    },
    escolher(i) {
      escolhida = i ?? -1;
      if (escolhida >= 0) {
        estado[3 * escolhida] = 1; // clarão
        espera = 0.05;
      }
    },
    definirSobre(i) {
      sobre = i;
    },
    definirAchadas(lista) {
      achadas = new Set(lista);
    },
    tecer,
    get tecendo() {
      return tecendo.length;
    },
    /** some (0) ou aparece (1) aos poucos; imediato para capturas */
    definirVisivel(alvo, imediato = false) {
      visivelAlvo = alvo;
      if (imediato) visivel = alvo;
    },
    get visivel() {
      return visivel;
    },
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
    descartar() {
      grupo.removeFromParent();
      geoE.dispose();
      geoF.dispose();
      matE.dispose();
      matF.dispose();
    },
  };
}
