// Capturas do Observatório das Constelações (a sala da Teia), com Playwright.
// Uso: node ferramentas/capturas-observatorio.mjs [--prefixo teia1] [--cenas inicial,comparacao]
//      [--saida capturas]  [--query "dados=usuario"]
// Saída em capturas/ (ou na pasta dada). Cenas:
//   inicial       a vista inicial (a da arte)
//   comparacao    lado a lado com a arte (referencias/teia/teia-conceito.jpeg) e a sobreposição
//   orbita        a sala de outros ângulos (girando e de perto)
//   detalhes      de perto: nicho, sacada, escadaria, rosa dos ventos, anéis, tocha, abertura
//   travessia     a ida e a volta, em fotos e em vídeo (mp4/gif com o ffmpeg)
//   fps           quadros por segundo na vista inicial e girando (1920x1080)
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync, renameSync, unlinkSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opcao = (nome, padrao) => {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 ? args[i + 1] : padrao;
};
const prefixo = opcao('prefixo', 'teia1');
const saida = resolve(raiz, opcao('saida', 'capturas'));
const extra = opcao('query', '');
const cenasPedidas = opcao('cenas', null)?.split(',');
mkdirSync(saida, { recursive: true });

// a arte é 2688 x 1512 (16:9); capturas em 1376 x 774
const LARGURA = 1376;
const ALTURA = 774;

const servidor = await createServer({ root: raiz, server: { port: 5198, strictPort: false }, logLevel: 'error' });
await servidor.listen();
const url = servidor.resolvedUrls.local[0];
const navegador = await chromium.launch({
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
});
let contexto = await navegador.newContext({ viewport: { width: LARGURA, height: ALTURA } });
let pagina = await contexto.newPage();
const erros = [];
function escutar(p) {
  p.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') erros.push(`[${m.type()}] ${m.text()}`);
    if (m.type() === 'info' && m.text().includes('Observatório pronto')) console.log(`  ${m.text()}`);
  });
  p.on('pageerror', (e) => erros.push(`[pageerror] ${e.message}`));
}
escutar(pagina);

const q = (s) => [s, extra].filter(Boolean).join('&');
async function abrir(query, espera = 1200) {
  await pagina.goto(`${url}?${q(query)}`);
  await pagina.waitForFunction(() => window.__sala?.pronta, null, { timeout: 120000 });
  await pagina.waitForTimeout(espera);
}
const foto = (nome) => pagina.screenshot({ path: join(saida, `${prefixo}-${nome}.png`) });
const orbita = (o) => pagina.evaluate((o) => window.__sala.observatorio.obs.cam.definirOrbita(o, true), o);

// junta imagens lado a lado (ou em grade) num canvas da própria página
async function montar(arquivos, destino, colunas = 2, rotulos = []) {
  const dados = arquivos.map((f) => 'data:image/' + (f.endsWith('.png') ? 'png' : 'jpeg') + ';base64,' + readFileSync(f).toString('base64'));
  const png = await pagina.evaluate(
    async ({ dados, colunas, rotulos, L, A }) => {
      const imgs = await Promise.all(dados.map((d) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = d; })));
      const linhas = Math.ceil(imgs.length / colunas);
      const c = document.createElement('canvas');
      c.width = L * colunas;
      c.height = A * linhas;
      const g = c.getContext('2d');
      imgs.forEach((im, k) => {
        const x = (k % colunas) * L, y = Math.floor(k / colunas) * A;
        g.drawImage(im, x, y, L, A);
        if (rotulos[k]) {
          g.fillStyle = 'rgba(0,0,0,0.6)';
          g.fillRect(x + 8, y + 8, 12 + rotulos[k].length * 9, 26);
          g.fillStyle = '#fff';
          g.font = '16px sans-serif';
          g.fillText(rotulos[k], x + 14, y + 27);
        }
      });
      return c.toDataURL('image/png');
    },
    { dados, colunas, rotulos, L: LARGURA, A: ALTURA }
  );
  writeFileSync(destino, Buffer.from(png.split(',')[1], 'base64'));
}

