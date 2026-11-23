import { defineConfig } from 'vite';

// Bundles src/core as one IIFE script, the shape the Background Runner loads.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist-core',
    emptyOutDir: true,
    lib: {
      entry: 'src/core/index.ts',
      formats: ['iife'],
      name: 'FeedReaderCore',
      fileName: () => 'core.js',
    },
  },
});
