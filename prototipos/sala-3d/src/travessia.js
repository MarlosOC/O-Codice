// A travessia entre a biblioteca e o Observatório das Constelações, e o Observatório em si
// (a cena, a câmera, o pós-processamento e os controles dele).
//
// Clicar na passagem ciano: a câmera da biblioteca se vira para a porta e entra no
// corredor; a luz ciano toma a tela (o véu); por trás dele as cenas trocam e a câmera sai
// pelo arco de entrada do Observatório, seguindo o mesmo movimento, até a vista inicial.
// A volta (botão, Esc ou clicar no arco ciano às costas) faz o caminho inverso.
//
// O Observatório é montado em segundo plano depois que a biblioteca abre (preparar()); se
// alguém clicar na porta antes de ele ficar pronto, o véu segura a tela até ficar.
// A Teia em si (constelação da era, escolha, painel, nomes, busca, laços pendentes) fica em
// obs-teia.js; aqui ficam a câmera, o mouse e as teclas, que repassam a ela o que é dela.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { criarObservatorio } from './observatorio.js';
import { criarAneis } from './aneis.js';
import { criarCeu } from './ceu.js';
import { criarLuzesObservatorio } from './obs-luzes.js';
import { criarCameraObservatorio } from './obs-camera.js';
import { criarPosObservatorio } from './obs-pos.js';
import { materiaisObservatorio, texturasDoObservatorioProntas } from './obs-materiais.js';
import { criarRotulos } from './interface.js';
import { criarTeiaDoObservatorio } from './obs-teia.js';
import { criarPoeiraObservatorio } from './obs-poeira.js';
import { pixelRatio, ajustarSombra, atualizarSombras } from './qualidade.js';
import { camadaAberta } from './folio.js';
import { botao } from './ui/componentes.js';

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

const suave = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// parte parada e chega em velocidade constante / parte em velocidade constante e para
const acelera = (s) => 2 * s * s - s * s * s;
const freia = (s) => s + s * s - s * s * s;

// Caminho da câmera: curva pelas posições + para onde olhar em cada instante.
function caminho(pontos, olhar) {
  const curva = new THREE.CatmullRomCurve3(pontos, false, 'centripetal', 0.5);
  return { curva, olhar };
}

