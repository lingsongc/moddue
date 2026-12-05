// Vite build and dev-server settings, including the cross-origin isolation headers SQLite OPFS needs.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command }) => ({
  // The web app lives at /app/. Builds use relative URLs so the same output also runs from Capacitor's root.
  base: command === 'serve' ? '/app/' : './',
  plugins: [react()],
  build: {
    // The oldest engines with native Uint8Array base64 and hex; Android enforces the same floor.
    target: ['chrome140', 'edge140', 'firefox133', 'safari18.2'],
  },
  resolve: {
    // Explicit initialization keeps Automerge WASM failures inside the local save boundary.
    alias: [{ find: /^@automerge\/automerge$/, replacement: '@automerge/automerge/slim' }],
  },
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  optimizeDeps: {
    exclude: ['@sqlite.org/sqlite-wasm'],
  },
  worker: {
    format: 'es',
  },
}));
