// ?dados=usuario: a cópia dos dados do app em public/usuario/codice_dados.json (fora do git)
// vira uma era só da biblioteca e da Teia. Só leitura: o que se escreve nos livros nesse modo
// não é guardado, e as decisões sobre os laços ficam numa chave separada do navegador.

/** Lê a cópia; devolve null (com um aviso no console) se ela não existir ou for inválida. */
export async function carregarDadosDoUsuario(base = import.meta.env.BASE_URL) {
  try {
    const r = await fetch(`${base}usuario/codice_dados.json`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json();
    if (!Array.isArray(d.entries)) throw new Error('sem "entries"');
    return d;
  } catch (e) {
    console.warn(`Não consegui ler public/usuario/codice_dados.json (${e.message}); usando o exemplo.`);
    return null;
  }
}

/** Os dados do app como uma era (com as sugestões recusadas e as dos livros). */
export function eraDoUsuario(d) {
  return {
    numero: 1,
    nome: String(d.title || '').trim() || 'Campanha',
    entradas: d.entries.filter((e) => e && e.id),
    descartadas: Array.isArray(d.dismissed_suggestions) ? d.dismissed_suggestions : [],
    sugestoesLivros: Array.isArray(d.sugestoes_livros) ? d.sugestoes_livros : [],
  };
}
