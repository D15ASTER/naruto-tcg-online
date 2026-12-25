import { describe, expect, it } from 'vitest';
import { STARTER_DECKS } from '../../data/starter-decks';
import { leaderWinColor, parseDataUrlImage, type CompletedMatchInput } from '../src/admin';
import {
  computeEloDelta,
  generateSessionToken,
  hashPassword,
  hashToken,
  validateEmail,
  validatePassword,
  validateUsername,
  verifyPassword,
} from '../src/auth';
import { RoomEngine } from '../src/room';
import type { ServerMessage } from '../src/protocol';

describe('Auth crypto & validation', () => {
  it('hashes and verifies passwords with PBKDF2-SHA256', async () => {
    const hash = await hashPassword('ShadowClone123!');
    expect(hash.startsWith('pbkdf2_sha256$100000$')).toBe(true);
    expect(await verifyPassword('ShadowClone123!', hash)).toBe(true);
    expect(await verifyPassword('WrongPassword', hash)).toBe(false);
    // Unique salt each call
    const hash2 = await hashPassword('ShadowClone123!');
    expect(hash2).not.toBe(hash);
  });

  it('generates unique 32-byte tokens and deterministic SHA-256 hashes', async () => {
    const t1 = generateSessionToken();
    const t2 = generateSessionToken();
    expect(t1.length).toBeGreaterThanOrEqual(40);
    expect(t1).not.toBe(t2);
    const h1 = await hashToken(t1);
    const h1b = await hashToken(t1);
    expect(h1).toHaveLength(64);
    expect(h1).toBe(h1b);
  });

  it('validates usernames, emails, and passwords', () => {
    expect(validateUsername('Naruto_7').ok).toBe(true);
    expect(validateUsername('ab').ok).toBe(false);
    expect(validateUsername('bad name!').ok).toBe(false);

    expect(validateEmail('test@example.com').ok).toBe(true);
    expect(validateEmail('not-an-email').ok).toBe(false);

    expect(validatePassword('123456').ok).toBe(true);
    expect(validatePassword('12345').ok).toBe(false);
  });

  it('computes Elo updates cleanly', () => {
    const even = computeEloDelta(1000, 1000);
    expect(even.winnerNew).toBe(1012);
    expect(even.loserNew).toBe(988);

    const upset = computeEloDelta(800, 1200);
    expect(upset.winnerNew - 800).toBeGreaterThan(18);
  });
});

describe('Admin asset validation & RoomEngine match end callback', () => {
  it('validates image data URLs and rejects oversized or invalid payloads', () => {
    // 1x1 transparent PNG
    const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    const ok = parseDataUrlImage(validPng);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.mimeType).toBe('image/png');
      expect(ok.bytes).toBeGreaterThan(0);
    }

    expect(parseDataUrlImage('data:text/html;base64,PHNjcmlwdD4=').ok).toBe(false);
    expect(parseDataUrlImage('not-a-data-url').ok).toBe(false);
  });

  it('fires onMatchEnd once on resign with userIds and resets on rematch', () => {
    const ended: CompletedMatchInput[] = [];
    const room = new RoomEngine('TEST', {
      seedFn: () => 42,
      firstFn: () => 'p1',
      onMatchEnd: (r) => ended.push(r),
    });
    const starter = STARTER_DECKS[0];
    const m1: ServerMessage[] = [];
    const m2: ServerMessage[] = [];
    room.join({ clientId: 'c1', userId: 'u1', name: 'Naruto', deck: { starterKey: starter.key }, send: (m) => m1.push(m) });
    room.join({ clientId: 'c2', userId: 'u2', name: 'Sasuke', deck: { starterKey: starter.key }, send: (m) => m2.push(m) });

    expect(room.handleResign(0)).toEqual({ ok: true });
    expect(ended).toHaveLength(1);
    expect(ended[0]).toMatchObject({
      roomCode: 'TEST',
      p1UserId: 'u1',
      p1Name: 'Naruto',
      p2UserId: 'u2',
      p2Name: 'Sasuke',
      winnerSeat: 1,
      reason: 'resign',
    });

    // Rematch resets matchRecorded
    room.handleRematch(0);
    room.handleRematch(1);
    expect(room.handleResign(1)).toEqual({ ok: true });
    expect(ended).toHaveLength(2);
    expect(ended[1].winnerSeat).toBe(0);
    // Online Win Rewards: the winner's Leader is reported so Red / Blue wins can be counted.
    expect(ended[0].winnerLeaderId).toBe(starter.leaderId);
    expect(ended[1].winnerLeaderId).toBe(starter.leaderId);
  });

  it('maps Leader ids to Online Win Reward colors', () => {
    expect(leaderWinColor('N-001')).toBe('red');
    expect(leaderWinColor('N-012')).toBe('blue');
    expect(leaderWinColor('ST03-001')).toBe(null);
    expect(leaderWinColor(undefined)).toBe(null);
  });
});

