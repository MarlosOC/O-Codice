// Leitura: clicar num livro o tira da estante, leva até a mesa (a câmera acompanha), abre a
// capa e folheia até a última página escrita; o fundo fica desfocado. Botões: primeira,
// anterior, próxima, última, confirmar (o que foi escrito: escrever.js) e sair. Sair faz
// o caminho de volta: folheia até o começo, fecha, leva o livro à estante e a câmera volta;
// com alterações não confirmadas, antes pergunta se deve descartá-las. "De perto" (ou Z) leva
// a câmera para cima do livro: a roda aproxima na direção do cursor e arrastar move a vista.
//
// Fases: saindo -> levando -> abrindo -> lendo -> fechando -> voltando -> (nenhuma)
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { criarLivroAberto } from './livro-aberto.js';
import { criarImpressor } from './paginas.js';
import { duplaDeParada, ultimaDupla, duplaDaPagina } from './paginacao.js';
import { criarEscrita } from './escrever.js';
import { TEMA, romano } from './acervo.js';

const suave = (t) => t * t * (3 - 2 * t);

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

// curva de Bézier cúbica
function bezier(p0, p1, p2, p3, t, alvo) {
  const u = 1 - t;
  return alvo
    .copy(p0)
    .multiplyScalar(u * u * u)
    .addScaledVector(p1, 3 * u * u * t)
    .addScaledVector(p2, 3 * u * t * t)
    .addScaledVector(p3, t * t * t);
}

