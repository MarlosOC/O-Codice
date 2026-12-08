// Livro aberto sobre a mesa: capas, lombada que dobra, duas pilhas de páginas (a espessura
// de cada uma mostra quanto já foi lido), páginas curvas junto ao vinco, folhas que viram,
// a guarda colada na capa e a fita marcadora.
//
// Tudo no sistema do livro fechado (livro-geometria.js): x = espessura (capa da frente em +x),
// y = altura, z com a lombada em +z. Assim as capas são as do próprio exemplar (mesma
// geometria e o mesmo material: o couro, o ouro e o desgaste não mudam na troca) e o livro
// deitado na mesa é só uma rotação deste sistema (leitura.js).
// Na seção transversal (folha.js): q = distância ao vinco (+ à direita do leitor, que é -z),
// h = altura acima da base das pilhas. Ponto (q, h, y) -> (base + h, y, vinco - q).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { MEDIDAS, PARTE } from './livro-geometria.js';
import { instanciaUnica } from './livros.js';
import { perfil, folha, FOLHA_PADRAO } from './folha.js';
import { texturaDePagina } from './paginas.js';

const N = FOLHA_PADRAO.segmentos;
const COURO_LISO = 6; // parte do shader do couro: sem decoração, pouco desgaste

// Recorte de uma geometria indexada: os triângulos do grupo 0 (couro) que passam no filtro.
// Os atributos são compartilhados; só o índice é novo.
function recortar(base, filtro) {
  const idx = base.index.array;
  const fim = base.groups[0].count;
  const novo = [];
  for (let i = 0; i < fim; i += 3) if (filtro(idx[i], idx[i + 1], idx[i + 2])) novo.push(idx[i], idx[i + 1], idx[i + 2]);
  const g = new THREE.BufferGeometry();
  for (const [nome, a] of Object.entries(base.attributes)) if (!(a instanceof THREE.InstancedBufferAttribute)) g.setAttribute(nome, a);
  g.setIndex(novo);
  g.addGroup(0, novo.length, 0);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// Geometria com os atributos que o shader do couro e o do papel esperam
function geometriaLivre(n) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  g.setAttribute('uvCouro', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  g.setAttribute('aParte', new THREE.BufferAttribute(new Float32Array(n), 1));
  g.setAttribute('aRelevo', new THREE.BufferAttribute(new Float32Array(n), 1));
  for (const a of Object.values(g.attributes)) a.setUsage(THREE.DynamicDrawUsage);
  return g;
}

const ACHATAR = 0.7; // normais das páginas deitadas (ver Folha.forma)

// Uma folha (ou a superfície de cima de uma pilha): faixa de (N + 1) x 2 vértices.
// Frente = página da direita (vista com a folha deitada à direita), verso = a da esquerda.
class Folha {
  constructor(base, vinco, y0, y1) {
    this.base = base;
    this.vinco = vinco;
    this.y0 = y0;
    this.y1 = y1;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const uv = new Float32Array((N + 1) * 2 * 2);
    const ind = [];
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j < 2; j++) {
        uv[(i * 2 + j) * 2] = i / N;
        uv[(i * 2 + j) * 2 + 1] = j;
      }
      if (i < N) {
        const a = i * 2, b = (i + 1) * 2, c = i * 2 + 1, d = (i + 1) * 2 + 1;
        // com q crescendo (folha deitada à direita) a frente olha para +x (para cima)
        ind.push(a, b, c, b, d, c);
      }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(ind);
    this.geometria = g;
    const papel = (lado) => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0, side: lado });
    this.frente = new THREE.Mesh(g, papel(THREE.FrontSide));
    this.verso = new THREE.Mesh(g, papel(THREE.BackSide));
    for (const m of [this.frente, this.verso]) {
      m.frustumCulled = false;
      // o raio da sala não pega as folhas; o clique na página usa raycastReal
      m.raycastReal = m.raycast.bind(m);
      m.raycast = () => {};
    }
    this.grupo = new THREE.Group();
    this.grupo.add(this.frente, this.verso);
    this.sombras(false);
  }
  // Uma folha é uma superfície aberta: no mapa de sombras, o lado de trás dela fica na mesma
  // profundidade que o da frente, e ela se sombrearia sozinha (manchas, faixas). Por isso
  // a que vira projeta sombra (nas páginas de baixo) e não recebe; as deitadas recebem e
  // não projetam (quem projeta, por elas, é o corpo da pilha, que é fechado).
  sombras(virando) {
    for (const m of [this.frente, this.verso]) {
      m.castShadow = virando;
      m.receiveShadow = !virando;
    }
  }
  // pontos da seção (q, h), elevados de "acima" (para não brigar com a superfície de baixo).
  // achatar (0..1): puxa as normais para cima. A vela, baixa e longe, bate de raspão: sem
  // isso, a subida do vinco (virada para o outro lado) fica sem luz, com um corte duro no
  // alto da curva. Papel de verdade não faz esse corte (deixa passar um pouco de luz e
  // recebe o reflexo do resto da página).
  forma(q, h, acima = 0, achatar = 0) {
    const p = this.geometria.attributes.position;
    for (let i = 0; i <= N; i++) {
      const x = this.base + h[i] + acima, z = this.vinco - q[i];
      p.setXYZ(i * 2, x, this.y0, z);
      p.setXYZ(i * 2 + 1, x, this.y1, z);
    }
    p.needsUpdate = true;
    this.geometria.computeVertexNormals();
    if (achatar > 0) {
      const n = this.geometria.attributes.normal;
      for (let i = 0; i < n.count; i++) {
        const nx = n.getX(i), nz = n.getZ(i);
        // para cima = +x do lado da frente (a normal calculada aponta para o lado da frente)
        const sinal = nx >= 0 ? 1 : -1;
        const ax = nx + (sinal - nx) * achatar, az = nz * (1 - achatar);
        const l = Math.hypot(ax, az) || 1;
        n.setXYZ(i, ax / l, n.getY(i), az / l);
      }
      n.needsUpdate = true;
    }
    this.geometria.computeBoundingSphere();
  }
  // texturas: null esconde o lado
  paginas(frente, verso) {
    this.frente.visible = !!frente;
    this.verso.visible = !!verso;
    if (frente && this.frente.material.map !== frente) {
      this.frente.material.map = frente;
      this.frente.material.needsUpdate = true;
    }
    if (verso) {
      // o verso é visto espelhado: a textura da página da esquerda vai invertida em u
      if (this.verso.material.map?.source !== verso.source) {
        const t = verso.clone();
        t.repeat.x = -1;
        t.offset.x = 1;
        t.wrapS = THREE.RepeatWrapping;
        t.needsUpdate = true;
        this.verso.material.map?.dispose();
        this.verso.material.map = t;
        this.verso.material.needsUpdate = true;
      }
    }
  }
  descartar() {
    this.geometria.dispose();
    this.frente.material.dispose();
    this.verso.material.map?.dispose();
    this.verso.material.dispose();
  }
}

