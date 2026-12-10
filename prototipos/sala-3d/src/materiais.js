// Materiais compartilhados da sala. Ponto ÚNICO de troca de texturas.
//
// - Madeira e pedra: texturas CC0 do Poly Haven em assets/texturas/<nome>/ (cor, normal
//   map e "arm" = oclusão/rugosidade/metal), escolhidas e afinadas em CONFIG.materiais.
//   Para trocar uma textura: ponha a pasta nova em assets/texturas/ (mesmo padrão de
//   nomes: <nome>_diff.jpg, <nome>_nor_gl.jpg, <nome>_arm.jpg) e mude o nome no config.
// - Tapete e mapa: imagens do usuário em public/usuario/ (CONFIG.imagensDoUsuario); sem
//   elas, as texturas desenhadas em código (texturas.js).
// - Se um arquivo faltar ou falhar, a peça volta para a textura procedural, sem travar.
//   ?procedural na URL (ou CONFIG.materiais.fonte = 'procedural') usa só as procedurais.
import * as THREE from 'three';
import * as tex from './texturas.js';
import { CONFIG } from './config.js';

// todas as texturas da pasta assets/texturas (o Vite resolve para URLs, no dev e no build)
const ARQUIVOS = import.meta.glob('../assets/texturas/*/*.jpg', { eager: true, query: '?url', import: 'default' });
export const urlTextura = (nome, mapa) => ARQUIVOS[`../assets/texturas/${nome}/${nome}_${mapa}.jpg`];

const usarProcedural = () =>
  CONFIG.materiais.fonte === 'procedural' ||
  (typeof location !== 'undefined' && new URLSearchParams(location.search).has('procedural'));

const carregador = new THREE.TextureLoader();
const pendentes = [];
let cache = null;

// imagens neutras para quando um normal map ou um "arm" não carrega
function pixel(r, g, b) {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const x = c.getContext('2d');
  x.fillStyle = `rgb(${r},${g},${b})`;
  x.fillRect(0, 0, 1, 1);
  return c;
}

// Carrega uma imagem numa textura já criada (o material e os clones dele a enxergam de
// imediato). Se falhar, a textura recebe a imagem de reserva.
function carregarEm(textura, url, reserva, rotulo) {
  pendentes.push(
    new Promise((resolver) => {
      if (!url) {
        textura.image = reserva();
        textura.needsUpdate = true;
        resolver(false);
        return;
      }
      carregador.load(
        url,
        (t) => {
          textura.image = t.image;
          textura.needsUpdate = true;
          resolver(true);
        },
        undefined,
        () => {
          console.info(`Textura não carregada (${rotulo}); usando a de reserva.`);
          textura.image = reserva();
          textura.needsUpdate = true;
          resolver(false);
        }
      );
    })
  );
  return textura;
}

function repetir(t, metros, giroGraus = 0) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / metros, 1 / metros);
  t.rotation = THREE.MathUtils.degToRad(giroGraus);
  t.anisotropy = 8;
  return t;
}

// Material PBR a partir de uma textura CC0 (definição em CONFIG.materiais[chave]).
// reservaCor: () => canvas procedural, usado se a cor não carregar.
function materialCC0(chave, reservaCor) {
  const d = CONFIG.materiais[chave];
  const cor = repetir(new THREE.Texture(), d.metros, d.giro);
  cor.colorSpace = THREE.SRGBColorSpace;
  const normal = repetir(new THREE.Texture(), d.metros, d.giro);
  const arm = repetir(new THREE.Texture(), d.metros, d.giro);
  carregarEm(cor, urlTextura(d.textura, 'diff'), reservaCor, `${d.textura}_diff`);
  carregarEm(normal, urlTextura(d.textura, 'nor_gl'), () => pixel(128, 128, 255), `${d.textura}_nor_gl`);
  carregarEm(arm, urlTextura(d.textura, 'arm'), () => pixel(255, 230, 0), `${d.textura}_arm`);
  const relevo = d.relevo ?? 1;
  const m = new THREE.MeshStandardMaterial({
    color: d.cor ?? 0xffffff,
    map: cor,
    normalMap: normal,
    normalScale: new THREE.Vector2(relevo, relevo),
    roughnessMap: arm, // canal G
    roughness: d.rugosidade ?? 1,
    aoMap: arm, // canal R
    aoMapIntensity: d.ao ?? 1,
    metalness: 0,
  });
  // relevo por parallax (mapa de altura): só se o config pedir e a imagem existir.
  // ?parallax=0 desliga, ?parallax=2 dobra (para comparar)
  const fator = typeof location !== 'undefined' ? parseFloat(new URLSearchParams(location.search).get('parallax') ?? '1') : 1;
  const profundidade = (d.parallax ?? 0) * (Number.isFinite(fator) ? fator : 1);
  const urlAltura = profundidade > 0 ? urlTextura(d.textura, 'disp') : null;
  let altura = null;
  if (urlAltura) {
    altura = new THREE.Texture();
    altura.wrapS = altura.wrapT = THREE.RepeatWrapping;
    carregarEm(altura, urlAltura, () => pixel(255, 255, 255), `${d.textura}_disp`);
  }
  ajustarShader(m, { saturacao: d.saturacao ?? 1, altura, profundidade });
  return m;
}

