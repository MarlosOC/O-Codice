// Categorias, tipos de laço e seus grupos: porte de codice/modelo.py (e do essencial de
// codice/pj.py e codice/texto.py) do app. Dados puros, sem three.js nem DOM.
// tests/teia-paridade.test.mjs compara com o Python do app quando o .venv existe.

// "cor" é a cor viva do app (sobre fundo escuro: Teia, barra lateral)
export const CATEGORIAS = [
  { chave: 'personagem', rotulo: 'Personagens', cor: '#c97b84' },
  { chave: 'jogador', rotulo: 'Personagens de Jogadores', cor: '#5ccfe6' },
  { chave: 'local', rotulo: 'Locais', cor: '#6fa787' },
  { chave: 'evento', rotulo: 'Eventos', cor: '#c7a24c' },
  { chave: 'faccao', rotulo: 'Facções', cor: '#7c8fc9' },
  { chave: 'item', rotulo: 'Itens', cor: '#b98652' },
  { chave: 'lore', rotulo: 'Lore', cor: '#9c7bc9' },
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

// laços sugeridos (usados na Fase 3)
export const MENCAO_MIN_LETRAS = 3;
export const COOCORRENCIA_MIN_SESSOES = 2;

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

/** Laços derivados de um PJ: terra natal ("natural") e filiações ("membro"); uma filiação
 *  encerrada (com "ate") vem com encerrada = true e não vira fio na Teia. */
export function lacosDerivados(e) {
  if (!ehPJ(e)) return [];
  const pj = pjDe(e);
  const lacos = [];
  if (pj.nascimento) lacos.push({ name: pj.nascimento, category: 'local', type: 'natural', encerrada: false });
  for (const f of pj.filiacoes) lacos.push({ name: f.name, category: f.category, type: 'membro', encerrada: !!f.ate });
  return lacos;
}
