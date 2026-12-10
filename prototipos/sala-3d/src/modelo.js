// Categorias, tipos de laço e seus grupos: porte de codice/modelo.py (e do essencial de
// codice/pj.py e codice/texto.py) do app. Dados puros, sem three.js nem DOM.
// tests/teia-paridade.test.mjs compara com o Python do app quando o .venv existe.

// "cor" é a cor viva do app (sobre fundo escuro: Teia, barra lateral); "tinta", a escura (pergaminho)
export const CATEGORIAS = [
  { chave: 'personagem', rotulo: 'Personagens', cor: '#c97b84', tinta: '#9a4552' },
  { chave: 'jogador', rotulo: 'Personagens de Jogadores', cor: '#5ccfe6', tinta: '#1d6676' },
  { chave: 'local', rotulo: 'Locais', cor: '#6fa787', tinta: '#3f7a57' },
  { chave: 'evento', rotulo: 'Eventos', cor: '#c7a24c', tinta: '#9a7420' },
  { chave: 'faccao', rotulo: 'Facções', cor: '#7c8fc9', tinta: '#4a5f9e' },
  { chave: 'item', rotulo: 'Itens', cor: '#b98652', tinta: '#8a5a2b' },
  { chave: 'lore', rotulo: 'Lore', cor: '#9c7bc9', tinta: '#6c4a9a' },
];
export const MAPA_CATEGORIAS = Object.fromEntries(CATEGORIAS.map((c) => [c.chave, c]));
export const CATEGORIA_PADRAO = 'personagem';
export const categoria = (chave) => MAPA_CATEGORIAS[chave] || MAPA_CATEGORIAS[CATEGORIA_PADRAO];

// "rotulo" é lido de quem declarou o laço (A → B); "inverso", do outro lado (B → A)
export const TIPOS_LACO = [
  { chave: 'ligado', rotulo: 'ligado a', inverso: 'ligado a', grupo: 'neutro' },
  { chave: 'aliado', rotulo: 'aliado de', inverso: 'aliado de', grupo: 'afeto' },
  { chave: 'familia', rotulo: 'família de', inverso: 'família de', grupo: 'afeto' },
  { chave: 'inimigo', rotulo: 'inimigo de', inverso: 'inimigo de', grupo: 'hostil' },
  { chave: 'membro', rotulo: 'membro de', inverso: 'tem como membro', grupo: 'hierarquia' },
  { chave: 'lidera', rotulo: 'lidera', inverso: 'liderado por', grupo: 'hierarquia' },
  { chave: 'governa', rotulo: 'governa', inverso: 'governado por', grupo: 'hierarquia' },
  { chave: 'reside', rotulo: 'reside em', inverso: 'abriga', grupo: 'lugar' },
  { chave: 'natural', rotulo: 'natural de', inverso: 'terra natal de', grupo: 'lugar' },
  { chave: 'localizado', rotulo: 'localizado em', inverso: 'contém', grupo: 'lugar' },
  { chave: 'ocorreu', rotulo: 'ocorreu em', inverso: 'palco de', grupo: 'lugar' },
  { chave: 'possui', rotulo: 'possui', inverso: 'pertence a', grupo: 'posse' },
  { chave: 'participou', rotulo: 'participou de', inverso: 'contou com', grupo: 'evento' },
];
export const MAPA_TIPOS = Object.fromEntries(TIPOS_LACO.map((t) => [t.chave, t]));
export const CHAVES_TIPOS = TIPOS_LACO.map((t) => t.chave);
export const TIPO_PADRAO = 'ligado';

// grupos de laço e a cor da linha na Teia
export const GRUPOS_LACO = [
  { chave: 'neutro', rotulo: 'neutro', cor: '#8a8170' },
  { chave: 'afeto', rotulo: 'afeto', cor: '#6fa787' },
  { chave: 'hostil', rotulo: 'hostil', cor: '#c9584a' },
  { chave: 'hierarquia', rotulo: 'hierarquia', cor: '#7c8fc9' },
  { chave: 'lugar', rotulo: 'lugar', cor: '#5fa3a3' },
  { chave: 'posse', rotulo: 'posse', cor: '#b98652' },
  { chave: 'evento', rotulo: 'evento', cor: '#c97b84' },
];
export const MAPA_GRUPOS = Object.fromEntries(GRUPOS_LACO.map((g) => [g.chave, g]));

// laços sugeridos
export const MENCAO_MIN_LETRAS = 3; // nomes/apelidos mais curtos que isso não geram menção
export const MENCAO_TRECHO = 80; // tamanho aproximado do trecho mostrado como evidência
export const COOCORRENCIA_MIN_SESSOES = 2; // sessões em comum para sugerir um par

