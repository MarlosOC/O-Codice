// Mede o FPS SEM o limite do vsync (o navegador desenha o mais rápido que puder), para
// comparar versões: com o limite, tudo que cabe em 16 ms marca 60 e não se vê diferença.
// Uso: node ferramentas/medir-fps.mjs [--rotulo antes]
// Cenas: vista inicial em 1920x1080 com pixel ratio 1 e 2, estante cheia (252 volumes) e a
// estante de perto, onde os livros ocupam a tela inteira.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const i = args.indexOf('--rotulo');
const rotulo = i >= 0 ? args[i + 1] : '';

const servidor = await createServer({ root: raiz, server: { port: 5197, strictPort: false }, logLevel: 'error' });
await servidor.listen();
const url = servidor.resolvedUrls.local[0];
const navegador = await chromium.launch({
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
});

const PERTO = 'cam=0.35,1.45,-1.55&alvo=0.35,1.4,-3';
const cenas = [
  ['inicial 1080p @1x', 1, ''],
  ['inicial 1080p @2x', 2, ''],
  ['estante cheia @2x', 2, '&estresse'],
  ['estante de perto @2x', 2, `&${PERTO}`],
  ['cheia de perto @2x', 2, `&estresse&${PERTO}`],
];

try {
  if (rotulo) console.log(`== ${rotulo}`);
  for (const [nome, dpr, extra] of cenas) {
    const p = await navegador.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: dpr });
    await p.goto(`${url}?depurar${extra}`);
    await p.waitForFunction(() => window.__sala?.pronta, null, { timeout: 60000 });
    const amostras = [];
    for (let k = 0; k < 10; k++) {
      await p.waitForTimeout(500);
      amostras.push(await p.evaluate(() => window.__sala.fps));
    }
    const uteis = amostras.slice(3);
    const media = uteis.reduce((a, b) => a + b, 0) / uteis.length;
    const info = await p.evaluate(() => ({
      chamadas: window.__sala.renderer.info.render.calls,
      volumes: window.__sala.arrumacao.livros.length,
    }));
    console.log(`${nome.padEnd(24)} ${media.toFixed(0).padStart(4)} FPS (${(1000 / media).toFixed(2)} ms)  mín ${Math.min(...uteis).toFixed(0)}  · ${info.volumes} volumes`);
    await p.close();
  }
} finally {
  await navegador.close();
  await servidor.close();
}
