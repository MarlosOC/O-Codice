// Livros da estante, gerados pelos dados.
//
// Geometria: uma por tema (livro-geometria.js), feita em código: capas com quinas
// arredondadas, lombada curva com nervuras, cabeceiras e páginas de bordas irregulares.
// Malhas: uma InstancedMesh por tema; todos os exemplares do tema são instâncias dela.
// Materiais (shader sobre o MeshStandardMaterial, para seguir as luzes e sombras da sala):
//   couro   — foto CC0 de couro (só o detalhe) tingida pela cor do tema; desgaste mais claro
//             nas quinas, bordas, cabeça e pé da lombada e no alto das nervuras; decoração
//             dourada (decoracao-livros.js) com falhas no ouro e relevo das gravações;
//             era e volume de cada exemplar vêm de uma textura de numerais, por instância;
//   paginas — papel amarelado em folhas, com maços e sujeira nas bordas.
// Cada exemplar tem uma variação sutil (tom, brilho, desgaste, posição na foto do couro)
// sorteada pelo id do volume: sempre a mesma, e a estante não parece copiada e colada.
//
// O raio do mouse testa caixas invisíveis (uma por livro), não a geometria detalhada.
// Estado por volume (para as interações): posição-base (da arrumação), deslocamento
// animado (deslizar para fora, arrastar o grupo) e destaque (brilho dourado na borda).
import * as THREE from 'three';
import { ShaderChunk } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { geometriaLivro, PARTE } from './livro-geometria.js';
import { criarDecoracao, NUMERAIS } from './decoracao-livros.js';
import { TEMAS } from './acervo.js';
import { texturasCouro, texturasProntas } from './materiais.js';
import { aleatorio } from './texturas.js';
import { CONFIG } from './config.js';

// Reflexo ambiente só para os livros: sem algo para refletir, o dourado (metálico) fica
// escuro. Um ambiente genérico e fraco dá brilho ao ouro sem clarear a sala.
let ambienteLivros = null;
export function ambiente(renderer) {
  if (!ambienteLivros) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    ambienteLivros = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  }
  return ambienteLivros;
}

// ---------------------------------------------------------------- GLSL comum
const GLSL_RUIDO = /* glsl */ `
  float hashL(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float ruidoL(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hashL(i), hashL(i + vec2(1.0, 0.0)), f.x), mix(hashL(i + vec2(0.0, 1.0)), hashL(i + 1.0), f.x), f.y);
  }
  // 0..1 (média 0,5)
  float fbmL(vec2 p) {
    return (0.5 * ruidoL(p) + 0.25 * ruidoL(p * 2.03 + 7.1) + 0.125 * ruidoL(p * 4.01 + 3.3) + 0.0625 * ruidoL(p * 8.07 + 1.7)) / 0.9375;
  }
`;

const GLSL_VERTICE = /* glsl */ `
  attribute vec2 uvCouro;
  attribute float aParte;
  attribute float aRelevo;
  attribute vec4 aVariacao; // brilho, tom, deslocamento na foto do couro (u, v)
  attribute vec4 aLivro; // era - 1, volume - 1, intensidade do desgaste, semente
  attribute float aDestaque;
  varying vec2 vUvD;
  varying vec2 vUvC;
  varying float vParte;
  varying float vRelevo;
  varying vec3 vLocal;
  varying vec3 vNormalLocal;
  varying vec4 vVar;
  varying vec4 vLivro;
  varying float vDestaque;
`;

const GLSL_VERTICE_CORPO = /* glsl */ `
  vUvD = uv;
  vUvC = uvCouro / metrosCouro + aVariacao.zw;
  vParte = aParte;
  vRelevo = aRelevo;
  vLocal = position;
  vNormalLocal = normal;
  vVar = aVariacao;
  vLivro = aLivro;
  vDestaque = aDestaque;
`;

