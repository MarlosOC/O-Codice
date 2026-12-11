import { defineConfig } from 'vite';
import { rmSync } from 'node:fs';
import { join } from 'node:path';

// public/usuario/ guarda a cópia dos dados reais (?dados=usuario, só no servidor de
// desenvolvimento). O Vite copia public/ inteira para o build; esta pasta nunca pode ir junto,
// muito menos para dentro do app.
const semDadosDoUsuario = {
  name: 'sem-dados-do-usuario',
  apply: 'build',
  writeBundle(opcoes) {
    rmSync(join(opcoes.dir, 'usuario'), { recursive: true, force: true });
  },
};

export default defineConfig({
  base: './',
  server: { port: 5173 },
  plugins: [semDadosDoUsuario],
  // o three.js sozinho passa de 500 kB; num protótipo local isso não importa
  build: { chunkSizeWarningLimit: 1000 },
});
