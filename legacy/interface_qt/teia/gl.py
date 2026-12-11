"""Teia do Destino em OpenGL 3.3 (QOpenGLWidget + moderngl).

Cada quadro:
1. física (numpy) e projeção na CPU — a mesma usada pelo clique e pelos nomes;
2. cena num framebuffer próprio em ponto flutuante (com MSAA, se houver): linhas, poeira,
   nós e pulsos como quadriláteros instanciados, todos com mistura aditiva;
3. bloom: passe de brilho em meia resolução + desfoque gaussiano separável (ping-pong);
4. composição no framebuffer do QOpenGLWidget (fundo quente, vinheta, curva de tons);
5. nomes por cima com QPainter (só dos nós próximos, selecionados ou achados pela busca).

O QOpenGLWidget desenha num framebuffer próprio, que muda de id quando a janela muda de
tamanho: por isso ele é detectado de novo a cada quadro (detect_framebuffer).
"""

import math
import os
import time
from collections import deque

import numpy as np
from PySide6.QtCore import QRectF, Qt, Signal
from PySide6.QtGui import QColor, QFont, QOffscreenSurface, QOpenGLContext, QPainter, QSurfaceFormat
from PySide6.QtOpenGLWidgets import QOpenGLWidget

from codice import tema
from codice.modelo import DEFAULT_RELATION, category, relation_color
from . import shaders
from .interacao import InteracaoTeia

# aparência (ajustáveis)
RAIO_BASE = 13.0          # raio do núcleo de um nó à distância de foco, em pixels lógicos
ALCANCE_FOCO = 420.0      # quanto um nó precisa se afastar do foco para ficar todo desfocado
N_POEIRA = 360
RAIO_POEIRA = 820.0
FORCA_BLOOM = 0.9
LIMIAR_BLOOM = 0.55
MAX_NOMES = 40


def formato_superficie():
    """Formato pedido ao Qt (definido antes de criar o QApplication)."""
    fmt = QSurfaceFormat()
    fmt.setVersion(3, 3)
    fmt.setProfile(QSurfaceFormat.OpenGLContextProfile.CoreProfile)
    fmt.setDepthBufferSize(0)
    fmt.setStencilBufferSize(8)   # o QPainter usa stencil para recortes
    fmt.setSamples(0)             # o antisserrilhado é feito no nosso framebuffer
    fmt.setSwapInterval(1)
    return fmt


def opengl_disponivel():
    """(True, "") se dá para criar um contexto OpenGL 3.3 core com moderngl; senão
    (False, motivo). Testado numa superfície fora da tela, sem abrir janela."""
    if os.environ.get("CODICE_TEIA_2D"):
        return False, "desativado pela variável CODICE_TEIA_2D"
    try:
        import moderngl
        superficie = QOffscreenSurface()
        superficie.setFormat(QSurfaceFormat.defaultFormat())
        superficie.create()
        ctx = QOpenGLContext()
        ctx.setFormat(QSurfaceFormat.defaultFormat())
        if not ctx.create():
            return False, "o driver de vídeo não criou um contexto OpenGL"
        if not ctx.makeCurrent(superficie):
            return False, "o contexto OpenGL não pôde ser ativado"
        try:
            versao = ctx.format().version()
            if (versao[0], versao[1]) < (3, 3):
                return False, f"OpenGL {versao[0]}.{versao[1]} (é preciso 3.3)"
            mgl = moderngl.create_context(require=330)
            mgl.release()
        finally:
            ctx.doneCurrent()
        return True, ""
    except Exception as e:  # driver sem suporte, moderngl ausente etc.
        return False, str(e)


def _rgb(cor):
    c = QColor(cor)
    return c.redF(), c.greenF(), c.blueF()