const GLSL_VARYINGS_FRAG = /* glsl */ `
  varying vec2 vUvD;
  varying vec2 vUvC;
  varying float vParte;
  varying float vRelevo;
  varying vec3 vLocal;
  varying vec3 vNormalLocal;
  varying vec4 vVar;
  varying vec4 vLivro;
  varying float vDestaque;
  uniform vec3 corDestaque;
`;

// destaque: um véu leve + borda luminosa (fresnel)
const GLSL_DESTAQUE = /* glsl */ `
  #include <emissivemap_fragment>
  float bordaD = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
  totalEmissiveRadiance += corDestaque * vDestaque * (0.015 + 0.11 * pow(bordaD, 3.0));
`;

// do ambiente, só o reflexo (especular); a luz difusa dele clarearia o couro
const SEM_IRRADIANCIA = ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '');

// ---------------------------------------------------------------- couro
function materialCouro(tema, deco, couro, renderer) {
  const L = CONFIG.livros;
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    metalness: 0,
    envMap: ambiente(renderer),
    envMapIntensity: L.reflexoAmbiente,
  });
  const u = {
    tCouroCor: { value: couro.cor },
    tCouroNormal: { value: couro.normal },
    tCouroArm: { value: couro.arm },
    tLombadas: { value: deco.lombadas.textura },
    tCapas: { value: deco.capas.textura },
    tNumerais: { value: deco.numerais.textura },
    rectLombada: { value: new THREE.Vector4(...deco.lombadas.rect[tema.chave]) },
    rectFrente: { value: new THREE.Vector4(...deco.capas.frente[tema.chave]) },
    rectTras: { value: new THREE.Vector4(...deco.capas.tras[tema.chave]) },
    rectEra: { value: new THREE.Vector4(...deco.lombadas.era[tema.chave]) },
    rectVolume: { value: new THREE.Vector4(...deco.lombadas.volume[tema.chave]) },
    gradeNumerais: { value: new THREE.Vector2(deco.numerais.colunas, deco.numerais.linhas) },
    corCouro: { value: new THREE.Color(tema.couro) },
    corDesgaste: { value: new THREE.Color(tema.desgaste) },
    corOuro: { value: new THREE.Color(L.ouro.cor) },
    corRotulo: { value: new THREE.Color(tema.etiqueta || '#000000') },
    temRotulo: { value: tema.etiqueta ? 1 : 0 },
    corDestaque: { value: new THREE.Color(CONFIG.interacao.corBrilho) },
    medidas: { value: new THREE.Vector3(tema.espessura, tema.altura, tema.profundidade) },
    capaZ: { value: new THREE.Vector2() }, // preenchido abaixo (frente e vinco da capa)
    metrosCouro: { value: L.couro.metros },
    couroAjuste: { value: new THREE.Vector4(L.couro.luminanciaMedia, L.couro.detalhe, L.couro.relevo, L.couro.rugosidade) },
    variacao: { value: new THREE.Vector3(L.variacao.brilho, L.variacao.tom, L.variacao.desgaste) },
    desgasteAjuste: { value: new THREE.Vector3(L.desgaste.largura, L.desgaste.forca, L.desgaste.manchasNaLombada) },
    ouroAjuste: { value: new THREE.Vector2(L.ouro.rugosidade, L.ouro.falhas) },
    relevoDecoracao: { value: L.relevoDecoracao },
  };
  m.userData.uniforms = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float metrosCouro;\n${GLSL_VERTICE}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n${GLSL_VERTICE_CORPO}`);
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        ${GLSL_VARYINGS_FRAG}
        uniform sampler2D tCouroCor, tCouroNormal, tCouroArm, tLombadas, tCapas, tNumerais;
        uniform vec4 rectLombada, rectFrente, rectTras, rectEra, rectVolume;
        uniform vec2 gradeNumerais, capaZ, ouroAjuste;
        uniform vec3 corCouro, corDesgaste, corOuro, corRotulo, medidas, variacao, desgasteAjuste;
        uniform float temRotulo;
        uniform vec4 couroAjuste;
        uniform float relevoDecoracao;
        ${GLSL_RUIDO}

        // numeral n (0 = I) na posição q (0..1) da célula
        vec4 numeral(float n, vec2 q, vec2 gx, vec2 gy) {
          float col = mod(n, gradeNumerais.x), lin = floor(n / gradeNumerais.x);
          vec2 uv = (vec2(col, gradeNumerais.y - 1.0 - lin) + q) / gradeNumerais;
          return textureGrad(tNumerais, uv, gx / gradeNumerais, gy / gradeNumerais);
        }
        vec4 comNumeral(vec4 d, vec4 r, float n, vec2 uv, vec2 gx, vec2 gy) {
          vec2 tam = r.zw - r.xy;
          vec2 q = (uv - r.xy) / tam;
          if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return d;
          vec4 c = numeral(n, q, gx / tam, gy / tam);
          return vec4(max(d.r, c.r), d.g + c.g - 0.5, max(d.b, c.b), d.a);
        }
        // decoração no ponto uv (da lombada ou da capa); gx, gy = derivadas de uv na tela
        vec4 decoracao(vec2 uv, vec2 gx, vec2 gy) {
          vec4 d = vec4(0.0, 0.5, 0.0, 1.0); // bordas, cabeceiras: couro liso
          if (vParte < 0.5) {
            d = textureGrad(tLombadas, rectLombada.xy + uv * rectLombada.zw, gx * rectLombada.zw, gy * rectLombada.zw);
            d = comNumeral(d, rectEra, vLivro.x, uv, gx, gy);
            d = comNumeral(d, rectVolume, vLivro.y, uv, gx, gy);
          } else if (vParte < 1.5) {
            d = textureGrad(tCapas, rectFrente.xy + uv * rectFrente.zw, gx * rectFrente.zw, gy * rectFrente.zw);
          } else if (vParte < 2.5) {
            d = textureGrad(tCapas, rectTras.xy + uv * rectTras.zw, gx * rectTras.zw, gy * rectTras.zw);
          }
          return d;
        }
        // normal perturbada por um mapa de altura (derivadas na tela), como no bump map do three
        vec3 relevoNormal(vec3 pos, vec3 n, vec2 dH, float lado) {
          vec3 sx = normalize(dFdx(pos)), sy = normalize(dFdy(pos));
          vec3 r1 = cross(sy, n), r2 = cross(n, sx);
          float det = dot(sx, r1) * lado;
          vec3 grad = sign(det) * (dH.x * r1 + dH.y * r2);
          return normalize(abs(det) * n - grad);
        }
        // base tangente pelas derivadas de uv (sem tangentes na geometria)
        mat3 baseTangente(vec3 pos, vec3 n, vec2 uv) {
          vec3 q0 = dFdx(pos), q1 = dFdy(pos);
          vec2 st0 = dFdx(uv), st1 = dFdy(uv);
          vec3 q1p = cross(q1, n), q0p = cross(n, q0);
          vec3 T = q1p * st0.x + q0p * st1.x;
          vec3 B = q1p * st0.y + q0p * st1.y;
          float det = max(dot(T, T), dot(B, B));
          float k = det == 0.0 ? 0.0 : inversesqrt(det);
          return mat3(T * k, B * k, n);
        }`
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        vec3 couroFoto = texture2D(tCouroCor, vUvC).rgb;
        vec3 couroArm = texture2D(tCouroArm, vUvC).rgb;
        float lumFoto = dot(couroFoto, vec3(0.2126, 0.7152, 0.0722));
        float semente = vLivro.w;
        // cor do exemplar: tom e brilho sorteados
        vec3 base = corCouro * (1.0 + (vVar.x - 0.5) * variacao.x);
        base = mix(base, base * vec3(1.06, 0.97, 0.92), (vVar.y - 0.5) * 2.0 * variacao.y);
        base *= mix(1.0, lumFoto / couroAjuste.x, couroAjuste.y);

        // ---- desgaste (0..1): bordas, quinas, cabeça e pé da lombada, alto das nervuras
        float W = medidas.x, H = medidas.y;
        float largura = desgasteAjuste.x;
        float dy = H * 0.5 - abs(vLocal.y);
        float borda = 0.0;
        if (vParte < 0.5) {
          borda = max(1.0 - smoothstep(0.0, largura * 0.9, dy), vRelevo * 0.5);
          float lado = min(vUvD.x, 1.0 - vUvD.x);
          borda = max(borda, (1.0 - smoothstep(0.0, 0.1, lado)) * 0.7);
          // marcas de uso ao longo da lombada (riscos verticais mais claros)
          float risco = fbmL(vec2(vUvD.x * 9.0, vUvD.y * 1.3) + semente * 13.0);
          borda = max(borda, smoothstep(0.58, 0.82, risco) * desgasteAjuste.z);
        } else if (vParte < 2.5) {
          float dz = vLocal.z - capaZ.x; // frente da capa
          float dj = capaZ.y - vLocal.z; // vinco junto à lombada
          float e = min(dy, dz);
          borda = 1.0 - smoothstep(0.0, largura, e);
          borda = max(borda, 1.0 - smoothstep(0.0, largura * 2.6, length(vec2(dy, dz))));
          borda = max(borda, (1.0 - smoothstep(0.0, largura * 0.7, dj)) * 0.7);
        } else if (vParte > 5.5) {
          borda = 0.2; // couro liso (a lombada que dobra no livro aberto)
        } else {
          borda = 0.9; // bordas da capa e cabeceiras: onde o couro mais esfrega
        }
        float manchas = fbmL(vUvC * 46.0 + semente * 7.3);
        float intens = desgasteAjuste.y * (1.0 + (vLivro.z - 0.5) * 2.0 * variacao.z);
        float manchasFinas = fbmL(vUvC * 160.0 + semente * 2.9);
        float desg = smoothstep(0.5, 0.8, borda * intens + (manchas - 0.5) * 0.9 + (manchasFinas - 0.5) * 0.5);
        vec3 corGasta = corDesgaste * mix(0.6, 1.0, manchas) * mix(1.0, lumFoto / couroAjuste.x, 0.6);
        vec3 cor = mix(base, corGasta, desg);

        // ---- decoração dourada (com falhas no ouro)
        vec2 gxD = dFdx(vUvD), gyD = dFdy(vUvD);
        vec4 dec = decoracao(vUvD, gxD, gyD);
        // rótulo de couro escuro atrás do título (só nos temas que têm; gasta menos que o couro)
        float rotulo = clamp((1.0 - dec.a) * 2.0, 0.0, 1.0) * temRotulo;
        cor = mix(cor, corRotulo * mix(1.0, lumFoto / couroAjuste.x, couroAjuste.y) * mix(0.85, 1.1, manchas), rotulo * (1.0 - desg * 0.5));
        // o ruído do ouro só é calculado onde há douração (a maior parte do couro não tem)
        float ouro = 0.0;
        if (dec.r > 0.002) {
          float falha = smoothstep(0.52, 0.7, fbmL(vUvC * 210.0 + semente * 3.1) * 0.8 + desg * 0.45 + vRelevo * 0.15 + (ouroAjuste.y - 0.5) * 0.4);
          ouro = dec.r * (1.0 - falha);
          float variaOuro = fbmL(vUvC * 90.0 + 4.0);
          cor = mix(cor, corOuro * mix(0.65, 1.1, variaOuro), ouro);
        }
        // gravações cegas e o fundo das gravações sem ouro ficam mais escuros
        cor *= 1.0 - dec.b * 0.4 - dec.r * (1.0 - ouro) * 0.25;
        diffuseColor.rgb = cor;

        // couro velho: fosco, com um brilho leve onde a foto é mais lisa
        float rugCouro = clamp(couroAjuste.w + (couroArm.g - 0.46) * 0.6, 0.5, 0.97);
        float rugF = mix(mix(rugCouro, 0.95, desg * 0.6), ouroAjuste.x, ouro);
        // ouro em folha gasta: metálico, mas com cor própria (de lado não vira mancha escura)
        float metalF = ouro * 0.7;
        // relevo das gravações: altura no ponto e um pixel ao lado (x e y da tela), em metros
        // (relevoDecoracao = mm para a altura toda), sobre o tamanho do pixel no mundo
        float h0 = dec.g;
        float hx = decoracao(vUvD + gxD, gxD, gyD).g;
        float hy = decoracao(vUvD + gyD, gxD, gyD).g;
        float pxX = max(length(dFdx(vViewPosition)), 1e-6), pxY = max(length(dFdy(vViewPosition)), 1e-6);
        vec2 dHdxy = clamp(relevoDecoracao * 0.001 * vec2((hx - h0) / pxX, (hy - h0) / pxY), -0.6, 0.6);
        `
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rugF;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalF;')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        vec3 nCouro = texture2D(tCouroNormal, vUvC).xyz * 2.0 - 1.0;
        nCouro.xy *= couroAjuste.z * (1.0 - ouro * 0.7);
        normal = normalize(baseTangente(-vViewPosition, normal, vUvC) * nCouro);
        normal = relevoNormal(-vViewPosition, normal, dHdxy, faceDirection);`
      )
      .replace('#include <lights_fragment_maps>', SEM_IRRADIANCIA)
      .replace('#include <emissivemap_fragment>', GLSL_DESTAQUE);
  };
  m.customProgramCacheKey = () => 'livro-couro';
  return m;
}

