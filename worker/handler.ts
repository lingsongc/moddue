// Routes the Worker's `/api/*` requests and adds the CORS headers that let the Android app call them cross-origin.
// Static assets serve every other path without reaching this code.
import { deviceIdHeader, levelHeader, schoolHeader } from '../src/shared/features/timetable/parsingContract';
import { parseTimetable, type ParsingDeps } from './parseTimetable';

// Capacitor serves the Android app from this origin.
const allowedOrigins = new Set(['https://localhost']);

export async function handleRequest(request: Request, parsingDeps: () => ParsingDeps): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
  const cors = corsHeaders(request.headers.get('Origin'));
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...cors,
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': `Content-Type, ${deviceIdHeader}, ${levelHeader}, ${schoolHeader}`,
        'Access-Control-Max-Age': '86400',
      },
    });
  }
  const response = pathname === '/api/parse-timetable'
    ? await parseTimetable(request, parsingDeps())
    : Response.json({ error: 'not_found' }, { status: 404 });
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(cors)) headers.set(name, value);
  return new Response(response.body, { status: response.status, headers });
}

function corsHeaders(origin: string | null): Record<string, string> {
  return origin && allowedOrigins.has(origin)
    ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
    : { Vary: 'Origin' };
}
