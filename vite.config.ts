// Vite build and dev-server settings for the web view (default mode) and the app view (`--mode app`), including the
// cross-origin isolation headers SQLite OPFS needs (also written to the `_headers` file the Cloudflare Worker's static
// assets apply) and the web view's service worker, which keeps the built app on the device so it opens offline.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// SQLite's OPFS storage only works on a cross-origin isolated page.
const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

// The Google sign-in and Drive picker helpers must not be cross-origin isolated: Google's popup could not report back to
// the first, nor its embedded picker load in the second.
const helperHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Cross-Origin-Embedder-Policy': 'unsafe-none',
  'Cache-Control': 'no-store',
};

const helperPages = ['connect.html', 'pick.html'];

// Rules apply in order, so each helper's rule first detaches what the catch-all rule and the defaults added.
function staticAssetHeaders(): string {
  const lines = (headers: Record<string, string>) => Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`);
  return [
    '/*',
    ...lines(isolationHeaders),
    '',
    ...helperPages.flatMap(page => [`/${page}`, ...Object.keys(helperHeaders).map(name => `  ! ${name}`), ...lines(helperHeaders), '']),
  ].join('\n');
}

const helperResponseHeaders = { 'Content-Type': 'text/html; charset=utf-8', ...helperHeaders };
const helperFor = (url = '') => helperPages.find(page => url.split(/[?#]/)[0] === `/${page}`);
const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

function helperPageHeaders(): Plugin {
  return {
    name: 'helper-page-headers',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const page = helperFor(request.url);
        if (!page) { next(); return; }
        void readFile(fromRoot(`./${page}`), 'utf8')
          .then(html => server.transformIndexHtml(request.url!, html))
          .then(html => { response.writeHead(200, helperResponseHeaders); response.end(html); })
          .catch(next);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        const page = helperFor(request.url);
        if (!page) { next(); return; }
        void readFile(fromRoot(`./dist/web/${page}`), 'utf8')
          .then(html => { response.writeHead(200, helperResponseHeaders); response.end(html); })
          .catch(next);
      });
    },
  };
}

// The Cloudflare Worker's static assets read this file to send the same headers as the Vite servers.
function hostingHeaders(): Plugin {
  return {
    name: 'hosting-headers',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: staticAssetHeaders() });
    },
  };
}

// The Android app bundles its files, so only the web view needs this. A new version waits until the user reloads from
// its notice, or every tab closes. The helper pages are left to the network, since they only work online.
function offlineShell() {
  return VitePWA({
    registerType: 'prompt',
    injectRegister: false,
    manifest: false,
    workbox: {
      globPatterns: ['**/*.{js,css,html,wasm,woff2,svg,png,ico}'],
      // The PDF engine also ships its worker for Node and for pages on another origin, about 2 MB Moddue never loads.
      globIgnores: [...helperPages, '**/inline-transport-*.js', '**/embedpdf-worker.source-*.js'],
      // SQLite and Automerge ship WebAssembly files of a few megabytes.
      maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
      navigateFallback: '/index.html',
      navigateFallbackDenylist: [/^\/(connect|pick)\.html/],
      cleanupOutdatedCaches: true,
      // SQLite starts its OPFS worker with a ?vfs= parameter that the worker reads from its own address, so the worker is
      // also stored under each address it is started with.
      manifestTransforms: [entries => ({
        manifest: entries.flatMap(entry => /sqlite3-opfs-async-proxy/.test(entry.url)
          ? [entry, ...['opfs', 'opfs-wl'].map(vfs => ({ ...entry, url: `${entry.url}?vfs=${vfs}` }))]
          : [entry]),
        warnings: [],
      })],
    },
  });
}

export default defineConfig(({ mode }) => {
  // The app view has its own root and output so its build holds only what the Android app bundles.
  const app = mode === 'app';
  const input: Record<string, string> = app
    ? { main: fromRoot('./src/app/index.html') }
    : { main: fromRoot('./index.html'), connect: fromRoot('./connect.html'), pick: fromRoot('./pick.html') };
  return {
    root: app ? fromRoot('./src/app') : fromRoot('.'),
    publicDir: fromRoot('./public'),
    envDir: fromRoot('.'),
    // The web app is served from the root of its own origin, as is Capacitor's bundle.
    base: '/',
    // Only the web view uses the helper pages; Android uses the native plugin.
    plugins: app ? [react()] : [react(), helperPageHeaders(), hostingHeaders(), offlineShell()],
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
      headers: isolationHeaders,
    },
    preview: {
      headers: isolationHeaders,
    },
    optimizeDeps: {
      exclude: ['@sqlite.org/sqlite-wasm'],
    },
    worker: {
      format: 'es',
    },
  };
});