// ---- Username-only accounts & self-serve deletion (in-memory SQLite standing in for D1) ----
// Loaded via process.getBuiltinModule so the root typecheck needs no @types/node.
const proc = (globalThis as unknown as { process: { getBuiltinModule(id: string): any } }).process;
const { DatabaseSync } = proc.getBuiltinModule('node:sqlite');
const SCHEMA = "-- Cloudflare D1 schema for naruto-tcg-db (accounts, sessions, PvP matches, admin content).\n-- Player accounts need only username + password; email is optional (NULL when not provided).\n\nCREATE TABLE IF NOT EXISTS users (\n        id TEXT PRIMARY KEY,\n        username TEXT UNIQUE NOT NULL,\n        username_lower TEXT UNIQUE NOT NULL,\n        email TEXT UNIQUE,\n        email_lower TEXT UNIQUE,\n        password_hash TEXT NOT NULL,\n        role TEXT NOT NULL DEFAULT 'player',\n        banned INTEGER NOT NULL DEFAULT 0,\n        ban_reason TEXT,\n        wins INTEGER NOT NULL DEFAULT 0,\n        losses INTEGER NOT NULL DEFAULT 0,\n        elo INTEGER NOT NULL DEFAULT 1000,\n        created_at INTEGER NOT NULL,\n        last_seen_at INTEGER NOT NULL\n      );\n\nCREATE TABLE IF NOT EXISTS sessions (\n        token_hash TEXT PRIMARY KEY,\n        user_id TEXT NOT NULL,\n        expires_at INTEGER NOT NULL,\n        created_at INTEGER NOT NULL\n      );\nCREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);\n\nCREATE TABLE IF NOT EXISTS matches (\n        id TEXT PRIMARY KEY,\n        room_code TEXT NOT NULL,\n        format TEXT NOT NULL,\n        p1_user_id TEXT,\n        p1_name TEXT NOT NULL,\n        p2_user_id TEXT,\n        p2_name TEXT NOT NULL,\n        winner_seat INTEGER,\n        winner_user_id TEXT,\n        reason TEXT,\n        created_at INTEGER NOT NULL\n      );\nCREATE INDEX IF NOT EXISTS idx_matches_created_at ON matches(created_at DESC);\n\nCREATE TABLE IF NOT EXISTS site_config (\n        key TEXT PRIMARY KEY,\n        value TEXT NOT NULL,\n        updated_at INTEGER NOT NULL\n      );\n\nCREATE TABLE IF NOT EXISTS custom_assets (\n        id TEXT PRIMARY KEY,\n        kind TEXT NOT NULL,\n        name TEXT NOT NULL,\n        mime_type TEXT NOT NULL,\n        data_b64 TEXT NOT NULL,\n        image_url TEXT,\n        created_at INTEGER NOT NULL,\n        created_by TEXT\n      );\n\nCREATE TABLE IF NOT EXISTS card_overrides (\n        card_id TEXT PRIMARY KEY,\n        display_name TEXT NOT NULL,\n        subtitle TEXT,\n        notes TEXT,\n        updated_at INTEGER NOT NULL,\n        updated_by TEXT\n      );\n";
import worker from '../src/index';
import type { Env } from '../src/cf-types';

