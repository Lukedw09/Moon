import { defineConfig } from 'vite';

// Relative asset URLs so the same build works at the domain root and under /moon/.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
});
