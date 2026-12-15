// Cloudflare Worker for app.moddue.com. Static assets serve the web view without running this code; it only answers
// `/api/*` requests, where the timetable parsing request will live, and lets the Android app call them cross-origin.

// Capacitor serves the Android app from this origin.
const allowedOrigins = new Set(['https://localhost']);

export default {
  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    const cors = corsHeaders(request.headers.get('Origin'));
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          'Access-Control-Allow-Methods': 'POST',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
        },
      });
    }
    return Response.json({ error: 'not_found' }, { status: 404, headers: cors });
  },
};

function corsHeaders(origin: string | null): Record<string, string> {
  return origin && allowedOrigins.has(origin)
    ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
    : { Vary: 'Origin' };
}
