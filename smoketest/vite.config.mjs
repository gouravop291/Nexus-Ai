import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  root: resolve(process.cwd()),
  logLevel: 'silent',
  build: {
    outDir: 'smoketest/out',
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(process.cwd(), 'smoketest/entry.tsx'),
      output: {
        format: 'iife',
        entryFileNames: 'bundle.iife.js',
        inlineDynamicImports: true,
      },
    },
  },
});
