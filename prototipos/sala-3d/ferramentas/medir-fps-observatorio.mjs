// Mede o FPS do Observatório SEM o limite do vsync (o navegador desenha o mais rápido que
// puder), para comparar versões e níveis de qualidade: com o limite, tudo que cabe em 16 ms
// marca 60 e não se vê a folga.
// Uso: node ferramentas/medir-fps-observatorio.mjs [--rotulo antes] [--query "qualidade=media"]
//      [--cenas 500,500-girando] [--dpr 1,2] [--tamanho 1600x900]
// Cenas (1920x1080, ou --tamanho; o pixel ratio vem de --dpr, padrão 1 e 2):
//   era2          a vista inicial com a 2ª era do exemplo (102 estrelas, 124 fios)
//   500           500 estrelas assentadas, paradas
//   500-girando   500 estrelas, a câmera girando sem parar
//   500-escolhida 500 estrelas, uma escolhida (a câmera perto dela, raios ciano)
//   787           a 3ª era (787 estrelas, 928 fios), assentada
//   biblioteca    a vista inicial da biblioteca (não entra sem --cenas: compara com o app)
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opcao = (nome, padrao) => {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 ? args[i + 1] : padrao;
};
const rotulo = opcao('rotulo', '');
const extra = opcao('query', '');
const dprs = opcao('dpr', '1,2').split(',').map(Number);
const pedidas = opcao('cenas', null)?.split(',');
const [largura, altura] = opcao('tamanho', '1920x1080').split('x').map(Number);

const servidor = await createServer({ root: raiz, server: { port: 5196, strictPort: false }, logLevel: 'error' });
await servidor.listen();
const url = servidor.resolvedUrls.local[0];
const navegador = await chromium.launch({
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
});

const cenas = [
  ['era2', 'pendentes=depois&era=2', {}],
  ['500', 'estrelas=500', {}],
  ['500-girando', 'estrelas=500', { girar: true }],
  ['500-escolhida', 'estrelas=500', { escolher: true }],
  ['787', 'pendentes=depois&era=3', {}],
  ['biblioteca', '', { biblioteca: true }],
].filter(([n, , o]) => (pedidas ? pedidas.includes(n) : !o.biblioteca));

try {
  if (rotulo) console.log(`== ${rotulo}${extra ? ` (${extra})` : ''}`);
  for (const dpr of dprs) {
    for (const [nome, query, { girar, escolher, biblioteca }] of cenas) {
      const p = await navegador.newPage({ viewport: { width: largura, height: altura }, deviceScaleFactor: dpr });
      const erros = [];
      p.on('pageerror', (e) => erros.push(e.message));
      await p.goto(`${url}?${biblioteca ? '' : 'observatorio&'}gpu&${[query, extra].filter(Boolean).join('&')}`);
      await p.waitForFunction((b) => window.__sala?.pronta && (b || window.__sala.observatorio.obs?.constelacao), biblioteca, { timeout: 120000 });
      // a física para depois de assentar: mede-se a constelação parada (o pior caso, organizando,
      // tem um teto de tempo por quadro)
      if (!biblioteca) await p.evaluate(() => window.__sala.observatorio.obs.constelacao.assentarJa());
      if (escolher) {
        await p.evaluate(() => {
          const c = window.__sala.observatorio.obs.constelacao;
          const g = new Array(c.n).fill(0);
          for (const a of c.arestas) { g[c.indiceDe(a.a)]++; g[c.indiceDe(a.b)]++; }
          window.__sala.observatorio.obs.teia.escolher(g.indexOf(Math.max(...g)));
        });
      }
      if (girar) {
        await p.evaluate(() => {
          const c = window.__sala.observatorio.obs.cam;
          let n = 0;
          const passo = () => {
            c.definirOrbita({ dTheta: n * 0.4, dPhi: Math.sin(n / 40) * 8 });
            n++;
            requestAnimationFrame(passo);
          };
          requestAnimationFrame(passo);
        });
      }
      await p.waitForTimeout(2500); // voo da câmera, compilação, aquecimento
      const amostras = [];
      for (let k = 0; k < 8; k++) {
        await p.waitForTimeout(500);
        amostras.push(await p.evaluate(() => window.__sala.fps));
      }
      const media = amostras.reduce((a, b) => a + b, 0) / amostras.length;
      const info = await p.evaluate(() => ({ n: window.__sala.observatorio.obs?.constelacao?.n ?? 0, chamadas: window.__sala.renderer.info.render.calls, gpu: window.__sala.gpu }));
      const passes = Object.entries(info.gpu?.passes ?? {})
        .filter(([n]) => biblioteca || n.startsWith('obs'))
        .map(([n, ms]) => `${n.replace('obs: ', '')} ${ms.toFixed(2)}`)
        .join(' · ');
      console.log(
        `${`${nome} @${dpr}x`.padEnd(20)} GPU ${(info.gpu?.total ?? NaN).toFixed(2).padStart(5)} ms  ·  ${media.toFixed(0).padStart(4)} FPS (${(1000 / media).toFixed(2).padStart(5)} ms)` +
          `  · ${info.n} estrelas, ${info.chamadas} draw calls${erros.length ? `  ERROS: ${erros.join(' | ')}` : ''}\n${''.padEnd(22)}${passes}`
      );
      await p.close();
    }
  }
} finally {
  await navegador.close();
  await servidor.close();
}
