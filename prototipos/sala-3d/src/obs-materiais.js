// Materiais do Observatório.
// - Pedra: fotos CC0 (assets/texturas/, CONFIG.observatorio.materiais) em projeção
//   TRIPLANAR: a textura é aplicada pela posição no mundo, vista de cada eixo, e misturada
//   pela direção da superfície. Paredes curvas, cúpula, nervuras e degraus não precisam de
//   UV, e nada estica. O normal map segue o mesmo caminho (mistura "whiteout").
// - Piso: a mesma pedra vista de cima, com as juntas das lajes em anéis (obs-forma.js,
//   lajeEm) e a rosa dos ventos gravada (desenhada em canvas: círculos, estrela de 16
//   pontas e o futhark em volta).
// - Latão (anéis, esferas armilares), ferro (arandelas), madeira e pergaminho.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { urlTextura } from './materiais.js';
import { GLSL_LAJES } from './obs-forma.js';
import { RUNAS, desenharRuna, larguraDe } from './runas.js';

const carregador = new THREE.TextureLoader();

function pixel(r, g, b) {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const x = c.getContext('2d');
  x.fillStyle = `rgb(${r},${g},${b})`;
  x.fillRect(0, 0, 1, 1);
  return c;
}

// textura repetida carregada em segundo plano (com reserva neutra se falhar)
function textura(nome, mapa, reserva, srgb, pendentes) {
  const t = new THREE.Texture(reserva);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  const url = urlTextura(nome, mapa);
  pendentes.push(
    new Promise((ok) => {
      if (!url) return ok(false);
      carregador.load(
        url,
        (img) => {
          t.image = img.image;
          t.needsUpdate = true;
          ok(true);
        },
        undefined,
        () => {
          console.info(`Textura não carregada (${nome}_${mapa}); usando a neutra.`);
          ok(false);
        }
      );
    })
  );
  return t;
}

const GLSL_TRIPLANAR = /* glsl */ `
  uniform sampler2D tpCor; uniform sampler2D tpNormal; uniform sampler2D tpArm;
  uniform float tpEscala; uniform float tpSat; uniform float tpRelevo; uniform float tpAo;
  varying vec3 vPosMundo; varying vec3 vNormMundo;
  vec3 tpPesos(vec3 n) { vec3 w = pow(abs(n), vec3(6.0)); return w / (w.x + w.y + w.z); }
  vec3 tpSinal(vec3 n) { return vec3(n.x < 0.0 ? -1.0 : 1.0, n.y < 0.0 ? -1.0 : 1.0, n.z < 0.0 ? -1.0 : 1.0); }
  // as três projeções (x: zy, y: xz, z: xy), com o u espelhado conforme o lado
  void tpUvs(vec3 p, vec3 s, out vec2 ux, out vec2 uy, out vec2 uz) {
    ux = p.zy * tpEscala; ux.x *= s.x;
    uy = p.xz * tpEscala; uy.x *= s.y;
    uz = p.xy * tpEscala; uz.x *= -s.z;
  }
  vec4 tpAmostra(sampler2D t, vec3 p, vec3 n) {
    vec3 w = tpPesos(n), s = tpSinal(n);
    vec2 ux, uy, uz; tpUvs(p, s, ux, uy, uz);
    return texture2D(t, ux) * w.x + texture2D(t, uy) * w.y + texture2D(t, uz) * w.z;
  }
  vec3 tpNormalMundo(vec3 p, vec3 n) {
    vec3 w = tpPesos(n), s = tpSinal(n);
    vec2 ux, uy, uz; tpUvs(p, s, ux, uy, uz);
    vec3 tx = texture2D(tpNormal, ux).xyz * 2.0 - 1.0;
    vec3 ty = texture2D(tpNormal, uy).xyz * 2.0 - 1.0;
    vec3 tz = texture2D(tpNormal, uz).xyz * 2.0 - 1.0;
    tx.xy *= tpRelevo; ty.xy *= tpRelevo; tz.xy *= tpRelevo;
    tx.x *= s.x; ty.x *= s.y; tz.x *= -s.z;
    tx = vec3(tx.xy + n.zy, abs(tx.z) * n.x);
    ty = vec3(ty.xy + n.xz, abs(ty.z) * n.y);
    tz = vec3(tz.xy + n.xy, abs(tz.z) * n.z);
    return normalize(tx.zyx * w.x + ty.xzy * w.y + tz.xyz * w.z);
  }
`;

