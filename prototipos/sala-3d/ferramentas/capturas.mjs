// Gera capturas do protótipo com Playwright e compara com a arte oficial.
// Uso: npm run capturas [-- --prefixo fase1] [-- --cenas inicial,sobreposicao]
// Saída em capturas/.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync, renameSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const saida = join(raiz, 'capturas');
mkdirSync(saida, { recursive: true });

const args = process.argv.slice(2);
const opcao = (nome, padrao) => {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 ? args[i + 1] : padrao;
};
const prefixo = opcao('prefixo', 'fase1');
const cenasPedidas = opcao('cenas', null)?.split(',');

// mesmo formato da arte oficial (2752 x 1536), em metade da resolução
const LARGURA = 1376;
const ALTURA = 768;

const servidor = await createServer({ root: raiz, server: { port: 5199, strictPort: false }, logLevel: 'error' });
await servidor.listen();
const url = servidor.resolvedUrls.local[0];

const navegador = await chromium.launch({
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
});
const pagina = await navegador.newPage({ viewport: { width: LARGURA, height: ALTURA } });
const erros = [];
pagina.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') erros.push(`[${m.type()}] ${m.text()}`);
});
pagina.on('pageerror', (e) => erros.push(`[pageerror] ${e.message}`));

async function abrir(query) {
  await pagina.goto(`${url}?${query}`);
  await pagina.waitForFunction(() => window.__sala?.pronta, null, { timeout: 60000 });
  await pagina.waitForTimeout(1500);
}

