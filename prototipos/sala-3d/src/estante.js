// Estante da parede central: duas metades separadas por um montante, seis níveis
// de cada lado (cada metade de nível = uma era, 12 no total). Os livros são criados
// a partir dos dados em livros.js, nas metades que esta função devolve.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import * as tex from './texturas.js';
import { materiais } from './materiais.js';
import { caixa, plano } from './geometria.js';

export function criarEstante() {
  const E = CONFIG.estante;
  const S = CONFIG.sala;
  const mat = materiais();
  const grupo = new THREE.Group();
  grupo.name = 'estante';
  const zTras = S.fundo + 0.02;
  const zFrente = zTras + E.profundidade;
  const zMeio = (zTras + zFrente) / 2;
  const x0 = -E.largura / 2;
  const x1 = E.largura / 2;

  const peca = (l, a, p, x, y, z, m = mat.madeiraEstante) => {
    const malha = new THREE.Mesh(caixa(l, a, p), m);
    malha.position.set(x, y, z);
    malha.castShadow = true;
    malha.receiveShadow = true;
    grupo.add(malha);
    return malha;
  };

  // fundo de tábuas verticais
  const fundo = new THREE.Mesh(plano(E.largura, E.altura), mat.tabuasVerticais);
  fundo.position.set(0, E.altura / 2, zTras);
  fundo.receiveShadow = true;
  grupo.add(fundo);

  // postes (laterais e montante central), um pouco mais fundos que as tábuas
  peca(E.espessuraLateral, E.altura, E.profundidade + 0.04, x0 + E.espessuraLateral / 2, E.altura / 2, zMeio + 0.02);
  peca(E.espessuraLateral, E.altura, E.profundidade + 0.04, x1 - E.espessuraLateral / 2, E.altura / 2, zMeio + 0.02);
  peca(E.espessuraMontante, E.altura, E.profundidade + 0.06, 0, E.altura / 2, zMeio + 0.03);
  // travessa superior larga e rodapé
  peca(E.largura, E.cornija, 0.1, 0, E.altura - E.cornija / 2, zFrente - 0.03);
  peca(E.largura, 0.04, E.profundidade, 0, E.altura - 0.02, zMeio);
  peca(E.largura, E.rodape, E.profundidade, 0, E.rodape / 2, zMeio);

  // níveis: as tábuas ficam entre o rodapé e a travessa superior
  const yBase = E.rodape;
  const yTopo = E.altura - E.cornija;
  const hNivel = (yTopo - yBase) / E.niveis;
  const internoEsq = [x0 + E.espessuraLateral, -E.espessuraMontante / 2];
  const internoDir = [E.espessuraMontante / 2, x1 - E.espessuraLateral];
  const rnd = tex.aleatorio(5);
  for (let i = 1; i < E.niveis; i++) {
    const y = yBase + i * hNivel;
    for (const [a, b] of [internoEsq, internoDir]) {
      const tabua = peca(b - a, E.espessuraTabua, E.profundidade - 0.02, (a + b) / 2, y, zMeio + 0.01);
      tabua.rotation.z = (rnd() - 0.5) * 0.006; // tábuas velhas, levemente fora de nível
    }
  }

  // as 12 metades de nível (eras), de cima para baixo, esquerda antes da direita
  const metades = [];
  for (let nivel = 0; nivel < E.niveis; nivel++) {
    const yPiso = yTopo - (nivel + 1) * hNivel + (nivel === E.niveis - 1 ? 0 : E.espessuraTabua / 2);
    const yTeto = yTopo - nivel * hNivel - (nivel === 0 ? 0 : E.espessuraTabua / 2);
    for (const [lado, [a, b]] of [['esquerda', internoEsq], ['direita', internoDir]]) {
      metades.push({ nivel, lado, x0: a, x1: b, yPiso, yTeto, zTras: zTras + 0.02, zFrente });
    }
  }

  return { grupo, metades };
}