const cenas = {
  async inicial() {
    await abrir('observatorio&t=3');
    await foto('inicial');
  },
  async comparacao() {
    await abrir('observatorio&t=3');
    await foto('inicial');
    await abrir('observatorio&t=3&referencia=0.5');
    await foto('sobreposicao');
    const ref = join(raiz, 'referencias', 'teia', 'teia-conceito.jpeg');
    await montar([ref, join(saida, `${prefixo}-inicial.png`)], join(saida, `${prefixo}-comparacao.png`), 2, ['arte (referência)', 'protótipo']);
  },
  async orbita() {
    await abrir('observatorio&t=3');
    const vistas = [
      ['direita', { dTheta: 55, dPhi: -4 }],
      ['esquerda', { dTheta: -60, dPhi: -2 }],
      ['de-tras', { dTheta: 180, dPhi: -6 }],
      ['de-baixo', { dTheta: 20, dPhi: 30 }],
      ['perto', { dTheta: -15, dPhi: -8, raio: 4.6 }],
    ];
    for (const [nome, o] of vistas) {
      await orbita(o);
      await pagina.waitForTimeout(500);
      await foto(`orbita-${nome}`);
    }
    await montar(vistas.map(([n]) => join(saida, `${prefixo}-orbita-${n}.png`)).slice(0, 4), join(saida, `${prefixo}-orbita.png`), 2, vistas.map(([n]) => n));
  },
  async detalhes() {
    // câmeras soltas (sem os limites da órbita), para conferir as peças de perto
    const vistas = [
      ['nicho', [-4.2, 1.5, 4.0], [-6.9, 1.0, 6.6]],
      ['sacada', [3.4, 4.3, 1.6], [8.5, 5.2, 0]],
      ['escada', [0.6, 1.8, -4.5], [0, 1.6, -12]],
      ['rosa', [0, 7.5, 3.4], [0, 0, 0]],
      ['aneis', [2.2, 4.0, 3.6], [0, 5, 0]],
      ['tocha', [5.5, 2.4, -2.6], [8.0, 2.7, -4.5]],
      ['abertura', [-1, 3.0, 2.0], [2.5, 17, -4.7]],
    ];
    await abrir('observatorio&t=3');
    for (const [nome, p, a] of vistas) {
      await pagina.evaluate(([p, a]) => {
        const c = window.__sala.observatorio.obs.cam;
        c.ativar(false);
        c.camera.position.set(...p);
        c.camera.lookAt(...a);
      }, [p, a]);
      await pagina.waitForTimeout(400);
      await foto(`detalhe-${nome}`);
    }
    await montar(vistas.map(([n]) => join(saida, `${prefixo}-detalhe-${n}.png`)).slice(0, 6), join(saida, `${prefixo}-detalhes.png`), 3, vistas.map(([n]) => n));
  },
  // ida e volta: fotos em momentos marcados e um vídeo do caminho todo
  async travessia() {
    await contexto.close();
    contexto = await navegador.newContext({ viewport: { width: LARGURA, height: ALTURA }, recordVideo: { dir: saida, size: { width: LARGURA, height: ALTURA } } });
    pagina = await contexto.newPage();
    escutar(pagina);
    await abrir('', 1500);
    await pagina.waitForFunction(() => window.__sala.observatorio.obs, null, { timeout: 120000 }).catch(() => {});
    await pagina.evaluate(() => window.__sala.observatorio.preparar());
    const inicio = Date.now();
    await pagina.mouse.move(LARGURA * 0.93, ALTURA * 0.5);
    await pagina.waitForTimeout(700);
    await foto('travessia-1-porta');
    // o vão da passagem (o centro da caixa fica atrás do batente; aqui o hover já mostrou o nome)
    await pagina.mouse.click(LARGURA * 0.93, ALTURA * 0.5);
    const marcas = [[700, '2-virando'], [1700, '3-corredor'], [2300, '4-veu'], [3300, '5-saindo'], [5200, '6-chegou']];
    let t0 = Date.now();
    for (const [ms, nome] of marcas) {
      await pagina.waitForTimeout(Math.max(0, ms - (Date.now() - t0)));
      await foto(`travessia-${nome}`);
    }
    await pagina.waitForFunction(() => window.__sala.observatorio.estado === 'observatorio');
    await pagina.waitForTimeout(800);
    // gira um pouco antes de voltar (a volta contorna a constelação)
    await pagina.mouse.move(LARGURA * 0.3, ALTURA * 0.5);
    await pagina.mouse.down();
    for (let i = 0; i < 20; i++) {
      await pagina.mouse.move(LARGURA * 0.3 + i * 12, ALTURA * 0.5 - i * 2);
      await pagina.waitForTimeout(16);
    }
    await pagina.mouse.up();
    await pagina.waitForTimeout(1200);
    await foto('travessia-7-girou');
    await pagina.keyboard.press('Escape');
    t0 = Date.now();
    for (const [ms, nome] of [[900, '8-voltando'], [2300, '9-veu'], [3400, '10-biblioteca'], [5600, '11-de-volta']]) {
      await pagina.waitForTimeout(Math.max(0, ms - (Date.now() - t0)));
      await foto(`travessia-${nome}`);
    }
    await pagina.waitForFunction(() => window.__sala.observatorio.estado === 'biblioteca');
    await pagina.waitForTimeout(600);
    console.log(`travessia: ida e volta em ${((Date.now() - inicio) / 1000).toFixed(1)} s`);
    const video = await pagina.video().path();
    await contexto.close();
    const webm = join(saida, `${prefixo}-travessia.webm`);
    if (existsSync(webm)) unlinkSync(webm);
    renameSync(video, webm);
    const ffmpeg = process.env.FFMPEG || 'ffmpeg';
    const mp4 = spawnSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', webm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22', '-movflags', '+faststart', join(saida, `${prefixo}-travessia.mp4`)]);
    if (mp4.status === 0) {
      // gif leve, como os da biblioteca: 10 quadros/s, 560 px, paleta de 128 cores
      spawnSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', webm, '-vf', 'fps=10,scale=560:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle', join(saida, `${prefixo}-travessia.gif`)]);
      unlinkSync(webm);
    } else console.log('ffmpeg não encontrado: ficou o .webm');
    contexto = await navegador.newContext({ viewport: { width: LARGURA, height: ALTURA } });
    pagina = await contexto.newPage();
    escutar(pagina);
  },
  // FPS sem o limite do vsync não é possível no Chromium com Playwright; medimos o tempo
  // de GPU+CPU por quadro com o laço normal em 1920x1080 (pixel ratio 1), parado e girando.
  async fps() {
    await pagina.setViewportSize({ width: 1920, height: 1080 });
    await abrir('observatorio', 2500);
    const medir = (girar) =>
      pagina.evaluate(async (girar) => {
        const c = window.__sala.observatorio.obs.cam;
        const tempos = [];
        let ultimo = performance.now();
        await new Promise((ok) => {
          let n = 0;
          const passo = (agora) => {
            tempos.push(agora - ultimo);
            ultimo = agora;
            if (girar) c.definirOrbita({ dTheta: n * 0.6, dPhi: Math.sin(n / 30) * 8 });
            if (++n < 240) requestAnimationFrame(passo);
            else ok();
          };
          requestAnimationFrame(passo);
        });
        tempos.sort((a, b) => a - b);
        const med = tempos[Math.floor(tempos.length / 2)];
        const p95 = tempos[Math.floor(tempos.length * 0.95)];
        return { fps: 1000 / med, med, p95, draws: window.__sala.renderer.info.render.calls, tris: window.__sala.renderer.info.render.triangles };
      }, girar);
    for (const [nome, g] of [['parado', false], ['girando', true]]) {
      const r = await medir(g);
      console.log(`fps (${nome}, 1920x1080): ${r.fps.toFixed(1)} (mediana ${r.med.toFixed(1)} ms, p95 ${r.p95.toFixed(1)} ms), ${r.draws} draw calls, ${(r.tris / 1000).toFixed(0)}k triângulos`);
    }
    await pagina.setViewportSize({ width: LARGURA, height: ALTURA });
  },
};

const ordem = cenasPedidas || ['comparacao', 'orbita', 'detalhes', 'travessia', 'fps'];
for (const nome of ordem) {
  if (!cenas[nome]) {
    console.log(`cena desconhecida: ${nome}`);
    continue;
  }
  const t = Date.now();
  await cenas[nome]();
  console.log(`${nome}: ${((Date.now() - t) / 1000).toFixed(1)} s`);
}
if (erros.length) {
  console.log(`\n${erros.length} avisos/erros no console:`);
  for (const e of [...new Set(erros)].slice(0, 30)) console.log('  ' + e);
}
await navegador.close();
await servidor.close();