const cenas = {
  async inicial() {
    await abrir('t=3');
    await pagina.screenshot({ path: join(saida, `${prefixo}-inicial.png`) });
  },
  // geometria com luz forte (só para conferência; não entra no resumo)
  async claro() {
    await abrir('t=3&claro');
    await pagina.screenshot({ path: join(saida, `${prefixo}-geometria.png`) });
  },
  async paralaxe() {
    for (const [nome, x, y] of [['esquerda', -1, 0], ['direita', 1, 0]]) {
      await abrir('t=3');
      await pagina.evaluate(([x, y]) => window.__sala.definirMouse(x, y), [x, y]);
      await pagina.waitForTimeout(400);
      await pagina.screenshot({ path: join(saida, `${prefixo}-paralaxe-${nome}.png`) });
    }
  },
  async sobreposicao() {
    await abrir('t=3&referencia=0.5');
    await pagina.screenshot({ path: join(saida, `${prefixo}-sobreposicao.png`) });
  },
  // Zoom: 6 cliques de roda sobre a estante, depois volta. Mede o deslocamento da câmera
  // quadro a quadro (deve variar suavemente, sem saltos) e captura o ponto mais próximo.
  async zoom() {
    await abrir('');
    await pagina.mouse.move(LARGURA * 0.62, ALTURA * 0.45);
    await pagina.evaluate(() => {
      window.__trilha = [];
      const reg = () => {
        const p = window.__sala.camera.position;
        window.__trilha.push([p.x, p.y, p.z]);
        if (window.__trilha.length < 400) requestAnimationFrame(reg);
      };
      requestAnimationFrame(reg);
    });
    for (let i = 0; i < 6; i++) {
      await pagina.mouse.wheel(0, -100);
      await pagina.waitForTimeout(90);
    }
    await pagina.waitForTimeout(1800);
    await pagina.screenshot({ path: join(saida, `${prefixo}-zoom.png`) });
    for (let i = 0; i < 12; i++) {
      await pagina.mouse.wheel(0, 100);
      await pagina.waitForTimeout(60);
    }
    await pagina.waitForTimeout(2500);
    const trilha = await pagina.evaluate(() => window.__trilha);
    const passos = trilha.slice(1).map((p, i) => Math.hypot(p[0] - trilha[i][0], p[1] - trilha[i][1], p[2] - trilha[i][2]));
    const maior = Math.max(...passos);
    // salto = um quadro que anda muito mais que os vizinhos
    let saltos = 0;
    for (let i = 1; i < passos.length - 1; i++) {
      const viz = Math.max(passos[i - 1], passos[i + 1], 1e-4);
      if (passos[i] > 2.5 * viz && passos[i] > 0.01) saltos++;
    }
    const resto = await pagina.evaluate(() => window.__sala.nivelZoom * 3.2);
    console.log(`zoom: ${trilha.length} quadros, maior passo ${(maior * 100).toFixed(1)} cm/quadro, ` +
      `saltos ${saltos}, distância que restou da vista inicial: ${(resto * 100).toFixed(1)} cm`);
  },
  // De perto: a metade da era 1 (dados reais) e a da era 3 (transbordo: 3 volumes de
  // Personagens, 2 de Locais), para conferir lombadas e legibilidade.
  async estante() {
    const vistas = [
      ['era1', 'cam=-1.0,2.38,-1.15&alvo=-1.0,2.38,-3&fov=40'],
      ['era2', 'cam=1.0,2.38,-1.15&alvo=1.0,2.38,-3&fov=40'],
      ['era3', 'cam=-1.0,1.98,-1.15&alvo=-1.0,1.98,-3&fov=40'],
      ['lombadas', 'cam=-1.45,2.4,-2.15&alvo=-1.45,2.4,-3&fov=35'],
    ];
    for (const [nome, q] of vistas) {
      await abrir(`t=3&${q}`);
      await pagina.screenshot({ path: join(saida, `${prefixo}-estante-${nome}.png`) });
    }
  },
  // ---------------------------------------------------------------- livros de perto
  // Close-ups em resolução dobrada, com a câmera posta pelas posições da arrumação: os sete
  // tipos lado a lado (era 2), uma lombada, a capa do último livro da fileira (vista de lado)
  // e o alto das páginas. "-claro" = a mesma vista com a luz de inspeção (?claro).
  async livros() {
    await abrir('t=3');
    const era = await pagina.evaluate(() =>
      window.__sala.arrumacao.livros
        .filter((l) => l.volume.era === 2)
        .map((l) => ({ x: l.x, y: l.y, z: l.z, tema: l.tema.chave, alt: l.tema.altura, prof: l.tema.profundidade, esp: l.tema.espessura }))
    );
    const f = (n) => n.toFixed(3);
    const x0 = Math.min(...era.map((l) => l.x - l.esp / 2)), x1 = Math.max(...era.map((l) => l.x + l.esp / 2));
    const piso = era[0].y - era[0].alt / 2;
    const zf = Math.max(...era.map((l) => l.z + l.prof / 2));
    const cx = (x0 + x1) / 2, cy = piso + 0.15;
    const pers = era.find((l) => l.tema === 'personagem') || era[0];
    const ult = era[era.length - 1];
    const vistas = [
      ['conjunto', `cam=${f(cx)},${f(cy)},${f(zf + 0.62)}&alvo=${f(cx)},${f(cy)},${f(zf - 1)}&fov=36`],
      ['conjunto-claro', `cam=${f(cx)},${f(cy)},${f(zf + 0.62)}&alvo=${f(cx)},${f(cy)},${f(zf - 1)}&fov=36&claro`],
      ['lombada', `cam=${f(pers.x)},${f(pers.y + 0.01)},${f(zf + 0.2)}&alvo=${f(pers.x)},${f(pers.y)},${f(zf - 1)}&fov=40`],
      ['capa', `cam=${f(ult.x + 0.34)},${f(ult.y + 0.03)},${f(ult.z + 0.2)}&alvo=${f(ult.x + ult.esp / 2)},${f(ult.y)},${f(ult.z)}&fov=40`],
      ['capa-claro', `cam=${f(ult.x + 0.34)},${f(ult.y + 0.03)},${f(ult.z + 0.2)}&alvo=${f(ult.x + ult.esp / 2)},${f(ult.y)},${f(ult.z)}&fov=40&claro`],
      ['de-cima', `cam=${f(cx)},${f(piso + 0.62)},${f(zf + 0.32)}&alvo=${f(cx)},${f(piso + 0.2)},${f(zf - 0.12)}&fov=40`],
    ];
    const grande = await navegador.newPage({ viewport: { width: LARGURA, height: ALTURA }, deviceScaleFactor: 2 });
    grande.on('pageerror', (e) => erros.push(`[pageerror] ${e.message}`));
    for (const [nome, q] of vistas) {
      await grande.goto(`${url}?t=3&${q}`);
      await grande.waitForFunction(() => window.__sala?.pronta, null, { timeout: 60000 });
      await grande.waitForTimeout(1200);
      await grande.screenshot({ path: join(saida, `${prefixo}-livros-${nome}.png`) });
    }
    await grande.close();
  },
  // ---------------------------------------------------------------- Fase 3: interações
  async interacoes() {
    const tela = (nome, dy = 0) =>
      pagina.evaluate(([n, d]) => {
        const p = window.__sala.pontoDe(n);
        p[1] += d;
        return window.__sala.naTela(p);
      }, [nome, dy]);
    const foto = (nome) => pagina.screenshot({ path: join(saida, `${prefixo}-${nome}.png`) });
    const quadros = (n = 20) => pagina.waitForTimeout(n * 17);

    await abrir('arrumacao=padrao');
    // passar o mouse: livro, mesa, passagem
    for (const [nome, alvo, dy] of [['hover-livro', '1-personagem-1', 0], ['hover-mesa', 'mapa', 0], ['hover-teia', 'passagem', 0], ['hover-bau', 'bau', 0.3]]) {
      const [x, y] = await tela(alvo, dy);
      await pagina.mouse.move(x, y);
      await quadros(30);
      await foto(nome);
    }
    // Espaço: destaca todos
    await pagina.mouse.move(5, 5);
    await pagina.keyboard.down(' ');
    await quadros(30);
    await foto('destacar-todos');
    await pagina.keyboard.up(' ');
    // clique num livro: ele vai até a mesa e abre (a leitura tem a própria cena, abaixo)
    {
      const [x, y] = await tela('3-personagem-1');
      await pagina.mouse.click(x, y);
      await pagina.waitForFunction(() => window.__sala.interacoes.leitura.fase === 'lendo', null, { timeout: 30000 });
      await quadros(25);
      await foto('leitura');
      await pagina.keyboard.press('Escape');
      await pagina.waitForFunction(() => !window.__sala.interacoes.leitura.ativa, null, { timeout: 30000 });
      await pagina.waitForTimeout(1600);
    }
    // clique na passagem: painel da Teia
    {
      const [x, y] = await tela('passagem');
      await pagina.mouse.click(x, y);
      await quadros(25);
      await foto('painel-teia');
      await pagina.keyboard.press('Escape');
    }
    // castiçal: segurar só o ergue; subir o cursor e usar o zoom o leva até os livros
    {
      const posVela = () => pagina.evaluate(() => window.__sala.mesa.castical.position.toArray().map((v) => +v.toFixed(3)));
      const inicio = await posVela();
      const [x, y] = await tela('castical', -0.06);
      await pagina.mouse.move(x, y);
      await pagina.mouse.down();
      await quadros(40);
      const erguida = await posVela();
      await foto('vela-erguida');
      // sobe o cursor (o castiçal vai junto, à mesma distância) e aproxima com a roda
      const [ex, ey] = await tela('2-personagem-1');
      for (let i = 1; i <= 20; i++) {
        await pagina.mouse.move(x + ((ex - x) * i) / 20, y + ((ey - y) * i) / 20);
        await pagina.waitForTimeout(25);
      }
      for (let i = 0; i < 8; i++) {
        await pagina.mouse.wheel(0, -100);
        await pagina.waitForTimeout(60);
      }
      await quadros(60);
      const levada = await posVela();
      await foto('vela-na-mao');
      await pagina.mouse.up();
      await pagina.waitForTimeout(1800);
      await pagina.keyboard.press('Escape'); // câmera de volta à vista inicial
      await pagina.waitForTimeout(1200);
      await foto('vela-de-volta');
      console.log(`castiçal: no lugar ${inicio} · erguido ${erguida} · levado ${levada} · de volta ${await posVela()}`);
    }
    // laços pendentes: o ciano crepita (o primeiro raio vem ~0,4 s depois de ligar)
    {
      await pagina.mouse.move(5, 5);
      await pagina.keyboard.press('l');
      let melhor = -1;
      for (let i = 0; i < 12; i++) {
        await pagina.waitForTimeout(40);
        const v = await pagina.evaluate(() => window.__sala.luzes.ciano.intensity);
        if (v > melhor) {
          melhor = v;
          await foto('lacos-pendentes');
        }
      }
      console.log(`laços pendentes: intensidade ciano no clarão = ${melhor.toFixed(1)} (normal ≈ ${(2.6).toFixed(1)})`);
      await pagina.keyboard.press('l');
    }
    // busca com erro de digitação, escolha, foco no livro e volta com Esc
    {
      await pagina.keyboard.press('Control+k');
      await quadros(10);
      await pagina.keyboard.type('pedarvali', { delay: 40 }); // Pedravale, com dois erros
      await quadros(10);
      await foto('busca');
      await pagina.keyboard.press('Enter');
      await pagina.waitForTimeout(2000);
      await foto('busca-foco');
      await pagina.keyboard.press('Escape');
      await pagina.waitForTimeout(2000);
      await foto('busca-volta');
    }
    // arrastar o grupo de Eventos da era 3 para o começo da prateleira
    {
      const [x, y] = await tela('3-evento-1');
      const [lx] = await tela('3-lore-1');
      await pagina.mouse.move(x, y);
      await pagina.mouse.down();
      for (let i = 1; i <= 15; i++) {
        await pagina.mouse.move(x + ((lx - 40 - x) * i) / 15, y);
        await pagina.waitForTimeout(25);
      }
      await quadros(20);
      await foto('arrastar');
      await pagina.mouse.up();
      await quadros(50);
      const ordem = await pagina.evaluate(() => window.__sala.arrumacao.livros.filter((l) => l.volume.era === 3).map((l) => l.volume.tema));
      console.log('era 3 depois de arrastar Eventos:', [...new Set(ordem)].join(', '));
      await foto('arrastado');
    }
    await abrir('arrumacao=padrao'); // não deixa a arrumação de teste salva
  },
  // ---------------------------------------------------------------- Fase 4: materiais
  // De perto: parede da janela, estante, mesa e chão; e a mesma vista com as texturas
  // procedurais antigas (?procedural), lado a lado com as CC0.
  async materiais() {
    const vistas = [
      ['parede', 'cam=-0.9,1.55,-0.4&alvo=-2.2,1.5,-1.6&fov=50'],
      ['estante', 'cam=0.35,1.25,-1.55&alvo=-0.1,1.05,-3&fov=50'],
      ['mesa', 'cam=-0.55,1.45,0.75&alvo=-1.5,0.7,-0.45&fov=50'],
      ['chao', 'cam=0.9,1.1,-0.2&alvo=0.6,0,-1.9&fov=55'],
    ];
    for (const [nome, q] of vistas) {
      await abrir(`t=3&${q}`);
      await pagina.screenshot({ path: join(saida, `${prefixo}-material-${nome}.png`) });
    }
    await abrir('t=3&procedural');
    await pagina.screenshot({ path: join(saida, `${prefixo}-procedural.png`) });
    const antes = readFileSync(join(saida, `${prefixo}-procedural.png`)).toString('base64');
    await abrir('t=3');
    const depois = (await pagina.screenshot()).toString('base64');
    const comp = await navegador.newPage({ viewport: { width: LARGURA * 2 + 12, height: ALTURA + 40 } });
    await comp.setContent(`
      <body style="margin:0;background:#111;color:#ddd;font:14px sans-serif;display:flex;gap:12px">
        <figure style="margin:0"><img src="data:image/png;base64,${antes}" width="${LARGURA}" height="${ALTURA}"><figcaption style="padding:8px">Antes: texturas procedurais (Fases 1–3)</figcaption></figure>
        <figure style="margin:0"><img src="data:image/png;base64,${depois}" width="${LARGURA}" height="${ALTURA}"><figcaption style="padding:8px">Depois: texturas CC0 (Poly Haven)</figcaption></figure>
      </body>`);
    await comp.screenshot({ path: join(saida, `${prefixo}-antes-depois.png`) });
    await comp.close();
  },
  // Pontos de troca: um modelo glTF no lugar do baú e imagens no tapete e no mapa
  // (arquivos de teste gerados por ferramentas/gerar-arquivos-de-troca.mjs).
  async trocas() {
    const q = 'modelo=bau:/tests/modelos/caixa-teste.gltf&imagem=tapete:/tests/imagens/tapete-teste.svg&imagem=mapa:/tests/imagens/mapa-teste.svg';
    await abrir(`t=3&claro&${q}`);
    const trocadas = await pagina.evaluate(() => window.__sala.modelosTrocados);
    console.log('modelos trocados:', trocadas.join(', ') || '(nenhum)');
    await pagina.screenshot({ path: join(saida, `${prefixo}-trocas.png`) });
    // o baú trocado continua interativo: brilho e nome ao passar o mouse
    await abrir(`t=3&${q}`);
    const [x, y] = await pagina.evaluate(() => {
      const p = window.__sala.pontoDe('bau');
      p[1] += 0.3;
      return window.__sala.naTela(p);
    });
    await pagina.mouse.move(x, y);
    await pagina.waitForTimeout(600);
    const rotulo = await pagina.evaluate(() => [...document.querySelectorAll('.rotulo')].map((r) => r.textContent).join(' | '));
    console.log('rótulo sobre o modelo do baú:', rotulo || '(nenhum)');
    await pagina.screenshot({ path: join(saida, `${prefixo}-trocas-hover.png`) });
  },
  async comparacao() {
    // lado a lado: arte oficial | protótipo
    const ref = readFileSync(join(raiz, 'referencias', 'sala-v1.1.jpg')).toString('base64');
    const nossa = readFileSync(join(saida, `${prefixo}-inicial.png`)).toString('base64');
    const comp = await navegador.newPage({ viewport: { width: LARGURA * 2 + 12, height: ALTURA + 40 } });
    await comp.setContent(`
      <body style="margin:0;background:#111;color:#ddd;font:14px sans-serif;display:flex;gap:12px">
        <figure style="margin:0"><img src="data:image/jpeg;base64,${ref}" width="${LARGURA}" height="${ALTURA}"><figcaption style="padding:8px">Arte oficial (sala-v1.1)</figcaption></figure>
        <figure style="margin:0"><img src="data:image/png;base64,${nossa}" width="${LARGURA}" height="${ALTURA}"><figcaption style="padding:8px">Protótipo three.js</figcaption></figure>
      </body>`);
    await comp.screenshot({ path: join(saida, `${prefixo}-comparacao.png`) });
    await comp.close();
  },
  // ---------------------------------------------------------------- livros, fase 2: leitura
  // Fotos de cada momento (sair da estante, viagem, abrir folheando, ler, virar, voltar) e um
  // vídeo do caminho todo (capturas/<prefixo>-leitura.mp4 e .gif com ffmpeg, no PATH ou em
  // FFMPEG=caminho; sem ele, fica o .webm do Playwright).
  async leitura() {
    const fase = () => pagina.evaluate(() => window.__sala.interacoes.leitura.fase);
    const esperarFase = (f) => pagina.waitForFunction((f) => window.__sala.interacoes.leitura.fase === f, f, { timeout: 30000 });
    const foto = (nome) => pagina.screenshot({ path: join(saida, `${prefixo}-leitura-${nome}.png`) });
    const clicarLivro = async (p, id) => {
      const [x, y] = await p.evaluate((id) => window.__sala.naTela(window.__sala.pontoDe(id)), id);
      await p.mouse.click(x, y);
    };
    const botao = (p, texto) => p.locator('.leitura-barra button', { hasText: texto }).click();
    const id = '3-personagem-1'; // ~40 páginas: abre folheando em maços

    // fotos (com a câmera parada a cada momento: o relógio da cena segue normalmente)
    await abrir('arrumacao=padrao');
    await clicarLivro(pagina, id);
    await pagina.waitForTimeout(250);
    await foto('1-saindo');
    await esperarFase('levando');
    await pagina.waitForTimeout(800);
    await foto('2-levando');
    await esperarFase('abrindo');
    await pagina.waitForTimeout(500);
    await foto('3-abrindo');
    await pagina.waitForTimeout(700);
    await foto('4-folheando');
    await esperarFase('lendo');
    await pagina.waitForTimeout(600);
    await foto('5-lendo');
    // virar: foto no meio da folha (o clique volta antes de a folha assentar)
    await pagina.evaluate(() => window.__sala.interacoes.leitura.primeira());
    await esperarFase('lendo');
    await pagina.waitForTimeout(400);
    await foto('6-primeira');
    await botao(pagina, 'Próxima');
    await pagina.waitForTimeout(260);
    await foto('7-virando');
    await esperarFase('lendo');
    await pagina.waitForTimeout(400);
    await foto('8-segunda');
    await pagina.keyboard.press('Escape');
    await pagina.waitForTimeout(500);
    await foto('9-fechando');
    await esperarFase('voltando');
    await pagina.waitForTimeout(700);
    await foto('10-voltando');
    await pagina.waitForFunction(() => !window.__sala.interacoes.leitura.ativa, null, { timeout: 30000 });
    await pagina.waitForTimeout(1800);
    await foto('11-de-volta');
    console.log('leitura: fase final', await fase());

    // vídeo: o caminho todo, sem fotos no meio (cada foto trava alguns quadros)
    const ctx = await navegador.newContext({ viewport: { width: LARGURA, height: ALTURA }, recordVideo: { dir: saida, size: { width: LARGURA, height: ALTURA } } });
    const v = await ctx.newPage();
    v.on('pageerror', (e) => erros.push(`[pageerror] ${e.message}`));
    await v.goto(`${url}?arrumacao=padrao`);
    await v.waitForFunction(() => window.__sala?.pronta, null, { timeout: 60000 });
    await v.waitForTimeout(1500);
    const marca = Date.now();
    const [x, y] = await v.evaluate((id) => window.__sala.naTela(window.__sala.pontoDe(id)), id);
    await v.mouse.move(x, y, { steps: 12 });
    await v.waitForTimeout(500);
    await v.mouse.click(x, y);
    const lendo = () => v.waitForFunction(() => window.__sala.interacoes.leitura.fase === 'lendo', null, { timeout: 30000 });
    await lendo();
    await v.waitForTimeout(1200);
    for (const b of ['Anterior', 'Anterior', 'Próxima']) {
      await botao(v, b);
      await lendo();
      await v.waitForTimeout(700);
    }
    await v.keyboard.press('Home');
    await lendo();
    await v.waitForTimeout(900);
    await botao(v, 'Próxima');
    await lendo();
    await v.waitForTimeout(900);
    await botao(v, 'Sair');
    await v.waitForFunction(() => !window.__sala.interacoes.leitura.ativa, null, { timeout: 30000 });
    await v.waitForTimeout(2200);
    const duracao = (Date.now() - marca) / 1000; // do clique ao fim da gravação
    const video = v.video();
    await ctx.close();
    const webm = join(saida, `${prefixo}-leitura.webm`);
    renameSync(await video.path(), webm);
    console.log(`leitura: vídeo ${webm} (${duracao.toFixed(1)} s desde o clique)`);
    const ffmpeg = process.env.FFMPEG || 'ffmpeg';
    const rodar = (a) => spawnSync(ffmpeg, a, { stdio: 'ignore' }).status === 0;
    // o começo da gravação é o carregamento da página: corta até 1,5 s antes do clique
    const corte = ['-sseof', `-${(duracao + 1.5).toFixed(2)}`, '-i', webm];
    if (rodar(['-y', ...corte, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22', '-movflags', '+faststart', webm.replace('.webm', '.mp4')])) {
      // gif leve (~8 MB): 10 quadros/s, 560 px, paleta de 128 cores
      rodar(['-y', ...corte, '-vf', 'fps=10,scale=560:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle', webm.replace('.webm', '.gif')]);
      unlinkSync(webm); // o .mp4 o substitui
      console.log('leitura: .mp4 e .gif gerados');
    } else console.log('leitura: sem ffmpeg (defina FFMPEG=caminho), só o .webm');
  },
  // ---------------------------------------------------------------- livros: de perto
  // "De perto": o livro de cima, a roda aproximando na direção do cursor e o arrasto.
  async perto() {
    const foto = (nome) => pagina.screenshot({ path: join(saida, `${prefixo}-perto-${nome}.png`) });
    await abrir('arrumacao=padrao');
    const [x, y] = await pagina.evaluate((id) => window.__sala.naTela(window.__sala.pontoDe(id)), '2-personagem-1');
    await pagina.mouse.click(x, y);
    await pagina.waitForFunction(() => window.__sala.interacoes.leitura.fase === 'lendo', null, { timeout: 30000 });
    await pagina.waitForTimeout(600);
    await pagina.locator('.leitura-barra button', { hasText: 'De perto' }).click();
    await pagina.waitForTimeout(1300);
    await foto('1-de-cima');
    await pagina.mouse.move(900, 400);
    for (let i = 0; i < 5; i++) {
      await pagina.mouse.wheel(0, -120);
      await pagina.waitForTimeout(60);
    }
    await pagina.waitForTimeout(1300);
    await foto('2-aproximado');
    for (let i = 0; i < 4; i++) {
      await pagina.mouse.wheel(0, -120);
      await pagina.waitForTimeout(60);
    }
    await pagina.mouse.move(700, 500);
    await pagina.mouse.down();
    await pagina.mouse.move(640, 300, { steps: 10 });
    await pagina.mouse.up();
    await pagina.waitForTimeout(1300);
    await foto('3-mais-perto-arrastado');
    await pagina.keyboard.press('Escape'); // livro inteiro
    await pagina.waitForTimeout(400);
    await pagina.keyboard.press('Escape'); // sai
    await pagina.waitForFunction(() => !window.__sala.interacoes.leitura.ativa, null, { timeout: 30000 });
  },
  // ---------------------------------------------------------------- livros, fase 3: escrita
  // Capítulo novo (assunto com autocompletar), correções com rasura, sair com alterações não
  // confirmadas, reabrir depois de recarregar (a mesma rasura) e "Restaurar exemplo". Fotos e
  // vídeo (capturas/<prefixo>-escrita.mp4 e .gif). O que se escreve fica no localStorage da
  // página: a cena o apaga no começo e no fim.
  async escrita() {
    const id = '2-personagem-1'; // 34 capítulos, 7 páginas: a 8ª, em branco, na dupla seguinte
    const foto = (nome) => pagina.screenshot({ path: join(saida, `${prefixo}-escrita-${nome}.png`) });
    const limpar = (p) => p.evaluate(() => localStorage.removeItem('codice-sala3d:escrita'));
    const lendo = (p) => p.waitForFunction(() => window.__sala.interacoes.leitura.fase === 'lendo', null, { timeout: 30000 });
    const botao = (p, texto) => p.locator('.leitura-barra button', { hasText: texto }).click();
    const abrirLivro = async (p) => {
      const [x, y] = await p.evaluate((id) => window.__sala.naTela(window.__sala.pontoDe(id)), id);
      await p.mouse.click(x, y);
      await lendo(p);
      await p.waitForTimeout(600);
    };
    // ponto da tela sobre o que se procura no livro aberto (varre a tela com o raio)
    const pontoOnde = (p, criterio) =>
      p.evaluate((criterio) => {
        const L = window.__sala.interacoes.leitura;
        const W = innerWidth, H = innerHeight;
        const ok = (h) => h && (criterio.pagina === undefined || h.p === criterio.pagina) && (criterio.abaixo === undefined || !!h.abaixo === criterio.abaixo) && (criterio.capitulo === undefined || (h.tituloCapitulo || '').startsWith(criterio.capitulo)) && (criterio.texto === undefined || (!h.titulo && !h.inicio && h.capitulo !== undefined));
        const achados = [];
        for (let sx = 8; sx < W; sx += 10) for (let sy = 8; sy < H - 90; sy += 6) {
          const h = L.paginaNoPonto((sx / W) * 2 - 1, -(sy / H) * 2 + 1);
          if (ok(h)) achados.push([sx, sy]);
        }
        if (!achados.length) return null;
        // o do meio (longe das bordas do que se procura)
        achados.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
        return achados[Math.floor(achados.length / 2)];
      }, criterio);
    const clicar = async (p, criterio) => {
      const pt = await pontoOnde(p, criterio);
      if (!pt) throw new Error(`escrita: nada na tela com ${JSON.stringify(criterio)}`);
      await p.mouse.click(pt[0], pt[1]);
      await p.waitForTimeout(250);
    };
    // a página em que começa um capítulo (pelo título) e a dupla que a mostra
    const paginaDoCapitulo = (p, nome) =>
      p.evaluate((nome) => {
        const pag = window.__sala.interacoes.leitura.paginacao;
        const i = pag.capitulos.findIndex((c) => c.titulo.startsWith(nome));
        return pag.paginas.findIndex((pg) => pg.linhas.some((l) => l.capitulo === i)) + 1;
      }, nome);
    const irParaDupla = async (p, d) => {
      for (let k = 0; k < 20; k++) {
        const atual = await p.evaluate(() => window.__sala.interacoes.leitura.dupla);
        if (atual === d) return;
        await botao(p, atual < d ? 'Próxima' : 'Anterior');
        await lendo(p);
      }
    };
    // os passos (com fotos ou, no vídeo, sem); devagar: a digitação aparece letra a letra
    async function passos(p, f, devagar) {
      const digitar = (t) => p.keyboard.type(t, { delay: devagar ? 55 : 0 });
      const pausa = (ms) => p.waitForTimeout(devagar ? ms : Math.min(ms, 450));
      await abrirLivro(p);
      // a página em branco (com a dica): a seguinte à última escrita
      const branca = (await p.evaluate(() => window.__sala.interacoes.leitura.paginacao.escritas)) + 1;
      await irParaDupla(p, Math.floor(branca / 2));
      await pausa(900);
      await f('1-pagina-branca');
      await clicar(p, { pagina: branca, abaixo: true });
      await digitar('Bre');
      await pausa(900);
      await f('2-assunto');
      await p.keyboard.press('Enter');
      await digitar('Voltou a Pedravale no fim do inverno, com uma carta selada que não quis abrir diante de ninguém.');
      await pausa(800);
      await f('3-capitulo-novo');
      await botao(p, 'Confirmar');
      await pausa(1200);
      await f('4-confirmado');
      // correção em Ornarpel Vordun: "crônicas" -> "lendas", e uma frase no fim
      const pOrn = await paginaDoCapitulo(p, 'Ornarpel');
      await irParaDupla(p, Math.floor(pOrn / 2));
      await pausa(700);
      await clicar(p, { pagina: pOrn, capitulo: 'Ornarpel', texto: true });
      await p.keyboard.press('Control+Home');
      for (let i = 0; i < 4; i++) await p.keyboard.press('Control+ArrowRight');
      await p.keyboard.press('Control+Shift+ArrowRight');
      await pausa(900);
      await f('5-selecao');
      await digitar('lendas ');
      await p.keyboard.press('End');
      await digitar(' Morreu no inverno.');
      await pausa(800);
      await f('6-correcao-por-confirmar');
      await botao(p, 'Confirmar');
      await pausa(1200);
      await f('7-rasura');
      // a palavra escrita à mão também é riscada se mudar de novo
      await clicar(p, { pagina: pOrn, capitulo: 'Ornarpel', texto: true });
      await p.keyboard.press('Control+Home');
      for (let i = 0; i < 4; i++) await p.keyboard.press('Control+ArrowRight');
      await p.keyboard.press('Control+Shift+ArrowRight');
      await digitar('canções ');
      await pausa(500);
      await botao(p, 'Confirmar');
      await pausa(1200);
      await f('8-rasura-da-correcao');
      // sair com uma alteração não confirmada: a pergunta
      await clicar(p, { pagina: pOrn, capitulo: 'Ornarpel', texto: true });
      await p.keyboard.press('End');
      await digitar(' Talvez.');
      await p.keyboard.press('Escape'); // para de escrever
      await pausa(400);
      await p.keyboard.press('Escape'); // sair
      await pausa(900);
      await f('9-pergunta');
      await p.locator('.escrita-dialogo button', { hasText: 'Descartar' }).click();
      await p.waitForFunction(() => !window.__sala.interacoes.leitura.ativa, null, { timeout: 30000 });
      await pausa(1500);
    }

    await abrir('arrumacao=padrao');
    await limpar(pagina);
    await abrir('arrumacao=padrao');
    await passos(pagina, foto, false);
    // a página corrigida em alta resolução (como na textura)
    await abrirLivro(pagina);
    const pOrn = await paginaDoCapitulo(pagina, 'Ornarpel');
    const png = await pagina.evaluate((p) => window.__sala.interacoes.leitura.imagemDaPagina(p), pOrn);
    writeFileSync(join(saida, `${prefixo}-escrita-pagina.png`), Buffer.from(png.split(',')[1], 'base64'));
    await botao(pagina, 'Sair');
    await pagina.waitForFunction(() => !window.__sala.interacoes.leitura.ativa, null, { timeout: 30000 });
    await pagina.waitForTimeout(1500);
    await foto('10-restaurar');
    // recarregar: o que foi escrito volta, com as mesmas rasuras
    await abrir('arrumacao=padrao');
    await abrirLivro(pagina);
    await foto('11-reaberto');
    const png2 = await pagina.evaluate((p) => window.__sala.interacoes.leitura.imagemDaPagina(p), pOrn);
    console.log('escrita: a página reaberta é idêntica:', png2 === png);
    await botao(pagina, 'Sair');
    await pagina.waitForFunction(() => !window.__sala.interacoes.leitura.ativa, null, { timeout: 30000 });
    // restaurar o exemplo
    await pagina.locator('.restaurar').click();
    await pagina.waitForTimeout(400);
    await foto('12-pergunta-restaurar');
    await pagina.locator('.escrita-dialogo button', { hasText: 'Restaurar' }).click();
    await pagina.waitForFunction(() => window.__sala?.pronta, null, { timeout: 60000 });
    console.log('escrita: restaurado:', (await pagina.evaluate(() => localStorage.getItem('codice-sala3d:escrita'))) === null);

    // vídeo
    const ctx = await navegador.newContext({ viewport: { width: LARGURA, height: ALTURA }, recordVideo: { dir: saida, size: { width: LARGURA, height: ALTURA } } });
    const v = await ctx.newPage();
    v.on('pageerror', (e) => erros.push(`[pageerror] ${e.message}`));
    await v.goto(`${url}?arrumacao=padrao`);
    await v.waitForFunction(() => window.__sala?.pronta, null, { timeout: 60000 });
    await v.waitForTimeout(1200);
    const marca = Date.now();
    await passos(v, async () => {}, true);
    await limpar(v);
    const duracao = (Date.now() - marca) / 1000;
    const video = v.video();
    await ctx.close();
    const webm = join(saida, `${prefixo}-escrita.webm`);
    renameSync(await video.path(), webm);
    console.log(`escrita: vídeo ${webm} (${duracao.toFixed(1)} s)`);
    const ffmpeg = process.env.FFMPEG || 'ffmpeg';
    const rodar = (a) => spawnSync(ffmpeg, a, { stdio: 'ignore' }).status === 0;
    const corte = ['-sseof', `-${(duracao + 1).toFixed(2)}`, '-i', webm];
    if (rodar(['-y', ...corte, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22', '-movflags', '+faststart', webm.replace('.webm', '.mp4')])) {
      rodar(['-y', ...corte, '-vf', 'fps=10,scale=560:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle', webm.replace('.webm', '.gif')]);
      unlinkSync(webm);
      console.log('escrita: .mp4 e .gif gerados');
    } else console.log('escrita: sem ffmpeg (defina FFMPEG=caminho), só o .webm');
    await limpar(pagina);
  },
};

const gl = async () => {
  await abrir('t=3');
  return pagina.evaluate(() => {
    const ctx = window.__sala.renderer.getContext();
    const ext = ctx.getExtension('WEBGL_debug_renderer_info');
    return ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER);
  });
};

try {
  console.log('GPU:', await gl());
  for (const [nome, fn] of Object.entries(cenas)) {
    if (cenasPedidas && !cenasPedidas.includes(nome)) continue;
    await fn();
    console.log('ok:', nome);
  }
  // Desempenho em 1920x1080, com pixel ratio 1 e 2 (o limite configurado).
  // Indicativo: o navegador sem cabeça usa a GPU real, mas sem outros programas abertos.
  if (!cenasPedidas || cenasPedidas.includes('desempenho')) {
    for (const [dpr, extra] of [[1, ''], [2, ''], [2, '&estresse']]) {
      const p = await navegador.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: dpr });
      await p.goto(`${url}?depurar${extra}`);
      await p.waitForFunction(() => window.__sala?.pronta, null, { timeout: 60000 });
      const amostras = [];
      for (let i = 0; i < 8; i++) {
        await p.waitForTimeout(600);
        amostras.push(await p.evaluate(() => window.__sala.fps));
      }
      const media = amostras.slice(2).reduce((a, b) => a + b, 0) / (amostras.length - 2);
      const nLivros = await p.evaluate(() => window.__sala.arrumacao.livros.length);
      console.log(`FPS 1920x1080 @${dpr}x${extra ? ' (estante cheia)' : ''}: ${media.toFixed(1)} (mín ${Math.min(...amostras.slice(2)).toFixed(1)}), ${nLivros} volumes`);
      if (dpr === 2 && !extra) await p.screenshot({ path: join(saida, `${prefixo}-depuracao.png`), clip: { x: 0, y: 0, width: 520, height: 60 } });
      if (extra) await p.screenshot({ path: join(saida, `${prefixo}-estante-cheia.png`) });
      await p.close();
    }
  }
} finally {
  if (erros.length) console.log('Mensagens do console:\n' + [...new Set(erros)].join('\n'));
  await navegador.close();
  await servidor.close();
}
