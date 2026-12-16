// Interações da sala (Fase 3):
// - passar o mouse: brilho suave e nome do objeto; Espaço (segurado) destaca todos;
// - clicar num livro: ele é levado até a mesa e aberto (leitura.js);
// - clicar na passagem ciano: a câmera atravessa até o Observatório (travessia.js);
// - clicar nos outros objetos: a câmera vai até eles e abre o que guardam (o mapa da mesa, o
//   Acervo, o baú: main.js, ctx.abrirObjeto); Esc volta;
// - Esc na vista inicial, sem nada aberto: o menu de pausa (ctx.abrirPausa);
// - castiçal: clicar e segurar o ergue do lugar; ele acompanha o cursor e a roda (zoom) o
//   leva junto para perto dos livros; ao soltar, ele volta;
// - livros: arrastar move o GRUPO do tema dentro da era (arrumação salva no navegador);
// - Ctrl+K: busca; o livro escolhido desliza para fora e a câmera se aproxima; Esc volta;
// - L (depuração, só no protótipo solto): liga/desliga "há laços pendentes" (a luz ciano crepita).
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { criarBrilho } from './brilho.js';
import { criarRotulos, criarPainel, criarBusca, criarDica, criarAviso, criarRestaurar } from './interface.js';
import { camadaAberta } from './folio.js';
import { noApp } from './app.js';
import { CHAVE_ESCRITA, lerEscritaSalva, perguntar } from './escrever.js';
import { arrumar, reordenarTemas, romano, TEMA } from './acervo.js';
import { velaNaMao } from './apoios.js';
import { criarLeitura } from './leitura.js';
import { CHAVE_LACOS } from './lacos-pendentes.js';

const CHAVE_ARRUMACAO = 'codice-sala3d:ordem-temas-por-era';

function lerArrumacaoSalva() {
  if (new URLSearchParams(location.search).get('arrumacao') === 'padrao') {
    localStorage.removeItem(CHAVE_ARRUMACAO);
    return {};
  }
  try {
    return JSON.parse(localStorage.getItem(CHAVE_ARRUMACAO) || '{}') || {};
  } catch {
    return {};
  }
}

