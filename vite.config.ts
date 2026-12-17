import { defineConfig } from 'vite';

function page(name: string): string {
  return new URL(name, import.meta.url).pathname;
}

// Relative asset URLs so the same build works at the domain root and under /moon/.
// Each page is a real HTML file so /home and /soil survive a refresh on static hosting.
export default defineConfig({
  appType: 'mpa',
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    rollupOptions: {
      input: {
        main: page('index.html'),
        home: page('home/index.html'),
        soil: page('soil/index.html'),
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
});
