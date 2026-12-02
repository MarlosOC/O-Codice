// Auxiliares de geometria.
import * as THREE from 'three';

// Caixa com UV em metros, com o "u" de cada face na direção mais longa daquela face
// (o veio da madeira acompanha o comprimento da peça).
export function caixa(l, a, p) {
  const geo = new THREE.BoxGeometry(l, a, p);
  const dims = [l, a, p];
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    const k = Math.abs(n.x) > 0.5 ? 0 : Math.abs(n.y) > 0.5 ? 1 : 2;
    const [e1, e2] = [0, 1, 2].filter((e) => e !== k);
    const [eu, ev] = dims[e1] >= dims[e2] ? [e1, e2] : [e2, e1];
    uv.setXY(i, v.getComponent(eu) + dims[eu] / 2, v.getComponent(ev) + dims[ev] / 2);
  }
  return geo;
}

// Plano com UV em metros.
export function plano(l, a, sl = 1, sa = 1) {
  const geo = new THREE.PlaneGeometry(l, a, sl, sa);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * l, uv.getY(i) * a);
  return geo;
}
