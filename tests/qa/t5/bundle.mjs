// Bundle the determinism probe into one IIFE (global T5) for Node, Chromium and WebKit.
import { build } from 'vite';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
await build({
  configFile: false,
  logLevel: 'warn',
  build: {
    outDir: `${here}/out`,
    emptyOutDir: true,
    minify: false,
    lib: {
      entry: `${here}/determinism-entry.ts`,
      name: 'T5',
      formats: ['iife'],
      fileName: () => 'determinism.js',
    },
  },
});
