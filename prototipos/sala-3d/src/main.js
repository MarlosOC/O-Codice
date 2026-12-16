// Ponto de entrada: monta a cena, o laço de renderização e os controles globais.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { criarSala } from './sala.js';
import { criarEstante } from './estante.js';
import { criarMesa } from './mesa.js';
import { criarLuzes } from './luzes.js';
import { criarPoeira } from './particulas.js';
import { criarCamera } from './camera.js';
import { criarPos } from './pos.js';
import { cronometroDaPagina } from './cronometro-gpu.js';
import { criarQualidade, pixelRatio, ajustarSombra, atualizarSombras } from './qualidade.js';
import { criarDepuracao } from './depuracao.js';
import { arrumar, ORDENS_ERAS, ORDENS_TEMAS } from './acervo.js';
import { criarLivros } from './livros.js';
import { criarInteracoes } from './interacoes.js';
import { texturasProntas } from './materiais.js';
import { aplicarModelos, modelosDaUrl } from './modelos.js';
import { carregarFontesTexto } from './paginas.js';
import { aplicarSalvo } from './escrita.js';
import { lerEscritaSalva } from './escrever.js';
import { criarTravessia } from './travessia.js';
import { carregarDadosDoUsuario, erasDosDados } from './dados-usuario.js';
import { criarLacosPendentes, CHAVE_LACOS } from './lacos-pendentes.js';
import { noApp, conectarPonte, enviar, infoWebgl2, repassarErros, medirQuadros, lerDadosDoApp, aoMudarDados, chamar, ouvir, AVISO_SO_NO_APP } from './app.js';
import { criarPausa } from './pausa.js';
import { criarBau } from './bau.js';
import { criarAcervo, termoDoDestaque } from './acervo-pdf.js';
import { criarFolhaDoCapitulo } from './folha-capitulo.js';
import { camadaAberta } from './folio.js';

const R = CONFIG.render;
const params = new URLSearchParams(location.search);

// dentro do app (aba Scriptorium): a ponte com o Qt, e os erros vão para ele
repassarErros();
await conectarPonte();
// sem WebGL 2 o three.js não desenha: avisa o app (que mostra um aviso no lugar) e para aqui
const webgl = infoWebgl2();
if (!webgl) {
  enviar('avisarSemWebgl', 'O navegador embutido não conseguiu criar um contexto WebGL 2.');
  throw new Error('sem WebGL 2');
}
// nível de qualidade (alta, média, baixa): as duas salas; o seletor fica na barra de baixo
const qualidade = criarQualidade({ params });
// desenho por software (sem placa de vídeo acelerada): a qualidade baixa, com um aviso
const porSoftware = /swiftshader|llvmpipe|softpipe|basic render/i.test(webgl.gpu);
if (porSoftware && !params.has('qualidade')) qualidade.definir('baixa');

// ---------------------------------------------------------------- renderizador
// antialias desligado aqui: a cena passa pelo pós-processamento, que tem o próprio MSAA
// (CONFIG.render.msaa); o da tela final não teria efeito e só gastaria memória
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(pixelRatio(window.devicePixelRatio, qualidade.atual));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = R.exposicao;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // suave via shadow.radius (o PCFSoft saiu no r186)
renderer.info.autoReset = false;
document.getElementById('palco').appendChild(renderer.domElement);

// ---------------------------------------------------------------- cena
const cena = new THREE.Scene();
cena.background = new THREE.Color(R.fundo);
cena.fog = new THREE.FogExp2(R.neblina.cor, R.neblina.densidade);

const sala = criarSala();
const estante = criarEstante();
const mesa = criarMesa();
cena.add(sala.grupo, estante.grupo, mesa.grupo);

// texturas (CC0 / imagens do usuário) e modelos glTF do usuário, antes de mostrar a sala
// (?modelo=bau:modelos/bau.glb experimenta um modelo sem editar o config)
const modelosTrocados = await Promise.all([
  texturasProntas(),
  carregarFontesTexto(), // texto das páginas do livro aberto
  aplicarModelos(mesa.trocaveis, { ...CONFIG.modelos, ...modelosDaUrl(location.search) }, renderer),
]).then(([, , trocadas]) => trocadas);

