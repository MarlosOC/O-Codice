// Materiais compartilhados da sala. Ponto ÚNICO de troca de texturas:
// a Fase 4 substitui as procedurais por texturas CC0, e o tapete e o mapa
// poderão vir de imagens do usuário.
import * as THREE from 'three';
import * as tex from './texturas.js';

const ESCALA_PEDRA = 2.0; // metros cobertos por uma repetição da textura de pedra
const ESCALA_LAJE = 2.8;
const ESCALA_TABUA = 1.6;
const ESCALA_MADEIRA = 1.2;

let cache = null;

function repetir(t, metros) {
  t.repeat.set(1 / metros, 1 / metros);
  return t;
}

export function materiais() {
  if (cache) return cache;
  const pedra = tex.alvenaria({ semente: 7, base: '#77706a', fiadas: 9 });
  const laje = tex.alvenaria({ semente: 13, base: '#5e5953', fiadas: 5, variacao: 0.08 });
  const tabuas = tex.tabuas({ semente: 23, base: '#4c3c2e' });
  const madeiraViga = tex.madeira({ semente: 31, base: '#45362a', veios: 70 });

  cache = {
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
    // fundo da estante: tábuas verticais
    tabuasVerticais: (() => {
      const t = tabuas.clone();
      t.rotation = Math.PI / 2;
      t.repeat.set(1 / ESCALA_TABUA, 1 / ESCALA_TABUA);
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });
    })(),
    madeiraEstante: new THREE.MeshStandardMaterial({ map: repetir(tex.madeira({ semente: 17, base: '#55432f', veios: 90 }), ESCALA_MADEIRA), roughness: 0.8 }),
    madeiraMesa: new THREE.MeshStandardMaterial({ map: repetir(tex.madeira({ semente: 41, base: '#6a533c', veios: 90 }), ESCALA_MADEIRA), roughness: 0.82 }),
    madeiraBau: new THREE.MeshStandardMaterial({ map: repetir(tex.madeira({ semente: 55, base: '#54402c' }), ESCALA_MADEIRA * 0.6), roughness: 0.8 }),
    tapete: new THREE.MeshStandardMaterial({ map: tex.tapete({ base: '#6b5a48', borda: '#3b3029' }), roughness: 1 }),
    mapa: new THREE.MeshStandardMaterial({ map: tex.pergaminhoMapa(), roughness: 0.95, side: THREE.DoubleSide }),
  };
  return cache;
}
