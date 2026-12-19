// Cloudflare Worker entrypoint for Naruto TCG Simulator Online PvP.
import type { Env } from './cf-types';
import { MatchmakerDO, generateRoomCode, normalizeRoomCode } from './matchmaker';
import { RoomDO } from './room';

export { MatchmakerDO, RoomDO };

const ALLOWED_ORIGINS = new Set([
  'https://d15aster.github.io',
  'https://narutotcgonline.com',
  'https://www.narutotcgonline.com',
]);

function corsOrigin(request: Request): string {
  const origin = request.headers.get('Origin') ?? '';
  if (ALLOWED_ORIGINS.has(origin)) return origin;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return origin;
  return 'https://d15aster.github.io';
}

function corsHeaders(request: Request): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': corsOrigin(request),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}

function json(request: Request, data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(request) },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (request.method === 'GET' && url.pathname === '/health') {
      return json(request, { ok: true });
    }

    if (request.method === 'POST' && url.pathname === '/api/rooms') {
      return json(request, { code: generateRoomCode() });
    }

    if (request.method === 'GET' && url.pathname === '/ws/queue') {
      const stub = env.MATCHMAKER.get(env.MATCHMAKER.idFromName('global'));
      return stub.fetch(request);
    }

    const roomMatch = url.pathname.match(/^\/ws\/room\/([^/]+)$/);
    if (request.method === 'GET' && roomMatch) {
      const code = normalizeRoomCode(decodeURIComponent(roomMatch[1]));
      if (!code) return json(request, { error: 'Invalid room code (must be 4 letters/digits)' }, 400);
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      const headers = new Headers(request.headers);
      headers.set('X-Room-Code', code);
      return stub.fetch(new Request(request.url, { method: request.method, headers }));
    }

    return json(request, { error: 'Not found' }, 404);
  },
};