// abrirFonte(fonte, nome): abre o livro do Acervo na página de um laço vindo dos livros
export function criarTravessia({ renderer, cam, pos, luzes, poeira, interacoes, params, eras, lacos, qualidade, somenteLeitura = false, abrirFonte = null }) {
  const O = CONFIG.observatorio;
  const TV = O.travessia;
  const exposicaoBiblioteca = CONFIG.render.exposicao;
  let obs = null;
  let preparando = null;
  let estado = 'biblioteca'; // biblioteca | indo | observatorio | voltando
  let fase = null; // { nome, t, duracao, caminho, cena: 'biblioteca' | 'observatorio' }
  let quadrosNoObs = 0;
  let depoisDeVoltar = null; // o que fazer ao chegar na biblioteca (abrir um livro)

  // ---------------------------------------------------------------- interface
  const veu = el('div', 'veu-ciano');
  document.body.appendChild(veu);
  const barra = el('div', 'obs-barra arc-painel');
  const voltar = botao('Voltar à biblioteca', () => sair(), { icone: 'anterior', dica: 'Voltar à biblioteca (Esc)' });
  const dica = el('div', 'obs-dica');
  [['Clique', 'escolher'], ['Arrastar', 'girar'], ['Roda', 'aproximar'], ['Ctrl+K', 'buscar'], ['Esc', 'voltar']].forEach(([k, t], i) => {
    if (i) dica.append(el('span', 'dica-sep', '·'));
    dica.append(el('kbd', '', k), el('span', '', ` ${t}`));
  });
  // (o nível de qualidade fica em Configurações, no menu de pausa)
  barra.append(voltar, dica);
  for (const ev of ['pointerdown', 'mousedown', 'wheel']) barra.addEventListener(ev, (e) => e.stopPropagation());
  document.body.appendChild(barra);
  const rotulos = criarRotulos();

  function definirEstado(e) {
    estado = e;
    document.body.classList.toggle('no-observatorio', e !== 'biblioteca');
    barra.classList.toggle('visivel', e === 'observatorio');
  }

  // ---------------------------------------------------------------- montagem
  function preparar() {
    if (preparando) return preparando;
    preparando = (async () => {
      const t0 = performance.now();
      const cena = new THREE.Scene();
      cena.background = new THREE.Color(0x000000);
      cena.fog = new THREE.FogExp2(O.neblina.cor, O.neblina.densidade);
      const sala = criarObservatorio();
      const aneis = criarAneis();
      const ceu = criarCeu();
      cena.add(sala.grupo, aneis.grupo, ceu.malha);
      const luzesObs = criarLuzesObservatorio(cena, sala);
      const camObs = criarCameraObservatorio(window.innerWidth / window.innerHeight);
      const posObs = criarPosObservatorio(renderer, cena, camObs.camera, luzesObs.posicoesTochas, qualidade);
      await texturasDoObservatorioProntas();
      // reflexos do latão: a própria sala vista do centro (sem os anéis)
      aneis.grupo.visible = false;
      luzesObs.atualizar(0);
      const pmrem = new THREE.PMREMGenerator(renderer);
      const ambiente = pmrem.fromScene(cena, 0.02, 0.1, 400, { position: new THREE.Vector3(...O.centro), size: 256 }).texture;
      pmrem.dispose();
      aneis.grupo.visible = true;
      for (const m of [...aneis.materiais, materiaisObservatorio().latao, materiaisObservatorio().ferro]) {
        m.envMap = ambiente;
        m.needsUpdate = true;
      }
      // a constelação e a poeira (depois do reflexo do latão, que não as mostra); com ?t
      // (tempo congelado, capturas) a constelação já aparece assentada
      const teia = criarTeiaDoObservatorio({
        cena, cam: camObs, eras, lacos, params, barra, somenteLeitura, abrirFonte,
        abrirNoLivro: (id) => sair({ depois: () => interacoes.abrirNoLivro(id) }),
        temLivro: (id) => !!interacoes.volumeDoCapitulo(id),
      });
      const poeiraObs = criarPoeiraObservatorio();
      cena.add(poeiraObs.pontos);
      await renderer.compileAsync(cena, camObs.camera);
      obs = {
        cena, sala, aneis, ceu, luzes: luzesObs, cam: camObs, pos: posObs, ambiente, teia, poeira: poeiraObs,
        get constelacao() {
          return teia.constelacao;
        },
      };
      aplicarQualidade(qualidade.atual);
      qualidade.aoMudar(aplicarQualidade);
      redimensionar();
      console.info(`Observatório pronto em ${Math.round(performance.now() - t0)} ms`);
      return obs;
    })();
    return preparando;
  }

  // nível de qualidade: a sombra do luar e a poeira; o pós cuida do resto (obs-pos.js) e o
  // tamanho dos alvos segue o pixel ratio do nível
  function aplicarQualidade(q) {
    ajustarSombra(obs.luzes.luar, O.luzes.luar.sombra, q);
    obs.poeira.definirFracao(q.poeira);
    redimensionar();
  }

  function redimensionar() {
    if (!obs) return;
    const l = window.innerWidth, a = window.innerHeight;
    const pr = pixelRatio(window.devicePixelRatio, qualidade.atual);
    obs.cam.camera.aspect = l / a;
    obs.cam.camera.updateProjectionMatrix();
    obs.pos.redimensionar(l, a, pr);
    obs.teia.redimensionar(l * pr, a * pr);
    obs.poeira.redimensionar(a * pr, obs.cam.camera.fov);
  }
  window.addEventListener('resize', redimensionar);

  // ---------------------------------------------------------------- caminhos
  const P = CONFIG.passagem;
  const yB = 1.45;
  function caminhoIda() {
    const c = cam.camera;
    const p0 = c.position.clone();
    const olharInicial = p0.clone().add(c.getWorldDirection(new THREE.Vector3()).multiplyScalar(3));
    return caminho(
      [p0, new THREE.Vector3(1.3, yB, -0.85), new THREE.Vector3(1.95, yB, P.z), new THREE.Vector3(2.7, yB, P.z), new THREE.Vector3(3.7, yB, P.z), new THREE.Vector3(4.7, yB, P.z)],
      (s, p, tangente) => olharInicial.clone().lerp(p.clone().addScaledVector(tangente, 3), suave(0, 0.5, s))
    );
  }
  function caminhoChegada() {
    const e = obs.sala.entrada;
    const final = obs.cam.poseInicial;
    return caminho(
      [e.fundo.clone().add(new THREE.Vector3(0, 0, 0.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0)), e.fundo, e.boca, final.pos],
      (s, p, tangente) => p.clone().addScaledVector(tangente, 3).lerp(final.alvo, suave(0.15, 1, s))
    );
  }
  function caminhoSaida() {
    const e = obs.sala.entrada;
    const c = obs.cam.camera;
    const alvo = new THREE.Vector3(...O.camera.alvo); // o centro (não a estrela em foco)
    const olharAgora = c.position.clone().add(c.getWorldDirection(new THREE.Vector3()).multiplyScalar(c.position.distanceTo(alvo)));
    // dá a volta pela órbita até a frente da entrada (nunca atravessa a constelação)
    const s0 = new THREE.Spherical().setFromVector3(c.position.clone().sub(alvo));
    const sf = new THREE.Spherical().setFromVector3(obs.cam.poseInicial.pos.clone().sub(alvo));
    let dTheta = sf.theta - s0.theta;
    dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
    const pontos = [];
    const n = Math.max(1, Math.ceil(Math.abs(dTheta) / 0.5));
    for (let k = 0; k <= n; k++) {
      const f = k / n;
      const s = new THREE.Spherical(THREE.MathUtils.lerp(s0.radius, sf.radius, f), THREE.MathUtils.lerp(s0.phi, sf.phi, f), s0.theta + dTheta * f);
      pontos.push(new THREE.Vector3().setFromSpherical(s).add(alvo));
    }
    pontos.push(e.boca.clone(), e.fundo.clone());
    const inicio = pontos.length > 3 ? 0.55 : 0.2;
    return {
      ...caminho(pontos, (s, p, tangente) =>
        olharAgora.clone().lerp(alvo, suave(0, 0.3, s)).lerp(p.clone().addScaledVector(tangente, 3), suave(inicio, Math.min(0.95, inicio + 0.35), s))),
      duracao: TV.volta + Math.abs(dTheta) * 0.45,
    };
  }
  function caminhoRetorno() {
    // pose final: a vista inicial da biblioteca, como a câmera dela a calcula
    cam.redefinir();
    cam.ativar(true);
    cam.atualizar(1 / 60);
    const final = cam.camera.position.clone();
    const olharFinal = final.clone().add(cam.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(3));
    cam.ativar(false);
    return caminho(
      [new THREE.Vector3(4.7, yB, P.z), new THREE.Vector3(3.5, yB, P.z), new THREE.Vector3(2.35, yB, P.z), new THREE.Vector3(1.45, yB, -1.15), final],
      (s, p, tangente) => p.clone().addScaledVector(tangente, 3).lerp(olharFinal, suave(0.2, 0.8, s))
    );
  }

  function posicionar(camera, cmn, u, s) {
    const p = cmn.curva.getPointAt(Math.min(1, Math.max(0, u)));
    const tangente = cmn.curva.getTangentAt(Math.min(0.999, Math.max(0.001, u)));
    camera.position.copy(p);
    camera.lookAt(cmn.olhar(s, p, tangente));
  }

  // ---------------------------------------------------------------- entrar e sair
  function entrar() {
    if (estado !== 'biblioteca') return;
    // com laços pendentes, a Teia fica escondida até o usuário decidir
    preparar().then(() => obs.teia.antesDeEntrar());
    interacoes.pausar(true);
    cam.ativar(false);
    definirEstado('indo');
    fase = { nome: 'ida', t: 0, duracao: TV.ida, caminho: caminhoIda(), cena: 'biblioteca' };
  }

  // depois: o que fazer ao chegar na biblioteca (abrir o livro de uma estrela)
  function sair({ depois = null } = {}) {
    if (estado !== 'observatorio') return;
    depoisDeVoltar = depois;
    obs.cam.ativar(false);
    obs.teia.aoSair();
    definirEstado('voltando');
    const c = caminhoSaida();
    obs.cam.voltarAoInicio();
    fase = { nome: 'saida', t: 0, duracao: c.duracao, caminho: c, cena: 'observatorio' };
    rotulos.comecar();
    rotulos.terminar();
    document.body.classList.remove('cursor-mao', 'cursor-segurando');
  }

  // abrir já no Observatório (?observatorio): sem travessia
  async function abrirDireto() {
    interacoes.pausar(true);
    cam.ativar(false);
    definirEstado('indo');
    veu.style.opacity = '1';
    await preparar();
    obs.teia.antesDeEntrar();
    obs.cam.voltarAoInicio();
    obs.cam.ativar(true);
    obs.cam.definirOrbita({}, true);
    fase = null;
    veu.style.opacity = '0';
    definirEstado('observatorio');
    obs.teia.aoChegar();
  }

  // ---------------------------------------------------------------- mouse no Observatório
  const canvas = renderer.domElement;
  const raio = new THREE.Raycaster();
  const ndc = new THREE.Vector2(-9, -9);
  const mouse = { x: -1, y: -1, dentro: false };
  let sobreSaida = false;
  let sobreEstrela = -1;
  canvas.addEventListener('pointerdown', (e) => {
    if (estado !== 'observatorio' || e.button !== 0) return;
    obs.cam.comecarArrasto(e.clientX, e.clientY);
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    Object.assign(mouse, { x: e.clientX, y: e.clientY, dentro: true });
    if (estado !== 'observatorio') return;
    if (obs.cam.moverArrasto(e.clientX, e.clientY) > 6) document.body.classList.add('cursor-segurando');
  });
  canvas.addEventListener('pointerup', (e) => {
    if (estado !== 'observatorio' || e.button !== 0) return;
    const moveu = obs.cam.soltarArrasto();
    document.body.classList.remove('cursor-segurando');
    if (moveu > 6) return;
    // clique: a estrela sob o cursor (ou, no vazio, solta a escolhida); senão, o arco de saída
    if (sobreEstrela >= 0 || !sobreSaida) obs.teia.clicar(e.clientX, e.clientY, obs.cam.camera);
    else sair();
  });
  canvas.addEventListener('pointerleave', () => {
    mouse.dentro = false;
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (estado !== 'observatorio') return;
      e.preventDefault();
      const escala = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
      obs.cam.rolar(e.deltaY * escala);
    },
    { passive: false }
  );
  window.addEventListener('keydown', (e) => {
    if (estado !== 'observatorio' || camadaAberta()) return;
    if (obs.teia.teclas(e)) return;
    if (e.key === 'Escape') sair();
  });

  // o que está sob o cursor (uma estrela vem antes do arco de saída) e os nomes
  function rotularObservatorio() {
    const camera = obs.cam.camera;
    const livre = mouse.dentro && !obs.teia.ocupada && !document.body.classList.contains('cursor-segurando');
    sobreEstrela = livre ? obs.teia.estrelaEm(mouse.x, mouse.y, camera) : -1;
    obs.constelacao?.definirSobre(sobreEstrela);
    if (livre && sobreEstrela < 0) {
      raio.setFromCamera(ndc, camera);
      const hit = raio.intersectObjects([obs.sala.grupo], true)[0];
      sobreSaida = hit?.object === obs.sala.entrada.alvo;
    } else sobreSaida = false;
    obs.sala.entrada.brilho.uniforms.realce.value += ((sobreSaida ? 1 : 0) - obs.sala.entrada.brilho.uniforms.realce.value) * 0.15;
    document.body.classList.toggle('cursor-mao', (sobreSaida || sobreEstrela >= 0) && !document.body.classList.contains('cursor-segurando'));
    rotulos.comecar();
    if (sobreSaida) {
      const v = obs.sala.entrada.boca.clone().add(new THREE.Vector3(0, 3.2, 0)).project(camera);
      if (v.z < 1) rotulos.mostrar('Voltar à biblioteca', (v.x + 1) / 2 * window.innerWidth, (1 - v.y) / 2 * window.innerHeight, { principal: true, categoria: 'Passagem' });
    }
    obs.teia.rotular(rotulos, camera, sobreEstrela);
    rotulos.terminar();
  }

  // ---------------------------------------------------------------- por quadro
  function renderizarBiblioteca(tempo) {
    renderer.toneMappingExposure = exposicaoBiblioteca;
    luzes.atualizar(tempo);
    poeira.atualizar(tempo);
    pos.renderizar(tempo, luzes.forcaNevoa);
  }
  function renderizarObservatorio(dt, tempo) {
    renderer.toneMappingExposure = O.exposicao;
    atualizarSombras([obs.luzes.luar], quadrosNoObs, qualidade.atual);
    obs.cam.atualizar(dt);
    obs.teia.atualizar(dt, tempo, obs.cam.camera);
    obs.poeira.atualizar(tempo);
    obs.aneis.atualizar(tempo, obs.cam.camera, obs.teia.foco, dt);
    obs.ceu.atualizar(tempo);
    obs.luzes.atualizar(tempo);
    obs.pos.definirFoco(obs.teia.foco, obs.teia.constelacao); // a profundidade de campo segue a estrela escolhida
    obs.pos.renderizar(tempo, dt);
    quadrosNoObs++;
  }

  // devolve true quando cuidou do quadro (a biblioteca não deve renderizar)
  function quadro(dt, tempo) {
    if (estado === 'biblioteca') return false;
    if (estado === 'observatorio') {
      renderizarObservatorio(dt, tempo);
      rotularObservatorio(); // depois da câmera e das estrelas deste quadro
      return true;
    }
    if (!fase) {
      // esperando o Observatório (véu cheio)
      if (obs && quadrosNoObs === 0) renderizarObservatorio(dt, tempo);
      return true;
    }
    fase.t += dt;
    const s = Math.min(1, fase.t / fase.duracao);
    let v = 0;
    if (fase.nome === 'ida') {
      posicionar(cam.camera, fase.caminho, acelera(s), s);
      v = suave(0.5, 1, s);
      renderizarBiblioteca(tempo);
      if (s >= 1 && obs) {
        quadrosNoObs = 0;
        fase = { nome: 'chegada', t: 0, duracao: TV.chegada, caminho: caminhoChegada(), cena: 'observatorio' };
      }
    } else if (fase.nome === 'chegada') {
      posicionar(obs.cam.camera, fase.caminho, freia(s), s);
      v = 1 - suave(0, 0.5, s);
      renderizarObservatorioParado(tempo, dt);
      if (s >= 1) {
        obs.cam.ativar(true);
        obs.cam.assumirPose();
        fase = null;
        definirEstado('observatorio');
        obs.teia.aoChegar();
      }
    } else if (fase.nome === 'saida') {
      posicionar(obs.cam.camera, fase.caminho, acelera(s), s);
      v = suave(0.45, 1, s);
      renderizarObservatorioParado(tempo, dt);
      if (s >= 1) fase = { nome: 'retorno', t: 0, duracao: TV.retorno, caminho: caminhoRetorno(), cena: 'biblioteca' };
    } else if (fase.nome === 'retorno') {
      posicionar(cam.camera, fase.caminho, freia(s), s);
      v = 1 - suave(0, 0.5, s);
      renderizarBiblioteca(tempo);
      if (s >= 1) {
        fase = null;
        cam.ativar(true);
        interacoes.pausar(false);
        definirEstado('biblioteca');
        interacoes.atualizarRestaurar();
        const depois = depoisDeVoltar;
        depoisDeVoltar = null;
        depois?.();
      }
    }
    veu.style.opacity = v.toFixed(3);
    return true;
  }
  // durante a travessia, a câmera do Observatório é posta pelo caminho (não pela órbita)
  function renderizarObservatorioParado(tempo, dt) {
    renderer.toneMappingExposure = O.exposicao;
    atualizarSombras([obs.luzes.luar], quadrosNoObs, qualidade.atual);
    obs.teia.atualizar(dt, tempo, obs.cam.camera);
    obs.poeira.atualizar(tempo);
    obs.aneis.atualizar(tempo, obs.cam.camera, obs.teia.foco, dt);
    obs.ceu.atualizar(tempo);
    obs.luzes.atualizar(tempo);
    obs.pos.definirFoco(obs.teia.foco); // a profundidade de campo segue a estrela escolhida
    obs.pos.renderizar(tempo, dt);
    quadrosNoObs++;
  }

  if (params.has('observatorio')) abrirDireto();

  return {
    preparar,
    /** os dados mudaram (as eras já foram trocadas); a Teia ainda não montada já nasce com eles */
    atualizarDados() {
      preparando?.then(() => obs.teia.atualizarDados(estado !== 'biblioteca'));
    },
    entrar,
    sair,
    quadro,
    get estado() {
      return estado;
    },
    get fase() {
      return fase?.nome ?? null;
    },
    // pronto para capturas: na biblioteca, ou no Observatório já desenhado
    get estavel() {
      return params.has('observatorio') ? estado === 'observatorio' && quadrosNoObs > 3 : true;
    },
    get obs() {
      return obs;
    },
  };
}