const VERT_MUNDO = /* glsl */ `
  #include <project_vertex>
  {
    vec4 pm = vec4(transformed, 1.0);
    vec3 nm = objectNormal;
    #ifdef USE_INSTANCING
      pm = instanceMatrix * pm;
      nm = mat3(instanceMatrix) * nm;
    #endif
    vPosMundo = (modelMatrix * pm).xyz;
    vNormMundo = normalize(mat3(modelMatrix) * nm);
  }
`;

// Ajusta um MeshStandardMaterial para a pedra triplanar (ou o piso, com piso = true).
function triplanar(m, d, texs, extra = {}) {
  const u = {
    tpCor: { value: texs.cor },
    tpNormal: { value: texs.normal },
    tpArm: { value: texs.arm },
    tpEscala: { value: 1 / d.metros },
    tpSat: { value: d.saturacao ?? 1 },
    tpRelevo: { value: d.relevo ?? 1 },
    tpAo: { value: d.ao ?? 1 },
    ...(extra.uniformes || {}),
  };
  const piso = !!extra.piso;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPosMundo; varying vec3 vNormMundo;')
      .replace('#include <project_vertex>', VERT_MUNDO);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL_TRIPLANAR}\n${extra.pars || ''}`);
    f = f.replace(
      '#include <map_fragment>',
      `float tpFace = gl_FrontFacing ? 1.0 : -1.0;
      vec3 tpN = normalize(vNormMundo) * tpFace;
      ${piso ? `vec2 tpUv = vPosMundo.xz * tpEscala; vec4 tpC = texture2D(tpCor, tpUv); vec4 tpA = texture2D(tpArm, tpUv);`
             : `vec4 tpC = tpAmostra(tpCor, vPosMundo, tpN); vec4 tpA = tpAmostra(tpArm, vPosMundo, tpN);`}
      float tpLum = dot(tpC.rgb, vec3(0.2126, 0.7152, 0.0722));
      diffuseColor.rgb *= mix(vec3(tpLum), tpC.rgb, tpSat);
      float tpRug = tpA.g;
      float tpOclusao = tpA.r;
      ${extra.cor || ''}`
    );
    f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * tpRug;');
    f = f.replace(
      '#include <normal_fragment_maps>',
      piso
        ? `{
            vec3 tn = texture2D(tpNormal, vPosMundo.xz * tpEscala).xyz * 2.0 - 1.0;
            tn.xy *= tpRelevo;
            vec3 nW = normalize(vec3(tn.x, tn.z, tn.y)); // u = x, v = z, normal = y
            ${extra.normal || ''}
            normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
          }`
        : `normal = normalize((viewMatrix * vec4(tpNormalMundo(vPosMundo, tpN), 0.0)).xyz);`
    );
    f = f.replace(
      '#include <aomap_fragment>',
      `{
        float ambientOcclusion = mix(1.0, tpOclusao, tpAo);
        reflectedLight.indirectDiffuse *= ambientOcclusion;
        reflectedLight.indirectSpecular *= ambientOcclusion;
      }`
    );
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => (piso ? 'obs-piso' : 'obs-triplanar');
  return m;
}

// ---------------------------------------------------------------- gravação do piso
// Rosa dos ventos em canvas (branco = sulco), cobrindo o quadrado de lado 2 * alcance.
export function desenharGravacao(P, px = 2048) {
  const alcance = P.raioRosa + 0.35;
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, px, px);
  const e = px / (2 * alcance); // px por metro
  g.translate(px / 2, px / 2);
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineCap = g.lineJoin = 'round';
  const linha = (m) => (g.lineWidth = m * e * 1.5);
  const circulo = (r, l = 0.022) => {
    linha(l);
    g.beginPath();
    g.arc(0, 0, r * e, 0, Math.PI * 2);
    g.stroke();
  };
  const R = P.raioRosa;
  // anéis concêntricos (duplos, como no centro da arte)
  circulo(R);
  circulo(R - 0.09, 0.014);
  circulo(R * 0.8);
  circulo(R * 0.8 - 0.08, 0.014);
  circulo(R * 0.47);
  circulo(R * 0.2);
  circulo(0.12, 0.018);
  // estrela de 16 pontas: 4 longas (cardeais), 4 médias e 8 curtas
  const pontas = [];
  for (let k = 0; k < 16; k++) {
    const comp = k % 4 === 0 ? R * 0.8 : k % 2 === 0 ? R * 0.62 : R * 0.44;
    pontas.push({ a: (k / 16) * Math.PI * 2, comp, larg: k % 4 === 0 ? 0.11 : k % 2 === 0 ? 0.09 : 0.075 });
  }
  linha(0.02);
  for (const p of pontas) {
    const a1 = p.a - p.larg, a2 = p.a + p.larg, base = R * 0.2;
    const xy = (a, r) => [Math.sin(a) * r * e, -Math.cos(a) * r * e];
    g.beginPath();
    g.moveTo(...xy(a1, base));
    g.lineTo(...xy(p.a, p.comp));
    g.lineTo(...xy(a2, base));
    g.stroke();
    // a aresta do meio de cada ponta (o relevo "de duas faces" das rosas dos ventos)
    linha(0.012);
    g.beginPath();
    g.moveTo(...xy(p.a, base * 0.6));
    g.lineTo(...xy(p.a, p.comp));
    g.stroke();
    linha(0.02);
  }
  // raios finos até o anel de fora (dividem o anel das runas em 24 casas)
  linha(0.012);
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    g.beginPath();
    g.moveTo(Math.sin(a) * R * 0.8 * e, -Math.cos(a) * R * 0.8 * e);
    g.lineTo(Math.sin(a) * (R - 0.09) * e, -Math.cos(a) * (R - 0.09) * e);
    g.stroke();
  }
  // o futhark em volta: uma runa por casa, de pé para quem olha do centro
  const runas = Object.keys(RUNAS);
  const alt = (R - 0.09 - R * 0.8) * 0.55;
  linha(0.018);
  runas.forEach((r, k) => {
    const a = ((k + 0.5) / 24) * Math.PI * 2;
    const rMeio = (R - 0.09 + R * 0.8) / 2;
    g.save();
    g.rotate(a);
    g.translate(0, -rMeio * e);
    const l = larguraDe(r) * alt * e;
    desenharRuna(g, r, -l / 2, (alt * e) / 2, alt * e);
    g.restore();
  });
  // medalhões nos pontos cardeais, além do anel de fora
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    const x = Math.sin(a) * (R * 0.64) * e, y = -Math.cos(a) * (R * 0.64) * e;
    linha(0.016);
    g.beginPath();
    g.arc(x, y, 0.2 * e, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(x, y, 0.13 * e, 0, Math.PI * 2);
    g.stroke();
  }
  // sulco com bordas suaves (a pedra gasta arredonda os cantos)
  const suave = document.createElement('canvas');
  suave.width = suave.height = px;
  const s = suave.getContext('2d');
  s.filter = `blur(${Math.max(1, px / 1024)}px)`;
  s.drawImage(c, 0, 0);
  return { canvas: suave, alcance };
}

let cache = null;
const pendentes = [];

export function materiaisObservatorio() {
  if (cache) return cache;
  const M = CONFIG.observatorio.materiais;
  const P = CONFIG.observatorio.piso;
  const texturasDe = (d) => ({
    cor: textura(d.textura, 'diff', pixel(128, 128, 128), true, pendentes),
    normal: textura(d.textura, 'nor_gl', pixel(128, 128, 255), false, pendentes),
    arm: textura(d.textura, 'arm', pixel(255, 230, 0), false, pendentes),
  });
  const pedra = (d) =>
    triplanar(new THREE.MeshStandardMaterial({ color: d.cor, roughness: d.rugosidade ?? 1, metalness: 0 }), d, texturasDe(d));

  const blocos = pedra(M.blocos);
  const lisa = pedra(M.lisa);
  // a cúpula é uma casca só (sem espessura): a sombra do luar vem dos dois lados
  const cupula = pedra(M.blocos);
  cupula.shadowSide = THREE.DoubleSide;

  // piso: juntas das lajes + gravação
  const grav = desenharGravacao(P);
  const texGrav = new THREE.CanvasTexture(grav.canvas);
  texGrav.colorSpace = THREE.NoColorSpace;
  texGrav.anisotropy = 8;
  const piso = triplanar(
    new THREE.MeshStandardMaterial({ color: M.piso.cor, roughness: M.piso.rugosidade, metalness: 0 }),
    M.piso,
    texturasDe(M.piso),
    {
      piso: true,
      uniformes: {
        tGravacao: { value: texGrav },
        alcanceGravacao: { value: grav.alcance },
        larguraAnel: { value: P.anel },
        comprimentoLaje: { value: P.laje },
        meiaJunta: { value: P.juntas },
      },
      pars: `
        uniform sampler2D tGravacao; uniform float alcanceGravacao;
        uniform float larguraAnel; uniform float comprimentoLaje; uniform float meiaJunta;
        ${GLSL_LAJES}
        // altura do piso (m): junta afundada e sulco da gravação
        float alturaPiso(vec2 p) {
          vec3 l = lajeEm(p, larguraAnel, comprimentoLaje);
          float junta = 1.0 - smoothstep(meiaJunta * 0.4, meiaJunta * 2.2, l.z);
          vec2 uvG = p / (2.0 * alcanceGravacao) + 0.5;
          float grav = all(greaterThan(uvG, vec2(0.0))) && all(lessThan(uvG, vec2(1.0))) ? texture2D(tGravacao, vec2(uvG.x, 1.0 - uvG.y)).r : 0.0;
          return -0.006 * junta - 0.007 * grav;
        }
      `,
      cor: `
        {
          vec2 pp = vPosMundo.xz;
          vec3 l = lajeEm(pp, larguraAnel, comprimentoLaje);
          float junta = 1.0 - smoothstep(meiaJunta * 0.4, meiaJunta * 2.2, l.z);
          // cada laje com um tom um pouco diferente
          float tom = sorteio(l.x * 31.7 + l.y * 7.3);
          diffuseColor.rgb *= 0.86 + 0.24 * tom;
          diffuseColor.rgb *= 1.0 - 0.55 * junta;
          vec2 uvG = pp / (2.0 * alcanceGravacao) + 0.5;
          if (all(greaterThan(uvG, vec2(0.0))) && all(lessThan(uvG, vec2(1.0)))) {
            float g = texture2D(tGravacao, vec2(uvG.x, 1.0 - uvG.y)).r;
            diffuseColor.rgb *= 1.0 - 0.62 * g;
            // as pedras da rosa são um pouco mais claras (polidas pelo uso)
            diffuseColor.rgb *= 1.0 + 0.1 * (1.0 - smoothstep(alcanceGravacao - 0.5, alcanceGravacao - 0.3, length(pp)));
            tpRug = mix(tpRug, 1.0, g * 0.5);
          }
          tpRug = mix(tpRug, 1.0, junta);
        }
      `,
      normal: `
        {
          // relevo das juntas e da gravação pelas derivadas da altura
          vec2 pp = vPosMundo.xz;
          float h = alturaPiso(pp);
          vec2 dh = vec2(dFdx(h), dFdy(h));
          vec3 dpx = dFdx(vPosMundo), dpy = dFdy(vPosMundo);
          vec3 r1 = cross(dpy, vec3(0.0, 1.0, 0.0)), r2 = cross(vec3(0.0, 1.0, 0.0), dpx);
          float det = dot(dpx, r1);
          vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
          nW = normalize(abs(det) * nW - grad * 1.0);
        }
      `,
    }
  );

  const latao = new THREE.MeshStandardMaterial({ color: M.latao.cor, metalness: 1, roughness: M.latao.rugosidade, envMapIntensity: 1 });
  const ferro = new THREE.MeshStandardMaterial({ color: M.ferro.cor, metalness: 0.75, roughness: M.ferro.rugosidade });
  const madeira = new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.85 });
  const pergaminho = new THREE.MeshStandardMaterial({ color: 0xcdb68a, roughness: 0.92, side: THREE.DoubleSide });
  const couro = new THREE.MeshStandardMaterial({ color: 0x4a2a1c, roughness: 0.8 });
  const escuro = new THREE.MeshBasicMaterial({ color: 0x000000 }); // fundo de passagens sem luz

  cache = { blocos, lisa, cupula, piso, latao, ferro, madeira, pergaminho, couro, escuro };
  return cache;
}

export function texturasDoObservatorioProntas() {
  return Promise.all(pendentes);
}
