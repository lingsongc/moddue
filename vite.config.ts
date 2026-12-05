// Vite build and dev-server settings, including the cross-origin isolation headers SQLite OPFS needs.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// The Google sign-in helper must not be cross-origin isolated, or Google's popup cannot report back to it.
const helperHeaders = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Cross-Origin-Embedder-Policy': 'unsafe-none',
  'Cache-Control': 'no-store',
};
const isHelperRequest = (url = '') => url.split(/[?#]/)[0].endsWith('/connect.html');

function signInHelperHeaders(): Plugin {
  return {
    name: 'sign-in-helper-headers',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!isHelperRequest(request.url)) { next(); return; }
        void readFile(fileURLToPath(new URL('./connect.html', import.meta.url)), 'utf8')
          .then(html => server.transformIndexHtml(request.url!, html))
          .then(html => { response.writeHead(200, helperHeaders); response.end(html); })
          .catch(next);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!isHelperRequest(request.url)) { next(); return; }
        void readFile(fileURLToPath(new URL('./dist/connect.html', import.meta.url)), 'utf8')
          .then(html => { response.writeHead(200, helperHeaders); response.end(html); })
          .catch(next);
      });
    },
  };
}

export default defineConfig(({ command }) => ({
  // The web app lives at /app/. Builds use relative URLs so the same output also runs from Capacitor's root.
  base: command === 'serve' ? '/app/' : './',
  plugins: [react(), signInHelperHeaders()],
  build: {
    // The oldest engines with native Uint8Array base64 and hex; Android enforces the same floor.
    target: ['chrome140', 'edge140', 'firefox133', 'safari18.2'],
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        connect: fileURLToPath(new URL('./connect.html', import.meta.url)),
      },
    },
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