// livros a partir dos dados (criarLivros espera as fontes, os emblemas e o couro)
const ordemEras = ORDENS_ERAS[params.get('ordem')] || CONFIG.estante.ordemEras;
// no app: os dados do códice, pela ponte (só leitura, por enquanto). No protótipo solto,
// ?dados=usuario: a cópia dos dados do app (public/usuario), só para olhar; senão, o exemplo
// (que só é carregado fora do app)
const dadosUsuario = noApp ? ((await lerDadosDoApp()) || { entries: [] }) : params.get('dados') === 'usuario' ? await carregarDadosDoUsuario() : null;
// ?estresse: as 12 eras cheias (3 volumes de cada tema), para medir a estante lotada
const eras = params.has('estresse')
  ? Array.from({ length: 12 }, (_, k) => ({
      numero: k + 1,
      nome: `Era ${k + 1}`,
      entradas: ['lore', 'local', 'faccao', 'personagem', 'jogador', 'evento', 'item'].flatMap((cat) =>
        Array.from({ length: 600 }, (_, i) => ({ id: `${k}-${cat}-${i}`, category: cat, name: `${cat} ${i}`, createdAt: String(i).padStart(5, '0') }))
      ),
    }))
  : dadosUsuario
    ? erasDosDados(dadosUsuario)
    : aplicarSalvo((await import('../data/exemplo.json')).default.eras, lerEscritaSalva()); // o que foi escrito nos livros (no navegador)
// no ?estresse, o que se escreve não é guardado (os dados são inventados); com os dados do
// usuário também não (são uma cópia, só para olhar)
const guardarEscrita = !params.has('estresse') && !dadosUsuario;
// só leitura: a cópia dos dados do app aberta no protótipo solto (no app, tudo se grava)
const somenteLeitura = !noApp && !!dadosUsuario;
// laços sugeridos ainda pendentes (a porta crepita; o Observatório pede a decisão)
const lacos = criarLacosPendentes({
  eras: params.has('estresse') ? [] : eras,
  chave: dadosUsuario ? `${CHAVE_LACOS}:usuario` : CHAVE_LACOS,
  guardar: !somenteLeitura && !noApp, // no app, a decisão vai para os dados (aoDecidir)
  aoDecidir: noApp ? decidirNoApp : null,
});
// no app, a decisão vira um laço gravado (ou uma recusa) em codice_dados.json
function decidirNoApp(s, aprovar) {
  chamar('decidirLaco', { chave: s.chave, aprovar: aprovar || null }).then((r) => {
    if (!r?.ok) interacoes?.aviso(r?.erro || 'Não foi possível gravar a decisão');
  });
}
// ?temas=alternado (ou vale, arco, tamanho) troca a ordem dos grupos de tema
const ordemTemas = ORDENS_TEMAS[params.get('temas')] || CONFIG.estante.ordemTemas;
const arrumacao = arrumar(eras, estante.metades, ordemEras, { ordemTemas });
for (const a of arrumacao.avisos) console.warn(a);
const livros = await criarLivros(arrumacao, renderer);
cena.add(livros.grupo);

const luzes = criarLuzes(cena, {
  contJanela: sala.contJanela,
  pontoChama: mesa.pontoChama,
  brilhoPassagem: sala.brilhoPassagem,
});
// ?claro: luz ambiente forte, só para inspecionar a geometria
if (params.has('claro')) cena.add(new THREE.AmbientLight(0xffffff, 3));
const poeira = criarPoeira();
cena.add(poeira.pontos);

const cam = criarCamera(window.innerWidth / window.innerHeight);
cam.ligarZoom(renderer.domElement, [sala.grupo, estante.grupo, mesa.grupo, livros.grupo]);
const pos = criarPos(renderer, cena, cam.camera, qualidade);
const depuracao = criarDepuracao(renderer);