// Ajustes no shader dos materiais CC0:
// - saturação da textura (1 = original): aproxima o tom das fotos ao da arte sem editar
//   as imagens;
// - "terminador": a luz que vem de trás da superfície não acende os relevos do normal map
//   (sem isso, a luz ciano de dentro da passagem salpicava pontos na face da parede);
// - parallax occlusion mapping (se houver mapa de altura): a textura é deslocada conforme
//   o ângulo de visão, procurando onde o raio da câmera encontra o relevo da pedra. As
//   juntas afundam e as pedras ganham volume, sem geometria a mais.
function ajustarShader(m, { saturacao, altura, profundidade }) {
  const uSat = { value: saturacao };
  const uAltura = { value: altura };
  const uProf = { value: profundidade };
  const pom = !!altura;
  m.onBeforeCompile = (s) => {
    s.uniforms.saturacao = uSat;
    let f = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float saturacao;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, saturacao);`
      )
      .replace(
        '#include <lights_fragment_begin>',
        THREE.ShaderChunk.lights_fragment_begin
          .replace(
            'getPointLightInfo( pointLight, geometryPosition, directLight );',
            'getPointLightInfo( pointLight, geometryPosition, directLight );\n\t\tdirectLight.color *= smoothstep( 0.0, 0.25, dot( nonPerturbedNormal, directLight.direction ) );'
          )
          .replace(
            'getSpotLightInfo( spotLight, geometryPosition, directLight );',
            'getSpotLightInfo( spotLight, geometryPosition, directLight );\n\t\tdirectLight.color *= smoothstep( 0.0, 0.25, dot( nonPerturbedNormal, directLight.direction ) );'
          )
      );
    if (pom) {
      s.uniforms.mapaAltura = uAltura;
      s.uniforms.profundidadeParallax = uProf;
      f = f
        // depois das declarações dos varyings: as amostras de textura passam a usar a uv
        // deslocada; a original continua acessível por uvBase()
        .replace(
          '#include <uv_pars_fragment>',
          `#include <uv_pars_fragment>
          uniform sampler2D mapaAltura;
          uniform float profundidadeParallax;
          vec2 uvBase() { return vMapUv; }
          vec2 uvParallax;
          #define vMapUv uvParallax
          #define vNormalMapUv uvParallax
          #define vRoughnessMapUv uvParallax
          #define vAoMapUv uvParallax`
        )
        // o referencial do normal map vem da uv original (a deslocada tem degraus)
        .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/vNormalMapUv/g, 'uvBase()'))
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
          {
            vec2 uv0 = uvBase();
            uvParallax = uv0;
            vec3 pv = -vViewPosition;
            vec3 dp1 = dFdx(pv), dp2 = dFdy(pv);
            vec2 du1 = dFdx(uv0), du2 = dFdy(uv0);
            float det = du1.x * du2.y - du1.y * du2.x;
            vec3 N = normalize(vNormal);
            vec3 V = normalize(vViewPosition);
            float vn = dot(V, N);
            if (abs(det) > 1e-14 && vn > 0.04) {
              // metros por unidade de uv, nos eixos u e v da textura
              vec3 T = (dp1 * du2.y - dp2 * du1.y) / det;
              vec3 B = (dp2 * du1.x - dp1 * du2.x) / det;
              vec3 lat = V - vn * N;
              // quanto a uv anda ao descer a profundidade toda (para dentro, longe da câmera)
              vec2 total = -vec2(dot(lat, T) / dot(T, T), dot(lat, B) / dot(B, B)) / vn * profundidadeParallax;
              // mais camadas em ângulo rasante, onde o deslocamento é maior
              int n = int(mix(22.0, 6.0, vn));
              float passo = 1.0 / float(n);
              vec2 dUv = total * passo;
              vec2 uv = uv0;
              float camada = 0.0;
              float prof = 1.0 - textureGrad(mapaAltura, uv, du1, du2).r;
              for (int i = 0; i < 32; i++) {
                if (i >= n || camada >= prof) break;
                uv += dUv;
                camada += passo;
                prof = 1.0 - textureGrad(mapaAltura, uv, du1, du2).r;
              }
              // refina entre a última camada acima e a primeira abaixo do relevo
              vec2 ant = uv - dUv;
              float depois = prof - camada;
              float antes = (1.0 - textureGrad(mapaAltura, ant, du1, du2).r) - (camada - passo);
              float w = depois / (depois - antes + 1e-5);
              uvParallax = mix(uv, ant, clamp(w, 0.0, 1.0));
            }
          }`
        );
    }
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => (pom ? 'cc0-pom' : 'cc0');
}

// Imagem do usuário (tapete, mapa) por cima da textura procedural: a procedural aparece
// já; se o arquivo existir, a imagem dele a substitui.
// brilho: multiplica a imagem do usuário (uma imagem clara perto da vela estoura no bloom)
function comImagemDoUsuario(material, caminho, brilho = 1) {
  const texturaProcedural = material.map;
  texturaProcedural.anisotropy = 8;
  if (!caminho) return material;
  const procedural = texturaProcedural.image;
  pendentes.push(
    new Promise((resolver) => {
      carregador.load(
        caminho,
        (t) => {
          texturaProcedural.image = t.image;
          texturaProcedural.needsUpdate = true;
          material.color.setScalar(brilho);
          console.info(`Imagem do usuário: ${caminho}`);
          resolver(true);
        },
        undefined,
        () => {
          texturaProcedural.image = procedural; // sem arquivo: fica a desenhada em código
          resolver(false);
        }
      );
    })
  );
  return material;
}

// ------------------------------------------------------------------ procedurais
// (as da Fase 1; ficam como reserva e para comparar com ?procedural)
const ESCALA_PEDRA = 2.0;
const ESCALA_LAJE = 2.8;
const ESCALA_TABUA = 1.6;
const ESCALA_MADEIRA = 1.2;

function procedurais() {
  const pedra = tex.alvenaria({ semente: 7, base: '#77706a', fiadas: 9 });
  const laje = tex.alvenaria({ semente: 13, base: '#5e5953', fiadas: 5, variacao: 0.08 });
  const tabuas = tex.tabuas({ semente: 23, base: '#4c3c2e' });
  const madeiraViga = tex.madeira({ semente: 31, base: '#45362a', veios: 70 });
  const tabuasVerticais = tabuas.clone();
  tabuasVerticais.rotation = Math.PI / 2;
  return {
    pedra: new THREE.MeshStandardMaterial({
      map: repetir(pedra.mapa, ESCALA_PEDRA),
      bumpMap: repetir(pedra.relevo, ESCALA_PEDRA),
      bumpScale: 3,
      roughness: 0.94,
    }),
    chao: new THREE.MeshStandardMaterial({
      map: repetir(laje.mapa, ESCALA_LAJE),
      bumpMap: repetir(laje.relevo, ESCALA_LAJE),
      bumpScale: 2.5,
      roughness: 0.88,
    }),
    forro: new THREE.MeshStandardMaterial({ map: repetir(tabuas.clone(), ESCALA_TABUA), roughness: 0.9 }),
    viga: new THREE.MeshStandardMaterial({ map: repetir(madeiraViga, ESCALA_MADEIRA), roughness: 0.85 }),
    tabuasVerticais: new THREE.MeshStandardMaterial({ map: repetir(tabuasVerticais, ESCALA_TABUA, 90), roughness: 0.9 }),
    madeiraEstante: new THREE.MeshStandardMaterial({ map: repetir(tex.madeira({ semente: 17, base: '#55432f', veios: 90 }), ESCALA_MADEIRA), roughness: 0.8 }),
    madeiraMesa: new THREE.MeshStandardMaterial({ map: repetir(tex.madeira({ semente: 41, base: '#6a533c', veios: 90 }), ESCALA_MADEIRA), roughness: 0.82 }),
    madeiraBau: new THREE.MeshStandardMaterial({ map: repetir(tex.madeira({ semente: 55, base: '#54402c' }), ESCALA_MADEIRA * 0.6), roughness: 0.8 }),
  };
}

// canvas procedural de reserva para cada material CC0 (se a imagem de cor faltar)
const RESERVA = {
  pedra: () => tex.alvenaria({ semente: 7, base: '#77706a', fiadas: 9 }).mapa.image,
  chao: () => tex.alvenaria({ semente: 13, base: '#5e5953', fiadas: 5, variacao: 0.08 }).mapa.image,
  forro: () => tex.tabuas({ semente: 23, base: '#4c3c2e' }).image,
  tabuasVerticais: () => tex.tabuas({ semente: 23, base: '#4c3c2e' }).image,
  viga: () => tex.madeira({ semente: 31, base: '#45362a', veios: 70 }).image,
  madeiraEstante: () => tex.madeira({ semente: 17, base: '#55432f', veios: 90 }).image,
  madeiraMesa: () => tex.madeira({ semente: 41, base: '#6a533c', veios: 90 }).image,
  madeiraBau: () => tex.madeira({ semente: 55, base: '#54402c' }).image,
};

export function materiais() {
  if (cache) return cache;
  const pecas = usarProcedural()
    ? procedurais()
    : Object.fromEntries(Object.keys(RESERVA).map((k) => [k, materialCC0(k, RESERVA[k])]));
  // ?imagem=tapete:caminho (repetível) experimenta uma imagem sem mexer em public/usuario
  const U = { ...CONFIG.imagensDoUsuario };
  if (typeof location !== 'undefined') {
    for (const v of new URLSearchParams(location.search).getAll('imagem')) {
      const i = v.indexOf(':');
      if (i > 0) U[v.slice(0, i)] = v.slice(i + 1);
    }
  }
  cache = {
    ...pecas,
    tapete: comImagemDoUsuario(
      new THREE.MeshStandardMaterial({ map: tex.tapete({ base: '#6b5a48', borda: '#3b3029' }), roughness: 1 }),
      U.tapete,
      U.brilho?.tapete
    ),
    mapa: comImagemDoUsuario(
      new THREE.MeshStandardMaterial({ map: tex.pergaminhoMapa(), roughness: 0.95, side: THREE.DoubleSide }),
      U.mapa,
      U.brilho?.mapa
    ),
  };
  return cache;
}

// Couro dos livros (livros.js): a foto CC0 dá só o detalhe (rugas, poros, manchas); a cor
// de cada tema é aplicada no shader. u espelha ao repetir (a costura da foto original foi
// recortada; ver assets/LICENCAS.md), v repete.
export function texturasCouro(nome = CONFIG.livros.couro.textura) {
  const carregar = (mapa, reserva, srgb) => {
    const t = new THREE.Texture();
    t.wrapS = THREE.MirroredRepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    carregarEm(t, urlTextura(nome, mapa), reserva, `${nome}_${mapa}`);
    return t;
  };
  return {
    cor: carregar('diff', () => pixel(150, 110, 70), true),
    normal: carregar('nor_gl', () => pixel(128, 128, 255)),
    arm: carregar('arm', () => pixel(255, 190, 0)),
  };
}

// Resolve quando todas as imagens terminaram (com sucesso ou não). O main espera por
// isto antes de mostrar a sala, para não aparecer a troca de texturas.
export function texturasProntas() {
  return Promise.all(pendentes);
}
