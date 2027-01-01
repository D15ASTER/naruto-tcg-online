// Cloudflare Worker entrypoint for Naruto TCG Simulator Online PvP, Accounts & Admin Portal.
import { handleAdminRequest, handleGetAsset, handleGetProtectedArt, handleGetCustomCardImage, handleListCustomCards, handlePublicConfig, handleSubmitBug, isMaintenanceMode } from './admin';
import { authenticateRequest, handleDeleteMe, handleGetDecks, handlePutDecks, handleLeaderboard, handleMyMatches, handleChangeUsername, handleLogin, handleLogout, handleMe, handleRegister } from './auth';
import type { Env } from './cf-types';
import { getSignals, saveSignals } from './anti-alt';
import { handlePublicEvents } from './events';
import { handleIpaBeta } from './ipa-beta';
import { handleGameStatsReport } from './game-stats';
import { handleGetReplay, handleSaveSoloReplay } from './replays';
import { handleUserMessages } from './user-messages';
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
  return 'https://narutotcgonline.com';
}

function corsHeaders(request: Request): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': corsOrigin(request),
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',
  };
}

function json(request: Request, data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(request), ...(extraHeaders ?? {}) },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (request.method === 'GET' && pathname === '/health') {
      return json(request, { ok: true });
    }

    // ---- Auth Endpoints ----
    if (request.method === 'POST' && pathname === '/api/auth/register') {
      const res = await handleRegister(request, env);
      return json(request, res.body, res.status);
    }
    if (request.method === 'POST' && pathname === '/api/auth/login') {
      const res = await handleLogin(request, env);
      return json(request, res.body, res.status);
    }
    if (request.method === 'POST' && pathname === '/api/auth/logout') {
      const res = await handleLogout(request, env);
      return json(request, res.body, res.status);
    }
    if (request.method === 'GET' && pathname === '/api/auth/me') {
      const res = await handleMe(request, env);
      return json(request, res.body, res.status);
    }
    if (request.method === 'POST' && pathname === '/api/auth/username') {
      const res = await handleChangeUsername(request, env);
      return json(request, res.body, res.status);
    }
    if (request.method === 'DELETE' && pathname === '/api/auth/me') {
      const res = await handleDeleteMe(request, env);
      return json(request, res.body, res.status);
    }

    // ---- Public Config, Assets & Leaderboard ----
    if (request.method === 'GET' && pathname === '/api/public/config') {
      const res = await handlePublicConfig(request, env);
      return json(request, res.body, res.status, { 'Cache-Control': 'no-store' });
    }

    const protMatch = pathname.match(/^\/api\/protected-art\/([^/]+)$/);
    if (request.method === 'GET' && protMatch) {
      return handleGetProtectedArt(request, env, decodeURIComponent(protMatch[1]));
    }

    const assetMatch = pathname.match(/^\/api\/assets\/([^/]+)$/);
    if (request.method === 'GET' && assetMatch) {
      return handleGetAsset(env, decodeURIComponent(assetMatch[1]), corsHeaders(request));
    }

    if (request.method === 'GET' && pathname === '/api/events') {
      const res = await handlePublicEvents(env);
      return json(request, res.body, res.status, { 'Cache-Control': 'no-store' });
    }

    if (request.method === 'GET' && pathname === '/api/leaderboard') {
      const res = await handleLeaderboard(env);
      return json(request, res.body, res.status, { 'Cache-Control': 'public, max-age=15' });
    }

    if (request.method === 'GET' && pathname === '/api/decks') {
      const res = await handleGetDecks(request, env);
      return json(request, res.body, res.status, { 'Cache-Control': 'no-store' });
    }

    if (request.method === 'PUT' && pathname === '/api/decks') {
      const res = await handlePutDecks(request, env);
      return json(request, res.body, res.status, { 'Cache-Control': 'no-store' });
    }

    if (request.method === 'GET' && pathname === '/api/matches/me') {
      const res = await handleMyMatches(request, env);
      return json(request, res.body, res.status, { 'Cache-Control': 'no-store' });
    }

    if (request.method === 'GET' && pathname === '/api/custom-cards') {
      const body = await handleListCustomCards(request, env);
      return json(request, body, 200, { 'Cache-Control': 'no-store' });
    }

    const customCardImg = pathname.match(/^\/api\/custom-cards\/([^/]+)\/image$/);
    if (request.method === 'GET' && customCardImg) {
      return handleGetCustomCardImage(env, decodeURIComponent(customCardImg[1]));
    }

    if (request.method === 'POST' && pathname === '/api/bugs') {
      const res = await handleSubmitBug(request, env);
      return json(request, res.body, res.status);
    }

    if (request.method === 'POST' && pathname === '/api/game-stats') {
      const res = await handleGameStatsReport(request, env);
      return json(request, res.body, res.status);
    }

    if (request.method === 'POST' && pathname === '/api/replays/solo') {
      const res = await handleSaveSoloReplay(request, env);
      return json(request, res.body, res.status, { 'Cache-Control': 'no-store' });
    }

    const replayMatch = pathname.match(/^\/api\/replays\/([^/]+)$/);
    if (request.method === 'GET' && replayMatch) {
      const res = await handleGetReplay(request, env, decodeURIComponent(replayMatch[1]));
      return json(request, res.body, res.status, { 'Cache-Control': 'no-store' });
    }

    if (pathname === '/api/admin/ipa' || pathname.startsWith('/api/ipa-beta/')) {
      const res = await handleIpaBeta(request, env, url, corsHeaders(request));
      if (res) return res;
    }

    // ---- Admin Portal API ----
    if (pathname.startsWith('/api/admin/')) {
      const res = await handleAdminRequest(request, env, pathname);
      if (res) return json(request, res.body, res.status);
    }

    if (pathname === '/api/messages' || pathname.startsWith('/api/messages/')) {
      const res = await handleUserMessages(request, env, pathname);
      return json(request, res.body, res.status, { 'Cache-Control': 'no-store' });
    }

    // ---- Online PvP (Auth-gated + Maintenance Mode) ----
    if (request.method === 'POST' && pathname === '/api/rooms') {
      const auth = await authenticateRequest(env, request, { touchLastSeen: true });
      if (!auth.ok) return json(request, { error: auth.error }, auth.status);
      if (auth.user.role !== 'admin' && (await isMaintenanceMode(env.DB))) {
        return json(request, { error: 'Online PvP is currently paused for maintenance' }, 503);
      }
      return json(request, { code: generateRoomCode() });
    }

    // Read-only lobby of players currently waiting in Quick Match (auth-gated like the rest of Online PvP).
    if (request.method === 'GET' && pathname === '/api/queues') {
      const auth = await authenticateRequest(env, request, { touchLastSeen: true });
      if (!auth.ok) return json(request, { error: auth.error }, auth.status);
      const stub = env.MATCHMAKER.get(env.MATCHMAKER.idFromName('global'));
      const res = await stub.fetch(new Request('https://matchmaker/internal/queues?except=' + encodeURIComponent(auth.user.id)));
      const lobby = (await res.json()) as Record<string, unknown>;
      // onlineCount = signed-in accounts active in the last 5 min (same real metric as the admin dashboard).
      const online = await env.DB.prepare('SELECT COUNT(*) AS c FROM users WHERE last_seen_at >= ?').bind(Date.now() - 5 * 60_000).first<{ c: number }>().catch(() => null);
      return json(request, { ...lobby, ...(online ? { onlineCount: Number(online.c) } : {}) }, res.status, { 'Cache-Control': 'no-store' });
    }

    if (request.method === 'GET' && pathname === '/ws/queue') {
      const auth = await authenticateRequest(env, request, { touchLastSeen: true, allowQueryToken: true });
      if (!auth.ok) return json(request, { error: auth.error }, auth.status);
      if (auth.user.role !== 'admin' && (await isMaintenanceMode(env.DB))) {
        return json(request, { error: 'Online PvP is currently paused for maintenance' }, 503);
      }
      await saveSignals(env.DB, auth.user.id, await getSignals(request));
      const stub = env.MATCHMAKER.get(env.MATCHMAKER.idFromName('global'));
      const headers = new Headers(request.headers);
      headers.set('X-User-Id', auth.user.id);
      headers.set('X-User-Name', auth.user.username);
      headers.set('X-User-Dev', auth.user.role === 'admin' ? '1' : '0');
      headers.set('X-User-Elo', String(auth.user.elo ?? 1000));
      return stub.fetch(new Request(request.url, { method: request.method, headers }));
    }

    const roomMatch = pathname.match(/^\/ws\/room\/([^/]+)$/);
    if (request.method === 'GET' && roomMatch) {
      const auth = await authenticateRequest(env, request, { touchLastSeen: true, allowQueryToken: true });
      if (!auth.ok) return json(request, { error: auth.error }, auth.status);
      if (auth.user.role !== 'admin' && (await isMaintenanceMode(env.DB))) {
        return json(request, { error: 'Online PvP is currently paused for maintenance' }, 503);
      }
      const code = normalizeRoomCode(decodeURIComponent(roomMatch[1]));
      if (!code) return json(request, { error: 'Invalid room code (must be 4 letters/digits)' }, 400);
      await saveSignals(env.DB, auth.user.id, await getSignals(request));
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      const headers = new Headers(request.headers);
      headers.set('X-Room-Code', code);
      headers.set('X-User-Id', auth.user.id);
      headers.set('X-User-Name', auth.user.username);
      headers.set('X-User-Dev', auth.user.role === 'admin' ? '1' : '0');
      return stub.fetch(new Request(request.url, { method: request.method, headers }));
    }

    return json(request, { error: 'Not found' }, 404);
  },
};
