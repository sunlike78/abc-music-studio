import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks: {
          abcjs: ['abcjs'],
          tone: ['tone'],
          tonejmidi: ['@tonejs/midi'],
          lame: ['lamejs'],
        },
      },
    },
  },
  optimizeDeps: {
    include: ['abcjs', 'tone', '@tonejs/midi', 'lamejs'],
  },
  worker: {
    format: 'es',
  },
});