export const CATEGORIA_PJ = 'jogador';
export const PJ_ESCALA = 1.4; // estrelas de PJ são maiores
const FILIACAO_CATEGORIA_PADRAO = 'faccao';

/** Chave do tipo de um item de "related"; sem tipo ou desconhecido = "ligado". */
export function tipoDoLaco(rel) {
  const t = rel && typeof rel === 'object' ? rel.type : null;
  return t && MAPA_TIPOS[t] ? t : TIPO_PADRAO;
}
export const grupoDoTipo = (tipo) => MAPA_TIPOS[tipo]?.grupo ?? 'neutro';
export const corDoTipo = (tipo) => MAPA_GRUPOS[grupoDoTipo(tipo)].cor;

/** Minúsculas e sem acentos ("Águas" -> "aguas"), como texto.normalize_text. */
export function normalizarTexto(s) {
  return (s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Rótulo de sessão normalizado: "Sessão  12" e "sessao 12" viram "sessao 12". */
export const normalizarSessao = (s) => normalizarTexto(s).split(/\s+/).filter(Boolean).join(' ');

/** Comparação "natural" (texto.natural_key): "Sessão 2" vem antes de "Sessão 10". */
export function compararNatural(a, b) {
  const pa = normalizarTexto(a).split(/(\d+)/), pb = normalizarTexto(b).split(/(\d+)/);
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    const x = i % 2 ? Number(pa[i]) : pa[i], y = i % 2 ? Number(pb[i]) : pb[i];
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return pa.length - pb.length;
}

// ---------------------------------------------------------------- PJs (codice/pj.py)
export const ehPJ = (e) => !!e && typeof e === 'object' && e.category === CATEGORIA_PJ;

/** O "pj" de uma entrada com todos os campos (vazios quando ausentes). */
export function pjDe(e) {
  const bruto = e && typeof e.pj === 'object' && e.pj ? e.pj : {};
  const pj = {};
  for (const c of ['raca', 'classe', 'nascimento', 'historia']) pj[c] = String(bruto[c] || '').trim();
  pj.filiacoes = (Array.isArray(bruto.filiacoes) ? bruto.filiacoes : [])
    .filter((f) => f && typeof f === 'object')
    .map((f) => ({
      name: String(f.name || '').split(/\s+/).filter(Boolean).join(' '),
      category: MAPA_CATEGORIAS[f.category] ? f.category : FILIACAO_CATEGORIA_PADRAO,
      desde: String(f.desde || '').trim(),
      ate: String(f.ate || '').trim(),
      nota: String(f.nota || '').trim(),
    }))
    .filter((f) => f.name);
  return pj;
}

// período de uma filiação: "sessões 3 a 9", "desde Sessão 3", "até Sessão 9" (pj.periodo)
const semPrefixo = (r) => {
  const p = r.split(/\s+/).filter(Boolean);
  return p.length > 1 && /^\d/.test(p.at(-1)) ? p.at(-1) : r;
};
function mesmoPrefixo(a, b) {
  const pa = a.split(/\s+/).filter(Boolean), pb = b.split(/\s+/).filter(Boolean);
  return pa.length > 1 && pb.length > 1 && /^\d/.test(pa.at(-1)) && /^\d/.test(pb.at(-1)) &&
    normalizarTexto(pa.slice(0, -1).join(' ')) === normalizarTexto(pb.slice(0, -1).join(' '));
}
export function periodo(f) {
  const { desde, ate } = f;
  if (desde && ate) return mesmoPrefixo(desde, ate) ? `sessões ${semPrefixo(desde)} a ${semPrefixo(ate)}` : `${desde} a ${ate}`;
  if (ate) return `até ${ate}`;
  if (desde) return `desde ${desde}`;
  return '';
}

/** Laços derivados de um PJ: terra natal ("natural") e filiações ("membro"); uma filiação
 *  encerrada (com "ate") vem com encerrada = true e não vira fio na Teia. */
export function lacosDerivados(e) {
  if (!ehPJ(e)) return [];
  const pj = pjDe(e);
  const lacos = [];
  if (pj.nascimento) lacos.push({ name: pj.nascimento, category: 'local', type: 'natural', encerrada: false, periodo: '' });
  for (const f of pj.filiacoes) lacos.push({ name: f.name, category: f.category, type: 'membro', encerrada: !!f.ate, periodo: periodo(f) });
  return lacos;
}