// ---------------------------------------------------------------- páginas
function materialPaginas() {
  const P = CONFIG.livros.paginas;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  const u = {
    corPapel: { value: new THREE.Color(P.cor) },
    sujeira: { value: P.sujeira },
    corDestaque: { value: new THREE.Color(CONFIG.interacao.corBrilho) },
    metrosCouro: { value: CONFIG.livros.couro.metros },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float metrosCouro;\n${GLSL_VERTICE}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n${GLSL_VERTICE_CORPO}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL_VARYINGS_FRAG}\nuniform vec3 corPapel;\nuniform float sujeira;\n${GLSL_RUIDO}`)
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        // folhas: x atravessa o livro; a outra coordenada corre ao longo da borda
        float sx = vLocal.x;
        float ao = abs(vNormalLocal.y) > 0.5 ? vLocal.z : vLocal.y;
        float semente = vLivro.w;
        float folha = fract(sx / 0.00045 + ruidoL(vec2(sx * 2600.0, ao * 35.0 + semente)) * 1.7);
        float fio = smoothstep(0.0, 0.3, folha) * smoothstep(1.0, 0.65, folha);
        float macos = ruidoL(vec2(sx * 1700.0 + semente * 5.0, ao * 7.0));
        vec3 c = corPapel * mix(0.8, 1.0, fio) * mix(0.86, 1.05, macos);
        // sujeira e amarelado mais forte nas bordas externas e em manchas
        float sj = fbmL(vec2(sx * 700.0, ao * 45.0) + semente * 11.0) * sujeira;
        c *= 1.0 - sj;
        diffuseColor.rgb = c;`
      )
      .replace('#include <lights_fragment_maps>', SEM_IRRADIANCIA)
      .replace('#include <emissivemap_fragment>', GLSL_DESTAQUE);
  };
  m.customProgramCacheKey = () => 'livro-paginas';
  return m;
}

