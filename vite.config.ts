// Vite build and dev-server settings for the web view (default mode) and the app view (`--mode app`), including the
// cross-origin isolation headers SQLite OPFS needs.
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
const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

function signInHelperHeaders(): Plugin {
  return {
    name: 'sign-in-helper-headers',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!isHelperRequest(request.url)) { next(); return; }
        void readFile(fromRoot('./connect.html'), 'utf8')
          .then(html => server.transformIndexHtml(request.url!, html))
          .then(html => { response.writeHead(200, helperHeaders); response.end(html); })
          .catch(next);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!isHelperRequest(request.url)) { next(); return; }
        void readFile(fromRoot('./dist/web/connect.html'), 'utf8')
          .then(html => { response.writeHead(200, helperHeaders); response.end(html); })
          .catch(next);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // The app view has its own root and output so its build holds only what the Android app bundles.
  const app = mode === 'app';
  const input: Record<string, string> = app
    ? { main: fromRoot('./src/app/index.html') }
    : { main: fromRoot('./index.html'), connect: fromRoot('./connect.html') };
  return {
    root: app ? fromRoot('./src/app') : fromRoot('.'),
    publicDir: fromRoot('./public'),
    envDir: fromRoot('.'),
    // The web app is served from the root of its own origin, as is Capacitor's bundle.
    base: '/',
    // Only the web view signs in through the helper page; Android uses the native plugin.
    plugins: app ? [react()] : [react(), signInHelperHeaders()],
    build: {
      // The oldest engines with native Uint8Array base64 and hex; Android enforces the same floor.
      target: ['chrome140', 'edge140', 'firefox133', 'safari18.2'],
      outDir: fromRoot(app ? './dist/app' : './dist/web'),
      emptyOutDir: true,
      rollupOptions: {
        input,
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
  };
});
