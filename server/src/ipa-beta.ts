import { authenticateRequest, generateSessionToken, hashToken } from './auth';
import type { Env } from './cf-types';

const ISSUER = 'https://token.actions.githubusercontent.com';
const AUDIENCE = 'naruto-tcg-ipa-beta';
const WORKFLOW = 'D15ASTER/naruto-tcg-ios/.github/workflows/build-ipa.yml@refs/heads/main';
const CHUNK_BYTES = 1_080_000;
const MAX_CHUNKS = 20;
const TICKET_TTL = 30 * 60_000;

type Jwk = { kty?: string; n?: string; e?: string; kid?: string };
type Claims = Record<string, unknown>;
interface Metadata {
  version: string;
  build: string;
  builtAt: string;
  notes: string[];
  size: number;
  chunks: number;
}

let tablesReady = false;
let jwks: { at: number; keys: Jwk[] } | null = null;

async function ensureTables(env: Env): Promise<void> {
  if (tablesReady) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS ipa_beta_chunks (
      build_id TEXT NOT NULL, idx INTEGER NOT NULL, data TEXT NOT NULL,
      size INTEGER NOT NULL, created_at INTEGER NOT NULL, published INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (build_id, idx))`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS ipa_beta_latest (
      slot INTEGER PRIMARY KEY CHECK (slot = 1), build_id TEXT NOT NULL,
      run_id INTEGER NOT NULL, run_attempt INTEGER NOT NULL, metadata TEXT NOT NULL)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS ipa_beta_tickets (
      token_hash TEXT PRIMARY KEY, build_id TEXT NOT NULL,
      session_hash TEXT NOT NULL, expires_at INTEGER NOT NULL)`),
  ]);
  tablesReady = true;
}

function decode(value: string): Uint8Array<ArrayBuffer> {
  const bin = atob(value);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeUrl(value: string): Uint8Array<ArrayBuffer> {
  return decode(value.replace(/-/g, '+').replace(/_/g, '/'));
}

async function readText(request: Request, max: number): Promise<string | null> {
  if (Number(request.headers.get('Content-Length') || 0) > max || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

async function verifyWorkflow(request: Request): Promise<Claims | null> {
  const token = /^Bearer (\S+)$/i.exec(request.headers.get('Authorization') || '')?.[1];
  if (!token || token.length > 12000) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const header = JSON.parse(new TextDecoder().decode(decodeUrl(parts[0]))) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || !header.kid) return null;

    if (!jwks || Date.now() - jwks.at > 10 * 60_000 || !jwks.keys.some((k) => k.kid === header.kid)) {
      const res = await fetch(ISSUER + '/.well-known/jwks');
      if (!res.ok) return null;
      const data = await res.json() as { keys: Jwk[] };
      jwks = { at: Date.now(), keys: data.keys };
    }
    const jwk = jwks.keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey(
      'jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'],
    );
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5', key, decodeUrl(parts[2]),
      new TextEncoder().encode(parts[0] + '.' + parts[1]),
    );
    if (!valid) return null;

    const c = JSON.parse(new TextDecoder().decode(decodeUrl(parts[1]))) as Claims;
    const now = Date.now() / 1000;
    if (c.iss !== ISSUER || c.aud !== AUDIENCE ||
        typeof c.exp !== 'number' || c.exp <= now ||
        typeof c.nbf !== 'number' || c.nbf > now + 60 ||
        c.repository !== 'D15ASTER/naruto-tcg-ios' ||
        String(c.repository_id) !== '1518517865' ||
        String(c.repository_owner_id) !== '225339398' ||
        c.ref !== 'refs/heads/main' ||
        c.workflow_ref !== WORKFLOW ||
        c.event_name !== 'workflow_dispatch') return null;

    const run = Number(c.run_id);
    const attempt = Number(c.run_attempt);
    if (!Number.isSafeInteger(run) || run <= 0 || !Number.isSafeInteger(attempt) || attempt <= 0) return null;
    return c;
  } catch {
    return null;
  }
}

function filename(m: Pick<Metadata, 'version' | 'build'>): string {
  return `NarutoTCG-${m.version}-b${m.build}-unsigned.ipa`;
}