// ---------------------------------------------------------------- interações (Fase 3)
const interacoes = criarInteracoes({
  renderer, cam, cena, sala, estante, mesa, livros, luzes, pos, eras, ordemEras, ordemTemas, guardarEscrita, somenteLeitura, lacos, qualidade,
  tempo: () => tempo,
  entrarNaTeia: () => travessia.entrar(),
  abrirObjeto: (chave) => abrirObjeto(chave),
  abrirPausa: () => pausa.abrir(),
  abrirFolha: (caps) => folha.abrir(caps),
  // no app, o que se escreve nos livros vai para os dados; fora dele, para o navegador
  gravarCapitulos: noApp ? (itens) => chamar('salvarCapitulos', { itens }) : null,
  buscarTrechos: noApp ? (q) => chamar('buscarNosLivros', q).then((r) => (Array.isArray(r) ? r : [])) : null,
  abrirTrecho: (t, q) => acervo.ler(t.livro, t.pagina, { destaque: termoDoDestaque(t, q), ate: t.ate }),
});

// ---------------------------------------------------------------- o que fica fora da cena
// (camadas de pergaminho por cima: menu de pausa, baú, Acervo, a folha do capítulo)
const aviso = (t) => interacoes.aviso(t);
if (porSoftware) setTimeout(() => aviso('Sem aceleração de vídeo: a sala usa a qualidade baixa'), 2500);
const pausa = criarPausa({
  qualidade,
  aviso,
  aoAbrir: () => {
    interacoes.pausar(true);
    definirPausa(true);
  },
  aoFechar: () => {
    definirPausa(false);
    interacoes.pausar(false);
  },
  temPendencias: () => interacoes.temPendencias(),
});
const bau = criarBau({ aviso, aoFechar: () => interacoes.voltarDoObjeto() });
const acervo = criarAcervo({ aviso, aoFechar: () => interacoes.voltarDoObjeto() });
const todasAsEntradas = () => eras.flatMap((e) => e.entradas || []);
const folha = criarFolhaDoCapitulo({
  todasAsEntradas,
  gravar: (id, campos) => chamar('salvarFolha', { id, campos }),
  arrancar: (id) => chamar('excluirEntrada', id),
  abrirFonte: (f, e) => acervo.ler(f.livro_id, f.pagina, { destaque: typeof e === 'string' ? e : e?.name }),
  aviso,
});
// a câmera vai até o objeto; o que ele guarda abre quando ela chega
let esperaObjeto = null;
function abrirObjeto(chave) {
  clearTimeout(esperaObjeto);
  interacoes.irAoObjeto(chave);
  esperaObjeto = setTimeout(() => {
    if (interacoes.naObjeto !== chave) return;
    if (chave === 'bau') bau.abrir();
    else if (chave === 'acervo') acervo.abrir();
    else if (chave === 'mapa') {
      if (!noApp) return aviso(AVISO_SO_NO_APP);
      chamar('abrirMapa');
    }
  }, 950);
}
// o mapa (Qt, por cima da sala) fechou: a câmera volta; Ctrl+K no mapa abre a busca da sala
ouvir('mapaFechou', () => interacoes.voltarDoObjeto());
ouvir('abrirBusca', () => {
  if (!camadaAberta() && travessia.estado === 'biblioteca') interacoes.busca.abrir();
});

// ---------------------------------------------------------------- Observatório (a Teia)
// a sala atrás da passagem ciano; ?observatorio abre direto nela
const travessia = criarTravessia({
  renderer, cam, pos, luzes, poeira, interacoes, params, eras, lacos, qualidade, somenteLeitura,
  abrirFonte: noApp ? (f, nome) => acervo.ler(f.livro_id, f.pagina, { destaque: nome }) : null,
});

// a porta crepita enquanto houver laços pendentes; as contas são feitas era por era, quando
// o navegador estiver ocioso (a maior era leva ~0,1 s)
const ocioso = (fn) => (window.requestIdleCallback || ((f) => setTimeout(f, 30)))(fn, { timeout: 1500 });
function contarPendentes() {
  const fila = [...eras];
  const proxima = () => {
    const era = fila.shift();
    if (era) {
      lacos.daEra(era.numero);
      ocioso(proxima);
    } else {
      const ha = lacos.total > 0;
      if (ha !== luzes.lacosPendentes) luzes.definirLacosPendentes(ha, tempo);
    }
  };
  ocioso(proxima);
}
lacos.aoMudar(contarPendentes);