// ---------------------------------------------------------------- malhas
// arrumacao: { livros: [{ volume, tema, x, y, z }] } (de acervo.arrumar)
// refazer(arrumacao) monta as malhas de novo, no mesmo grupo e com o mesmo objeto (os outros
// módulos guardam este): quando os dados mudam e um volume surge ou some.
export async function criarLivros(arrumacao, renderer) {
  const grupo = new THREE.Group();
  grupo.name = 'livros';
  const couro = texturasCouro();
  const [deco] = await Promise.all([criarDecoracao(TEMAS), texturasProntas()]);
  const paginas = materialPaginas();
  const materiaisTema = new Map(); // chave do tema -> material do couro (o mesmo a cada montagem)

  let porVolume = new Map(); // id do volume -> estado
  let pecasTema = new Map(); // chave do tema -> { geometria, couro, paginas } (livro aberto)
  let estados = [];
  let malhas = [];
  let caixas = null;
  let sombras = null;

  function desmontar() {
    for (const m of malhas) {
      m.removeFromParent();
      m.geometry.dispose();
      m.dispose();
    }
    if (caixas) {
      for (const o of [...grupo.children]) o.removeFromParent();
      caixas.geometry.dispose(); // as sombras usam a mesma geometria
      caixas.material.dispose();
      sombras.material.dispose();
      caixas.dispose();
    }
  }

  function montar(arrumacao) {
    desmontar();
    porVolume = new Map();
    pecasTema = new Map();
    estados = [];
    malhas = [];
    const total = arrumacao.livros.length;

    // caixas invisíveis para o raio do mouse (e o zoom): uma por livro
    caixas = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ visible: false }), Math.max(1, total));
    caixas.count = total;
    caixas.name = 'livros-caixas';
    caixas.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    caixas.userData.livros = [];
    grupo.add(caixas);
    // As sombras saem dessas mesmas caixas, não da geometria detalhada: a sombra só é desenhada
    // em 8 passes por quadro (luar + as 6 faces da vela + a câmera), e com ~5.000 triângulos por
    // livro a estante cheia passava de 10 milhões. A caixa só escreve no mapa de sombra
    // (colorWrite/depthWrite desligados na vista); a sombra usa as faces de trás, então o próprio
    // livro, dentro da caixa, não fica sombreado por ela. Mesma matriz das caixas (atributo único).
    sombras = new THREE.InstancedMesh(caixas.geometry, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), Math.max(1, total));
    sombras.instanceMatrix = caixas.instanceMatrix;
    sombras.count = total;
    sombras.name = 'livros-sombras';
    sombras.castShadow = true;
    sombras.frustumCulled = false;
    sombras.raycast = () => {};
    grupo.add(sombras);

    for (const tema of TEMAS) {
      const doTema = arrumacao.livros.filter((l) => l.tema.chave === tema.chave);
      if (!doTema.length) continue;
      const geo = geometriaLivro(tema).clone();
      const n = doTema.length;
      const aVariacao = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
      const aLivro = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
      const aDestaque = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
      aDestaque.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aVariacao', aVariacao);
      geo.setAttribute('aLivro', aLivro);
      geo.setAttribute('aDestaque', aDestaque);
      const med = geo.userData.medidas;
      if (!materiaisTema.has(tema.chave)) {
        const novo = materialCouro(tema, deco, couro, renderer);
        novo.userData.uniforms.capaZ.value.set(med.capa.z0, med.capa.z1);
        materiaisTema.set(tema.chave, novo);
      }
      const mc = materiaisTema.get(tema.chave);
      const malha = new THREE.InstancedMesh(geo, [mc, paginas], n);
      malha.name = `livros-${tema.chave}`;
      malha.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      malha.castShadow = false; // quem projeta a sombra é a caixa (ver "sombras")
      malha.receiveShadow = true;
      malha.raycast = () => {}; // o raio testa as caixas
      pecasTema.set(tema.chave, { geometria: geo, couro: mc, paginas, medidas: med });
      const largFoto = 1 - (med.capa.z1 - med.capa.z0) / CONFIG.livros.couro.metros; // a capa cabe na foto
      doTema.forEach((l, i) => {
        // sorteio por volume: sempre o mesmo para o mesmo volume
        const rnd = aleatorio(hashTexto(l.volume.id));
        aVariacao.setXYZW(i, rnd(), rnd(), rnd() * Math.max(0, largFoto), rnd());
        aLivro.setXYZW(i, Math.min(NUMERAIS.total, l.volume.era) - 1, Math.min(NUMERAIS.total, l.volume.numero) - 1, rnd(), rnd() * 100);
        const k = estados.length;
        const e = {
          livro: l,
          malha,
          indice: i,
          caixa: k,
          base: new THREE.Vector3(),
          // pequenas irregularidades: nem todo volume está perfeitamente alinhado
          giro: (rnd() - 0.5) * 0.02,
          recuoExtra: (rnd() - 0.5) * 0.012,
          medida: new THREE.Vector3(tema.espessura, tema.altura, tema.profundidade),
          desloc: new THREE.Vector3(),
          deslocAlvo: new THREE.Vector3(),
          destaque: 0,
          destaqueAlvo: 0,
          escondido: false,
          sujo: true,
        };
        caixas.userData.livros[k] = l;
        porVolume.set(l.volume.id, e);
        estados.push(e);
      });
      malhas.push(malha);
      grupo.add(malha);
    }
  }
  montar(arrumacao);

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const eixoY = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const um = new THREE.Vector3(1, 1, 1);
  const zero = new THREE.Vector3(1e-6, 1e-6, 1e-6);
  const tocadas = new Set();

  function posicionar(arr) {
    for (const l of arr.livros) {
      const e = porVolume.get(l.volume.id);
      if (!e) continue;
      e.livro = { ...e.livro, ...l, volume: e.livro.volume };
      caixas.userData.livros[e.caixa] = e.livro;
      e.base.set(l.x, l.y, l.z + e.recuoExtra);
      e.sujo = true;
    }
  }
  posicionar(arrumacao);

  function escrever(e) {
    q.setFromAxisAngle(eixoY, e.giro * (1 - Math.min(1, e.desloc.z / 0.05)));
    p.copy(e.base).add(e.desloc);
    // escondido (levado para a mesa): escala zero, nem a caixa do clique fica
    e.malha.setMatrixAt(e.indice, m4.compose(p, q, e.escondido ? zero : um));
    caixas.setMatrixAt(e.caixa, m4.compose(p, q, e.escondido ? zero : e.medida));
    e.malha.geometry.attributes.aDestaque.setX(e.indice, e.destaque);
    tocadas.add(e.malha);
  }

  return {
    grupo,
    get malhas() {
      return malhas;
    },
    get total() {
      return estados.length;
    },
    decoracao: deco,
    /** monta tudo de novo com outra arrumação (volumes que surgiram ou sumiram) */
    refazer(arr) {
      montar(arr);
      posicionar(arr);
      tocadas.clear();
    },
    // livro atingido por um raio (intersecção do Raycaster) ou null
    livroDe(hit) {
      if (!hit || hit.object !== caixas || hit.instanceId === undefined) return null;
      return caixas.userData.livros[hit.instanceId] ?? null;
    },
    posicionar,
    centroDe(idVolume, alvo = new THREE.Vector3()) {
      const e = porVolume.get(idVolume);
      return e ? alvo.copy(e.base).add(e.desloc) : null;
    },
    // deslocamento animado (metros); imediato = sem animação (arrasto)
    deslocar(idVolume, x, y, z, imediato = false) {
      const e = porVolume.get(idVolume);
      if (!e) return;
      e.deslocAlvo.set(x, y, z);
      if (imediato) e.desloc.copy(e.deslocAlvo);
      e.sujo = true;
    },
    destacar(idVolume, valor) {
      const e = porVolume.get(idVolume);
      if (e) e.destaqueAlvo = valor;
    },
    destacarTodos(valor) {
      for (const e of estados) e.destaqueAlvo = Math.max(e.destaqueFixo || 0, valor);
    },
    fixarDestaque(idVolume, valor) {
      const e = porVolume.get(idVolume);
      if (e) {
        // o destaque final é max(alvo, fixo); ao soltar, o alvo também volta
        e.destaqueFixo = valor;
        e.destaqueAlvo = valor;
      }
    },
    voltarTodos() {
      for (const e of estados) e.deslocAlvo.set(0, 0, 0);
    },
    // ---- livro aberto (leitura.js)
    // esconde/mostra o exemplar da estante (enquanto a cópia avulsa está fora)
    esconder(idVolume, sim) {
      const e = porVolume.get(idVolume);
      if (e) {
        e.escondido = sim;
        e.sujo = true;
      }
    },
    // pose atual do exemplar na estante (com o deslocamento): { posicao, quaternion }
    poseDe(idVolume) {
      const e = porVolume.get(idVolume);
      if (!e) return null;
      const giro = e.giro * (1 - Math.min(1, e.desloc.z / 0.05));
      return {
        posicao: e.base.clone().add(e.desloc),
        quaternion: new THREE.Quaternion().setFromAxisAngle(eixoY, giro),
      };
    },
    // o que o livro aberto usa do exemplar: tema, medidas, geometria e materiais do tema e
    // os valores sorteados do exemplar (cor, desgaste, numerais), para sair idêntico
    pecasDe(idVolume) {
      const e = porVolume.get(idVolume);
      if (!e) return null;
      const g = e.malha.geometry.attributes;
      const pt = pecasTema.get(e.livro.tema.chave);
      return {
        livro: e.livro,
        tema: e.livro.tema,
        medidas: pt.medidas,
        geometria: pt.geometria,
        couro: pt.couro,
        paginas: pt.paginas,
        variacao: [0, 1, 2, 3].map((k) => g.aVariacao.array[e.indice * 4 + k]),
        aLivro: [0, 1, 2, 3].map((k) => g.aLivro.array[e.indice * 4 + k]),
      };
    },
    // cópia avulsa do exemplar (InstancedMesh de 1, mesma geometria e materiais)
    avulso(idVolume) {
      const pc = this.pecasDe(idVolume);
      if (!pc) return null;
      return instanciaUnica(pc.geometria, [pc.couro, pc.paginas], pc);
    },
    atualizar(dt) {
      const k = 1 - Math.exp(-10 * dt);
      const kd = 1 - Math.exp(-8 * dt);
      let mexeu = false;
      for (const e of estados) {
        let mudou = e.sujo;
        if (e.desloc.distanceToSquared(e.deslocAlvo) > 1e-10) {
          e.desloc.lerp(e.deslocAlvo, k);
          mudou = true;
        }
        const alvo = Math.max(e.destaqueAlvo, e.destaqueFixo || 0);
        if (Math.abs(e.destaque - alvo) > 1e-3) {
          e.destaque += (alvo - e.destaque) * kd;
          mudou = true;
        } else if (e.destaque !== alvo) {
          e.destaque = alvo;
          mudou = true;
        }
        if (mudou) {
          escrever(e);
          e.sujo = false;
          mexeu = true;
        }
      }
      if (mexeu) {
        for (const malha of tocadas) {
          malha.instanceMatrix.needsUpdate = true;
          malha.geometry.attributes.aDestaque.needsUpdate = true;
          malha.boundingSphere = null; // recalculada sob demanda (recorte)
        }
        caixas.instanceMatrix.needsUpdate = true;
        caixas.boundingSphere = null;
        tocadas.clear();
      }
    },
  };
}

// InstancedMesh de uma instância só, com os atributos sorteados de um exemplar. A geometria
// nova compartilha os atributos da base (sem copiar os vértices).
export function instanciaUnica(base, materiais, { variacao, aLivro }) {
  const g = new THREE.BufferGeometry();
  for (const [nome, a] of Object.entries(base.attributes)) {
    if (!(a instanceof THREE.InstancedBufferAttribute)) g.setAttribute(nome, a);
  }
  g.setIndex(base.index);
  for (const gr of base.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  g.setAttribute('aVariacao', new THREE.InstancedBufferAttribute(new Float32Array(variacao), 4));
  g.setAttribute('aLivro', new THREE.InstancedBufferAttribute(new Float32Array(aLivro), 4));
  g.setAttribute('aDestaque', new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
  g.boundingBox = base.boundingBox;
  g.boundingSphere = base.boundingSphere;
  const m = new THREE.InstancedMesh(g, materiais, 1);
  m.setMatrixAt(0, new THREE.Matrix4());
  m.castShadow = true;
  m.receiveShadow = true;
  m.frustumCulled = false;
  m.raycast = () => {};
  return m;
}

function hashTexto(t) {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return h >>> 0;
}

export { PARTE };
