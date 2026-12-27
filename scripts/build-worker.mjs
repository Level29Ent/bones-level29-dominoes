import { build } from 'vite';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
await build({
  configFile: false,
  root,
  logLevel: 'warn',
  build: {
    outDir: resolve(root, 'dist/worker'),
    emptyOutDir: true,
    target: 'es2022',
    minify: false,
    lib: {
      entry: resolve(root, 'worker/index.ts'),
      formats: ['es'],
      fileName: () => 'index.js',
    },
    rollupOptions: { output: { codeSplitting: false } },
  },
});