export function criarInteracoes(ctx) {
  const { renderer, cam, cena, sala, estante, mesa, livros, luzes, eras, ordemEras, ordemTemas } = ctx;
  const I = CONFIG.interacao;
  const camera = cam.camera;
  const canvas = renderer.domElement;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2(-9, -9);
  let ponteiroDentro = false;
  let pausada = false; // no Observatório (e na travessia) a sala não responde

  // ---------------------------------------------------------------- arrumação (à mão)
  const ordemPorEra = lerArrumacaoSalva();
  const metades = estante.metades;
  let arrumacao = arrumar(eras, metades, ordemEras, { ordemTemas, ordemTemasPorEra: ordemPorEra });
  livros.posicionar(arrumacao);

  // ---------------------------------------------------------------- alvos interativos
  const S = CONFIG.sala;
  const P = CONFIG.passagem;
  // passagem: caixa invisível no vão, só para o raio do mouse
  const vao = new THREE.Mesh(
    new THREE.BoxGeometry(S.espessuraParede + 0.1, P.altura, P.largura),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  vao.position.set(S.largura / 2 + S.espessuraParede / 2, P.altura / 2, P.z);
  vao.name = 'vao-passagem';
  cena.add(vao);

  // os tokens são só enfeite: o clique passa por eles e chega ao mapa
  const naMesa = mesa.grupo.children.filter((o) => !['livro-acervo', 'castical', 'bau', 'cadeira', 'token', 'contato', 'tapa-luz'].includes(o.name));
  const objetos = [
    {
      chave: 'mesa',
      categoria: 'Pergaminho',
      nome: 'Mapa da campanha',
      sub: 'desenhar, escrever, marcar',
      raizes: naMesa,
      acao: () => ctx.abrirObjeto?.('mapa'),
    },
    {
      chave: 'acervo',
      categoria: 'Livro',
      nome: 'Acervo',
      sub: 'os livros em PDF',
      raizes: [mesa.livro],
      acao: () => ctx.abrirObjeto?.('acervo'),
    },
    {
      chave: 'castical',
      categoria: 'Luz',
      nome: 'Castiçal',
      sub: 'segure para levar a luz',
      raizes: [mesa.castical],
    },
    {
      chave: 'bau',
      categoria: 'Arca',
      nome: 'O Baú',
      sub: 'backup e histórico de versões',
      raizes: [mesa.bau],
      acao: () => ctx.abrirObjeto?.('bau'),
    },
    {
      chave: 'teia',
      categoria: 'Passagem',
      nome: 'Teia do Destino',
      sub: 'o Observatório das Constelações',
      raizes: [vao],
      acao: ctx.entrarNaTeia,
      painel: () => ({
        titulo: 'Teia do Destino',
        subtitulo: 'A passagem para a sala da Teia',
        paragrafos: [
          'Aqui se abrirá a Teia do Destino, com os laços entre as inscrições.',
          luzes.lacosPendentes ? 'Há laços sugeridos esperando aprovação.' : 'Nenhum laço pendente.',
        ],
      }),
    },
  ];
  for (const o of objetos) {
    o.brilho = o.chave === 'teia' ? null : criarBrilho(o.raizes, I.corBrilho);
    o.malhas = [];
    for (const r of o.raizes) r.traverse((m) => m.isMesh && !m.userData.ehCasca && o.malhas.push(m));
    o.realce = 0;
  }
  const objetoDaMalha = new Map();
  for (const o of objetos) for (const m of o.malhas) objetoDaMalha.set(m, o);

  // o que o raio do mouse enxerga (inclui o que tapa: paredes, estante, cadeira)
  const alvosRaio = [sala.grupo, estante.grupo, mesa.grupo, livros.grupo, vao];

  // ---------------------------------------------------------------- interface
  const rotulos = criarRotulos();
  const painel = criarPainel();
  criarDica();
  const aviso = criarAviso();
  // livro aberto na mesa: enquanto dura, a sala não responde ao mouse nem às teclas
  const leitura = criarLeitura({
    cena, cam, livros, renderer, pos: ctx.pos, eras, guardarEscrita: ctx.guardarEscrita, gravarEscrita: ctx.gravarCapitulos || null,
    somenteLeitura: ctx.somenteLeitura, avisar: (t) => aviso(t),
    interacao: {
      aoComecar() {
        painel.fechar();
        if (busca.aberta) busca.fechar();
        hover = null;
        definirCursor(null);
        restaurar.mostrar(false);
      },
      aoTerminar() {
        restaurar.mostrar(temEscritaSalva());
        if (dadosNovos) atualizarDados(); // chegaram enquanto o livro estava aberto
      },
      abrirFolha: (capitulos) => ctx.abrirFolha?.(capitulos),
      aoConfirmar(n) {
        aviso(n === 1 ? 'Alteração confirmada' : `${n} alterações confirmadas`);
        busca.recarregar(itensDaBusca()); // os capítulos novos entram na busca
        ctx.lacos?.invalidar(); // e podem citar outras inscrições (laços sugeridos)
      },
    },
  });

  // capítulos de todos os volumes (o volume de cada livro da estante é o que recebe os
  // capítulos escritos: leitura/escrever.js)
  function itensDaBusca() {
    const itens = [];
    for (const l of arrumacao.livros) {
      const v = livros.pecasDe(l.volume.id)?.livro.volume || l.volume;
      for (const c of v.capitulos) {
        itens.push({
          textos: [c.nome, ...(c.apelidos || [])],
          titulo: c.nome,
          detalhe: `${TEMA[v.tema].rotulo} · ${v.nomeEra}`,
          categoria: v.tema,
          volumeId: v.id,
          capitulo: c,
        });
      }
    }
    return itens;
  }
  const busca = criarBusca(itensDaBusca(), (item) => focarLivro(item.volumeId, item.capitulo), {
    trechos: ctx.buscarTrechos || null, // os PDFs do Acervo (no app)
    aoEscolherTrecho: (t, q) => ctx.abrirTrecho?.(t, q),
  });

  // o que foi escrito nos livros fica no navegador; "Restaurar exemplo" apaga e recarrega
  // (e os laços confirmados ou recusados na Teia também)
  const temEscritaSalva = () => ctx.guardarEscrita !== false && (!!lerEscritaSalva()?.entradas?.length || !!ctx.lacos?.temDecisoes);
  const restaurar = criarRestaurar(async () => {
    const sim = await perguntar({
      titulo: 'Restaurar exemplo',
      texto: 'Os capítulos escritos, as correções feitas nos livros e os laços confirmados ou recusados na Teia serão apagados, e os dados de exemplo voltam como eram. Continuar?',
      sim: 'Restaurar',
      nao: 'Cancelar',
    });
    if (!sim) return;
    localStorage.removeItem(CHAVE_ESCRITA);
    localStorage.removeItem(CHAVE_LACOS);
    location.reload();
  });
  restaurar.mostrar(temEscritaSalva());

  // ---------------------------------------------------------------- estado
  let hover = null; // { tipo: 'objeto', obj } | { tipo: 'livro', livro }
  let destacarTodos = false;
  let estado = 'livre'; // livre | vela | talvez-arrastar | arrastando | talvez-clicar
  let pressao = null; // { x, y, alvo }
  let foco = null; // { volumeId, capitulo }
  const vela = {
    origem: mesa.castical.position.clone(),
    alvo: new THREE.Vector3(),
    voltando: 0,
    duracao: I.vela.retorno,
    de: new THREE.Vector3(),
    anterior: new THREE.Vector3(),
    profundidade: 0, // do ponto pego, ao longo da direção da câmera
    pega: [0, 0, 0], // castiçal − ponto pego
  };
  let arrasto = null;

  function definirCursor(c) {
    document.body.classList.toggle('cursor-mao', c === 'mao');
    document.body.classList.toggle('cursor-segurar', c === 'segurar');
    document.body.classList.toggle('cursor-segurando', c === 'segurando');
  }

  function raioDoMouse() {
    raycaster.setFromCamera(ndc, camera);
    return raycaster;
  }

  // o que está sob o mouse (o mais próximo, respeitando o que tapa)
  function alvoSobMouse() {
    if (!ponteiroDentro) return null;
    const hits = raioDoMouse().intersectObjects(alvosRaio, true);
    for (const h of hits) {
      if (h.object.userData.ehCasca) continue;
      const livro = livros.livroDe(h);
      if (livro) return { tipo: 'livro', livro, ponto: h.point };
      let o = h.object;
      while (o && !objetoDaMalha.has(o)) o = o.parent;
      if (o) return { tipo: 'objeto', obj: objetoDaMalha.get(o), ponto: h.point };
      // a primeira coisa atingida não é interativa (parede, estante, cadeira): nada
      if (h.object.material?.visible !== false) return null;
    }
    return null;
  }

  // ---------------------------------------------------------------- painéis
  let painelDoLivro = null; // id do volume cujo painel está aberto
  function abrirPainelLivro(livro) {
    const v = livro.volume;
    painelDoLivro = v.id;
    painel.abrir({
      titulo: `${TEMA[v.tema].rotulo} — Volume ${romano(v.numero)}`,
      subtitulo: v.nomeEra,
      paragrafos: [`${v.capitulos.length} de 200 capítulos${v.cheio ? ' (volume cheio)' : ''}.`],
      rotuloLista: 'Capítulos',
      lista: v.capitulos,
    });
  }
  function abrirPainelObjeto(o) {
    if (!o.painel) return;
    painelDoLivro = null;
    painel.abrir(typeof o.painel === 'function' ? o.painel() : o.painel);
  }

  // ---------------------------------------------------------------- câmera até a mesa
  // de onde se olha cada objeto: distância e elevação (graus), do lado da cadeira (+x)
  const VISTAS = {
    mapa: { raiz: mesa.mapa, dist: 1.05, elevacao: 64, dz: 0.05 },
    acervo: { raiz: mesa.livro, dist: 0.8, elevacao: 50, dz: 0.18 },
    bau: { raiz: mesa.bau, dist: 1.5, elevacao: 20, dz: -0.45, alturaAlvo: 0.25 }, // do lado oposto ao da cadeira
  };
  let naObjeto = null;
  function irAoObjeto(chave) {
    const v = VISTAS[chave];
    if (!v?.raiz) return;
    if (foco) soltarFoco(false);
    painel.fechar();
    const alvo = v.raiz.getWorldPosition(new THREE.Vector3());
    alvo.y += v.alturaAlvo || 0;
    const el = THREE.MathUtils.degToRad(v.elevacao);
    const pos = alvo.clone().add(new THREE.Vector3(Math.cos(el) * v.dist, Math.sin(el) * v.dist, v.dz || 0));
    cam.definirDuracaoFoco(1.1);
    cam.irPara(pos, alvo);
    naObjeto = chave;
  }
  function voltarDoObjeto() {
    if (!naObjeto) return;
    naObjeto = null;
    cam.definirDuracaoFoco();
    cam.sairDoFoco();
  }

  // ---------------------------------------------------------------- busca → foco no livro
  function focarLivro(volumeId, capitulo) {
    if (foco && foco.volumeId !== volumeId) soltarFoco(false);
    const c = livros.centroDe(volumeId);
    if (!c) return;
    const F = CONFIG.camera.foco;
    cam.irPara(new THREE.Vector3(c.x + F.desvioX, c.y + 0.03, c.z + F.distancia), new THREE.Vector3(c.x, c.y, c.z + I.saidaLivro * 0.6));
    livros.deslocar(volumeId, 0, 0, I.saidaLivro);
    livros.fixarDestaque(volumeId, 1);
    foco = { volumeId, capitulo };
  }
  function soltarFoco(voltarCamera = true) {
    if (!foco) return;
    livros.deslocar(foco.volumeId, 0, 0, 0);
    livros.fixarDestaque(foco.volumeId, 0);
    foco = null;
    if (voltarCamera) cam.voltarAoInicio();
  }
  cam.aoSairDoFoco(() => {
    if (!leitura.ativa) soltarFoco(true);
  });

  // ---------------------------------------------------------------- arrastar grupos de tema
  function grupoDe(livro) {
    return arrumacao.livros.filter((l) => l.volume.era === livro.volume.era && l.volume.tema === livro.volume.tema);
  }
  function centrosDaEra(era) {
    const soma = {};
    for (const l of arrumacao.livros) {
      if (l.volume.era !== era) continue;
      (soma[l.volume.tema] ||= []).push(l.x);
    }
    return Object.fromEntries(Object.entries(soma).map(([t, xs]) => [t, (xs[0] + xs.at(-1)) / 2]));
  }
  function pontoNoPlanoZ(z) {
    const r = raioDoMouse().ray;
    const t = (z - r.origin.z) / r.direction.z;
    return t > 0 ? r.at(t, new THREE.Vector3()) : null;
  }
  function comecarArrasto(livro) {
    const grupo = grupoDe(livro);
    const metade = metades.find((m) => `${m.nivel + 1}${m.lado === 'esquerda' ? 'E' : 'D'}` === livro.metade);
    const inicio = pontoNoPlanoZ(livro.z);
    if (!inicio || !metade) return false;
    const esq = grupo[0].x - grupo[0].tema.espessura / 2;
    const dir = grupo.at(-1).x + grupo.at(-1).tema.espessura / 2;
    arrasto = {
      livro,
      grupo,
      inicio,
      dx: 0,
      limites: [metade.x0 + 0.01 - esq, metade.x1 - 0.01 - dir],
      centro: (grupo[0].x + grupo.at(-1).x) / 2,
    };
    estado = 'arrastando';
    definirCursor('segurando');
    return true;
  }
  function moverArrasto() {
    const p = pontoNoPlanoZ(arrasto.livro.z);
    if (!p) return;
    arrasto.dx = THREE.MathUtils.clamp(p.x - arrasto.inicio.x, ...arrasto.limites);
    for (const l of arrasto.grupo) livros.deslocar(l.volume.id, arrasto.dx, 0, I.levantarArrasto, false);
  }
  function soltarArrasto() {
    const { livro, dx, centro } = arrasto;
    const era = livro.volume.era;
    const presentes = arrumacao.livros.filter((l) => l.volume.era === era);
    const ordemAtual = [...new Set(presentes.map((l) => l.volume.tema))];
    const nova = reordenarTemas(ordemAtual, centrosDaEra(era), livro.volume.tema, centro + dx);
    // posições atuais (para a transição sair de onde os livros estão)
    const atuais = new Map(presentes.map((l) => [l.volume.id, livros.centroDe(l.volume.id)]));
    if (nova.join() !== ordemAtual.join()) {
      ordemPorEra[era] = nova;
      try {
        localStorage.setItem(CHAVE_ARRUMACAO, JSON.stringify(ordemPorEra));
      } catch { /* sem armazenamento: vale só nesta sessão */ }
      arrumacao = arrumar(eras, metades, ordemEras, { ordemTemas, ordemTemasPorEra: ordemPorEra });
      livros.posicionar(arrumacao);
    }
    const novos = new Map(arrumacao.livros.map((l) => [l.volume.id, l]));
    for (const [id, atual] of atuais) {
      const l = novos.get(id);
      const base = new THREE.Vector3(l.x, l.y, l.z);
      livros.deslocar(id, atual.x - base.x, atual.y - base.y, atual.z - base.z, true);
      livros.deslocar(id, 0, 0, 0);
    }
    arrasto = null;
    atualizar.todosAntes = undefined; // refaz os destaques no próximo quadro
    if (dadosNovos) atualizarDados(); // chegaram durante o arrasto
  }

  // ---------------------------------------------------------------- dados novos (app)
  // As eras (a mesma lista do main.js) já foram trocadas. Com o livro aberto ou um grupo sendo
  // arrastado, espera terminar. Os volumes que continuam na estante recebem os capítulos novos
  // no próprio objeto (o mesmo que a estante, a busca e a leitura guardam); se algum volume
  // surgiu ou sumiu, as malhas são refeitas.
  let dadosNovos = false;
  let aplicando = false;
  function atualizarDados() {
    dadosNovos = true;
    if (leitura.ativa || estado === 'arrastando' || aplicando) return;
    aplicando = true;
    try {
      while (dadosNovos && !leitura.ativa && estado !== 'arrastando') {
        dadosNovos = false;
        const antes = new Set(arrumacao.livros.map((l) => l.volume.id));
        arrumacao = arrumar(eras, metades, ordemEras, { ordemTemas, ordemTemasPorEra: ordemPorEra });
        for (const a of arrumacao.avisos) console.warn(a);
        const mesmos = arrumacao.livros.length === antes.size && arrumacao.livros.every((l) => antes.has(l.volume.id));
        if (mesmos) {
          for (const l of arrumacao.livros) {
            const v = livros.pecasDe(l.volume.id)?.livro.volume;
            if (v && v !== l.volume) Object.assign(v, l.volume);
          }
          livros.posicionar(arrumacao);
        } else {
          if (foco && !arrumacao.livros.some((l) => l.volume.id === foco.volumeId)) soltarFoco(true);
          const focado = foco;
          livros.refazer(arrumacao);
          if (focado) {
            // o livro em foco continua para fora da estante
            livros.deslocar(focado.volumeId, 0, 0, I.saidaLivro, true);
            livros.fixarDestaque(focado.volumeId, 1);
          }
          hover = null;
          hoverLivroId = null;
          atualizar.todosAntes = undefined;
        }
        if (foco) {
          // o capítulo em foco, com o texto novo (ou sem foco, se ele sumiu)
          const v = livros.pecasDe(foco.volumeId)?.livro.volume;
          const c = v?.capitulos.find((x) => x.id === foco.capitulo.id);
          if (c) foco.capitulo = c;
          else soltarFoco(true);
        }
        if (painel.aberto && painelDoLivro) {
          const l = arrumacao.livros.find((x) => x.volume.id === painelDoLivro);
          if (l) abrirPainelLivro(livros.pecasDe(l.volume.id)?.livro || l);
          else painel.fechar();
        }
        busca.recarregar(itensDaBusca());
      }
    } finally {
      aplicando = false;
    }
  }

  // ---------------------------------------------------------------- eventos
  canvas.addEventListener('pointermove', (e) => {
    if (pausada) return;
    ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    ponteiroDentro = true;
    if (estado === 'talvez-arrastar' && pressao) {
      if (Math.hypot(e.clientX - pressao.x, e.clientY - pressao.y) > I.limiarArrastoPx) {
        if (!comecarArrasto(pressao.alvo.livro)) estado = 'livre';
      }
    }
  });
  canvas.addEventListener('pointerleave', () => {
    ponteiroDentro = false;
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (pausada || e.button !== 0 || busca.aberta || leitura.ativa) return;
    const alvo = alvoSobMouse();
    pressao = { x: e.clientX, y: e.clientY, alvo };
    canvas.setPointerCapture(e.pointerId);
    if (!alvo) {
      estado = 'livre';
      return;
    }
    if (alvo.tipo === 'objeto' && alvo.obj.chave === 'castical') {
      // pega o castiçal onde ele está: guarda a que distância da câmera foi pego e onde
      // a mão o segurou, para só erguê-lo (sem salto) e depois levá-lo junto com o zoom
      estado = 'vela';
      vela.voltando = 0;
      const est = cam.estavel;
      vela.profundidade = alvo.ponto.clone().sub(est.position).dot(est.getWorldDirection(tmp));
      vela.pega = [0, 0, 0];
      const pego = velaSegurada(0, null);
      vela.pega = mesa.castical.position.toArray().map((v, i) => v - pego[i]);
      mesa.castical.userData.foraDoZoom = true; // o zoom mira o que está atrás dele
      vela.alvo.copy(mesa.castical.position);
      definirCursor('segurando');
    } else if (alvo.tipo === 'livro') {
      estado = 'talvez-arrastar';
    } else {
      estado = 'talvez-clicar';
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (pausada || e.button !== 0) return;
    const antes = estado;
    estado = 'livre';
    if (antes === 'vela') {
      vela.voltando = 1e-6; // começa a animação de volta
      vela.de.copy(mesa.castical.position);
      vela.duracao = I.vela.retorno * THREE.MathUtils.clamp(vela.de.distanceTo(vela.origem) / 0.6, 1, 2.2);
      mesa.castical.userData.foraDoZoom = false;
    } else if (antes === 'arrastando') {
      soltarArrasto();
    } else if (antes === 'talvez-arrastar' && pressao?.alvo) {
      // clique (sem arrastar) num livro: abre na mesa
      if (foco) soltarFoco(false);
      leitura.abrir(pressao.alvo.livro.volume.id);
    } else if (antes === 'talvez-clicar' && pressao?.alvo) {
      const agora = alvoSobMouse();
      if (agora?.tipo === 'objeto' && agora.obj === pressao.alvo.obj) {
        if (agora.obj.acao) agora.obj.acao();
        else abrirPainelObjeto(agora.obj);
      }
    }
    pressao = null;
  });

  window.addEventListener('keydown', (e) => {
    if (pausada || camadaAberta()) return;
    if (leitura.ativa) {
      if (leitura.teclas(e)) e.preventDefault();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      busca.aberta ? busca.fechar() : busca.abrir();
      return;
    }
    if (busca.aberta) return; // o campo de busca cuida das teclas
    if (e.key === I.teclaDestacarTodos) {
      destacarTodos = true;
      e.preventDefault();
    } else if (!noApp && e.key.toLowerCase() === I.teclaLacosPendentes && !e.ctrlKey && !e.altKey) {
      const v = !luzes.lacosPendentes;
      luzes.definirLacosPendentes(v, ctx.tempo());
      aviso(v ? 'Depuração: há laços pendentes' : 'Depuração: nenhum laço pendente');
    } else if (e.key === 'Escape') {
      if (painel.aberto) painel.fechar();
      else if (foco) soltarFoco(true);
      else if (naObjeto) voltarDoObjeto();
      else if (cam.emFoco || cam.nivelZoom > 0.03) cam.voltarAoInicio();
      else ctx.abrirPausa?.();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === I.teclaDestacarTodos) destacarTodos = false;
  });
  window.addEventListener('blur', () => {
    destacarTodos = false;
  });

  // ---------------------------------------------------------------- por quadro
  const caixa = new THREE.Box3();
  const tmp = new THREE.Vector3();
  function naTela(v) {
    tmp.copy(v).project(camera);
    if (tmp.z > 1) return null;
    return [(tmp.x + 1) / 2 * window.innerWidth, (1 - tmp.y) / 2 * window.innerHeight];
  }
  function topoDe(o) {
    caixa.makeEmpty();
    for (const m of o.malhas) caixa.expandByObject(m);
    return new THREE.Vector3((caixa.min.x + caixa.max.x) / 2, caixa.max.y + 0.03, (caixa.min.z + caixa.max.z) / 2);
  }
  function topoDoLivro(livro) {
    const c = livros.centroDe(livro.volume.id);
    return c ? c.add(new THREE.Vector3(0, livro.tema.altura / 2 + 0.015, livro.tema.profundidade / 2)) : null;
  }

  // onde fica o castiçal segurado (ver velaNaMao), pelo raio do cursor na câmera sem paralaxe
  const raioEstavel = new THREE.Raycaster();
  const semLimite = { x: [-Infinity, Infinity], y: [-Infinity, Infinity], z: [-Infinity, Infinity] };
  function velaSegurada(levantar, limites) {
    const est = cam.estavel;
    raioEstavel.setFromCamera(ndc, est);
    const r = raioEstavel.ray;
    return velaNaMao({
      origem: r.origin.toArray(),
      direcao: r.direction.toArray(),
      frente: est.getWorldDirection(new THREE.Vector3()).toArray(),
      profundidade: vela.profundidade,
      pega: vela.pega,
      levantar,
      limites: limites || semLimite,
    });
  }

  let hoverLivroId = null;
  function atualizar(dt, tempo) {
    // castiçal na mão: erguido, segue o cursor à mesma distância da câmera (o zoom o leva)
    const V = I.vela;
    if (estado === 'vela') {
      vela.alvo.fromArray(velaSegurada(V.levantar, { x: V.limitesX, y: [vela.origem.y + V.acimaDoTampo, V.alturaMaxima], z: [V.zMinimo, V.zMaximo] }));
      vela.anterior.copy(mesa.castical.position);
      mesa.castical.position.lerp(vela.alvo, 1 - Math.exp(-V.seguir * dt));
    } else if (vela.voltando > 0) {
      vela.anterior.copy(mesa.castical.position);
      vela.voltando = Math.min(1, vela.voltando + dt / vela.duracao);
      const s = vela.voltando;
      const e = s * s * (3 - 2 * s);
      mesa.castical.position.lerpVectors(vela.de, vela.origem, e);
      mesa.castical.position.y += Math.sin(Math.PI * e) * 0.12; // um pequeno arco
      if (s >= 1) vela.voltando = 0;
    } else {
      vela.anterior.copy(mesa.castical.position);
    }
    // inclina o castiçal com o movimento (e a chama vem junto)
    const vx = (mesa.castical.position.x - vela.anterior.x) / Math.max(dt, 1e-3);
    const vy = (mesa.castical.position.y - vela.anterior.y) / Math.max(dt, 1e-3);
    mesa.castical.rotation.z += (THREE.MathUtils.clamp(-vx * 0.06, -0.35, 0.35) - mesa.castical.rotation.z) * (1 - Math.exp(-8 * dt));
    mesa.castical.rotation.x += (THREE.MathUtils.clamp(vy * 0.03, -0.2, 0.2) - mesa.castical.rotation.x) * (1 - Math.exp(-8 * dt));

    if (estado === 'arrastando') moverArrasto();

    // o que está sob o mouse
    leitura.atualizar(dt);
    const ocupado = estado === 'vela' || estado === 'arrastando' || busca.aberta || leitura.ativa;
    hover = ocupado ? null : alvoSobMouse();
    definirCursor(estado === 'vela' || estado === 'arrastando' ? 'segurando' : hover ? (hover.tipo === 'objeto' && hover.obj.chave === 'castical' ? 'segurar' : 'mao') : null);

    // brilhos
    for (const o of objetos) {
      const sob = hover?.tipo === 'objeto' && hover.obj === o;
      const v = sob ? 1 : destacarTodos ? 0.55 : 0;
      o.realce += (v - o.realce) * (1 - Math.exp(-9 * dt));
      o.brilho?.definir(v);
      o.brilho?.atualizar(dt, tempo);
    }
    luzes.realcarPassagem(objetos.find((o) => o.chave === 'teia').realce);
    const novoHoverLivro = hover?.tipo === 'livro' ? hover.livro.volume.id : null;
    if (novoHoverLivro !== hoverLivroId || destacarTodos !== atualizar.todosAntes) {
      livros.destacarTodos(destacarTodos ? 0.22 : 0);
      if (novoHoverLivro) livros.destacar(novoHoverLivro, 1);
      hoverLivroId = novoHoverLivro;
      atualizar.todosAntes = destacarTodos;
    }
    if (arrasto) for (const l of arrasto.grupo) livros.destacar(l.volume.id, 1);
    livros.atualizar(dt);

    // rótulos
    rotulos.comecar();
    const mostrarObjeto = (o, principal) => {
      const xy = naTela(topoDe(o));
      if (xy) rotulos.mostrar(o.nome, xy[0], xy[1], { principal, categoria: o.categoria, sub: principal ? o.sub || '' : '' });
    };
    if (destacarTodos) for (const o of objetos) if (!(hover?.obj === o)) mostrarObjeto(o, false);
    if (hover?.tipo === 'objeto') mostrarObjeto(hover.obj, true);
    const livroRotulo = hover?.tipo === 'livro' ? hover.livro : arrasto ? arrasto.livro : null;
    if (livroRotulo) {
      const xy = naTela(topoDoLivro(livroRotulo));
      const v = livroRotulo.volume;
      const n = v.capitulos.length;
      const caps = n ? `${n} ${n === 1 ? 'capítulo' : 'capítulos'}` : 'em branco';
      if (xy) rotulos.mostrar(`${TEMA[v.tema].rotulo}, vol. ${romano(v.numero)} · ${caps}`, xy[0], xy[1], { principal: true, categoria: 'Estante', sub: arrasto ? 'solte para reposicionar o grupo' : v.nomeEra });
    }
    if (foco && !(hover?.tipo === 'livro' && hover.livro.volume.id === foco.volumeId)) {
      const l = arrumacao.livros.find((x) => x.volume.id === foco.volumeId);
      const xy = l && naTela(topoDoLivro(l));
      if (xy) rotulos.mostrar(foco.capitulo.nome, xy[0], xy[1], { principal: true, categoria: `${TEMA[l.volume.tema].rotulo} · vol. ${romano(l.volume.numero)}`, sub: `capítulo ${foco.capitulo.numero}` });
    }
    rotulos.terminar();
  }

  return {
    atualizar,
    /** há algo escrito num livro e ainda não confirmado */
    temPendencias: () => leitura.temPendencias(),
    // no Observatório: nada de mouse nem teclas na sala (e some o que estava destacado)
    pausar(v) {
      pausada = v;
      if (v) {
        painel.fechar();
        if (busca.aberta) busca.fechar();
        hover = null;
        destacarTodos = false;
        estado = 'livre';
        pressao = null;
        definirCursor(null);
        rotulos.comecar();
        rotulos.terminar();
      }
    },
    get arrumacao() {
      return arrumacao;
    },
    /** o volume da estante que tem o capítulo (id da inscrição), ou null */
    volumeDoCapitulo(id) {
      for (const l of arrumacao.livros) {
        const v = livros.pecasDe(l.volume.id)?.livro.volume || l.volume;
        if (v.capitulos.some((c) => c.id === id)) return v.id;
      }
      return null;
    },
    /** abre na mesa o livro do capítulo, parado nele (vindo da Teia: "Abrir no livro") */
    abrirNoLivro(id) {
      const volumeId = this.volumeDoCapitulo(id);
      if (!volumeId || leitura.ativa || pausada) return false;
      if (foco) soltarFoco(false);
      painel.fechar();
      leitura.abrir(volumeId, { capitulo: id });
      return true;
    },
    /** os dados mudaram (as eras já foram trocadas): a estante e a busca acompanham */
    atualizarDados,
    /** a câmera vai até um objeto da mesa ('mapa', 'acervo', 'bau') e volta */
    irAoObjeto,
    voltarDoObjeto,
    get naObjeto() {
      return naObjeto;
    },
    // a Teia mudou o que é preciso restaurar (laços decididos)
    atualizarRestaurar() {
      if (!leitura.ativa) restaurar.mostrar(temEscritaSalva());
    },
    /** uma linha curta no rodapé (avisos dos módulos de fora: baú, Acervo, pausa) */
    aviso: (t) => aviso(t),
    // para capturas e testes
    busca,
    leitura,
    painel,
    focarLivro,
    soltarFoco,
    definirDestacarTodos(v) {
      destacarTodos = v;
    },
    abrirPainel(chave) {
      const o = objetos.find((x) => x.chave === chave);
      if (o) abrirPainelObjeto(o);
    },
    abrirPainelLivro(volumeId) {
      const l = arrumacao.livros.find((x) => x.volume.id === volumeId);
      if (l) abrirPainelLivro(l);
    },
  };
}