function parseMetadata(value: unknown): Metadata | null {
  if (!value || typeof value !== 'object') return null;
  const m = value as Record<string, unknown>;
  const safe = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9._-]{1,32}$/.test(v);
  if (!safe(m.version) || !safe(m.build) ||
      typeof m.builtAt !== 'string' || !Number.isFinite(Date.parse(m.builtAt)) ||
      !Array.isArray(m.notes) || m.notes.length > 20 ||
      !m.notes.every((n) => typeof n === 'string' && n.length <= 500) ||
      !Number.isSafeInteger(m.size) || (m.size as number) < 4 ||
      (m.size as number) > CHUNK_BYTES * MAX_CHUNKS ||
      m.chunks !== Math.ceil((m.size as number) / CHUNK_BYTES)) return null;
  return {
    version: m.version, build: m.build, builtAt: new Date(m.builtAt).toISOString(),
    notes: m.notes as string[], size: m.size as number, chunks: m.chunks as number,
  };
}

export async function handleIpaBeta(
  request: Request, env: Env, url: URL, cors: Record<string, string>,
): Promise<Response | null> {
  const path = url.pathname;
  const isAdmin = path === '/api/admin/ipa';
  const isPublish = path === '/api/ipa-beta/publish';
  const isDownload = path.startsWith('/api/ipa-beta/download/');
  if (!isAdmin && !isPublish && !isDownload) return null;

  const headers: Record<string, string> = {
    ...cors,
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex',
  };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { ...headers, 'Content-Type': 'application/json' },
  });

  try {
    if (isPublish) {
      if (request.method !== 'PUT' && request.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
      const claims = await verifyWorkflow(request);
      if (!claims) return reply({ error: 'Unauthorized publisher' }, 401);
      const runId = Number(claims.run_id);
      const attempt = Number(claims.run_attempt);
      const id = url.searchParams.get('id') || '';
      if (!/^[a-f0-9-]{36}$/.test(id)) return reply({ error: 'Invalid upload id' }, 400);
      await ensureTables(env);
      const now = Date.now();

      if (request.method === 'PUT') {
        const indexText = url.searchParams.get('index') || '';
        if (!/^\d+$/.test(indexText) || Number(indexText) >= MAX_CHUNKS) return reply({ error: 'Invalid chunk index' }, 400);
        const index = Number(indexText);
        const data = await readText(request, (CHUNK_BYTES / 3) * 4);
        if (!data || data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
          return reply({ error: 'Invalid chunk' }, 400);
        }
        const size = data.length / 4 * 3 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0);
        if (size > CHUNK_BYTES) return reply({ error: 'Chunk too large' }, 413);

        const statements = [
          env.DB.prepare(`INSERT INTO ipa_beta_chunks (build_id, idx, data, size, created_at)
            SELECT ?, ?, ?, ?, ?
            WHERE NOT EXISTS (SELECT 1 FROM ipa_beta_latest WHERE build_id = ?)
              AND NOT EXISTS (SELECT 1 FROM ipa_beta_chunks WHERE build_id = ? AND published = 1)
            ON CONFLICT(build_id, idx) DO UPDATE SET
              data = excluded.data, size = excluded.size, created_at = excluded.created_at`)
            .bind(id, index, data, size, now, id, id),
        ];
        if (index === 0) {
          statements.push(env.DB.prepare(
            'DELETE FROM ipa_beta_chunks WHERE published = 0 AND created_at < ?',
          ).bind(now - 60 * 60_000));
        }
        const results = await env.DB.batch(statements);
        if (!results[0].meta || Number((results[0].meta as Record<string, unknown>).changes) !== 1) {
          return reply({ error: 'Upload is already published' }, 409);
        }
        return reply({ ok: true });
      }

      const body = await readText(request, 64000);
      let parsed: unknown = null;
      try { parsed = body ? JSON.parse(body) : null; } catch { /* rejected below */ }
      const meta = parseMetadata(parsed);
      if (!meta) return reply({ error: 'Invalid IPA metadata' }, 400);

      const [stats, first] = await Promise.all([
        env.DB.prepare(`SELECT COUNT(*) AS n, MIN(idx) AS lo, MAX(idx) AS hi, COALESCE(SUM(size), 0) AS total
          FROM ipa_beta_chunks WHERE build_id = ?`).bind(id)
          .first<{ n: number; lo: number; hi: number; total: number }>(),
        env.DB.prepare('SELECT substr(data, 1, 8) AS prefix FROM ipa_beta_chunks WHERE build_id = ? AND idx = 0')
          .bind(id).first<{ prefix: string }>(),
      ]);
      if (!stats || stats.n !== meta.chunks || stats.lo !== 0 || stats.hi !== meta.chunks - 1 ||
          stats.total !== meta.size || !first || !decode(first.prefix).every((b, i) => i >= 4 || b === [80, 75, 3, 4][i])) {
        return reply({ error: 'IPA upload is incomplete or invalid' }, 400);
      }

      await env.DB.batch([
        env.DB.prepare(`INSERT INTO ipa_beta_latest (slot, build_id, run_id, run_attempt, metadata)
          SELECT 1, ?, ?, ?, ?
          WHERE (SELECT COUNT(*) FROM ipa_beta_chunks WHERE build_id = ?) = ?
          ON CONFLICT(slot) DO UPDATE SET
            build_id = excluded.build_id, run_id = excluded.run_id,
            run_attempt = excluded.run_attempt, metadata = excluded.metadata
          WHERE excluded.run_id > ipa_beta_latest.run_id
             OR (excluded.run_id = ipa_beta_latest.run_id AND excluded.run_attempt >= ipa_beta_latest.run_attempt)`)
          .bind(id, runId, attempt, JSON.stringify(meta), id, meta.chunks),
        env.DB.prepare('UPDATE ipa_beta_chunks SET published = 1 WHERE build_id = (SELECT build_id FROM ipa_beta_latest WHERE slot = 1) AND published = 0'),
        env.DB.prepare(`DELETE FROM ipa_beta_chunks
          WHERE build_id <> (SELECT build_id FROM ipa_beta_latest WHERE slot = 1)
            AND (published = 1 OR build_id = ? OR created_at < ?)`)
          .bind(id, now - 60 * 60_000),
      ]);
      const latest = await env.DB.prepare('SELECT build_id FROM ipa_beta_latest WHERE slot = 1').first<{ build_id: string }>();
      if (latest?.build_id !== id) return reply({ error: 'A newer IPA has already been published' }, 409);
      return reply({ ok: true });
    }

    if (request.method !== 'GET') return reply({ error: 'Method not allowed' }, 405);

    if (isAdmin) {
      const auth = await authenticateRequest(env, request);
      if (!auth.ok) return reply({ error: auth.error }, auth.status);
      if (auth.user.role !== 'admin') return reply({ error: 'Admin access required' }, 403);
      await ensureTables(env);
      const latest = await env.DB.prepare('SELECT build_id, metadata FROM ipa_beta_latest WHERE slot = 1')
        .first<{ build_id: string; metadata: string }>();
      if (!latest) return reply({ ipa: null });
      const meta = JSON.parse(latest.metadata) as Metadata;
      const ticket = generateSessionToken();
      const now = Date.now();
      await env.DB.batch([
        env.DB.prepare('DELETE FROM ipa_beta_tickets WHERE expires_at <= ? OR build_id <> ?').bind(now, latest.build_id),
        env.DB.prepare('INSERT INTO ipa_beta_tickets (token_hash, build_id, session_hash, expires_at) VALUES (?, ?, ?, ?)')
          .bind(await hashToken(ticket), latest.build_id, auth.tokenHash, now + TICKET_TTL),
      ]);
      return reply({
        ipa: { ...meta, filename: filename(meta) },
        downloadPath: `/api/ipa-beta/download/${filename(meta)}?ticket=${encodeURIComponent(ticket)}`,
      });
    }

    const ticket = url.searchParams.get('ticket') || '';
    if (!ticket || ticket.length > 200) return reply({ error: 'Authentication required' }, 401);
    await ensureTables(env);
    const now = Date.now();
    const row = await env.DB.prepare(`SELECT l.build_id, l.metadata
      FROM ipa_beta_tickets t
      JOIN ipa_beta_latest l ON l.slot = 1 AND l.build_id = t.build_id
      JOIN sessions s ON s.token_hash = t.session_hash
      JOIN users u ON u.id = s.user_id
      WHERE t.token_hash = ? AND t.expires_at > ? AND s.expires_at > ?
        AND u.role = 'admin' AND u.banned = 0`)
      .bind(await hashToken(ticket), now, now).first<{ build_id: string; metadata: string }>();
    if (!row) return reply({ error: 'Download link expired or replaced. Reopen IPA Beta to download the latest file.' }, 403);

    const meta = JSON.parse(row.metadata) as Metadata;
    let index = 0;
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const chunk = await env.DB.prepare('SELECT data FROM ipa_beta_chunks WHERE build_id = ? AND idx = ?')
            .bind(row.build_id, index).first<{ data: string }>();
          if (!chunk) throw new Error('IPA was replaced during download');
          controller.enqueue(decode(chunk.data));
          index++;
          if (index === meta.chunks) controller.close();
        } catch (error) {
          controller.error(error);
        }
      },
    });
    return new Response(stream, {
      status: 200,
      headers: {
        ...headers,
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${filename(meta)}"`,
        'Content-Length': String(meta.size),
      },
    });
  } catch (error) {
    console.error('IPA Beta request failed', error);
    return reply({ error: 'IPA Beta is temporarily unavailable' }, 500);
  }
}