// Corpo de uma pilha de páginas (cabeça, pé e a borda da frente), sob a superfície curva
function corpoDaPilha(g, q, h, base, vinco, y0, y1, lado) {
  const pos = [];
  const nor = [];
  const tri = [];
  const ponto = (qq, hh, y) => [base + hh, y, vinco - lado * qq];
  // quadrilátero a-b-c-d com a normal desejada (corrige o sentido se precisar)
  const quad = (a, b, c, d, n) => {
    const k = pos.length / 3;
    for (const p of [a, b, c, d]) {
      pos.push(...p);
      nor.push(...n);
    }
    const u = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
    const v = new THREE.Vector3(...c).sub(new THREE.Vector3(...a));
    const certo = u.cross(v).dot(new THREE.Vector3(...n)) >= 0;
    if (certo) tri.push(k, k + 1, k + 2, k, k + 2, k + 3);
    else tri.push(k, k + 2, k + 1, k, k + 3, k + 2);
  };
  for (let i = 0; i < N; i++) {
    for (const [y, ny] of [[y1, 1], [y0, -1]]) {
      quad(ponto(q[i], 0, y), ponto(q[i + 1], 0, y), ponto(q[i + 1], h[i + 1], y), ponto(q[i], h[i], y), [0, ny, 0]);
    }
  }
  quad(ponto(q[N], 0, y0), ponto(q[N], 0, y1), ponto(q[N], h[N], y1), ponto(q[N], h[N], y0), [0, 0, -lado]);
  const n = pos.length / 3;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  g.setAttribute('uvCouro', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  g.setAttribute('aParte', new THREE.BufferAttribute(new Float32Array(n).fill(PARTE.paginas), 1));
  g.setAttribute('aRelevo', new THREE.BufferAttribute(new Float32Array(n), 1));
  g.setIndex(tri);
  g.clearGroups();
  g.addGroup(0, tri.length, 0);
  g.computeBoundingSphere();
}

const suave = (t) => t * t * (3 - 2 * t);

// pecas: de livros.pecasDe(); impressor: de paginas.criarImpressor(); paginacao:
// impressor.paginar(); opcoesPagina(p): opções de desenho da página p (cursor, dica)
export function criarLivroAberto({ pecas, impressor, paginacao, renderer, opcoesPagina = () => ({}) }) {
  const L = CONFIG.leitura;
  const m = pecas.medidas;
  const P = m.paginas;
  const base = P.x0;
  const vinco = P.z1;
  const largura = P.z1 - P.z0;
  const T = P.x1 - P.x0; // espessura do miolo
  const porFolha = T / L.folhasPorVolume;
  const raiz = new THREE.Group();
  raiz.name = 'livro-aberto';

  // ---------------------------------------------------------------- capas e lombada
  const pos = pecas.geometria.attributes.position;
  const parte = pecas.geometria.attributes.aParte;
  const xFrente = P.x1, xTras = P.x0;
  const lado = (i0, i1, i2, f) => f(pos.getX(i0)) && f(pos.getX(i1)) && f(pos.getX(i2));
  const ehCapa = (i) => parte.getX(i) === PARTE.capaFrente || parte.getX(i) === PARTE.capaTras || parte.getX(i) === PARTE.bordaCapa;
  const ehLombada = (i) => parte.getX(i) === PARTE.lombada || parte.getX(i) === PARTE.cabeceira;
  const geoFrente = recortar(pecas.geometria, (a, b, c) => ehCapa(a) && ehCapa(b) && ehCapa(c) && lado(a, b, c, (x) => x >= xFrente));
  const geoTras = recortar(pecas.geometria, (a, b, c) => ehCapa(a) && ehCapa(b) && ehCapa(c) && lado(a, b, c, (x) => x <= xTras));
  const geoLombada = recortar(pecas.geometria, (a, b, c) => ehLombada(a) && ehLombada(b) && ehLombada(c));
  const couro = [pecas.couro];
  const capaTras = instanciaUnica(geoTras, couro, pecas);
  const capaFrente = instanciaUnica(geoFrente, couro, pecas);
  const lombadaOriginal = instanciaUnica(geoLombada, couro, pecas);
  raiz.add(capaTras, lombadaOriginal);

  // a capa da frente gira em volta da dobradiça (eixo y). Fechada: dobradiça no alto do
  // miolo, junto à lombada; aberta: na base, logo depois do vinco, e a capa deitada à esquerda.
  const dobradicaFechada = new THREE.Vector3(m.W / 2 - MEDIDAS.tabua, 0, m.capa.z1);
  const dobradicaAberta = new THREE.Vector3(base, 0, m.capa.z1 + 0.002);
  const pivoFrente = new THREE.Group();
  capaFrente.position.copy(dobradicaFechada).negate();
  pivoFrente.add(capaFrente);
  raiz.add(pivoFrente);

  // guardas: papel colado do lado de dentro das capas, com a margem de couro dobrado
  const virada = 0.011;
  const guardaGeo = (x, normalX) => {
    const z0 = m.capa.z0 + virada, z1 = m.capa.z1 - 0.002;
    const y0 = -m.H / 2 + virada, y1 = m.H / 2 - virada;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([x, y0, z0, x, y0, z1, x, y1, z0, x, y1, z1]), 3));
    // u: 0 na borda da frente, 1 na dobradiça (o vinco fica à direita da guarda da esquerda)
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
    g.setIndex(normalX < 0 ? [0, 1, 2, 1, 3, 2] : [0, 2, 1, 1, 2, 3]);
    g.computeVertexNormals();
    return g;
  };
  const matGuarda = (lado2) => new THREE.MeshStandardMaterial({ map: texturaDePagina(impressor.guarda(lado2), renderer), roughness: 0.95 });
  const guardaFrente = new THREE.Mesh(guardaGeo(m.W / 2 - MEDIDAS.tabua - 0.0003, -1), matGuarda('esquerda'));
  guardaFrente.receiveShadow = true;
  capaFrente.add(guardaFrente); // gira com a capa (a capa avulsa tem matriz de instância identidade)

  // lombada que dobra: faixa de couro da borda da capa de trás até a da frente
  const NL = 16;
  const geoFlex = geometriaLivre((NL + 1) * 2);
  const ind = [];
  for (let i = 0; i < NL; i++) {
    const a = i * 2, b = (i + 1) * 2;
    ind.push(a, a + 1, b, b, a + 1, b + 1);
  }
  geoFlex.setIndex(ind);
  geoFlex.addGroup(0, ind.length, 0);
  const lombadaFlex = instanciaUnica(geoFlex, couro, pecas);
  raiz.add(lombadaFlex);
  const pontoNaFrente = new THREE.Vector3(m.a, 0, m.zCentro); // ponto da capa da frente onde a lombada se prende

  // ---------------------------------------------------------------- pilhas de páginas
  const y0 = P.y0, y1 = P.y1;
  const direita = new Folha(base, vinco, y0, y1);
  const esquerda = new Folha(base, vinco, y0, y1);
  raiz.add(direita.grupo, esquerda.grupo);
  // corpos das pilhas: a geometria é refeita a cada mudança (na própria malha instanciada)
  const corpos = [1, -1].map(() => {
    const malha = instanciaUnica(new THREE.BufferGeometry(), [pecas.paginas], pecas);
    raiz.add(malha);
    return { g: malha.geometry, malha };
  });

  // ---------------------------------------------------------------- fita marcadora
  const fitaGeo = new THREE.BufferGeometry();
  const fita = new THREE.Mesh(
    fitaGeo,
    new THREE.MeshPhysicalMaterial({ color: L.fitaCor, roughness: 0.48, sheen: 1, sheenColor: 0xc04040, sheenRoughness: 0.4, side: THREE.DoubleSide })
  );
  fita.castShadow = true;
  fita.receiveShadow = true;
  fita.frustumCulled = false;
  raiz.add(fita);

  // ---------------------------------------------------------------- texturas das páginas
  const cache = new Map(); // "p:alta" -> textura
  const ordem = [];
  function textura(p, alta) {
    if (p <= 0) return null;
    const k = `${p}:${alta ? 1 : 0}`;
    let t = cache.get(k);
    if (!t) {
      const pagina = paginacao.paginas[p - 1] || null;
      t = texturaDePagina(impressor.desenhar(pagina, p, alta ? 1 : L.pagina.pxFolhear / L.pagina.pxLargura, alta ? opcoesPagina(p) : {}), renderer);
      cache.set(k, t);
      ordem.push(k);
      // guarda as últimas; as outras são descartadas (as em uso continuam no material)
      while (ordem.length > 28) {
        const velha = ordem.shift();
        const tv = cache.get(velha);
        cache.delete(velha);
        if (!emUso(tv)) tv.dispose();
      }
    }
    return t;
  }
  const emUso = (tv) => [direita, esquerda, ...folhas.map((v) => v.f)].some((f) => f.frente.material.map === tv || f.verso.material.map?.source === tv.source);

  // descarta as texturas das páginas (todas, ou só as da lista `ps`) e mostra as novas
  function esquecer(ps = null) {
    const velhas = [];
    for (const k of [...cache.keys()]) {
      if (ps !== null && !ps.includes(Number(k.split(':')[0]))) continue;
      velhas.push(cache.get(k));
      cache.delete(k);
      ordem.splice(ordem.indexOf(k), 1);
    }
    fila.length = 0;
    mostrarDupla();
    for (const tv of velhas) if (!emUso(tv)) tv.dispose();
  }

  // ---------------------------------------------------------------- clique nas páginas
  // página e ponto do canvas sob o raio: { p, x, y } (p = número da página) ou null
  const acertos = [];
  function paginaSob(raycaster) {
    if (folhas.length || abertura < 0.99) return null;
    acertos.length = 0;
    direita.frente.raycastReal(raycaster, acertos);
    if (esquerda.verso.visible) esquerda.verso.raycastReal(raycaster, acertos);
    if (!acertos.length) return null;
    acertos.sort((a, b) => a.distance - b.distance);
    const h = acertos[0];
    const esq = h.object === esquerda.verso;
    // a textura da esquerda é vista espelhada (Folha.paginas)
    const u = esq ? 1 - h.uv.x : h.uv.x;
    return { p: esq ? topoEsquerda : topoDireita, x: u * impressor.pxLargura, y: (1 - h.uv.y) * impressor.pxAltura };
  }

  // ponto do livro (no mundo) mais perto sob o raio: as páginas de cima das pilhas (que não
  // respondem ao raio comum) e o resto do livro (capas, corpos); null se não acerta nada
  const acertosP = [];
  function pontoSob(raycaster) {
    acertosP.length = 0;
    direita.frente.raycastReal(raycaster, acertosP);
    if (esquerda.verso.visible) esquerda.verso.raycastReal(raycaster, acertosP);
    raycaster.intersectObject(raiz, true, acertosP);
    if (!acertosP.length) return null;
    acertosP.sort((a, b) => a.distance - b.distance);
    return acertosP[0].point.clone();
  }

  // ---------------------------------------------------------------- estado
  let abertura = 0; // 0 fechado .. 1 aberto (capa)
  let viradas = 0; // folhas já viradas (na pilha da esquerda), em folhas do volume
  let dupla = 0; // dupla mostrada (páginas 2d e 2d + 1)
  const folhas = []; // folhas virando: { f: Folha, t, de, ate, dir, maco, ... }
  const livres = [];
  let perfilD = null, perfilE = null;
  const formaD = { ...FOLHA_PADRAO, arco: L.arcoPaginas?.direita ?? FOLHA_PADRAO.arco };
  const formaE = { ...FOLHA_PADRAO, arco: L.arcoPaginas?.esquerda ?? FOLHA_PADRAO.arco };

  function espessuras() {
    // as folhas no ar não estão em nenhuma das pilhas
    let noAr = 0;
    for (const v of folhas) noAr += v.maco;
    const eE = Math.min(T, viradas * porFolha);
    const eD = Math.max(0, T - eE - noAr * porFolha);
    return { eE, eD };
  }

  function refazerPilhas() {
    const { eE, eD } = espessuras();
    perfilD = perfil(eD, largura, formaD, N, abertura);
    perfilE = perfil(eE, largura, formaE, N, abertura);
    direita.forma(perfilD.q, perfilD.h, 0, ACHATAR);
    const qE = perfilE.q.map((v) => -v);
    esquerda.forma(qE, perfilE.h, 0, ACHATAR);
    corpoDaPilha(corpos[0].g, perfilD.q, perfilD.h, base, vinco, y0, y1, 1);
    corpoDaPilha(corpos[1].g, perfilE.q, perfilE.h, base, vinco, y0, y1, -1);
    corpos[1].malha.visible = eE > 1e-6;
    refazerFita();
  }

  function refazerFita() {
    // da cabeça ao pé, no vinco (um pouco à direita), e pendurada para fora do pé até a mesa
    const q = 0.004;
    let i = 0;
    while (i < N && perfilD.q[i + 1] < q) i++;
    const h = perfilD.h[i] + 0.0006;
    const larg = 0.0035;
    const pts = [];
    const xTopo = base + h;
    // sobre a página, da cabeça até o pé
    for (let k = 0; k <= 8; k++) pts.push([xTopo, y1 - 0.004 - ((y1 - 0.004 - y0) * k) / 8]);
    // dobra sobre a borda das folhas (r), desce rente ao pé do livro e dobra de novo (r2)
    // para ficar deitada na mesa
    const mesa = -m.W / 2 + 0.0008;
    const r = 0.004, r2 = 0.003;
    const yFora = y0 - r;
    for (let k = 1; k <= 5; k++) {
      const a = (k / 5) * (Math.PI / 2);
      pts.push([xTopo - r + Math.cos(a) * r, y0 - Math.sin(a) * r]);
    }
    if (xTopo - r - (mesa + r2) > 0.002) pts.push([mesa + r2, yFora]);
    for (let k = 1; k <= 5; k++) {
      const a = (k / 5) * (Math.PI / 2);
      pts.push([mesa + r2 - Math.sin(a) * r2, yFora - r2 + Math.cos(a) * r2]);
    }
    for (let k = 1; k <= 4; k++) pts.push([mesa, yFora - r2 - k * 0.013]);
    const posF = [];
    const uvF = [];
    pts.forEach(([x, y], k) => {
      const z = vinco - q;
      const onda = Math.sin(k * 0.9) * 0.0006;
      posF.push(x, y, z - larg / 2 + onda, x, y, z + larg / 2 + onda);
      uvF.push(0, k / pts.length, 1, k / pts.length);
    });
    const indF = [];
    for (let k = 0; k < pts.length - 1; k++) {
      const a = k * 2;
      indF.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    fitaGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(posF), 3));
    fitaGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvF), 2));
    fitaGeo.setIndex(indF);
    fitaGeo.computeVertexNormals();
  }

  // capa da frente e lombada que dobra, para a abertura atual
  const rot = new THREE.Quaternion();
  const eixoY = new THREE.Vector3(0, 1, 0);
  const tmp = new THREE.Vector3();
  function posicionarCapa() {
    const e = suave(abertura);
    const ang = Math.PI * e;
    // dobradiça: desce do alto do miolo até a base, num arco
    pivoFrente.position.lerpVectors(dobradicaFechada, dobradicaAberta, e);
    pivoFrente.position.z += Math.sin(Math.PI * e) * 0.01;
    rot.setFromAxisAngle(eixoY, -ang);
    pivoFrente.quaternion.copy(rot);
    pivoFrente.updateMatrix();
    // a lombada decorada fica até a capa começar a subir; depois, a faixa que dobra
    const fechada = abertura < 0.04;
    lombadaOriginal.visible = fechada;
    lombadaFlex.visible = !fechada;
    if (!fechada) {
      const p0 = new THREE.Vector3(-m.a, 0, m.zCentro);
      const p1 = tmp.copy(pontoNaFrente).sub(dobradicaFechada).applyQuaternion(rot).add(pivoFrente.position);
      const meio = p0.clone().add(p1).multiplyScalar(0.5);
      // bojo para fora (+z) enquanto fechado; aberto, a lombada passa rente por baixo do vinco
      const bojo = m.raioZ * 1.9 * (1 - e) + 0.003;
      const ctrl = meio.clone().add(new THREE.Vector3(0, 0, bojo));
      const p = geoFlex.attributes.position;
      const uvC = geoFlex.attributes.uvCouro;
      const pt = geoFlex.attributes.aParte;
      let arco = 0;
      let ant = null;
      for (let i = 0; i <= NL; i++) {
        const s = i / NL;
        const a = p0.clone().multiplyScalar((1 - s) ** 2).add(ctrl.clone().multiplyScalar(2 * s * (1 - s))).add(p1.clone().multiplyScalar(s * s));
        if (ant) arco += a.distanceTo(ant);
        ant = a;
        for (let j = 0; j < 2; j++) {
          const y = j ? m.H / 2 - 0.0005 : -m.H / 2 + 0.0005;
          p.setXYZ(i * 2 + j, a.x, y, a.z);
          uvC.setXY(i * 2 + j, arco, y);
          pt.setX(i * 2 + j, COURO_LISO);
        }
      }
      p.needsUpdate = true;
      uvC.needsUpdate = true;
      pt.needsUpdate = true;
      geoFlex.computeVertexNormals();
      geoFlex.computeBoundingSphere();
    }
    fita.visible = abertura > 0.98;
  }

  function mostrarDupla() {
    // superfícies paradas: a página da direita (frente) e a da esquerda (verso)
    const voando = folhas.length > 0;
    direita.paginas(textura(paginaDireita(), !voando), null);
    const pe = paginaEsquerda();
    esquerda.paginas(null, pe > 0 && espessuras().eE > 1e-6 ? textura(pe, !voando) : null);
  }
  // páginas nas pilhas agora (com folhas no ar, as de baixo delas)
  let topoDireita = 1;
  let topoEsquerda = 0;
  const paginaDireita = () => topoDireita;
  const paginaEsquerda = () => topoEsquerda;

  function definirDupla(d) {
    dupla = d;
    viradas = d;
    topoEsquerda = 2 * d;
    topoDireita = 2 * d + 1;
    refazerPilhas();
    mostrarDupla();
  }

  // começa a virar um maço de "maco" folhas: dir +1 = para frente (da direita para a
  // esquerda), -1 = para trás
  function lancar(dir, maco, duracao, alta) {
    const f = livres.pop() || new Folha(base, vinco, y0, y1);
    f.sombras(true);
    raiz.add(f.grupo);
    const v = { f, dir, maco, t: dir > 0 ? 0 : 1, duracao, alta };
    if (dir > 0) {
      // frente = a página da direita agora; verso = a última página do maço
      f.paginas(textura(topoDireita, alta), textura(topoDireita + 2 * maco - 1, alta));
      topoDireita += 2 * maco;
    } else {
      f.paginas(textura(topoEsquerda - 2 * maco + 1, alta), textura(topoEsquerda, alta));
      topoEsquerda -= 2 * maco;
      viradas -= maco;
    }
    folhas.push(v);
    refazerPilhas();
    mostrarDupla();
    return new Promise((r) => (v.fim = r));
  }

  function pousar(v) {
    folhas.splice(folhas.indexOf(v), 1);
    v.f.grupo.removeFromParent();
    livres.push(v.f);
    if (v.dir > 0) {
      viradas += v.maco;
      topoEsquerda += 2 * v.maco;
    } else {
      topoDireita -= 2 * v.maco;
    }
    refazerPilhas();
    mostrarDupla();
    v.fim();
  }

  // maços para ir de uma dupla a outra com no máximo `max` folhas visíveis
  function macos(total, max) {
    const n = Math.min(total, max);
    return Array.from({ length: n }, (_, i) => Math.floor(((i + 1) * total) / n) - Math.floor((i * total) / n));
  }

  // desenha antes (aos poucos, em atualizar) as páginas que vão passar ao folhear até "alvo"
  const fila = [];
  function preparar(alvo, max = L.maxFolhasFolheadas) {
    const total = Math.abs(alvo - dupla);
    const dir = Math.sign(alvo - dupla);
    let d = dupla;
    const ms = macos(total, max);
    const alta = ms.length === 1;
    for (const k of ms) {
      if (dir > 0) fila.push([2 * d + 1, alta], [2 * (d + k), alta]);
      else fila.push([2 * (d - k) + 1, alta], [2 * d, alta]);
      d += dir * k;
    }
    fila.push([2 * alvo, true], [2 * alvo + 1, true]);
  }

  // vira até a dupla "alvo", em no máximo `max` folhas visíveis (as outras vão em maços)
  async function irPara(alvo, { max = L.maxFolhasFolheadas, duracao = L.tempos.folhear, intervalo = L.tempos.intervaloFolhear } = {}) {
    const passos = alvo - dupla;
    if (!passos) return;
    const dir = Math.sign(passos);
    const total = Math.abs(passos);
    const lista = macos(total, max);
    const n = lista.length;
    dupla = alvo;
    const alta = n === 1;
    const promessas = [];
    for (let i = 0; i < n; i++) {
      promessas.push(lancar(dir, lista[i], n === 1 ? L.tempos.folha : duracao, alta));
      if (i < n - 1) await esperar(intervalo);
    }
    await Promise.all(promessas);
    mostrarDupla(); // em alta resolução
  }

  // espera em tempo de animação (o relógio é o atualizar(dt))
  const esperas = [];
  function esperar(s) {
    return new Promise((r) => esperas.push({ resta: s, r }));
  }

  let anima = null; // { de, ate, t, duracao, r } da capa
  function abrirCapa(alvo, duracao) {
    return new Promise((r) => {
      anima = { de: abertura, ate: alvo, t: 0, duracao, r };
    });
  }

  function atualizar(dt) {
    // páginas preparadas: no máximo ~4 ms por quadro
    const t0 = performance.now();
    while (fila.length && performance.now() - t0 < 4) {
      const [p, alta] = fila.shift();
      textura(p, alta);
    }
    for (const e of [...esperas]) {
      e.resta -= dt;
      if (e.resta <= 0) {
        esperas.splice(esperas.indexOf(e), 1);
        e.r();
      }
    }
    if (anima) {
      anima.t = Math.min(1, anima.t + dt / anima.duracao);
      abertura = anima.de + (anima.ate - anima.de) * anima.t;
      posicionarCapa();
      refazerPilhas();
      if (anima.t >= 1) {
        const r = anima.r;
        anima = null;
        r();
      }
    }
    for (const v of [...folhas]) {
      v.t += (v.dir * dt) / v.duracao;
      const t = Math.min(1, Math.max(0, v.t));
      const { q, h } = folha(t, perfilD, perfilE);
      // um pouco acima das superfícies, e mais ainda no meio da virada (as folhas do maço
      // não se cruzam)
      v.f.forma(q, h, 0.0004 + 0.0015 * Math.sin(Math.PI * t));
      if ((v.dir > 0 && v.t >= 1) || (v.dir < 0 && v.t <= 0)) pousar(v);
    }
  }

  // estado inicial: fechado, na dupla 0
  posicionarCapa();
  definirDupla(0);

  return {
    raiz,
    medidas: m,
    // centro do livro aberto (no vinco, no alto das páginas), no sistema do livro
    centroAberto: new THREE.Vector3(base + 0.004, 0, vinco),
    largura,
    get dupla() {
      return dupla;
    },
    get ocupado() {
      return folhas.length > 0 || !!anima;
    },
    abrir: (duracao = L.tempos.abrirCapa) => abrirCapa(1, duracao),
    fechar: (duracao = L.tempos.fechar) => abrirCapa(0, duracao),
    irPara,
    preparar,
    definirDupla,
    atualizar,
    paginaSob,
    pontoSob,
    // páginas novas (escrita): refaz só as texturas das páginas que mudaram (a cada tecla,
    // em geral uma) e mostra a dupla atual
    definirPaginacao(p) {
      const antes = paginacao;
      paginacao = p;
      const n = Math.max(antes.paginas.length, p.paginas.length) + 1;
      const mudaram = [];
      for (let i = 0; i < n; i++) {
        const a = antes.paginas[i], b = p.paginas[i];
        if (a !== b && JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) mudaram.push(i + 1);
      }
      // a página em branco depois da última escrita também muda de dica
      if (antes.escritas !== p.escritas) mudaram.push(antes.escritas + 1, p.escritas + 1);
      if (mudaram.length) esquecer(mudaram);
    },
    // redesenha as páginas (o cursor piscando, a dica): todas ou só as da lista
    redesenhar(...ps) {
      esquecer(ps.length ? ps : null);
    },
    descartar() {
      for (const f of [direita, esquerda, ...livres, ...folhas.map((v) => v.f)]) f.descartar();
      for (const t of cache.values()) t.dispose();
      for (const g of [geoFrente, geoTras, geoLombada, geoFlex, fitaGeo, ...corpos.map((c) => c.g)]) g.dispose();
      guardaFrente.material.map.dispose();
      guardaFrente.material.dispose();
      fita.material.dispose();
      raiz.removeFromParent();
    },
  };
}