// interacao: { aoComecar(), aoTerminar(), aoConfirmar(n) }
// somenteLeitura (no app, por enquanto): o livro abre e folheia, mas não se escreve nele
// gravarEscrita(itens): no app, grava os capítulos confirmados pela ponte (senão, no navegador)
export function criarLeitura({ cena, cam, livros, pos, renderer, eras, guardarEscrita = true, gravarEscrita = null, somenteLeitura = false, avisar = null, interacao }) {
  const L = CONFIG.leitura;
  const I = CONFIG.interacao;
  const camera = cam.camera;

  // ---------------------------------------------------------------- barra de botões
  const barra = el('div', 'leitura-barra');
  const titulo = el('div', 'leitura-titulo');
  const botoes = el('div', 'leitura-botoes');
  const mk = (rotulo, dica, fn, classe = '') => {
    const b = el('button', `leitura-botao ${classe}`, rotulo);
    b.title = dica;
    b.addEventListener('click', fn);
    return b;
  };
  const bPrimeira = mk('⏮', 'Primeira página (Home)', () => api.primeira());
  const bAnterior = mk('◀ Anterior', 'Página anterior (←)', () => api.anterior());
  const indicador = el('span', 'leitura-paginas', '');
  const bProxima = mk('Próxima ▶', 'Próxima página (→)', () => api.proxima());
  const bUltima = mk('⏭', 'Última página escrita (End)', () => api.ultima());
  const bFolha = mk('Folha', 'Outros nomes, tags, sessões, laços (e a folha de personagem) dos capítulos destas páginas', () => abrirFolha(), 'folha');
  const bConfirmar = mk('Confirmar', 'Guardar o que foi escrito e corrigido', () => api.confirmar(), 'confirmar');
  bConfirmar.disabled = true;
  const estado = el('span', 'leitura-estado', '');
  const bSair = mk('Sair', 'Fechar o livro e devolvê-lo à estante (Esc)', () => api.sair(), 'sair');
  const bPerto = mk('De perto', 'Ver o livro de cima: a roda aproxima, arrastar move a vista (Z)', () => api.alternarPerto(), 'perto');
  botoes.append(bPrimeira, bAnterior, indicador, bProxima, bUltima, el('span', 'leitura-sep'), bPerto, bFolha, el('span', 'leitura-sep'), bConfirmar, bSair);
  const topo = el('div', 'leitura-topo');
  topo.append(titulo, estado);
  barra.append(topo, botoes);
  for (const ev of ['pointerdown', 'wheel']) barra.addEventListener(ev, (e) => e.stopPropagation());
  // os botões não tiram o foco do texto que se está escrevendo
  barra.addEventListener('mousedown', (e) => e.preventDefault());
  document.body.appendChild(barra);

  // ---------------------------------------------------------------- estado
  let s = null; // a leitura em andamento
  const escrita = criarEscrita({ eras, guardar: guardarEscrita, aoGravar: gravarEscrita, somenteLeitura, avisar });

  // os capítulos (já gravados) que aparecem na dupla aberta: [{ id, nome }]
  function capitulosDaDupla() {
    const pag = s?.paginacao;
    if (!pag || !s.aberto) return [];
    const d = s.aberto.dupla;
    const indices = d === 0 ? [0] : [2 * d - 1, 2 * d];
    const vistos = new Set();
    for (const i of indices) for (const l of pag.paginas[i]?.linhas || []) if (l.capitulo !== undefined) vistos.add(l.capitulo);
    return [...vistos].sort((a, b) => a - b).map((i) => pag.capitulos[i]).filter((c) => c && !c.nova && c.id).map((c) => ({ id: c.id, nome: c.titulo }));
  }
  function abrirFolha() {
    if (!s || s.fase !== 'lendo') return;
    const caps = capitulosDaDupla();
    if (!caps.length) return avisar?.('Nenhum capítulo nestas páginas');
    escrita.parar();
    interacao?.abrirFolha?.(caps);
  }
  const v3 = () => new THREE.Vector3();
  const tmp = v3(), tmp2 = v3();

  // pose do livro fechado deitado na mesa (sistema do livro: x = espessura, para cima; y =
  // altura, para longe de quem lê, que está na cadeira; z = lombada, à esquerda do leitor)
  function poseNaMesa(medidas, vinco) {
    const M = CONFIG.mesa;
    const [dx, dz] = L.naMesa;
    const rot = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1));
    const q = new THREE.Quaternion().setFromRotationMatrix(rot);
    // levemente torto, como um livro posto na mesa à mão
    q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(-2.5)));
    const centroMesa = new THREE.Vector3(M.centro[0] + dx, M.altura + medidas.W / 2 + 0.0005, M.centro[1] + dz);
    // o vinco (z = vinco no sistema do livro) fica no ponto escolhido da mesa
    const deslocVinco = new THREE.Vector3(0, 0, vinco).applyQuaternion(q);
    return { posicao: centroMesa.sub(new THREE.Vector3(deslocVinco.x, 0, deslocVinco.z)), quaternion: q };
  }

  // câmera de leitura: olha o livro aberto de cima, do lado da cadeira, com o livro inteiro
  // (as duas páginas) no quadro
  function camLeitura(raiz, aberto) {
    const alvo = aberto.centroAberto.clone().applyMatrix4(raiz.matrixWorld);
    const el2 = THREE.MathUtils.degToRad(L.elevacaoGraus);
    const larg = (aberto.medidas.capa.z1 - aberto.medidas.capa.z0) * 2 * L.folga;
    const alt = aberto.medidas.H * L.folga;
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    // a barra de botões ocupa o pé da tela: a altura útil é um pouco menor
    const util = 0.86;
    const dist = Math.max(larg / 2 / Math.tan(hfov / 2), (alt * Math.sin(el2)) / 2 / Math.tan((vfov * util) / 2));
    // de quem lê (+x do mundo) e de cima
    const dir = new THREE.Vector3(Math.cos(el2), Math.sin(el2), 0);
    // sobe um pouco o alvo na tela para o livro não ficar atrás da barra
    const alvoTela = alvo.clone().add(new THREE.Vector3(0.012 * dist, 0, 0));
    return { pos: alvoTela.clone().addScaledVector(dir, dist), alvo: alvoTela, dist };
  }

  function atualizarBarra() {
    if (!s?.aberto) return;
    const d = s.aberto.dupla;
    const escritas = s.paginacao.escritas;
    const e = 2 * d, dd = 2 * d + 1;
    indicador.textContent = d === 0 ? `Página 1 de ${escritas}` : `Páginas ${e} e ${dd} de ${escritas}`;
    const ocupado = s.fase !== 'lendo';
    bPrimeira.disabled = bAnterior.disabled = ocupado || d === 0;
    bProxima.disabled = ocupado || d >= ultimaDupla(escritas);
    bUltima.disabled = ocupado || d === duplaDeParada(escritas);
    bSair.disabled = ocupado;
    bFolha.disabled = ocupado || !capitulosDaDupla().length;
    bPerto.disabled = s.fase !== 'lendo' && s.fase !== 'virando';
    bPerto.textContent = s.perto ? 'Livro inteiro' : 'De perto';
    bPerto.title = s.perto ? 'Voltar a ver as duas páginas inteiras (Z ou Esc)' : 'Ver o livro de cima: a roda aproxima, arrastar move a vista (Z)';
    const pendente = escrita.temPendencias();
    bConfirmar.disabled = ocupado || !pendente;
    bConfirmar.title = pendente ? 'Guardar o que foi escrito e corrigido' : 'Nada a confirmar';
    estado.textContent = escrita.descricao || (pendente ? 'Alterações por confirmar' : '');
    estado.classList.toggle('pendente', pendente);
  }

  // capitulo (opcional): id do capítulo onde o livro para ao abrir (senão, a última página escrita)
  async function abrir(idVolume, { capitulo = null } = {}) {
    if (s) return;
    const pecas = livros.pecasDe(idVolume);
    if (!pecas) return;
    const vol = pecas.livro.volume;
    const m = pecas.medidas;
    const impressor = criarImpressor(m.paginas.z1 - m.paginas.z0, m.paginas.y1 - m.paginas.y0);
    const paginacao = impressor.paginar(vol);
    s = { id: idVolume, fase: 'saindo', t: 0, pecas, paginacao, impressor };
    titulo.textContent = `${TEMA[vol.tema].rotulo} — Volume ${romano(vol.numero)} · ${vol.nomeEra}`;
    interacao?.aoComecar?.();
    document.body.classList.add('lendo');
    livros.destacar(idVolume, 0);
    livros.fixarDestaque(idVolume, 0);
    livros.deslocar(idVolume, 0, 0, I.saidaLivro);
    cam.definirParalaxe(0.35);

    // o livro aberto é montado já (as páginas do folhear são desenhadas durante a viagem)
    const aberto = criarLivroAberto({ pecas, impressor, paginacao, renderer, opcoesPagina: (p) => escrita.opcoesPagina(p) });
    const mesa = poseNaMesa(m, aberto.medidas.paginas.z1);
    aberto.raiz.position.copy(mesa.posicao);
    aberto.raiz.quaternion.copy(mesa.quaternion);
    aberto.raiz.visible = false;
    cena.add(aberto.raiz);
    aberto.raiz.updateMatrixWorld(true);
    s.aberto = aberto;
    s.mesa = mesa;
    s.parada = duplaDeParada(paginacao.escritas);
    const ic = capitulo ? paginacao.capitulos.findIndex((c) => c.id === capitulo) : -1;
    if (ic >= 0) s.parada = duplaDaPagina(paginacao.inicioCapitulo[ic] + 1); // índice 0 = página 1
    aberto.preparar(s.parada);
    s.leitura = camLeitura(aberto.raiz, aberto);
    // escrever e corrigir (os cliques só valem na fase "lendo")
    escrita.comecar({
      volume: vol, impressor, aberto, camera,
      get paginacao() {
        return s.paginacao;
      },
      repaginar(pag) {
        s.paginacao = pag;
        aberto.definirPaginacao(pag);
      },
      irParaPagina(p) {
        const d = duplaDaPagina(p);
        if (d !== aberto.dupla) navegar(d, { max: 1 });
      },
      mudou: atualizarBarra,
    });

    // câmera: começa a ir para perto do livro na estante e o acompanha até a mesa
    const inicio = livros.poseDe(idVolume).posicao;
    const F = CONFIG.camera.foco;
    s.offEstante = new THREE.Vector3(F.desvioX, 0.03, F.distancia);
    cam.definirDuracaoFoco(L.tempos.sair + L.tempos.levar * 0.9);
    cam.irPara(inicio.clone().add(s.offEstante), inicio);
    atualizarBarra();
  }

  function comecarViagem(ida) {
    // ida: da estante (já fora) até a mesa; volta: o contrário
    const naEstante = livros.poseDe(s.id);
    const p0 = ida ? naEstante.posicao : s.mesa.posicao;
    const p3 = ida ? s.mesa.posicao : naEstante.posicao;
    const q0 = ida ? naEstante.quaternion : s.mesa.quaternion;
    const q1 = ida ? s.mesa.quaternion : naEstante.quaternion;
    // sai para a frente e para cima da estante; desce sobre a mesa vindo de cima
    const saidaEstante = naEstante.posicao.clone().add(new THREE.Vector3(0, 0.22, 0.45));
    const sobreMesa = s.mesa.posicao.clone().add(new THREE.Vector3(0, 0.3, 0));
    s.viagem = {
      p0, p1: ida ? saidaEstante : sobreMesa, p2: ida ? sobreMesa : saidaEstante, p3,
      q0: q0.clone(), q1: q1.clone(), t: 0,
      duracao: ida ? L.tempos.levar : L.tempos.voltar,
    };
    if (!s.avulso) {
      s.avulso = livros.avulso(s.id);
      cena.add(s.avulso);
    }
    s.avulso.visible = true;
    s.avulso.position.copy(p0);
    s.avulso.quaternion.copy(q0);
    livros.esconder(s.id, true);
  }

  async function chegarNaMesa() {
    s.fase = 'abrindo';
    s.avulso.visible = false;
    s.aberto.raiz.visible = true;
    await s.aberto.abrir();
    await s.aberto.irPara(s.parada);
    s.fase = 'lendo';
    atualizarBarra();
  }

  async function navegar(alvo, opcoes) {
    if (s?.fase !== 'lendo' || s.aberto.ocupado) return;
    const ult = ultimaDupla(s.paginacao.escritas);
    alvo = Math.max(0, Math.min(ult, alvo));
    if (alvo === s.aberto.dupla) return;
    s.fase = 'virando';
    atualizarBarra();
    await s.aberto.irPara(alvo, opcoes);
    s.fase = 'lendo';
    atualizarBarra();
  }

  async function sair() {
    if (s?.fase !== 'lendo') return;
    if (escrita.temPendencias()) {
      s.fase = 'perguntando';
      atualizarBarra();
      const descartar = await escrita.perguntarDescartar();
      s.fase = 'lendo';
      atualizarBarra();
      if (!descartar) return;
    }
    escrita.terminar();
    if (s.perto) sairDePerto();
    canvas.style.cursor = '';
    s.fase = 'fechando';
    atualizarBarra();
    barra.classList.remove('visivel');
    await s.aberto.irPara(0);
    await s.aberto.fechar();
    // de volta ao livro fechado inteiro (a cópia avulsa) e à estante
    s.aberto.raiz.visible = false;
    s.fase = 'voltando';
    cam.definirDuracaoFoco(L.tempos.voltar);
    cam.irPara(camera.position.clone(), s.leitura.alvo.clone());
    comecarViagem(false);
  }

  function terminar() {
    livros.esconder(s.id, false);
    livros.deslocar(s.id, 0, 0, 0);
    s.avulso.removeFromParent();
    s.aberto.descartar();
    cam.definirDuracaoFoco();
    cam.definirParalaxe(1);
    cam.sairDoFoco(); // de volta à vista de antes de abrir o livro
    pos.desfoque.forca = 0;
    pos.desfoque.enabled = false;
    s = null;
    document.body.classList.remove('lendo');
    interacao?.aoTerminar?.();
  }

  function confirmar() {
    if (s?.fase !== 'lendo' || !escrita.temPendencias()) return;
    const n = escrita.confirmar();
    atualizarBarra();
    if (n) interacao?.aoConfirmar?.(n);
  }

  // ---------------------------------------------------------------- de perto
  // A câmera fica acima do livro, quase na vertical (um pouco do lado de quem lê, para a
  // cabeça das páginas continuar no alto da tela). s.perto = { alvo (ponto no plano das
  // páginas, no mundo), dist }. A roda aproxima mantendo parado o ponto sob o cursor; arrastar
  // leva a vista junto com o papel. A câmera persegue essa pose com amortecimento (atualizar).
  const P = L.perto;
  const dirPerto = new THREE.Vector3(Math.cos(THREE.MathUtils.degToRad(P.elevacaoGraus)), Math.sin(THREE.MathUtils.degToRad(P.elevacaoGraus)), 0);
  const centroDoLivro = () => s.aberto.centroAberto.clone().applyMatrix4(s.aberto.raiz.matrixWorld);
  // distância que mostra o livro aberto inteiro, de cima (a mais longe)
  function distInteiro() {
    const a = s.aberto;
    const larg = (a.medidas.capa.z1 - a.medidas.capa.z0) * 2 * L.folga;
    const alt = a.medidas.H * L.folga;
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    return Math.max(larg / 2 / Math.tan(hfov / 2), alt / 2 / Math.tan((vfov * 0.86) / 2));
  }
  function vistaDePerto() {
    return { pos: s.perto.alvo.clone().addScaledVector(dirPerto, s.perto.dist), alvo: s.perto.alvo.clone() };
  }
  // o alvo não sai de cima do livro
  function limitarAlvo() {
    const a = s.aberto, m = a.medidas;
    const largCapa = m.capa.z1 - m.capa.z0;
    const cantos = [[-m.H / 2, m.capa.z0], [m.H / 2, m.capa.z0], [-m.H / 2, m.capa.z1 + largCapa], [m.H / 2, m.capa.z1 + largCapa]].map(([y, z]) => new THREE.Vector3(a.centroAberto.x, y, z).applyMatrix4(a.raiz.matrixWorld));
    const xs = cantos.map((c) => c.x), zs = cantos.map((c) => c.z);
    const al = s.perto.alvo;
    al.x = THREE.MathUtils.clamp(al.x, Math.min(...xs), Math.max(...xs));
    al.z = THREE.MathUtils.clamp(al.z, Math.min(...zs), Math.max(...zs));
  }
  // altura da superfície do livro (o alto das pilhas) num ponto do mundo
  const raioBaixo = new THREE.Raycaster();
  function alturaSob(x, z, padrao) {
    raioBaixo.set(new THREE.Vector3(x, padrao + 1, z), new THREE.Vector3(0, -1, 0));
    return s.aberto.pontoSob(raioBaixo)?.y ?? padrao;
  }
  function assentarAlvo() {
    limitarAlvo();
    const al = s.perto.alvo;
    al.y = alturaSob(al.x, al.z, al.y);
  }
  function entrarDePerto() {
    if (!s || s.perto || (s.fase !== 'lendo' && s.fase !== 'virando')) return;
    s.perto = { alvo: centroDoLivro(), dist: distInteiro() };
    assentarAlvo();
    cam.definirParalaxe(0); // de perto, o texto não balança com o mouse
    atualizarBarra();
  }
  function sairDePerto() {
    if (!s?.perto) return;
    s.perto = null;
    cam.definirParalaxe(0.35);
    atualizarBarra();
  }
  // ponto do plano das páginas sob um ponto da tela, visto da pose desejada
  const camVirtual = new THREE.PerspectiveCamera();
  const raioVirtual = new THREE.Raycaster();
  // altura: a do plano (arrasto: o ponto pego); sem ela, o que o raio acerta no livro
  function pontoNoPlano(ndcX, ndcY, altura = null) {
    const v = vistaDePerto();
    camVirtual.copy(camera);
    camVirtual.position.copy(v.pos);
    camVirtual.lookAt(v.alvo);
    camVirtual.updateMatrixWorld();
    raioVirtual.setFromCamera(new THREE.Vector2(ndcX, ndcY), camVirtual);
    if (altura === null) {
      const p = s.aberto.pontoSob(raioVirtual);
      if (p) return p;
      altura = s.perto.alvo.y;
    }
    const plano = new THREE.Plane(new THREE.Vector3(0, 1, 0), -altura);
    return raioVirtual.ray.intersectPlane(plano, new THREE.Vector3());
  }
  function zoomPerto(deltaY, ndcX, ndcY) {
    const max = distInteiro();
    const nova = THREE.MathUtils.clamp(s.perto.dist * Math.exp(deltaY * P.sensibilidade), P.distanciaMinima, max);
    const f = nova / s.perto.dist;
    if (f === 1) return;
    const p = pontoNoPlano(ndcX, ndcY);
    // a câmera anda pelo raio do cursor: o ponto sob ele fica parado na tela
    if (p) s.perto.alvo.sub(p).multiplyScalar(f).add(p);
    s.perto.dist = nova;
    // afastando até o fim, a vista volta ao meio do livro
    if (nova >= max - 1e-6) s.perto.alvo.lerp(centroDoLivro(), 0.5);
    assentarAlvo();
  }

  // ---------------------------------------------------------------- mouse nas páginas
  const canvas = renderer.domElement;
  const ndc = new THREE.Vector2();
  const ndcDe = (e) => ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  const podeMexer = () => s?.perto && (s.fase === 'lendo' || s.fase === 'virando');
  let pressao = null; // { x, y, ndc, arrastando, ultimo }
  // clicar no livro não tira o foco do campo de texto (a escrita o devolve ou não)
  canvas.addEventListener('mousedown', (e) => {
    if (s) e.preventDefault();
  });
  // o clique vale ao soltar, se não arrastou (de perto, arrastar move a vista)
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || s?.fase !== 'lendo') return;
    const n = ndcDe(e).clone();
    pressao = { x: e.clientX, y: e.clientY, ndc: n, arrastando: false, ultimo: null };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!s) return;
    if (pressao && podeMexer()) {
      if (!pressao.arrastando && Math.hypot(e.clientX - pressao.x, e.clientY - pressao.y) > 4) {
        pressao.arrastando = true;
        pressao.ultimo = pontoNoPlano(pressao.ndc.x, pressao.ndc.y);
      }
      if (pressao.arrastando) {
        const n = ndcDe(e);
        // no plano da altura do ponto pego: o papel acompanha o cursor
        const altura = pressao.ultimo?.y ?? s.perto.alvo.y;
        const agora = pontoNoPlano(n.x, n.y, altura);
        if (agora && pressao.ultimo) {
          s.perto.alvo.sub(agora.clone().sub(pressao.ultimo));
          assentarAlvo();
          pressao.ultimo = pontoNoPlano(n.x, n.y, altura);
        }
        canvas.style.cursor = 'grabbing';
        return;
      }
    }
    if (s.fase !== 'lendo') return;
    canvas.style.cursor = escrita.sobrePagina(ndcDe(e)) ? 'text' : s.perto ? 'grab' : '';
  });
  canvas.addEventListener('pointerup', (e) => {
    if (e.button !== 0 || !pressao) return;
    const p = pressao;
    pressao = null;
    if (p.arrastando) {
      canvas.style.cursor = s?.perto ? 'grab' : '';
      return;
    }
    if (s?.fase !== 'lendo') return;
    escrita.clique(p.ndc);
    atualizarBarra();
  });
  canvas.addEventListener('pointercancel', () => {
    pressao = null;
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!podeMexer()) return;
      e.preventDefault();
      const escala = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
      const n = ndcDe(e);
      zoomPerto(e.deltaY * escala, n.x, n.y);
    },
    { passive: false }
  );

  // ---------------------------------------------------------------- por quadro
  function atualizar(dt) {
    if (!s) return;
    s.t += dt;
    const D = pos.desfoque;
    if (s.fase === 'saindo') {
      const c = livros.centroDe(s.id);
      cam.seguir(c.clone().add(s.offEstante), c);
      if (s.t >= L.tempos.sair) {
        s.fase = 'levando';
        comecarViagem(true);
      }
    }
    if ((s.fase === 'levando' || s.fase === 'voltando') && s.viagem) {
      const v = s.viagem;
      v.t = Math.min(1, v.t + dt / v.duracao);
      const e = suave(v.t);
      bezier(v.p0, v.p1, v.p2, v.p3, e, s.avulso.position);
      s.avulso.quaternion.slerpQuaternions(v.q0, v.q1, suave(Math.min(1, v.t * 1.25)));
      // a câmera acompanha o livro e termina na vista de leitura (ou volta à estante)
      const ida = s.fase === 'levando';
      const k = ida ? e : 1 - e; // 0 = perto da estante, 1 = leitura
      const kk = suave(k);
      const alvo = tmp.copy(s.avulso.position).lerp(s.leitura.alvo, kk);
      const offLeitura = tmp2.copy(s.leitura.pos).sub(s.leitura.alvo);
      const off = offLeitura.lerp(s.offEstante, 1 - kk);
      cam.seguir(alvo.clone().add(off), alvo);
      if (v.t >= 1) {
        s.viagem = null;
        if (ida) chegarNaMesa();
        else terminar();
        if (!s) return;
      }
    }
    if (s.fase !== 'saindo' && s.fase !== 'levando' && s.fase !== 'voltando') {
      // lendo: a câmera fica na vista de leitura (refeita se a janela mudar de tamanho) ou,
      // de perto, acima do livro; vai de uma à outra (e acompanha a roda e o arrasto) suave
      s.leitura = camLeitura(s.aberto.raiz, s.aberto);
      const destino = s.perto ? vistaDePerto() : s.leitura;
      if (!s.vista) s.vista = { pos: destino.pos.clone(), alvo: destino.alvo.clone() };
      else {
        const k = 1 - Math.exp(-P.suavidade * dt);
        s.vista.pos.lerp(destino.pos, k);
        s.vista.alvo.lerp(destino.alvo, k);
      }
      cam.seguir(s.vista.pos, s.vista.alvo);
    }
    // desfoque: entra no fim da ida, sai no começo da volta
    let alvoDesfoque = 0;
    if (s.fase === 'levando') alvoDesfoque = s.viagem ? suave(Math.max(0, (s.viagem.t - 0.55) / 0.45)) : 1;
    else if (s.fase === 'voltando') alvoDesfoque = s.viagem ? 1 - suave(Math.min(1, s.viagem.t / 0.35)) : 0;
    else if (s.fase !== 'saindo') alvoDesfoque = 1;
    D.forca = alvoDesfoque * L.desfoque.forca;
    D.enabled = D.forca > 0.001;
    D.raio = L.desfoque.raio;
    // em foco: o livro levado (fechado) ou o livro aberto na mesa (com o ar acima dele, por
    // onde as folhas passam, e a fita que cai do pé)
    const m = s.pecas.medidas;
    if (s.fase === 'levando' || s.fase === 'voltando' || s.fase === 'saindo') {
      if (s.avulso) D.definirFoco(s.avulso, tmp.set(-m.W / 2, -m.H / 2, -m.D / 2), tmp2.set(m.W / 2, m.H / 2, m.D / 2));
    } else {
      const largCapa = m.capa.z1 - m.capa.z0;
      D.definirFoco(
        s.aberto.raiz,
        tmp.set(-m.W / 2 - 0.002, -m.H / 2 - 0.03, m.capa.z0 - 0.002),
        tmp2.set(m.paginas.x0 + s.aberto.largura + 0.01, m.H / 2 + 0.002, m.capa.z1 + largCapa + 0.006)
      );
    }
    s.aberto.atualizar(dt);
    if (s.fase === 'lendo' && !barra.classList.contains('visivel')) {
      barra.classList.add('visivel');
      atualizarBarra();
    }
  }

  const api = {
    abrir,
    sair,
    confirmar,
    abrirFolha,
    capitulosDaDupla,
    /** os dados mudaram com o livro aberto (folha guardada, capítulo arrancado, sincronia):
     *  o volume e as páginas acompanham, sem perder o que se está escrevendo */
    recarregar() {
      if (s) escrita.recarregar();
    },
    // de perto (para o botão, a tecla Z e as capturas)
    alternarPerto() {
      if (s?.perto) sairDePerto();
      else entrarDePerto();
    },
    // de perto: { alvo: [x, y, z] no mundo, dist } (ou null)
    get perto() {
      return s?.perto ? { alvo: s.perto.alvo.toArray(), dist: s.perto.dist } : null;
    },
    // roda simulada (capturas): deltaY como o da roda, no ponto (NDC) da tela
    zoomPerto(deltaY, x = 0, y = 0) {
      if (podeMexer()) zoomPerto(deltaY, x, y);
    },
    atualizar,
    get ativa() {
      return !!s;
    },
    get fase() {
      return s?.fase ?? null;
    },
    get dupla() {
      return s?.aberto?.dupla ?? null;
    },
    get paginacao() {
      return s?.paginacao ?? null;
    },
    proxima: () => navegar((s?.aberto.dupla ?? 0) + 1, { max: 1 }),
    anterior: () => navegar((s?.aberto.dupla ?? 0) - 1, { max: 1 }),
    primeira: () => navegar(0),
    ultima: () => s && navegar(duplaDeParada(s.paginacao.escritas)),
    get escrita() {
      return escrita;
    },
    // a página p desenhada em alta resolução (data URL); para capturas
    imagemDaPagina(p) {
      if (!s) return null;
      return s.impressor.desenhar(s.paginacao.paginas[p - 1] || null, p, 1, escrita.opcoesPagina(p)).toDataURL('image/png');
    },
    // o que há sob um ponto da tela (NDC): página, ponto do canvas e o que paginas.posicaoEm
    // diz dele, com o id e o título do capítulo; para testes e capturas
    paginaNoPonto(x, y) {
      if (!s?.aberto) return null;
      const r = new THREE.Raycaster();
      r.setFromCamera(new THREE.Vector2(x, y), camera);
      const hit = s.aberto.paginaSob(r);
      if (!hit) return null;
      const q = s.impressor.posicaoEm(s.paginacao.paginas[hit.p - 1], hit.p, hit.x, hit.y);
      const cap = q?.capitulo !== undefined ? s.paginacao.capitulos[q.capitulo] : null;
      return { ...hit, ...q, id: cap?.id ?? null, tituloCapitulo: cap?.titulo ?? null };
    },
    teclas(e) {
      if (!s) return false;
      const r = escrita.teclas(e); // escrevendo: as teclas são do texto
      if (r !== undefined) return r;
      if (e.key === 'Escape') {
        if (s.perto) sairDePerto(); // primeiro volta ao livro inteiro
        else sair();
      } else if (e.key.toLowerCase() === 'z' && !e.ctrlKey && !e.metaKey && !e.altKey) api.alternarPerto();
      else if (e.key === 'ArrowRight' || e.key === 'PageDown') api.proxima();
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') api.anterior();
      else if (e.key === 'Home') api.primeira();
      else if (e.key === 'End') api.ultima();
      return true; // durante a leitura, as teclas da sala não valem
    },
  };
  return api;
}