class TeiaGL(InteracaoTeia, QOpenGLWidget):
    selecionado = Signal(object)
    abrir = Signal(str)
    falhou = Signal(str)          # o OpenGL não pôde ser iniciado: a aba troca para a 2D

    def __init__(self, grafo, parent=None):
        QOpenGLWidget.__init__(self, parent)
        self._iniciar_interacao(grafo)
        self.setMinimumSize(300, 300)
        self.ctx = None
        self._alvos = None
        self._t0 = time.perf_counter()
        self._ultimo_paint = self._t0
        self.tempos_ms = deque(maxlen=240)   # tempo de cada paintGL (diagnóstico)
        self.mostrar_fps = bool(os.environ.get("CODICE_FPS"))
        rnd = np.random.default_rng(11)
        direcao = rnd.normal(size=(N_POEIRA, 3))
        direcao /= np.linalg.norm(direcao, axis=1, keepdims=True)
        self.poeira = direcao * (RAIO_POEIRA * rnd.uniform(0.15, 1.0, (N_POEIRA, 1)) ** (1 / 3))
        self.poeira_vel = rnd.normal(0, 6, (N_POEIRA, 3))
        self.poeira_brilho = rnd.uniform(0.1, 0.45, N_POEIRA)
        self.poeira_tam = rnd.uniform(0.7, 1.9, N_POEIRA)
        self._cores_nos = np.zeros((0, 3))
        self._cores_arestas = np.zeros((0, 3))

    # ---- dados
    def definir_dados(self, entradas_por_id):
        super().definir_dados(entradas_por_id)
        self._calcular_cores()

    def _calcular_cores(self):
        self._cores_nos = np.array([_rgb(category(self.entradas.get(i, {}).get("category"))["color"])
                                    for i in self.grafo.ids]).reshape(-1, 3)
        self._cores_arestas = np.array([_rgb(relation_color(self.grafo.tipos.get(p, DEFAULT_RELATION)))
                                        for p in self.grafo.pares]).reshape(-1, 3)

    # ---- OpenGL
    def initializeGL(self):
        try:
            import moderngl
            self.mgl = moderngl
            self.ctx = moderngl.create_context(require=330)
            ctx = self.ctx
            self.p_sprite = ctx.program(vertex_shader=shaders.SPRITE_VS, fragment_shader=shaders.SPRITE_FS)
            self.p_linha = ctx.program(vertex_shader=shaders.LINHA_VS, fragment_shader=shaders.LINHA_FS)
            self.p_brilho = ctx.program(vertex_shader=shaders.TELA_VS, fragment_shader=shaders.BRILHO_FS)
            self.p_desfoque = ctx.program(vertex_shader=shaders.TELA_VS, fragment_shader=shaders.DESFOQUE_FS)
            self.p_compor = ctx.program(vertex_shader=shaders.TELA_VS, fragment_shader=shaders.COMPOSICAO_FS)
            self.quad_sprite = ctx.buffer(np.array([-1, -1, 1, -1, -1, 1, 1, 1], dtype="f4").tobytes())
            self.quad_linha = ctx.buffer(np.array([0, -1, 1, -1, 0, 1, 1, 1], dtype="f4").tobytes())
            self.quad_tela = ctx.buffer(np.array([-1, -1, 1, -1, -1, 1, 1, 1], dtype="f4").tobytes())
            self.vao_tela = {p: ctx.vertex_array(p, [(self.quad_tela, "2f", "in_pos")])
                             for p in (self.p_brilho, self.p_desfoque, self.p_compor)}
            self._inst = {}
            self.amostras = min(4, ctx.info.get("GL_MAX_SAMPLES", 0) or 0)
        except Exception as e:
            self.ctx = None
            self.falhou.emit(f"{type(e).__name__}: {e}")

    def _instancias(self, nome, prog, quad, formato, atributos, dados):
        """Buffer de instâncias que cresce conforme precisa (e o VAO que o usa)."""
        nbytes = max(dados.nbytes, 64)
        atual = self._inst.get(nome)
        if atual is None or atual[0].size < nbytes:
            buf = self.ctx.buffer(reserve=max(nbytes * 2, 4096), dynamic=True)
            vao = self.ctx.vertex_array(prog, [(quad, "2f", "in_canto"), (buf, formato + "/i", *atributos)])
            atual = (buf, vao)
            self._inst[nome] = atual
        if dados.nbytes:
            atual[0].write(dados.astype("f4").tobytes())
        return atual[1]

    def _garantir_alvos(self, w, h):
        if self._alvos and self._alvos["tam"] == (w, h):
            return self._alvos
        if self._alvos:
            for obj in self._alvos["liberar"]:
                obj.release()
        ctx = self.ctx
        cena = ctx.texture((w, h), 4, dtype="f2")
        cena.filter = (self.mgl.LINEAR, self.mgl.LINEAR)
        fbo_cena = ctx.framebuffer([cena])
        liberar = [cena, fbo_cena]
        fbo_ms = None
        if self.amostras > 1:
            rb = ctx.renderbuffer((w, h), 4, samples=self.amostras, dtype="f2")
            fbo_ms = ctx.framebuffer([rb])
            liberar += [rb, fbo_ms]
        mw, mh = max(1, w // 2), max(1, h // 2)
        meias, fbos_meia = [], []
        for _ in range(2):
            t = ctx.texture((mw, mh), 4, dtype="f2")
            t.filter = (self.mgl.LINEAR, self.mgl.LINEAR)
            t.repeat_x = t.repeat_y = False
            meias.append(t)
            fbos_meia.append(ctx.framebuffer([t]))
        liberar += meias + fbos_meia
        self._alvos = {"tam": (w, h), "cena": cena, "fbo_cena": fbo_cena, "fbo_ms": fbo_ms,
                       "meias": meias, "fbos_meia": fbos_meia, "meia_tam": (mw, mh), "liberar": liberar}
        return self._alvos

    # ---- quadro
    def paintGL(self):
        inicio = time.perf_counter()
        if self.ctx is None:
            return
        agora = inicio - self._t0
        dt = min(inicio - self._ultimo_paint, 0.1)
        self._ultimo_paint = inicio
        dpr = self.devicePixelRatioF()
        W, H = self.width(), self.height()
        w, h = max(1, int(W * dpr)), max(1, int(H * dpr))
        alvos = self._garantir_alvos(w, h)
        ctx, mgl = self.ctx, self.mgl

        # ---- cena
        destino = alvos["fbo_ms"] or alvos["fbo_cena"]
        destino.use()
        ctx.viewport = (0, 0, w, h)
        destino.clear(0.0, 0.0, 0.0, 1.0)
        ctx.disable(mgl.DEPTH_TEST | mgl.CULL_FACE)
        ctx.enable(mgl.BLEND)
        ctx.blend_func = mgl.ONE, mgl.ONE           # mistura aditiva
        for p in (self.p_sprite, self.p_linha):
            p["u_tela"].value = (float(w), float(h))
        nos, nomes = self._desenhar_cena(W, H, dpr, agora, dt)
        if alvos["fbo_ms"] is not None:
            ctx.copy_framebuffer(alvos["fbo_cena"], alvos["fbo_ms"])  # resolve o MSAA

        # ---- bloom em meia resolução
        ctx.disable(mgl.BLEND)
        mw, mh = alvos["meia_tam"]
        a, b = alvos["fbos_meia"]
        ta, tb = alvos["meias"]
        a.use()
        ctx.viewport = (0, 0, mw, mh)
        alvos["cena"].use(0)
        self.p_brilho["u_cena"].value = 0
        self.p_brilho["u_limiar"].value = LIMIAR_BLOOM
        self.vao_tela[self.p_brilho].render(mgl.TRIANGLE_STRIP)
        self.p_desfoque["u_tex"].value = 0
        for espalhar in (1.0, 2.0):
            b.use()
            ta.use(0)
            self.p_desfoque["u_passo"].value = (espalhar / mw, 0.0)
            self.vao_tela[self.p_desfoque].render(mgl.TRIANGLE_STRIP)
            a.use()
            tb.use(0)
            self.p_desfoque["u_passo"].value = (0.0, espalhar / mh)
            self.vao_tela[self.p_desfoque].render(mgl.TRIANGLE_STRIP)

        # ---- composição no framebuffer do QOpenGLWidget
        tela = ctx.detect_framebuffer(self.defaultFramebufferObject())
        tela.use()
        ctx.viewport = (0, 0, w, h)
        alvos["cena"].use(0)
        ta.use(1)
        pc = self.p_compor
        pc["u_cena"].value = 0
        pc["u_bloom"].value = 1
        pc["u_fundo"].value = _rgb(tema.TEIA_FUNDO)
        pc["u_forca_bloom"].value = FORCA_BLOOM
        pc["u_aspecto"].value = W / max(H, 1)
        self.vao_tela[pc].render(mgl.TRIANGLE_STRIP)
        self._liberar_estado_para_qpainter()

        # ---- nomes por cima
        self._desenhar_nomes(nomes)
        self.tempos_ms.append((time.perf_counter() - inicio) * 1000)

    def _liberar_estado_para_qpainter(self):
        """O QPainter espera o estado padrão do OpenGL: nenhum programa/VAO/textura presos e
        alinhamento de pixels 4 (o moderngl usa 1; com ele, as letras do cache de glifos do
        Qt saem embaralhadas)."""
        f = self.context().extraFunctions()
        f.glPixelStorei(0x0CF5, 4)  # GL_UNPACK_ALIGNMENT
        f.glPixelStorei(0x0D05, 4)  # GL_PACK_ALIGNMENT
        f.glBindVertexArray(0)
        f.glUseProgram(0)
        f.glActiveTexture(0x84C1)   # GL_TEXTURE1
        f.glBindTexture(0x0DE1, 0)  # GL_TEXTURE_2D
        f.glActiveTexture(0x84C0)   # GL_TEXTURE0
        f.glBindTexture(0x0DE1, 0)

    def _desenhar_cena(self, W, H, dpr, agora, dt):
        g = self.grafo
        mgl = self.mgl
        n = len(g.ids)
        if len(self._cores_nos) != n or len(self._cores_arestas) != len(g.pares):
            self._calcular_cores()   # o grafo mudou desde a última definição de dados
        sel, conectados = self.destaques()
        foco = self.camera.distancia
        nomes = []

        # poeira mágica ao fundo, flutuando devagar
        self.poeira += self.poeira_vel * dt
        fora = np.linalg.norm(self.poeira, axis=1) > RAIO_POEIRA
        self.poeira[fora] *= -0.96
        px, py, pe, pp = self.camera.projetar(self.poeira, W / 2, H / 2)
        pdesf = np.clip(np.abs(pp - foco) / (ALCANCE_FOCO * 1.6), 0, 1)
        brilho = self.poeira_brilho * (0.75 + 0.25 * np.sin(agora * 0.8 + self.poeira_tam * 7)) * (1 - pdesf * 0.5)
        dados = np.zeros((N_POEIRA, 8))
        dados[:, 0], dados[:, 1] = px * dpr, py * dpr
        dados[:, 2] = np.clip(self.poeira_tam * pe, 0.5, 3.5) * dpr * (1 + pdesf)
        dados[:, 3:6] = (0.95, 0.78, 0.48)
        dados[:, 6] = brilho * 0.5
        dados[:, 7] = pdesf
        visivel = pp > 60
        self._sprites("poeira", dados[visivel])

        if n == 0:
            self._tela = {}
            return None, nomes

        sx, sy, esc, prof = self.camera.projetar(g.pos, W / 2, H / 2)
        raio = np.clip(RAIO_BASE * esc, 3.5, 40) * g.escala
        self._tela = {nid: (sx[k], sy[k], raio[k] * 1.25, prof[k]) for k, nid in enumerate(g.ids)}
        desf = np.clip(np.abs(prof - foco) / ALCANCE_FOCO, 0, 1)
        casa = np.array([self.casa_busca(i) for i in g.ids])
        busca_ativa = bool(self.busca.strip())

        # ---- linhas, na cor do grupo do tipo, mais transparentes longe do foco
        m = len(g.pares)
        if m:
            ia, ib = g.arestas[:, 0], g.arestas[:, 1]
            ed = (desf[ia] + desf[ib]) / 2
            larg = np.clip((esc[ia] + esc[ib]) / 2, 0.6, 1.6) * 1.5
            inten = 0.42 * (1 - ed * 0.65)
            if sel:
                k_sel = g.indice[sel]
                quente = (ia == k_sel) | (ib == k_sel)
                inten = np.where(quente, 1.15, 0.06)
                larg = np.where(quente, larg * 1.9, larg * 0.8)
            elif busca_ativa:
                inten = np.where(casa[ia] & casa[ib], inten * 1.4, 0.05)
            dados = np.zeros((m, 10))
            dados[:, 0], dados[:, 1] = sx[ia] * dpr, sy[ia] * dpr
            dados[:, 2], dados[:, 3] = sx[ib] * dpr, sy[ib] * dpr
            dados[:, 4] = larg * dpr
            dados[:, 5:8] = self._cores_arestas[:m]
            dados[:, 8] = inten
            dados[:, 9] = ed
            vao = self._instancias("linhas", self.p_linha, self.quad_linha, "2f 2f 1f 4f 1f",
                                   ("in_p0", "in_p1", "in_largura", "in_cor", "in_desfoque"), dados)
            vao.render(mgl.TRIANGLE_STRIP, vertices=4, instances=m)

        # ---- nós: núcleo brilhante + halo na cor da categoria
        inten = np.ones(n)
        if sel:
            inten = np.array([1.7 if i == sel else (1.2 if i in conectados else 0.14) for i in g.ids])
        elif busca_ativa:
            inten = np.where(casa, 1.25, 0.14)
        inten = inten * (1 - desf * 0.55)
        dados = np.zeros((n, 8))
        dados[:, 0], dados[:, 1] = sx * dpr, sy * dpr
        dados[:, 2] = raio * (1 + desf * 0.9) * dpr
        dados[:, 3:6] = self._cores_nos[:n]
        dados[:, 6] = inten
        dados[:, 7] = desf
        ordem = np.argsort(-prof)                      # não importa na soma, mas ajuda o MSAA
        self._sprites("nos", dados[ordem])

        # ---- pulsos de luz do nó selecionado em direção aos vizinhos
        if sel:
            k_sel = g.indice[sel]
            pulsos = []
            for (a, b_), cor in zip(g.arestas, self._cores_arestas):
                if k_sel not in (a, b_):
                    continue
                outro = b_ if a == k_sel else a
                for fase in (0.0, 0.5):
                    t = (agora * 0.45 + fase + outro * 0.137) % 1.0
                    x = sx[k_sel] + (sx[outro] - sx[k_sel]) * t
                    y = sy[k_sel] + (sy[outro] - sy[k_sel]) * t
                    e_ = esc[k_sel] + (esc[outro] - esc[k_sel]) * t
                    d_ = desf[k_sel] + (desf[outro] - desf[k_sel]) * t
                    clara = cor * 0.6 + 0.4
                    pulsos.append([x * dpr, y * dpr, np.clip(3.2 * e_, 1.5, 9) * dpr,
                                   *clara, 1.6 * math.sin(math.pi * t) ** 0.7, d_ * 0.5])
            if pulsos:
                self._sprites("pulsos", np.array(pulsos))

        # ---- quem ganha nome: selecionado e vizinhos, achados pela busca, ou próximos
        if sel:
            candidatos = [k for k, i in enumerate(g.ids) if i in conectados]
        elif busca_ativa:
            candidatos = list(np.nonzero(casa)[0])
        else:
            candidatos = []
        perto = list(np.nonzero((esc >= 1.12) & (desf < 0.5))[0])
        vistos = set()
        for k in sorted(candidatos, key=lambda k: -esc[k]) + sorted(perto, key=lambda k: -esc[k]):
            if k in vistos or len(nomes) >= MAX_NOMES:
                continue
            vistos.add(k)
            entrada = self.entradas.get(g.ids[k], {})
            nomes.append((sx[k], sy[k] + raio[k] * 1.3 + 4, esc[k], desf[k],
                          entrada.get("name", ""), g.ids[k] == sel))
        return dados, nomes

    def _sprites(self, nome, dados):
        if not len(dados):
            return
        vao = self._instancias(nome, self.p_sprite, self.quad_sprite, "2f 1f 4f 1f",
                               ("in_centro", "in_raio", "in_cor", "in_desfoque"), dados)
        vao.render(self.mgl.TRIANGLE_STRIP, vertices=4, instances=len(dados))

    def _desenhar_nomes(self, nomes):
        p = QPainter(self)
        p.setRenderHint(QPainter.RenderHint.Antialiasing)
        p.setRenderHint(QPainter.RenderHint.TextAntialiasing)
        texto_cor = QColor(tema.TEIA_TEXTO)
        sombra = QColor(0, 0, 0, 200)
        for x, y, esc, desf, nome, e_sel in nomes:
            f = QFont(tema.FONTE_TEXTO)
            f.setPixelSize(int(np.clip(11 * esc + 3, 11, 19)))
            if e_sel:
                f.setBold(True)
            p.setFont(f)
            caixa = QRectF(x - 140, y, 280, 26)
            alinhar = Qt.AlignmentFlag.AlignHCenter | Qt.AlignmentFlag.AlignTop
            p.setPen(sombra)
            p.drawText(caixa.translated(1, 1), alinhar, nome)
            c = QColor(tema.OURO) if e_sel else QColor(texto_cor)
            c.setAlphaF(float(np.clip(1.0 - desf * 0.6, 0.35, 1.0)))
            p.setPen(c)
            p.drawText(caixa, alinhar, nome)
        if self.aviso or self.mostrar_fps:
            p.setFont(tema.fonte_ui(8))
            p.setPen(QColor(tema.TEIA_TEXTO_FRACO))
            linhas = []
            if self.mostrar_fps and self.tempos_ms:
                linhas.append(f"{np.mean(self.tempos_ms):.1f} ms por quadro · {len(self.grafo.ids)} nós")
            if self.aviso:
                linhas.append(self.aviso)
            p.drawText(QRectF(10, self.height() - 24, self.width() - 20, 18),
                       Qt.AlignmentFlag.AlignLeft, " · ".join(linhas))
        p.end()