// ---------------------------------------------------------------- dados novos (app)
// A cada salvamento no app, os dados novos chegam pela ponte: as eras são trocadas no lugar
// (todos os módulos guardam a mesma lista), a estante se refaz (só as malhas, se surgiu ou
// sumiu um volume) e a constelação se refaz com as estrelas onde estavam.
function sincronizar(d) {
  const t0 = performance.now();
  eras.splice(0, eras.length, ...erasDosDados(d));
  interacoes.atualizarDados(); // com um livro aberto, espera ele fechar
  if (interacoes.leitura.ativa) interacoes.leitura.recarregar(); // o texto novo no livro aberto
  travessia.atualizarDados();
  lacos.invalidar(); // as sugestões são refeitas era a era (contarPendentes)
  window.__sala.sincronizacoes++;
  window.__sala.ultimaSincronizacaoMs = performance.now() - t0;
}
if (noApp) aoMudarDados(sincronizar);

// ---------------------------------------------------------------- tamanho
function redimensionar() {
  const l = window.innerWidth, a = window.innerHeight;
  const pr = pixelRatio(window.devicePixelRatio, qualidade.atual);
  renderer.setPixelRatio(pr);
  renderer.setSize(l, a);
  pos.redimensionar(l, a, pr);
  cam.camera.aspect = l / a;
  cam.camera.updateProjectionMatrix();
  poeira.redimensionar(a * pr, cam.camera.fov);
}
window.addEventListener('resize', redimensionar);
redimensionar();

// troca de nível: sombras da biblioteca e tamanho de tudo (o pixel ratio muda); o
// Observatório se ajusta sozinho (travessia.js)
function aplicarQualidade(q) {
  ajustarSombra(luzes.luar, R.sombraMapaLuar, q);
  ajustarSombra(luzes.vela, R.sombraMapaVela, q);
}
aplicarQualidade(qualidade.atual);
qualidade.aoMudar((q) => {
  aplicarQualidade(q);
  redimensionar();
});

// ---------------------------------------------------------------- laço
const relogio = new THREE.Timer();
let tempo = 0;
let tempoFixo = params.has('t') ? parseFloat(params.get('t')) : null; // capturas reprodutíveis
let quadros = 0;

function quadro(agora) {
  // a vista do app pode começar com tamanho zero (antes de a janela aparecer): não desenha
  if (!window.innerWidth || !window.innerHeight) return;
  relogio.update(agora);
  const dt = Math.min(relogio.getDelta(), 0.1); // depois de uma pausa, não dá salto
  tempo = tempoFixo ?? tempo + dt;
  renderer.info.reset();
  // no Observatório (ou atravessando), a travessia cuida do quadro
  if (travessia.quadro(tempoFixo !== null ? 1 / 60 : dt, tempo)) {
    depuracao.quadro(dt);
    quadros++;
    if (quadros >= 3 && travessia.estavel && !window.__sala.pronta) {
      window.__sala.pronta = true;
      avisarApp();
      contarPendentes();
    }
    return;
  }
  cam.atualizar(tempoFixo !== null ? 1 : dt);
  atualizarSombras([luzes.luar, luzes.vela], quadros, qualidade.atual);
  interacoes.atualizar(dt, tempo);
  luzes.atualizar(tempo);
  poeira.atualizar(tempo);
  pos.renderizar(tempo, luzes.forcaNevoa);
  depuracao.quadro(dt);
  quadros++;
  if (quadros >= 3 && travessia.estavel && !window.__sala.pronta) {
    window.__sala.pronta = true;
    avisarApp();
    if (!params.has('estresse')) contarPendentes();
    // monta o Observatório em segundo plano, quando o navegador estiver ocioso
    if (!params.has('observatorio')) (window.requestIdleCallback || setTimeout)(() => travessia.preparar(), { timeout: 2500 });
  }
}

// o app fica sabendo que a sala está de pé (e em que placa)
function avisarApp() {
  if (!noApp) return;
  enviar('avisarPronta', {
    ...webgl,
    pixelRatio: renderer.getPixelRatio(),
    tamanho: [window.innerWidth, window.innerHeight],
    qualidade: qualidade.atual,
    segundos: performance.now() / 1000,
  });
}

