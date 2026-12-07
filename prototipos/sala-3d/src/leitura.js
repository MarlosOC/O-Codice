// Leitura: clicar num livro o tira da estante, leva até a mesa (a câmera acompanha), abre a
// capa e folheia até a última página escrita; o fundo fica desfocado. Botões: primeira,
// anterior, próxima, última, confirmar (sem nada a confirmar até a escrita) e sair. Sair faz
// o caminho de volta: folheia até o começo, fecha, leva o livro à estante e a câmera volta.
//
// Fases: saindo -> levando -> abrindo -> lendo -> fechando -> voltando -> (nenhuma)
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { criarLivroAberto } from './livro-aberto.js';
import { criarImpressor } from './paginas.js';
import { duplaDeParada, ultimaDupla } from './paginacao.js';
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

export function criarLeitura({ cena, cam, livros, pos, renderer, interacao }) {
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
  const bConfirmar = mk('Confirmar', 'Nada a confirmar: ainda não há alterações', () => {}, 'confirmar');
  bConfirmar.disabled = true;
  const bSair = mk('Sair', 'Fechar o livro e devolvê-lo à estante (Esc)', () => api.sair(), 'sair');
  botoes.append(bPrimeira, bAnterior, indicador, bProxima, bUltima, el('span', 'leitura-sep'), bConfirmar, bSair);
  barra.append(titulo, botoes);
  for (const ev of ['pointerdown', 'wheel']) barra.addEventListener(ev, (e) => e.stopPropagation());
  document.body.appendChild(barra);

  // ---------------------------------------------------------------- estado
  let s = null; // a leitura em andamento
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
  }

  async function abrir(idVolume) {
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
    livros.destacar(idVolume, 0);
    livros.fixarDestaque(idVolume, 0);
    livros.deslocar(idVolume, 0, 0, I.saidaLivro);
    cam.definirParalaxe(0.35);

    // o livro aberto é montado já (as páginas do folhear são desenhadas durante a viagem)
    const aberto = criarLivroAberto({ pecas, impressor, paginacao, renderer });
    const mesa = poseNaMesa(m, aberto.medidas.paginas.z1);
    aberto.raiz.position.copy(mesa.posicao);
    aberto.raiz.quaternion.copy(mesa.quaternion);
    aberto.raiz.visible = false;
    cena.add(aberto.raiz);
    aberto.raiz.updateMatrixWorld(true);
    s.aberto = aberto;
    s.mesa = mesa;
    s.parada = duplaDeParada(paginacao.escritas);
    aberto.preparar(s.parada);
    s.leitura = camLeitura(aberto.raiz, aberto);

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
    interacao?.aoTerminar?.();
  }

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
      // lendo: a câmera fica na vista de leitura (refeita se a janela mudar de tamanho)
      s.leitura = camLeitura(s.aberto.raiz, s.aberto);
      cam.seguir(s.leitura.pos, s.leitura.alvo);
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
    teclas(e) {
      if (!s) return false;
      if (e.key === 'Escape') sair();
      else if (e.key === 'ArrowRight' || e.key === 'PageDown') api.proxima();
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') api.anterior();
      else if (e.key === 'Home') api.primeira();
      else if (e.key === 'End') api.ultima();
      return true; // durante a leitura, as teclas da sala não valem
    },
  };
  return api;
}
