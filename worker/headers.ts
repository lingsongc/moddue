// Response headers for the web view, shared by the Vite servers and the `_headers` file that the Cloudflare Worker's
// static assets apply on app.moddue.com.

// SQLite's OPFS storage only works on a cross-origin isolated page.
export const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

// The Google sign-in helper must not be cross-origin isolated, or Google's popup cannot report back to it.
export const helperHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Cross-Origin-Embedder-Policy': 'unsafe-none',
  'Cache-Control': 'no-store',
};

export const helperPath = '/connect.html';

// Rules apply in order, so the helper's rule first detaches what the catch-all rule and the defaults added.
export function staticAssetHeaders(): string {
  const lines = (headers: Record<string, string>) => Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`);
  return [
    '/*',
    ...lines(isolationHeaders),
    '',
    helperPath,
    ...Object.keys(helperHeaders).map(name => `  ! ${name}`),
    ...lines(helperHeaders),
    '',
  ].join('\n');
}
