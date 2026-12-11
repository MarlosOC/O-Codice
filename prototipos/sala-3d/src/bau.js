// O baú sob a mesa: cópia de segurança (com ou sem os PDFs do Acervo), o histórico de versões
// (restaurar uma) e a pasta dos dados. Tudo pela ponte (app.js: chamar); fora do app, avisa.
import { criarFolio, el, botao, linhaDeAviso } from './folio.js';
import { chamar, ouvir, noApp, AVISO_SO_NO_APP } from './app.js';
import { perguntar } from './escrever.js';

export function criarBau({ aviso, aoFechar = null }) {
  const folio = criarFolio({ classe: 'bau', lado: 'direita', largura: 460, titulo: 'O Baú', subtitulo: 'cópias de segurança e versões do Códice', aoFechar: () => aoFechar?.() });
  const avisoBackup = linhaDeAviso();
  const avisoVersoes = linhaDeAviso();
  const lista = el('ol', 'bau-versoes');

  // o .zip com os PDFs é feito em segundo plano
  ouvir('tarefa', (t) => {
    if (t?.tipo !== 'backup') return;
    if (t.estado === 'andamento') avisoBackup.mostrar(`Copiando os livros… ${t.atual + 1} de ${t.total}`);
    else if (t.estado === 'pronto') {
      avisoBackup.mostrar(`Backup salvo em ${t.caminho} (${t.livros} livro(s) incluído(s)).`);
      aviso?.('Backup exportado');
    } else if (t.estado === 'erro') avisoBackup.mostrar(t.erro, true);
  });

  async function carregarVersoes() {
    lista.replaceChildren(el('li', 'bau-vazio', 'Abrindo o baú…'));
    const r = await chamar('versoes');
    lista.replaceChildren();
    if (!r?.versoes) {
      lista.append(el('li', 'bau-vazio', r?.foraDoApp ? AVISO_SO_NO_APP : 'Não consegui ler as versões.'));
      return;
    }
    if (!r.versoes.length) {
      lista.append(el('li', 'bau-vazio', 'Ainda não há versões antigas: elas aparecem aqui conforme você for salvando alterações.'));
      return;
    }
    for (const v of r.versoes) {
      const li = el('li', 'bau-versao');
      const texto = el('div', 'bau-versao-texto');
      texto.append(el('div', 'bau-versao-quando', v.quando), el('div', 'folio-dica', `${v.entradas} inscrições`));
      li.append(texto, botao('Restaurar', () => restaurar(v), 'leve'));
      lista.append(li);
    }
  }

  async function restaurar(v) {
    const sim = await perguntar({
      titulo: 'Restaurar versão',
      texto: `Restaurar o Códice como estava em ${v.quando}? O estado atual também vira uma versão antes de ser substituído: nada se perde.`,
      sim: 'Restaurar',
      nao: 'Cancelar',
    });
    if (!sim) return;
    const r = await chamar('restaurarVersao', v.arquivo);
    if (r?.ok) {
      aviso?.(`Códice restaurado para ${v.quando}`);
      folio.fechar();
    } else avisoVersoes.mostrar(r?.erro || 'Não consegui restaurar.', true);
  }

  function montar() {
    const comLivros = el('input');
    comLivros.type = 'checkbox';
    const rotulo = el('label', 'folio-marca');
    rotulo.append(comLivros, el('span', '', 'Incluir os livros do Acervo (PDFs): gera um .zip, bem maior'));
    const exportar = botao('Exportar…', async () => {
      if (!noApp) return avisoBackup.mostrar(AVISO_SO_NO_APP, true);
      exportar.disabled = true;
      avisoBackup.mostrar('');
      const r = await chamar('exportarBackup', { livros: comLivros.checked });
      exportar.disabled = false;
      if (r?.cancelado) return;
      if (!r?.ok) avisoBackup.mostrar(r?.erro || 'Não consegui exportar.', true);
      else if (r.emAndamento) avisoBackup.mostrar('Preparando o .zip com os livros…');
      else {
        avisoBackup.mostrar(`Backup salvo em ${r.caminho}`);
        aviso?.('Backup exportado');
      }
    }, 'primario');

    const s1 = el('section', 'folio-secao');
    s1.append(
      el('h3', 'folio-secao-titulo', 'Cópia de segurança'),
      el('p', 'folio-texto', 'Guarda os dados da campanha (inscrições, laços, crônicas) num arquivo que você pode levar para onde quiser.'),
      rotulo,
      el('div', 'folio-linha', exportar),
      avisoBackup
    );
    const s2 = el('section', 'folio-secao');
    s2.append(
      el('h3', 'folio-secao-titulo', 'Histórico de versões'),
      el('p', 'folio-texto', 'Toda vez que algo é salvo, o estado anterior fica guardado aqui (as 30 mais recentes). Restaurar uma versão não apaga o estado atual: ele também vira uma versão.'),
      lista,
      avisoVersoes
    );
    const s3 = el('section', 'folio-secao');
    const avisoPasta = linhaDeAviso();
    s3.append(
      el('h3', 'folio-secao-titulo', 'Pasta dos dados'),
      el('p', 'folio-texto', 'Os dados ficam numa pasta do Windows e continuam lá mesmo se você reinstalar o programa.'),
      el('div', 'folio-linha', botao('Abrir a pasta dos dados', async () => {
        const r = await chamar('abrirPastaDados');
        if (!r?.ok) avisoPasta.mostrar(r?.erro || AVISO_SO_NO_APP, !r?.ok && !r?.foraDoApp);
      }, 'leve')),
      avisoPasta
    );
    avisoBackup.mostrar('');
    avisoVersoes.mostrar('');
    folio.mostrar([s1, s2, s3]);
  }

  return {
    get aberto() {
      return folio.aberto;
    },
    abrir() {
      montar();
      folio.abrir();
      carregarVersoes();
    },
    fechar: () => folio.fechar(),
  };
}