// pausa quando a janela fica oculta; com o menu de pausa aberto (a sala desfocada e escura
// por trás), cai para poucos quadros por segundo: a placa de vídeo descansa, e a cena continua
// desenhada se a janela mudar de tamanho
const QUADROS_NA_PAUSA = 4; // por segundo
let emPausa = false;
let relogioDaPausa = null;
function rodando(sim) {
  clearInterval(relogioDaPausa);
  relogioDaPausa = null;
  if (sim && emPausa) {
    renderer.setAnimationLoop(null);
    relogioDaPausa = setInterval(() => quadro(performance.now()), 1000 / QUADROS_NA_PAUSA);
  } else renderer.setAnimationLoop(sim ? quadro : null);
}
function definirPausa(v) {
  emPausa = v;
  document.body.classList.toggle('em-pausa', v);
  rodando(!document.hidden);
}
document.addEventListener('visibilitychange', () => rodando(!document.hidden));
rodando(!document.hidden);

// ---------------------------------------------------------------- sobreposição da arte oficial
if (params.has('referencia')) {
  const img = document.createElement('img');
  img.id = 'referencia';
  img.src = params.has('observatorio') ? CONFIG.observatorio.referencia : CONFIG.referencia.imagem;
  img.style.opacity = params.get('referencia') || CONFIG.referencia.opacidade;
  document.body.appendChild(img);
}

// ---------------------------------------------------------------- API para capturas e testes
window.__sala = {
  pronta: false,
  fps: 0,
  definirMouse: (x, y) => cam.definirMouse(x, y),
  zoom: (delta, x, y) => cam.zoom(delta, x, y),
  voltarAoInicio: () => cam.voltarAoInicio(),
  get nivelZoom() {
    return cam.nivelZoom;
  },
  definirTempo: (t) => (tempoFixo = t),
  get tempo() {
    return tempo;
  },
  renderer,
  cena,
  camera: cam.camera,
  luzes,
  livros,
  mesa,
  interacoes,
  pos,
  poeira,
  get gpu() {
    return cronometroDaPagina(renderer)?.resultado ?? null;
  },
  // posição na tela (px) de um ponto do mundo, ou de um objeto pelo nome
  naTela(p) {
    const v = new THREE.Vector3(...p).project(cam.camera);
    return [(v.x + 1) / 2 * window.innerWidth, (1 - v.y) / 2 * window.innerHeight];
  },
  /** a poeira do feixe de luar, na tela (px): para onde voa a poeira da abertura */
  pontosDaPoeira(n = 200) {
    const p = poeira.pontos.geometry.attributes.position;
    const total = Math.min(CONFIG.poeira.noFeixe, p.count);
    const v = new THREE.Vector3();
    const r = [];
    for (let k = 0; k < total && r.length < n; k += Math.max(1, Math.floor(total / n))) {
      v.fromBufferAttribute(p, k).applyMatrix4(poeira.pontos.matrixWorld).project(cam.camera);
      if (v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1) r.push([((v.x + 1) / 2) * window.innerWidth, ((1 - v.y) / 2) * window.innerHeight]);
    }
    return r;
  },
  pontoDe(nome) {
    const objs = {
      mapa: mesa.mapa,
      castical: mesa.pontoChama,
      acervo: mesa.livro,
      bau: mesa.bau,
      passagem: cena.getObjectByName('vao-passagem'),
    };
    if (objs[nome]) return objs[nome].getWorldPosition(new THREE.Vector3()).toArray();
    const c = livros.centroDe(nome); // id de volume: ponto na lombada
    return c ? c.add(new THREE.Vector3(0, 0, 0.1)).toArray() : null;
  },
  get arrumacao() {
    return interacoes.arrumacao;
  },
  modelosTrocados, // peças que viraram modelo glTF
  observatorio: travessia,
  qualidade,
  // mede os quadros por alguns segundos; no app, o resultado também vai pela ponte
  medirQuadros: (segundos = 5) => medirQuadros(segundos, () => ({ gpu: cronometroDaPagina(renderer)?.resultado ?? null, oculta: document.hidden })),
  lacos,
  eras,
  somenteLeitura,
  sincronizar, // testes: aplica dados no formato do app (como os que chegam pela ponte)
  chamar, // testes: um slot da ponte, como os módulos da sala o chamam
  camadas: { pausa, bau, acervo, folha },
  sincronizacoes: 0,
  ultimaSincronizacaoMs: null,
};