function memoryD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const wrap = (sql: string, args: unknown[] = []): any => ({
    bind: (...values: unknown[]) => wrap(sql, values),
    first: async (col?: string) => {
      const row = db.prepare(sql).get(...(args as never[])) as Record<string, unknown> | undefined;
      if (!row) return null;
      return col ? row[col] : { ...row };
    },
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])).map((r: Record<string, unknown>) => ({ ...r })), success: true }),
    run: async () => {
      db.prepare(sql).run(...(args as never[]));
      return { results: [], success: true };
    },
    _exec: () => db.prepare(sql).run(...(args as never[])),
  });
  return {
    raw: db,
    prepare: (sql: string) => wrap(sql),
    batch: async (stmts: { _exec: () => void }[]) => stmts.map((s) => { s._exec(); return { results: [], success: true }; }),
  };
}

async function call(env: Env, method: string, path: string, body?: unknown, token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Origin: 'https://narutotcgonline.com' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await worker.fetch(
    new Request('https://api.test' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }),
    env,
  );
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

describe('Username-only accounts & DELETE /api/auth/me', () => {
  let d1: ReturnType<typeof memoryD1>;
  let env: Env;



  const fresh = () => {
    d1 = memoryD1();
    env = { DB: d1 } as unknown as Env;
  };

  it('registers with username + password only (email null) and logs in by username', async () => {
    fresh();
    const reg = await call(env, 'POST', '/api/auth/register', { username: 'Sakura', password: 'medical1', birthYear: 2000, birthMonth: 1, birthDay: 1 });
    expect(reg.status).toBe(201);
    expect(reg.body.user.email).toBeNull();
    expect(reg.body.user.role).toBe('player');
    const me = await call(env, 'GET', '/api/auth/me', undefined, reg.body.token);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBeNull();

    const blank = await call(env, 'POST', '/api/auth/register', { username: 'Ino_Y', email: '  ', password: 'flowers1', birthYear: 2000, birthMonth: 1, birthDay: 1 });
    expect(blank.status).toBe(201);
    expect(blank.body.user.email).toBeNull();
    const rows = d1.raw.prepare('SELECT email, email_lower FROM users').all() as { email: unknown; email_lower: unknown }[];
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.email === null && r.email_lower === null)).toBe(true);

    const login = await call(env, 'POST', '/api/auth/login', { identifier: 'sAkUrA', password: 'medical1' });
    expect(login.status).toBe(200);
    expect(login.body.user.username).toBe('Sakura');

    const bad = await call(env, 'POST', '/api/auth/register', { username: 'BadMail', email: 'not-an-email', password: 'abcdef', birthYear: 2000, birthMonth: 1, birthDay: 1 });
    expect(bad.status).toBe(400);
  });

  it('grants admin to the admin email registration and allows login by email', async () => {
    fresh();
    const reg = await call(env, 'POST', '/api/auth/register', { username: 'Boss', email: 'Admin@Test.Local', password: 'abcdef', birthYear: 2000, birthMonth: 1, birthDay: 1 });
    expect(reg.status).toBe(201);
    expect(reg.body.user.role).toBe('player');
    const envAdmin = { DB: d1, ADMIN_EMAIL: 'boss@example.com' } as unknown as Env;
    const adm = await call(envAdmin, 'POST', '/api/auth/register', { username: 'SiteBoss', email: 'BOSS@example.com', password: 'abcdef', birthYear: 2000, birthMonth: 1, birthDay: 1 });
    expect(adm.status).toBe(201);
    expect(adm.body.user.role).toBe('admin');
    const login = await call(env, 'POST', '/api/auth/login', { identifier: 'boss@example.com', password: 'abcdef' });
    expect(login.status).toBe(200);
    expect(login.body.user.username).toBe('SiteBoss');
    const dup = await call(env, 'POST', '/api/auth/register', { username: 'Other', email: 'boss@example.com', password: 'abcdef', birthYear: 2000, birthMonth: 1, birthDay: 1 });
    expect(dup.status).toBe(409);
  });

  it('lets a signed-in user delete their own account, sessions, and anonymize matches', async () => {
    fresh();
    const a = await call(env, 'POST', '/api/auth/register', { username: 'Leaver', password: 'abcdef', birthYear: 2000, birthMonth: 1, birthDay: 1 });
    const b = await call(env, 'POST', '/api/auth/register', { username: 'Stayer', password: 'abcdef', birthYear: 2000, birthMonth: 1, birthDay: 1 });
    const a2 = await call(env, 'POST', '/api/auth/login', { identifier: 'Leaver', password: 'abcdef' });
    const aid = a.body.user.id, bid = b.body.user.id;
    d1.raw.prepare(
      `INSERT INTO matches (id, room_code, format, p1_user_id, p1_name, p2_user_id, p2_name, winner_seat, winner_user_id, reason, created_at)
       VALUES ('m1', 'ABCD', 'standard', ?, 'Leaver', ?, 'Stayer', 0, ?, 'life', 1),
              ('m2', 'EFGH', 'standard', ?, 'Stayer', ?, 'Leaver', 1, ?, 'resign', 2)`,
    ).run(aid, bid, aid, bid, aid, aid);

    const noAuth = await call(env, 'DELETE', '/api/auth/me', { password: 'abcdef' });
    expect(noAuth.status).toBe(401);
    const noPw = await call(env, 'DELETE', '/api/auth/me', {}, a.body.token);
    expect(noPw.status).toBe(400);
    const wrong = await call(env, 'DELETE', '/api/auth/me', { password: 'nope!!' }, a.body.token);
    expect(wrong.status).toBe(401);
    expect((d1.raw.prepare('SELECT COUNT(*) c FROM users').get() as { c: number }).c).toBe(2);

    const del = await call(env, 'DELETE', '/api/auth/me', { password: 'abcdef' }, a.body.token);
    expect(del.status).toBe(200);
    expect(del.body.ok).toBe(true);
    expect(d1.raw.prepare('SELECT username FROM users').all()).toEqual([{ username: 'Stayer' }]);
    expect((d1.raw.prepare('SELECT COUNT(*) c FROM sessions WHERE user_id = ?').get(aid) as { c: number }).c).toBe(0);
    expect((d1.raw.prepare('SELECT COUNT(*) c FROM sessions WHERE user_id = ?').get(bid) as { c: number }).c).toBe(1);
    const ms = d1.raw.prepare('SELECT id, p1_user_id, p1_name, p2_user_id, p2_name, winner_user_id FROM matches ORDER BY id').all();
    expect(ms).toEqual([
      { id: 'm1', p1_user_id: null, p1_name: 'Deleted Player', p2_user_id: bid, p2_name: 'Stayer', winner_user_id: null },
      { id: 'm2', p1_user_id: bid, p1_name: 'Stayer', p2_user_id: null, p2_name: 'Deleted Player', winner_user_id: null },
    ]);
    expect((await call(env, 'GET', '/api/auth/me', undefined, a2.body.token)).status).toBe(401);
  });

  it('searches admin users without tripping over NULL emails', async () => {
    fresh();
    const adm = await call({ DB: d1, ADMIN_EMAIL: 'boss@example.com' } as unknown as Env, 'POST', '/api/auth/register', { username: 'SiteBoss', email: 'boss@example.com', password: 'abcdef', birthYear: 2000, birthMonth: 1, birthDay: 1 });
    await call(env, 'POST', '/api/auth/register', { username: 'NoMail', password: 'abcdef', birthYear: 2000, birthMonth: 1, birthDay: 1 });
    const res = await call(env, 'GET', '/api/admin/users?q=nomail', undefined, adm.body.token);
    expect(res.status).toBe(200);
    expect(res.body.users.map((u: { username: string }) => u.username)).toEqual(['NoMail']);
    expect(res.body.users[0].email).toBeNull();
  });
});
