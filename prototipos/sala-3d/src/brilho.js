// Brilho suave de destaque para objetos comuns (mesa, baú, livro do Acervo, castiçal):
// cada malha ganha uma "casca" com a mesma geometria e um material aditivo que acende a
// borda (fresnel) e cobre a peça com um véu leve. A intensidade é animada.
import * as THREE from 'three';

function materialBrilho(cor) {
  return new THREE.ShaderMaterial({
    uniforms: { cor: { value: new THREE.Color(cor) }, forca: { value: 0 }, tempo: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal; varying vec3 vVista;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vVista = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 cor; uniform float forca; uniform float tempo;
      varying vec3 vNormal; varying vec3 vVista;
      void main() {
        float borda = 1.0 - abs(dot(normalize(vNormal), normalize(vVista)));
        float pulso = 0.85 + 0.15 * sin(tempo * 2.4);
        // véu bem leve + borda estreita. A sala é muito escura (a madeira reflete ~0,02 em
        // luz linear): somar mais que ~0,1 já deixa a peça chapada de amarelo.
        float v = (0.012 + 0.09 * pow(borda, 3.0)) * forca * pulso;
        gl_FragColor = vec4(cor * v, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthFunc: THREE.LessEqualDepth,
  });
}

// objetos: lista de Object3D (todas as malhas descendentes ganham casca)
export function criarBrilho(objetos, cor) {
  const material = materialBrilho(cor);
  const cascas = [];
  for (const raiz of objetos) {
    raiz.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.userData.ehCasca) return;
      if (o.material?.blending === THREE.AdditiveBlending) return; // chama, névoa
      const casca = new THREE.Mesh(o.geometry, material);
      casca.userData.ehCasca = true;
      casca.raycast = () => {};
      casca.renderOrder = 5;
      casca.visible = false;
      cascas.push([o, casca]);
    });
  }
  for (const [o, casca] of cascas) o.add(casca);
  let atual = 0;
  let alvo = 0;
  return {
    definir(v) {
      alvo = v;
    },
    atualizar(dt, tempo) {
      atual += (alvo - atual) * (1 - Math.exp(-9 * dt));
      if (Math.abs(atual - alvo) < 1e-3) atual = alvo;
      material.uniforms.forca.value = atual;
      material.uniforms.tempo.value = tempo;
      const vis = atual > 1e-3;
      for (const [, c] of cascas) c.visible = vis;
    },
  };
}
