import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths work both on a custom domain and under a project folder.
  base: './',
  worker: { format: 'es' },
  build: {
    rolldownOptions: { input: ['index.html', 'scoreboard.html'] },
    // just-bash is about 1.3 MB before compression, and the worker is one inlined file.
    chunkSizeWarningLimit: 3_000,
  },
});
