// Laços pendentes: as sugestões (menções, sessões em comum, livros) de cada era que ainda
// esperam o usuário, e as decisões dele, guardadas no navegador (teia-dados.js faz as contas).
// A porta da biblioteca crepita enquanto houver alguma; o Observatório pede a decisão antes
// de mostrar a Teia. As contas de uma era só são refeitas quando ela muda.
import { lerDecisoes, pendentesDaEra, entradasComDecisoes, decidir } from './teia-dados.js';

export const CHAVE_LACOS = 'codice-sala3d:lacos';

// aoDecidir(sugestao, aprovar): no app, a decisão vai para os dados (pela ponte)
export function criarLacosPendentes({ eras, chave = CHAVE_LACOS, guardar = true, aoDecidir = null }) {
  let decisoes = lerDecisoes(guardar ? localStorage.getItem(chave) : null);
  const cache = new Map(); // número da era -> pendentes
  const ouvintes = new Set();
  const avisar = () => ouvintes.forEach((fn) => fn());

  const daEra = (numero) => {
    if (!cache.has(numero)) {
      const era = eras.find((e) => e.numero === numero);
      cache.set(numero, era ? pendentesDaEra(era, decisoes) : []);
    }
    return cache.get(numero);
  };

  return {
    get decisoes() {
      return decisoes;
    },
    get temDecisoes() {
      return decisoes.aprovados.length + decisoes.recusados.length > 0;
    },
    daEra,
    todos: () => eras.flatMap((e) => daEra(e.numero)),
    get total() {
      return eras.reduce((s, e) => s + daEra(e.numero).length, 0);
    },
    /** as entradas da era com os laços já aprovados */
    entradasDaEra: (era) => entradasComDecisoes(era, decisoes),
    /** aprovar: { a, name, category, type } (o laço é gravado na entrada "a"); null recusa */
    decidir(sugestao, aprovar = null) {
      decisoes = decidir(decisoes, sugestao, aprovar);
      if (guardar) {
        try {
          localStorage.setItem(chave, JSON.stringify(decisoes));
        } catch { /* sem armazenamento: vale só nesta sessão */ }
      }
      cache.delete(sugestao.era);
      aoDecidir?.(sugestao, aprovar);
      avisar();
    },
    /** uma era mudou (capítulo escrito ou corrigido nos livros) */
    invalidar(numero = null) {
      if (numero === null) cache.clear();
      else cache.delete(numero);
      avisar();
    },
    aoMudar(fn) {
      ouvintes.add(fn);
      return () => ouvintes.delete(fn);
    },
  };
}
