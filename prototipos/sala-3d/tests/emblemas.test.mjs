import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ORIGEM, DESTINO, ARQUIVOS, ORIGEM_PAPEL, DESTINO_PAPEL, PAPEIS } from '../ferramentas/copiar-emblemas.mjs';
import { TEMAS } from '../src/acervo.js';

test('emblemas: as cópias são iguais aos ícones do app', () => {
  for (const f of ARQUIVOS) {
    assert.equal(readFileSync(join(DESTINO, f), 'utf8'), readFileSync(join(ORIGEM, f), 'utf8'), `${f} difere do app: rode node ferramentas/copiar-emblemas.mjs`);
  }
});

test('papel dos painéis: a cópia é igual à textura do app', () => {
  for (const [de, para] of PAPEIS) {
    assert.ok(readFileSync(join(DESTINO_PAPEL, para)).equals(readFileSync(join(ORIGEM_PAPEL, de))), `${para} difere do app: rode node ferramentas/copiar-emblemas.mjs`);
  }
});

test('emblemas: cada tema tem o seu ícone copiado', () => {
  for (const t of TEMAS) assert.ok(ARQUIVOS.includes(`${t.emblema}.svg`), t.chave);
});
