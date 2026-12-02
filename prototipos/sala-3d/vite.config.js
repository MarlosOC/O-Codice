import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5173 },
  // o three.js sozinho passa de 500 kB; num protótipo local isso não importa
  build: { chunkSizeWarningLimit: 1000 },
});
