import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// GitHub Pages serves the app from /<repository>/; the workflow sets BASE_PATH.
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  base,
  plugins: [react()],
  worker: { format: 'es' },
  // Transformers.js ships its own ONNX runtime; let Vite load it as-is.
  optimizeDeps: { exclude: ['@huggingface/transformers'] },
  server: { port: 5173, strictPort: true },
  test: { include: ['src/**/*.test.ts'] },
});
