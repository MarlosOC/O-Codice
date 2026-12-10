// Copia os ícones das categorias e os ornamentos do app (assets/svg) para public/emblemas,
// de onde os livros os carregam (emblema dourado da capa, ornamentos da lombada), e o papel
// do app (assets/texturas) para public/papel, o fundo dos painéis de pergaminho da Teia.
// O app é a fonte: mudou um ícone lá, rode de novo. tests/emblemas.test.mjs confere se as
// cópias continuam iguais.
// Uso: node ferramentas/copiar-emblemas.mjs
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
export const ORIGEM = join(raiz, '..', '..', 'assets', 'svg');
export const DESTINO = join(raiz, 'public', 'emblemas');
export const ARQUIVOS = [
  'cat_personagem.svg', 'cat_jogador.svg', 'cat_local.svg', 'cat_evento.svg',
  'cat_faccao.svg', 'cat_item.svg', 'cat_lore.svg',
  'orn_cantoneira.svg', 'orn_flor_de_lis.svg',
];

export const ORIGEM_PAPEL = join(raiz, '..', '..', 'assets', 'texturas');
export const DESTINO_PAPEL = join(raiz, 'public', 'papel');
export const PAPEIS = [['papiro_1.png', 'papiro.png']]; // [no app, aqui]

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  mkdirSync(DESTINO, { recursive: true });
  for (const f of ARQUIVOS) copyFileSync(join(ORIGEM, f), join(DESTINO, f));
  console.log(`${ARQUIVOS.length} arquivos copiados para ${DESTINO}`);
  mkdirSync(DESTINO_PAPEL, { recursive: true });
  for (const [de, para] of PAPEIS) copyFileSync(join(ORIGEM_PAPEL, de), join(DESTINO_PAPEL, para));
  console.log(`${PAPEIS.length} papel copiado para ${DESTINO_PAPEL}`);
}
