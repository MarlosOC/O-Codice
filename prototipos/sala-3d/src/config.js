// Configuração central da sala: medidas (metros), cores e intensidades.
// Ajustes rápidos de composição e luz devem ser feitos aqui, não nos módulos.
// Eixos: x = da parede esquerda (janela) para a direita (passagem); y = altura;
// z = da parede da estante (fundo, z negativo) para a câmera.

export const CONFIG = {
  // ---------------------------------------------------------------- render
  render: {
    pixelRatioMax: 2,
    // antisserrilhado (MSAA) da cena: amostras por pixel. O pós-processamento desenha a
    // cena numa textura própria; o "antialias" do renderer só vale para a tela final.
    msaa: 4,
    exposicao: 1.6,
    sombraMapaLuar: 2048,
    sombraMapaVela: 1024,
    sombraRaio: 4, // suavização (amostras em disco do PCF)
    fundo: 0x050403,
    neblina: { cor: 0x07080b, densidade: 0.022 },
  },

  // ---------------------------------------------------------------- qualidade
  // Três níveis para aliviar o computador durante a sessão, nas duas salas (seletor na barra de
  // baixo; guardado no navegador; ?qualidade=media escolhe sem guardar). Cada nível sobrepõe
  // estes valores: pixelRatioMax e msaa (acima), sombras (fração do tamanho dos mapas) e
  // sombraACada (refaz os mapas a cada N quadros: a sala é parada e os anéis giram devagar), volume
  // (resolução do feixe e da névoa: 0.5 = meia; passos: fração das amostras), brilho (níveis
  // do bloom do Observatório), foco (profundidade de campo: passo do espiral, menor = mais
  // amostras; null = desligada), raios (amostras dos raios da cúpula; 0 = desligados) e poeira
  // (fração dos grãos do Observatório).
  qualidade: {
    padrao: 'alta',
    niveis: {
      alta: { nome: 'Alta', pixelRatioMax: 1.5, msaa: 4, sombras: 1, sombraACada: 1, volume: { escala: 0.5, passos: 1 }, brilho: 6, foco: 0.55, raios: 48, poeira: 1 },
      media: { nome: 'Média', pixelRatioMax: 1.25, msaa: 2, sombras: 0.5, sombraACada: 2, volume: { escala: 0.5, passos: 0.6 }, brilho: 5, foco: 0.9, raios: 28, poeira: 0.6 },
      baixa: { nome: 'Baixa', pixelRatioMax: 1, msaa: 0, sombras: 0.5, sombraACada: 4, volume: { escala: 0.25, passos: 0.45 }, brilho: 4, foco: null, raios: 0, poeira: 0.35 },
    },
  },

  // ---------------------------------------------------------------- câmera
  camera: {
    // calibrada pela arte com ferramentas/calibrar-camera.mjs (a arte tem perspectiva
    // inconsistente, então o FOV foi fixado num valor plausível e o resto foi resolvido)
    fov: 50, // vertical
    perto: 0.05,
    longe: 30,
    // ajuste do usuário depois da calibração: mais à direita, olhando mais para o canto
    // entre a parede esquerda e a do fundo, e recuada para a passagem caber no quadro
    posicao: [1.05, 1.45, 2.3],
    alvo: [-1.05, 1.33, -3.0],
    // paralaxe: graus máximos de giro em torno do alvo, acompanhando o mouse
    paralaxe: { guinadaGraus: 2.0, arfagemGraus: 1.0, suavidade: 3.5 },
    // zoom pela roda do mouse, na direção do cursor
    zoom: {
      sensibilidade: 0.0016, // por unidade de deltaY (um "clique" comum da roda = 100)
      suavidade: 6, // quanto maior, mais rápido a câmera alcança a posição pedida
      distanciaMinima: 0.45, // metros até a superfície sob o cursor
      alcanceMaximo: 3.2, // metros que a câmera pode andar a partir da vista inicial
      recuoFixo: 1.0, // ao afastar, cada clique anda também este trecho (em fração da força)
    },
    // transição da câmera ao ir até um livro (busca) e ao voltar
    foco: { duracao: 1.3, distancia: 0.85, desvioX: 0.18 },
  },

  // ---------------------------------------------------------------- interações
  interacao: {
    corBrilho: 0xffc46b, // brilho de destaque (dourado quente)
    teclaDestacarTodos: ' ', // segurar Espaço destaca todos os pontos interativos
    teclaLacosPendentes: 'l', // depuração: liga/desliga "há laços pendentes"
    // livro que sai da estante (busca) e grupo arrastado
    saidaLivro: 0.13,
    levantarArrasto: 0.035,
    limiarArrastoPx: 6,
    // castiçal: clicar e segurar só o ergue do lugar; ele acompanha o cursor à mesma
    // distância da câmera, e o zoom (roda) o leva junto para perto dos livros
    vela: {
      levantar: 0.15, // metros que sobe ao ser pego
      acimaDoTampo: 0.04, // nunca desce mais que isto acima de onde estava (o tampo)
      limitesX: [-1.95, 1.95], // longe das paredes
      alturaMaxima: 2.75,
      zMinimo: -2.42, // diante da estante (frente dos livros em -2.58)
      zMaximo: 2.2,
      seguir: 12, // rapidez com que acompanha o mouse
      retorno: 0.7, // segundos para voltar ao lugar (mais, se estiver longe; até 2,2×)
    },
    // "há laços pendentes": a luz ciano crepita como um raio de tempos em tempos
    raio: { intervalo: [2.5, 6.5], forca: 6, alcanceExtra: 1.6 },
  },

  // ---------------------------------------------------------------- cômodo
  sala: {
    largura: 4.4, // x: de -2.2 a 2.2
    fundo: -3.0, // z da parede da estante
    frente: 2.6, // z da parede atrás da câmera
    altura: 3.2,
    espessuraParede: 0.7,
    // vigas correm em profundidade (ao longo de z), sobre um forro de tábuas
    vigas: { posicoesX: [-1.45, -0.35, 0.75, 1.75], largura: 0.22, altura: 0.26 },
  },

  // ---------------------------------------------------------------- janela (parede esquerda)
  janela: {
    z: -1.62, // centro da vidraça ao longo da parede esquerda
    peitoril: 1.31, // altura da base da vidraça
    largura: 0.32,
    alturaReta: 1.0, // altura até o início do arco
    // nicho na face interna da parede (mais largo que a vidraça; na arte não é coaxial)
    nicho: { z: -1.45, largura: 0.72, alturaReta: 0.88, peitoril: 1.25, profundidade: 0.45 },
    corVidro: 0xb8cbec,
    brilhoVidro: 0.85,
  },

  // ---------------------------------------------------------------- estante (parede central)
  estante: {
    largura: 4.0,
    altura: 2.85,
    profundidade: 0.42,
    niveis: 6, // por lado
    espessuraTabua: 0.05,
    espessuraLateral: 0.17,
    espessuraMontante: 0.2,
    rodape: 0.12,
    cornija: 0.27,
    // Ordem em que as eras ocupam as metades de prateleira: posição i = era i+1.
    // Código "<nível><lado>": nível 1 (alto) a 6 (baixo), lado E (esquerda) ou D (direita).
    // Padrão escolhido: linha a linha, como quem lê uma página. Outras prontas em
    // acervo.js (ORDENS_ERAS): 'coluna-esquerda-primeiro', 'de-baixo-para-cima'.
    ordemEras: ['1E', '1D', '2E', '2D', '3E', '3D', '4E', '4D', '5E', '5D', '6E', '6D'],
    // Ordem padrão dos grupos de tema dentro de cada era, da esquerda para a direita.
    // Alternada (alturas em zigue-zague): a ordem por tamanho formava uma "escada".
    // Prontas em acervo.js (ORDENS_TEMAS): 'tamanho', 'alternado', 'vale', 'arco'.
    // Na Fase 3 os grupos poderão ser arrastados à mão em cada era.
    ordemTemas: ['lore', 'personagem', 'local', 'evento', 'faccao', 'jogador', 'item'],
  },

  // ---------------------------------------------------------------- livros
  // Tamanhos por tema e cores do couro ficam em acervo.js (TEMAS), junto das regras.
  livros: {
    reflexoAmbiente: 0.25, // brilho do dourado sem luz direta
    // couro: foto CC0 (assets/texturas/<textura>) tingida pela cor do tema (acervo.js, TEMAS)
    couro: {
      textura: 'fabric_leather_02',
      metros: 0.5, // metros cobertos pela foto
      luminanciaMedia: 0.106, // média da foto (linear): o detalhe é a foto dividida por ela
      detalhe: 0.8, // 0 = cor lisa do tema; 1 = todas as manchas da foto
      relevo: 0.9, // força do normal map (rugas e poros)
      rugosidade: 0.8, // média; a foto varia em volta dela
    },
    // variação entre exemplares do mesmo tema (sorteada por volume, sempre a mesma)
    variacao: { brilho: 0.14, tom: 0.1, desgaste: 0.5 },
    // desgaste: o couro clareia nas quinas, nas bordas da capa, no alto e no pé da lombada e
    // no alto das nervuras. largura em metros; forca multiplica tudo
    desgaste: { largura: 0.006, forca: 1.0, manchasNaLombada: 0.45 },
    ouro: { cor: 0xc9a24e, rugosidade: 0.42, falhas: 0.55 },
    relevoDecoracao: 1.6, // altura das gravações (filetes afundados, emblema em relevo)
    paginas: { cor: 0xd9c08c, sujeira: 0.28 },
  },

  // ---------------------------------------------------------------- livro aberto (leitura)
  // Clicar num livro: ele sai da estante, é levado até a mesa (a câmera acompanha), abre e
  // folheia até a última página escrita. O fundo fica desfocado enquanto se lê.
  leitura: {
    // onde o livro aberto fica na mesa: [dx, dz] do centro do tampo (o vinco das páginas)
    naMesa: [0.31, 0.78],
    // câmera: elevação (graus acima do tampo) e folga em volta do livro aberto
    elevacaoGraus: 64,
    folga: 1.1,
    // "De perto": câmera quase na vertical sobre o livro; a roda aproxima até distanciaMinima
    // (m); sensibilidade: quanto cada unidade de deltaY da roda muda a distância (exponencial);
    // suavidade: rapidez com que a câmera alcança a pose (também ao entrar e sair)
    perto: { elevacaoGraus: 86, distanciaMinima: 0.09, sensibilidade: 0.0016, suavidade: 9 },
    // tempos (s)
    tempos: { sair: 0.35, levar: 1.7, abrirCapa: 0.9, folha: 0.6, folhear: 0.42, intervaloFolhear: 0.085, fechar: 0.7, voltar: 1.4 },
    maxFolhasFolheadas: 10, // ao abrir e em "primeira"/"última": passando disso, folheia em maços
    folhasPorVolume: 240, // folhas de um volume (a espessura de papel que cada página ocupa)
    // quanto as folhas sobem acima da pilha junto ao vinco (m) e descem até a borda da frente,
    // em cada lado. Na direita (a pilha grossa enquanto se lê), quase plana: mais que isso
    // parece haver algo embaixo das páginas
    arcoPaginas: { direita: 0.0006, esquerda: 0.006 },
    // páginas: proporções da folha de texto (frações da largura e da altura da página)
    pagina: {
      pxLargura: 1200, // resolução da textura de uma página
      pxFolhear: 480, // resolução das páginas que só passam ao folhear
      margens: { dentro: 0.13, fora: 0.09, cima: 0.085, baixo: 0.115 },
      entrelinha: 0.036, // fração da largura da página
      corpo: 0.62, // tamanho da letra, em fração da entrelinha
      papel: '#eadcbc',
      guarda: '#d8c49e', // papel colado na capa (guarda)
      tinta: '#2b1d12',
      rubrica: '#7a2416', // capitular em vermelho
      capitularLinhas: 1.6, // altura da capitular em linhas (2 = do alto da 1ª à base da 2ª; menos = menor)
      // correções escritas à mão (fase 3 dos livros): letra Italianno, tinta de outra pena
      mao: { tinta: '#1f2a44', escala: 1.12 }, // escala: altura do "x" à mão / impresso
      selecao: 'rgba(196, 150, 70, 0.38)', // fundo do texto selecionado (ao escrever)
    },
    fitaCor: 0x6e1418, // marcador de seda
    desfoque: { forca: 1, raio: 7 }, // fundo desfocado (px em meia resolução)
  },

  // ---------------------------------------------------------------- mesa e objetos
  mesa: {
    centro: [-1.45, 0.05], // x, z
    comprimento: 2.1, // ao longo de z
    largura: 1.0, // ao longo de x
    altura: 0.78,
    tampo: 0.07,
    mapa: { comprimento: 1.0, largura: 0.72 },
    // posições relativas ao centro do tampo: [dx (para a sala), dz (para a câmera)]
    objetos: {
      mapa: [0.04, -0.3],
      livroAcervo: { em: [-0.11, 0.56], giro: 10 }, // à esquerda do mapa, sem tocar nele
      castical: [0.3, -0.95], // canto oposto, perto da estante, ao lado do mapa
      // escurecido na madeira embaixo do prato (raio em metros; forca de 0 a 1: ali a luz da vela
      // é tanta que 0,98 ainda deixa a madeira clara)
      sombraDoCastical: { raio: 0.18, forca: 0.98 },
      // cravada no canto livre do mapa (junto da parede, longe da vela); giro em torno da lâmina,
      // inclinacao em graus e o lado para onde o cabo tomba (0 = a sala, 90 = a câmera)
      adaga: { em: [-0.22, 0.08], giro: 51, inclinacao: 5, para: 120 },
      rolo: { em: [-0.4, -0.56], giro: 8 }, // atrás do mapa, junto da parede
      // enfeites sobre o mapa (sem clique): nenhum encosta em outro, e os peões não ficam em fila
      // com a vela (as sombras deles se emendavam numa faixa escura)
      tokens: [
        { tipo: 'peao', em: [0.2, -0.42], giro: 20 },
        { tipo: 'peao', em: [-0.06, -0.3], giro: 145 },
        { tipo: 'peao', em: [0.28, 0.02], giro: 260 },
        { tipo: 'bandeira', em: [-0.12, -0.6], giro: 35 },
        { tipo: 'bandeira', em: [0.13, -0.17], giro: 310 },
        { tipo: 'pedraRuna', em: [0.06, -0.56], giro: 70 },
        { tipo: 'pedraRuna', em: [0.0, -0.12], giro: 200 },
      ],
    },
  },
  cadeira: { posicao: [-0.3, 0.02], rotacaoGraus: 88 },
  bau: { posicao: [-1.55, -0.3], largura: 0.82, profundidade: 0.5, altura: 0.5, ferro: 0x2b2a2c },
  tapete: { centro: [0.6, -1.3], largura: 2.6, comprimento: 1.85, rotacaoGraus: 2 },

  // ---------------------------------------------------------------- materiais (Fase 4)
  // Texturas CC0 do Poly Haven em assets/texturas/<nome>/ (fonte e licença em
  // assets/LICENCAS.md). Cada material: textura (pasta), metros cobertos por uma
  // repetição, giro (graus; o veio da madeira deve correr ao longo de "u", o comprimento
  // da peça), cor (multiplica a textura: puxa para o tom da arte), relevo (força do
  // normal map), ao (oclusão; escurece só a luz ambiente), rugosidade (multiplica o canal
  // do mapa), saturacao (1 = cor original da foto; menos = mais acinzentado), parallax
  // (profundidade do relevo em metros, pelo mapa de altura <nome>_disp.jpg; 0 = desligado).
  // ?procedural na URL volta às texturas desenhadas em código (para comparar).
  materiais: {
    fonte: 'cc0', // 'cc0' ou 'procedural'
    pedra: { textura: 'stone_wall', metros: 3.0, cor: 0xb0aeab, saturacao: 0.4, relevo: 1.2, ao: 0.6, rugosidade: 1, parallax: 0.07 },
    chao: { textura: 'monastery_stone_floor', metros: 2.6, cor: 0xbcbab8, saturacao: 0.45, relevo: 1.0, ao: 0.6, rugosidade: 1, parallax: 0.02 },
    forro: { textura: 'weathered_planks', metros: 2.0, giro: 90, cor: 0xc0b0a0, saturacao: 1, relevo: 1, ao: 0.6, rugosidade: 1 },
    tabuasVerticais: { textura: 'weathered_planks', metros: 2.0, giro: 0, cor: 0xd0c0b0, saturacao: 1, relevo: 1, ao: 0.6, rugosidade: 1 },
    viga: { textura: 'rough_wood', metros: 1.0, giro: 90, cor: 0xb8a08c, saturacao: 1, relevo: 1, ao: 0.6, rugosidade: 1 },
    madeiraEstante: { textura: 'rough_wood', metros: 1.0, giro: 90, cor: 0xc8ae98, saturacao: 1, relevo: 1, ao: 0.6, rugosidade: 1 },
    madeiraMesa: { textura: 'wood_table_worn', metros: 0.8, giro: 0, cor: 0xd8c8b8, saturacao: 0.55, relevo: 1, ao: 0.6, rugosidade: 1 },
    madeiraBau: { textura: 'wood_table_worn', metros: 0.6, giro: 0, cor: 0xa89888, saturacao: 0.55, relevo: 1, ao: 0.6, rugosidade: 1 },
  },

  // Imagens do usuário para o tapete e o mapa: basta colocar o arquivo em
  // public/usuario/ com este nome. Se não existir, fica a textura desenhada em código.
  // A imagem é esticada para a peça (tapete 2,6 x 1,85 m; mapa 0,72 x 1,0 m, em pé).
  // brilho: multiplica a imagem (um pergaminho claro junto da vela estoura no bloom).
  // Na URL, para experimentar: ?imagem=mapa:caminho/da/imagem.jpg
  imagensDoUsuario: {
    tapete: 'usuario/tapete.jpg',
    mapa: 'usuario/mapa.jpg',
    brilho: { tapete: 1.0, mapa: 0.6 },
  },

  // Modelos glTF do usuário (.glb ou .gltf em public/modelos/). null = peça feita em código.
  // Exemplo: cadeira: { arquivo: 'modelos/cadeira.glb', escala: 1, rotacaoGraus: [0, 90, 0],
  //   deslocamento: [0, 0, 0] }  (um texto simples, 'modelos/cadeira.glb', também vale).
  // O modelo entra no lugar da peça, com a mesma posição e o mesmo nome (as interações
  // continuam funcionando). Origem do modelo = ponto de apoio, em metros, +Y para cima:
  //   mesa, cadeira, baú: centro da base, no chão. castiçal, livro do Acervo, rolo: centro
  //   da base, sobre o tampo. adaga: ponto em que a lâmina entra no mapa.
  // Castiçal: "chama" = [x, y, z] da ponta do pavio no modelo (a luz e a chama vão para lá).
  // Se a origem do modelo não for o ponto de apoio, "apoio" = [x, y, z] do modelo diz onde ele é
  // (os do Tripo vêm centrados no meio, com 1 de comprimento e a frente para +x).
  // Os de public/models/ saem de ferramentas/converter-modelos.mjs (texturas KTX2); null volta à
  // peça feita em código.
  // Na URL, para experimentar: ?modelo=bau:modelos/bau.glb (pode repetir).
  modelos: {
    // 2,37 x 1,03 m; o plano do tampo (3 mm abaixo das bordas lascadas) fica a 0,78 m
    mesa: { arquivo: 'models/mesa.glb', escala: 2.3695, apoio: [0, -0.16528, 0] },
    // 1,05 m de altura, assento a 0,47 m
    cadeira: { arquivo: 'models/cadeira.glb', escala: 1.05, rotacaoGraus: [0, 90, 0], apoio: [0, -0.5, 0] },
    // 0,82 x 0,50 m (sem a chave) x 0,52 m: cabe no vão de 0,58 m embaixo da mesa
    bau: { arquivo: 'models/bau.glb', escala: 0.82, apoio: [-0.07, -0.31634, 0], reflexo: 0.12 },
    // prato de 18 cm; a alça virada para a cadeira
    castical: {
      arquivo: 'models/castical.glb', escala: 0.22, rotacaoGraus: [0, 50, 0], apoio: [0, -0.329, -0.089],
      chama: [0.0027, 0.41, -0.1085], reflexo: 0.2, distanciaDaVela: 0.26,
    },
    // 38 x 30 cm, 10 cm de espessura; a lombada para a esquerda de quem olha da cadeira
    livroAcervo: { arquivo: 'models/livro-acervo.glb', escala: 0.38, apoio: [0, -0.1345, 0], reflexo: 0.25 },
    // 38 cm, com 3 cm da ponta cravados na madeira
    adaga: { arquivo: 'models/adaga.glb', escala: 0.38, rotacaoGraus: [0, -84, 0], apoio: [-0.036, -0.421, 0], reflexo: 0.3 },
    // 32 cm, 8 cm de diâmetro; o lacre virado para a sala
    rolo: { arquivo: 'models/pergaminho.glb', escala: 0.32, apoio: [0, -0.1235, 0] },
    // tokens do mapa (mesa.objetos.tokens diz onde fica cada um)
    peao: { arquivo: 'models/peao.glb', escala: 0.04, apoio: [0, -0.495, 0], reflexo: 0.15 }, // 4 cm
    bandeira: null,
    pedraRuna: null,
  },

  // ---------------------------------------------------------------- passagem (parede direita)
  passagem: {
    z: -2.3, // centro da abertura ao longo da parede direita (junto ao canto com a estante)
    largura: 1.0,
    altura: 2.4, // verga reta
    profundidadeCorredor: 2.2,
    cor: 0x3fe0ff,
    intensidadeBrilho: 0.9, // emissivo (HDR) dentro da passagem
  },

  // ---------------------------------------------------------------- luzes
  luzes: {
    // Luz geral (ajustada pela arte, medindo brilho e tom por região): ambiente neutra e
    // contida, para os cantos continuarem escuros; quem clareia a estante, o chão e o forro
    // é o rebote do luar, abaixo.
    ambiente: { cor: 0x6e6e6e, chao: 0x48423c, intensidade: 3.5 },
    luar: {
      cor: 0x9ab6ff,
      intensidade: 4.0,
      // direção de onde a luz vem (de fora da janela, do alto, um pouco da frente)
      direcao: [-1.0, 0.75, 0.32],
      // holofote do lado de fora: distância da vidraça e abertura do cone (radianos)
      distancia: 6,
      angulo: 0.11,
      penumbra: 0.5,
    },
    // feixe volumétrico (volume.js): luz espalhada pelo ar onde o luar alcança
    feixe: {
      cor: 0xa8c2ff,
      intensidade: 1.5, // densidade do ar (quanto o feixe aparece)
      passos: 48, // amostras por pixel ao longo do raio
      penumbra: 0.05, // a borda suave abre tantos metros por metro percorrido
      anisotropia: 0.45, // 0 = igual em todas as direções; perto de 1 = só contra a luz
      esmaecimento: 0.55, // 0 = constante; 1 = some com a distância da janela
      ruido: 0.3, // variação lenta da densidade (camadas de poeira)
    },
    // rebote: o luar que bate no chão diante da estante (feixe.js, pontoDoRebote) e volta
    // para a sala, frio e sem sombra. Clareia a estante de baixo, a cadeira e o forro, e
    // enfraquece com a distância: os cantos longe da janela ficam na penumbra, como na arte.
    // acima / frente: metros acima do ponto de pouso e em direção à câmera.
    rebote: { cor: 0x9aa8c8, intensidade: 6, alcance: 8, queda: 1, acima: 0.6, frente: 0.65 },
    vela: {
      cor: 0xff9a45,
      intensidade: 2.2,
      acima: 0.045, // a luz fica tantos metros acima do meio da chama: não estoura o tampo
      alcance: 3.5, // mais que isto, a vela tinge de laranja a parede da janela inteira
      tremulacao: 0.16, // fração da intensidade
      chama: 7.0, // brilho HDR da chama (alimenta o bloom)
      // partículas que sobem da chama: línguas de fogo e, de vez em quando, uma fagulha
      particulas: { linguas: 12, fagulhas: 5, subida: 0.05, tamanho: 0.011, brilho: 1.6 },
    },
    // a luz fica no corredor, além da parede: o batente é forte no fundo e escurece em
    // direção à sala; "sala" é um segundo ponto, fraco, diante da abertura: o reflexo
    // suave no chão, na estante e na quina da parede
    // fundo: posição da luz na espessura da parede (0 = face da sala, 1 = face do corredor)
    ciano: {
      intensidade: 5.0, alcance: 4.0, cintilacao: 0.2, fundo: 1.5,
      sala: { intensidade: 0.45, alcance: 2.6, recuo: 0.55 },
      // névoa luminosa no ar (nevoa.js), em metros a partir da face da parede
      nevoa: {
        intensidade: 0.95,
        teto: 0.55, // brilho máximo no ar: o fundo fica ciano, sem estourar em branco
        fonte: 1.3, // de onde a luz vem, para dentro da passagem
        queda: 1.0, // quanto maior, mais longe da fonte a névoa continua clara
        sala: 1.0, // até onde chega na sala
        borda: 0.35, // meia largura da borda suave na porta
        abertura: 0.4, // quanto a borda se abre por metro dentro da sala
        chao: 0.6, // reforço rente ao chão
        ruido: 0.35, // variação lenta da densidade
        passos: 32, // amostras por pixel ao longo do raio
      },
    },
  },

  // ---------------------------------------------------------------- poeira
  // só brilha onde o luar a alcança (mesma conta do feixe); fora dele, quase invisível
  poeira: { noFeixe: 650, soltas: 120, tamanho: 0.006, brilho: 2.25 },

  // ---------------------------------------------------------------- pós-processamento
  pos: {
    bloom: { forca: 0.6, raio: 0.5, limiar: 1.0 },
    vinheta: { forca: 0.6, suavidade: 0.6 },
    grao: 0.035,
  },

  // ---------------------------------------------------------------- referência
  // ?referencia na URL sobrepõe a arte oficial (para alinhar a composição)
  referencia: { imagem: '/referencias/sala-v1.1.jpg', opacidade: 0.5 },

  // ================================================================ Observatório das Constelações
  // A sala da Teia, atrás da passagem ciano. Cena própria (observatorio.js), com o centro do
  // piso na origem: y = altura; a entrada (arco ciano) fica em +z, às costas da vista
  // inicial, e a escadaria em -z, ao fundo. Ângulos dos vãos medidos a partir de +z, em
  // direção a +x (direção = (sen θ, 0, cos θ)).
  observatorio: {
    vaos: 12, // vãos em volta da câmara (30° cada); entre eles, os pilares
    apotema: 9.2, // distância do centro à face da parede no meio de cada vão
    espessura: 0.9,
    alturaParede: 9.6, // onde a cúpula começa
    cornijas: [5.0, 9.6], // anéis de moldura (galeria e base da cúpula)
    // o que há em cada vão, no térreo (0 = entrada, às costas da vista inicial)
    tipos: ['entrada', 'nicho', 'nicho', 'nicho', 'nicho', 'nicho', 'escada', 'nicho', 'nicho', 'nicho', 'nicho', 'nicho'],
    sacadas: [3, 9], // vãos com sacada de balaustrada no alto (à direita e à esquerda)
    terreo: { largura: 2.6, alturaReta: 2.9, moldura: 0.24 },
    nicho: { profundidade: 1.05, bancada: { altura: 0.92, profundidade: 0.55, espessura: 0.12 } },
    entrada: { largura: 2.4, alturaReta: 3.0, profundidade: 3.2, cor: 0x3fe0ff, brilho: 0.9 },
    escada: { largura: 3.0, alturaReta: 3.2, profundidade: 7.5, degraus: 15, espelho: 0.19, piso: 0.36 },
    superior: { peitoril: 5.25, largura: 2.2, alturaReta: 1.85, profundidade: 1.6, moldura: 0.2 },
    pilar: { raio: 0.44, recuo: 0.12 }, // recuo: quanto o eixo fica para dentro do vértice
    sacada: { raio: 1.45, piso: 5.0, espessura: 0.24 },
    balaustre: { altura: 0.82, passo: 0.27, raio: 0.055 },
    // cúpula: meio elipsoide sobre as paredes; a abertura rompida é uma região irregular
    // em volta de uma direção (azimute e elevação vistos do centro da base da cúpula)
    cupula: {
      altura: 7.0,
      espessura: 0.75,
      nervuras: 12,
      larguraNervura: 0.36,
      profundidadeNervura: 0.28,
      aneis: [0.62], // nervuras horizontais (elevação, rad)
      abertura: { azimuteGraus: 160, elevacaoGraus: 46, raioGraus: 18, irregularidade: 0.32, semente: 7 },
    },
    piso: {
      raioRosa: 4.4, // raio da rosa dos ventos gravada
      anel: 0.95, // largura de cada anel de lajes
      laje: 1.25, // comprimento aproximado das lajes ao longo do anel
      juntas: 0.012, // meia largura das juntas (m)
    },
    // pedras: texturas CC0 (assets/texturas/), aplicadas em projeção triplanar (sem UV)
    materiais: {
      blocos: { textura: 'medieval_blocks_03', metros: 2.4, cor: 0xb2aea8, saturacao: 0.35, relevo: 1.1, ao: 0.7, rugosidade: 1 },
      lisa: { textura: 'rock_surface', metros: 2.0, cor: 0xb4b2ae, saturacao: 0.2, relevo: 0.8, ao: 0.6, rugosidade: 1 },
      piso: { textura: 'rock_surface', metros: 2.6, cor: 0xaaa8a4, saturacao: 0.2, relevo: 0.7, ao: 0.6, rugosidade: 0.9 },
      latao: { cor: 0xb39c6e, rugosidade: 0.44 },
      ferro: { cor: 0x2a2826, rugosidade: 0.7 },
    },
    // a constelação flutua aqui; os anéis giram em volta dela
    centro: [0, 4.6, 0],
    // três anéis de latão com runas do futhark antigo vazadas (a frase de cada um em runas)
    aneis: [
      { raio: 4.7, largura: 0.36, inclinacaoGraus: [24, 0, -12], eixoGraus: [6, 0, 4], giro: 0.030, frase: 'o que foi escrito nas estrelas nao se apaga' },
      { raio: 4.3, largura: 0.32, inclinacaoGraus: [14, 0, 17], eixoGraus: [-8, 0, 5], giro: -0.022, frase: 'nenhum fio se rompe sozinho' },
      { raio: 3.92, largura: 0.29, inclinacaoGraus: [30, 0, -22], eixoGraus: [4, 0, -9], giro: 0.017, frase: 'toda historia e uma teia' },
    ],
    espessuraAnel: 0.045,
    camera: {
      fov: 70,
      perto: 0.05,
      longe: 400,
      // vista inicial: no térreo, logo à frente do arco de entrada, olhando quase na
      // horizontal (como a arte); a órbita gira em volta do alvo
      posicao: [0, 1.7, 8.05],
      alvo: [0, 4.0, 0],
      // órbita em volta do centro: limites que mantêm a sala à vista
      orbita: {
        distanciaMin: 4.2, distanciaMax: 8.9, raioMax: 8.3, alturaMin: 0.9, alturaMax: 8.5,
        sensibilidade: 0.005, sensibilidadeRoda: 0.0012, suavidade: 7,
      },
    },
    luzes: {
      ambiente: { cor: 0x9ea6b6, chao: 0x6e6a68, intensidade: 3.2 },
      // luar: entra pela abertura da cúpula e bate no piso diante da constelação
      luar: { cor: 0xa9c0ff, intensidade: 2.6, pousoNoPiso: [2.8, -3.2], sombra: 2048 },
      rebote: { cor: 0x8796b8, intensidade: 4, alcance: 11, acima: 0.8 },
      // a constelação ilumina a sala (fraca e fria; na Fase 2 acompanha as estrelas)
      constelacao: { cor: 0xb8d8ff, intensidade: 34, alcance: 19 },
      tochas: { cor: 0xff8a3c, intensidade: 6, alcance: 7.5, tremulacao: 0.18, chama: 7 },
      // tochas: nos pilares (índice do pilar: entre o vão k e o k+1)
      pilaresComTocha: [1, 3, 4, 7, 8, 10],
      alturaTocha: 2.75,
      ciano: { intensidade: 5, alcance: 6 },
    },
    neblina: { cor: 0x0a0d14, densidade: 0.012 },
    // névoa baixa (volume em pós-processamento): densidade, altura em que cai à metade
    nevoa: { densidade: 0.22, altura: 0.45, topo: 2.2, cor: 0x7d8cab, ruido: 0.55, passos: 28 },
    // feixe de luar no ar
    feixe: { cor: 0xa8c2ff, intensidade: 0.05, teto: 0.32, anisotropia: 0.25, passos: 40, ruido: 0.35, borda: 0.025 },
    ceu: { estrelas: 1.0, viaLactea: 0.45 },
    // névoa leve da sala inteira (no mesmo passe do feixe): o ar brilha em volta da
    // constelação, das tochas e da estrela escolhida (forca × densidade; raio: o núcleo, m)
    nevoaLeve: {
      densidade: 0.006,
      constelacao: { cor: 0x9cc4ff, forca: 1.0, raio: 2.2 },
      tochas: { forca: 0.5, raio: 0.3 },
      foco: { cor: 0x7fe8ff, forca: 0.6, raio: 0.35 },
    },
    exposicao: 1.55,
    // pós-processamento (obs-pos.js); a vinheta e o grão são os da biblioteca (CONFIG.pos)
    pos: {
      // bloom seletivo: só o que a cena marca (estrelas, fios, pulsos, céu; chamas e arco
      // fracos) e o luar do ar (peso "luar"). limiar/joelho: a partir de onde brilha (HDR)
      // forca: fração da luz acima do limiar que se espalha (somados os níveis)
      brilho: { forca: 4.0, limiar: 1.0, joelho: 0.3, luar: 0.1, raio: 1.0 },
      // pesos na máscara (fração do brilho que pode espalhar)
      mascara: { constelacao: 1, ceu: 1, chamas: 0.3, arco: 0.3 },
      // profundidade de campo na estrela escolhida: nítida da vizinha mais perto à mais longe
      // (com esta margem, m); abertura: px de desfoque (meia resolução) por m fora da faixa,
      // dividido pela distância (o fundo tende a este valor; só o que passa rente à câmera
      // chega a raioMax, onde o espiral para); transicao: 1/s para entrar e sair
      foco: { margem: 0.4, abertura: 8, raioMax: 10, transicao: 3 },
      // raios da abertura: forca, decaimento por amostra, densidade (fração do caminho até o
      // luar), clarão em volta da direção do luar
      raios: { cor: 0xa8c2ff, forca: 0.3, decaimento: 0.95, densidade: 0.6, clarao: 1.0 },
      // correção de cor (depois do ACES): sombras puxadas para o azul-frio abaixo de
      // limiteSombras; o que é quente (r > b) mais quente; saturação geral
      cor: { sombras: [0.8, 0.9, 1.14], forcaSombras: 0.55, limiteSombras: 0.2, quente: [1.12, 1.0, 0.84], forcaQuente: 0.4, saturacao: 1.04 },
    },
    // a constelação: cada entrada é uma estrela, cada laço um fio (src/constelacao.js)
    constelacao: {
      // cada era da biblioteca tem a sua constelação (uma estrela por assunto); ?era=3 abre
      // numa era; ?estrelas=500 mostra uma campanha fictícia de teste, fora dos livros
      exemplo: 90,
      raio: 3.25, // a nuvem ocupa este raio (m) em volta do centro, por dentro dos anéis
      achatamento: [1.08, 0.86, 1.0], // um pouco mais larga que alta, como na arte
      // física do app (teia-fisica.js, unidades dele), sem o limite de posição: com mais de
      // umas 20 entradas ele achatava a nuvem contra as faces de um cubo (a escala já é
      // ajustada à sala). Depois de resfriarDepoisDe passos, o passo máximo cai aos poucos
      // até zero em passosMax: a nuvem para suavemente.
      passosPorQuadro: 3,
      orcamentoMs: 3.5, // tempo máximo da física por quadro (eras grandes andam mais devagar)
      limite: 1e6,
      assentada: 0.05, // maior deslocamento num passo
      resfriarDepoisDe: 600,
      passosMax: 1200,
      seguirEscala: 1.6, // quão depressa a escala acompanha a nuvem enquanto ela se arruma
      respirar: { amplitude: 0.018, escala: 0.012, periodo: 9 },
      estrela: {
        tamanho: 0.085, // raio do halo (m) de uma estrela de grau médio
        grauBase: 0.62, // fator de tamanho = grauBase + porGrau * raiz(número de laços)
        porGrau: 0.2,
        grauMin: 0.82, // limites do fator pelo número de laços
        grauMax: 1.55,
        nucleo: 5, // brilho (HDR) do núcleo, que alimenta o bloom
        branco: 0.35, // quanto o núcleo puxa para o branco
        saturacao: 1.35, // a cor da categoria, mais viva (as do app são para interface)
        halo: 1.3,
        raios: 0.55, // raios de difração (cruz fina)
        comprimentoRaios: 3.4, // em raios do halo
        pixelMin: 2.4, // abaixo disso a estrela não encolhe mais na tela (só esmaece)
        cintilar: 0.2,
      },
      fio: {
        largura: 1.0, // px
        cor: 0x86c4ff, // luz fria comum a todos...
        tom: 0.38, // ...com este tanto da cor do grupo do tipo de laço
        brilho: 0.55,
        alfaPerto: 0.6, // do lado da nuvem mais perto da câmera
        alfaLonge: 0.1, // e do mais longe
      },
      pulso: {
        maximo: 3, // poucos de cada vez
        intervalo: [0.7, 2.4], // s entre um pulso e o próximo
        velocidade: 1.6, // m/s
        duracaoMin: 0.55,
        cor: 0xc8ecff,
        brilho: 4, // no fio (HDR)
        cauda: 0.45, // m
        tamanho: 0.035, // raio do brilho da cabeça (m)
        brilhoCabeca: 1.2,
        clarao: 0.7, // s do clarão na estrela de chegada
        // com uma estrela escolhida: mais pulsos, só nos fios dela
        maximoSelecao: 6,
        intervaloSelecao: [0.12, 0.5],
      },
      // estrela escolhida: os fios dela viram raios ciano; o resto se apaga
      selecao: {
        raioPx: 16, // distância (px) do cursor ao centro da estrela para pegá-la
        brilho: 1.7, // da escolhida
        escala: 1.3, // tamanho da escolhida
        vizinhas: 1.15, // brilho das ligadas a ela
        apagadas: 0.16, // brilho das outras
        fiosApagados: 0.12, // os outros fios
        realceCor: 0x5fe8ff, // raio ciano
        realceBrilho: 2.6, // HDR
        realceLargura: 1.6, // px a mais
        busca: 1.5, // brilho das achadas na busca
        transicao: 5, // 1/s
        // a câmera voa até a estrela e fica a esta distância (m)
        distancia: 2.3,
        distanciaMin: 1.1,
        distanciaMax: 6.5,
        voo: 1.5, // s
      },
      // nomes: só nas estrelas perto da câmera (o foco), na escolhida e nas achadas na busca
      nomes: { distancia: 2.4, maximo: 10 },
      // fios novos (laços confirmados): tecidos de uma ponta à outra como raios ciano que se
      // acalmam; depois a física volta a trabalhar (reaquecer: o passo em que ela recomeça)
      // recuo: quanto os outros fios apagam enquanto os novos estão em ciano (0..1)
      tecer: { duracao: 1.5, intervalo: 0.45, acalmar: 5.0, recuo: 0.75, reaquecer: 350 },
      sumir: 0.6, // s para a constelação sumir ou aparecer (troca de era, laços pendentes)
    },
    // os anéis somem quando passam perto da câmera (m da superfície do aro)
    aneisPerto: [0.25, 0.9],
    // poeira cintilante (calculada na GPU): solta pela sala, acesa pelo luar e pela constelação
    poeira: { quantidade: 7000, raio: 8.2, altura: [0.15, 11.5], tamanho: 0.011, brilho: 1.0, deriva: 0.2 },
    // travessia: tempos (s) da câmera de cá até o corredor e do corredor até a vista inicial
    travessia: { ida: 2.4, chegada: 2.3, volta: 2.0, retorno: 2.6 },
    // ?observatorio&referencia sobrepõe a arte do Observatório
    referencia: '/referencias/teia/teia-conceito.jpeg',
  },

  // ---------------------------------------------------------------- tela de abertura (abertura/)
  // a constelação do emblema (abertura/emblema.json) enquanto a sala carrega. Tempos em s,
  // contados do começo; as cores vêm do tema (ui/tema-arcano.css).
  abertura: {
    emblema: { raio: 0.25, centroY: 0.42 }, // raio do anel: fração do menor lado; centro: da altura
    ceu: { estrelas: 260, entrada: 0.8 }, // o céu sutil do fundo
    surgir: { inicio: 0.45, fim: 2.1, duracao: 0.4 }, // da primeira à última estrela; cada uma leva `duracao`
    fio: { duracao: 0.35, largura: 1.1 }, // o fio se estende da estrela que surgiu antes (largura em px)
    pulsos: { intervalo: [0.06, 0.3], maximo: 6, velocidade: 1.5, cauda: 0.35 }, // velocidade: raios do emblema por s
    ouro: { inicio: 2.7, duracao: 0.5 }, // os fios acendem em ouro; o clarão
    titulo: { inicio: 2.95, duracao: 0.7 }, // "O Códice" e "crônicas do reino"
    completo: 3.6, // daqui em diante a constelação se desfaz, se a sala estiver pronta (senão, respira)
    respirar: { periodo: 3.2 },
    desfazer: { duracao: 1.1, particulas: 700, alvos: 260 }, // alvos: pontos da poeira do feixe
    pular: 0.4, // s do fade quando se pula (clique ou tecla)
    limite: 25, // s: se a sala não ficar pronta, a abertura sai mesmo assim
    // prefers-reduced-motion: sem voos nem pulsos, só aparecer e sumir
    reduzido: { surgir: { inicio: 0.2, fim: 0.2, duracao: 0.8 }, ouro: { inicio: 0.9, duracao: 0.4 }, titulo: { inicio: 1.0 }, completo: 1.8, desfazer: 0.6 },
  },
};
