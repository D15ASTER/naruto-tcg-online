// Private, one-time Creator messages for individual accounts.
import { authenticateRequest } from './auth';
import type { Env } from './cf-types';

type Out = { status: number; body: Record<string, unknown> };
const bad = (error: string, status = 400): Out => ({ status, body: { error } });

export async function handleUserMessages(request: Request, env: Env, pathname: string): Promise<Out> {
  const auth = await authenticateRequest(env, request, { touchLastSeen: false });
  if (!auth.ok) return bad(auth.error, auth.status);

  if (request.method === 'GET' && pathname === '/api/messages') {
    const res = await env.DB.prepare(
      'SELECT id, title, body, sender, created_at FROM user_messages WHERE user_id = ? AND seen_at IS NULL ORDER BY created_at, rowid',
    ).bind(auth.user.id).all();
    return { status: 200, body: { messages: res.results ?? [] } };
  }

  const m = pathname.match(/^\/api\/messages\/([^/]+)\/seen$/);
  if (request.method === 'POST' && m) {
    const id = m[1];
    const row = await env.DB.prepare('SELECT id FROM user_messages WHERE id = ? AND user_id = ?').bind(id, auth.user.id).first();
    if (!row) return bad('Message not found', 404);
    await env.DB.prepare('UPDATE user_messages SET seen_at = COALESCE(seen_at, ?) WHERE id = ? AND user_id = ?')
      .bind(Date.now(), id, auth.user.id).run();
    return { status: 200, body: { ok: true } };
  }
  return bad('Not found', 404);
}

// Called only after handleAdminRequest verifies admin access.
export async function handleCreateUserMessage(request: Request, env: Env): Promise<Out> {
  let p: Record<string, unknown>;
  try {
    const raw = (await request.json()) as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('Invalid JSON');
    p = raw as Record<string, unknown>;
  } catch {
    return bad('Invalid JSON');
  }

  const byId = p.userId !== undefined;
  if (byId === (p.username !== undefined)) return bad('Provide either a username or a user ID');
  const target = byId ? p.userId : p.username;
  if (typeof target !== 'string' || !target.trim() || target.length > 100) return bad('Invalid recipient');
  if (typeof p.title !== 'string' || !p.title.trim() || p.title.trim().length > 120) return bad('Title must be 1-120 characters');
  if (typeof p.body !== 'string' || !p.body.trim() || p.body.trim().length > 2000) return bad('Message must be 1-2000 characters');

  const user = await (byId
    ? env.DB.prepare('SELECT id, username FROM users WHERE id = ?').bind(target.trim())
    : env.DB.prepare('SELECT id, username FROM users WHERE username_lower = ?').bind(target.trim().replace(/^@/, '').toLowerCase())
  ).first<{ id: string; username: string }>();
  if (!user) return bad('User not found', 404);

  const id = crypto.randomUUID();
  const createdAt = Date.now();
  await env.DB.prepare(
    "INSERT INTO user_messages (id, user_id, title, body, sender, created_at, seen_at) VALUES (?, ?, ?, ?, 'Creator', ?, NULL)",
  ).bind(id, user.id, p.title.trim(), p.body.trim(), createdAt).run();
  return { status: 201, body: { ok: true, id, userId: user.id, username: user.username } };
}
